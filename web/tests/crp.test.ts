import { describe, expect, it } from 'vitest';
import { CRP_PRESETS, getCrpTheory, runCrpEngine, validateCrpInput } from '@entities/critical-rendering-path';

describe('critical-rendering-path module', () => {
  it('validates all 25 presets and provides RU/EN theory', () => {
    expect(CRP_PRESETS.length).toBe(25);
    CRP_PRESETS.forEach((p, idx) => {
      expect(p.order).toBe(idx + 1);
      if (p.category === 'bug') expect(p.input.flags?.enabled).toBe(false);
      expect(validateCrpInput(p.input).ok).toBe(true);
      expect(runCrpEngine(p.input).steps.length).toBeGreaterThanOrEqual(2);
      expect(getCrpTheory('ru', p.input).mechanics.length).toBeGreaterThanOrEqual(2);
      expect(getCrpTheory('en', p.input).mechanics.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('reduces forced layouts when batching is enabled', () => {
    const unbatched = runCrpEngine({ scenario: 'thrashing', flags: { enabled: false } });
    const batched = runCrpEngine({ scenario: 'thrashing', flags: { enabled: true } });
    expect(Number(batched.steps[batched.steps.length - 1].state.metrics.find((m) => m.key === 'Layouts')?.value)).toBeLessThan(
      Number(unbatched.steps[unbatched.steps.length - 1].state.metrics.find((m) => m.key === 'Layouts')?.value),
    );
  });

  it('populates changes on every step and differs by flag for all 25 scenarios', () => {
    CRP_PRESETS.forEach((p) => {
      const on = runCrpEngine({ ...p.input, flags: { enabled: true } });
      const off = runCrpEngine({ ...p.input, flags: { enabled: false } });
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
