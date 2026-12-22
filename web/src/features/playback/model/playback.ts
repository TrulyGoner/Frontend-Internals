export type PlaybackStatus = 'ready' | 'playing' | 'paused' | 'ended';
export type PlaybackSpeed = 0.5 | 1 | 2;

export interface PlaybackState {
  status: PlaybackStatus;
  cursor: number;
  totalSteps: number;
  speed: PlaybackSpeed;
}

export type PlaybackAction =
  | { type: 'LOAD_TRACE'; totalSteps: number; initialCursor?: number }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'TOGGLE_PLAY' }
  | { type: 'TICK' }
  | { type: 'STEP_FORWARD' }
  | { type: 'STEP_BACK' }
  | { type: 'SCRUB'; cursor: number }
  | { type: 'ADVANCE_TO'; cursor: number }
  | { type: 'RESET' }
  | { type: 'SET_SPEED'; speed: PlaybackSpeed };

export function createPlaybackState(totalSteps = 0, initialCursor = 0): PlaybackState {
  const safeTotal = Math.max(0, totalSteps);
  const clamped = safeTotal === 0 ? 0 : Math.min(Math.max(0, initialCursor), safeTotal - 1);
  return {
    status: safeTotal > 0 && clamped === safeTotal - 1 && safeTotal > 1 ? 'ended' : 'ready',
    cursor: clamped,
    totalSteps: safeTotal,
    speed: 1,
  };
}

function clampCursor(cursor: number, totalSteps: number): number {
  if (totalSteps <= 0) return 0;
  return Math.min(Math.max(0, Math.trunc(cursor)), totalSteps - 1);
}

export function playbackReducer(state: PlaybackState, action: PlaybackAction): PlaybackState {
  const last = Math.max(0, state.totalSteps - 1);

  switch (action.type) {
    case 'LOAD_TRACE': {
      const safeTotal = Math.max(0, action.totalSteps);
      const nextCursor = clampCursor(action.initialCursor ?? 0, safeTotal);
      return {
        ...state,
        status: safeTotal > 1 && nextCursor === safeTotal - 1 ? 'ended' : 'ready',
        cursor: nextCursor,
        totalSteps: safeTotal,
      };
    }

    case 'PLAY': {
      if (state.totalSteps <= 1) return { ...state, status: 'ended', cursor: 0 };
      if (state.status === 'ended' || state.cursor >= last) {
        return { ...state, status: 'playing', cursor: 0 };
      }
      return { ...state, status: 'playing' };
    }

    case 'PAUSE':
      return state.status === 'playing' ? { ...state, status: 'paused' } : state;

    case 'TOGGLE_PLAY':
      return playbackReducer(state, {
        type: state.status === 'playing' ? 'PAUSE' : 'PLAY',
      });

    case 'TICK': {
      if (state.status !== 'playing') return state;
      if (state.cursor >= last) return { ...state, status: 'ended' };
      const next = state.cursor + 1;
      return {
        ...state,
        cursor: next,
        status: next >= last ? 'ended' : 'playing',
      };
    }

    case 'STEP_FORWARD': {
      if (state.totalSteps === 0) return state;
      const next = clampCursor(state.cursor + 1, state.totalSteps);
      return {
        ...state,
        cursor: next,
        status: next >= last ? 'ended' : 'paused',
      };
    }

    case 'STEP_BACK': {
      if (state.totalSteps === 0) return state;
      const prev = clampCursor(state.cursor - 1, state.totalSteps);
      return {
        ...state,
        cursor: prev,
        status: prev === 0 ? 'ready' : 'paused',
      };
    }

    case 'SCRUB': {
      if (state.totalSteps === 0) return state;
      const next = clampCursor(action.cursor, state.totalSteps);
      return {
        ...state,
        cursor: next,
        status: next === 0 ? 'ready' : next >= last ? 'ended' : 'paused',
      };
    }

    case 'ADVANCE_TO': {
      if (state.totalSteps === 0) return state;
      return {
        ...state,
        cursor: clampCursor(action.cursor, state.totalSteps),
        status: 'playing',
      };
    }

    case 'RESET':
      return { ...state, status: 'ready', cursor: 0 };

    case 'SET_SPEED':
      return { ...state, speed: action.speed };
  }
}
