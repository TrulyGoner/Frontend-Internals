package config

import (
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Addr          string
	DBPath        string
	StaticDir     string
	PublicBaseURL string
	TrustProxy    bool
	WriteRPM      int
	WriteBurst    int
}

func Load() Config {
	return Config{
		Addr:          envOr("ADDR", ":8080"),
		DBPath:        envOr("DB_PATH", "./data/sandbox.db"),
		StaticDir:     envOr("STATIC_DIR", "./web/dist"),
		PublicBaseURL: strings.TrimRight(os.Getenv("PUBLIC_BASE_URL"), "/"),
		TrustProxy:    envBool("TRUST_PROXY", false),
		WriteRPM:      envInt("WRITE_RATE_RPM", 20),
		WriteBurst:    envInt("WRITE_RATE_BURST", 10),
	}
}

func envOr(key, fallback string) string {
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

func envInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 {
		return fallback
	}
	return n
}
