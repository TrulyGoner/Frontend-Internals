import { type I18nTextRef, type Locale, type TheoryEntry } from '@shared/lib';
import {
  ErrorBoundary,
  PresenceSwap,
  RationalePanel,
  StageHeader,
  TheoryPanel,
} from '@shared/ui';
import type { EventLoopInput, EventLoopState } from '@entities/event-loop';
import { PlaybackBar, type PlaybackAction, type PlaybackState } from '@features/playback';
import type { TraceStep } from '@shared/lib';
import { EventLoopPreview } from './EventLoopPreview';
import { EventLoopVisualizer } from './EventLoopVisualizer';

interface Props {
  locale: Locale;
  recordingMode: boolean;
  stageTab: 'theory' | 'visualizer' | 'preview';
  summaryText: string | null;
  activeInput: EventLoopInput;
  theoryEntry: TheoryEntry;
  trace: {
    steps: TraceStep<EventLoopState>[];
    warnings: { key: string; params?: Record<string, string | number | boolean> }[];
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

export function EventLoopStage({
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
    20,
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
                  <EventLoopPreview
                    locale={v.locale}
                    steps={v.trace.steps}
                    cursor={v.playback.cursor}
                    playheadMs={v.playheadMs}
                    maxStepMs={maxStepMs}
                    translate={translate}
                  />
                ) : (
                  <EventLoopVisualizer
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
