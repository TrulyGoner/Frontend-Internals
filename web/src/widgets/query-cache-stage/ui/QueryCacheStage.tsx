import { tShell, type I18nTextRef, type Locale, type TheoryEntry } from '@shared/lib';
import {
  ErrorBoundary,
  PresenceSwap,
  RationalePanel,
  TheoryPanel,
  useSlidingIndicator,
} from '@shared/ui';
import type { QueryCacheInput } from '@entities/query-cache';
import { PlaybackBar, type PlaybackAction, type PlaybackState } from '@features/playback';
import { Visualizer } from './Visualizer';

interface Props {
  locale: Locale;
  recordingMode: boolean;
  stageTab: 'theory' | 'visualizer';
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
  onTabChange: (tab: 'theory' | 'visualizer') => void;
  onDispatch: (action: PlaybackAction) => void;
  onResetPreset: () => void;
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
  onResetPreset,
}: Props) {
  const { containerRef: tabsRef, rect: tabRect } = useSlidingIndicator(stageTab, locale);
  const effectiveTab = recordingMode ? 'visualizer' : stageTab;
  const currentStep = trace.steps[Math.min(playback.cursor, trace.steps.length - 1)];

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
        <div className="stage-header-row">
          <div className="stage-tabs" role="tablist" ref={tabsRef}>
            <span
              className={tabRect.ready ? 'stage-tab-thumb is-ready' : 'stage-tab-thumb'}
              style={{
                width: `${tabRect.width}px`,
                transform: `translateX(${tabRect.left}px)`,
              }}
              aria-hidden="true"
            />
            <button
              type="button"
              role="tab"
              aria-selected={stageTab === 'theory'}
              data-active={stageTab === 'theory'}
              className={stageTab === 'theory' ? 'stage-tab is-active' : 'stage-tab'}
              onClick={() => onTabChange('theory')}
            >
              {tShell(locale, 'tabTheory')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stageTab === 'visualizer'}
              data-active={stageTab === 'visualizer'}
              className={stageTab === 'visualizer' ? 'stage-tab is-active' : 'stage-tab'}
              onClick={() => onTabChange('visualizer')}
            >
              {tShell(locale, 'tabVisualizer')}
            </button>
          </div>
          {summaryText && <p className="stage-summary">{summaryText}</p>}
        </div>
      )}

      <PresenceSwap
        stateKey={effectiveTab}
        value={viewState}
        exitMs={260}
        className={`stage-swap dir-${effectiveTab === 'visualizer' ? 'forward' : 'back'}`}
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
                />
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
                />
              </div>
            </div>
          )
        }
      </PresenceSwap>
    </div>
  );
}
