import {
  executeInSandboxIframe,
  SHARED_MAX_CODE_BYTES,
  SHARED_SANDBOX_TIMEOUT_MS,
  type ExecutionTrace,
  type TraceStep,
  type ValidationResult,
} from '@shared/lib';
import type { EventLoopState } from './types';

export interface EventLoopCodeInput {
  presetId?: string;
  code: string;
  frameBudgetMs: number;
  backgroundTab?: boolean;
}

export type RecordedCodeEventKind =
  | 'sync'
  | 'log'
  | 'microtask'
  | 'promise_then'
  | 'set_timeout'
  | 'set_interval'
  | 'raf'
  | 'idle_callback'
  | 'message_channel';

export interface RecordedCodeEvent {
  seq: number;
  kind: RecordedCodeEventKind;
  label: string;
  delayMs: number;
  durationMs: number;
}

export type SandboxRunResult =
  | { ok: true; events: RecordedCodeEvent[]; truncated: boolean }
  | { ok: false; error: string; events: RecordedCodeEvent[]; truncated: boolean };

export const MAX_CODE_BYTES = SHARED_MAX_CODE_BYTES;
export const MAX_RECORDED_EVENTS = 100;
export const SANDBOX_TIMEOUT_MS = SHARED_SANDBOX_TIMEOUT_MS;
const MAX_LABEL_LEN = 64;
const SAFE_ID_RE = /^[A-Za-z0-9._:-]+$/;

const ALLOWED_KINDS = new Set<string>([
  'sync',
  'log',
  'microtask',
  'promise_then',
  'set_timeout',
  'set_interval',
  'raf',
  'idle_callback',
  'message_channel',
]);

export const DEFAULT_CODE_SNIPPETS: ReadonlyArray<{
  id: string;
  label: { ru: string; en: string };
  code: string;
}> = [
  {
    id: 'promise-vs-timeout',
    label: { ru: 'Promise vs setTimeout', en: 'Promise vs setTimeout' },
    code: [
      "console.log('1: sync start');",
      '',
      'setTimeout(function timeoutCb() {',
      "  console.log('4: setTimeout');",
      '}, 0);',
      '',
      'Promise.resolve().then(function microCb() {',
      "  console.log('3: Promise.then');",
      '});',
      '',
      "console.log('2: sync end');",
    ].join('\n'),
  },
  {
    id: 'async-await',
    label: { ru: 'async / await', en: 'async / await' },
    code: [
      'async function load() {',
      "  console.log('A: before await');",
      '  await Promise.resolve();',
      "  console.log('C: after await');",
      '}',
      '',
      'load();',
      "console.log('B: sync after call');",
    ].join('\n'),
  },
  {
    id: 'nested-microtasks',
    label: { ru: 'Вложенные микрозадачи', en: 'Nested microtasks' },
    code: [
      'setTimeout(function macro() {',
      "  console.log('macro');",
      '}, 0);',
      '',
      'queueMicrotask(function outerMicro() {',
      "  console.log('micro 1');",
      '  queueMicrotask(function innerMicro() {',
      "    console.log('micro 2');",
      '  });',
      '});',
      '',
      'requestAnimationFrame(function paint() {',
      "  console.log('rAF');",
      '});',
    ].join('\n'),
  },
];

export function validateEventLoopCodeInput(raw: unknown): ValidationResult<EventLoopCodeInput> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errorKey: 'err.invalidObject' };
  }
  const obj = raw as Record<string, unknown>;
  const { presetId, code, frameBudgetMs, backgroundTab } = obj;
  if (presetId !== undefined && (typeof presetId !== 'string' || presetId.length > 64 || !SAFE_ID_RE.test(presetId))) {
    return { ok: false, errorKey: 'err.invalidPresetId' };
  }
  if (typeof code !== 'string') {
    return { ok: false, errorKey: 'err.invalidCode' };
  }
  const byteLen = new TextEncoder().encode(code).byteLength;
  if (code.trim().length === 0 || byteLen > MAX_CODE_BYTES) {
    return { ok: false, errorKey: 'err.invalidCode' };
  }
  if (typeof frameBudgetMs !== 'number' || !Number.isInteger(frameBudgetMs) || frameBudgetMs < 8 || frameBudgetMs > 100) {
    return { ok: false, errorKey: 'err.invalidFrameBudget' };
  }
  if (backgroundTab !== undefined && typeof backgroundTab !== 'boolean') {
    return { ok: false, errorKey: 'err.invalidBoolean' };
  }
  return {
    ok: true,
    value: {
      ...(presetId !== undefined ? { presetId } : {}),
      code,
      frameBudgetMs,
      ...(backgroundTab !== undefined ? { backgroundTab } : {}),
    },
  };
}

export function validateRecordedEvents(raw: unknown): {
  events: RecordedCodeEvent[];
  truncated: boolean;
} {
  if (!Array.isArray(raw)) return { events: [], truncated: false };
  const out: RecordedCodeEvent[] = [];
  const scanLimit = Math.min(raw.length, MAX_RECORDED_EVENTS * 4);
  let truncated = raw.length > scanLimit;
  for (let i = 0; i < scanLimit; i++) {
    const item = raw[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.kind !== 'string' || !ALLOWED_KINDS.has(obj.kind)) continue;
    if (out.length >= MAX_RECORDED_EVENTS) {
      truncated = true;
      break;
    }
    const rawLabel = typeof obj.label === 'string' ? obj.label.replace(/\s+/g, ' ').trim() : obj.kind;
    const label = rawLabel.length > MAX_LABEL_LEN ? `${rawLabel.slice(0, MAX_LABEL_LEN - 1)}…` : rawLabel || obj.kind;
    const delayMs =
      typeof obj.delayMs === 'number' && Number.isFinite(obj.delayMs)
        ? Math.min(60000, Math.max(0, Math.round(obj.delayMs)))
        : 0;
    const durationMs =
      typeof obj.durationMs === 'number' && Number.isFinite(obj.durationMs)
        ? Math.min(1000, Math.max(1, Math.round(obj.durationMs)))
        : 1;
    out.push({
      seq: out.length,
      kind: obj.kind as RecordedCodeEventKind,
      label,
      delayMs,
      durationMs,
    });
  }
  return { events: out, truncated };
}

export function buildTraceFromCodeEvents(
  events: RecordedCodeEvent[],
  opts: { frameBudgetMs: number; backgroundTab?: boolean; truncated?: boolean },
): ExecutionTrace<EventLoopState> {
  const frameBudgetMs = opts.frameBudgetMs || 16;
  const backgroundTab = Boolean(opts.backgroundTab);
  const counters = {
    syncRuns: 0,
    microRuns: 0,
    macroRuns: 0,
    renders: 0,
    droppedFrames: 0,
    timersThrottled: 0,
  };
  let t = 0;

  const baseState = (): EventLoopState => ({
    callStack: [],
    webApis: [],
    microQueue: [],
    macroQueue: [],
    rafQueue: [],
    idleQueue: [],
    render: { status: 'idle', frame: 1, frameBudgetMs },
    backgroundTab,
    lastSpan: null,
    counters: { ...counters },
  });

  const steps: TraceStep<EventLoopState>[] = [
    {
      index: 0,
      atMs: 0,
      trigger: { id: 'code-init', atMs: 0, actor: 'Sandbox', kind: 'init' },
      title: { key: '__raw__', params: { ru: 'Старт JS-сниппета', en: 'JS snippet start' } },
      explanation: {
        key: '__raw__',
        params: {
          ru: 'Код запущен в изолированном iframe с виртуальными очередями.',
          en: 'Code ran inside an isolated iframe with virtualized queues.',
        },
      },
      state: baseState(),
      changes: [],
    },
  ];

  for (const ev of events) {
    const startMs = t + (ev.delayMs > 0 ? Math.min(ev.delayMs, 50) : 0);
    const endMs = startMs + ev.durationMs;
    const isMicro = ev.kind === 'microtask' || ev.kind === 'promise_then';
    const isMacro = ev.kind === 'set_timeout' || ev.kind === 'set_interval' || ev.kind === 'message_channel';
    const isRaf = ev.kind === 'raf';
    const isIdle = ev.kind === 'idle_callback';

    let lane: 'stack' | 'micro' | 'macro' | 'render' | 'idle' = 'stack';
    let actor = 'CallStack';
    let ruTitle = ev.label;
    let enTitle = ev.label;
    let ruExp = 'Синхронное выполнение на стеке вызовов.';
    let enExp = 'Synchronous execution on the call stack.';
    let path = 'callStack';

    if (isMicro) {
      counters.microRuns += 1;
      lane = 'micro';
      actor = 'MicrotaskQueue';
      ruTitle = `Microtask: ${ev.label}`;
      enTitle = `Microtask: ${ev.label}`;
      ruExp = 'Очередь микрозадач выполняется до rAF и макрозадач.';
      enExp = 'Microtask queue drains before rAF and macrotasks.';
      path = 'microQueue';
    } else if (isMacro) {
      counters.macroRuns += 1;
      lane = 'macro';
      actor = 'MacrotaskQueue';
      ruTitle = `Macrotask: ${ev.label}`;
      enTitle = `Macrotask: ${ev.label}`;
      ruExp = `Задача из очереди макрозадач (задержка ${ev.delayMs} ms).`;
      enExp = `Macrotask dequeued (delay ${ev.delayMs} ms).`;
      path = 'macroQueue';
    } else if (isRaf) {
      counters.renders += 1;
      lane = 'render';
      actor = 'RenderPipeline';
      ruTitle = `rAF: ${ev.label}`;
      enTitle = `rAF: ${ev.label}`;
      ruExp = 'Коллбэк requestAnimationFrame перед отрисовкой кадра.';
      enExp = 'requestAnimationFrame callback before frame paint.';
      path = 'rafQueue';
    } else if (isIdle) {
      lane = 'idle';
      actor = 'Idle';
      ruTitle = `Idle: ${ev.label}`;
      enTitle = `Idle: ${ev.label}`;
      ruExp = 'Фоновая задача requestIdleCallback в свободное время кадра.';
      enExp = 'requestIdleCallback runs while the frame is idle.';
      path = 'idleQueue';
    } else {
      counters.syncRuns += 1;
      if (ev.kind === 'log') {
        ruTitle = `console.log: ${ev.label}`;
        enTitle = `console.log: ${ev.label}`;
        ruExp = 'Вывод в консоль внутри текущей задачи.';
        enExp = 'Console output inside the active task.';
      }
    }

    const state = baseState();
    state.callStack = [{ id: `cs-${ev.seq}`, label: ev.label, kind: ev.kind }];
    if (isMicro) state.microQueue = [{ id: `mq-${ev.seq}`, label: ev.label, kind: 'micro' }];
    if (isMacro) state.macroQueue = [{ id: `ma-${ev.seq}`, label: ev.label, kind: 'macro' }];
    if (isRaf) {
      state.rafQueue = [{ id: `rf-${ev.seq}`, label: ev.label, kind: 'raf' }];
      state.render = { status: 'painted', frame: counters.renders, frameBudgetMs };
    }
    if (isIdle) state.idleQueue = [{ id: `id-${ev.seq}`, label: ev.label, kind: 'idle' }];
    state.lastSpan = { lane, startMs, endMs, kind: 'ok', label: ev.label };

    steps.push({
      index: steps.length,
      atMs: endMs,
      trigger: { id: `code-${ev.seq}`, atMs: endMs, actor, kind: ev.kind },
      title: { key: '__raw__', params: { ru: ruTitle, en: enTitle } },
      explanation: { key: '__raw__', params: { ru: ruExp, en: enExp } },
      state,
      changes: [
        {
          path,
          kind: 'added',
          label: { key: '__raw__', params: { ru: ev.label, en: ev.label } },
        },
      ],
    });
    t = endMs;
  }

  return {
    schemaVersion: 1,
    moduleId: 'event-loop',
    steps,
    truncated: Boolean(opts.truncated),
    warnings: opts.truncated
      ? [{ key: 'truncatedWarning', params: { max: MAX_RECORDED_EVENTS } }]
      : [],
  };
}

export async function runCodeInSandbox(
  code: string,
  timeoutMs = SANDBOX_TIMEOUT_MS,
): Promise<SandboxRunResult> {
  const res = await executeInSandboxIframe('event-loop', code, timeoutMs);
  const checked = validateRecordedEvents(res.events);
  const truncated = res.truncated || checked.truncated;
  if (!res.ok) {
    return { ok: false, error: res.error, events: checked.events, truncated };
  }
  return { ok: true, events: checked.events, truncated };
}
