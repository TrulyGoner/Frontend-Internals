import { useEffect } from 'react';
import { tShell, type Locale } from '@shared/lib';
import { IconPause, IconPlay, IconReset, IconStepBack, IconStepForward } from '@shared/ui';
import type { PlaybackAction, PlaybackSpeed, PlaybackState } from '../model/playback';

interface Props {
  locale: Locale;
  state: PlaybackState;
  dispatch: (action: PlaybackAction) => void;
  compact?: boolean;
  playheadMs?: number;
  maxMs?: number;
  onScrubMs?: (ms: number) => void;
}

const SPEEDS: PlaybackSpeed[] = [0.5, 1, 2];
const SLIDER_STEPS = 1000;

export function PlaybackBar({
  locale,
  state,
  dispatch,
  compact = false,
  playheadMs,
  maxMs,
  onScrubMs,
}: Props) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_PLAY' });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        dispatch({ type: 'STEP_FORWARD' });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        dispatch({ type: 'STEP_BACK' });
      } else if (e.key === 'Home') {
        e.preventDefault();
        dispatch({ type: 'RESET' });
      } else if (e.key === 'End') {
        e.preventDefault();
        dispatch({ type: 'SCRUB', cursor: Math.max(0, state.totalSteps - 1) });
      } else if (e.key === 'r' || e.key === 'R') {
        dispatch({ type: 'RESET' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch, state.totalSteps]);

  const maxIdx = Math.max(0, state.totalSteps - 1);
  const isPlaying = state.status === 'playing';

  return (
    <div className={compact ? 'transport is-compact' : 'transport'}>
      <div className="transport-btns">
        <button
          type="button"
          className="tool-icon-btn"
          title={tShell(locale, 'reset')}
          aria-label={tShell(locale, 'reset')}
          disabled={state.cursor === 0}
          onClick={() => dispatch({ type: 'RESET' })}
        >
          <IconReset />
        </button>
        <button
          type="button"
          className="tool-icon-btn"
          title={tShell(locale, 'stepBack')}
          aria-label={tShell(locale, 'stepBack')}
          disabled={state.cursor === 0}
          onClick={() => dispatch({ type: 'STEP_BACK' })}
        >
          <IconStepBack />
        </button>
        <button
          type="button"
          className="btn-primary play-trigger"
          disabled={state.totalSteps <= 1}
          onClick={() => dispatch({ type: 'TOGGLE_PLAY' })}
        >
          {isPlaying ? <IconPause /> : <IconPlay />}
          <span>{tShell(locale, isPlaying ? 'pause' : 'play')}</span>
        </button>
        <button
          type="button"
          className="tool-icon-btn"
          title={tShell(locale, 'stepForward')}
          aria-label={tShell(locale, 'stepForward')}
          disabled={state.cursor >= maxIdx}
          onClick={() => dispatch({ type: 'STEP_FORWARD' })}
        >
          <IconStepForward />
        </button>
      </div>

      <div className="transport-range">
        {onScrubMs && maxMs !== undefined && maxMs > 0 && playheadMs !== undefined ? (
          <input
            type="range"
            min={0}
            max={SLIDER_STEPS}
            step={1}
            value={Math.max(0, Math.min(SLIDER_STEPS, Math.round((playheadMs / maxMs) * SLIDER_STEPS)))}
            aria-label={tShell(locale, 'stepCounter', {
              current: state.cursor + 1,
              total: Math.max(1, state.totalSteps),
            })}
            aria-valuetext={`${Math.round(playheadMs)} ms / ${Math.round(maxMs)} ms`}
            onChange={(e) => onScrubMs((Number(e.target.value) / SLIDER_STEPS) * maxMs)}
          />
        ) : (
          <input
            type="range"
            min={0}
            max={maxIdx}
            step={1}
            value={state.cursor}
            aria-label={tShell(locale, 'stepCounter', {
              current: state.cursor + 1,
              total: Math.max(1, state.totalSteps),
            })}
            onChange={(e) => dispatch({ type: 'SCRUB', cursor: Number(e.target.value) })}
          />
        )}
        <span className="step-count mono num">
          {tShell(locale, 'stepCounter', {
            current: state.cursor + 1,
            total: Math.max(1, state.totalSteps),
          })}
        </span>
      </div>

      {!compact && (
        <div className="transport-right">
          <div className="seg-group" role="group" aria-label={tShell(locale, 'speed')}>
            {SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                className={state.speed === spd ? 'seg-btn is-active' : 'seg-btn'}
                aria-pressed={state.speed === spd}
                onClick={() => dispatch({ type: 'SET_SPEED', speed: spd })}
              >
                {spd}x
              </button>
            ))}
          </div>
          <span className="kbd-hints">
            <kbd>Space</kbd>
            <kbd>←</kbd>
            <kbd>→</kbd>
            <kbd>R</kbd>
          </span>
        </div>
      )}
    </div>
  );
}
