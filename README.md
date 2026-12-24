# Frontend Internals Sandbox

Interactive step-by-step visualizer for frontend internals. Combines a React 19 + TypeScript + Vite (FSD) frontend with a Go 1.26 stdlib + zero-CGO SQLite (WAL) backend that serves short links, SSR OpenGraph meta tags, and dynamically rendered `1200x630` PNG cards.

- **7 interactive modules, 175 sections** (25 sections per module, grouped into 5 thematic blocks).
- **Bilingual (`RU` + `EN`)** UI and content via typed i18n keys.
- **Declarative + Code modes** across all 7 modules with an isolated sandbox iframe (`/sandbox.html`).
- **Continuous timeline playback** (`playheadMs`), scrubbable progress bar, ghost-bar comparison (`vs off` / `vs on`) on pipeline modules, event log sync, `0.5x` / `1x` / `2x` speed, and keyboard shortcuts (`Space`, `←`, `→`, `R`).
- **Dual share links**: persistent `/s/{id}` links with SSR OpenGraph meta and pure-Go PNG previews (no CGO, no Chromium), plus automatic offline URL-hash fallback `#v1=...`.
- **Responsive layout**: desktop 3-column workbench, mobile drawers, light/dark themes, and lazy-loaded per-module chunks (`mod-*`, `codemirror`).

## Modules (175 Sections)

| Module ID | Title (`EN` / `RU`) | Sections | Thematic Blocks (Levels 1–5) |
| --- | --- | --- | --- |
| `query-cache` | Query Cache / Кэш запросов | 25 | Basics · Practice & Invalidation · Memory & GC · Errors & Retries · Mutations & Pagination |
| `event-loop` | Event Loop / Event Loop | 25 | Stack & Microtasks · Chains & async/await · Frames & rAF · Jank & Starvation · Timers & Scheduling |
| `react-rendering` | React Rendering / React Rendering | 25 | Render Basics · Reconciliation & Keys · Effects & Closures · Memo & Context · Concurrent & Resilience |
| `http-cache` | HTTP & Caching / HTTP и кэш | 25 | Freshness & TTL · Validation & Fallback · Headers & Isolation · Protocols & Transport · Loading & Delivery |
| `critical-rendering-path` | Rendering (CRP) / Рендеринг (CRP) | 25 | Parsing & Scripts · CSSOM & Render Tree · Layout & Paint · GPU & Compositing · Fonts & Web Vitals |
| `async-races` | Async & Races / Гонки данных | 25 | Races & Cancellation · Rate Control · Mutations & Guards · Combinators & Pools · Streams & Resilience |
| `memory-storage-workers` | Memory & Workers / Память и Workers | 25 | GC & References · Memory Leaks · Workers & Threads · Browser Storage · Tabs & Service Worker |

Each section provides a theory view (`theory`), a synchronized timeline/chronology view (`visualizer`), and a live browser-like preview (`preview`).

## Code Mode & Sandbox Isolation

All 7 modules support `mode: "code"` using CodeMirror 6 and `web/public/sandbox.html` + `web/public/sandbox-runner.js`:

- Runs inside an `<iframe sandbox="allow-scripts">` with strict `runId` and `ev.source` checks and a `600 ms` execution timeout.
- Served with `Content-Security-Policy: sandbox allow-scripts; default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'; img-src 'none'; style-src 'none'; frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`, keeping direct tab loads in an opaque `null` origin.
- Code snapshots are capped at `8192` bytes (`maxSnapshotBodyBytes = 64 KB` to allow worst-case JSON escaping). Raw user code is never emitted into SSR meta HTML or OG PNG images.

## Architecture

```text
contracts/
  modules.json              # Single source of truth: 7 modules, limits, preset titles (embedded into Go)
  embed.go                  # //go:embed loader and Registry helpers

server/
  cmd/server/               # HTTP server entrypoint
  assets/fonts/             # Embedded TTF font for pure-Go OG PNG rendering
  internal/config/          # Environment configuration
  internal/httpapi/         # Routes, CSP headers, SSR /s/{id}, /sandbox.html, SPA serving
  internal/validate/        # Strict JSON validation, canonicalization, SHA-256 dedup hash
  internal/store/           # SQLite (WAL) snapshot storage (modernc.org/sqlite)
  internal/og/              # 1200x630 PNG card renderer with LRU cache
  internal/ratelimit/       # Per-IP write rate limiter

web/
  public/                   # sandbox.html and sandbox-runner.js
  src/
    app/                    # Entrypoint and split CSS (tokens, app, stage, inspector, previews)
    pages/sandbox/          # Main page shell, module registry, and code snippets
    widgets/                # header, lesson-sidebar, query-cache-stage, event-loop-stage,
                            # react-rendering-stage, pipeline-stage
    features/               # edit-query-cache, edit-event-loop, edit-react-rendering,
                            # playback, share-snapshot, switch-locale, switch-theme
    entities/               # One slice per module + snapshot; preview metadata lives inside each entity
    shared/                 # lib/ (pipelineModule, codeSandbox, virtualClock, i18n)
                            # ui/ (BrowserPreviewFrame, CodeEditor, CodeModePanel, ComparisonBarCard,
                            # EventLogList, FlowBadge, SpanBar, StageHeader, TheoryPanel, etc.)
  tests/                    # Vitest suites (core, timeline, code mode, all 7 modules, @tanstack/query-core parity)
```

## HTTP Routes

| Method & Path | Description |
| --- | --- |
| `GET /healthz` | Readiness check (pings SQLite). |
| `POST /api/v1/snapshots` | Validates and stores a deduplicated snapshot (`64 KB` max body, rate-limited). |
| `GET /api/v1/snapshots/{id}` | Returns stored snapshot JSON by short ID. |
| `GET /api/v1/og/{file}` | Serves cached `1200x630` PNG card (`?lang=ru\|en`). |
| `GET /s/{id}` | Serves SPA HTML injected with SSR OpenGraph / Twitter meta tags. |
| `GET /sandbox.html` | Serves the sandboxed code runner HTML with `sandbox allow-scripts` CSP. |
| `GET /` | Serves static assets (`assets/*` immutable) or SPA fallback. |

## Local Development

Backend (Go 1.26+, zero-CGO SQLite):

```bash
go run ./server/cmd/server
```

Frontend (Node 24+, Vite dev server on `:5173`, proxies `/api` and `/s` to `:8080` and serves `web/public/sandbox.html` directly):

```bash
cd web
npm ci
npm run dev
```

To run the production build locally behind the Go server:

```bash
cd web && NODE_ENV=production npm run build && cd ..
go run ./server/cmd/server
```

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `ADDR` | `:8080` | Bind address for the Go HTTP server. |
| `DB_PATH` | `./data/sandbox.db` | SQLite database file path. |
| `STATIC_DIR` | `./web/dist` | Directory containing the built frontend and `sandbox.html`. |
| `PUBLIC_BASE_URL` | `""` | Canonical origin for SSR OpenGraph links (derived from request if empty). |
| `TRUST_PROXY` | `false` | Honor `X-Forwarded-Proto` when resolving request scheme (`true` in Docker). |
| `WRITE_RATE_RPM` | `20` | Per-IP sustained limit for `POST /api/v1/snapshots`. |
| `WRITE_RATE_BURST` | `10` | Per-IP burst allowance for `POST /api/v1/snapshots`. |

## Tests & Build

```bash
# Go checks
go vet ./...
go test -race -v ./...
CGO_ENABLED=0 go build -trimpath -o bin/sandbox-server ./server/cmd/server

# Frontend typecheck, unit tests, and production build
cd web
npm run typecheck
npm run test
NODE_ENV=production npm run build
```

GitHub Actions (`.github/workflows/ci.yml`) runs `web` (typecheck, test, build), `go` (vet, `test -race`, static build), and `docker` image build on pushes to `main` and pull requests targeting `main`. The repository uses SHA-256 Git object format (`GIT_DEFAULT_HASH: sha256`).

## Docker

```bash
docker build -t frontend-internals-sandbox .
docker run -d \
  -p 8080:8080 \
  -v sandbox_data:/data \
  -e PUBLIC_BASE_URL=https://your-domain.example \
  frontend-internals-sandbox
```

The container exposes port `8080`, persists SQLite data in `/data`, runs as non-root user `app`, and defines a `/healthz` healthcheck.

## Adding or Extending a Module (FSD)

1. Update module metadata, limits, `supportedModes`, and localized `presetTitles` in `contracts/modules.json`.
2. Add or update the entity slice under `web/src/entities/<module-id>/` (`model/`, `lib/`, `index.ts`). Keep scenario-specific preview metadata (`PREVIEW_META`) inside the entity so it stays in that module's lazy chunk.
3. Wire either the shared `pipeline-stage` (via `makePipelineAdapter`) or a dedicated feature/stage widget (`web/src/features/edit-<module-id>/`, `web/src/widgets/<module-id>-stage/`).
4. Register the module and its 5 `levelLabels` in `web/src/pages/sandbox/model/moduleRegistry.tsx` and add a `manualChunks` rule in `web/vite.config.ts`.
5. Add or update backend validation in `server/internal/validate/snapshot.go`, OG badge formatting in `server/internal/og/renderer.go`, and tests in `server/internal/httpapi/server_test.go` and `web/tests/`.
