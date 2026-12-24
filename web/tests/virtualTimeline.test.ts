import { describe, expect, it } from 'vitest';
import {
  advanceTimeline,
  computeGapWarp,
  createTimelineCursor,
  easeInOutCubic,
  EFFECT_PHASE_MS,
  eventPauseMs,
  scrubToMs,
  startFromCurrent,
} from '@features/playback';

describe('virtualTimeline', () => {
  it('computes clamped event pause durations from speed', () => {
    expect(eventPauseMs(0.5)).toBe(4000);
    expect(eventPauseMs(1)).toBe(2200);
    expect(eventPauseMs(2)).toBe(1100);
  });

  it('flags fast-forward only for gaps longer than 3000 ms', () => {
    expect(computeGapWarp(1500, 1).isFastForward).toBe(false);
    expect(computeGapWarp(3000, 1).isFastForward).toBe(false);
    const warped = computeGapWarp(10000, 1);
    expect(warped.isFastForward).toBe(true);
    expect(warped.realDurationMs).toBeLessThanOrEqual(2200);
  });

  it('enforces higher minimum travel duration and proportional speed for short timelines', () => {
    expect(computeGapWarp(20, 1).realDurationMs).toBe(750);
    expect(computeGapWarp(20, 2).realDurationMs).toBe(400);
    expect(computeGapWarp(20, 0.5).realDurationMs).toBe(1500);
    expect(computeGapWarp(80, 1, 80).realDurationMs).toBe(2200);
    expect(computeGapWarp(40, 1, 80).realDurationMs).toBe(1300);
  });

  it('applies symmetric cubic easing across travel ratio', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.75);
  });

  it('scrubs continuously to arbitrary ms with cursor clamped', () => {
    const times = [0, 0, 400, 1200];
    expect(scrubToMs(-50, times)).toEqual({ cursor: 0, playheadMs: 0 });
    expect(scrubToMs(0, times)).toEqual({ cursor: 0, playheadMs: 0 });
    expect(scrubToMs(1, times)).toEqual({ cursor: 1, playheadMs: 1 });
    expect(scrubToMs(650, times)).toEqual({ cursor: 2, playheadMs: 650 });
    expect(scrubToMs(1500, times)).toEqual({ cursor: 3, playheadMs: 1500 });
  });

  it('interpolates continuously through travel and stops cleanly at end', () => {
    const times = [0, 0, 1000, 6000];
    // Pressing play at step 0 with zero-ms step 1 advances straight to step 1 dwell.
    let s = startFromCurrent(0, times);
    expect(s.cursor).toBe(1);
    expect(s.subPhase).toBe('dwell');

    // Single huge dt is clamped to 100 ms (tab-switch protection).
    s = advanceTimeline(s, EFFECT_PHASE_MS + 100, times, 1);
    expect(s.subPhase).toBe('dwell');
    expect(s.dwellElapsedMs).toBe(100);

    // Advance remaining dwell (2100 ms) into travel toward t=1000.
    for (let i = 0; i < 21; i++) {
      s = advanceTimeline(s, 100, times, 1);
    }
    expect(s.subPhase).toBe('travel');
    expect(s.isFastForward).toBe(false);

    // Mid-travel playhead sits strictly between 0 and 1000.
    s = advanceTimeline(s, 100, times, 1);
    expect(s.playheadMs).toBeGreaterThan(0);
    expect(s.playheadMs).toBeLessThan(1000);

    // Reach step 2 (t=1000).
    for (let i = 0; i < 25 && s.cursor < 2; i++) {
      s = advanceTimeline(s, 100, times, 1);
    }
    expect(s.cursor).toBe(2);
    expect(s.playheadMs).toBe(1000);

    // Complete dwell -> travel across 5000ms gap (fast-forward active!).
    for (let i = 0; i < 25 && s.subPhase === 'dwell'; i++) {
      s = advanceTimeline(s, 100, times, 1);
    }
    expect(s.subPhase).toBe('travel');
    expect(s.isFastForward).toBe(true);

    // Finish travel & dwell -> ended.
    for (let i = 0; i < 60 && !s.ended; i++) {
      s = advanceTimeline(s, 100, times, 1);
    }
    expect(s.ended).toBe(true);
    expect(s.cursor).toBe(3);
    expect(s.playheadMs).toBe(6000);
  });

  it('starts cleanly at t=0 in dwell state with no fast-forward', () => {
    const s = createTimelineCursor(0, 0);
    expect(s.cursor).toBe(0);
    expect(s.playheadMs).toBe(0);
    expect(s.isFastForward).toBe(false);
    expect(s.ended).toBe(false);
  });
});
