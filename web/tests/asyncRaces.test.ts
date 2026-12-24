import { describe, expect, it } from 'vitest';
import { ASYNC_RACES_PRESETS, getAsyncRacesTheory, runAsyncRacesEngine, validateAsyncRacesInput } from '@entities/async-races';

describe('async-races module', () => {
  it('validates all 25 presets and provides RU/EN theory', () => {
    expect(ASYNC_RACES_PRESETS.length).toBe(25);
    ASYNC_RACES_PRESETS.forEach((p, idx) => {
      expect(p.order).toBe(idx + 1);
      if (p.category === 'bug') expect(p.input.flags?.enabled).toBe(false);
      expect(validateAsyncRacesInput(p.input).ok).toBe(true);
      expect(runAsyncRacesEngine(p.input).steps.length).toBeGreaterThanOrEqual(2);
      expect(getAsyncRacesTheory('ru', p.input).mechanics.length).toBeGreaterThanOrEqual(2);
      expect(getAsyncRacesTheory('en', p.input).mechanics.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('populates changes, strictly increases atMs, and differs by flag for all 25 scenarios', () => {
    ASYNC_RACES_PRESETS.forEach((p) => {
      const on = runAsyncRacesEngine({ ...p.input, flags: { enabled: true } });
      const off = runAsyncRacesEngine({ ...p.input, flags: { enabled: false } });
      on.steps.forEach((s, idx) => {
        expect(s.changes.length).toBeGreaterThan(0);
        if (idx > 0) expect(s.atMs).toBeGreaterThan(on.steps[idx - 1].atMs);
        if (s.state.lastSpan) expect(s.atMs).toBe(s.state.lastSpan.endMs);
      });
      off.steps.forEach((s, idx) => {
        expect(s.changes.length).toBeGreaterThan(0);
        if (idx > 0) expect(s.atMs).toBeGreaterThan(off.steps[idx - 1].atMs);
        if (s.state.lastSpan) expect(s.atMs).toBe(s.state.lastSpan.endMs);
      });
      expect(on.steps.slice(1).map((s) => s.title)).not.toEqual(off.steps.slice(1).map((s) => s.title));
    });
  });
});
