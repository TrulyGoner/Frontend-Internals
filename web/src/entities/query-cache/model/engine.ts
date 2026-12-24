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
  ExtraCacheEntrySnapshot,
  ObserverReceivingState,
  QueryCacheInput,
  QueryCacheState,
  QueryEventKind,
} from './types';

type InternalEvent =
  | {
      source: 'user';
      id: string;
      kind: QueryEventKind;
      observerId?: string;
      targetKey?: string;
      exact?: boolean;
    }
  | { source: 'fetch_resolve'; reqId: number; gen: number }
  | { source: 'fetch_error'; reqId: number; gen: number }
  | { source: 'retry_start'; reqId: number; gen: number; delayMs: number }
  | { source: 'mutation_resolve'; reqId: number; gen: number }
  | { source: 'mutation_error'; reqId: number; gen: number }
  | { source: 'mark_stale'; dataVersion: number; gen: number }
  | { source: 'gc_collect'; gen: number };

const PRIORITY = {
  NETWORK: 1,
  STALE: 2,
  USER: 3,
  GC: 4,
} as const;

function parseKeySegments(raw: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map((x) => JSON.stringify(x));
  } catch {
    // Fallback to exact string equality.
  }
  return null;
}

function keyMatches(entryKey: string, filterKey: string, exact: boolean): boolean {
  if (exact) return entryKey === filterKey;
  const eSeg = parseKeySegments(entryKey);
  const fSeg = parseKeySegments(filterKey);
  if (eSeg && fSeg) {
    if (fSeg.length > eSeg.length) return false;
    return fSeg.every((seg, idx) => eSeg[idx] === seg);
  }
  return entryKey === filterKey;
}

export function runQueryCacheEngine(input: QueryCacheInput): ExecutionTrace<QueryCacheState> {
  const clock = new VirtualClock<InternalEvent>();
  const steps: TraceStep<QueryCacheState>[] = [];
  const warnings: I18nTextRef[] = [];

  const observers = new Map<string, boolean>(); // id -> mounted
  let currentKey = input.queryKey;
  let reqCounter = 0;
  let globalAttemptCounter = 0;
  let entryGen = 0;
  let staleTimer: ScheduledItem<InternalEvent> | null = null;
  let gcTimer: ScheduledItem<InternalEvent> | null = null;

  let networkOnline = true;
  let entryExists = false;
  let hasData = false;
  let status: 'empty' | 'fresh' | 'stale' | 'error' = 'empty';
  let fetchStatus: 'idle' | 'fetching' | 'paused' = 'idle';
  let dataVersion = 0;
  let staleAtMs: number | null = null;
  let gcScheduledAtMs: number | null = null;
  let retryAttempt = 0;
  let lastError = false;
  let lastErrorStatus: number | undefined;
  let isOptimistic = false;
  let isPlaceholder = false;
  let rollbackState: {
    entryExists: boolean;
    hasData: boolean;
    status: 'empty' | 'fresh' | 'stale' | 'error';
    dataVersion: number;
    staleAtMs: number | null;
  } | null = null;

  const extraEntries: ExtraCacheEntrySnapshot[] = (input.siblingKeys ?? []).map((key) => ({
    key,
    status: 'empty',
    hasData: false,
    dataVersion: 0,
  }));

  const net: {
    active: {
      id: number;
      isMutation?: boolean;
      startedAtMs: number;
      resolvesAtMs: number;
      dedupedCount: number;
      attempt: number;
      willFail: boolean;
    } | null;
    timer: ScheduledItem<InternalEvent> | null;
  } = { active: null, timer: null };

  const counters = {
    networkCalls: 0,
    dedupedSubscribers: 0,
    cacheHits: 0,
    gcCollections: 0,
    retries: 0,
    abortedCalls: 0,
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
      queryKey: currentKey,
      networkOnline,
      observers: Array.from(observers.entries()).map(([id, mounted]) => ({
        id,
        mounted,
        receivingState: computeObserverState(mounted),
      })),
      inFlight: net.active
        ? {
            id: `${net.active.isMutation ? 'mut' : 'req'}-${net.active.id}`,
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
        ...(lastErrorStatus !== undefined ? { errorStatus: lastErrorStatus } : {}),
        ...(isOptimistic ? { isOptimistic: true } : {}),
        ...(isPlaceholder ? { isPlaceholder: true } : {}),
      },
      ...(extraEntries.length > 0
        ? { extraEntries: extraEntries.map((e) => ({ ...e })) }
        : {}),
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

  function cancelInFlight(): number | null {
    if (!net.active) return null;
    const cancelledId = net.active.id;
    clock.cancel(net.timer);
    net.timer = null;
    net.active = null;
    fetchStatus = 'idle';
    counters.abortedCalls += 1;
    return cancelledId;
  }

  const failStart = input.failFromAttempt ?? 1;
  const shouldAttemptFail = (attemptNumber: number) =>
    attemptNumber >= failStart && attemptNumber < failStart + input.failFirstNAttempts;
  const is4xxNoRetry = Boolean(
    input.skipRetryOn4xx &&
      input.errorStatus !== undefined &&
      input.errorStatus >= 400 &&
      input.errorStatus < 500,
  );
  const refetchOnReconnect = input.refetchOnReconnect ?? true;

  function startFetch(atMs: number, reqId?: number): { reqId: number; willFail: boolean } {
    const id = reqId ?? ++reqCounter;
    globalAttemptCounter += 1;
    const willFail = shouldAttemptFail(globalAttemptCounter);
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

    net.timer = clock.schedule(resolvesAtMs, PRIORITY.NETWORK, {
      source: willFail ? 'fetch_error' : 'fetch_resolve',
      reqId: id,
      gen: entryGen,
    });

    return { reqId: id, willFail };
  }

  function startMutation(atMs: number): { reqId: number; willFail: boolean } {
    const id = ++reqCounter;
    const willFail = Boolean(input.mutationFails);
    const resolvesAtMs = atMs + input.latencyMs;

    fetchStatus = 'fetching';
    net.active = {
      id,
      isMutation: true,
      startedAtMs: atMs,
      resolvesAtMs,
      dedupedCount: 0,
      attempt: 1,
      willFail,
    };
    counters.networkCalls += 1;

    net.timer = clock.schedule(resolvesAtMs, PRIORITY.NETWORK, {
      source: willFail ? 'mutation_error' : 'mutation_resolve',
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
      targetKey: ev.targetKey,
      exact: ev.exact,
    });
  }

  // Initial snapshot at t=0.
  pushStep(
    0,
    'Cache',
    'init',
    { key: 'step.init.title' },
    { key: 'step.init.exp', params: { key: currentKey } },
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
        } else if (!networkOnline && (!entryExists || !hasData || status === 'stale')) {
          entryExists = true;
          fetchStatus = 'paused';
          pushStep(
            atMs,
            obs,
            'mount_offline_paused',
            { key: 'step.mount_offline_paused.title', params: { obs } },
            { key: 'step.mount_offline_paused.exp', params: { key: currentKey } },
            [{ path: 'entry.fetchStatus', kind: 'updated', label: { key: 'diff.fetchPaused' } }],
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
            { key: 'step.mount_miss.exp', params: { key: currentKey, obs, req: started.reqId } },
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
          let abortedId: number | null = null;
          if (input.abortOnUnmount && net.active) {
            const cancelled = cancelInFlight();
            if (cancelled !== null) {
              abortedId = cancelled;
              changes.push({
                path: 'inFlight',
                kind: 'removed',
                label: { key: 'diff.requestAborted', params: { req: cancelled } },
              });
            }
          }
          scheduleGC(atMs);
          changes.push({
            path: 'entry.gcScheduledAtMs',
            kind: 'updated',
            label: { key: 'diff.gcScheduled', params: { at: gcScheduledAtMs ?? atMs } },
          });
          if (abortedId !== null) {
            pushStep(
              atMs,
              obs,
              'unmount_abort',
              { key: 'step.unmount_abort.title', params: { obs, req: abortedId } },
              { key: 'step.unmount_abort.exp', params: { req: abortedId, gcAt: gcScheduledAtMs ?? atMs } },
              changes,
              payload.id,
            );
          } else {
            pushStep(
              atMs,
              obs,
              'unmount_schedule_gc',
              { key: 'step.unmount_schedule_gc.title', params: { obs } },
              { key: 'step.unmount_schedule_gc.exp', params: { gcAt: gcScheduledAtMs ?? atMs } },
              changes,
              payload.id,
            );
          }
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
        const filterKey = payload.targetKey ?? currentKey;
        const exact = Boolean(payload.exact);
        const matchesPrimary = keyMatches(currentKey, filterKey, exact);
        const matchedSiblings: string[] = [];

        for (const extra of extraEntries) {
          if (extra.hasData && keyMatches(extra.key, filterKey, exact)) {
            extra.status = 'stale';
            matchedSiblings.push(extra.key);
          }
        }

        const changes: StateChange[] = [];
        if (matchesPrimary) {
          clock.cancel(staleTimer);
          staleTimer = null;
          staleAtMs = null;
          if (entryExists && hasData) {
            status = 'stale';
            changes.push({ path: 'entry.status', kind: 'updated', label: { key: 'diff.entryStale' } });
          }
        }
        if (matchedSiblings.length > 0) {
          changes.push({
            path: 'extraEntries',
            kind: 'updated',
            label: { key: 'diff.siblingsStale', params: { count: matchedSiblings.length } },
          });
        }

        const activeCount = activeObserverCount();
        const totalMatched = (matchesPrimary ? 1 : 0) + matchedSiblings.length;
        if (matchesPrimary && activeCount > 0 && !net.active) {
          if (!networkOnline) {
            fetchStatus = 'paused';
            changes.push({ path: 'entry.fetchStatus', kind: 'updated', label: { key: 'diff.fetchPaused' } });
            pushStep(
              atMs,
              'QueryClient',
              'invalidate_offline_paused',
              { key: 'step.invalidate_offline_paused.title' },
              { key: 'step.invalidate_offline_paused.exp', params: { key: filterKey } },
              changes,
              payload.id,
            );
          } else {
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
              {
                key: payload.targetKey ? 'step.invalidate_match.exp' : 'step.invalidate_refetch.exp',
                params: {
                  count: activeCount,
                  req: started.reqId,
                  key: filterKey,
                  exact: exact ? 'exact' : 'prefix',
                  matched: totalMatched,
                },
              },
              changes,
              payload.id,
            );
          }
        } else {
          const skipReason = !matchesPrimary
            ? 'no_match'
            : activeCount === 0
              ? 'inactive'
              : net.active
                ? 'fetching'
                : 'marked';
          pushStep(
            atMs,
            'QueryClient',
            'invalidate_stale',
            { key: 'step.invalidate_stale.title' },
            { key: `step.invalidate_stale.exp_${skipReason}` },
            changes.length > 0
              ? changes
              : [{ path: 'entry.status', kind: 'updated', label: { key: `diff.skip_${skipReason}` } }],
            payload.id,
          );
        }
      } else if (payload.kind === 'window_focus') {
        const canRefetch =
          networkOnline &&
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
          const focusReason = !networkOnline
            ? 'offline'
            : !input.refetchOnWindowFocus
              ? 'disabled'
              : activeObserverCount() === 0
                ? 'inactive'
                : net.active
                  ? 'fetching'
                  : status === 'fresh'
                    ? 'fresh'
                    : 'empty';
          pushStep(
            atMs,
            'Window',
            'focus_ignored',
            { key: 'step.focus_ignored.title' },
            { key: `step.focus_ignored.exp_${focusReason}` },
            [{ path: 'window', kind: 'updated', label: { key: `diff.skip_${focusReason}` } }],
            payload.id,
          );
        }
      } else if (payload.kind === 'go_offline') {
        networkOnline = false;
        pushStep(
          atMs,
          'Network',
          'go_offline',
          { key: 'step.go_offline.title' },
          { key: 'step.go_offline.exp' },
          [{ path: 'networkOnline', kind: 'updated', label: { key: 'diff.offline' } }],
          payload.id,
        );
      } else if (payload.kind === 'go_online') {
        networkOnline = true;
        const canResume =
          refetchOnReconnect &&
          activeObserverCount() > 0 &&
          entryExists &&
          (fetchStatus === 'paused' || status !== 'fresh' || !hasData) &&
          !net.active;
        if (canResume) {
          const started = startFetch(atMs);
          pushStep(
            atMs,
            'Network',
            'reconnect_refetch',
            { key: 'step.reconnect_refetch.title' },
            { key: 'step.reconnect_refetch.exp', params: { req: started.reqId } },
            [
              { path: 'networkOnline', kind: 'updated', label: { key: 'diff.online' } },
              { path: 'inFlight', kind: 'added', label: { key: 'diff.requestStarted', params: { req: started.reqId } } },
            ],
            payload.id,
          );
        } else {
          pushStep(
            atMs,
            'Network',
            'go_online',
            { key: 'step.go_online.title' },
            { key: 'step.go_online.exp' },
            [{ path: 'networkOnline', kind: 'updated', label: { key: 'diff.online' } }],
            payload.id,
          );
        }
      } else if (payload.kind === 'mutate_optimistic') {
        const changes: StateChange[] = [];
        let abortedId: number | null = null;
        if (input.cancelOnMutate && net.active) {
          const cancelled = cancelInFlight();
          if (cancelled !== null) {
            abortedId = cancelled;
            changes.push({
              path: 'inFlight',
              kind: 'removed',
              label: { key: 'diff.requestAborted', params: { req: cancelled } },
            });
          }
        }

        rollbackState = { entryExists, hasData, status, dataVersion, staleAtMs };
        clock.cancel(staleTimer);
        staleTimer = null;
        entryExists = true;
        hasData = true;
        isOptimistic = true;
        isPlaceholder = false;
        dataVersion += 1;
        status = 'fresh';
        staleAtMs = null;

        const started = startMutation(atMs);
        changes.push(
          { path: 'entry.status', kind: 'updated', label: { key: 'diff.optimisticSet', params: { ver: dataVersion } } },
          { path: 'inFlight', kind: 'added', label: { key: 'diff.mutationStarted', params: { req: started.reqId } } },
        );
        pushStep(
          atMs,
          'Mutation',
          'mutate_optimistic',
          { key: abortedId !== null ? 'step.mutate_cancel.title' : 'step.mutate_optimistic.title', params: { ver: dataVersion } },
          {
            key: abortedId !== null ? 'step.mutate_cancel.exp' : 'step.mutate_optimistic.exp',
            params: { ver: dataVersion, req: started.reqId, cancelled: abortedId ?? 0 },
          },
          changes,
          payload.id,
        );
      } else if (payload.kind === 'switch_key' && payload.targetKey) {
        const nextKey = payload.targetKey;
        const changes: StateChange[] = [];
        if (net.active) {
          const abortedId = cancelInFlight();
          if (abortedId !== null) {
            changes.push({
              path: 'inFlight',
              kind: 'removed',
              label: { key: 'diff.requestAborted', params: { req: abortedId } },
            });
          }
        }
        clock.cancel(staleTimer);
        staleTimer = null;
        staleAtMs = null;
        currentKey = nextKey;

        const keptPrev = Boolean(input.placeholderPrevData && hasData);
        if (keptPrev) {
          isPlaceholder = true;
          status = 'stale';
          changes.push({ path: 'entry.isPlaceholder', kind: 'updated', label: { key: 'diff.placeholderKept', params: { ver: dataVersion } } });
        } else {
          hasData = false;
          dataVersion = 0;
          isPlaceholder = false;
          status = 'empty';
        }
        const started = startFetch(atMs);
        changes.push({ path: 'inFlight', kind: 'added', label: { key: 'diff.requestStarted', params: { req: started.reqId } } });
        pushStep(
          atMs,
          'Observer',
          'switch_key',
          { key: keptPrev ? 'step.switch_key_keep.title' : 'step.switch_key.title', params: { key: nextKey, ver: dataVersion } },
          {
            key: keptPrev ? 'step.switch_key_keep.exp' : 'step.switch_key.exp',
            params: { key: nextKey, ver: dataVersion, req: started.reqId },
          },
          changes,
          payload.id,
        );
      }
    } else if (payload.source === 'fetch_resolve') {
      if (payload.gen !== entryGen || !net.active || net.active.id !== payload.reqId) {
        item = clock.next();
        continue;
      }
      const reqId = payload.reqId;
      net.active = null;
      net.timer = null;
      entryExists = true;
      hasData = true;
      lastError = false;
      lastErrorStatus = undefined;
      isOptimistic = false;
      isPlaceholder = false;
      retryAttempt = 0;
      fetchStatus = 'idle';
      dataVersion += 1;
      status = input.infiniteStale || input.staleTimeMs > 0 ? 'fresh' : 'stale';

      for (const extra of extraEntries) {
        if (!extra.hasData) {
          extra.hasData = true;
          extra.dataVersion = dataVersion;
          extra.status = status;
        }
      }

      clock.cancel(staleTimer);
      staleTimer = null;
      if (input.infiniteStale) {
        staleAtMs = null;
      } else if (input.staleTimeMs > 0) {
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

      if (activeObserverCount() === 0) {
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
          params: {
            ver: dataVersion,
            status,
            staleMs: input.infiniteStale ? 'Infinity' : `${input.staleTimeMs} ms`,
          },
        },
        changes,
        `resolve-${reqId}`,
      );
    } else if (payload.source === 'mutation_resolve') {
      if (payload.gen !== entryGen || !net.active || net.active.id !== payload.reqId) {
        item = clock.next();
        continue;
      }
      const reqId = payload.reqId;
      net.active = null;
      net.timer = null;
      fetchStatus = 'idle';
      isOptimistic = false;
      rollbackState = null;
      lastError = false;
      lastErrorStatus = undefined;
      status = input.infiniteStale || input.staleTimeMs > 0 ? 'fresh' : 'stale';
      if (!input.infiniteStale && input.staleTimeMs > 0) {
        clock.cancel(staleTimer);
        staleAtMs = atMs + input.staleTimeMs;
        staleTimer = clock.schedule(staleAtMs, PRIORITY.STALE, {
          source: 'mark_stale',
          dataVersion,
          gen: entryGen,
        });
      }
      pushStep(
        atMs,
        'Mutation',
        'mutation_resolve',
        { key: 'step.mutation_resolve.title', params: { req: reqId } },
        { key: 'step.mutation_resolve.exp', params: { ver: dataVersion } },
        [{ path: 'inFlight', kind: 'removed', label: { key: 'diff.mutationConfirmed', params: { ver: dataVersion } } }],
        `mut-ok-${reqId}`,
      );
    } else if (payload.source === 'mutation_error') {
      if (payload.gen !== entryGen || !net.active || net.active.id !== payload.reqId) {
        item = clock.next();
        continue;
      }
      const reqId = payload.reqId;
      net.active = null;
      net.timer = null;
      fetchStatus = 'idle';
      isOptimistic = false;
      lastError = true;
      if (rollbackState) {
        entryExists = rollbackState.entryExists;
        hasData = rollbackState.hasData;
        status = rollbackState.status;
        dataVersion = rollbackState.dataVersion;
        staleAtMs = rollbackState.staleAtMs;
        rollbackState = null;
      }
      pushStep(
        atMs,
        'Mutation',
        'mutation_rollback',
        { key: 'step.mutation_rollback.title', params: { req: reqId } },
        { key: 'step.mutation_rollback.exp', params: { ver: dataVersion } },
        [
          { path: 'inFlight', kind: 'removed', label: { key: 'diff.requestFailed', params: { req: reqId } } },
          { path: 'entry.status', kind: 'updated', label: { key: 'diff.rollbackDone', params: { ver: dataVersion } } },
        ],
        `mut-err-${reqId}`,
      );
    } else if (payload.source === 'fetch_error') {
      if (payload.gen !== entryGen || !net.active || net.active.id !== payload.reqId) {
        item = clock.next();
        continue;
      }
      const reqId = payload.reqId;
      if (!is4xxNoRetry && retryAttempt < input.retryCount) {
        const delayMs = Math.min(1000 * Math.pow(2, retryAttempt), 30000);
        retryAttempt += 1;
        counters.retries += 1;
        net.timer = clock.schedule(atMs + delayMs, PRIORITY.NETWORK, {
          source: 'retry_start',
          reqId,
          gen: entryGen,
          delayMs,
        });
        net.active.resolvesAtMs = atMs + delayMs + input.latencyMs;
        net.active.attempt = retryAttempt;
        net.active.willFail = shouldAttemptFail(globalAttemptCounter + 1);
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
        net.timer = null;
        fetchStatus = 'idle';
        lastError = true;
        lastErrorStatus = input.errorStatus;
        if (!hasData) {
          status = 'error';
        }
        const changes: StateChange[] = [
          { path: 'inFlight', kind: 'removed', label: { key: 'diff.requestFailed', params: { req: reqId } } },
        ];
        if (!hasData) {
          changes.push({ path: 'entry.status', kind: 'updated', label: { key: 'diff.entryError' } });
        }
        if (activeObserverCount() === 0) {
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
          is4xxNoRetry ? 'fetch_error_4xx' : 'fetch_error_final',
          {
            key: is4xxNoRetry ? 'step.fetch_error_4xx.title' : 'step.fetch_error_final.title',
            params: { req: reqId, code: input.errorStatus ?? 404 },
          },
          {
            key: is4xxNoRetry ? 'step.fetch_error_4xx.exp' : 'step.fetch_error_final.exp',
            params: { code: input.errorStatus ?? 404 },
          },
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
      if (payload.gen !== entryGen || activeObserverCount() > 0 || !entryExists || fetchStatus !== 'idle') {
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
      lastErrorStatus = undefined;
      isOptimistic = false;
      isPlaceholder = false;
      net.active = null;
      net.timer = null;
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
