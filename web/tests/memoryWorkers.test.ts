import { describe, expect, it } from 'vitest';
import { MEMORY_WORKERS_PRESETS, getMemoryWorkersTheory, runMemoryWorkersEngine, validateMemoryWorkersInput } from '@entities/memory-storage-workers';

describe('memory-storage-workers module', () => {
  it('validates all 25 presets and provides RU/EN theory', () => {
    expect(MEMORY_WORKERS_PRESETS.length).toBe(25);
    MEMORY_WORKERS_PRESETS.forEach((p, idx) => {
      expect(p.order).toBe(idx + 1);
      if (p.category === 'bug') expect(p.input.flags?.enabled).toBe(false);
      expect(validateMemoryWorkersInput(p.input).ok).toBe(true);
      expect(runMemoryWorkersEngine(p.input).steps.length).toBeGreaterThanOrEqual(2);
      expect(getMemoryWorkersTheory('ru', p.input).mechanics.length).toBeGreaterThanOrEqual(2);
      expect(getMemoryWorkersTheory('en', p.input).mechanics.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('populates changes, strictly increases atMs, and differs by flag for all 25 scenarios', () => {
    MEMORY_WORKERS_PRESETS.forEach((p) => {
      const on = runMemoryWorkersEngine({ ...p.input, flags: { enabled: true } });
      const off = runMemoryWorkersEngine({ ...p.input, flags: { enabled: false } });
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
