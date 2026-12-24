import { tShell, type I18nTextRef, type Locale, type TheoryEntry } from '@shared/lib';
import {
  ErrorBoundary,
  PresenceSwap,
  RationalePanel,
  StageHeader,
  TheoryPanel,
} from '@shared/ui';
import type { QueryCacheInput } from '@entities/query-cache';
import { PlaybackBar, type PlaybackAction, type PlaybackState } from '@features/playback';
import { QueryCachePreview } from './QueryCachePreview';
import { Visualizer } from './Visualizer';

interface Props {
  locale: Locale;
  recordingMode: boolean;
  stageTab: 'theory' | 'visualizer' | 'preview';
  summaryText: string | null;
  activeInput: QueryCacheInput;
  theoryEntry: TheoryEntry;
  trace: {
    steps: Parameters<typeof Visualizer>[0]['steps'];
    warnings: { params?: Record<string, string | number | boolean> }[];
  };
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

export function QueryCacheStage({
  locale,
  recordingMode,
  stageTab,
  summaryText,
  activeInput,
  theoryEntry,
  trace,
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
  const maxStepMs = Math.max(
    ...trace.steps.map((s) => s.atMs),
    ...trace.steps.map((s) => s.state.inFlight?.resolvesAtMs ?? 0),
    ...trace.steps.map((s) => s.state.entry.gcScheduledAtMs ?? 0),
    1000,
  );

  const viewState = {
    tab: effectiveTab,
    input: activeInput,
    theoryEntry,
    trace,
    playback,
    playheadMs,
    effectActive,
    isTravelling,
    isDwelling,
    isFastForward,
    pauseProgress,
    currentStep,
    recordingMode,
    locale,
  };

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
        value={viewState}
        exitMs={260}
        className={`stage-swap dir-${effectiveTab === 'theory' ? 'back' : 'forward'}`}
      >
        {(v) =>
          v.tab === 'theory' ? (
            <TheoryPanel
              key={`${v.input.presetId ?? 'custom'}-${v.locale}`}
              locale={v.locale}
              entry={v.theoryEntry}
            />
          ) : (
            <div className="stage-viz-pane">
              <ErrorBoundary locale={v.locale} onReset={onResetPreset}>
                {v.tab === 'preview' ? (
                  <QueryCachePreview
                    locale={v.locale}
                    input={v.input}
                    steps={v.trace.steps}
                    cursor={v.playback.cursor}
                    playheadMs={v.playheadMs}
                    maxStepMs={maxStepMs}
                  />
                ) : (
                  <Visualizer
                    locale={v.locale}
                    input={v.input}
                    steps={v.trace.steps}
                    cursor={v.playback.cursor}
                    playheadMs={v.playheadMs}
                    effectActive={v.effectActive}
                    isTravelling={v.isTravelling}
                    isFastForward={v.isFastForward}
                    onJump={(idx) => onDispatch({ type: 'SCRUB', cursor: idx })}
                    onScrubMs={onScrubMs}
                  />
                )}
              </ErrorBoundary>

              {v.trace.warnings.length > 0 && (
                <div className="inline-error" role="status">
                  {v.trace.warnings.map((w, i) => (
                    <span key={i}>{tShell(v.locale, 'truncatedWarning', w.params)}</span>
                  ))}
                </div>
              )}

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
                  state={v.playback}
                  dispatch={onDispatch}
                  compact={v.recordingMode}
                  playheadMs={v.playheadMs}
                  maxMs={maxStepMs}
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
