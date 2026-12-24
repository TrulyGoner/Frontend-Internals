package httpapi_test

import (
	"bytes"
	"encoding/json"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"frontend-internals-sandbox/contracts"
	"frontend-internals-sandbox/server/internal/config"
	"frontend-internals-sandbox/server/internal/httpapi"
	"frontend-internals-sandbox/server/internal/og"
	"frontend-internals-sandbox/server/internal/ratelimit"
	"frontend-internals-sandbox/server/internal/store"
)

func newTestServer(t *testing.T) (http.Handler, func()) {
	t.Helper()
	reg, err := contracts.Load()
	if err != nil {
		t.Fatalf("load contracts: %v", err)
	}
	st, err := store.OpenSQLite(":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	renderer, err := og.NewRenderer(reg)
	if err != nil {
		_ = st.Close()
		t.Fatalf("init og: %v", err)
	}
	limiter := ratelimit.New(100, 50)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := config.Config{
		StaticDir:     t.TempDir(),
		PublicBaseURL: "https://sandbox.example",
		WriteRPM:      100,
		WriteBurst:    50,
	}
	api, err := httpapi.NewServer(cfg, reg, st, renderer, limiter, logger)
	if err != nil {
		limiter.Close()
		_ = st.Close()
		t.Fatalf("init server: %v", err)
	}
	return api.Handler(), func() {
		limiter.Close()
		_ = st.Close()
	}
}

func validPayload(lang string) map[string]any {
	return map[string]any{
		"moduleId":      "query-cache",
		"schemaVersion": 1,
		"mode":          "declarative",
		"lang":          lang,
		"stepIndex":     2,
		"input": map[string]any{
			"presetId":             "double-fetch-bug",
			"queryKey":             `["products"]`,
			"staleTimeMs":          0,
			"gcTimeMs":             10000,
			"latencyMs":            500,
			"retryCount":           0,
			"failFirstNAttempts":   0,
			"refetchOnMount":       true,
			"refetchOnWindowFocus": true,
			"events": []map[string]any{
				{"id": "e1", "atMs": 0, "kind": "mount_observer", "observerId": "Catalog"},
			},
		},
	}
}

func TestSnapshotLifecycleDedupAndOG(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	bodyBytes, _ := json.Marshal(validPayload("ru"))

	// First POST creates snapshot.
	req1 := httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(bodyBytes))
	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("POST 1 status=%d body=%s", rec1.Code, rec1.Body.String())
	}
	var resp1 struct {
		ID           string `json:"id"`
		ShortURL     string `json:"shortUrl"`
		OGImageURL   string `json:"ogImageUrl"`
		Deduplicated bool   `json:"deduplicated"`
	}
	if err := json.Unmarshal(rec1.Body.Bytes(), &resp1); err != nil {
		t.Fatalf("unmarshal resp1: %v", err)
	}
	if resp1.Deduplicated {
		t.Fatalf("expected first insert deduplicated=false")
	}

	// Second identical POST returns same ID with deduplicated=true.
	req2 := httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(bodyBytes))
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, req2)
	var resp2 struct {
		ID           string `json:"id"`
		Deduplicated bool   `json:"deduplicated"`
	}
	_ = json.Unmarshal(rec2.Body.Bytes(), &resp2)
	if resp2.ID != resp1.ID || !resp2.Deduplicated {
		t.Fatalf("expected deduped ID %s, got id=%s dedup=%v", resp1.ID, resp2.ID, resp2.Deduplicated)
	}

	// GET snapshot returns immutable payload.
	reqGet := httptest.NewRequest(http.MethodGet, "/api/v1/snapshots/"+resp1.ID, nil)
	recGet := httptest.NewRecorder()
	handler.ServeHTTP(recGet, reqGet)
	if recGet.Code != http.StatusOK {
		t.Fatalf("GET snapshot status=%d", recGet.Code)
	}
	if !strings.Contains(recGet.Header().Get("Cache-Control"), "immutable") {
		t.Fatalf("expected immutable cache header")
	}

	// GET /s/{id} injects safe OG meta tags and increments view count for non-bot UA.
	reqSSR := httptest.NewRequest(http.MethodGet, "/s/"+resp1.ID+"?lang=ru", nil)
	reqSSR.Header.Set("User-Agent", "Mozilla/5.0")
	recSSR := httptest.NewRecorder()
	handler.ServeHTTP(recSSR, reqSSR)
	if recSSR.Code != http.StatusOK {
		t.Fatalf("GET /s status=%d", recSSR.Code)
	}
	html := recSSR.Body.String()
	for _, want := range []string{
		`property="og:title"`,
		`property="og:image"`,
		`hreflang="ru"`,
		`hreflang="en"`,
		`https://sandbox.example/api/v1/og/` + resp1.ID + `.png?lang=ru`,
	} {
		if !strings.Contains(html, want) {
			t.Fatalf("SSR HTML missing %q", want)
		}
	}

	// GET OG PNG renders valid 1200x630 image for RU and EN.
	for _, lang := range []string{"ru", "en"} {
		reqOG := httptest.NewRequest(http.MethodGet, "/api/v1/og/"+resp1.ID+".png?lang="+lang, nil)
		recOG := httptest.NewRecorder()
		handler.ServeHTTP(recOG, reqOG)
		if recOG.Code != http.StatusOK {
			t.Fatalf("OG %s status=%d body=%s", lang, recOG.Code, recOG.Body.String())
		}
		img, err := png.Decode(bytes.NewReader(recOG.Body.Bytes()))
		if err != nil {
			t.Fatalf("decode OG %s PNG: %v", lang, err)
		}
		if img.Bounds().Dx() != 1200 || img.Bounds().Dy() != 630 {
			t.Fatalf("unexpected OG dims: %v", img.Bounds())
		}
		if os.Getenv("SAVE_OG_PREVIEW") == "1" {
			_ = os.WriteFile(filepath.Join(os.TempDir(), "fis_og_"+lang+".png"), recOG.Body.Bytes(), 0o644)
		}
	}

	// ETag 304 check.
	reqETag := httptest.NewRequest(http.MethodGet, "/api/v1/og/"+resp1.ID+".png?lang=ru", nil)
	reqETag.Header.Set("If-None-Match", `"`+resp1.ID+`-ru"`)
	recETag := httptest.NewRecorder()
	handler.ServeHTTP(recETag, reqETag)
	if recETag.Code != http.StatusNotModified {
		t.Fatalf("expected 304 on matching ETag, got %d", recETag.Code)
	}
}

func TestValidationRejectsInvalidPayloads(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	badCases := []struct {
		name string
		body string
		want int
	}{
		{"unknown module", `{"moduleId":"nope","schemaVersion":1,"mode":"declarative","lang":"ru","stepIndex":0,"input":{}}`, http.StatusBadRequest},
		{"unknown field", `{"moduleId":"query-cache","extra":1,"schemaVersion":1,"mode":"declarative","lang":"ru","stepIndex":0,"input":{}}`, http.StatusBadRequest},
		{"too large body", strings.Repeat("a", 66000), http.StatusRequestEntityTooLarge},
	}

	for _, tc := range badCases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", strings.NewReader(tc.body))
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if rec.Code != tc.want {
				t.Fatalf("%s: got %d want %d body=%s", tc.name, rec.Code, tc.want, rec.Body.String())
			}
		})
	}

	// Reject XSS queryKey in SSR meta tags (escaped properly).
	p := validPayload("en")
	in := p["input"].(map[string]any)
	delete(in, "presetId")
	in["queryKey"] = `"><script>alert(1)</script>`
	b, _ := json.Marshal(p)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b))
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected valid save even with special chars, got %d %s", rec.Code, rec.Body.String())
	}
	var created struct{ ID string }
	_ = json.Unmarshal(rec.Body.Bytes(), &created)
	recSSR := httptest.NewRecorder()
	handler.ServeHTTP(recSSR, httptest.NewRequest(http.MethodGet, "/s/"+created.ID, nil))
	if strings.Contains(recSSR.Body.String(), "<script>alert(1)</script>") {
		t.Fatalf("XSS leaked into SSR HTML")
	}
}

func TestMissingAssetsReturn404(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	for _, p := range []string{"/assets/missing.css", "/assets/missing.js", "/favicon.ico"} {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, p, nil))
		if rec.Code != http.StatusNotFound {
			t.Fatalf("%s: got %d want 404 (content-type=%s)", p, rec.Code, rec.Header().Get("Content-Type"))
		}
	}
	recSPA := httptest.NewRecorder()
	handler.ServeHTTP(recSPA, httptest.NewRequest(http.MethodGet, "/ru/some-route", nil))
	if recSPA.Code != http.StatusOK || !strings.Contains(recSPA.Header().Get("Content-Type"), "text/html") {
		t.Fatalf("expected SPA HTML fallback for /ru/some-route, got %d %s", recSPA.Code, recSPA.Header().Get("Content-Type"))
	}
}

func TestInfiniteStaleAndFailFromAttemptValidation(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	p := validPayload("ru")
	in := p["input"].(map[string]any)
	in["presetId"] = "stale-infinity"
	in["infiniteStale"] = true
	in["failFromAttempt"] = 2
	b, _ := json.Marshal(p)
	recOK := httptest.NewRecorder()
	handler.ServeHTTP(recOK, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b)))
	if recOK.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid infiniteStale/failFromAttempt, got %d %s", recOK.Code, recOK.Body.String())
	}

	in["failFromAttempt"] = 99
	badBytes, _ := json.Marshal(p)
	recBad := httptest.NewRecorder()
	handler.ServeHTTP(recBad, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(badBytes)))
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for out-of-range failFromAttempt, got %d", recBad.Code)
	}
}

func TestModule1ExtendedFieldsValidation(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	p := validPayload("ru")
	in := p["input"].(map[string]any)
	in["presetId"] = "keep-previous-data"
	in["siblingKeys"] = []string{`["users", 2]`}
	in["abortOnUnmount"] = true
	in["skipRetryOn4xx"] = true
	in["errorStatus"] = 404
	in["placeholderPrevData"] = true
	in["cancelOnMutate"] = true
	in["mutationFails"] = true
	in["refetchOnReconnect"] = true
	in["events"] = []map[string]any{
		{"id": "e1", "atMs": 0, "kind": "mount_observer", "observerId": "List"},
		{"id": "e2", "atMs": 1000, "kind": "go_offline"},
		{"id": "e3", "atMs": 1500, "kind": "go_online"},
		{"id": "e4", "atMs": 2000, "kind": "mutate_optimistic"},
		{"id": "e5", "atMs": 3000, "kind": "switch_key", "targetKey": `["items", 2]`},
	}
	b, _ := json.Marshal(p)
	recOK := httptest.NewRecorder()
	handler.ServeHTTP(recOK, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b)))
	if recOK.Code != http.StatusOK {
		t.Fatalf("expected 200 for extended Module 1 fields, got %d %s", recOK.Code, recOK.Body.String())
	}

	in["errorStatus"] = 200
	badBytes, _ := json.Marshal(p)
	recBad := httptest.NewRecorder()
	handler.ServeHTTP(recBad, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(badBytes)))
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for errorStatus 200, got %d", recBad.Code)
	}
}

func TestEventLoopSnapshotAndOG(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	payload := map[string]any{
		"moduleId":      "event-loop",
		"schemaVersion": 1,
		"mode":          "declarative",
		"lang":          "ru",
		"stepIndex":     1,
		"input": map[string]any{
			"presetId":      "micro-vs-macro",
			"frameBudgetMs": 16,
			"tasks": []map[string]any{
				{"id": "t1", "kind": "set_timeout", "label": "setTimeout(0)", "atMs": 0, "durationMs": 3, "delayMs": 0},
				{"id": "t2", "kind": "promise_then", "label": "Promise.then", "atMs": 0, "durationMs": 2},
			},
		},
	}
	b, _ := json.Marshal(payload)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b)))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for event-loop snapshot, got %d %s", rec.Code, rec.Body.String())
	}
	var resp struct {
		ID         string `json:"id"`
		OGImageURL string `json:"ogImageUrl"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	recOG := httptest.NewRecorder()
	handler.ServeHTTP(recOG, httptest.NewRequest(http.MethodGet, resp.OGImageURL, nil))
	if recOG.Code != http.StatusOK {
		t.Fatalf("expected 200 for event-loop OG PNG, got %d", recOG.Code)
	}
	img, err := png.Decode(bytes.NewReader(recOG.Body.Bytes()))
	if err != nil || img.Bounds().Dx() != 1200 || img.Bounds().Dy() != 630 {
		t.Fatalf("invalid event-loop OG PNG: err=%v bounds=%v", err, img)
	}
}

func TestReactRenderingSnapshotAndOG(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	payload := map[string]any{
		"moduleId":      "react-rendering",
		"schemaVersion": 1,
		"mode":          "declarative",
		"lang":          "ru",
		"stepIndex":     1,
		"input": map[string]any{
			"presetId":    "use-callback-memo",
			"scenario":    "memo_callback",
			"useMemo":     true,
			"stableProps": true,
		},
	}
	b, _ := json.Marshal(payload)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b)))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for react-rendering snapshot, got %d %s", rec.Code, rec.Body.String())
	}
	var resp struct {
		OGImageURL string `json:"ogImageUrl"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	recOG := httptest.NewRecorder()
	handler.ServeHTTP(recOG, httptest.NewRequest(http.MethodGet, resp.OGImageURL, nil))
	if recOG.Code != http.StatusOK {
		t.Fatalf("expected 200 for react-rendering OG PNG, got %d", recOG.Code)
	}
	img, err := png.Decode(bytes.NewReader(recOG.Body.Bytes()))
	if err != nil || img.Bounds().Dx() != 1200 || img.Bounds().Dy() != 630 {
		t.Fatalf("invalid react-rendering OG PNG: err=%v bounds=%v", err, img)
	}
}

func TestHttpCacheSnapshotAndOG(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	payload := map[string]any{
		"moduleId":      "http-cache",
		"schemaVersion": 1,
		"mode":          "declarative",
		"lang":          "en",
		"stepIndex":     1,
		"input": map[string]any{
			"presetId": "etag-304",
			"scenario": "etag_304",
			"flags":    map[string]bool{"enabled": true},
		},
	}
	b, _ := json.Marshal(payload)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b)))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for http-cache snapshot, got %d %s", rec.Code, rec.Body.String())
	}
	var resp struct {
		OGImageURL string `json:"ogImageUrl"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	recOG := httptest.NewRecorder()
	handler.ServeHTTP(recOG, httptest.NewRequest(http.MethodGet, resp.OGImageURL, nil))
	if recOG.Code != http.StatusOK {
		t.Fatalf("expected 200 for http-cache OG PNG, got %d", recOG.Code)
	}
}

func TestCrpSnapshotAndOG(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	payload := map[string]any{
		"moduleId": "critical-rendering-path", "schemaVersion": 1, "mode": "declarative", "lang": "ru", "stepIndex": 1,
		"input": map[string]any{"presetId": "layout-thrashing", "scenario": "thrashing", "flags": map[string]bool{"enabled": false}},
	}
	b, _ := json.Marshal(payload)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b)))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for CRP snapshot, got %d %s", rec.Code, rec.Body.String())
	}
	var resp struct{ OGImageURL string `json:"ogImageUrl"` }
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	recOG := httptest.NewRecorder()
	handler.ServeHTTP(recOG, httptest.NewRequest(http.MethodGet, resp.OGImageURL, nil))
	if recOG.Code != http.StatusOK {
		t.Fatalf("expected 200 for CRP OG PNG, got %d", recOG.Code)
	}
}

func TestAsyncRacesAndMemoryWorkersSnapshots(t *testing.T) {
	handler, cleanup := newTestServer(t)
	defer cleanup()

	cases := []map[string]any{
		{
			"moduleId": "async-races", "schemaVersion": 1, "mode": "declarative", "lang": "ru", "stepIndex": 1,
			"input": map[string]any{"presetId": "search-race-condition", "scenario": "search_race", "flags": map[string]bool{"enabled": true}},
		},
		{
			"moduleId": "memory-storage-workers", "schemaVersion": 1, "mode": "declarative", "lang": "en", "stepIndex": 1,
			"input": map[string]any{"presetId": "transferable-zero-copy", "scenario": "transferable", "flags": map[string]bool{"enabled": true}},
		},
	}
	for _, payload := range cases {
		b, _ := json.Marshal(payload)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b)))
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for %v snapshot, got %d %s", payload["moduleId"], rec.Code, rec.Body.String())
		}
		var resp struct{ OGImageURL string `json:"ogImageUrl"` }
		_ = json.Unmarshal(rec.Body.Bytes(), &resp)
		recOG := httptest.NewRecorder()
		handler.ServeHTTP(recOG, httptest.NewRequest(http.MethodGet, resp.OGImageURL, nil))
		if recOG.Code != http.StatusOK {
			t.Fatalf("expected 200 for %v OG PNG, got %d", payload["moduleId"], recOG.Code)
		}
	}
}

func TestEventLoopCodeModeAndSandboxCSP(t *testing.T) {
	reg, err := contracts.Load()
	if err != nil {
		t.Fatalf("load contracts: %v", err)
	}
	st, err := store.OpenSQLite(":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	defer func() { _ = st.Close() }()
	renderer, err := og.NewRenderer(reg)
	if err != nil {
		t.Fatalf("init og: %v", err)
	}
	staticDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(staticDir, "sandbox.html"), []byte("<!doctype html><script src=\"/sandbox-runner.js\"></script>"), 0o644); err != nil {
		t.Fatalf("write sandbox.html: %v", err)
	}
	cfg := config.Config{StaticDir: staticDir, PublicBaseURL: "https://sandbox.example", WriteRPM: 100, WriteBurst: 50}
	srv, err := httpapi.NewServer(cfg, reg, st, renderer, ratelimit.New(100, 50), slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatalf("new server: %v", err)
	}
	handler := srv.Handler()

	// Valid code snapshot for event-loop.
	secretCode := "console.log('SECRET_SNIPPET_TEXT');"
	validBody, _ := json.Marshal(map[string]any{
		"moduleId": "event-loop", "schemaVersion": 1, "mode": "code", "lang": "ru", "stepIndex": 1,
		"input": map[string]any{"code": secretCode, "frameBudgetMs": 16},
	})
	recOK := httptest.NewRecorder()
	handler.ServeHTTP(recOK, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(validBody)))
	if recOK.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid event-loop code snapshot, got %d %s", recOK.Code, recOK.Body.String())
	}
	var created struct {
		ID         string `json:"id"`
		OGImageURL string `json:"ogImageUrl"`
	}
	_ = json.Unmarshal(recOK.Body.Bytes(), &created)

	// SSR HTML must never leak raw user code text.
	recSSR := httptest.NewRecorder()
	handler.ServeHTTP(recSSR, httptest.NewRequest(http.MethodGet, "/s/"+created.ID, nil))
	if strings.Contains(recSSR.Body.String(), "SECRET_SNIPPET_TEXT") {
		t.Fatalf("user code leaked into SSR meta HTML")
	}

	// OG PNG renders safely.
	recOG := httptest.NewRecorder()
	handler.ServeHTTP(recOG, httptest.NewRequest(http.MethodGet, created.OGImageURL, nil))
	if recOG.Code != http.StatusOK {
		t.Fatalf("expected 200 for code OG PNG, got %d", recOG.Code)
	}

	// Reject invalid code mode payloads (empty, oversized, unknown mode).
	badCases := []struct {
		name string
		body map[string]any
	}{
		{"unknown mode rejected", map[string]any{"moduleId": "event-loop", "schemaVersion": 1, "mode": "wasm", "lang": "en", "stepIndex": 0, "input": map[string]any{"code": "1", "frameBudgetMs": 16}}},
		{"unknown presetId in code rejected", map[string]any{"moduleId": "event-loop", "schemaVersion": 1, "mode": "code", "lang": "en", "stepIndex": 0, "input": map[string]any{"presetId": "does-not-exist", "code": "1", "frameBudgetMs": 16}}},
		{"empty code rejected", map[string]any{"moduleId": "event-loop", "schemaVersion": 1, "mode": "code", "lang": "en", "stepIndex": 0, "input": map[string]any{"code": "   ", "frameBudgetMs": 16}}},
		{"oversized code rejected", map[string]any{"moduleId": "event-loop", "schemaVersion": 1, "mode": "code", "lang": "en", "stepIndex": 0, "input": map[string]any{"code": strings.Repeat("x", 8193), "frameBudgetMs": 16}}},
		{"query-cache oversized code rejected", map[string]any{"moduleId": "query-cache", "schemaVersion": 1, "mode": "code", "lang": "en", "stepIndex": 0, "input": map[string]any{"code": strings.Repeat("y", 8193)}}},
		{"empty flag key rejected", map[string]any{"moduleId": "http-cache", "schemaVersion": 1, "mode": "declarative", "lang": "en", "stepIndex": 0, "input": map[string]any{"scenario": "max_age", "flags": map[string]bool{"": true}}}},
		{"long flag key rejected", map[string]any{"moduleId": "http-cache", "schemaVersion": 1, "mode": "declarative", "lang": "en", "stepIndex": 0, "input": map[string]any{"scenario": "max_age", "flags": map[string]bool{strings.Repeat("a", 33): true}}}},
		{"unsafe flag key rejected", map[string]any{"moduleId": "http-cache", "schemaVersion": 1, "mode": "declarative", "lang": "en", "stepIndex": 0, "input": map[string]any{"scenario": "max_age", "flags": map[string]bool{"bad key": true}}}},
	}
	for _, tc := range badCases {
		b, _ := json.Marshal(tc.body)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b)))
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s: got %d want 400 body=%s", tc.name, rec.Code, rec.Body.String())
		}
	}

	// Worst-case JSON-escaped 8 KB code (\u0001 expands 6x) must fit body limit.
	escapedCode := strings.Repeat("\x01", 8191) + "a"
	escapedBody, _ := json.Marshal(map[string]any{
		"moduleId": "query-cache", "schemaVersion": 1, "mode": "code", "lang": "en", "stepIndex": 0,
		"input": map[string]any{"code": escapedCode},
	})
	recEsc := httptest.NewRecorder()
	handler.ServeHTTP(recEsc, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(escapedBody)))
	if recEsc.Code != http.StatusOK {
		t.Fatalf("expected 200 for escaped 8 KB code (body=%d bytes), got %d %s", len(escapedBody), recEsc.Code, recEsc.Body.String())
	}

	// OG text uses singular "line" and ignores trailing newline.
	_, _, badges := renderer.BuildCardText(store.Snapshot{
		ModuleID:    "query-cache",
		Mode:        "code",
		Lang:        "en",
		StepIndex:   0,
		PayloadJSON: `{"code":"console.log(1);\n"}`,
	}, "en")
	if !strings.Contains(badges, "1 line ") {
		t.Fatalf("expected singular '1 line' in OG badges, got %q", badges)
	}

	// Accept code mode for query-cache, react-rendering, and pipeline modules.
	for _, modID := range []string{"query-cache", "react-rendering", "http-cache", "critical-rendering-path", "async-races", "memory-storage-workers"} {
		b, _ := json.Marshal(map[string]any{
			"moduleId": modID, "schemaVersion": 1, "mode": "code", "lang": "ru", "stepIndex": 0,
			"input": map[string]any{"code": "console.log('ok');"},
		})
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/snapshots", bytes.NewReader(b)))
		if rec.Code != http.StatusOK {
			t.Fatalf("%s code snapshot: got %d want 200 body=%s", modID, rec.Code, rec.Body.String())
		}
	}

	// Verify strict CSP isolation: / keeps script-src 'self', /sandbox.html gets default-src 'none'.
	recMain := httptest.NewRecorder()
	handler.ServeHTTP(recMain, httptest.NewRequest(http.MethodGet, "/", nil))
	mainCSP := recMain.Header().Get("Content-Security-Policy")
	if !strings.Contains(mainCSP, "script-src 'self';") || strings.Contains(mainCSP, "unsafe-eval") {
		t.Fatalf("unexpected main CSP: %q", mainCSP)
	}
	if recMain.Header().Get("X-Frame-Options") != "DENY" {
		t.Fatalf("expected X-Frame-Options DENY on /, got %q", recMain.Header().Get("X-Frame-Options"))
	}

	recSB := httptest.NewRecorder()
	handler.ServeHTTP(recSB, httptest.NewRequest(http.MethodGet, "/sandbox.html", nil))
	if recSB.Code != http.StatusOK {
		t.Fatalf("expected 200 on /sandbox.html, got %d", recSB.Code)
	}
	sbCSP := recSB.Header().Get("Content-Security-Policy")
	for _, want := range []string{"sandbox allow-scripts", "default-src 'none'", "base-uri 'none'", "form-action 'none'", "connect-src 'none'", "script-src 'self' 'unsafe-eval'", "frame-ancestors 'self'"} {
		if !strings.Contains(sbCSP, want) {
			t.Fatalf("sandbox CSP missing %q: %q", want, sbCSP)
		}
	}
	if recSB.Header().Get("X-Frame-Options") != "SAMEORIGIN" {
		t.Fatalf("expected X-Frame-Options SAMEORIGIN on /sandbox.html, got %q", recSB.Header().Get("X-Frame-Options"))
	}
}
