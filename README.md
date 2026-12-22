# Frontend Internals Sandbox

Interactive step-by-step visualizer for frontend internals (React 19 + TypeScript + Vite frontend, Go stdlib + SQLite WAL + pure-Go OG PNG backend).

- **Bilingual (`RU` + `EN`)** with instant switching via typed i18n keys.
- **Modular architecture**: add modules one by one (`query-cache` first, then `css-stacking-context`, `event-loop`, `react-reconciliation`).
- **Dual share links**: short links `/s/{id}` with SSR OpenGraph meta tags and dynamic `1200x630` PNG cards (no CGO / no Chromium), plus automatic offline URL-hash fallback `#v1=...`.
- **Declarative mode** now, schema-versioned seam for future code mode.

## Local Development

Backend (Go 1.26+, zero-CGO SQLite):

```bash
go run ./server/cmd/server
```

Frontend (Vite dev server proxies `/api` and `/s` to `:8080`):

```bash
cd web
npm install
npm run dev
```

## Tests & Build

```bash
# Go tests
go vet ./... && go test ./...

# Frontend typecheck, unit tests (including @tanstack/query-core parity checks), and build
cd web && npm run typecheck && npm run test && npm run build
```

## Hosting (Single Container + SQLite Volume)

```bash
docker build -t frontend-internals-sandbox .
docker run -d -p 8080:8080 -v sandbox_data:/data -e PUBLIC_BASE_URL=https://your-domain.example frontend-internals-sandbox
```

## Adding the Next Module (FSD)

1. Add module metadata, limits, and localized preset titles to `contracts/modules.json`.
2. Add entity slice `web/src/entities/<module-id>/` (`model/`, `lib/`, `index.ts`).
3. Add editor feature `web/src/features/edit-<module-id>/` and stage widget `web/src/widgets/<module-id>-stage/`.
4. Register its validator case in `server/internal/validate/snapshot.go`.
