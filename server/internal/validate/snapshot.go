package validate

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"

	"frontend-internals-sandbox/contracts"
)

var (
	safeIDRe    = regexp.MustCompile(`^[A-Za-z0-9._:-]+$`)
	shortIDRe   = regexp.MustCompile(`^[A-Za-z0-9]{6,16}$`)
	allowedKind = map[string]bool{
		"mount_observer":   true,
		"unmount_observer": true,
		"invalidate":       true,
		"window_focus":     true,
	}
)

type CreateSnapshotRequest struct {
	ModuleID      string          `json:"moduleId"`
	SchemaVersion int             `json:"schemaVersion"`
	Mode          string          `json:"mode"`
	Lang          string          `json:"lang"`
	StepIndex     int             `json:"stepIndex"`
	Input         json.RawMessage `json:"input"`
}

type QueryEventInput struct {
	ID         string `json:"id"`
	AtMs       int    `json:"atMs"`
	Kind       string `json:"kind"`
	ObserverID string `json:"observerId,omitempty"`
}

type QueryCacheInput struct {
	PresetID             string            `json:"presetId,omitempty"`
	QueryKey             string            `json:"queryKey"`
	StaleTimeMs          int               `json:"staleTimeMs"`
	GcTimeMs             int               `json:"gcTimeMs"`
	LatencyMs            int               `json:"latencyMs"`
	RetryCount           int               `json:"retryCount"`
	FailFirstNAttempts   int               `json:"failFirstNAttempts"`
	RefetchOnMount       bool              `json:"refetchOnMount"`
	RefetchOnWindowFocus bool              `json:"refetchOnWindowFocus"`
	Events               []QueryEventInput `json:"events"`
}

type ValidatedSnapshot struct {
	ModuleID      string
	SchemaVersion int
	Mode          string
	Lang          string
	StepIndex     int
	CanonicalJSON string
	PayloadHash   string
}

func IsValidShortID(id string) bool {
	return shortIDRe.MatchString(id)
}

func NormalizeLang(raw string, fallback string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "en":
		return "en"
	case "ru":
		return "ru"
	default:
		if fallback == "en" {
			return "en"
		}
		return "ru"
	}
}

func decodeStrict(raw []byte, dst any) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	var trailing any
	if err := dec.Decode(&trailing); !errors.Is(err, io.EOF) {
		return errors.New("trailing data after JSON value")
	}
	return nil
}

func SnapshotRequest(reg *contracts.Registry, rawBody []byte) (ValidatedSnapshot, error) {
	var req CreateSnapshotRequest
	if err := decodeStrict(rawBody, &req); err != nil {
		return ValidatedSnapshot{}, fmt.Errorf("invalid request JSON: %w", err)
	}

	spec, ok := reg.Get(req.ModuleID)
	if !ok {
		return ValidatedSnapshot{}, fmt.Errorf("unknown moduleId %q", req.ModuleID)
	}
	if req.SchemaVersion != spec.SchemaVersion {
		return ValidatedSnapshot{}, fmt.Errorf("unsupported schemaVersion %d", req.SchemaVersion)
	}
	if req.Mode != "declarative" {
		return ValidatedSnapshot{}, fmt.Errorf("unsupported mode %q", req.Mode)
	}
	if req.Lang != "ru" && req.Lang != "en" {
		return ValidatedSnapshot{}, fmt.Errorf("unsupported lang %q", req.Lang)
	}
	if req.StepIndex < 0 || req.StepIndex >= spec.Limits.MaxSteps {
		return ValidatedSnapshot{}, errors.New("stepIndex out of range")
	}

	var canonicalInput []byte
	var err error
	switch req.ModuleID {
	case "query-cache":
		canonicalInput, err = validateQueryCache(spec, req.Input)
	default:
		return ValidatedSnapshot{}, fmt.Errorf("module %q has no validator", req.ModuleID)
	}
	if err != nil {
		return ValidatedSnapshot{}, err
	}

	// Include module, version, mode, step, and canonical input in dedup hash.
	// Language is omitted from hash only if we want shared links across locales,
	// or kept so default OG matches creator's locale; here we include lang for exact UX parity.
	envelope := struct {
		ModuleID      string          `json:"moduleId"`
		SchemaVersion int             `json:"schemaVersion"`
		Mode          string          `json:"mode"`
		Lang          string          `json:"lang"`
		StepIndex     int             `json:"stepIndex"`
		Input         json.RawMessage `json:"input"`
	}{
		ModuleID:      req.ModuleID,
		SchemaVersion: req.SchemaVersion,
		Mode:          req.Mode,
		Lang:          req.Lang,
		StepIndex:     req.StepIndex,
		Input:         canonicalInput,
	}
	hashBytes, err := json.Marshal(envelope)
	if err != nil {
		return ValidatedSnapshot{}, err
	}
	sum := sha256.Sum256(hashBytes)

	return ValidatedSnapshot{
		ModuleID:      req.ModuleID,
		SchemaVersion: req.SchemaVersion,
		Mode:          req.Mode,
		Lang:          req.Lang,
		StepIndex:     req.StepIndex,
		CanonicalJSON: string(canonicalInput),
		PayloadHash:   hex.EncodeToString(sum[:]),
	}, nil
}

func validateQueryCache(spec contracts.ModuleSpec, raw json.RawMessage) ([]byte, error) {
	if len(raw) == 0 {
		return nil, errors.New("input is required")
	}
	var in QueryCacheInput
	if err := decodeStrict(raw, &in); err != nil {
		return nil, fmt.Errorf("invalid query-cache input: %w", err)
	}
	lim := spec.Limits
	if in.PresetID != "" {
		if len(in.PresetID) > 64 || !safeIDRe.MatchString(in.PresetID) {
			return nil, errors.New("invalid presetId")
		}
		if _, known := spec.PresetTitles[in.PresetID]; !known {
			return nil, errors.New("unknown presetId")
		}
	}
	in.QueryKey = strings.TrimSpace(in.QueryKey)
	if in.QueryKey == "" || len([]rune(in.QueryKey)) > lim.MaxKeyLen {
		return nil, errors.New("invalid queryKey")
	}
	if in.StaleTimeMs < 0 || in.StaleTimeMs > lim.MaxStaleTimeMs {
		return nil, errors.New("staleTimeMs out of range")
	}
	if in.GcTimeMs < 0 || in.GcTimeMs > lim.MaxGcTimeMs {
		return nil, errors.New("gcTimeMs out of range")
	}
	if in.LatencyMs < 50 || in.LatencyMs > lim.MaxLatencyMs {
		return nil, errors.New("latencyMs out of range")
	}
	if in.RetryCount < 0 || in.RetryCount > lim.MaxRetryCount {
		return nil, errors.New("retryCount out of range")
	}
	if in.FailFirstNAttempts < 0 || in.FailFirstNAttempts > lim.MaxRetryCount+1 {
		return nil, errors.New("failFirstNAttempts out of range")
	}
	if len(in.Events) == 0 || len(in.Events) > lim.MaxEvents {
		return nil, errors.New("events count out of range")
	}

	cleanEvents := make([]QueryEventInput, len(in.Events))
	for i, ev := range in.Events {
		if ev.ID == "" || len(ev.ID) > 32 || !safeIDRe.MatchString(ev.ID) {
			return nil, fmt.Errorf("events[%d].id invalid", i)
		}
		if ev.AtMs < 0 || ev.AtMs > lim.MaxAtMs {
			return nil, fmt.Errorf("events[%d].atMs out of range", i)
		}
		if !allowedKind[ev.Kind] {
			return nil, fmt.Errorf("events[%d].kind invalid", i)
		}
		if ev.Kind == "mount_observer" || ev.Kind == "unmount_observer" {
			ev.ObserverID = strings.TrimSpace(ev.ObserverID)
			if ev.ObserverID == "" || len([]rune(ev.ObserverID)) > lim.MaxObserverIdLen {
				return nil, fmt.Errorf("events[%d].observerId invalid", i)
			}
		} else {
			ev.ObserverID = ""
		}
		cleanEvents[i] = ev
	}
	in.Events = cleanEvents

	return json.Marshal(in)
}
