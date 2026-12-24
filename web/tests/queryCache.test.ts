import { QueryClient, QueryObserver } from '@tanstack/query-core';
import { describe, expect, it, vi } from 'vitest';
import {
  getScenarioTheory,
  QUERY_CACHE_PRESETS,
  runQueryCacheEngine,
  translateQueryCache,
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
      for (const s of t1.steps) {
        for (const loc of ['ru', 'en'] as const) {
          expect(translateQueryCache(loc, s.title)).not.toMatch(/\{[a-zA-Z]+\}/);
          expect(translateQueryCache(loc, s.explanation)).not.toMatch(/\{[a-zA-Z]+\}/);
        }
      }
      for (const loc of ['ru', 'en'] as const) {
        const th = getScenarioTheory(loc, preset.input);
        expect(th.mechanics.length).toBeGreaterThanOrEqual(2);
        expect(th.code.length).toBeGreaterThan(20);
      }
    }
  });

  it('orders presets as a progressive 1..N lesson sequence across monotonic levels', () => {
    expect(QUERY_CACHE_PRESETS.length).toBe(25);
    QUERY_CACHE_PRESETS.forEach((p, idx) => {
      expect(p.order).toBe(idx + 1);
      expect(p.level).toBeGreaterThanOrEqual(1);
      expect(p.level).toBeLessThanOrEqual(5);
      if (idx > 0) {
        expect(p.level).toBeGreaterThanOrEqual(QUERY_CACHE_PRESETS[idx - 1].level);
      }
    });
  });

  it('pauses offline invalidation and refetches on reconnect', () => {
    const trace = runQueryCacheEngine(byId('refetch-on-reconnect'));
    const paused = trace.steps.find((s) => s.trigger.kind === 'invalidate_offline_paused');
    expect(paused).toBeDefined();
    expect(paused!.state.entry.fetchStatus).toBe('paused');
    expect(paused!.state.networkOnline).toBe(false);
    const reconnect = trace.steps.find((s) => s.trigger.kind === 'reconnect_refetch');
    expect(reconnect).toBeDefined();
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.networkCalls).toBe(2);
    expect(last.entry.dataVersion).toBe(2);
  });

  it('supports prefix vs exact key invalidation', () => {
    const prefix = runQueryCacheEngine(byId('key-prefix-invalidation'));
    const pInv = prefix.steps.find((s) => s.trigger.kind === 'invalidate_refetch');
    expect(pInv!.state.entry.status).toBe('stale');
    expect(pInv!.state.extraEntries?.[0].status).toBe('stale');

    const exact = runQueryCacheEngine(byId('exact-invalidation'));
    const eInv = exact.steps.find((s) => s.trigger.kind === 'invalidate_refetch');
    expect(eInv!.state.entry.status).toBe('stale');
    expect(eInv!.state.extraEntries?.[0].status).toBe('fresh');
  });

  it('aborts in-flight fetch on unmount when abortOnUnmount is true', () => {
    const trace = runQueryCacheEngine(byId('abort-signal-unmount'));
    const aborted = trace.steps.find((s) => s.trigger.kind === 'unmount_abort');
    expect(aborted).toBeDefined();
    expect(aborted!.state.inFlight).toBeNull();
    expect(aborted!.state.counters.abortedCalls).toBe(1);
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.entry.hasData).toBe(false);
    expect(last.counters.gcCollections).toBe(1);
  });

  it('skips retry backoff for 4xx client errors', () => {
    const trace = runQueryCacheEngine(byId('skip-retry-4xx'));
    const errStep = trace.steps.find((s) => s.trigger.kind === 'fetch_error_4xx');
    expect(errStep).toBeDefined();
    expect(errStep!.state.entry.errorStatus).toBe(404);
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.retries).toBe(0);
    expect(last.counters.networkCalls).toBe(1);
    expect(last.entry.status).toBe('error');
  });

  it('applies optimistic update and rolls back on mutation failure', () => {
    const trace = runQueryCacheEngine(byId('optimistic-update-rollback'));
    const opt = trace.steps.find((s) => s.trigger.kind === 'mutate_optimistic');
    expect(opt!.state.entry.dataVersion).toBe(2);
    expect(opt!.state.entry.isOptimistic).toBe(true);
    const rb = trace.steps.find((s) => s.trigger.kind === 'mutation_rollback');
    expect(rb).toBeDefined();
    expect(rb!.state.entry.dataVersion).toBe(1);
    expect(rb!.state.entry.lastError).toBe(true);
    expect(rb!.state.entry.isOptimistic).toBeUndefined();
  });

  it('cancels stale in-flight refetch during onMutate', () => {
    const trace = runQueryCacheEngine(byId('mutation-cancel-race'));
    const mut = trace.steps.find((s) => s.trigger.kind === 'mutate_optimistic');
    expect(mut!.state.counters.abortedCalls).toBe(1);
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.entry.dataVersion).toBe(2);
    expect(last.entry.isOptimistic).toBeUndefined();
    expect(last.entry.lastError).toBe(false);
  });

  it('keeps previous data as placeholder across key switches', () => {
    const trace = runQueryCacheEngine(byId('keep-previous-data'));
    const sw = trace.steps.find((s) => s.trigger.kind === 'switch_key');
    expect(sw!.state.queryKey).toBe('["items", 2]');
    expect(sw!.state.entry.hasData).toBe(true);
    expect(sw!.state.entry.isPlaceholder).toBe(true);
    expect(sw!.state.entry.dataVersion).toBe(1);
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.entry.isPlaceholder).toBeUndefined();
    expect(last.entry.dataVersion).toBe(2);
  });

  it('keeps stale data on mount without fetching when refetchOnMount is false', () => {
    const trace = runQueryCacheEngine(byId('stale-no-refetch-on-mount'));
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.networkCalls).toBe(1);
    expect(last.counters.cacheHits).toBe(1);
    expect(last.entry.status).toBe('stale');
  });

  it('keeps staleTime: Infinity fresh until manual invalidation', () => {
    const trace = runQueryCacheEngine(byId('stale-infinity'));
    const focusStep = trace.steps.find((s) => s.trigger.kind === 'focus_ignored');
    expect(focusStep).toBeDefined();
    expect(focusStep!.state.entry.status).toBe('fresh');
    expect(focusStep!.state.entry.staleAtMs).toBeNull();
    const invStep = trace.steps.find((s) => s.trigger.kind === 'invalidate_refetch');
    expect(invStep).toBeDefined();
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.networkCalls).toBe(2);
    expect(last.entry.status).toBe('fresh');
    expect(last.entry.dataVersion).toBe(2);
  });

  it('defers invalidation of inactive query until remount', () => {
    const trace = runQueryCacheEngine(byId('invalidate-inactive'));
    const invStep = trace.steps.find((s) => s.trigger.kind === 'invalidate_stale');
    expect(invStep).toBeDefined();
    expect(invStep!.state.counters.networkCalls).toBe(1);
    expect(invStep!.state.entry.status).toBe('stale');
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.networkCalls).toBe(2);
    expect(last.entry.dataVersion).toBe(2);
  });

  it('evicts immediately on unmount when gcTime is 0', () => {
    const trace = runQueryCacheEngine(byId('gc-zero-no-cache'));
    const gcStep = trace.steps.find((s) => s.trigger.kind === 'gc_collect');
    expect(gcStep).toBeDefined();
    expect(gcStep!.atMs).toBe(1000);
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.gcCollections).toBe(1);
    expect(last.counters.networkCalls).toBe(2);
  });

  it('stores response and evicts after GC when unmounting mid-fetch (parity with query-core)', async () => {
    vi.useFakeTimers();
    try {
      const qc = new QueryClient();
      const queryFn = vi.fn(async () => {
        await new Promise((r) => setTimeout(r, 1200));
        return { v: 1 };
      });
      const obs = new QueryObserver(qc, {
        queryKey: ['search', 'react'],
        queryFn,
        staleTime: 5000,
        gcTime: 2000,
      });
      const unsub = obs.subscribe(() => {});
      await vi.advanceTimersByTimeAsync(400);
      unsub();
      await vi.advanceTimersByTimeAsync(850);
      expect(qc.getQueryData(['search', 'react'])).toEqual({ v: 1 });
      await vi.advanceTimersByTimeAsync(1200);
      // query-core reschedules GC in fetch finally (1200 + 2000 = 3200), not from unmount (2400).
      expect(qc.getQueryData(['search', 'react'])).toEqual({ v: 1 });
      await vi.advanceTimersByTimeAsync(800);
      expect(qc.getQueryData(['search', 'react'])).toBeUndefined();
      qc.clear();
    } finally {
      vi.useRealTimers();
    }

    const trace = runQueryCacheEngine(byId('unmount-while-fetching'));
    const resolveStep = trace.steps.find((s) => s.trigger.kind === 'fetch_resolve');
    expect(resolveStep).toBeDefined();
    expect(resolveStep!.state.entry.hasData).toBe(true);
    expect(resolveStep!.state.entry.dataVersion).toBe(1);
    const gcStep = trace.steps.find((s) => s.trigger.kind === 'gc_collect');
    expect(gcStep).toBeDefined();
    expect(gcStep!.atMs).toBe(3200);
  });

  it('retries on remount when prior fetch failed without data', () => {
    const trace = runQueryCacheEngine(byId('error-no-data-remount'));
    const retryStep = trace.steps.find((s) => s.trigger.kind === 'mount_error_retry');
    expect(retryStep).toBeDefined();
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.networkCalls).toBe(2);
    expect(last.entry.hasData).toBe(true);
    expect(last.entry.dataVersion).toBe(1);
  });

  it('keeps cached v1 and sets lastError when background refetch fails', () => {
    const trace = runQueryCacheEngine(byId('bg-refetch-error-keeps-data'));
    const last = trace.steps[trace.steps.length - 1].state;
    expect(last.counters.networkCalls).toBe(2);
    expect(last.entry.hasData).toBe(true);
    expect(last.entry.dataVersion).toBe(1);
    expect(last.entry.status).toBe('stale');
    expect(last.entry.lastError).toBe(true);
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
