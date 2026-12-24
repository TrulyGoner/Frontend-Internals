import { type ExecutionTrace, type StateChange, type TraceStep } from '@shared/lib';
import type { NodeStatus, ReactRenderingInput, ReactRenderingState, RRLaneSpan } from './types';

export function runReactRenderingEngine(input: ReactRenderingInput): ExecutionTrace<ReactRenderingState> {
  const steps: TraceStep<ReactRenderingState>[] = [];
  let t = 0;
  let seq = 0;
  const counters = { renders: 0, skipped: 0, commits: 0, effects: 0, remounts: 0, totalMs: 0 };

  let triggerLabel = '-';
  let renderNodes: NodeStatus[] = [];
  let commitOps: string[] = [];
  let paintStatus: ReactRenderingState['paintStatus'] = 'idle';
  let effectQueue: string[] = [];
  let lastSpan: RRLaneSpan | null = null;

  function emit(
    actor: string,
    kind: string,
    titleKey: string,
    expKey: string,
    params: Record<string, string | number | boolean> | undefined,
    changes: StateChange[],
    durMs: number,
    span?: Omit<RRLaneSpan, 'startMs' | 'endMs'>,
  ) {
    seq += 1;
    if (span) {
      lastSpan = { ...span, startMs: t, endMs: t + Math.max(1, durMs) };
    } else {
      lastSpan = null;
    }
    const endMs = t + durMs;
    counters.totalMs = endMs;
    steps.push({
      index: steps.length,
      atMs: endMs,
      trigger: { id: `rr-${seq}`, atMs: endMs, actor, kind },
      title: { key: titleKey, params },
      explanation: { key: expKey, params },
      state: {
        triggerLabel,
        renderNodes: renderNodes.map((n) => ({ ...n })),
        commitOps: [...commitOps],
        paintStatus,
        effectQueue: [...effectQueue],
        lastSpan: lastSpan ? { ...lastSpan } : null,
        counters: { ...counters },
      },
      changes,
    });
    t += durMs;
  }

  emit('React', 'init', 'step.init.title', 'step.init.exp', undefined, [], 0);

  const s = input.scenario;
  if (s === 'cascade' || s === 'memo_unstable' || s === 'memo_callback') {
    const childSkipped = Boolean(input.useMemo && input.stableProps);
    triggerLabel = 'setState(count + 1)';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 2, { lane: 'trigger', kind: 'ok', label: triggerLabel });

    renderNodes = [
      { id: 'Parent', status: 'rendered' },
      { id: 'Child', status: childSkipped ? 'skipped' : 'rendered' },
    ];
    counters.renders += childSkipped ? 1 : 2;
    if (childSkipped) counters.skipped += 1;
    emit(
      'Render',
      'render',
      childSkipped ? 'step.memo_skip.title' : 'step.render_cascade.title',
      childSkipped ? 'step.memo_skip.exp' : input.useMemo ? 'step.memo_broken.exp' : 'step.render_cascade.exp',
      undefined,
      [{ path: 'render', kind: 'updated', label: { key: childSkipped ? 'diff.skipped' : 'diff.rerender', params: { node: 'Child' } } }],
      childSkipped ? 4 : 8,
      { lane: 'render', kind: childSkipped ? 'skip' : input.useMemo ? 'warn' : 'ok', label: childSkipped ? 'Child skipped' : 'Parent + Child' },
    );

    commitOps = ['Update <span>count</span>'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 3, { lane: 'commit', kind: 'ok', label: 'Commit DOM' });

    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 4, {
      lane: 'paint',
      kind: 'ok',
      label: 'Paint',
    });
  } else if (s === 'batching') {
    const count = Math.max(2, input.updatesInBatch ?? 3);
    triggerLabel = `${count}x setState()`;
    emit('Trigger', 'trigger', 'step.batch_trigger.title', 'step.batch_trigger.exp', { count }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 2, { lane: 'trigger', kind: 'ok', label: triggerLabel });
    renderNodes = [{ id: 'Form', status: 'rendered' }];
    counters.renders += 1;
    counters.skipped += count - 1;
    emit('Render', 'render', 'step.batch_render.title', 'step.batch_render.exp', { count }, [
      { path: 'render', kind: 'updated', label: { key: 'diff.batched', params: { count } } },
    ], 5, { lane: 'render', kind: 'ok', label: '1 batched render' });
    commitOps = ['Apply batched DOM diff'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 2, { lane: 'commit', kind: 'ok', label: 'Commit' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'bailout') {
    triggerLabel = 'setState(sameValue)';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 2, { lane: 'trigger', kind: 'ok', label: triggerLabel });
    renderNodes = [{ id: 'Counter', status: 'skipped' }];
    counters.skipped += 1;
    emit('Render', 'bailout', 'step.bailout.title', 'step.bailout.exp', undefined, [
      { path: 'render', kind: 'removed', label: { key: 'diff.skipped', params: { node: 'Counter' } } },
    ], 1, { lane: 'render', kind: 'skip', label: 'Object.is = true' });
  } else if (s === 'composition') {
    triggerLabel = 'Wrapper setState()';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 2, { lane: 'trigger', kind: 'ok', label: triggerLabel });
    renderNodes = [
      { id: 'Wrapper', status: 'rendered' },
      { id: 'children (HeavyTree)', status: 'skipped' },
    ];
    counters.renders += 1;
    counters.skipped += 1;
    emit('Render', 'render', 'step.composition.title', 'step.composition.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.skipped', params: { node: 'children' } } },
    ], 4, { lane: 'render', kind: 'skip', label: 'children reused' });
    commitOps = ['Update scroll style'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 2, { lane: 'commit', kind: 'ok', label: 'Commit' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'key_change' || s === 'index_key') {
    const isIndex = s === 'index_key';
    triggerLabel = isIndex ? 'unshift(newItem)' : 'key: "a" -> "b"';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 2, { lane: 'trigger', kind: 'ok', label: triggerLabel });
    renderNodes = isIndex
      ? [{ id: 'Row[0] (wrong state)', status: 'stale' }, { id: 'Row[1] (shifted)', status: 'stale' }]
      : [{ id: 'Form[a]', status: 'interrupted' }, { id: 'Form[b] (new)', status: 'remounted' }];
    counters.renders += 2;
    if (!isIndex) counters.remounts += 1;
    emit(
      'Render',
      'reconcile',
      isIndex ? 'step.index_key.title' : 'step.key_change.title',
      isIndex ? 'step.index_key.exp' : 'step.key_change.exp',
      undefined,
      [{ path: 'render', kind: 'updated', label: { key: isIndex ? 'diff.stateShift' : 'diff.remount' } }],
      6,
      { lane: 'render', kind: isIndex ? 'warn' : 'ok', label: isIndex ? 'Index reused' : 'Remount node' },
    );
    commitOps = isIndex ? ['Mutate text inside wrong DOM node'] : ['Unmount Form[a]', 'Mount Form[b]'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 4, { lane: 'commit', kind: isIndex ? 'warn' : 'ok', label: 'DOM reconcile' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'effect' || s === 'layout_effect') {
    const isLayout = s === 'layout_effect';
    triggerLabel = 'mount Component';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: triggerLabel });
    renderNodes = [{ id: 'Tooltip', status: 'rendered' }];
    counters.renders += 1;
    emit('Render', 'render', 'step.render_single.title', 'step.render_single.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.rerender', params: { node: 'Tooltip' } } },
    ], 4, { lane: 'render', kind: 'ok', label: 'Render Tooltip' });
    commitOps = ['Insert Tooltip DOM'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 3, { lane: 'commit', kind: 'ok', label: 'Commit DOM' });

    if (isLayout) {
      paintStatus = 'blocked';
      effectQueue = ['useLayoutEffect (measure)'];
      counters.effects += 1;
      emit('Effect', 'layout_effect', 'step.layout_effect.title', 'step.layout_effect.exp', undefined, [
        { path: 'effect', kind: 'updated', label: { key: 'diff.layoutBlocked' } },
      ], 5, { lane: 'effect', kind: 'warn', label: 'useLayoutEffect' });
      effectQueue = [];
      paintStatus = 'painted';
      emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
        { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
      ], 4, { lane: 'paint', kind: 'ok', label: 'Paint (no flicker)' });
    } else {
      paintStatus = 'painted';
      effectQueue = ['useEffect (queued)'];
      emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
        { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
      ], 4, { lane: 'paint', kind: 'ok', label: 'Paint' });
      effectQueue = ['useEffect (running)'];
      counters.effects += 1;
      emit('Effect', 'effect', 'step.effect.title', 'step.effect.exp', undefined, [
        { path: 'effect', kind: 'added', label: { key: 'diff.effectRun' } },
      ], 4, { lane: 'effect', kind: 'ok', label: 'useEffect' });
      effectQueue = [];
    }
  } else if (s === 'cleanup' || s === 'strict_mode') {
    const isStrict = s === 'strict_mode' || Boolean(input.strictMode);
    triggerLabel = isStrict ? 'StrictMode mount' : 'dep changed';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: triggerLabel });
    renderNodes = [{ id: 'Listener', status: 'rendered' }];
    counters.renders += isStrict ? 2 : 1;
    emit('Render', 'render', 'step.render_single.title', 'step.render_single.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.rerender', params: { node: 'Listener' } } },
    ], 4, { lane: 'render', kind: 'ok', label: 'Render' });
    counters.commits += 1;
    commitOps = ['Mount DOM'];
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 2, { lane: 'commit', kind: 'ok', label: 'Commit' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 2, { lane: 'paint', kind: 'ok', label: 'Paint' });
    effectQueue = ['setup #1'];
    counters.effects += 1;
    emit('Effect', 'effect_setup', 'step.effect_setup.title', 'step.effect_setup.exp', { idx: 1 }, [
      { path: 'effect', kind: 'added', label: { key: 'diff.effectRun' } },
    ], 3, { lane: 'effect', kind: 'ok', label: 'setup #1' });
    effectQueue = ['cleanup #1'];
    counters.effects += 1;
    emit('Effect', 'effect_cleanup', 'step.effect_cleanup.title', 'step.effect_cleanup.exp', undefined, [
      { path: 'effect', kind: 'removed', label: { key: 'diff.cleanup' } },
    ], 2, { lane: 'effect', kind: 'warn', label: 'cleanup #1' });
    effectQueue = ['setup #2'];
    counters.effects += 1;
    if (isStrict) counters.remounts += 1;
    emit('Effect', 'effect_setup', 'step.effect_setup.title', isStrict ? 'step.strict_remount.exp' : 'step.effect_setup.exp', { idx: 2 }, [
      { path: 'effect', kind: 'added', label: { key: 'diff.effectRun' } },
    ], 3, { lane: 'effect', kind: 'ok', label: 'setup #2' });
  } else if (s === 'stale_closure') {
    triggerLabel = 'setInterval tick';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: 'tick' });
    renderNodes = [{ id: 'Timer (count=3)', status: 'rendered' }];
    counters.renders += 1;
    emit('Render', 'render', 'step.stale_closure.title', 'step.stale_closure.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.rerender', params: { node: 'Timer' } } },
    ], 4, { lane: 'render', kind: 'warn', label: 'count=3' });
    effectQueue = ['interval reads count=0'];
    counters.effects += 1;
    emit('Effect', 'stale_closure', 'step.stale_effect.title', 'step.stale_effect.exp', undefined, [
      { path: 'effect', kind: 'updated', label: { key: 'diff.staleRead' } },
    ], 5, { lane: 'effect', kind: 'warn', label: 'reads 0 (stale)' });
  } else if (s === 'context_all' || s === 'context_split') {
    const isSplit = s === 'context_split' || Boolean(input.splitContext);
    triggerLabel = 'context value changed';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 2, { lane: 'trigger', kind: 'ok', label: 'update ctx' });
    renderNodes = [
      { id: 'Provider', status: 'rendered' },
      { id: 'StateReader', status: 'rendered' },
      { id: 'DispatchButton', status: isSplit ? 'skipped' : 'rendered' },
    ];
    counters.renders += isSplit ? 2 : 3;
    if (isSplit) counters.skipped += 1;
    emit(
      'Render',
      'context',
      isSplit ? 'step.context_split.title' : 'step.context_all.title',
      isSplit ? 'step.context_split.exp' : 'step.context_all.exp',
      undefined,
      [{ path: 'render', kind: 'updated', label: { key: isSplit ? 'diff.skipped' : 'diff.rerender', params: { node: 'DispatchButton' } } }],
      isSplit ? 5 : 9,
      { lane: 'render', kind: isSplit ? 'skip' : 'warn', label: isSplit ? 'Dispatch skipped' : 'All rerendered' },
    );
    counters.commits += 1;
    commitOps = ['Commit updated state text'];
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 2, { lane: 'commit', kind: 'ok', label: 'Commit' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'transition' || s === 'deferred') {
    const isDeferred = s === 'deferred';
    triggerLabel = isDeferred ? 'input "ab" (deferred list)' : 'startTransition(filter)';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: 'typing' });
    renderNodes = [
      { id: 'Input ("ab")', status: 'rendered' },
      { id: 'BigList', status: 'interrupted' },
    ];
    counters.renders += 1;
    counters.skipped += 1;
    emit(
      'Render',
      'interrupt',
      isDeferred ? 'step.deferred.title' : 'step.transition.title',
      isDeferred ? 'step.deferred.exp' : 'step.transition.exp',
      undefined,
      [{ path: 'render', kind: 'updated', label: { key: 'diff.interrupted' } }],
      4,
      { lane: 'render', kind: 'skip', label: 'urgent first' },
    );
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint_urgent.title', 'step.paint_urgent.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 2, { lane: 'paint', kind: 'ok', label: 'Paint input' });
    renderNodes = [
      { id: 'Input ("ab")', status: 'rendered' },
      { id: 'BigList ("ab")', status: 'rendered' },
    ];
    counters.renders += 1;
    emit('Render', 'render', 'step.render_bg.title', 'step.render_bg.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.rerender', params: { node: 'BigList' } } },
    ], 8, { lane: 'render', kind: 'ok', label: 'Commit BigList' });
    counters.commits += 1;
    commitOps = ['Swap filtered rows'];
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 3, { lane: 'commit', kind: 'ok', label: 'Commit' });
  } else if (s === 'suspense_water') {
    const parallel = Boolean(input.parallelFetch);
    triggerLabel = 'mount <Page />';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: 'mount' });
    renderNodes = [
      { id: '<Profile />', status: 'waiting' },
      { id: '<Posts />', status: parallel ? 'waiting' : 'skipped' },
    ];
    counters.renders += 1;
    emit(
      'Render',
      'suspense',
      parallel ? 'step.suspense_parallel.title' : 'step.suspense_waterfall.title',
      parallel ? 'step.suspense_parallel.exp' : 'step.suspense_waterfall.exp',
      undefined,
      [{ path: 'render', kind: 'updated', label: { key: parallel ? 'diff.parallel' : 'diff.waterfall' } }],
      parallel ? 6 : 12,
      { lane: 'render', kind: parallel ? 'ok' : 'warn', label: parallel ? 'parallel 6ms' : 'waterfall 12ms' },
    );
    renderNodes = [
      { id: '<Profile />', status: 'rendered' },
      { id: '<Posts />', status: 'rendered' },
    ];
    counters.renders += 1;
    counters.commits += 1;
    commitOps = ['Reveal Suspense boundary'];
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 3, { lane: 'commit', kind: 'ok', label: 'Reveal UI' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'prop_drilling') {
    triggerLabel = 'setTheme("dark")';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 2, { lane: 'trigger', kind: 'ok', label: triggerLabel });
    renderNodes = [
      { id: 'App', status: 'rendered' },
      { id: 'Layout (unused prop)', status: 'rendered' },
      { id: 'Header (unused prop)', status: 'rendered' },
      { id: 'Badge', status: 'rendered' },
    ];
    counters.renders += 4;
    emit('Render', 'render', 'step.prop_drilling.title', 'step.prop_drilling.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.rerender', params: { node: 'Layout + Header' } } },
    ], 9, { lane: 'render', kind: 'warn', label: '4 nodes rendered' });
    commitOps = ['Update Badge className'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 2, { lane: 'commit', kind: 'ok', label: 'Commit DOM' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'conditional_mount') {
    triggerLabel = 'setOpen(false) / true';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 2, { lane: 'trigger', kind: 'ok', label: 'toggle open' });
    renderNodes = [{ id: 'ModalForm', status: 'interrupted' }];
    counters.renders += 1;
    counters.remounts += 1;
    emit('Render', 'reconcile', 'step.cond_unmount.title', 'step.cond_unmount.exp', undefined, [
      { path: 'render', kind: 'removed', label: { key: 'diff.remount' } },
    ], 4, { lane: 'render', kind: 'warn', label: 'Unmount branch' });
    commitOps = ['Remove ModalForm DOM', 'Mount fresh ModalForm'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 4, { lane: 'commit', kind: 'ok', label: 'Reset state' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'effect_abort') {
    triggerLabel = 'id: 1 -> 2';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: triggerLabel });
    renderNodes = [{ id: 'Profile (id=2)', status: 'rendered' }];
    counters.renders += 1;
    emit('Render', 'render', 'step.render_single.title', 'step.render_single.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.rerender', params: { node: 'Profile' } } },
    ], 3, { lane: 'render', kind: 'ok', label: 'Render id=2' });
    commitOps = ['Update loading label'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 2, { lane: 'commit', kind: 'ok', label: 'Commit' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 2, { lane: 'paint', kind: 'ok', label: 'Paint' });
    effectQueue = ['cleanup: ctrl1.abort()'];
    counters.effects += 1;
    emit('Effect', 'effect_cleanup', 'step.effect_abort_clean.title', 'step.effect_abort_clean.exp', undefined, [
      { path: 'effect', kind: 'removed', label: { key: 'diff.cleanup' } },
    ], 2, { lane: 'effect', kind: 'warn', label: 'abort id=1' });
    effectQueue = ['fetch(id=2, signal)'];
    counters.effects += 1;
    emit('Effect', 'effect', 'step.effect_abort_run.title', 'step.effect_abort_run.exp', undefined, [
      { path: 'effect', kind: 'added', label: { key: 'diff.effectRun' } },
    ], 3, { lane: 'effect', kind: 'ok', label: 'fetch id=2' });
  } else if (s === 'insertion_effect') {
    triggerLabel = 'mount StyledCard';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: 'mount' });
    renderNodes = [{ id: 'StyledCard', status: 'rendered' }];
    counters.renders += 1;
    emit('Render', 'render', 'step.render_single.title', 'step.render_single.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.rerender', params: { node: 'StyledCard' } } },
    ], 3, { lane: 'render', kind: 'ok', label: 'Render' });
    paintStatus = 'blocked';
    effectQueue = ['useInsertionEffect (inject <style>)'];
    counters.effects += 1;
    emit('Effect', 'insertion_effect', 'step.insertion_effect.title', 'step.insertion_effect.exp', undefined, [
      { path: 'effect', kind: 'added', label: { key: 'diff.styleInject' } },
    ], 2, { lane: 'effect', kind: 'warn', label: 'inject CSS' });
    commitOps = ['Commit StyledCard DOM'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 2, { lane: 'commit', kind: 'ok', label: 'Commit' });
    effectQueue = ['useLayoutEffect (read styles)'];
    counters.effects += 1;
    emit('Effect', 'layout_effect', 'step.layout_effect.title', 'step.layout_effect.exp', undefined, [
      { path: 'effect', kind: 'updated', label: { key: 'diff.layoutBlocked' } },
    ], 3, { lane: 'effect', kind: 'ok', label: 'measure' });
    paintStatus = 'painted';
    effectQueue = [];
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'error_boundary') {
    triggerLabel = 'throw in <Chart />';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: 'bad data' });
    renderNodes = [
      { id: 'Chart (threw)', status: 'interrupted' },
      { id: 'ErrorBoundary', status: 'rendered' },
      { id: 'Sidebar', status: 'skipped' },
    ];
    counters.renders += 2;
    counters.skipped += 1;
    emit('Render', 'error_boundary', 'step.error_boundary.title', 'step.error_boundary.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.boundaryCaught' } },
    ], 5, { lane: 'render', kind: 'warn', label: 'Fallback UI' });
    commitOps = ['Swap subtree to fallback'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 2, { lane: 'commit', kind: 'ok', label: 'Commit fallback' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'flush_sync') {
    triggerLabel = 'flushSync(() => setA(1))';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: 'flushSync' });
    renderNodes = [{ id: 'ChatList (sync #1)', status: 'rendered' }];
    counters.renders += 1;
    counters.commits += 1;
    commitOps = ['Immediate DOM commit #1'];
    emit('Commit', 'commit', 'step.flush_sync_one.title', 'step.flush_sync_one.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.flushCommit' } },
    ], 5, { lane: 'commit', kind: 'warn', label: 'Sync commit #1' });
    renderNodes = [{ id: 'ChatList (render #2)', status: 'rendered' }];
    counters.renders += 1;
    counters.commits += 1;
    commitOps = ['Second DOM commit #2'];
    emit('Commit', 'commit', 'step.flush_sync_two.title', 'step.flush_sync_two.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 5, { lane: 'commit', kind: 'warn', label: 'Sync commit #2' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  } else if (s === 'external_store') {
    triggerLabel = 'store.emit(v2)';
    emit('Trigger', 'trigger', 'step.trigger.title', 'step.trigger.exp', { label: triggerLabel }, [
      { path: 'trigger', kind: 'added', label: { key: 'diff.trigger', params: { label: triggerLabel } } },
    ], 1, { lane: 'trigger', kind: 'ok', label: 'store emit' });
    renderNodes = [
      { id: 'Header (v2)', status: 'rendered' },
      { id: 'Card (v2)', status: 'rendered' },
    ];
    counters.renders += 2;
    emit('Render', 'external_store', 'step.external_store.title', 'step.external_store.exp', undefined, [
      { path: 'render', kind: 'updated', label: { key: 'diff.noTearing' } },
    ], 5, { lane: 'render', kind: 'ok', label: 'Sync snapshot v2' });
    commitOps = ['Commit consistent v2'];
    counters.commits += 1;
    emit('Commit', 'commit', 'step.commit.title', 'step.commit.exp', undefined, [
      { path: 'commit', kind: 'updated', label: { key: 'diff.commit' } },
    ], 2, { lane: 'commit', kind: 'ok', label: 'Commit' });
    paintStatus = 'painted';
    emit('Paint', 'paint', 'step.paint.title', 'step.paint.exp', undefined, [
      { path: 'paint', kind: 'updated', label: { key: 'diff.painted' } },
    ], 3, { lane: 'paint', kind: 'ok', label: 'Paint' });
  }

  return { schemaVersion: 1, moduleId: 'react-rendering', steps, truncated: false, warnings: [] };
}
