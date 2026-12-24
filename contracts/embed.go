package contracts

import (
	_ "embed"
	"encoding/json"
	"fmt"
)

//go:embed modules.json
var rawModulesJSON []byte

type LocalizedText struct {
	RU string `json:"ru"`
	EN string `json:"en"`
}

func (l LocalizedText) For(lang string) string {
	if lang == "en" {
		return l.EN
	}
	return l.RU
}

type ModuleLimits struct {
	MaxEvents          int `json:"maxEvents"`
	MaxStaleTimeMs     int `json:"maxStaleTimeMs"`
	MaxGcTimeMs        int `json:"maxGcTimeMs"`
	MaxAtMs            int `json:"maxAtMs"`
	MaxLatencyMs       int `json:"maxLatencyMs"`
	MaxRetryCount      int `json:"maxRetryCount"`
	MaxKeyLen          int `json:"maxKeyLen"`
	MaxObserverIdLen   int `json:"maxObserverIdLen"`
	MaxValuePreviewLen int `json:"maxValuePreviewLen"`
	MaxSteps           int `json:"maxSteps"`
	MaxCodeBytes       int `json:"maxCodeBytes,omitempty"`
}

type ModuleSpec struct {
	ID             string                   `json:"id"`
	SchemaVersion  int                      `json:"schemaVersion"`
	Mode           string                   `json:"mode"`
	SupportedModes []string                 `json:"supportedModes,omitempty"`
	Status         string                   `json:"status"`
	Title          LocalizedText            `json:"title"`
	Description    LocalizedText            `json:"description"`
	Limits         ModuleLimits             `json:"limits"`
	PresetTitles   map[string]LocalizedText `json:"presetTitles"`
}

func (m ModuleSpec) SupportsMode(mode string) bool {
	if len(m.SupportedModes) == 0 {
		return mode == m.Mode
	}
	for _, sm := range m.SupportedModes {
		if sm == mode {
			return true
		}
	}
	return false
}

type Registry struct {
	DefaultModuleID string                `json:"defaultModuleId"`
	Modules         []ModuleSpec          `json:"modules"`
	byID            map[string]ModuleSpec `json:"-"`
}

func Load() (*Registry, error) {
	var reg Registry
	if err := json.Unmarshal(rawModulesJSON, &reg); err != nil {
		return nil, fmt.Errorf("parse contracts/modules.json: %w", err)
	}
	reg.byID = make(map[string]ModuleSpec, len(reg.Modules))
	for _, m := range reg.Modules {
		reg.byID[m.ID] = m
	}
	if _, ok := reg.byID[reg.DefaultModuleID]; !ok {
		return nil, fmt.Errorf("default module %q not found in registry", reg.DefaultModuleID)
	}
	return &reg, nil
}

func (r *Registry) Get(id string) (ModuleSpec, bool) {
	m, ok := r.byID[id]
	return m, ok
}
