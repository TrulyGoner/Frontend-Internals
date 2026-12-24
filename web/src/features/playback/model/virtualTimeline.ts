import type { PlaybackSpeed } from './playback';

export const EFFECT_PHASE_MS = 320;
export const FAST_FORWARD_THRESHOLD_MS = 3000;
export const BASE_VIRTUAL_MS_PER_REAL_SEC = 833; 
export const MAX_GAP_REAL_MS_AT_1X = 2200;
export const FULL_SPAN_REAL_MS_AT_1X = 2600;
export const MIN_TRAVEL_REAL_MS_AT_1X = 750;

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

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function scrubToMs(ms: number, stepTimes: number[]): { cursor: number; playheadMs: number } {
  if (stepTimes.length === 0) return { cursor: 0, playheadMs: 0 };
  const clamped = Math.max(0, ms);
  if (clamped === 0) return { cursor: 0, playheadMs: 0 };
  let cursor = 0;
  for (let i = 0; i < stepTimes.length; i++) {
    if (stepTimes[i] <= clamped) cursor = i;
    else break;
  }
  return { cursor, playheadMs: clamped };
}

export function computeGapWarp(
  gapMs: number,
  speed: PlaybackSpeed,
  totalSpanMs = 0,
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
  const proportionalRealMs =
    totalSpanMs > 0 ? (safeGap / totalSpanMs) * (FULL_SPAN_REAL_MS_AT_1X / speed) : 0;
  const minRealMs = Math.max(400, Math.round(MIN_TRAVEL_REAL_MS_AT_1X / speed));
  const realDurationMs = Math.min(
    Math.round(maxRealMs),
    Math.max(minRealMs, Math.round(Math.max(naturalRealMs, proportionalRealMs))),
  );
  return { realDurationMs, isFastForward: false };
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
  const dt = Math.min(Math.max(0, realDtMs), 100); 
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
    const totalSpanMs = Math.max(0, (stepTimes[last] ?? 0) - (stepTimes[0] ?? 0));
    const warp = computeGapWarp(toMs - fromMs, speed, totalSpanMs);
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

  const gapMs = Math.max(0, state.travelToMs - state.travelFromMs);
  const totalSpanMs = Math.max(0, (stepTimes[last] ?? 0) - (stepTimes[0] ?? 0));
  const warp = computeGapWarp(gapMs, speed, totalSpanMs);
  const nextTravel = state.travelElapsedMs + dt;
  if (warp.realDurationMs === 0 || nextTravel >= warp.realDurationMs) {
    return createTimelineCursor(Math.min(state.cursor + 1, last), state.travelToMs);
  }
  const ratio = Math.min(1, nextTravel / warp.realDurationMs);
  return {
    ...state,
    travelElapsedMs: nextTravel,
    playheadMs: state.travelFromMs + gapMs * easeInOutCubic(ratio),
    isFastForward: warp.isFastForward,
  };
}
