package store

import (
	"context"
	"crypto/rand"
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	"math/big"
	"os"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite"

	"frontend-internals-sandbox/server/internal/validate"
)

//go:embed migrations/001_init.sql
var initMigrationSQL string

const base62Alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

var ErrNotFound = errors.New("snapshot not found")

type Snapshot struct {
	ID            string
	ModuleID      string
	SchemaVersion int
	Mode          string
	Lang          string
	PayloadHash   string
	PayloadJSON   string
	StepIndex     int
	CreatedAt     string
	ViewCount     int
}

type SQLiteStore struct {
	db *sql.DB
}

func OpenSQLite(dbPath string) (*SQLiteStore, error) {
	if dbPath != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
			return nil, fmt.Errorf("mkdir db dir: %w", err)
		}
	}
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	// Single writer connection keeps SQLite WAL predictable under concurrency.
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)

	pragmas := []string{
		"PRAGMA journal_mode=WAL;",
		"PRAGMA busy_timeout=5000;",
		"PRAGMA foreign_keys=ON;",
		"PRAGMA synchronous=NORMAL;",
	}
	for _, p := range pragmas {
		if _, err := db.Exec(p); err != nil {
			_ = db.Close()
			return nil, fmt.Errorf("exec %s: %w", p, err)
		}
	}
	if _, err := db.Exec(initMigrationSQL); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("run migration: %w", err)
	}
	return &SQLiteStore{db: db}, nil
}

func (s *SQLiteStore) Close() error {
	return s.db.Close()
}

func (s *SQLiteStore) Ping(ctx context.Context) error {
	return s.db.PingContext(ctx)
}

func (s *SQLiteStore) CreateOrGet(ctx context.Context, v validate.ValidatedSnapshot) (string, bool, error) {
	var existingID string
	err := s.db.QueryRowContext(
		ctx,
		`SELECT id FROM snapshots WHERE payload_hash = ?`,
		v.PayloadHash,
	).Scan(&existingID)
	if err == nil {
		return existingID, true, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return "", false, fmt.Errorf("lookup payload_hash: %w", err)
	}

	now := time.Now().UTC().Format(time.RFC3339)
	for attempt := 0; attempt < 5; attempt++ {
		id, err := generateShortID(8)
		if err != nil {
			return "", false, fmt.Errorf("generate id: %w", err)
		}
		_, err = s.db.ExecContext(
			ctx,
			`INSERT INTO snapshots (id, module_id, schema_version, mode, lang, payload_hash, payload_json, step_index, created_at, view_count)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
			 ON CONFLICT(payload_hash) DO NOTHING`,
			id, v.ModuleID, v.SchemaVersion, v.Mode, v.Lang, v.PayloadHash, v.CanonicalJSON, v.StepIndex, now,
		)
		if err != nil {
			// Rare ID collision: retry with a new random ID.
			continue
		}
		var storedID string
		if err := s.db.QueryRowContext(ctx, `SELECT id FROM snapshots WHERE payload_hash = ?`, v.PayloadHash).Scan(&storedID); err != nil {
			return "", false, fmt.Errorf("confirm insert: %w", err)
		}
		return storedID, storedID != id, nil
	}
	return "", false, errors.New("failed to allocate unique snapshot id")
}

func (s *SQLiteStore) GetByID(ctx context.Context, id string) (Snapshot, error) {
	var snap Snapshot
	err := s.db.QueryRowContext(
		ctx,
		`SELECT id, module_id, schema_version, mode, lang, payload_hash, payload_json, step_index, created_at, view_count
		 FROM snapshots WHERE id = ?`,
		id,
	).Scan(
		&snap.ID,
		&snap.ModuleID,
		&snap.SchemaVersion,
		&snap.Mode,
		&snap.Lang,
		&snap.PayloadHash,
		&snap.PayloadJSON,
		&snap.StepIndex,
		&snap.CreatedAt,
		&snap.ViewCount,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return Snapshot{}, ErrNotFound
	}
	if err != nil {
		return Snapshot{}, fmt.Errorf("query snapshot: %w", err)
	}
	return snap, nil
}

func (s *SQLiteStore) IncrementView(ctx context.Context, id string) error {
	_, err := s.db.ExecContext(ctx, `UPDATE snapshots SET view_count = view_count + 1 WHERE id = ?`, id)
	return err
}

func generateShortID(length int) (string, error) {
	out := make([]byte, length)
	max := big.NewInt(int64(len(base62Alphabet)))
	for i := range out {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			return "", err
		}
		out[i] = base62Alphabet[n.Int64()]
	}
	return string(out), nil
}
