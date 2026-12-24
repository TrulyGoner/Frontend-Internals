import type { SandboxModule } from '@shared/lib';
import { translateEventLoop } from './lib/i18n';
import { runEventLoopEngine } from './model/engine';
import { EVENT_LOOP_PRESETS } from './model/presets';
import { validateEventLoopInput } from './model/schema';
import type { EventLoopInput, EventLoopState } from './model/types';

export const eventLoopModule: SandboxModule<EventLoopInput, EventLoopState> = {
  id: 'event-loop',
  schemaVersion: 1,
  mode: 'declarative',
  presets: EVENT_LOOP_PRESETS,
  validateInput: validateEventLoopInput,
  run: runEventLoopEngine,
  translate: translateEventLoop,
};

export { tEL, translateEventLoop, type EventLoopDictKey } from './lib/i18n';
export {
  buildTraceFromCodeEvents,
  DEFAULT_CODE_SNIPPETS,
  MAX_CODE_BYTES,
  MAX_RECORDED_EVENTS,
  runCodeInSandbox,
  SANDBOX_TIMEOUT_MS,
  validateEventLoopCodeInput,
  validateRecordedEvents,
  type EventLoopCodeInput,
  type RecordedCodeEvent,
  type RecordedCodeEventKind,
  type SandboxRunResult,
} from './model/codeRunner';
export { runEventLoopEngine } from './model/engine';
export { EVENT_LOOP_PRESETS } from './model/presets';
export { EVENT_LOOP_LIMITS, validateEventLoopInput } from './model/schema';
export { getEventLoopTheory } from './model/theory';
export type {
  EventLoopInput,
  EventLoopLaneSpan,
  EventLoopState,
  EventLoopTaskInput,
  EventLoopTaskKind,
  QueueItem,
  StackFrame,
  WebApiTimer,
} from './model/types';
