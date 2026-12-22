import {
  VirtualClock,
  type ExecutionTrace,
  type I18nTextRef,
  type ScheduledItem,
  type StateChange,
  type TraceStep,
} from '@shared/lib';
import { QUERY_CACHE_LIMITS } from './schema';
import type {
  ObserverReceivingState,
  QueryCacheInput,
  QueryCacheState,
  QueryEventKind,
} from './types';

type InternalEvent =
  | { source: 'user'; id: string; kind: QueryEventKind; observerId?: string }
  | { source: 'fetch_resolve'; reqId: number; gen: number }
  | { source: 'fetch_error'; reqId: number; gen: number }
  | { source: 'retry_start'; reqId: number; gen: number; delayMs: number }
  | { source: 'mark_stale'; dataVersion: number; gen: number }
  | { source: 'gc_collect'; gen: number };

const PRIORITY = {
  NETWORK: 1,
  STALE: 2,
  USER: 3,
  GC: 4,
} as const;

export function runQueryCacheEngine(input: QueryCacheInput): ExecutionTrace<QueryCacheState> {
  const clock = new VirtualClock<InternalEvent>();
  const steps: TraceStep<QueryCacheState>[] = [];
  const warnings: I18nTextRef[] = [];

  const observers = new Map<string, boolean>(); // id -> mounted
  let reqCounter = 0;
  let globalAttemptCounter = 0;
  let entryGen = 0;
  let staleTimer: ScheduledItem<InternalEvent> | null = null;
  let gcTimer: ScheduledItem<InternalEvent> | null = null;

  let entryExists = false;
  let hasData = false;
  let status: 'empty' | 'fresh' | 'stale' | 'error' = 'empty';
  let fetchStatus: 'idle' | 'fetching' = 'idle';
  let dataVersion = 0;
  let staleAtMs: number | null = null;
  let gcScheduledAtMs: number | null = null;
  let retryAttempt = 0;
  let lastError = false;

  const net: {
    active: {
      id: number;
      startedAtMs: number;
      resolvesAtMs: number;
      dedupedCount: number;
      attempt: number;
      willFail: boolean;
    } | null;
  } = { active: null };

  const counters = {
    networkCalls: 0,
    dedupedSubscribers: 0,
    cacheHits: 0,
    gcCollections: 0,
    retries: 0,
  };

  function activeObserverCount(): number {
    let n = 0;
    for (const mounted of observers.values()) {
      if (mounted) n++;
    }
    return n;
  }

  function computeObserverState(mounted: boolean): ObserverReceivingState {
    if (!mounted) return hasData ? (status === 'fresh' ? 'fresh' : 'stale') : status === 'error' ? 'error' : 'loading';
    if (fetchStatus === 'fetching') {
      return hasData ? 'fetching' : 'loading';
    }
    if (status === 'fresh') return 'fresh';
    if (status === 'stale') return 'stale';
    if (status === 'error') return 'error';
    return 'loading';
  }

  function snapshot(): QueryCacheState {
    return {
      queryKey: input.queryKey,
      observers: Array.from(observers.entries()).map(([id, mounted]) => ({
        id,
        mounted,
        receivingState: computeObserverState(mounted),
      })),
      inFlight: net.active
        ? {
            id: `req-${net.active.id}`,
            startedAtMs: net.active.startedAtMs,
            resolvesAtMs: net.active.resolvesAtMs,
            dedupedCount: net.active.dedupedCount,
            attempt: net.active.attempt,
            willFail: net.active.willFail,
          }
        : null,
      entry: {
        exists: entryExists,
        hasData,
        status,
        fetchStatus,
        dataVersion,
        staleAtMs,
        gcScheduledAtMs,
        retryAttempt,
        lastError,
      },
      counters: { ...counters },
    };
  }

  function pushStep(
    atMs: number,
    actor: string,
    kind: string,
    title: I18nTextRef,
    explanation: I18nTextRef,
    changes: StateChange[],
    id: string,
  ): void {
    steps.push({
      index: steps.length,
      atMs,
      trigger: { id, atMs, actor, kind },
      title,
      explanation,
      state: snapshot(),
      changes,
    });
  }

  function clearGC(): boolean {
    if (!gcTimer && gcScheduledAtMs === null) return false;
    clock.cancel(gcTimer);
    gcTimer = null;
    gcScheduledAtMs = null;
    return true;
  }

  function scheduleGC(atMs: number): void {
    clearGC();
    if (!entryExists || activeObserverCount() > 0) return;
    const gcAt = atMs + input.gcTimeMs;
    gcScheduledAtMs = gcAt;
    gcTimer = clock.schedule(gcAt, PRIORITY.GC, {
      source: 'gc_collect',
      gen: entryGen,
    });
  }

  function startFetch(atMs: number, reqId?: number): { reqId: number; willFail: boolean } {
    const id = reqId ?? ++reqCounter;
    globalAttemptCounter += 1;
    const willFail = globalAttemptCounter <= input.failFirstNAttempts;
    const resolvesAtMs = atMs + input.latencyMs;

    entryExists = true;
    fetchStatus = 'fetching';
    if (reqId === undefined) {
      retryAttempt = 0;
    }
    net.active = {
      id,
      startedAtMs: atMs,
      resolvesAtMs,
      dedupedCount: net.active && reqId !== undefined ? net.active.dedupedCount : 0,
      attempt: retryAttempt + 1,
      willFail,
    };
    counters.networkCalls += 1;

    clock.schedule(resolvesAtMs, PRIORITY.NETWORK, {
      source: willFail ? 'fetch_error' : 'fetch_resolve',
      reqId: id,
      gen: entryGen,
    });

    return { reqId: id, willFail };
  }

  for (const ev of input.events) {
    clock.schedule(ev.atMs, PRIORITY.USER, {
      source: 'user',
      id: ev.id,
      kind: ev.kind,
      observerId: ev.observerId,
    });
  }

  // Initial snapshot at t=0.
  pushStep(
    0,
    'Cache',
    'init',
    { key: 'step.init.title' },
    { key: 'step.init.exp', params: { key: input.queryKey } },
    [],
    'init',
  );

  let truncated = false;
  let item = clock.next();
  while (item !== null) {
    if (steps.length >= QUERY_CACHE_LIMITS.maxSteps) {
      truncated = true;
      warnings.push({ key: 'truncatedWarning', params: { max: QUERY_CACHE_LIMITS.maxSteps } });
      break;
    }

    const { atMs, payload } = item;

    if (payload.source === 'user') {
      if (payload.kind === 'mount_observer' && payload.observerId) {
        const obs = payload.observerId;
        observers.set(obs, true);
        const changes: StateChange[] = [
          { path: `observers.${obs}`, kind: 'added', label: { key: 'diff.observerMounted', params: { obs } } },
        ];
        const cancelledGC = clearGC();
        if (cancelledGC) {
          changes.push({ path: 'entry.gcScheduledAtMs', kind: 'removed', label: { key: 'diff.gcCancelled' } });
        }

        if (net.active) {
          net.active.dedupedCount += 1;
          counters.dedupedSubscribers += 1;
          if (hasData) counters.cacheHits += 1;
          changes.push({
            path: 'inFlight.dedupedCount',
            kind: 'updated',
            label: { key: 'diff.requestDeduped', params: { req: net.active.id } },
          });
          pushStep(
            atMs,
            obs,
            'mount_dedup',
            { key: 'step.mount_dedup.title', params: { obs } },
            { key: 'step.mount_dedup.exp', params: { obs, req: net.active.id } },
            changes,
            payload.id,
          );
        } else if (!entryExists || (!hasData && status === 'empty')) {
          const started = startFetch(atMs);
          changes.push({
            path: 'inFlight',
            kind: 'added',
            label: { key: 'diff.requestStarted', params: { req: started.reqId } },
          });
          pushStep(
            atMs,
            obs,
            'mount_miss',
            { key: 'step.mount_miss.title', params: { obs } },
            { key: 'step.mount_miss.exp', params: { key: input.queryKey, req: started.reqId } },
            changes,
            payload.id,
          );
        } else if (status === 'error' && !hasData) {
          const started = startFetch(atMs);
          changes.push({
            path: 'inFlight',
            kind: 'added',
            label: { key: 'diff.requestStarted', params: { req: started.reqId } },
          });
          pushStep(
            atMs,
            obs,
            'mount_error_retry',
            { key: 'step.mount_error_retry.title', params: { obs } },
            { key: 'step.mount_error_retry.exp', params: { obs, req: started.reqId } },
            changes,
            payload.id,
          );
        } else if (status === 'fresh') {
          counters.cacheHits += 1;
          pushStep(
            atMs,
            obs,
            cancelledGC ? 'mount_cancel_gc' : 'mount_fresh',
            { key: cancelledGC ? 'step.mount_cancel_gc.title' : 'step.mount_fresh.title', params: { obs } },
            { key: cancelledGC ? 'step.mount_cancel_gc.exp' : 'step.mount_fresh.exp', params: { obs, ver: dataVersion } },
            changes,
            payload.id,
          );
        } else {
          // Stale with data
          counters.cacheHits += 1;
          if (input.refetchOnMount) {
            const started = startFetch(atMs);
            changes.push({
              path: 'inFlight',
              kind: 'added',
              label: { key: 'diff.requestStarted', params: { req: started.reqId } },
            });
            pushStep(
              atMs,
              obs,
              'mount_stale_refetch',
              { key: 'step.mount_stale_refetch.title', params: { obs } },
              { key: 'step.mount_stale_refetch.exp', params: { obs, ver: dataVersion, req: started.reqId } },
              changes,
              payload.id,
            );
          } else {
            pushStep(
              atMs,
              obs,
              cancelledGC ? 'mount_cancel_gc' : 'mount_stale_norefetch',
              { key: cancelledGC ? 'step.mount_cancel_gc.title' : 'step.mount_stale_norefetch.title', params: { obs } },
              { key: cancelledGC ? 'step.mount_cancel_gc.exp' : 'step.mount_stale_norefetch.exp', params: { obs, ver: dataVersion } },
              changes,
              payload.id,
            );
          }
        }
      } else if (payload.kind === 'unmount_observer' && payload.observerId) {
        const obs = payload.observerId;
        observers.set(obs, false);
        const remaining = activeObserverCount();
        const changes: StateChange[] = [
          { path: `observers.${obs}`, kind: 'updated', label: { key: 'diff.observerUnmounted', params: { obs } } },
        ];

        if (remaining === 0 && entryExists) {
          scheduleGC(atMs);
          changes.push({
            path: 'entry.gcScheduledAtMs',
            kind: 'updated',
            label: { key: 'diff.gcScheduled', params: { at: gcScheduledAtMs ?? atMs } },
          });
          pushStep(
            atMs,
            obs,
            'unmount_schedule_gc',
            { key: 'step.unmount_schedule_gc.title', params: { obs } },
            { key: 'step.unmount_schedule_gc.exp', params: { gcAt: gcScheduledAtMs ?? atMs } },
            changes,
            payload.id,
          );
        } else {
          pushStep(
            atMs,
            obs,
            'unmount_keep',
            { key: 'step.unmount_keep.title', params: { obs } },
            { key: 'step.unmount_keep.exp', params: { count: remaining } },
            changes,
            payload.id,
          );
        }
      } else if (payload.kind === 'invalidate') {
        const changes: StateChange[] = [];
        clock.cancel(staleTimer);
        staleTimer = null;
        staleAtMs = null;

        if (entryExists && hasData) {
          status = 'stale';
          changes.push({ path: 'entry.status', kind: 'updated', label: { key: 'diff.entryStale' } });
        }

        const activeCount = activeObserverCount();
        if (activeCount > 0 && !net.active) {
          const started = startFetch(atMs);
          changes.push({
            path: 'inFlight',
            kind: 'added',
            label: { key: 'diff.requestStarted', params: { req: started.reqId } },
          });
          pushStep(
            atMs,
            'QueryClient',
            'invalidate_refetch',
            { key: 'step.invalidate_refetch.title' },
            { key: 'step.invalidate_refetch.exp', params: { count: activeCount, req: started.reqId } },
            changes,
            payload.id,
          );
        } else {
          pushStep(
            atMs,
            'QueryClient',
            'invalidate_stale',
            { key: 'step.invalidate_stale.title' },
            { key: 'step.invalidate_stale.exp' },
            changes,
            payload.id,
          );
        }
      } else if (payload.kind === 'window_focus') {
        const canRefetch =
          input.refetchOnWindowFocus &&
          activeObserverCount() > 0 &&
          entryExists &&
          status !== 'fresh' &&
          !net.active;
        if (canRefetch) {
          const started = startFetch(atMs);
          pushStep(
            atMs,
            'Window',
            'focus_refetch',
            { key: 'step.focus_refetch.title' },
            { key: 'step.focus_refetch.exp', params: { req: started.reqId } },
            [{ path: 'inFlight', kind: 'added', label: { key: 'diff.requestStarted', params: { req: started.reqId } } }],
            payload.id,
          );
        } else {
          pushStep(
            atMs,
            'Window',
            'focus_ignored',
            { key: 'step.focus_ignored.title' },
            { key: 'step.focus_ignored.exp' },
            [],
            payload.id,
          );
        }
      }
    } else if (payload.source === 'fetch_resolve') {
      if (payload.gen !== entryGen || !net.active || net.active.id !== payload.reqId) {
        item = clock.next();
        continue;
      }
      const reqId = payload.reqId;
      net.active = null;
      entryExists = true;
      hasData = true;
      lastError = false;
      retryAttempt = 0;
      fetchStatus = 'idle';
      dataVersion += 1;
      status = input.staleTimeMs > 0 ? 'fresh' : 'stale';

      clock.cancel(staleTimer);
      staleTimer = null;
      if (input.staleTimeMs > 0) {
        staleAtMs = atMs + input.staleTimeMs;
        staleTimer = clock.schedule(staleAtMs, PRIORITY.STALE, {
          source: 'mark_stale',
          dataVersion,
          gen: entryGen,
        });
      } else {
        staleAtMs = atMs;
      }

      const changes: StateChange[] = [
        { path: 'inFlight', kind: 'removed', label: { key: 'diff.requestResolved', params: { req: reqId, ver: dataVersion } } },
        {
          path: 'entry.status',
          kind: 'updated',
          label: { key: status === 'fresh' ? 'diff.entryFresh' : 'diff.entryStale' },
        },
      ];

      if (activeObserverCount() === 0 && !gcTimer) {
        scheduleGC(atMs);
        changes.push({
          path: 'entry.gcScheduledAtMs',
          kind: 'updated',
          label: { key: 'diff.gcScheduled', params: { at: gcScheduledAtMs ?? atMs } },
        });
      }

      pushStep(
        atMs,
        'Network',
        'fetch_resolve',
        { key: 'step.fetch_resolve.title', params: { req: reqId } },
        {
          key: 'step.fetch_resolve.exp',
          params: { ver: dataVersion, status, staleMs: input.staleTimeMs },
        },
        changes,
        `resolve-${reqId}`,
      );
    } else if (payload.source === 'fetch_error') {
      if (payload.gen !== entryGen || !net.active || net.active.id !== payload.reqId) {
        item = clock.next();
        continue;
      }
      const reqId = payload.reqId;
      if (retryAttempt < input.retryCount) {
        const delayMs = Math.min(1000 * Math.pow(2, retryAttempt), 30000);
        retryAttempt += 1;
        counters.retries += 1;
        clock.schedule(atMs + delayMs, PRIORITY.NETWORK, {
          source: 'retry_start',
          reqId,
          gen: entryGen,
          delayMs,
        });
        net.active.resolvesAtMs = atMs + delayMs + input.latencyMs;
        net.active.attempt = retryAttempt;
        net.active.willFail = globalAttemptCounter + 1 <= input.failFirstNAttempts;
        pushStep(
          atMs,
          'Network',
          'fetch_error_retry',
          { key: 'step.fetch_error_retry.title', params: { req: reqId, delay: delayMs } },
          {
            key: 'step.fetch_error_retry.exp',
            params: { attempt: retryAttempt, total: input.retryCount + 1, nextAt: atMs + delayMs },
          },
          [{ path: 'entry.retryAttempt', kind: 'updated', label: { key: 'diff.requestFailed', params: { req: reqId } } }],
          `err-retry-${reqId}-${retryAttempt}`,
        );
      } else {
        net.active = null;
        fetchStatus = 'idle';
        lastError = true;
        if (!hasData) {
          status = 'error';
        }
        const changes: StateChange[] = [
          { path: 'inFlight', kind: 'removed', label: { key: 'diff.requestFailed', params: { req: reqId } } },
        ];
        if (!hasData) {
          changes.push({ path: 'entry.status', kind: 'updated', label: { key: 'diff.entryError' } });
        }
        if (activeObserverCount() === 0 && !gcTimer) {
          scheduleGC(atMs);
          changes.push({
            path: 'entry.gcScheduledAtMs',
            kind: 'updated',
            label: { key: 'diff.gcScheduled', params: { at: gcScheduledAtMs ?? atMs } },
          });
        }
        pushStep(
          atMs,
          'Network',
          'fetch_error_final',
          { key: 'step.fetch_error_final.title', params: { req: reqId } },
          { key: 'step.fetch_error_final.exp' },
          changes,
          `err-final-${reqId}`,
        );
      }
    } else if (payload.source === 'retry_start') {
      if (payload.gen !== entryGen || !net.active || net.active.id !== payload.reqId) {
        item = clock.next();
        continue;
      }
      const started = startFetch(atMs, payload.reqId);
      pushStep(
        atMs,
        'Network',
        'retry_start',
        { key: 'step.retry_start.title', params: { req: started.reqId } },
        { key: 'step.retry_start.exp', params: { delay: payload.delayMs, attempt: retryAttempt + 1 } },
        [{ path: 'inFlight', kind: 'updated', label: { key: 'diff.requestStarted', params: { req: started.reqId } } }],
        `retry-${started.reqId}-${retryAttempt}`,
      );
    } else if (payload.source === 'mark_stale') {
      if (payload.gen !== entryGen || !entryExists || payload.dataVersion !== dataVersion || status !== 'fresh') {
        item = clock.next();
        continue;
      }
      staleTimer = null;
      status = 'stale';
      pushStep(
        atMs,
        'StaleTimer',
        'mark_stale',
        { key: 'step.mark_stale.title' },
        { key: 'step.mark_stale.exp', params: { ver: dataVersion } },
        [{ path: 'entry.status', kind: 'updated', label: { key: 'diff.entryStale' } }],
        `stale-${dataVersion}`,
      );
    } else if (payload.source === 'gc_collect') {
      if (payload.gen !== entryGen || activeObserverCount() > 0 || !entryExists) {
        item = clock.next();
        continue;
      }
      gcTimer = null;
      gcScheduledAtMs = null;
      clock.cancel(staleTimer);
      staleTimer = null;
      entryGen += 1;
      entryExists = false;
      hasData = false;
      status = 'empty';
      fetchStatus = 'idle';
      dataVersion = 0;
      staleAtMs = null;
      retryAttempt = 0;
      lastError = false;
      net.active = null;
      counters.gcCollections += 1;

      pushStep(
        atMs,
        'GC',
        'gc_collect',
        { key: 'step.gc_collect.title' },
        { key: 'step.gc_collect.exp' },
        [{ path: 'entry', kind: 'removed', label: { key: 'diff.entryRemoved' } }],
        `gc-${counters.gcCollections}`,
      );
    }

    item = clock.next();
  }

  return {
    schemaVersion: 1,
    moduleId: 'query-cache',
    steps,
    truncated,
    warnings,
  };
}
