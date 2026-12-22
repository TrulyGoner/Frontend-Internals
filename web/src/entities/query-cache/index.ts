import type { SandboxModule } from '@shared/lib';
import { translateQueryCache } from './lib/i18n';
import { runQueryCacheEngine } from './model/engine';
import { QUERY_CACHE_PRESETS } from './model/presets';
import { validateQueryCacheInput } from './model/schema';
import type { QueryCacheInput, QueryCacheState } from './model/types';

export const queryCacheModule: SandboxModule<QueryCacheInput, QueryCacheState> = {
  id: 'query-cache',
  schemaVersion: 1,
  mode: 'declarative',
  presets: QUERY_CACHE_PRESETS,
  validateInput: validateQueryCacheInput,
  run: runQueryCacheEngine,
  translate: translateQueryCache,
};

export { tQC, translateQueryCache, type QueryCacheDictKey } from './lib/i18n';
export { runQueryCacheEngine } from './model/engine';
export { QUERY_CACHE_PRESETS } from './model/presets';
export { QUERY_CACHE_LIMITS, validateQueryCacheInput } from './model/schema';
export { getScenarioTheory } from './model/theory';
export type {
  CacheEntrySnapshot,
  InFlightSnapshot,
  ObserverReceivingState,
  ObserverSnapshot,
  QueryCacheInput,
  QueryCacheState,
  QueryEventInput,
  QueryEventKind,
} from './model/types';
