export type { Dictionary, I18nTextRef, Locale } from './types';
export type {
  ExecutionTrace,
  InputMode,
  SandboxModule,
  ScenarioPreset,
  ShareEnvelope,
  StateChange,
  TheoryEntry,
  TraceEvent,
  TraceStep,
  ValidationResult,
} from './sandboxTypes';
export { VirtualClock, type ScheduledItem } from './virtualClock';
export {
  detectInitialLocale,
  formatTemplate,
  persistLocale,
  tShell,
  type ShellDictKey,
} from './i18n';
