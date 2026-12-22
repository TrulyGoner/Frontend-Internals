FROM node:24-alpine AS web-builder
WORKDIR /app
COPY contracts ./contracts
COPY web/package.json web/package-lock.json ./web/
RUN cd web && npm ci
COPY web ./web
RUN cd web && NODE_ENV=production npm run build

FROM golang:1.26-alpine AS go-builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY contracts ./contracts
COPY server ./server
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/sandbox-server ./server/cmd/server

FROM alpine:3.21
RUN apk add --no-cache ca-certificates && adduser -D -u 10001 app
WORKDIR /app
COPY --from=go-builder /out/sandbox-server ./sandbox-server
COPY --from=web-builder /app/web/dist ./web/dist
RUN mkdir -p /data && chown app:app /data
USER app

ENV ADDR=:8080 \
    DB_PATH=/data/sandbox.db \
    STATIC_DIR=/app/web/dist \
    TRUST_PROXY=true

EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
ENTRYPOINT ["./sandbox-server"]
