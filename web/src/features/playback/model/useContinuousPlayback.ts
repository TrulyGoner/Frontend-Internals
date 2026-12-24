import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { createPlaybackState, playbackReducer, type PlaybackAction } from './playback';
import {
  advanceTimeline,
  createTimelineCursor,
  EFFECT_PHASE_MS,
  eventPauseMs,
  scrubToMs,
  startFromCurrent,
  type TimelineCursor,
} from './virtualTimeline';


export function useContinuousPlayback(stepTimes: number[]) {
  const stepTimesRef = useRef(stepTimes);
  stepTimesRef.current = stepTimes;

  const [playback, dispatchRaw] = useReducer(
    playbackReducer,
    stepTimes.length,
    (len) => createPlaybackState(len, 0),
  );
  const playbackRef = useRef(playback);
  playbackRef.current = playback;

  const [clockState, setClockState] = useState<TimelineCursor>(() =>
    createTimelineCursor(0, stepTimes[0] ?? 0),
  );
  const clockRef = useRef(clockState);
  clockRef.current = clockState;

  const setClockSync = useCallback((next: TimelineCursor) => {
    clockRef.current = next;
    setClockState(next);
  }, []);

  const snapToCursor = useCallback(
    (idx: number, times?: number[]) => {
      const arr = times ?? stepTimesRef.current;
      const safe = Math.min(Math.max(0, Math.trunc(idx)), Math.max(0, arr.length - 1));
      setClockSync(createTimelineCursor(safe, arr[safe] ?? 0));
    },
    [setClockSync],
  );

  const loadTrace = useCallback(
    (times: number[], initialCursor = 0, autoPlay = false) => {
      const clamped = Math.min(Math.max(0, initialCursor), Math.max(0, times.length - 1));
      stepTimesRef.current = times;
      dispatchRaw({ type: 'LOAD_TRACE', totalSteps: times.length, initialCursor: clamped });
      if (autoPlay && times.length > 1) {
        const started = startFromCurrent(clamped, times);
        setClockSync(started);
        if (started.ended) {
          dispatchRaw({ type: 'SCRUB', cursor: started.cursor });
        } else {
          dispatchRaw({ type: 'ADVANCE_TO', cursor: started.cursor });
        }
        return;
      }
      snapToCursor(clamped, times);
    },
    [setClockSync, snapToCursor],
  );

  const dispatch = useCallback(
    (action: PlaybackAction) => {
      const cur = playbackRef.current;
      const times = stepTimesRef.current;

      if (action.type === 'PLAY' || (action.type === 'TOGGLE_PLAY' && cur.status !== 'playing')) {
        if (
          cur.status === 'paused' &&
          clockRef.current.subPhase === 'travel' &&
          clockRef.current.playheadMs < clockRef.current.travelToMs
        ) {
          dispatchRaw({ type: 'PLAY' });
          return;
        }
        const started = startFromCurrent(cur.cursor, times);
        setClockSync(started);
        if (started.ended) {
          dispatchRaw({ type: 'SCRUB', cursor: started.cursor });
        } else {
          dispatchRaw({ type: 'ADVANCE_TO', cursor: started.cursor });
        }
        return;
      }

      if (action.type === 'PAUSE' || (action.type === 'TOGGLE_PLAY' && cur.status === 'playing')) {
        dispatchRaw({ type: 'PAUSE' });
        setClockSync({
          ...clockRef.current,
          dwellElapsedMs: EFFECT_PHASE_MS,
          isFastForward: false,
        });
        return;
      }

      const nextState = playbackReducer(cur, action);
      dispatchRaw(action);
      if (action.type !== 'SET_SPEED') {
        snapToCursor(nextState.cursor, times);
      }
    },
    [setClockSync, snapToCursor],
  );

  useEffect(() => {
    if (playback.status !== 'playing') return;
    let rafId = 0;
    let lastFrame = performance.now();

    const frame = (now: number) => {
      const dt = now - lastFrame;
      lastFrame = now;
      const prev = clockRef.current;
      const next = advanceTimeline(prev, dt, stepTimesRef.current, playbackRef.current.speed);

      setClockSync(next);

      if (next.ended) {
        dispatchRaw({ type: 'SCRUB', cursor: next.cursor });
        return;
      }
      if (next.cursor !== prev.cursor) {
        dispatchRaw({ type: 'ADVANCE_TO', cursor: next.cursor });
      }
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [playback.status, setClockSync]);

  const scrubMs = useCallback(
    (ms: number) => {
      const { cursor, playheadMs } = scrubToMs(ms, stepTimesRef.current);
      dispatchRaw({ type: 'SCRUB', cursor });
      setClockSync({
        ...createTimelineCursor(cursor, playheadMs),
        dwellElapsedMs: EFFECT_PHASE_MS,
      });
    },
    [setClockSync],
  );

  const isPlaying = playback.status === 'playing';
  const isTravelling = isPlaying && clockState.subPhase === 'travel';
  const isDwelling = isPlaying && clockState.subPhase === 'dwell';
  const effectActive = isDwelling && clockState.dwellElapsedMs < EFFECT_PHASE_MS;
  const pauseProgress = isDwelling ? clockState.dwellElapsedMs / eventPauseMs(playback.speed) : 0;

  return {
    playback,
    playheadMs: clockState.playheadMs,
    isTravelling,
    isDwelling,
    isFastForward: isTravelling && clockState.isFastForward,
    effectActive,
    pauseProgress,
    dispatch,
    scrubMs,
    loadTrace,
  };
}
