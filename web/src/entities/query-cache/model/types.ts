export type QueryEventKind =
  | 'mount_observer'
  | 'unmount_observer'
  | 'invalidate'
  | 'window_focus';

export interface QueryEventInput {
  id: string;
  atMs: number;
  kind: QueryEventKind;
  observerId?: string;
}

export interface QueryCacheInput {
  presetId?: string;
  queryKey: string;
  staleTimeMs: number;
  gcTimeMs: number;
  latencyMs: number;
  retryCount: number;
  failFirstNAttempts: number;
  refetchOnMount: boolean;
  refetchOnWindowFocus: boolean;
  events: QueryEventInput[];
}

export type ObserverReceivingState = 'loading' | 'fetching' | 'fresh' | 'stale' | 'error';

export interface ObserverSnapshot {
  id: string;
  mounted: boolean;
  receivingState: ObserverReceivingState;
}

export interface InFlightSnapshot {
  id: string;
  startedAtMs: number;
  resolvesAtMs: number;
  dedupedCount: number;
  attempt: number;
  willFail: boolean;
}

export interface CacheEntrySnapshot {
  exists: boolean;
  hasData: boolean;
  status: 'empty' | 'fresh' | 'stale' | 'error';
  fetchStatus: 'idle' | 'fetching';
  dataVersion: number;
  staleAtMs: number | null;
  gcScheduledAtMs: number | null;
  retryAttempt: number;
  lastError: boolean;
}

export interface QueryCacheState {
  queryKey: string;
  observers: ObserverSnapshot[];
  inFlight: InFlightSnapshot | null;
  entry: CacheEntrySnapshot;
  counters: {
    networkCalls: number;
    dedupedSubscribers: number;
    cacheHits: number;
    gcCollections: number;
    retries: number;
  };
}
