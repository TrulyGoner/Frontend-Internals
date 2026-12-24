import { useMemo } from 'react';
import { reactRenderingModule, tRR, type ReactRenderingState } from '@entities/react-rendering';
import type { Locale, TraceStep } from '@shared/lib';
import { FlowBadge, SpanBar, useTimelineScrub } from '@shared/ui';

interface Props {
  locale: Locale;
  steps: TraceStep<ReactRenderingState>[];
  cursor: number;
  playheadMs: number;
  effectActive: boolean;
  isTravelling: boolean;
  isFastForward: boolean;
  onJump: (index: number) => void;
  onScrubMs?: (ms: number) => void;
}

const LANES = ['trigger', 'render', 'commit', 'paint', 'effect'] as const;

function buildTimeline(steps: TraceStep<ReactRenderingState>[]) {
  const spans = new Map<string, { start: number; end: number; kind: string; label: string }[]>();
  for (const l of LANES) spans.set(l, []);
  let rawMax = 12;
  for (const s of steps) {
    rawMax = Math.max(rawMax, s.atMs);
    const sp = s.state.lastSpan;
    if (sp) {
      rawMax = Math.max(rawMax, sp.endMs);
      spans.get(sp.lane)!.push({
        start: sp.startMs,
        end: Math.max(sp.endMs, sp.startMs + 1),
        kind: sp.kind,
        label: sp.label,
      });
    }
  }
  const maxMs = rawMax + Math.max(2, Math.round(rawMax * 0.1));
  const ticks = Array.from({ length: 6 }, (_, i) => Math.round((rawMax / 5) * i));
  return { maxMs, ticks, spans };
}

function pct(val: number, max: number) {
  return Math.max(0, Math.min(100, (val / max) * 100));
}

export function ReactRenderingVisualizer({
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
  const progressActive = playheadMs > 0 || isTravelling;
  const packetLabel = step.changes[0] ? reactRenderingModule.translate(locale, step.changes[0].label) : null;

  const laneLabels: Record<(typeof LANES)[number], string> = {
    trigger: 'Trigger',
    render: 'Render',
    commit: 'Commit',
    paint: 'Paint',
    effect: 'Effect',
  };

  function nodeTag(status: string) {
    if (status === 'skipped') return 'tag-fresh';
    if (status === 'stale' || status === 'interrupted' || status === 'waiting') return 'tag-stale';
    if (status === 'remounted') return 'tag-error';
    return 'tag-fetching';
  }

  return (
    <div className={isTravelling ? 'viz-stack is-travelling' : 'viz-stack'}>
      <div className="surface-card flow-panel">
        <div className="el-flow-grid">
          <div className="flow-node">
            <div className="flow-node-head">
              <span>{tRR(locale, 'viz.trigger')}</span>
            </div>
            <div className="flow-node-body">
              <div className="empty-center mono">{state.triggerLabel}</div>
            </div>
          </div>

          <FlowBadge
            toneClass={step.trigger.kind === 'trigger' ? 'is-network' : ''}
            pulse={effectActive}
            packetLabel={step.trigger.kind === 'trigger' ? packetLabel : null}
            packetKey={`${step.index}-tr`}
          />

          <div className="flow-node">
            <div className="flow-node-head">
              <span>{tRR(locale, 'viz.renderPhase')}</span>
              <span className="num">{state.renderNodes.length}</span>
            </div>
            <div className="flow-node-body">
              {state.renderNodes.length === 0 ? (
                <div className="empty-center">{tRR(locale, 'viz.empty')}</div>
              ) : (
                state.renderNodes.map((n) => (
                  <div key={n.id} className="obs-row">
                    <span className="mono obs-id">{n.id}</span>
                    <span className={`tag ${nodeTag(n.status)}`}>{n.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <FlowBadge
            toneClass={step.trigger.kind === 'commit' ? 'is-network' : ''}
            pulse={effectActive}
            packetLabel={step.trigger.kind === 'commit' ? packetLabel : null}
            packetKey={`${step.index}-rc`}
          />

          <div className="flow-node">
            <div className="flow-node-head">
              <span>{tRR(locale, 'viz.commitPhase')}</span>
              <span className="num">{state.commitOps.length}</span>
            </div>
            <div className="flow-node-body">
              {state.commitOps.length === 0 ? (
                <div className="empty-center">{tRR(locale, 'viz.empty')}</div>
              ) : (
                state.commitOps.map((op, i) => (
                  <div key={i} className="obs-row">
                    <span className="mono obs-id">{op}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <FlowBadge
            toneClass={step.trigger.kind === 'paint' ? 'is-fresh' : ''}
            pulse={effectActive}
            packetLabel={step.trigger.kind === 'paint' ? packetLabel : null}
            packetKey={`${step.index}-cp`}
          />

          <div className="flow-node">
            <div className="flow-node-head">
              <span>{tRR(locale, 'viz.paint')}</span>
              <span className={`tag ${state.paintStatus === 'painted' ? 'tag-fresh' : state.paintStatus === 'blocked' ? 'tag-error' : 'tag-idle'}`}>
                {state.paintStatus}
              </span>
            </div>
            <div className="flow-node-body">
              {state.effectQueue.length === 0 ? (
                <div className="empty-center num">{state.counters.totalMs} ms</div>
              ) : (
                state.effectQueue.map((eq, i) => (
                  <div key={i} className="obs-row">
                    <span className="mono obs-id">{eq}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="surface-card swimlanes">
        <div className="swim-top">
          <span className="swim-title">{tRR(locale, 'viz.timeline')}</span>
          <div className="swim-legend">
            <span className="legend-item"><span className="legend-dot dot-network" />{tRR(locale, 'viz.legendRender')}</span>
            <span className="legend-item"><span className="legend-dot dot-fresh" />{tRR(locale, 'viz.legendPaint')}</span>
            <span className="legend-item"><span className="legend-dot dot-stale" />{tRR(locale, 'viz.legendEffect')}</span>
            <span className="legend-item"><span className="legend-dot dot-gc" />{tRR(locale, 'viz.legendCommit')}</span>
          </div>
        </div>

        <div className="swim-axis-row">
          <div />
          <div className="swim-axis mono num">
            {timeline.ticks.map((t) => (
              <span key={t} style={{ left: `${pct(t, timeline.maxMs)}%` }}>{t}</span>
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
            <div className={isFastForward ? 'playhead is-ff' : 'playhead'} style={{ left: `${pct(playheadMs, timeline.maxMs)}%` }} />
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
              <div className="lane-label mono">{laneLabels[lane]}</div>
              <div className="lane-track">
                {(timeline.spans.get(lane) ?? []).map((sp, i) => {
                  const cls =
                    sp.kind === 'skip'
                      ? 'bar-idle'
                      : sp.kind === 'warn'
                        ? 'bar-error bar-hatched'
                        : lane === 'paint'
                          ? 'bar-fresh'
                          : lane === 'commit'
                            ? 'bar-render'
                            : lane === 'effect'
                              ? 'bar-stale'
                              : 'bar-fetching';
                  return (
                    <SpanBar
                      key={i}
                      className={cls}
                      start={sp.start}
                      end={sp.end}
                      maxMs={timeline.maxMs}
                      minWidthPct={1.5}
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
