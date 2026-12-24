import { Fragment, useMemo } from 'react';
import {
  type I18nTextRef,
  type Locale,
  type PipelineState,
  type PipelineTone,
  type TheoryEntry,
  type TraceStep,
} from '@shared/lib';
import {
  ErrorBoundary,
  FlowBadge,
  PresenceSwap,
  RationalePanel,
  SpanBar,
  StageHeader,
  TheoryPanel,
  useTimelineScrub,
} from '@shared/ui';
import { PlaybackBar, type PlaybackAction, type PlaybackState } from '@features/playback';
import { CrpPreview } from './CrpPreview';
import { HttpCachePreview } from './HttpCachePreview';
import { PipelinePreview } from './PipelinePreview';

interface Props {
  locale: Locale;
  recordingMode: boolean;
  stageTab: 'theory' | 'visualizer' | 'preview';
  summaryText: string | null;
  theoryKey: string;
  theoryEntry: TheoryEntry;
  trace: { steps: TraceStep<PipelineState>[] };
  ghostTrace?: { steps: TraceStep<PipelineState>[] };
  ghostLabel?: string;
  previewKind?: 'http-cache' | 'crp' | 'async-races' | 'memory-workers';
  previewScenario?: string;
  previewEnabled?: boolean;
  playback: PlaybackState;
  playheadMs: number;
  effectActive: boolean;
  isTravelling: boolean;
  isDwelling: boolean;
  isFastForward: boolean;
  pauseProgress: number;
  translate: (locale: Locale, ref: I18nTextRef) => string;
  onTabChange: (tab: 'theory' | 'visualizer' | 'preview') => void;
  onDispatch: (action: PlaybackAction) => void;
  onScrubMs?: (ms: number) => void;
  onResetPreset: () => void;
  onOpenSections?: () => void;
  onOpenInspector?: () => void;
}

function toneTag(tone?: PipelineTone): string {
  if (tone === 'ok') return 'tag-fresh';
  if (tone === 'info') return 'tag-fetching';
  if (tone === 'warn') return 'tag-stale';
  if (tone === 'error') return 'tag-error';
  return 'tag-idle';
}

function toneBar(tone?: PipelineTone): string {
  if (tone === 'ok') return 'bar-fresh';
  if (tone === 'info') return 'bar-fetching';
  if (tone === 'warn') return 'bar-stale';
  if (tone === 'error') return 'bar-error bar-hatched';
  return 'bar-idle';
}

function toneEdge(tone?: PipelineTone): string {
  if (tone === 'ok') return 'is-fresh';
  if (tone === 'warn') return 'is-stale';
  if (tone === 'error') return 'is-error';
  if (tone === 'info') return 'is-network';
  return '';
}

function pct(val: number, max: number): number {
  return Math.max(0, Math.min(100, (val / max) * 100));
}

export function PipelineStage({
  locale,
  recordingMode,
  stageTab,
  summaryText,
  theoryKey,
  theoryEntry,
  trace,
  ghostTrace,
  ghostLabel,
  previewKind,
  previewScenario,
  previewEnabled = true,
  playback,
  playheadMs,
  effectActive,
  isTravelling,
  isDwelling,
  isFastForward,
  pauseProgress,
  translate,
  onTabChange,
  onDispatch,
  onScrubMs,
  onResetPreset,
  onOpenSections,
  onOpenInspector,
}: Props) {
  const effectiveTab = recordingMode ? 'visualizer' : stageTab;
  const currentStep = trace.steps[Math.min(playback.cursor, trace.steps.length - 1)];

  const timeline = useMemo(() => {
    const lanes = currentStep?.state.lanes ?? [];
    const spans = new Map<string, { start: number; end: number; tone: PipelineTone; label: string }[]>();
    const ghostSpans = new Map<string, { start: number; end: number; label: string }[]>();
    for (const l of lanes) {
      spans.set(l, []);
      ghostSpans.set(l, []);
    }
    let activeRawMax = 20;
    for (const s of trace.steps) {
      activeRawMax = Math.max(activeRawMax, s.atMs);
      const sp = s.state.lastSpan;
      if (sp) {
        activeRawMax = Math.max(activeRawMax, sp.endMs);
        if (!spans.has(sp.lane)) {
          spans.set(sp.lane, []);
          ghostSpans.set(sp.lane, []);
        }
        spans.get(sp.lane)!.push({
          start: sp.startMs,
          end: Math.max(sp.endMs, sp.startMs + 1),
          tone: sp.tone,
          label: sp.label,
        });
      }
    }
    let ghostRawMax = 0;
    for (const s of ghostTrace?.steps ?? []) {
      ghostRawMax = Math.max(ghostRawMax, s.atMs);
      const sp = s.state.lastSpan;
      if (sp) {
        ghostRawMax = Math.max(ghostRawMax, sp.endMs);
        if (!spans.has(sp.lane)) {
          spans.set(sp.lane, []);
          ghostSpans.set(sp.lane, []);
        }
        ghostSpans.get(sp.lane)!.push({
          start: sp.startMs,
          end: Math.max(sp.endMs, sp.startMs + 1),
          label: sp.label,
        });
      }
    }
    // Shared scale across active and ghost traces so time savings are visually accurate.
    const rawMax = Math.max(activeRawMax, ghostRawMax);
    const maxMs = rawMax + Math.max(4, Math.round(rawMax * 0.1));
    const ticks = Array.from({ length: 6 }, (_, i) => Math.round((rawMax / 5) * i));
    const activeEndMs = trace.steps[trace.steps.length - 1]?.atMs ?? 0;
    const ghostEndMs = ghostTrace?.steps[ghostTrace.steps.length - 1]?.atMs ?? 0;
    const deltaMs = ghostTrace ? activeEndMs - ghostEndMs : 0;
    return {
      lanes: Array.from(spans.keys()),
      maxMs,
      rawMax,
      activeEndMs: activeEndMs > 0 ? activeEndMs : rawMax,
      deltaMs,
      ticks,
      spans,
      ghostSpans,
    };
  }, [trace.steps, ghostTrace?.steps, currentStep?.state.lanes]);

  const scrub = useTimelineScrub(timeline.maxMs, onScrubMs);

  const colCount = currentStep?.state.columns.length ?? 4;

  return (
    <div className="stage">
      {!recordingMode && (
        <StageHeader
          locale={locale}
          stageTab={stageTab}
          summaryText={summaryText}
          onTabChange={onTabChange}
          onOpenSections={onOpenSections}
          onOpenInspector={onOpenInspector}
        />
      )}

      <PresenceSwap
        stateKey={effectiveTab}
        value={{ tab: effectiveTab, theoryKey, theoryEntry, currentStep, timeline, colCount, playheadMs, effectActive, isTravelling, isDwelling, isFastForward, pauseProgress, recordingMode, locale, previewKind, previewScenario, previewEnabled }}
        exitMs={260}
        className={`stage-swap dir-${effectiveTab === 'theory' ? 'back' : 'forward'}`}
      >
        {(v) =>
          v.tab === 'theory' ? (
            <TheoryPanel key={`${v.theoryKey}-${v.locale}`} locale={v.locale} entry={v.theoryEntry} />
          ) : (
            <div className="stage-viz-pane">
              <ErrorBoundary locale={v.locale} onReset={onResetPreset}>
                {v.tab === 'preview' && v.previewKind ? (
                  v.previewKind === 'http-cache' ? (
                    <HttpCachePreview
                      locale={v.locale}
                      scenario={v.previewScenario ?? ''}
                      enabled={v.previewEnabled}
                      trace={trace}
                      ghostTrace={ghostTrace}
                      cursor={playback.cursor}
                      playheadMs={v.playheadMs}
                      translate={translate}
                    />
                  ) : v.previewKind === 'crp' ? (
                    <CrpPreview
                      locale={v.locale}
                      scenario={v.previewScenario ?? ''}
                      enabled={v.previewEnabled}
                      trace={trace}
                      ghostTrace={ghostTrace}
                      cursor={playback.cursor}
                      playheadMs={v.playheadMs}
                    />
                  ) : (
                    <PipelinePreview
                      kind={v.previewKind}
                      locale={v.locale}
                      scenario={v.previewScenario ?? ''}
                      enabled={v.previewEnabled}
                      trace={trace}
                      ghostTrace={ghostTrace}
                      cursor={playback.cursor}
                      playheadMs={v.playheadMs}
                    />
                  )
                ) : (
                  <div className={v.isTravelling ? 'viz-stack pipeline-viz-stack is-travelling' : 'viz-stack pipeline-viz-stack'}>
                  <div className="surface-card flow-panel">
                    <div className={v.colCount === 3 ? 'flow-grid' : 'el-flow-grid'}>
                      {v.currentStep.state.columns.map((col, idx) => (
                        <Fragment key={col.title}>
                          <div className="flow-node">
                            <div className="flow-node-head">
                              <span>{col.title}</span>
                              {col.badge !== undefined && (
                                <span className={`tag ${toneTag(col.badgeTone)}`}>{col.badge}</span>
                              )}
                            </div>
                            <div className="flow-node-body">
                              {col.items.length === 0 ? (
                                <div className="empty-center">{col.emptyText ?? '-'}</div>
                              ) : (
                                col.items.map((it, i) => (
                                  <div key={i} className="obs-row">
                                    <span className="mono obs-id">{it.label}</span>
                                    {it.tag && <span className={`tag ${toneTag(it.tone)}`}>{it.tag}</span>}
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                          {idx < v.colCount - 1 && (
                            <FlowBadge
                              toneClass={v.currentStep.state.activeEdge === idx ? toneEdge(v.currentStep.state.activeEdgeTone ?? 'info') : ''}
                              pulse={v.effectActive && v.currentStep.state.activeEdge === idx}
                              packetLabel={
                                v.currentStep.state.activeEdge === idx && v.currentStep.changes[0]
                                  ? translate(v.locale, v.currentStep.changes[0].label)
                                  : null
                              }
                              packetKey={`${v.currentStep.index}-${idx}-${v.locale}`}
                            />
                          )}
                        </Fragment>
                      ))}
                    </div>
                  </div>

                  <div className="surface-card swimlanes">
                    <div className="swim-top">
                      <span className="swim-title">{v.locale === 'en' ? 'Timeline' : 'Хронология'}</span>
                      <div className="swim-legend">
                        <span className="legend-item">
                          <span className="legend-dot dot-network" />
                          {v.locale === 'en' ? 'active' : 'активно'}
                        </span>
                        <span className="legend-item">
                          <span className="legend-dot dot-fresh" />
                          {v.locale === 'en' ? 'hit / ok' : 'хит / ок'}
                        </span>
                        <span className="legend-item">
                          <span className="legend-dot dot-stale" />
                          {v.locale === 'en' ? 'wait / warn' : 'ожидание / риск'}
                        </span>
                        <span className="legend-item">
                          <span className="legend-dot dot-error" />
                          {v.locale === 'en' ? 'block / error' : 'блок / ошибка'}
                        </span>
                        {ghostTrace && (
                          <span className="legend-item">
                            <span className="legend-ghost" />
                            <span>{ghostLabel ?? (v.locale === 'en' ? 'alt mode' : 'альт. режим')}</span>
                            {v.timeline.deltaMs !== 0 && (
                              <span
                                className={`delta-pill mono num ${v.timeline.deltaMs < 0 ? 'is-saved' : 'is-slower'}`}
                              >
                                {v.timeline.deltaMs < 0 ? v.timeline.deltaMs : `+${v.timeline.deltaMs}`} ms
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="swim-axis-row">
                      <div />
                      <div className="swim-axis mono num">
                        {v.timeline.ticks.map((t) => (
                          <span key={t} style={{ left: `${pct(t, v.timeline.maxMs)}%` }}>{t}</span>
                        ))}
                      </div>
                    </div>

                    <div
                      ref={scrub.ref}
                      className={`swim-body${onScrubMs ? ' is-scrubbable' : ''}${scrub.isDragging ? ' is-scrubbing' : ''}`}
                      {...scrub.handlers}
                    >
                      <div className="swim-overlay">
                        {v.timeline.ticks.map((t) => (
                          <div key={`g-${t}`} className="grid-line" style={{ left: `${pct(t, v.timeline.maxMs)}%` }} />
                        ))}
                        <div className={v.isFastForward ? 'playhead is-ff' : 'playhead'} style={{ left: `${pct(v.playheadMs, v.timeline.maxMs)}%` }} />
                        <div className="pin-row">
                          {trace.steps.map((s) => (
                            <button
                              key={`${s.trigger.id}-${s.index}`}
                              type="button"
                              style={{ left: `${pct(s.atMs, v.timeline.maxMs)}%` }}
                              className={`step-pin ${s.index === playback.cursor ? 'is-active' : s.index < playback.cursor ? 'is-past' : ''}`}
                              title={`#${s.index + 1} (${s.atMs} ms) ${s.trigger.actor}`}
                              aria-label={`#${s.index + 1} (${s.atMs} ms)`}
                              onClick={() => onDispatch({ type: 'SCRUB', cursor: s.index })}
                            />
                          ))}
                        </div>
                      </div>

                      {v.timeline.lanes.map((lane) => (
                        <div key={lane} className="swim-lane">
                          <div className="lane-label mono">{lane}</div>
                          <div className="lane-track">
                            {(v.timeline.ghostSpans.get(lane) ?? []).map((g, i) => (
                              <div
                                key={`g-${i}`}
                                className="span-bar-ghost"
                                title={`${ghostLabel ?? (v.locale === 'en' ? 'alt mode' : 'альт. режим')}: ${g.label} (${g.end - g.start} ms)`}
                                style={{
                                  left: `${pct(g.start, v.timeline.maxMs)}%`,
                                  width: `${Math.max(1.5, pct(g.end - g.start, v.timeline.maxMs))}%`,
                                }}
                              />
                            ))}
                            {(v.timeline.spans.get(lane) ?? []).map((sp, i) => (
                              <SpanBar
                                key={i}
                                className={toneBar(sp.tone)}
                                start={sp.start}
                                end={sp.end}
                                maxMs={v.timeline.maxMs}
                                minWidthPct={1.5}
                                playheadMs={v.playheadMs}
                                progressActive={v.playheadMs > 0 || v.isTravelling}
                                title={sp.label}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                )}
              </ErrorBoundary>

              <div className="step-card">
                <RationalePanel
                  locale={v.locale}
                  step={v.currentStep}
                  playheadMs={v.playheadMs}
                  isFastForward={v.isFastForward}
                  pauseProgress={v.pauseProgress}
                  showPauseBar={v.isDwelling}
                  translate={translate}
                />
                <PlaybackBar
                  locale={v.locale}
                  state={playback}
                  dispatch={onDispatch}
                  compact={v.recordingMode}
                  playheadMs={v.playheadMs}
                  maxMs={v.timeline.activeEndMs}
                  onScrubMs={onScrubMs}
                />
              </div>
            </div>
          )
        }
      </PresenceSwap>
    </div>
  );
}
