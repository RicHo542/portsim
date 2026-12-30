package config

import (
	"os"
	"strconv"
	"strings"
)

type Config struct {
	DatabaseURL string
	Port        string
	SeedDemo    bool
	LogLevel    string
}

func Load() Config {
	cfg := Config{
		DatabaseURL: env("DATABASE_URL", "postgres://portsim:portsim@localhost:55432/portsim?sslmode=disable"),
		Port:        env("PORT", "8080"),
		SeedDemo:    envBool("SEED_DEMO", true),
		LogLevel:    strings.ToLower(env("LOG_LEVEL", "info")),
	}
	return cfg
}

func env(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func envBool(key string, fallback bool) bool {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		return fallback
	}
	return b
}
