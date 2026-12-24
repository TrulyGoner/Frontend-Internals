import type { ScenarioPreset } from '@shared/lib';
import type { ReactRenderingInput } from './types';

export const REACT_RENDERING_PRESETS: ScenarioPreset<ReactRenderingInput>[] = [
  // Block 1: Render Basics (1..4)
  { id: 'cascade-rerender', level: 1, order: 1, category: 'basics', titleKey: 'preset.cascade-rerender.title', summaryKey: 'preset.cascade-rerender.summary', input: { presetId: 'cascade-rerender', scenario: 'cascade' } },
  { id: 'react-batching', level: 1, order: 2, category: 'pattern', titleKey: 'preset.react-batching.title', summaryKey: 'preset.react-batching.summary', input: { presetId: 'react-batching', scenario: 'batching', updatesInBatch: 3 } },
  { id: 'object-is-bailout', level: 1, order: 3, category: 'basics', titleKey: 'preset.object-is-bailout.title', summaryKey: 'preset.object-is-bailout.summary', input: { presetId: 'object-is-bailout', scenario: 'bailout' } },
  { id: 'children-composition', level: 1, order: 4, category: 'pattern', titleKey: 'preset.children-composition.title', summaryKey: 'preset.children-composition.summary', input: { presetId: 'children-composition', scenario: 'composition' } },

  // Block 2: Reconciliation & Keys (5..8)
  { id: 'key-reconciliation', level: 2, order: 5, category: 'basics', titleKey: 'preset.key-reconciliation.title', summaryKey: 'preset.key-reconciliation.summary', input: { presetId: 'key-reconciliation', scenario: 'key_change' } },
  { id: 'index-as-key-bug', level: 2, order: 6, category: 'bug', titleKey: 'preset.index-as-key-bug.title', summaryKey: 'preset.index-as-key-bug.summary', input: { presetId: 'index-as-key-bug', scenario: 'index_key' } },
  { id: 'prop-drilling-render', level: 2, order: 7, category: 'bug', titleKey: 'preset.prop-drilling-render.title', summaryKey: 'preset.prop-drilling-render.summary', input: { presetId: 'prop-drilling-render', scenario: 'prop_drilling' } },
  { id: 'conditional-mount-reset', level: 2, order: 8, category: 'pattern', titleKey: 'preset.conditional-mount-reset.title', summaryKey: 'preset.conditional-mount-reset.summary', input: { presetId: 'conditional-mount-reset', scenario: 'conditional_mount' } },

  // Block 3: Effects & Closures (9..15)
  { id: 'use-effect-timeline', level: 3, order: 9, category: 'basics', titleKey: 'preset.use-effect-timeline.title', summaryKey: 'preset.use-effect-timeline.summary', input: { presetId: 'use-effect-timeline', scenario: 'effect' } },
  { id: 'use-layout-effect-timeline', level: 3, order: 10, category: 'pattern', titleKey: 'preset.use-layout-effect-timeline.title', summaryKey: 'preset.use-layout-effect-timeline.summary', input: { presetId: 'use-layout-effect-timeline', scenario: 'layout_effect' } },
  { id: 'use-insertion-effect', level: 3, order: 11, category: 'edge', titleKey: 'preset.use-insertion-effect.title', summaryKey: 'preset.use-insertion-effect.summary', input: { presetId: 'use-insertion-effect', scenario: 'insertion_effect' } },
  { id: 'effect-cleanup-order', level: 3, order: 12, category: 'basics', titleKey: 'preset.effect-cleanup-order.title', summaryKey: 'preset.effect-cleanup-order.summary', input: { presetId: 'effect-cleanup-order', scenario: 'cleanup' } },
  { id: 'strict-mode-double', level: 3, order: 13, category: 'edge', titleKey: 'preset.strict-mode-double.title', summaryKey: 'preset.strict-mode-double.summary', input: { presetId: 'strict-mode-double', scenario: 'strict_mode', strictMode: true } },
  { id: 'stale-closure-effect', level: 3, order: 14, category: 'bug', titleKey: 'preset.stale-closure-effect.title', summaryKey: 'preset.stale-closure-effect.summary', input: { presetId: 'stale-closure-effect', scenario: 'stale_closure' } },
  { id: 'use-effect-fetch-abort', level: 3, order: 15, category: 'pattern', titleKey: 'preset.use-effect-fetch-abort.title', summaryKey: 'preset.use-effect-fetch-abort.summary', input: { presetId: 'use-effect-fetch-abort', scenario: 'effect_abort' } },

  // Block 4: Memo & Context (16..19)
  { id: 'memo-unstable-props', level: 4, order: 16, category: 'bug', titleKey: 'preset.memo-unstable-props.title', summaryKey: 'preset.memo-unstable-props.summary', input: { presetId: 'memo-unstable-props', scenario: 'memo_unstable', useMemo: true, stableProps: false } },
  { id: 'use-callback-memo', level: 4, order: 17, category: 'pattern', titleKey: 'preset.use-callback-memo.title', summaryKey: 'preset.use-callback-memo.summary', input: { presetId: 'use-callback-memo', scenario: 'memo_callback', useMemo: true, stableProps: true } },
  { id: 'context-rerender-all', level: 4, order: 18, category: 'bug', titleKey: 'preset.context-rerender-all.title', summaryKey: 'preset.context-rerender-all.summary', input: { presetId: 'context-rerender-all', scenario: 'context_all', splitContext: false } },
  { id: 'split-context-dispatch', level: 4, order: 19, category: 'pattern', titleKey: 'preset.split-context-dispatch.title', summaryKey: 'preset.split-context-dispatch.summary', input: { presetId: 'split-context-dispatch', scenario: 'context_split', splitContext: true } },

  // Block 5: Concurrent & Resilience (20..25)
  { id: 'use-transition-interrupt', level: 5, order: 20, category: 'pattern', titleKey: 'preset.use-transition-interrupt.title', summaryKey: 'preset.use-transition-interrupt.summary', input: { presetId: 'use-transition-interrupt', scenario: 'transition' } },
  { id: 'use-deferred-value', level: 5, order: 21, category: 'pattern', titleKey: 'preset.use-deferred-value.title', summaryKey: 'preset.use-deferred-value.summary', input: { presetId: 'use-deferred-value', scenario: 'deferred' } },
  { id: 'suspense-waterfall', level: 5, order: 22, category: 'edge', titleKey: 'preset.suspense-waterfall.title', summaryKey: 'preset.suspense-waterfall.summary', input: { presetId: 'suspense-waterfall', scenario: 'suspense_water', parallelFetch: false } },
  { id: 'flush-sync-escape', level: 5, order: 23, category: 'edge', titleKey: 'preset.flush-sync-escape.title', summaryKey: 'preset.flush-sync-escape.summary', input: { presetId: 'flush-sync-escape', scenario: 'flush_sync' } },
  { id: 'use-sync-external-store', level: 5, order: 24, category: 'pattern', titleKey: 'preset.use-sync-external-store.title', summaryKey: 'preset.use-sync-external-store.summary', input: { presetId: 'use-sync-external-store', scenario: 'external_store' } },
  { id: 'error-boundary-fallback', level: 5, order: 25, category: 'pattern', titleKey: 'preset.error-boundary-fallback.title', summaryKey: 'preset.error-boundary-fallback.summary', input: { presetId: 'error-boundary-fallback', scenario: 'error_boundary' } },
];
