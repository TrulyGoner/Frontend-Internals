package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"frontend-internals-sandbox/contracts"
	"frontend-internals-sandbox/server/internal/config"
	"frontend-internals-sandbox/server/internal/httpapi"
	"frontend-internals-sandbox/server/internal/og"
	"frontend-internals-sandbox/server/internal/ratelimit"
	"frontend-internals-sandbox/server/internal/store"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg := config.Load()

	reg, err := contracts.Load()
	if err != nil {
		logger.Error("load contracts failed", "err", err)
		os.Exit(1)
	}

	st, err := store.OpenSQLite(cfg.DBPath)
	if err != nil {
		logger.Error("open sqlite failed", "err", err)
		os.Exit(1)
	}
	defer func() { _ = st.Close() }()

	renderer, err := og.NewRenderer(reg)
	if err != nil {
		logger.Error("init og renderer failed", "err", err)
		os.Exit(1)
	}

	limiter := ratelimit.New(cfg.WriteRPM, cfg.WriteBurst)
	defer limiter.Close()

	api, err := httpapi.NewServer(cfg, reg, st, renderer, limiter, logger)
	if err != nil {
		logger.Error("init http api failed", "err", err)
		os.Exit(1)
	}

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           api.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go func() {
		logger.Info("server_start", "addr", cfg.Addr, "db", cfg.DBPath, "static", cfg.StaticDir)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("server_listen_failed", "err", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("server_shutdown_failed", "err", err)
	}
	logger.Info("server_stopped")
}
