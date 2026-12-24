export type QueryEventKind =
  | 'mount_observer'
  | 'unmount_observer'
  | 'invalidate'
  | 'window_focus'
  | 'go_offline'
  | 'go_online'
  | 'mutate_optimistic'
  | 'switch_key';

export interface QueryEventInput {
  id: string;
  atMs: number;
  kind: QueryEventKind;
  observerId?: string;
  targetKey?: string;
  exact?: boolean;
}

export interface QueryCacheInput {
  presetId?: string;
  queryKey: string;
  siblingKeys?: string[];
  staleTimeMs: number;
  infiniteStale?: boolean;
  gcTimeMs: number;
  latencyMs: number;
  retryCount: number;
  failFirstNAttempts: number;
  failFromAttempt?: number;
  errorStatus?: number;
  skipRetryOn4xx?: boolean;
  abortOnUnmount?: boolean;
  placeholderPrevData?: boolean;
  cancelOnMutate?: boolean;
  mutationFails?: boolean;
  refetchOnMount: boolean;
  refetchOnWindowFocus: boolean;
  refetchOnReconnect?: boolean;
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
  fetchStatus: 'idle' | 'fetching' | 'paused';
  dataVersion: number;
  staleAtMs: number | null;
  gcScheduledAtMs: number | null;
  retryAttempt: number;
  lastError: boolean;
  errorStatus?: number;
  isOptimistic?: boolean;
  isPlaceholder?: boolean;
}

export interface ExtraCacheEntrySnapshot {
  key: string;
  status: 'empty' | 'fresh' | 'stale' | 'error';
  hasData: boolean;
  dataVersion: number;
}

export interface QueryCacheState {
  queryKey: string;
  networkOnline?: boolean;
  observers: ObserverSnapshot[];
  inFlight: InFlightSnapshot | null;
  entry: CacheEntrySnapshot;
  extraEntries?: ExtraCacheEntrySnapshot[];
  counters: {
    networkCalls: number;
    dedupedSubscribers: number;
    cacheHits: number;
    gcCollections: number;
    retries: number;
    abortedCalls?: number;
  };
}
