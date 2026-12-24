import { tQC, type QueryCacheInput, type QueryCacheState } from '@entities/query-cache';
import type { Locale, TraceStep } from '@shared/lib';
import { BrowserPreviewFrame } from '@shared/ui';

interface QueryCachePreviewProps {
  locale: Locale;
  input: QueryCacheInput;
  steps: TraceStep<QueryCacheState>[];
  cursor: number;
  playheadMs: number;
  maxStepMs: number;
}

export function QueryCachePreview({
  locale,
  input,
  steps,
  cursor,
  playheadMs,
  maxStepMs,
}: QueryCachePreviewProps) {
  const step = steps[Math.min(cursor, steps.length - 1)];
  const state = step.state;
  const req = state.inFlight;
  const reqPct = req
    ? Math.max(0, Math.min(100, ((playheadMs - req.startedAtMs) / Math.max(1, req.resolvesAtMs - req.startedAtMs)) * 100))
    : 0;
  const overallPct = maxStepMs > 0 ? Math.max(0, Math.min(100, (playheadMs / maxStepMs) * 100)) : 0;

  const mounted = state.observers.filter((o) => o.mounted);
  const statusTone = state.networkOnline === false
    ? 'warn'
    : req
      ? req.willFail ? 'error' : 'info'
      : state.entry.status === 'fresh'
        ? 'ok'
        : state.entry.status === 'error'
          ? 'error'
          : state.entry.status === 'stale'
            ? 'warn'
            : 'idle';

  const statusText = state.networkOnline === false
    ? 'offline'
    : req
      ? `${req.id} · ${Math.round(reqPct)}%`
      : state.entry.exists
        ? state.entry.status
        : locale === 'en' ? 'empty' : 'пусто';

  const staleLeft = state.entry.exists && state.entry.status === 'fresh' && state.entry.staleAtMs !== null
    ? Math.max(0, Math.round(state.entry.staleAtMs - playheadMs))
    : null;
  const gcLeft = state.entry.exists && state.entry.gcScheduledAtMs !== null
    ? Math.max(0, Math.round(state.entry.gcScheduledAtMs - playheadMs))
    : null;

  return (
    <BrowserPreviewFrame
      url={`https://app.example.com/view?key=${encodeURIComponent(state.queryKey)}`}
      statusText={statusText}
      statusTone={statusTone}
      loadingProgress={req ? reqPct : overallPct}
      devtools={
        <div className="pv-devtools-bar mono num">
          <span>{tQC(locale, 'viz.networkCalls')}: <strong>{state.counters.networkCalls}</strong></span>
          <span>{tQC(locale, 'viz.deduped')}: <strong>+{state.counters.dedupedSubscribers}</strong></span>
          <span>{tQC(locale, 'viz.cacheHits')}: <strong>{state.counters.cacheHits}</strong></span>
          <span>GC: <strong>{state.counters.gcCollections}</strong></span>
          <span>{tQC(locale, 'viz.retries')}: <strong>{state.counters.retries}</strong></span>
          <span><strong>{Math.round(playheadMs)}</strong> / {maxStepMs} ms</span>
        </div>
      }
    >
      <div className="qc-preview">
        <div className="qc-pv-topbar">
          <span className="mono qc-pv-key">{state.queryKey}</span>
          <div className="qc-pv-chips">
            {state.entry.isOptimistic && <span className="tag tag-fetching">optimistic</span>}
            {state.entry.isPlaceholder && <span className="tag tag-stale">placeholder</span>}
            {state.entry.errorStatus && <span className="tag tag-error">HTTP {state.entry.errorStatus}</span>}
            {staleLeft !== null && !input.infiniteStale && (
              <span className="tag tag-fresh mono num">fresh {staleLeft} ms</span>
            )}
            {gcLeft !== null && (
              <span className="tag tag-idle mono num">GC {gcLeft} ms</span>
            )}
          </div>
        </div>

        <div className="qc-pv-grid">
          {mounted.length === 0 ? (
            <div className="qc-pv-empty">
              <div className="qc-pv-empty-title">
                {locale === 'en' ? 'No active components on screen' : 'На экране нет активных компонентов'}
              </div>
              <div className="mono muted-line">
                {gcLeft !== null
                  ? locale === 'en'
                    ? `Cache entry waits for GC (${gcLeft} ms left)`
                    : `Запись кэша ждёт GC (осталось ${gcLeft} ms)`
                  : state.entry.exists
                    ? locale === 'en' ? 'Inactive entry stays cached.' : 'Неактивная запись хранится в кэше.'
                    : locale === 'en' ? 'Cache is empty.' : 'Кэш пуст.'}
              </div>
            </div>
          ) : (
            mounted.map((obs) => {
              const showSkeleton = !state.entry.hasData && (obs.receivingState === 'loading' || req);
              const isStale = obs.receivingState === 'stale';
              const isErr = obs.receivingState === 'error';
              return (
                <div key={obs.id} className={`qc-widget-card is-${obs.receivingState}`}>
                  <div className="qc-widget-head">
                    <span className="mono qc-widget-name">{obs.id}</span>
                    <span className={`tag tag-${obs.receivingState}`}>{obs.receivingState}</span>
                  </div>
                  {showSkeleton ? (
                    <div className="qc-widget-skel">
                      <div className="qc-skel-track">
                        <div className={req?.willFail ? 'qc-skel-fill is-fail' : 'qc-skel-fill'} style={{ width: `${Math.max(12, reqPct)}%` }} />
                      </div>
                      <span className="mono muted-line">
                        {state.networkOnline === false
                          ? locale === 'en' ? 'Paused (offline)...' : 'Пауза (offline)...'
                          : locale === 'en' ? `Loading ${req?.id ?? ''}...` : `Загрузка ${req?.id ?? ''}...`}
                      </span>
                    </div>
                  ) : (
                    <div className="qc-widget-data">
                      <div className="qc-ver mono">
                        {state.entry.hasData ? `data: v${state.entry.dataVersion}` : 'data: -'}
                      </div>
                      <div className="muted-line">
                        {isErr
                          ? locale === 'en' ? 'Request failed; showing fallback.' : 'Запрос упал; показан fallback.'
                          : isStale
                            ? req
                              ? locale === 'en' ? `Showing stale data while ${req.id} refreshes.` : `Старые данные, в фоне идёт ${req.id}.`
                              : locale === 'en' ? 'Served stale copy from cache.' : 'Показана устаревшая копия из кэша.'
                            : locale === 'en' ? 'Up-to-date data served from cache.' : 'Свежие данные из кэша.'}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {req && (
          <div className={`qc-net-toast mono ${req.willFail ? 'is-fail' : ''}`}>
            <span>{req.id} (attempt {req.attempt})</span>
            <div className="qc-net-bar">
              <div className={req.willFail ? 'qc-net-fill is-fail' : 'qc-net-fill'} style={{ width: `${reqPct}%` }} />
            </div>
            <span className="num">{req.dedupedCount > 0 ? `dedup +${req.dedupedCount}` : `${Math.round(reqPct)}%`}</span>
          </div>
        )}
      </div>
    </BrowserPreviewFrame>
  );
}
