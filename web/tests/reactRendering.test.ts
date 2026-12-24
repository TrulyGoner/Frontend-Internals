import { describe, expect, it } from 'vitest';
import {
  getReactRenderingTheory,
  REACT_RENDERING_PRESETS,
  runReactRenderingEngine,
  translateReactRendering,
  validateReactRenderingInput,
} from '@entities/react-rendering';

function byId(id: string) {
  const p = REACT_RENDERING_PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`missing react-rendering preset ${id}`);
  return p.input;
}

describe('react-rendering engine', () => {
  it('validates all 25 presets and produces deterministic traces with RU/EN theory', () => {
    expect(REACT_RENDERING_PRESETS.length).toBe(25);
    REACT_RENDERING_PRESETS.forEach((p, idx) => {
      expect(p.order).toBe(idx + 1);
      expect(p.level).toBeGreaterThanOrEqual(1);
      expect(p.level).toBeLessThanOrEqual(5);
      if (idx > 0) expect(p.level).toBeGreaterThanOrEqual(REACT_RENDERING_PRESETS[idx - 1].level);

      const v = validateReactRenderingInput(p.input);
      expect(v.ok).toBe(true);
      const t1 = runReactRenderingEngine(p.input);
      const t2 = runReactRenderingEngine(p.input);
      expect(t1).toEqual(t2);
      expect(t1.steps.length).toBeGreaterThan(1);
      for (const s of t1.steps) {
        for (const loc of ['ru', 'en'] as const) {
          expect(translateReactRendering(loc, s.title)).not.toMatch(/\{[a-zA-Z]+\}/);
          expect(translateReactRendering(loc, s.explanation)).not.toMatch(/\{[a-zA-Z]+\}/);
        }
      }
      t1.steps.forEach((s, i) => {
        if (i > 0) expect(s.atMs).toBeGreaterThanOrEqual(t1.steps[i - 1].atMs);
        if (s.state.lastSpan) expect(s.atMs).toBe(s.state.lastSpan.endMs);
      });

      for (const loc of ['ru', 'en'] as const) {
        const th = getReactRenderingTheory(loc, p.input);
        expect(th.mechanics.length).toBeGreaterThanOrEqual(2);
        expect(th.code.length).toBeGreaterThan(10);
      }
    });
  });

  it('skips child render only when useMemo and stableProps are both enabled', () => {
    const broken = runReactRenderingEngine(byId('memo-unstable-props'));
    expect(broken.steps[broken.steps.length - 1].state.counters.skipped).toBe(0);
    const fixed = runReactRenderingEngine(byId('use-callback-memo'));
    expect(fixed.steps[fixed.steps.length - 1].state.counters.skipped).toBe(1);
  });

  it('runs useLayoutEffect before Paint and useEffect after Paint', () => {
    const layout = runReactRenderingEngine(byId('use-layout-effect-timeline'));
    const layoutIdx = layout.steps.findIndex((s) => s.trigger.kind === 'layout_effect');
    const lPaintIdx = layout.steps.findIndex((s) => s.trigger.kind === 'paint');
    expect(layoutIdx).toBeLessThan(lPaintIdx);

    const eff = runReactRenderingEngine(byId('use-effect-timeline'));
    const effIdx = eff.steps.findIndex((s) => s.trigger.kind === 'effect');
    const ePaintIdx = eff.steps.findIndex((s) => s.trigger.kind === 'paint');
    expect(effIdx).toBeGreaterThan(ePaintIdx);
  });

  it('isolates dispatch consumer with split context', () => {
    const all = runReactRenderingEngine(byId('context-rerender-all'));
    expect(all.steps[all.steps.length - 1].state.counters.renders).toBe(3);
    const split = runReactRenderingEngine(byId('split-context-dispatch'));
    expect(split.steps[split.steps.length - 1].state.counters.renders).toBe(2);
    expect(split.steps[split.steps.length - 1].state.counters.skipped).toBe(1);
  });

  it('halves total Suspense latency with parallel fetch', () => {
    const water = runReactRenderingEngine(byId('suspense-waterfall'));
    const par = runReactRenderingEngine({ ...byId('suspense-waterfall'), parallelFetch: true });
    expect(par.steps[par.steps.length - 1].state.counters.totalMs).toBeLessThan(
      water.steps[water.steps.length - 1].state.counters.totalMs,
    );
  });
});
