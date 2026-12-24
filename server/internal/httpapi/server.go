package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"frontend-internals-sandbox/contracts"
	"frontend-internals-sandbox/server/internal/config"
	"frontend-internals-sandbox/server/internal/og"
	"frontend-internals-sandbox/server/internal/ratelimit"
	"frontend-internals-sandbox/server/internal/store"
	"frontend-internals-sandbox/server/internal/validate"
)

const maxSnapshotBodyBytes = 16 << 10 // 16 KB

var ogMetaTmpl = template.Must(template.New("og").Parse(`
    <meta property="og:type" content="website" />
    <meta property="og:title" content="{{.Title}}" />
    <meta property="og:description" content="{{.Description}}" />
    <meta property="og:image" content="{{.ImageURL}}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:url" content="{{.PageURL}}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="{{.Title}}" />
    <meta name="twitter:description" content="{{.Description}}" />
    <meta name="twitter:image" content="{{.ImageURL}}" />
    <link rel="alternate" hreflang="ru" href="{{.URLRU}}" />
    <link rel="alternate" hreflang="en" href="{{.URLEN}}" />
  </head>`))

type metaData struct {
	Title       string
	Description string
	ImageURL    string
	PageURL     string
	URLRU       string
	URLEN       string
}

type Server struct {
	cfg      config.Config
	reg      *contracts.Registry
	store    *store.SQLiteStore
	og       *og.Renderer
	limiter  *ratelimit.Limiter
	logger   *slog.Logger
	indexRaw []byte
	fileSrv  http.Handler
}

func NewServer(
	cfg config.Config,
	reg *contracts.Registry,
	st *store.SQLiteStore,
	renderer *og.Renderer,
	limiter *ratelimit.Limiter,
	logger *slog.Logger,
) (*Server, error) {
	indexPath := filepath.Join(cfg.StaticDir, "index.html")
	raw, err := os.ReadFile(indexPath)
	if err != nil {
		// Allow tests or API-only dev startup without built frontend dist.
		raw = []byte("<!doctype html><html><head><title>Frontend Internals Sandbox</title></head><body><div id=\"root\"></div></body></html>")
	}
	return &Server{
		cfg:      cfg,
		reg:      reg,
		store:    st,
		og:       renderer,
		limiter:  limiter,
		logger:   logger,
		indexRaw: raw,
		fileSrv:  http.FileServer(http.Dir(cfg.StaticDir)),
	}, nil
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.handleHealth)
	mux.HandleFunc("POST /api/v1/snapshots", s.handleCreateSnapshot)
	mux.HandleFunc("GET /api/v1/snapshots/{id}", s.handleGetSnapshot)
	mux.HandleFunc("GET /api/v1/og/{file}", s.handleGetOG)
	mux.HandleFunc("GET /s/{id}", s.handleShortPage)
	mux.HandleFunc("GET /sandbox.html", s.handleSandboxHTML)
	mux.HandleFunc("GET /", s.handleSPA)

	return s.securityHeaders(s.logMiddleware(mux))
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := s.store.Ping(ctx); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "db_error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) handleCreateSnapshot(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r, s.cfg.TrustProxy)
	if !s.limiter.Allow(ip) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "rate_limited"})
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxSnapshotBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "payload_too_large"})
			return
		}
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "read_body_failed"})
		return
	}

	validated, err := validate.SnapshotRequest(s.reg, body)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	id, deduped, err := s.store.CreateOrGet(r.Context(), validated)
	if err != nil {
		s.logger.Error("create snapshot failed", "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "storage_error"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":           id,
		"shortUrl":     fmt.Sprintf("/s/%s?lang=%s", id, validated.Lang),
		"ogImageUrl":   fmt.Sprintf("/api/v1/og/%s.png?lang=%s", id, validated.Lang),
		"deduplicated": deduped,
	})
}

func (s *Server) handleGetSnapshot(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !validate.IsValidShortID(id) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_id"})
		return
	}
	snap, err := s.store.GetByID(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not_found"})
		return
	}
	if err != nil {
		s.logger.Error("get snapshot failed", "id", id, "err", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "storage_error"})
		return
	}

	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	writeJSON(w, http.StatusOK, map[string]any{
		"id":            snap.ID,
		"moduleId":      snap.ModuleID,
		"schemaVersion": snap.SchemaVersion,
		"mode":          snap.Mode,
		"lang":          snap.Lang,
		"stepIndex":     snap.StepIndex,
		"input":         json.RawMessage(snap.PayloadJSON),
		"createdAt":     snap.CreatedAt,
		"viewCount":     snap.ViewCount,
	})
}

func (s *Server) handleGetOG(w http.ResponseWriter, r *http.Request) {
	file := r.PathValue("file")
	if !strings.HasSuffix(file, ".png") {
		http.NotFound(w, r)
		return
	}
	id := strings.TrimSuffix(file, ".png")
	if !validate.IsValidShortID(id) {
		http.Error(w, "invalid id", http.StatusBadRequest)
		return
	}

	snap, err := s.store.GetByID(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		s.logger.Error("og load snapshot failed", "id", id, "err", err)
		http.Error(w, "storage error", http.StatusInternalServerError)
		return
	}

	lang := validate.NormalizeLang(r.URL.Query().Get("lang"), snap.Lang)
	pngBytes, err := s.og.RenderSnapshotPNG(snap, lang)
	if err != nil {
		s.logger.Error("og render failed", "id", id, "err", err)
		http.Error(w, "render error", http.StatusInternalServerError)
		return
	}

	etag := fmt.Sprintf(`"%s-%s"`, snap.ID, lang)
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(pngBytes)
}

func (s *Server) handleShortPage(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !validate.IsValidShortID(id) {
		http.NotFound(w, r)
		return
	}
	snap, err := s.store.GetByID(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		s.logger.Error("ssr load snapshot failed", "id", id, "err", err)
		http.Error(w, "storage error", http.StatusInternalServerError)
		return
	}

	if !isCrawlerUA(r.UserAgent()) {
		_ = s.store.IncrementView(r.Context(), id)
	}

	lang := validate.NormalizeLang(r.URL.Query().Get("lang"), snap.Lang)
	title, desc, badges := s.og.BuildCardText(snap, lang)
	fullDesc := desc
	if badges != "" {
		fullDesc = desc + " — " + badges
	}

	base := s.resolveBaseURL(r)
	data := metaData{
		Title:       title + " | Frontend Internals Sandbox",
		Description: fullDesc,
		ImageURL:    fmt.Sprintf("%s/api/v1/og/%s.png?lang=%s", base, snap.ID, lang),
		PageURL:     fmt.Sprintf("%s/s/%s?lang=%s", base, snap.ID, lang),
		URLRU:       fmt.Sprintf("%s/s/%s?lang=ru", base, snap.ID),
		URLEN:       fmt.Sprintf("%s/s/%s?lang=en", base, snap.ID),
	}

	var metaBuf bytes.Buffer
	if err := ogMetaTmpl.Execute(&metaBuf, data); err != nil {
		s.logger.Error("execute og template failed", "err", err)
		http.Error(w, "template error", http.StatusInternalServerError)
		return
	}

	html := bytes.Replace(s.indexRaw, []byte("</head>"), metaBuf.Bytes(), 1)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=60")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(html)
}

func (s *Server) handleSPA(w http.ResponseWriter, r *http.Request) {
	clean := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
	if clean != "." && clean != "" && !strings.HasPrefix(clean, "..") {
		target := filepath.Join(s.cfg.StaticDir, clean)
		if info, err := os.Stat(target); err == nil && !info.IsDir() {
			if strings.HasPrefix(clean, "assets"+string(filepath.Separator)) || strings.HasPrefix(clean, "assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			s.fileSrv.ServeHTTP(w, r)
			return
		}
		if isAssetPath(clean) {
			http.NotFound(w, r)
			return
		}
	}

	// SPA fallback for /, /ru/, /en/, etc.
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(s.indexRaw)
}

func isAssetPath(clean string) bool {
	if strings.HasPrefix(clean, "assets"+string(filepath.Separator)) || strings.HasPrefix(clean, "assets/") {
		return true
	}
	switch strings.ToLower(filepath.Ext(clean)) {
	case ".js", ".mjs", ".css", ".map", ".json", ".png", ".jpg", ".jpeg", ".svg", ".webp", ".ico", ".woff", ".woff2", ".ttf":
		return true
	default:
		return false
	}
}

func (s *Server) resolveBaseURL(r *http.Request) string {
	if s.cfg.PublicBaseURL != "" {
		return s.cfg.PublicBaseURL
	}
	scheme := "http"
	if r.TLS != nil || (s.cfg.TrustProxy && strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")) {
		scheme = "https"
	}
	return scheme + "://" + r.Host
}

func (s *Server) handleSandboxHTML(w http.ResponseWriter, r *http.Request) {
	target := filepath.Join(s.cfg.StaticDir, "sandbox.html")
	data, err := os.ReadFile(target)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		if r.URL.Path == "/sandbox.html" {
			w.Header().Set("X-Frame-Options", "SAMEORIGIN")
			w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'; img-src 'none'; style-src 'none'; frame-ancestors 'self'")
		} else {
			w.Header().Set("X-Frame-Options", "DENY")
			w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'")
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) logMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		if r.URL.Path != "/healthz" {
			s.logger.Info("http_request", "method", r.Method, "path", r.URL.Path, "dur_ms", time.Since(start).Milliseconds())
		}
	})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func clientIP(r *http.Request, trustProxy bool) string {
	if trustProxy {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			if first, _, _ := strings.Cut(xff, ","); strings.TrimSpace(first) != "" {
				return strings.TrimSpace(first)
			}
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func isCrawlerUA(ua string) bool {
	low := strings.ToLower(ua)
	markers := []string{"bot", "crawler", "spider", "telegram", "twitter", "linkedin", "discord", "facebookexternalhit", "slack"}
	for _, m := range markers {
		if strings.Contains(low, m) {
			return true
		}
	}
	return false
}
