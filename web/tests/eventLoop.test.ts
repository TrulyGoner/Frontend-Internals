import { describe, expect, it } from 'vitest';
import {
  EVENT_LOOP_PRESETS,
  getEventLoopTheory,
  runEventLoopEngine,
  translateEventLoop,
  validateEventLoopInput,
} from '@entities/event-loop';

function byId(id: string) {
  const p = EVENT_LOOP_PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`missing event-loop preset ${id}`);
  return p.input;
}

describe('event-loop engine', () => {
  it('validates all 25 presets and produces deterministic traces with RU/EN theory', () => {
    expect(EVENT_LOOP_PRESETS.length).toBe(25);
    EVENT_LOOP_PRESETS.forEach((p, idx) => {
      expect(p.order).toBe(idx + 1);
      expect(p.level).toBeGreaterThanOrEqual(1);
      expect(p.level).toBeLessThanOrEqual(5);
      if (idx > 0) expect(p.level).toBeGreaterThanOrEqual(EVENT_LOOP_PRESETS[idx - 1].level);

      const v = validateEventLoopInput(p.input);
      expect(v.ok).toBe(true);
      const t1 = runEventLoopEngine(p.input);
      const t2 = runEventLoopEngine(p.input);
      expect(t1).toEqual(t2);
      expect(t1.truncated).toBe(false);
      expect(t1.steps.length).toBeGreaterThan(2);
      for (const s of t1.steps) {
        for (const loc of ['ru', 'en'] as const) {
          expect(translateEventLoop(loc, s.title)).not.toMatch(/\{[a-zA-Z]+\}/);
          expect(translateEventLoop(loc, s.explanation)).not.toMatch(/\{[a-zA-Z]+\}/);
        }
      }

      for (const loc of ['ru', 'en'] as const) {
        const th = getEventLoopTheory(loc, p.input);
        expect(th.mechanics.length).toBeGreaterThanOrEqual(2);
        expect(th.code.length).toBeGreaterThan(10);
      }
    });
  });

  it('runs microtasks before macrotasks', () => {
    const trace = runEventLoopEngine(byId('micro-vs-macro'));
    const microIdx = trace.steps.findIndex((s) => s.trigger.kind === 'micro_run');
    const macroIdx = trace.steps.findIndex((s) => s.trigger.kind === 'macro_run');
    expect(microIdx).toBeGreaterThan(0);
    expect(macroIdx).toBeGreaterThan(microIdx);
  });

  it('drains nested microtasks before the first macrotask', () => {
    const trace = runEventLoopEngine(byId('nested-microtasks'));
    const microRuns = trace.steps.filter((s) => s.trigger.kind === 'micro_run');
    const macroIdx = trace.steps.findIndex((s) => s.trigger.kind === 'macro_run');
    expect(microRuns.length).toBe(2);
    expect(microRuns[1].index).toBeLessThan(macroIdx);
  });

  it('runs Promise before rAF before setTimeout', () => {
    const trace = runEventLoopEngine(byId('promise-raf-timeout-order'));
    const microIdx = trace.steps.findIndex((s) => s.trigger.kind === 'micro_run');
    const rafIdx = trace.steps.findIndex((s) => s.trigger.kind === 'raf_run');
    const macroIdx = trace.steps.findIndex((s) => s.trigger.kind === 'macro_run');
    expect(microIdx).toBeGreaterThan(0);
    expect(rafIdx).toBeGreaterThan(microIdx);
    expect(macroIdx).toBeGreaterThan(rafIdx);
  });

  it('detects microtask starvation and caps loop safely', () => {
    const trace = runEventLoopEngine(byId('microtask-starvation'));
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.droppedFrames).toBeGreaterThanOrEqual(1);
    expect(trace.warnings.some((w) => w.key === 'warning.starvation')).toBe(true);
  });

  it('flags long task jank and counts dropped frames', () => {
    const trace = runEventLoopEngine(byId('long-task-jank'));
    const jankStep = trace.steps.find((s) => s.trigger.kind === 'long_task');
    expect(jankStep).toBeDefined();
    expect(jankStep!.state.render.status).toBe('jank');
    expect(jankStep!.state.counters.droppedFrames).toBeGreaterThan(0);
  });

  it('chunks work without dropping frames', () => {
    const trace = runEventLoopEngine(byId('yield-chunking'));
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.droppedFrames).toBe(0);
    expect(last.counters.renders).toBeGreaterThanOrEqual(1);
  });

  it('clamps background tab timers to 1000 ms', () => {
    const trace = runEventLoopEngine(byId('background-tab-throttling'));
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.timersThrottled).toBeGreaterThanOrEqual(1);
    const macroRun = trace.steps.find((s) => s.trigger.kind === 'macro_run');
    expect(macroRun!.atMs).toBeGreaterThanOrEqual(1000);
  });

  it('clamps nested setTimeout depth >= 5 to 4 ms while MessageChannel stays unclamped', () => {
    const trace = runEventLoopEngine(byId('message-channel-fast-macro'));
    const clampedStep = trace.steps.find((s) => s.trigger.kind === 'macro_run' && s.title.key === 'step.macro_clamped.title');
    expect(clampedStep).toBeDefined();
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.timersThrottled).toBeGreaterThanOrEqual(1);
  });

  it('runs requestIdleCallback after microtasks and timers', () => {
    const trace = runEventLoopEngine(byId('request-idle-callback'));
    const macroIdx = trace.steps.findIndex((s) => s.trigger.kind === 'macro_run');
    const idleIdx = trace.steps.findIndex((s) => s.trigger.kind === 'idle_run');
    expect(idleIdx).toBeGreaterThan(macroIdx);
  });

  it('splits raf-double-frame across 2 frames and clamps all hidden-tab interval ticks', () => {
    const doubleRaf = runEventLoopEngine(byId('raf-double-frame'));
    expect(doubleRaf.steps[doubleRaf.steps.length - 1].state.counters.renders).toBe(2);

    const hiddenIv = runEventLoopEngine(byId('interval-hidden-tab'));
    const last = hiddenIv.steps[hiddenIv.steps.length - 1].state;
    expect(last.counters.timersThrottled).toBe(3);
    const runs = hiddenIv.steps.filter((s) => s.trigger.kind === 'macro_run');
    expect(runs[1].atMs - runs[0].atMs).toBeGreaterThanOrEqual(1000);
    expect(runs[2].atMs - runs[1].atMs).toBeGreaterThanOrEqual(1000);
  });
});
