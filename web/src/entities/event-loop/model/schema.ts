import contracts from '../../../../../contracts/modules.json';
import type { ValidationResult } from '@shared/lib';
import type { EventLoopInput, EventLoopTaskInput, EventLoopTaskKind } from './types';

const spec = contracts.modules.find((m) => m.id === 'event-loop')!;
export const EVENT_LOOP_LIMITS = spec.limits;

const ALLOWED_KINDS = new Set<EventLoopTaskKind>([
  'sync',
  'long_task',
  'chunked_task',
  'microtask',
  'promise_then',
  'nested_micro',
  'micro_storm',
  'async_await',
  'set_timeout',
  'nested_timeout',
  'set_interval',
  'recursive_timer',
  'message_channel',
  'raf',
  'idle_callback',
]);

const SAFE_ID_RE = /^[A-Za-z0-9._:-]+$/;

function isInt(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= min && val <= max;
}

export function validateEventLoopInput(raw: unknown): ValidationResult<EventLoopInput> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errorKey: 'err.invalidObject' };
  }
  const obj = raw as Record<string, unknown>;
  const { presetId, frameBudgetMs, backgroundTab, tasks } = obj;

  if (presetId !== undefined && (typeof presetId !== 'string' || presetId.length > 64 || !SAFE_ID_RE.test(presetId))) {
    return { ok: false, errorKey: 'err.invalidPresetId' };
  }
  if (!isInt(frameBudgetMs, 8, 100)) {
    return { ok: false, errorKey: 'err.invalidFrameBudget' };
  }
  if (backgroundTab !== undefined && typeof backgroundTab !== 'boolean') {
    return { ok: false, errorKey: 'err.invalidBoolean' };
  }
  if (!Array.isArray(tasks) || tasks.length === 0 || tasks.length > EVENT_LOOP_LIMITS.maxEvents) {
    return { ok: false, errorKey: 'err.invalidTasks' };
  }

  const cleanTasks: EventLoopTaskInput[] = [];
  for (const rawTask of tasks) {
    if (typeof rawTask !== 'object' || rawTask === null || Array.isArray(rawTask)) {
      return { ok: false, errorKey: 'err.invalidTaskItem' };
    }
    const t = rawTask as Record<string, unknown>;
    if (typeof t.id !== 'string' || t.id.length === 0 || t.id.length > 32 || !SAFE_ID_RE.test(t.id)) {
      return { ok: false, errorKey: 'err.invalidTaskItem' };
    }
    if (typeof t.kind !== 'string' || !ALLOWED_KINDS.has(t.kind as EventLoopTaskKind)) {
      return { ok: false, errorKey: 'err.invalidTaskKind' };
    }
    if (typeof t.label !== 'string' || t.label.trim().length === 0 || t.label.length > EVENT_LOOP_LIMITS.maxObserverIdLen) {
      return { ok: false, errorKey: 'err.invalidLabel' };
    }
    if (!isInt(t.atMs, 0, EVENT_LOOP_LIMITS.maxAtMs)) {
      return { ok: false, errorKey: 'err.invalidTime' };
    }
    if (!isInt(t.durationMs, 1, EVENT_LOOP_LIMITS.maxLatencyMs)) {
      return { ok: false, errorKey: 'err.invalidDuration' };
    }
    if (t.delayMs !== undefined && !isInt(t.delayMs, 0, EVENT_LOOP_LIMITS.maxAtMs)) {
      return { ok: false, errorKey: 'err.invalidDelay' };
    }
    if (t.repeats !== undefined && !isInt(t.repeats, 0, 8)) {
      return { ok: false, errorKey: 'err.invalidRepeats' };
    }
    if (t.chunks !== undefined && !isInt(t.chunks, 0, 8)) {
      return { ok: false, errorKey: 'err.invalidChunks' };
    }
    cleanTasks.push({
      id: t.id,
      kind: t.kind as EventLoopTaskKind,
      label: t.label.trim(),
      atMs: t.atMs,
      durationMs: t.durationMs,
      ...(t.delayMs !== undefined ? { delayMs: t.delayMs } : {}),
      ...(t.repeats !== undefined ? { repeats: t.repeats } : {}),
      ...(t.chunks !== undefined ? { chunks: t.chunks } : {}),
    });
  }

  return {
    ok: true,
    value: {
      ...(presetId !== undefined ? { presetId } : {}),
      frameBudgetMs,
      ...(backgroundTab !== undefined ? { backgroundTab } : {}),
      tasks: cleanTasks,
    },
  };
}
