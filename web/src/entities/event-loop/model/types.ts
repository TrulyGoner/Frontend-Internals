export type EventLoopTaskKind =
  | 'sync'
  | 'long_task'
  | 'chunked_task'
  | 'microtask'
  | 'promise_then'
  | 'nested_micro'
  | 'micro_storm'
  | 'async_await'
  | 'set_timeout'
  | 'nested_timeout'
  | 'set_interval'
  | 'recursive_timer'
  | 'message_channel'
  | 'raf'
  | 'idle_callback';

export interface EventLoopTaskInput {
  id: string;
  kind: EventLoopTaskKind;
  label: string;
  atMs: number;
  durationMs: number;
  delayMs?: number;
  repeats?: number;
  chunks?: number;
}

export interface EventLoopInput {
  presetId?: string;
  frameBudgetMs: number;
  backgroundTab?: boolean;
  tasks: EventLoopTaskInput[];
}

export interface StackFrame {
  id: string;
  label: string;
  kind: string;
}

export interface WebApiTimer {
  id: string;
  label: string;
  kind: string;
  readyAtMs: number;
  clamped?: boolean;
}

export interface QueueItem {
  id: string;
  label: string;
  kind: 'micro' | 'macro' | 'raf' | 'idle';
}

export interface EventLoopLaneSpan {
  lane: 'stack' | 'micro' | 'macro' | 'render' | 'idle';
  startMs: number;
  endMs: number;
  kind: 'ok' | 'jank' | 'starved' | 'throttled';
  label: string;
}

export interface EventLoopState {
  callStack: StackFrame[];
  webApis: WebApiTimer[];
  microQueue: QueueItem[];
  macroQueue: QueueItem[];
  rafQueue: QueueItem[];
  idleQueue: QueueItem[];
  render: {
    status: 'idle' | 'pending' | 'painted' | 'jank' | 'starved';
    frame: number;
    frameBudgetMs: number;
  };
  backgroundTab: boolean;
  lastSpan: EventLoopLaneSpan | null;
  counters: {
    syncRuns: number;
    microRuns: number;
    macroRuns: number;
    renders: number;
    droppedFrames: number;
    timersThrottled: number;
  };
}
