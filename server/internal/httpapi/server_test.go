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
		{"too large body", strings.Repeat("a", 17000), http.StatusRequestEntityTooLarge},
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
