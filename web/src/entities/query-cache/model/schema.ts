import contracts from '../../../../../contracts/modules.json';
import type { ValidationResult } from '@shared/lib';
import type { QueryCacheInput, QueryEventInput, QueryEventKind } from './types';

const spec = contracts.modules.find((m) => m.id === 'query-cache')!;
export const QUERY_CACHE_LIMITS = spec.limits;

const ALLOWED_KINDS = new Set<QueryEventKind>([
  'mount_observer',
  'unmount_observer',
  'invalidate',
  'window_focus',
  'go_offline',
  'go_online',
  'mutate_optimistic',
  'switch_key',
]);

function isIntInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= min && val <= max;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

const SAFE_ID_RE = /^[A-Za-z0-9._:-]+$/;

export function validateQueryCacheInput(raw: unknown): ValidationResult<QueryCacheInput> {
  if (!isPlainObject(raw)) return { ok: false, errorKey: 'err.invalidObject' };

  const {
    presetId,
    queryKey,
    siblingKeys,
    staleTimeMs,
    infiniteStale,
    gcTimeMs,
    latencyMs,
    retryCount,
    failFirstNAttempts,
    failFromAttempt,
    errorStatus,
    skipRetryOn4xx,
    abortOnUnmount,
    placeholderPrevData,
    cancelOnMutate,
    mutationFails,
    refetchOnMount,
    refetchOnWindowFocus,
    refetchOnReconnect,
    events,
  } = raw;

  if (presetId !== undefined && (typeof presetId !== 'string' || presetId.length > 64 || !SAFE_ID_RE.test(presetId))) {
    return { ok: false, errorKey: 'err.invalidPresetId' };
  }
  if (typeof queryKey !== 'string' || queryKey.trim().length === 0 || queryKey.length > QUERY_CACHE_LIMITS.maxKeyLen) {
    return { ok: false, errorKey: 'err.invalidQueryKey' };
  }
  let cleanSiblings: string[] | undefined;
  if (siblingKeys !== undefined) {
    if (!Array.isArray(siblingKeys) || siblingKeys.length > 4) {
      return { ok: false, errorKey: 'err.invalidQueryKey' };
    }
    cleanSiblings = [];
    for (const sk of siblingKeys) {
      if (typeof sk !== 'string' || sk.trim().length === 0 || sk.length > QUERY_CACHE_LIMITS.maxKeyLen) {
        return { ok: false, errorKey: 'err.invalidQueryKey' };
      }
      cleanSiblings.push(sk.trim());
    }
  }
  if (!isIntInRange(staleTimeMs, 0, QUERY_CACHE_LIMITS.maxStaleTimeMs)) {
    return { ok: false, errorKey: 'err.invalidStaleTime' };
  }
  if (infiniteStale !== undefined && typeof infiniteStale !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (skipRetryOn4xx !== undefined && typeof skipRetryOn4xx !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (abortOnUnmount !== undefined && typeof abortOnUnmount !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (placeholderPrevData !== undefined && typeof placeholderPrevData !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (cancelOnMutate !== undefined && typeof cancelOnMutate !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (mutationFails !== undefined && typeof mutationFails !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (refetchOnReconnect !== undefined && typeof refetchOnReconnect !== 'boolean') return { ok: false, errorKey: 'err.invalidBoolean' };
  if (!isIntInRange(gcTimeMs, 0, QUERY_CACHE_LIMITS.maxGcTimeMs)) {
    return { ok: false, errorKey: 'err.invalidGcTime' };
  }
  if (!isIntInRange(latencyMs, 50, QUERY_CACHE_LIMITS.maxLatencyMs)) {
    return { ok: false, errorKey: 'err.invalidLatency' };
  }
  if (!isIntInRange(retryCount, 0, QUERY_CACHE_LIMITS.maxRetryCount)) {
    return { ok: false, errorKey: 'err.invalidRetryCount' };
  }
  if (!isIntInRange(failFirstNAttempts, 0, QUERY_CACHE_LIMITS.maxRetryCount + 1)) {
    return { ok: false, errorKey: 'err.invalidFailAttempts' };
  }
  if (failFromAttempt !== undefined && !isIntInRange(failFromAttempt, 1, QUERY_CACHE_LIMITS.maxRetryCount + 2)) {
    return { ok: false, errorKey: 'err.invalidFailFromAttempt' };
  }
  if (errorStatus !== undefined && errorStatus !== 0 && !isIntInRange(errorStatus, 400, 599)) {
    return { ok: false, errorKey: 'err.invalidErrorStatus' };
  }
  if (typeof refetchOnMount !== 'boolean' || typeof refetchOnWindowFocus !== 'boolean') {
    return { ok: false, errorKey: 'err.invalidBoolean' };
  }
  if (!Array.isArray(events) || events.length === 0 || events.length > QUERY_CACHE_LIMITS.maxEvents) {
    return { ok: false, errorKey: 'err.invalidEvents' };
  }

  const cleanEvents: QueryEventInput[] = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!isPlainObject(ev)) return { ok: false, errorKey: 'err.invalidEventItem' };
    const { id, atMs, kind, observerId, targetKey, exact } = ev;
    if (typeof id !== 'string' || id.length === 0 || id.length > 32 || !SAFE_ID_RE.test(id)) {
      return { ok: false, errorKey: 'err.invalidEventItem' };
    }
    if (!isIntInRange(atMs, 0, QUERY_CACHE_LIMITS.maxAtMs)) {
      return { ok: false, errorKey: 'err.invalidEventTime' };
    }
    if (typeof kind !== 'string' || !ALLOWED_KINDS.has(kind as QueryEventKind)) {
      return { ok: false, errorKey: 'err.invalidEventKind' };
    }
    if (exact !== undefined && typeof exact !== 'boolean') {
      return { ok: false, errorKey: 'err.invalidBoolean' };
    }
    let cleanTargetKey: string | undefined;
    if (targetKey !== undefined) {
      if (typeof targetKey !== 'string' || targetKey.trim().length === 0 || targetKey.length > QUERY_CACHE_LIMITS.maxKeyLen) {
        return { ok: false, errorKey: 'err.invalidQueryKey' };
      }
      cleanTargetKey = targetKey.trim();
    }
    if (kind === 'switch_key' && !cleanTargetKey) {
      return { ok: false, errorKey: 'err.invalidQueryKey' };
    }

    if (kind === 'mount_observer' || kind === 'unmount_observer') {
      if (
        typeof observerId !== 'string' ||
        observerId.trim().length === 0 ||
        observerId.length > QUERY_CACHE_LIMITS.maxObserverIdLen
      ) {
        return { ok: false, errorKey: 'err.invalidObserverId' };
      }
      cleanEvents.push({ id, atMs, kind: kind as QueryEventKind, observerId: observerId.trim() });
    } else {
      cleanEvents.push({
        id,
        atMs,
        kind: kind as QueryEventKind,
        ...(cleanTargetKey !== undefined ? { targetKey: cleanTargetKey } : {}),
        ...(exact !== undefined ? { exact } : {}),
      });
    }
  }

  return {
    ok: true,
    value: {
      ...(presetId !== undefined ? { presetId } : {}),
      queryKey: queryKey.trim(),
      ...(cleanSiblings && cleanSiblings.length > 0 ? { siblingKeys: cleanSiblings } : {}),
      staleTimeMs,
      ...(infiniteStale !== undefined ? { infiniteStale } : {}),
      gcTimeMs,
      latencyMs,
      retryCount,
      failFirstNAttempts,
      ...(failFromAttempt !== undefined ? { failFromAttempt } : {}),
      ...(errorStatus !== undefined ? { errorStatus } : {}),
      ...(skipRetryOn4xx !== undefined ? { skipRetryOn4xx } : {}),
      ...(abortOnUnmount !== undefined ? { abortOnUnmount } : {}),
      ...(placeholderPrevData !== undefined ? { placeholderPrevData } : {}),
      ...(cancelOnMutate !== undefined ? { cancelOnMutate } : {}),
      ...(mutationFails !== undefined ? { mutationFails } : {}),
      refetchOnMount,
      refetchOnWindowFocus,
      ...(refetchOnReconnect !== undefined ? { refetchOnReconnect } : {}),
      events: cleanEvents,
    },
  };
}
