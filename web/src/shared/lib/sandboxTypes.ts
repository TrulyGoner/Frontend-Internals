import type { I18nTextRef, Locale } from './types';

export type { I18nTextRef, Locale };
export type InputMode = 'declarative' | 'code';

export interface TheoryEntry {
  title: string;
  summary: string;
  mechanics: string[];
  gotcha: string;
  takeaway: string;
  code: string;
}

export interface TraceEvent {
  id: string;
  atMs: number;
  actor: string;
  kind: string;
  payload?: Record<string, unknown>;
}

export interface StateChange {
  path: string;
  kind: 'added' | 'updated' | 'removed';
  label: I18nTextRef;
}

export interface TraceStep<TState> {
  index: number;
  atMs: number;
  trigger: TraceEvent;
  title: I18nTextRef;
  explanation: I18nTextRef;
  state: TState;
  changes: StateChange[];
}

export interface ExecutionTrace<TState> {
  schemaVersion: number;
  moduleId: string;
  steps: TraceStep<TState>[];
  truncated: boolean;
  warnings: I18nTextRef[];
}

export type LessonLevel = 1 | 2 | 3 | 4 | 5;

export interface ScenarioPreset<TInput> {
  id: string;
  level: LessonLevel;
  order: number;
  category: 'basics' | 'bug' | 'pattern' | 'edge';
  titleKey: string;
  summaryKey: string;
  input: TInput;
}

export interface ShareEnvelope<TInput> {
  v: number;
  m: string;
  mode: InputMode;
  lang: Locale;
  s: number;
  i: TInput;
}

export type ValidationResult<TInput> =
  | { ok: true; value: TInput }
  | { ok: false; errorKey: string };

export interface SandboxModule<TInput, TState> {
  id: string;
  schemaVersion: number;
  mode: InputMode;
  presets: ScenarioPreset<TInput>[];
  validateInput: (raw: unknown) => ValidationResult<TInput>;
  run: (input: TInput) => ExecutionTrace<TState>;
  translate: (locale: Locale, ref: I18nTextRef) => string;
}
