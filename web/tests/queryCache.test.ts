import { QueryClient, QueryObserver } from '@tanstack/query-core';
import { describe, expect, it, vi } from 'vitest';
import {
  getScenarioTheory,
  QUERY_CACHE_PRESETS,
  runQueryCacheEngine,
  validateQueryCacheInput,
} from '@entities/query-cache';

function byId(id: string) {
  const p = QUERY_CACHE_PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`missing preset ${id}`);
  return p.input;
}

describe('query-cache engine', () => {
  it('validates all built-in presets and produces deterministic traces', () => {
    for (const preset of QUERY_CACHE_PRESETS) {
      const v = validateQueryCacheInput(preset.input);
      expect(v.ok).toBe(true);
      const t1 = runQueryCacheEngine(preset.input);
      const t2 = runQueryCacheEngine(preset.input);
      expect(t1).toEqual(t2);
      expect(t1.truncated).toBe(false);
      expect(t1.steps.length).toBeGreaterThan(1);
      for (const loc of ['ru', 'en'] as const) {
        const th = getScenarioTheory(loc, preset.input);
        expect(th.mechanics.length).toBeGreaterThanOrEqual(2);
        expect(th.code.length).toBeGreaterThan(20);
      }
    }
  });

  it('deduplicates concurrent mounts into one network call', () => {
    const trace = runQueryCacheEngine(byId('dedup-parallel'));
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.networkCalls).toBe(1);
    expect(last.counters.dedupedSubscribers).toBe(2);
  });

  it('hits fresh cache without refetching', () => {
    const trace = runQueryCacheEngine(byId('fresh-cache-hit'));
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.networkCalls).toBe(1);
    expect(last.counters.cacheHits).toBe(1);
  });

  it('evicts inactive entry after gcTime and remount misses', () => {
    const trace = runQueryCacheEngine(byId('gc-eviction-bug'));
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.gcCollections).toBe(1);
    expect(last.counters.networkCalls).toBe(2);
  });

  it('cancels scheduled GC when a new observer mounts in time', () => {
    const trace = runQueryCacheEngine(byId('remount-cancels-gc'));
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.gcCollections).toBe(0);
    expect(last.counters.networkCalls).toBe(1);
  });

  it('retries with exponential backoff until success', () => {
    const trace = runQueryCacheEngine(byId('retry-backoff'));
    const resolveStep = trace.steps.find((s) => s.trigger.kind === 'fetch_resolve');
    expect(resolveStep).toBeDefined();
    expect(resolveStep!.state.entry.status).toBe('fresh');
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.retries).toBe(2);
    expect(last.counters.networkCalls).toBe(3);
    expect(last.entry.hasData).toBe(true);
    expect(last.entry.status).toBe('stale');
  });

  it('matches @tanstack/query-core fetch counts for parallel dedup', async () => {
    vi.useFakeTimers();
    try {
      const qc = new QueryClient();
      const queryFn = vi.fn(async () => {
        await new Promise((r) => setTimeout(r, 800));
        return { ok: true };
      });

      const obs1 = new QueryObserver(qc, { queryKey: ['me'], queryFn, staleTime: 5000, gcTime: 10000 });
      const u1 = obs1.subscribe(() => {});
      await vi.advanceTimersByTimeAsync(150);
      const obs2 = new QueryObserver(qc, { queryKey: ['me'], queryFn, staleTime: 5000, gcTime: 10000 });
      const u2 = obs2.subscribe(() => {});
      await vi.advanceTimersByTimeAsync(150);
      const obs3 = new QueryObserver(qc, { queryKey: ['me'], queryFn, staleTime: 5000, gcTime: 10000 });
      const u3 = obs3.subscribe(() => {});
      await vi.advanceTimersByTimeAsync(1000);

      const engineTrace = runQueryCacheEngine(byId('dedup-parallel'));
      expect(queryFn).toHaveBeenCalledTimes(
        engineTrace.steps[engineTrace.steps.length - 1].state.counters.networkCalls,
      );

      u1();
      u2();
      u3();
      qc.clear();
    } finally {
      vi.useRealTimers();
    }
  });
});
