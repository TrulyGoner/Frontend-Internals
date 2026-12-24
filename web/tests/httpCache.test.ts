import { describe, expect, it } from 'vitest';
import {
  getHttpCacheTheory,
  HTTP_CACHE_PRESETS,
  runHttpCacheEngine,
  validateHttpCacheInput,
} from '@entities/http-cache';

describe('http-cache module', () => {
  it('validates all 25 presets and provides RU/EN theory', () => {
    expect(HTTP_CACHE_PRESETS.length).toBe(25);
    HTTP_CACHE_PRESETS.forEach((p, idx) => {
      expect(p.order).toBe(idx + 1);
      if (p.category === 'bug') expect(p.input.flags?.enabled).toBe(false);
      expect(validateHttpCacheInput(p.input).ok).toBe(true);
      const t = runHttpCacheEngine(p.input);
      expect(t.steps.length).toBeGreaterThanOrEqual(2);
      expect(getHttpCacheTheory('ru', p.input).mechanics.length).toBeGreaterThanOrEqual(2);
      expect(getHttpCacheTheory('en', p.input).mechanics.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('shows cache savings when enabled vs disabled', () => {
    const on = runHttpCacheEngine({ scenario: 'max_age', flags: { enabled: true } });
    const off = runHttpCacheEngine({ scenario: 'max_age', flags: { enabled: false } });
    expect(Number(on.steps[on.steps.length - 1].state.metrics.find((m) => m.key === 'Hits')?.value)).toBeGreaterThan(
      Number(off.steps[off.steps.length - 1].state.metrics.find((m) => m.key === 'Hits')?.value),
    );
  });

  it('populates changes on every step and differs by flag for all 25 scenarios', () => {
    HTTP_CACHE_PRESETS.forEach((p) => {
      const on = runHttpCacheEngine({ ...p.input, flags: { enabled: true } });
      const off = runHttpCacheEngine({ ...p.input, flags: { enabled: false } });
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
