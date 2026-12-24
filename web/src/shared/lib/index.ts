export type { Dictionary, I18nTextRef, Locale } from './types';
export type {
  ExecutionTrace,
  InputMode,
  LessonLevel,
  SandboxModule,
  ScenarioPreset,
  ShareEnvelope,
  StateChange,
  TheoryEntry,
  TraceEvent,
  TraceStep,
  ValidationResult,
} from './sandboxTypes';
export type {
  PipelineColumn,
  PipelineItem,
  PipelinePreviewCardMeta,
  PipelinePreviewHeapMeta,
  PipelinePreviewMeta,
  PipelineSpan,
  PipelineState,
  PipelineTone,
} from './pipelineTypes';
export {
  createPipelineModule,
  type PipelineDiffDef,
  type PipelineModuleConfig,
  type PipelineScenarioInput,
  type PipelineScenarioMeta,
  type PipelineStepDef,
} from './pipelineModule';
export {
  executeInSandboxIframe,
  SHARED_MAX_CODE_BYTES,
  SHARED_SANDBOX_TIMEOUT_MS,
  validateSimpleCodeInput,
  type CodeSnippet,
  type RawSandboxReply,
  type SandboxDslKind,
  type SimpleCodeInput,
} from './codeSandbox';
export { VirtualClock, type ScheduledItem } from './virtualClock';
export {
  detectInitialLocale,
  formatTemplate,
  persistLocale,
  tShell,
  type ShellDictKey,
} from './i18n';
