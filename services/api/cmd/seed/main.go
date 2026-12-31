package main

import (
	"context"
	"log/slog"
	"os"
	"time"

	"portsim/api/internal/composition/stack"
	"portsim/api/internal/config"
	"portsim/api/internal/etf"
	"portsim/api/internal/market"
	"portsim/api/internal/service"
	"portsim/api/internal/store"
)

func main() {
	cfg := config.Load()
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Minute)
	defer cancel()
	st, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		logger.Error("database unavailable", "error", err)
		os.Exit(1)
	}
	defer st.Close()
	if err := st.Migrate(ctx); err != nil {
		logger.Error("migration failed", "error", err)
		os.Exit(1)
	}
	etfClient := etf.NewClient()
	svc := &service.Service{Store: st, Yahoo: market.NewYahoo(), ETF: etfClient, Composition: stack.New(etfClient, logger), Logger: logger}
	if err := svc.EnsureSeed(ctx); err != nil {
		logger.Error("seed failed", "error", err)
		os.Exit(1)
	}
	logger.Info("seed complete")
}
