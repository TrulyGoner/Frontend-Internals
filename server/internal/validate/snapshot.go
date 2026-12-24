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
	"unicode/utf8"

	"frontend-internals-sandbox/contracts"
)

var (
	safeIDRe    = regexp.MustCompile(`^[A-Za-z0-9._:-]+$`)
	shortIDRe   = regexp.MustCompile(`^[A-Za-z0-9]{6,16}$`)
	allowedKind = map[string]bool{
		"mount_observer":    true,
		"unmount_observer":  true,
		"invalidate":        true,
		"window_focus":      true,
		"go_offline":        true,
		"go_online":         true,
		"mutate_optimistic": true,
		"switch_key":        true,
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
	TargetKey  string `json:"targetKey,omitempty"`
	Exact      bool   `json:"exact,omitempty"`
}

type QueryCacheInput struct {
	PresetID             string            `json:"presetId,omitempty"`
	QueryKey             string            `json:"queryKey"`
	SiblingKeys          []string          `json:"siblingKeys,omitempty"`
	StaleTimeMs          int               `json:"staleTimeMs"`
	InfiniteStale        bool              `json:"infiniteStale,omitempty"`
	GcTimeMs             int               `json:"gcTimeMs"`
	LatencyMs            int               `json:"latencyMs"`
	RetryCount           int               `json:"retryCount"`
	FailFirstNAttempts   int               `json:"failFirstNAttempts"`
	FailFromAttempt      int               `json:"failFromAttempt,omitempty"`
	ErrorStatus          int               `json:"errorStatus,omitempty"`
	SkipRetryOn4xx       bool              `json:"skipRetryOn4xx,omitempty"`
	AbortOnUnmount       bool              `json:"abortOnUnmount,omitempty"`
	PlaceholderPrevData  bool              `json:"placeholderPrevData,omitempty"`
	CancelOnMutate       bool              `json:"cancelOnMutate,omitempty"`
	MutationFails        bool              `json:"mutationFails,omitempty"`
	RefetchOnMount       bool              `json:"refetchOnMount"`
	RefetchOnWindowFocus bool              `json:"refetchOnWindowFocus"`
	RefetchOnReconnect   *bool             `json:"refetchOnReconnect,omitempty"`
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
	if !spec.SupportsMode(req.Mode) {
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
	if req.Mode == "code" {
		canonicalInput, err = validateCodeInput(spec, req.Input, req.ModuleID == "event-loop")
	} else {
		switch req.ModuleID {
		case "query-cache":
			canonicalInput, err = validateQueryCache(spec, req.Input)
		case "event-loop":
			canonicalInput, err = validateEventLoop(spec, req.Input)
		case "react-rendering":
			canonicalInput, err = validateReactRendering(spec, req.Input)
		case "http-cache":
			canonicalInput, err = validateSimpleScenario(spec, req.Input, allowedHTTPScenario)
		case "critical-rendering-path":
			canonicalInput, err = validateSimpleScenario(spec, req.Input, allowedCRPScenario)
		case "async-races":
			canonicalInput, err = validateSimpleScenario(spec, req.Input, allowedAsyncRacesScenario)
		case "memory-storage-workers":
			canonicalInput, err = validateSimpleScenario(spec, req.Input, allowedMemoryWorkersScenario)
		default:
			return ValidatedSnapshot{}, fmt.Errorf("module %q has no validator", req.ModuleID)
		}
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
	if in.FailFromAttempt != 0 && (in.FailFromAttempt < 1 || in.FailFromAttempt > lim.MaxRetryCount+2) {
		return nil, errors.New("failFromAttempt out of range")
	}
	if in.ErrorStatus != 0 && (in.ErrorStatus < 400 || in.ErrorStatus > 599) {
		return nil, errors.New("errorStatus out of range")
	}
	if len(in.SiblingKeys) > 4 {
		return nil, errors.New("too many siblingKeys")
	}
	for i, k := range in.SiblingKeys {
		k = strings.TrimSpace(k)
		if k == "" || len([]rune(k)) > lim.MaxKeyLen {
			return nil, fmt.Errorf("siblingKeys[%d] invalid", i)
		}
		in.SiblingKeys[i] = k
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
		if ev.TargetKey != "" {
			ev.TargetKey = strings.TrimSpace(ev.TargetKey)
			if len([]rune(ev.TargetKey)) > lim.MaxKeyLen {
				return nil, fmt.Errorf("events[%d].targetKey invalid", i)
			}
		}
		if ev.Kind == "switch_key" && ev.TargetKey == "" {
			return nil, fmt.Errorf("events[%d].targetKey required for switch_key", i)
		}
		cleanEvents[i] = ev
	}
	in.Events = cleanEvents

	return json.Marshal(in)
}

var allowedELTaskKind = map[string]bool{
	"sync":            true,
	"long_task":       true,
	"chunked_task":    true,
	"microtask":       true,
	"promise_then":    true,
	"nested_micro":    true,
	"micro_storm":     true,
	"async_await":     true,
	"set_timeout":     true,
	"nested_timeout":  true,
	"set_interval":    true,
	"recursive_timer": true,
	"message_channel": true,
	"raf":             true,
	"idle_callback":   true,
}

type EventLoopTaskInput struct {
	ID         string `json:"id"`
	Kind       string `json:"kind"`
	Label      string `json:"label"`
	AtMs       int    `json:"atMs"`
	DurationMs int    `json:"durationMs"`
	DelayMs    int    `json:"delayMs,omitempty"`
	Repeats    int    `json:"repeats,omitempty"`
	Chunks     int    `json:"chunks,omitempty"`
}

type CodeInput struct {
	PresetID      string `json:"presetId,omitempty"`
	Code          string `json:"code"`
	FrameBudgetMs int    `json:"frameBudgetMs,omitempty"`
	BackgroundTab bool   `json:"backgroundTab,omitempty"`
}

func validateCodeInput(spec contracts.ModuleSpec, raw json.RawMessage, requireFrameBudget bool) ([]byte, error) {
	if len(raw) == 0 {
		return nil, errors.New("input is required")
	}
	var in CodeInput
	if err := decodeStrict(raw, &in); err != nil {
		return nil, fmt.Errorf("invalid %s code input: %w", spec.ID, err)
	}
	if in.PresetID != "" && (len(in.PresetID) > 64 || !safeIDRe.MatchString(in.PresetID)) {
		return nil, errors.New("invalid presetId")
	}
	maxBytes := spec.Limits.MaxCodeBytes
	if maxBytes <= 0 {
		maxBytes = 8192
	}
	if !utf8.ValidString(in.Code) {
		return nil, errors.New("code must be valid UTF-8")
	}
	if len(strings.TrimSpace(in.Code)) == 0 || len(in.Code) > maxBytes {
		return nil, errors.New("code length out of range")
	}
	if requireFrameBudget {
		if in.FrameBudgetMs < 8 || in.FrameBudgetMs > 100 {
			return nil, errors.New("frameBudgetMs out of range")
		}
	} else if in.FrameBudgetMs != 0 && (in.FrameBudgetMs < 8 || in.FrameBudgetMs > 100) {
		return nil, errors.New("frameBudgetMs out of range")
	}
	return json.Marshal(in)
}

type EventLoopInput struct {
	PresetID      string               `json:"presetId,omitempty"`
	FrameBudgetMs int                  `json:"frameBudgetMs"`
	BackgroundTab bool                 `json:"backgroundTab,omitempty"`
	Tasks         []EventLoopTaskInput `json:"tasks"`
}

func validateEventLoop(spec contracts.ModuleSpec, raw json.RawMessage) ([]byte, error) {
	if len(raw) == 0 {
		return nil, errors.New("input is required")
	}
	var in EventLoopInput
	if err := decodeStrict(raw, &in); err != nil {
		return nil, fmt.Errorf("invalid event-loop input: %w", err)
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
	if in.FrameBudgetMs < 8 || in.FrameBudgetMs > 100 {
		return nil, errors.New("frameBudgetMs out of range")
	}
	if len(in.Tasks) == 0 || len(in.Tasks) > lim.MaxEvents {
		return nil, errors.New("tasks count out of range")
	}
	clean := make([]EventLoopTaskInput, len(in.Tasks))
	for i, t := range in.Tasks {
		if t.ID == "" || len(t.ID) > 32 || !safeIDRe.MatchString(t.ID) {
			return nil, fmt.Errorf("tasks[%d].id invalid", i)
		}
		if !allowedELTaskKind[t.Kind] {
			return nil, fmt.Errorf("tasks[%d].kind invalid", i)
		}
		t.Label = strings.TrimSpace(t.Label)
		if t.Label == "" || len([]rune(t.Label)) > lim.MaxObserverIdLen {
			return nil, fmt.Errorf("tasks[%d].label invalid", i)
		}
		if t.AtMs < 0 || t.AtMs > lim.MaxAtMs {
			return nil, fmt.Errorf("tasks[%d].atMs out of range", i)
		}
		if t.DurationMs < 1 || t.DurationMs > lim.MaxLatencyMs {
			return nil, fmt.Errorf("tasks[%d].durationMs out of range", i)
		}
		if t.DelayMs < 0 || t.DelayMs > lim.MaxAtMs {
			return nil, fmt.Errorf("tasks[%d].delayMs out of range", i)
		}
		if t.Repeats < 0 || t.Repeats > 8 {
			return nil, fmt.Errorf("tasks[%d].repeats out of range", i)
		}
		if t.Chunks < 0 || t.Chunks > 8 {
			return nil, fmt.Errorf("tasks[%d].chunks out of range", i)
		}
		clean[i] = t
	}
	in.Tasks = clean
	return json.Marshal(in)
}

var allowedRRScenario = map[string]bool{
	"cascade":           true,
	"batching":          true,
	"bailout":           true,
	"composition":       true,
	"key_change":        true,
	"index_key":         true,
	"prop_drilling":     true,
	"conditional_mount": true,
	"effect":            true,
	"layout_effect":     true,
	"cleanup":           true,
	"strict_mode":       true,
	"stale_closure":     true,
	"effect_abort":      true,
	"insertion_effect":  true,
	"error_boundary":    true,
	"memo_unstable":     true,
	"memo_callback":     true,
	"context_all":       true,
	"context_split":     true,
	"transition":        true,
	"deferred":          true,
	"suspense_water":    true,
	"flush_sync":        true,
	"external_store":    true,
}

type ReactRenderingInput struct {
	PresetID       string `json:"presetId,omitempty"`
	Scenario       string `json:"scenario"`
	UseMemo        bool   `json:"useMemo,omitempty"`
	StableProps    bool   `json:"stableProps,omitempty"`
	StrictMode     bool   `json:"strictMode,omitempty"`
	SplitContext   bool   `json:"splitContext,omitempty"`
	ParallelFetch  bool   `json:"parallelFetch,omitempty"`
	UpdatesInBatch int    `json:"updatesInBatch,omitempty"`
}

func validateReactRendering(spec contracts.ModuleSpec, raw json.RawMessage) ([]byte, error) {
	if len(raw) == 0 {
		return nil, errors.New("input is required")
	}
	var in ReactRenderingInput
	if err := decodeStrict(raw, &in); err != nil {
		return nil, fmt.Errorf("invalid react-rendering input: %w", err)
	}
	if in.PresetID != "" {
		if len(in.PresetID) > 64 || !safeIDRe.MatchString(in.PresetID) {
			return nil, errors.New("invalid presetId")
		}
		if _, known := spec.PresetTitles[in.PresetID]; !known {
			return nil, errors.New("unknown presetId")
		}
	}
	if !allowedRRScenario[in.Scenario] {
		return nil, errors.New("invalid scenario")
	}
	if in.UpdatesInBatch < 0 || in.UpdatesInBatch > 10 {
		return nil, errors.New("updatesInBatch out of range")
	}
	return json.Marshal(in)
}

var allowedHTTPScenario = map[string]bool{
	"max_age": true, "etag_304": true, "last_modified": true, "no_cache_store": true,
	"swr": true, "immutable": true, "vary": true, "private_vs_public": true,
	"must_revalidate": true, "stale_if_error": true, "cache_busting_hash": true,
	"s_maxage_cdn": true, "tcp_tls": true, "http1_hol": true, "http2_mux": true,
	"cors_preflight": true, "cors_max_age": true, "preconnect": true, "gzip_brotli": true,
	"http3_quic": true, "keep_alive_reuse": true, "range_206": true,
	"link_preload": true, "early_hints_103": true, "bfcache_restore": true,
}

var allowedCRPScenario = map[string]bool{
	"blocking_script": true, "async_defer": true, "blocking_css": true,
	"full_pipeline": true, "paint_only": true, "gpu_only": true,
	"dom_cssom_tree": true, "selector_recalc": true, "script_module_defer": true,
	"preload_vs_prefetch": true, "media_attr_css": true, "decode_async_image": true,
	"thrashing": true, "batch_dom": true, "will_change": true,
	"fout_foit": true, "cls": true, "content_vis": true,
	"contain_layout": true, "aspect_ratio_skeleton": true, "font_fallback_metrics": true,
	"implicit_layers": true, "inp_interaction": true, "lcp_priority": true,
	"backdrop_filter_cost": true,
}

var allowedAsyncRacesScenario = map[string]bool{
	"search_race": true, "abort_controller": true, "ignore_flag": true,
	"debounce": true, "throttle": true, "double_submit": true,
	"request_seq_token": true, "leading_vs_trailing": true, "retry_jitter": true,
	"optimistic_rollback_race": true, "unmount_setstate_guard": true, "single_flight_refresh": true,
	"promise_all": true, "promise_all_settled": true, "promise_race_timeout": true,
	"concurrency_pool": true, "short_polling": true, "realtime_compare": true,
	"promise_any_mirrors": true, "promise_all_abort": true, "circuit_breaker": true,
	"queue_backpressure": true, "sse_last_event_id": true, "ws_heartbeat_ping": true,
	"offline_mutation_queue": true,
}

var allowedMemoryWorkersScenario = map[string]bool{
	"mark_sweep": true, "listener_leak": true, "detached_dom": true,
	"weakmap": true, "web_worker": true, "structured_clone": true,
	"generational_gc": true, "closure_scope_leak": true, "timer_interval_leak": true,
	"console_log_leak": true, "weakref_finalization": true, "bounded_lru_cache": true,
	"transferable": true, "broadcast_channel": true, "localstorage_block": true,
	"indexeddb_async": true, "sw_strategy": true, "sw_lifecycle": true,
	"shared_array_buffer": true, "shared_worker_hub": true, "storage_event_sync": true,
	"cookie_vs_storage": true, "opfs_fast_io": true, "storage_quota_estimate": true,
	"sw_navigation_preload": true,
}

type SimpleScenarioInput struct {
	PresetID string            `json:"presetId,omitempty"`
	Scenario string            `json:"scenario"`
	Flags    map[string]bool   `json:"flags,omitempty"`
}

func validateSimpleScenario(spec contracts.ModuleSpec, raw json.RawMessage, allowed map[string]bool) ([]byte, error) {
	if len(raw) == 0 {
		return nil, errors.New("input is required")
	}
	var in SimpleScenarioInput
	if err := decodeStrict(raw, &in); err != nil {
		return nil, fmt.Errorf("invalid %s input: %w", spec.ID, err)
	}
	if in.PresetID != "" {
		if len(in.PresetID) > 64 || !safeIDRe.MatchString(in.PresetID) {
			return nil, errors.New("invalid presetId")
		}
		if _, known := spec.PresetTitles[in.PresetID]; !known {
			return nil, errors.New("unknown presetId")
		}
	}
	if !allowed[in.Scenario] {
		return nil, errors.New("invalid scenario")
	}
	if len(in.Flags) > 8 {
		return nil, errors.New("too many flags")
	}
	return json.Marshal(in)
}
