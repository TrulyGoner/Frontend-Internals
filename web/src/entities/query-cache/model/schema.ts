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
    staleTimeMs,
    gcTimeMs,
    latencyMs,
    retryCount,
    failFirstNAttempts,
    refetchOnMount,
    refetchOnWindowFocus,
    events,
  } = raw;

  if (presetId !== undefined && (typeof presetId !== 'string' || presetId.length > 64 || !SAFE_ID_RE.test(presetId))) {
    return { ok: false, errorKey: 'err.invalidPresetId' };
  }
  if (typeof queryKey !== 'string' || queryKey.trim().length === 0 || queryKey.length > QUERY_CACHE_LIMITS.maxKeyLen) {
    return { ok: false, errorKey: 'err.invalidQueryKey' };
  }
  if (!isIntInRange(staleTimeMs, 0, QUERY_CACHE_LIMITS.maxStaleTimeMs)) {
    return { ok: false, errorKey: 'err.invalidStaleTime' };
  }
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
    const { id, atMs, kind, observerId } = ev;
    if (typeof id !== 'string' || id.length === 0 || id.length > 32 || !SAFE_ID_RE.test(id)) {
      return { ok: false, errorKey: 'err.invalidEventItem' };
    }
    if (!isIntInRange(atMs, 0, QUERY_CACHE_LIMITS.maxAtMs)) {
      return { ok: false, errorKey: 'err.invalidEventTime' };
    }
    if (typeof kind !== 'string' || !ALLOWED_KINDS.has(kind as QueryEventKind)) {
      return { ok: false, errorKey: 'err.invalidEventKind' };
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
      cleanEvents.push({ id, atMs, kind: kind as QueryEventKind });
    }
  }

  return {
    ok: true,
    value: {
      ...(presetId !== undefined ? { presetId } : {}),
      queryKey: queryKey.trim(),
      staleTimeMs,
      gcTimeMs,
      latencyMs,
      retryCount,
      failFirstNAttempts,
      refetchOnMount,
      refetchOnWindowFocus,
      events: cleanEvents,
    },
  };
}
