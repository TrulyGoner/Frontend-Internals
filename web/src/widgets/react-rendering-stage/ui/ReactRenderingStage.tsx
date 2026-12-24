import { type I18nTextRef, type Locale, type TheoryEntry, type TraceStep } from '@shared/lib';
import { ErrorBoundary, PresenceSwap, RationalePanel, StageHeader, TheoryPanel } from '@shared/ui';
import type { ReactRenderingInput, ReactRenderingState } from '@entities/react-rendering';
import { PlaybackBar, type PlaybackAction, type PlaybackState } from '@features/playback';
import { ReactRenderingPreview } from './ReactRenderingPreview';
import { ReactRenderingVisualizer } from './ReactRenderingVisualizer';

interface Props {
  locale: Locale;
  recordingMode: boolean;
  stageTab: 'theory' | 'visualizer' | 'preview';
  summaryText: string | null;
  activeInput: ReactRenderingInput;
  theoryEntry: TheoryEntry;
  trace: { steps: TraceStep<ReactRenderingState>[] };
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

export function ReactRenderingStage({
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
    ...trace.steps.map((s) => s.state.lastSpan?.endMs ?? 0),
    12,
  );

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
        value={{ tab: effectiveTab, activeInput, theoryEntry, trace, playback, playheadMs, effectActive, isTravelling, isDwelling, isFastForward, pauseProgress, currentStep, recordingMode, locale }}
        exitMs={260}
        className={`stage-swap dir-${effectiveTab === 'theory' ? 'back' : 'forward'}`}
      >
        {(v) =>
          v.tab === 'theory' ? (
            <TheoryPanel key={`${v.activeInput.presetId ?? v.activeInput.scenario}-${v.locale}`} locale={v.locale} entry={v.theoryEntry} />
          ) : (
            <div className="stage-viz-pane">
              <ErrorBoundary locale={v.locale} onReset={onResetPreset}>
                {v.tab === 'preview' ? (
                  <ReactRenderingPreview
                    locale={v.locale}
                    steps={v.trace.steps}
                    cursor={v.playback.cursor}
                    playheadMs={v.playheadMs}
                    maxStepMs={maxStepMs}
                  />
                ) : (
                  <ReactRenderingVisualizer
                    locale={v.locale}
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
