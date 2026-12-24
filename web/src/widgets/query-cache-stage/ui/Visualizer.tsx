import { useMemo } from 'react';
import { queryCacheModule, tQC, type QueryCacheInput, type QueryCacheState } from '@entities/query-cache';
import type { Locale, TraceStep } from '@shared/lib';
import { FlowBadge, PresenceCollapse, PresenceSwap, SpanBar, usePresenceList, useTimelineScrub } from '@shared/ui';

interface Props {
  locale: Locale;
  input: QueryCacheInput;
  steps: TraceStep<QueryCacheState>[];
  cursor: number;
  playheadMs: number;
  effectActive: boolean;
  isTravelling: boolean;
  isFastForward: boolean;
  onJump: (index: number) => void;
  onScrubMs?: (ms: number) => void;
}

interface Span {
  start: number;
  end: number;
  kind: string;
  label?: string;
}

function buildTimelineModel(steps: TraceStep<QueryCacheState>[]) {
  const rawMaxMs = Math.max(
    1000,
    ...steps.map((s) => s.atMs),
    ...steps.map((s) => s.state.inFlight?.resolvesAtMs ?? 0),
    ...steps.map((s) => s.state.entry.gcScheduledAtMs ?? 0),
  );
  // Add a short tail after the final event so its resulting status (e.g. stale) renders on the bars.
  const tailMs = Math.max(400, Math.round(rawMaxMs * 0.12));
  const maxMs = rawMaxMs + tailMs;

  const observerIds: string[] = [];
  for (const step of steps) {
    for (const obs of step.state.observers) {
      if (!observerIds.includes(obs.id)) observerIds.push(obs.id);
    }
  }

  const observerSpans = new Map<string, Span[]>();
  for (const id of observerIds) {
    const spans: Span[] = [];
    for (let i = 0; i < steps.length; i++) {
      const start = steps[i].atMs;
      const end = i < steps.length - 1 ? steps[i + 1].atMs : maxMs;
      if (end <= start) continue;
      const found = steps[i].state.observers.find((o) => o.id === id);
      if (found && found.mounted) {
        const last = spans[spans.length - 1];
        if (last && last.end === start && last.kind === found.receivingState) {
          last.end = end;
        } else {
          spans.push({ start, end, kind: found.receivingState });
        }
      }
    }
    observerSpans.set(id, spans);
  }

  const cacheSpans: Span[] = [];
  for (let i = 0; i < steps.length; i++) {
    const start = steps[i].atMs;
    const end = i < steps.length - 1 ? steps[i + 1].atMs : maxMs;
    if (end <= start) continue;
    const { status, gcScheduledAtMs, exists } = steps[i].state.entry;
    const kind = exists ? (gcScheduledAtMs !== null && status !== 'error' ? `${status}-gc` : status) : 'empty';
    const last = cacheSpans[cacheSpans.length - 1];
    if (last && last.end === start && last.kind === kind) {
      last.end = end;
    } else if (kind !== 'empty') {
      cacheSpans.push({ start, end, kind });
    }
  }

  const netSpans: Span[] = [];
  for (let i = 0; i < steps.length; i++) {
    const start = steps[i].atMs;
    const end = i < steps.length - 1 ? steps[i + 1].atMs : maxMs;
    if (end <= start) continue;
    const req = steps[i].state.inFlight;
    if (req) {
      const kind = req.willFail ? 'error' : 'fetching';
      const last = netSpans[netSpans.length - 1];
      if (last && last.end === start && last.label === req.id && last.kind === kind) {
        last.end = end;
      } else {
        netSpans.push({ start, end, kind, label: req.id });
      }
    }
  }

  const ticks: number[] = [];
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i++) {
    ticks.push(Math.round((rawMaxMs / tickCount) * i));
  }

  return { maxMs, rawMaxMs, ticks, observerIds, observerSpans, cacheSpans, netSpans };
}

function pct(val: number, max: number): number {
  return Math.max(0, Math.min(100, (val / max) * 100));
}

export function Visualizer({
  locale,
  input,
  steps,
  cursor,
  playheadMs,
  effectActive,
  isTravelling,
  isFastForward,
  onJump,
  onScrubMs,
}: Props) {
  const step = steps[cursor];
  const state = step.state;
  const changedPaths = new Set(step.changes.map((c) => c.path));

  const timeline = useMemo(() => buildTimelineModel(steps), [steps]);
  const scrub = useTimelineScrub(timeline.maxMs, onScrubMs);
  const hasErrorLegend =
    timeline.netSpans.some((sp) => sp.kind === 'error') ||
    timeline.cacheSpans.some((sp) => sp.kind === 'error');
  const playheadPct = pct(playheadMs, timeline.maxMs);
  const progressActive = playheadMs > 0 || isTravelling;
  const packetLabel = step.changes[0] ? queryCacheModule.translate(locale, step.changes[0].label) : null;

  const flowObsToNet =
    step.trigger.kind === 'mount_miss' ||
    step.trigger.kind === 'mount_stale_refetch' ||
    step.trigger.kind === 'mount_error_retry' ||
    step.trigger.kind === 'mount_dedup' ||
    step.trigger.kind === 'invalidate_refetch' ||
    step.trigger.kind === 'focus_refetch';

  const flowNetToCache =
    step.trigger.kind === 'fetch_resolve'
      ? state.entry.status === 'stale'
        ? 'stale'
        : 'fresh'
      : step.trigger.kind === 'fetch_error_retry' || step.trigger.kind === 'fetch_error_final'
        ? 'error'
        : step.trigger.kind === 'retry_start'
          ? 'network'
          : '';

  const isInfiniteFresh = Boolean(
    input.infiniteStale && state.entry.exists && state.entry.hasData && state.entry.status === 'fresh',
  );
  const staleRemainingMs =
    state.entry.exists && state.entry.status === 'fresh' && state.entry.staleAtMs !== null
      ? Math.max(0, Math.round(state.entry.staleAtMs - playheadMs))
      : 0;
  const staleProgress = isInfiniteFresh
    ? 100
    : input.staleTimeMs > 0
      ? Math.min(100, (staleRemainingMs / input.staleTimeMs) * 100)
      : 0;

  const gcRemainingMs =
    state.entry.exists && state.entry.gcScheduledAtMs !== null
      ? Math.max(0, Math.round(state.entry.gcScheduledAtMs - playheadMs))
      : null;
  const gcProgress =
    gcRemainingMs !== null && input.gcTimeMs > 0
      ? Math.min(100, (gcRemainingMs / input.gcTimeMs) * 100)
      : 0;

  const reqDurationMs = state.inFlight
    ? Math.max(1, state.inFlight.resolvesAtMs - state.inFlight.startedAtMs)
    : 1;
  const reqProgressPct = state.inFlight
    ? Math.max(0, Math.min(100, ((playheadMs - state.inFlight.startedAtMs) / reqDurationMs) * 100))
    : 0;

  const observerEntries = usePresenceList(state.observers, 380);
  const netKey = state.inFlight ? `req-${state.inFlight.id}-${state.inFlight.attempt}` : 'idle';
  const cacheKey = state.entry.exists ? 'exists' : 'empty';
  const showFreshTimer =
    state.entry.exists &&
    state.entry.hasData &&
    !state.entry.isOptimistic &&
    !state.entry.isPlaceholder &&
    (input.staleTimeMs > 0 || isInfiniteFresh);
  const showGcTimer = state.entry.exists && gcRemainingMs !== null;

  return (
    <div className={isTravelling ? 'viz-stack is-travelling' : 'viz-stack'}>
      {/* Flow container */}
      <div className="surface-card flow-panel">
        <div className="flow-grid">
          <div className="flow-node">
            <div className="flow-node-head">
              <span>{tQC(locale, 'viz.observers')}</span>
              <span className="num">{state.observers.filter((o) => o.mounted).length}</span>
            </div>
            <div className="flow-node-body obs-body">
              <div
                className={state.observers.length === 0 ? 'empty-center obs-empty is-visible' : 'empty-center obs-empty'}
                aria-hidden={state.observers.length > 0}
              >
                {tQC(locale, 'viz.noObservers')}
              </div>
              <div className="obs-stack">
                {observerEntries.map(({ id, item: obs, phase }) => {
                  const badgeState = obs.mounted ? obs.receivingState : 'idle';
                  const badgeLabel = obs.mounted ? obs.receivingState : tQC(locale, 'viz.unmounted');
                  const exiting = phase === 'exiting';
                  return (
                    <div
                      key={id}
                      className={`obs-slot is-${phase}`}
                      aria-hidden={exiting || undefined}
                    >
                      <div className="obs-slot-inner">
                        <div
                          className={`obs-row ${obs.mounted ? '' : 'is-off'} ${
                            !exiting && effectActive && changedPaths.has(`observers.${obs.id}`)
                              ? 'is-changed'
                              : ''
                          }`}
                        >
                          <span className="mono obs-id">{obs.id}</span>
                          <span
                            key={`${id}-${badgeState}`}
                            className={`tag tag-anim tag-${badgeState}`}
                          >
                            {badgeLabel}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <FlowBadge
            toneClass={flowObsToNet ? 'is-network' : ''}
            pulse={effectActive && flowObsToNet}
            packetLabel={flowObsToNet ? packetLabel : null}
            packetKey={`${step.index}-on`}
          />

          <div
            className={`flow-node ${
              effectActive && (changedPaths.has('inFlight') || changedPaths.has('inFlight.dedupedCount'))
                ? 'is-changed'
                : ''
            }`}
          >
            <div className="flow-node-head">
              <span>{tQC(locale, 'viz.network')}</span>
              <span className="num">{state.inFlight ? 1 : 0}</span>
            </div>
            <div className="flow-node-body">
              <PresenceSwap
                stateKey={netKey}
                value={{ req: state.inFlight, pct: reqProgressPct }}
              >
                {({ req, pct: barPct }) =>
                  req ? (
                    <div className={`req-card ${req.willFail ? 'is-fail' : ''}`}>
                      <div className="req-line">
                        <strong className="mono">{req.id}</strong>
                        <span className={`tag ${req.willFail ? 'tag-error' : 'tag-fetching'}`}>
                          {tQC(locale, 'viz.attempt')} {req.attempt}
                        </span>
                      </div>
                      <div className="req-window num mono">
                        {req.startedAtMs} - {req.resolvesAtMs} ms
                        {req.willFail ? ` (${tQC(locale, 'viz.willFail')})` : ''}
                      </div>
                      <div className="req-progress-track">
                        <div
                          className={req.willFail ? 'req-progress-fill is-fail' : 'req-progress-fill'}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      {req.dedupedCount > 0 && (
                        <div className="req-dedup-line">
                          {tQC(locale, 'viz.deduped')}: +{req.dedupedCount}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="empty-center">{tQC(locale, 'viz.noRequest')}</div>
                  )
                }
              </PresenceSwap>
            </div>
          </div>

          <FlowBadge
            toneClass={flowNetToCache ? `is-${flowNetToCache}` : ''}
            pulse={effectActive && Boolean(flowNetToCache)}
            packetLabel={flowNetToCache ? packetLabel : null}
            packetKey={`${step.index}-nc`}
          />

          <div
            className={`flow-node ${
              effectActive && (changedPaths.has('entry') || changedPaths.has('entry.status')) ? 'is-changed' : ''
            }`}
          >
            <div className="flow-node-head">
              <span>{tQC(locale, 'viz.cache')}</span>
              <span className={`tag tag-${state.entry.status}`}>{state.entry.status}</span>
            </div>
            <div className="flow-node-body">
              <div className="cache-key mono">{state.queryKey}</div>
              <PresenceSwap
                stateKey={cacheKey}
                value={{
                  entry: state.entry,
                  isInfiniteFresh,
                  staleRemainingMs,
                  staleProgress,
                  gcRemainingMs,
                  gcProgress,
                  showFreshTimer,
                  showGcTimer,
                }}
              >
                {(snap) =>
                  !snap.entry.exists ? (
                    <div className="empty-center">{tQC(locale, 'viz.emptyCache')}</div>
                  ) : (
                    <div className="cache-details">
                      <div className="cache-kv mono">
                        <span>fetchStatus: {snap.entry.fetchStatus}</span>
                        <span>
                          {tQC(locale, 'viz.dataVersion')}:{' '}
                          {snap.entry.hasData ? `v${snap.entry.dataVersion}` : '-'}
                        </span>
                        {snap.entry.lastError && snap.entry.hasData && (
                          <span className="tag tag-error">
                            {snap.entry.errorStatus ? `HTTP ${snap.entry.errorStatus}` : 'lastError'}
                          </span>
                        )}
                        {!snap.entry.hasData && snap.entry.errorStatus && (
                          <span className="tag tag-error">HTTP {snap.entry.errorStatus}</span>
                        )}
                        {snap.entry.isOptimistic && (
                          <span className="tag tag-fetching">optimistic</span>
                        )}
                        {snap.entry.isPlaceholder && (
                          <span className="tag tag-stale">placeholder</span>
                        )}
                        {state.networkOnline === false && (
                          <span className="tag tag-stale">offline</span>
                        )}
                      </div>
                      {state.extraEntries && state.extraEntries.length > 0 && (
                        <div className="extra-entries">
                          {state.extraEntries.map((ex) => (
                            <div key={ex.key} className="extra-entry-row">
                              <span className="mono">{ex.key}</span>
                              <span className={`tag tag-${ex.status}`}>{ex.status}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      <PresenceCollapse show={snap.showFreshTimer}>
                        <div className="timer-row">
                          <div className="timer-labels">
                            <span>{tQC(locale, 'viz.freshRemaining')}</span>
                            <span className="num mono">
                              {snap.isInfiniteFresh
                                ? tQC(locale, 'viz.infinite')
                                : `${snap.staleRemainingMs} ms`}
                            </span>
                          </div>
                          <div className="timer-track">
                            <div
                              className="timer-fill fill-fresh"
                              style={{ width: `${snap.staleProgress}%` }}
                            />
                          </div>
                        </div>
                      </PresenceCollapse>
                      <PresenceCollapse show={snap.showGcTimer}>
                        <div className="timer-row">
                          <div className="timer-labels">
                            <span>{tQC(locale, 'viz.gcRemaining')}</span>
                            <span className="num mono">{snap.gcRemainingMs ?? 0} ms</span>
                          </div>
                          <div className="timer-track">
                            <div
                              className="timer-fill fill-gc"
                              style={{ width: `${snap.gcProgress}%` }}
                            />
                          </div>
                        </div>
                      </PresenceCollapse>
                    </div>
                  )
                }
              </PresenceSwap>
            </div>
          </div>
        </div>
      </div>

      {/* Gantt / Swimlane Timeline */}
      <div className="surface-card swimlanes">
        <div className="swim-top">
          <span className="swim-title">{tQC(locale, 'viz.timeline')}</span>
          <div className="swim-legend">
            <span className="legend-item">
              <span className="legend-dot dot-network" />
              {tQC(locale, 'viz.legendRequest')}
            </span>
            <span className="legend-item">
              <span className="legend-dot dot-fresh" />
              {tQC(locale, 'viz.legendFresh')}
            </span>
            <span className="legend-item">
              <span className="legend-dot dot-stale" />
              {tQC(locale, 'viz.legendStale')}
            </span>
            {hasErrorLegend && (
              <span className="legend-item">
                <span className="legend-dot dot-error" />
                {tQC(locale, 'viz.legendError')}
              </span>
            )}
          </div>
        </div>

        <div className="swim-axis-row">
          <div />
          <div className="swim-axis mono num">
            {timeline.ticks.map((t) => (
              <span key={t} style={{ left: `${pct(t, timeline.maxMs)}%` }}>
                {t}
              </span>
            ))}
          </div>
        </div>

        <div
          ref={scrub.ref}
          className={`swim-body${onScrubMs ? ' is-scrubbable' : ''}${scrub.isDragging ? ' is-scrubbing' : ''}`}
          {...scrub.handlers}
        >
          {/* Vertical dashed tick grid + playhead + pins */}
          <div className="swim-overlay">
            {timeline.ticks.map((t) => (
              <div
                key={`g-${t}`}
                className="grid-line"
                style={{ left: `${pct(t, timeline.maxMs)}%` }}
              />
            ))}
            <div
              className={isFastForward ? 'playhead is-ff' : 'playhead'}
              style={{ left: `${playheadPct}%` }}
            />
            <div className="pin-row">
              {steps.map((s) => (
                <button
                  key={`${s.trigger.id}-${s.index}`}
                  type="button"
                  style={{ left: `${pct(s.atMs, timeline.maxMs)}%` }}
                  className={`step-pin ${s.index === cursor ? 'is-active' : s.index < cursor ? 'is-past' : ''}`}
                  title={`#${s.index + 1} (${s.atMs} ms) ${s.trigger.actor}`}
                  aria-label={`#${s.index + 1} (${s.atMs} ms)`}
                  onClick={() => onJump(s.index)}
                />
              ))}
            </div>
          </div>

          {timeline.observerIds.map((id) => (
            <div key={id} className="swim-lane">
              <div className="lane-label mono">{id}</div>
              <div className="lane-track">
                {(timeline.observerSpans.get(id) ?? []).map((sp, i) => (
                  <SpanBar
                    key={i}
                    className={`bar-${sp.kind}`}
                    start={sp.start}
                    end={sp.end}
                    maxMs={timeline.maxMs}
                    minWidthPct={1}
                    playheadMs={playheadMs}
                    progressActive={progressActive}
                  />
                ))}
              </div>
            </div>
          ))}

          <div className="swim-lane">
            <div className="lane-label mono">Network</div>
            <div className="lane-track">
              {timeline.netSpans.map((sp, i) => (
                <SpanBar
                  key={i}
                  className={`bar-${sp.kind} ${sp.kind === 'error' ? 'bar-hatched' : ''}`}
                  start={sp.start}
                  end={sp.end}
                  maxMs={timeline.maxMs}
                  minWidthPct={1.2}
                  playheadMs={playheadMs}
                  progressActive={progressActive}
                />
              ))}
            </div>
          </div>

          <div className="swim-lane">
            <div className="lane-label mono">Cache</div>
            <div className="lane-track">
              {timeline.cacheSpans.map((sp, i) => (
                <SpanBar
                  key={i}
                  className={`bar-${sp.kind}`}
                  start={sp.start}
                  end={sp.end}
                  maxMs={timeline.maxMs}
                  minWidthPct={1}
                  playheadMs={playheadMs}
                  progressActive={progressActive}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
