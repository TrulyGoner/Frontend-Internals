import { useMemo } from 'react';
import { eventLoopModule, tEL, type EventLoopState } from '@entities/event-loop';
import type { Locale, TraceStep } from '@shared/lib';
import { FlowBadge, SpanBar, useTimelineScrub } from '@shared/ui';

interface Props {
  locale: Locale;
  steps: TraceStep<EventLoopState>[];
  cursor: number;
  playheadMs: number;
  effectActive: boolean;
  isTravelling: boolean;
  isFastForward: boolean;
  onJump: (index: number) => void;
  onScrubMs?: (ms: number) => void;
}

interface LaneItem {
  start: number;
  end: number;
  kind: string;
  label: string;
}

const LANES = ['stack', 'micro', 'macro', 'render', 'idle'] as const;

function buildTimeline(steps: TraceStep<EventLoopState>[]) {
  const spans = new Map<string, LaneItem[]>();
  for (const lane of LANES) spans.set(lane, []);
  let rawMaxMs = 20;
  for (const s of steps) {
    rawMaxMs = Math.max(rawMaxMs, s.atMs);
    if (s.state.lastSpan) {
      const sp = s.state.lastSpan;
      rawMaxMs = Math.max(rawMaxMs, sp.endMs);
      const list = spans.get(sp.lane)!;
      const last = list[list.length - 1];
      if (!last || last.start !== sp.startMs || last.end !== sp.endMs || last.label !== sp.label) {
        list.push({ start: sp.startMs, end: Math.max(sp.endMs, sp.startMs + 1), kind: sp.kind, label: sp.label });
      }
    }
  }
  const maxMs = rawMaxMs + Math.max(4, Math.round(rawMaxMs * 0.1));
  const ticks: number[] = [];
  for (let i = 0; i <= 5; i++) {
    ticks.push(Math.round((rawMaxMs / 5) * i));
  }
  const hasJank = steps.some(
    (s) => s.state.lastSpan?.kind === 'jank' || s.state.lastSpan?.kind === 'starved',
  );
  return { maxMs, rawMaxMs, ticks, spans, hasJank };
}

function pct(val: number, max: number): number {
  return Math.max(0, Math.min(100, (val / max) * 100));
}

export function EventLoopVisualizer({
  locale,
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
  const timeline = useMemo(() => buildTimeline(steps), [steps]);
  const scrub = useTimelineScrub(timeline.maxMs, onScrubMs);
  const playheadPct = pct(playheadMs, timeline.maxMs);
  const progressActive = playheadMs > 0 || isTravelling;
  const packetLabel = step.changes[0] ? eventLoopModule.translate(locale, step.changes[0].label) : null;

  const flowStackToApi = step.trigger.kind === 'async_split';
  const flowApiToQueues = step.trigger.kind.includes('enqueue');
  const flowToRender = step.trigger.kind === 'render_paint' || step.trigger.kind === 'raf_run';

  const laneTitles: Record<(typeof LANES)[number], string> = {
    stack: 'Stack',
    micro: 'Micro',
    macro: 'Macro',
    render: 'Render',
    idle: 'Idle',
  };

  return (
    <div className={isTravelling ? 'viz-stack is-travelling' : 'viz-stack'}>
      <div className="surface-card flow-panel">
        <div className="el-flow-grid">
          <div className="flow-node">
            <div className="flow-node-head">
              <span>{tEL(locale, 'viz.callStack')}</span>
              <span className="num">{state.callStack.length}</span>
            </div>
            <div className="flow-node-body">
              {state.callStack.length === 0 ? (
                <div className="empty-center">{tEL(locale, 'viz.empty')}</div>
              ) : (
                state.callStack.map((f) => (
                  <div key={f.id} className="obs-row">
                    <span className="mono obs-id">{f.label}</span>
                    <span className="tag tag-fetching">{f.kind}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <FlowBadge
            toneClass={flowStackToApi ? 'is-network' : ''}
            pulse={effectActive && flowStackToApi}
            packetLabel={flowStackToApi ? packetLabel : null}
            packetKey={`${step.index}-sa`}
          />

          <div className="flow-node">
            <div className="flow-node-head">
              <span>{tEL(locale, 'viz.webApis')}</span>
              <span className="num">{state.webApis.length}</span>
            </div>
            <div className="flow-node-body">
              {state.webApis.length === 0 ? (
                <div className="empty-center">{tEL(locale, 'viz.empty')}</div>
              ) : (
                state.webApis.map((w) => (
                  <div key={w.id} className="obs-row">
                    <span className="mono obs-id">{w.label}</span>
                    <span className={`tag ${w.clamped ? 'tag-stale' : 'tag-idle'} num`}>
                      @{w.readyAtMs}ms
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <FlowBadge
            toneClass={flowApiToQueues ? 'is-network' : ''}
            pulse={effectActive && flowApiToQueues}
            packetLabel={flowApiToQueues ? packetLabel : null}
            packetKey={`${step.index}-aq`}
          />

          <div className="flow-node">
            <div className="flow-node-head">
              <span>{tEL(locale, 'viz.queues')}</span>
              <span className="num">
                {state.microQueue.length + state.macroQueue.length + state.rafQueue.length + state.idleQueue.length}
              </span>
            </div>
            <div className="flow-node-body el-queues-body">
              {state.microQueue.length === 0 &&
              state.macroQueue.length === 0 &&
              state.rafQueue.length === 0 &&
              state.idleQueue.length === 0 ? (
                <div className="empty-center">{tEL(locale, 'viz.empty')}</div>
              ) : (
                <>
                  {state.microQueue.map((q) => (
                    <div key={q.id} className="obs-row">
                      <span className="mono obs-id">{q.label}</span>
                      <span className="tag tag-fresh">{tEL(locale, 'viz.micro')}</span>
                    </div>
                  ))}
                  {state.rafQueue.map((q) => (
                    <div key={q.id} className="obs-row">
                      <span className="mono obs-id">{q.label}</span>
                      <span className="tag tag-fetching">{tEL(locale, 'viz.raf')}</span>
                    </div>
                  ))}
                  {state.macroQueue.map((q) => (
                    <div key={q.id} className="obs-row">
                      <span className="mono obs-id">{q.label}</span>
                      <span className="tag tag-stale">{tEL(locale, 'viz.macro')}</span>
                    </div>
                  ))}
                  {state.idleQueue.map((q) => (
                    <div key={q.id} className="obs-row">
                      <span className="mono obs-id">{q.label}</span>
                      <span className="tag tag-idle">{tEL(locale, 'viz.idle')}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          <FlowBadge
            toneClass={flowToRender ? 'is-fresh' : ''}
            pulse={effectActive && flowToRender}
            packetLabel={flowToRender ? packetLabel : null}
            packetKey={`${step.index}-qr`}
          />

          <div className="flow-node">
            <div className="flow-node-head">
              <span>{tEL(locale, 'viz.render')}</span>
              <span className={`tag tag-${state.render.status === 'painted' ? 'fresh' : state.render.status === 'jank' || state.render.status === 'starved' ? 'error' : 'idle'}`}>
                {state.render.status}
              </span>
            </div>
            <div className="flow-node-body">
              <div className="cache-kv mono">
                <span>Frame #{state.render.frame}</span>
                <span>{state.render.frameBudgetMs} ms</span>
                {state.backgroundTab && <span className="tag tag-stale">bg 1000ms</span>}
              </div>
              <div className="empty-center num">
                {tEL(locale, 'viz.dropped')}: {state.counters.droppedFrames}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="surface-card swimlanes">
        <div className="swim-top">
          <span className="swim-title">{tEL(locale, 'viz.timeline')}</span>
          <div className="swim-legend">
            <span className="legend-item">
              <span className="legend-dot dot-network" />
              {tEL(locale, 'viz.legendStack')}
            </span>
            <span className="legend-item">
              <span className="legend-dot dot-fresh" />
              {tEL(locale, 'viz.legendMicro')}
            </span>
            <span className="legend-item">
              <span className="legend-dot dot-stale" />
              {tEL(locale, 'viz.legendMacro')}
            </span>
            <span className="legend-item">
              <span className="legend-dot dot-gc" />
              {tEL(locale, 'viz.legendRender')}
            </span>
            {timeline.hasJank && (
              <span className="legend-item">
                <span className="legend-dot dot-error" />
                {tEL(locale, 'viz.legendJank')}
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
          <div className="swim-overlay">
            {timeline.ticks.map((t) => (
              <div key={`g-${t}`} className="grid-line" style={{ left: `${pct(t, timeline.maxMs)}%` }} />
            ))}
            <div className={isFastForward ? 'playhead is-ff' : 'playhead'} style={{ left: `${playheadPct}%` }} />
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

          {LANES.map((lane) => (
            <div key={lane} className="swim-lane">
              <div className="lane-label mono">{laneTitles[lane]}</div>
              <div className="lane-track">
                {(timeline.spans.get(lane) ?? []).map((sp, idx) => {
                  const barClass =
                    sp.kind === 'jank' || sp.kind === 'starved'
                      ? 'bar-error bar-hatched'
                      : lane === 'micro'
                        ? 'bar-fresh'
                        : lane === 'macro'
                          ? 'bar-stale'
                          : lane === 'render'
                            ? 'bar-render'
                            : lane === 'idle'
                              ? 'bar-idle'
                              : 'bar-fetching';
                  return (
                    <SpanBar
                      key={idx}
                      className={barClass}
                      start={sp.start}
                      end={sp.end}
                      maxMs={timeline.maxMs}
                      minWidthPct={1.2}
                      playheadMs={playheadMs}
                      progressActive={progressActive}
                      title={sp.label}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
