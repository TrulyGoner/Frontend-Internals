export type ReactScenarioKind =
  | 'cascade'
  | 'batching'
  | 'bailout'
  | 'composition'
  | 'key_change'
  | 'index_key'
  | 'effect'
  | 'layout_effect'
  | 'cleanup'
  | 'strict_mode'
  | 'stale_closure'
  | 'memo_unstable'
  | 'memo_callback'
  | 'context_all'
  | 'context_split'
  | 'transition'
  | 'deferred'
  | 'suspense_water'
  | 'prop_drilling'
  | 'conditional_mount'
  | 'effect_abort'
  | 'insertion_effect'
  | 'error_boundary'
  | 'flush_sync'
  | 'external_store';

export interface ReactRenderingInput {
  presetId?: string;
  scenario: ReactScenarioKind;
  useMemo?: boolean;
  stableProps?: boolean;
  strictMode?: boolean;
  splitContext?: boolean;
  parallelFetch?: boolean;
  updatesInBatch?: number;
}

export interface NodeStatus {
  id: string;
  status: 'idle' | 'rendered' | 'skipped' | 'remounted' | 'stale' | 'interrupted' | 'waiting';
}

export interface RRLaneSpan {
  lane: 'trigger' | 'render' | 'commit' | 'paint' | 'effect';
  startMs: number;
  endMs: number;
  kind: 'ok' | 'warn' | 'skip';
  label: string;
}

export interface ReactRenderingState {
  triggerLabel: string;
  renderNodes: NodeStatus[];
  commitOps: string[];
  paintStatus: 'idle' | 'pending' | 'painted' | 'blocked';
  effectQueue: string[];
  lastSpan: RRLaneSpan | null;
  counters: {
    renders: number;
    skipped: number;
    commits: number;
    effects: number;
    remounts: number;
    totalMs: number;
  };
}
