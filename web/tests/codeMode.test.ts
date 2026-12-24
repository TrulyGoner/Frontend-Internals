// @ts-expect-error @types/node is intentionally omitted from browser tsconfig
import fs from 'node:fs';
// @ts-expect-error @types/node is intentionally omitted from browser tsconfig
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  buildTraceFromCodeEvents,
  DEFAULT_CODE_SNIPPETS,
  MAX_CODE_BYTES,
  MAX_RECORDED_EVENTS,
  translateEventLoop,
  validateEventLoopCodeInput,
  validateRecordedEvents,
} from '@entities/event-loop';
import { queryCacheModule } from '@entities/query-cache';
import { reactRenderingModule } from '@entities/react-rendering';
import { httpCacheModule } from '@entities/http-cache';
import { decodeShareHash, encodeShareHash } from '@features/share-snapshot';

function runRunner(dsl: string, code: string): Record<string, unknown> {
  const runnerSrc = fs.readFileSync(new URL('../public/sandbox-runner.js', import.meta.url), 'utf8');
  let handler: ((ev: unknown) => void) | null = null;
  let reply: Record<string, unknown> | null = null;
  const ctx = {
    window: { addEventListener: (t: string, fn: (ev: unknown) => void) => { if (t === 'message') handler = fn; } },
    setTimeout,
    queueMicrotask,
    Promise,
    JSON,
    Number,
    Math,
    Error,
    String,
    Object,
    Array,
    Boolean,
    Function,
  };
  (ctx as Record<string, unknown>).globalThis = ctx;
  vm.runInNewContext(runnerSrc, ctx);
  handler!({
    data: { type: 'RUN', dsl, runId: 't1', code },
    source: { postMessage: (msg: Record<string, unknown>) => { reply = msg; } },
  });
  return reply!;
}

describe('event-loop code-mode', () => {
  it('validates starter snippets and rejects empty or oversized code', () => {
    for (const s of DEFAULT_CODE_SNIPPETS) {
      const res = validateEventLoopCodeInput({ code: s.code, frameBudgetMs: 16 });
      expect(res.ok).toBe(true);
    }
    expect(validateEventLoopCodeInput({ code: '   ', frameBudgetMs: 16 }).ok).toBe(false);
    expect(validateEventLoopCodeInput({ code: 'a'.repeat(MAX_CODE_BYTES + 1), frameBudgetMs: 16 }).ok).toBe(false);
    expect(validateEventLoopCodeInput({ code: 'console.log(1)', frameBudgetMs: 4 }).ok).toBe(false);
  });

  it('sanitizes untrusted recorded events and truncates over the limit', () => {
    const raw = [
      { kind: 'log', label: 'a'.repeat(120), delayMs: -5, durationMs: 99999 },
      { kind: 'evil_kind', label: 'bad' },
      null,
      ...Array.from({ length: MAX_RECORDED_EVENTS + 5 }, (_, i) => ({
        kind: 'microtask',
        label: `m${i}`,
        delayMs: 0,
        durationMs: 1,
      })),
    ];
    const checked = validateRecordedEvents(raw);
    expect(checked.truncated).toBe(true);
    expect(checked.events.length).toBe(MAX_RECORDED_EVENTS);
    expect(checked.events[0].label.length).toBe(64);
    expect(checked.events[0].delayMs).toBe(0);
    expect(checked.events[0].durationMs).toBe(1000);
  });

  it('builds deterministic ExecutionTrace and translates __raw__ titles', () => {
    const trace = buildTraceFromCodeEvents(
      [
        { seq: 0, kind: 'sync', label: 'script()', delayMs: 0, durationMs: 1 },
        { seq: 1, kind: 'log', label: '1: sync', delayMs: 0, durationMs: 1 },
        { seq: 2, kind: 'promise_then', label: 'microCb', delayMs: 0, durationMs: 1 },
        { seq: 3, kind: 'raf', label: 'paint', delayMs: 0, durationMs: 2 },
        { seq: 4, kind: 'set_timeout', label: 'timeoutCb', delayMs: 0, durationMs: 2 },
      ],
      { frameBudgetMs: 16 },
    );
    expect(trace.steps.length).toBe(6);
    expect(translateEventLoop('ru', trace.steps[1].title)).toBe('script()');
    expect(translateEventLoop('en', trace.steps[2].title)).toBe('console.log: 1: sync');
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.syncRuns).toBe(2);
    expect(last.counters.microRuns).toBe(1);
    expect(last.counters.renders).toBe(1);
    expect(last.counters.macroRuns).toBe(1);
  });

  it('round-trips mode=code share envelopes offline', async () => {
    const hash = await encodeShareHash({
      v: 1,
      m: 'event-loop',
      mode: 'code',
      lang: 'ru',
      s: 2,
      i: { code: DEFAULT_CODE_SNIPPETS[0].code, frameBudgetMs: 16 },
    });
    const decoded = await decodeShareHash(hash);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.envelope.mode).toBe('code');
      expect(decoded.envelope.m).toBe('event-loop');
      expect(decoded.envelope.s).toBe(2);
    }
  });

  it('executes query-cache, react-rendering, and pipeline DSLs cleanly', () => {
    const qcReply = runRunner(
      'query-cache',
      `queryClient.configure({ queryKey: '["u"]', staleTimeMs: 5000, gcTimeMs: 10000 });
       queryClient.mount('A');
       queryClient.advanceTime(1000);
       queryClient.mount('B');`,
    );
    expect(qcReply.type).toBe('DSL_RESULT');
    const qcPayload = qcReply.payload as { config: Record<string, unknown>; events: unknown[] };
    const qcValid = queryCacheModule.validateInput({
      ...queryCacheModule.presets[0].input,
      ...qcPayload.config,
      presetId: undefined,
      events: qcPayload.events,
    });
    expect(qcValid.ok).toBe(true);

    const rrReply = runRunner('react-rendering', `renderScenario('memo_unstable', { useMemo: true, stableProps: false });`);
    expect(rrReply.type).toBe('DSL_RESULT');
    expect(reactRenderingModule.validateInput(rrReply.payload).ok).toBe(true);

    const plReply = runRunner('pipeline', `run('etag_304', { enabled: false });`);
    expect(plReply.type).toBe('DSL_RESULT');
    expect(httpCacheModule.validateInput(plReply.payload).ok).toBe(true);

    const blockedReply = runRunner('pipeline', `fetch('https://evil.example');`);
    expect(blockedReply.type).toBe('ERROR');
  });
});
