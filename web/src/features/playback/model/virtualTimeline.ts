import type { PlaybackSpeed } from './playback';

export const EFFECT_PHASE_MS = 320;
export const FAST_FORWARD_THRESHOLD_MS = 3000;
export const BASE_VIRTUAL_MS_PER_REAL_SEC = 833; // ~1.2s real time per 1s virtual at 1x
export const MAX_GAP_REAL_MS_AT_1X = 2200;

export type ClockSubPhase = 'dwell' | 'travel';

export interface TimelineCursor {
  cursor: number;
  playheadMs: number;
  subPhase: ClockSubPhase;
  dwellElapsedMs: number;
  travelFromMs: number;
  travelToMs: number;
  travelElapsedMs: number;
  isFastForward: boolean;
  ended: boolean;
}

export function eventPauseMs(speed: PlaybackSpeed): number {
  return Math.min(4000, Math.max(800, Math.round(2200 / speed)));
}

export function computeGapWarp(
  gapMs: number,
  speed: PlaybackSpeed,
): { realDurationMs: number; isFastForward: boolean } {
  const safeGap = Math.max(0, gapMs);
  if (safeGap === 0) {
    return { realDurationMs: 0, isFastForward: false };
  }
  const naturalRealMs = (safeGap / (BASE_VIRTUAL_MS_PER_REAL_SEC * speed)) * 1000;
  const maxRealMs = MAX_GAP_REAL_MS_AT_1X / speed;
  if (safeGap > FAST_FORWARD_THRESHOLD_MS && naturalRealMs > maxRealMs) {
    return { realDurationMs: Math.round(maxRealMs), isFastForward: true };
  }
  return { realDurationMs: Math.max(180, Math.round(naturalRealMs)), isFastForward: false };
}

export function createTimelineCursor(cursor: number, atMs: number): TimelineCursor {
  return {
    cursor,
    playheadMs: atMs,
    subPhase: 'dwell',
    dwellElapsedMs: 0,
    travelFromMs: atMs,
    travelToMs: atMs,
    travelElapsedMs: 0,
    isFastForward: false,
    ended: false,
  };
}

/**
 * Transitions straight out of the current step when the user presses Play.
 */
export function startFromCurrent(
  currentCursor: number,
  stepTimes: number[],
): TimelineCursor {
  const last = Math.max(0, stepTimes.length - 1);
  if (last === 0) {
    return { ...createTimelineCursor(0, stepTimes[0] ?? 0), ended: true };
  }
  const startIdx = currentCursor >= last ? 0 : currentCursor;
  const nextIdx = startIdx + 1;
  const fromMs = stepTimes[startIdx];
  const toMs = stepTimes[nextIdx];
  if (toMs <= fromMs) {
    return createTimelineCursor(nextIdx, toMs);
  }
  return {
    cursor: startIdx,
    playheadMs: fromMs,
    subPhase: 'travel',
    dwellElapsedMs: 0,
    travelFromMs: fromMs,
    travelToMs: toMs,
    travelElapsedMs: 0,
    isFastForward: toMs - fromMs > FAST_FORWARD_THRESHOLD_MS,
    ended: false,
  };
}

export function advanceTimeline(
  state: TimelineCursor,
  realDtMs: number,
  stepTimes: number[],
  speed: PlaybackSpeed,
): TimelineCursor {
  if (state.ended || stepTimes.length === 0) return state;
  const dt = Math.min(Math.max(0, realDtMs), 100); // Guard huge tab-switch deltas.
  const last = stepTimes.length - 1;

  if (state.subPhase === 'dwell') {
    const pauseMs = eventPauseMs(speed);
    const nextDwell = state.dwellElapsedMs + dt;
    if (nextDwell < pauseMs) {
      return {
        ...state,
        dwellElapsedMs: nextDwell,
        isFastForward: false,
      };
    }
    if (state.cursor >= last) {
      return {
        ...state,
        dwellElapsedMs: pauseMs,
        isFastForward: false,
        ended: true,
      };
    }
    const nextIdx = state.cursor + 1;
    const fromMs = stepTimes[state.cursor];
    const toMs = stepTimes[nextIdx];
    if (toMs <= fromMs) {
      return createTimelineCursor(nextIdx, toMs);
    }
    const warp = computeGapWarp(toMs - fromMs, speed);
    return {
      cursor: state.cursor,
      playheadMs: fromMs,
      subPhase: 'travel',
      dwellElapsedMs: 0,
      travelFromMs: fromMs,
      travelToMs: toMs,
      travelElapsedMs: 0,
      isFastForward: warp.isFastForward,
      ended: false,
    };
  }

  // Travelling continuously between step[cursor] and step[cursor + 1].
  const gapMs = Math.max(0, state.travelToMs - state.travelFromMs);
  const warp = computeGapWarp(gapMs, speed);
  const nextTravel = state.travelElapsedMs + dt;
  if (warp.realDurationMs === 0 || nextTravel >= warp.realDurationMs) {
    return createTimelineCursor(Math.min(state.cursor + 1, last), state.travelToMs);
  }
  const ratio = nextTravel / warp.realDurationMs;
  return {
    ...state,
    travelElapsedMs: nextTravel,
    playheadMs: state.travelFromMs + gapMs * ratio,
    isFastForward: warp.isFastForward,
  };
}
