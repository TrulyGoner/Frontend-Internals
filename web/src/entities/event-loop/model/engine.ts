import {
  type ExecutionTrace,
  type I18nTextRef,
  type StateChange,
  type TraceStep,
} from '@shared/lib';
import { EVENT_LOOP_LIMITS } from './schema';
import type {
  EventLoopInput,
  EventLoopLaneSpan,
  EventLoopState,
  EventLoopTaskInput,
  QueueItem,
  StackFrame,
  WebApiTimer,
} from './types';

interface PendingMacro extends QueueItem {
  durationMs: number;
  sourceTask?: EventLoopTaskInput;
  depth?: number;
  remaining?: number;
  chunkIdx?: number;
  chunkCount?: number;
  isChannel?: boolean;
  isRecursive?: boolean;
  isInterval?: boolean;
}

interface PendingMicro extends QueueItem {
  durationMs: number;
  nestedLabel?: string;
  stormLeft?: number;
}

interface PendingTimer extends WebApiTimer {
  durationMs: number;
  sourceTask?: EventLoopTaskInput;
  depth?: number;
  remaining?: number;
  isChannel?: boolean;
  isRecursive?: boolean;
  isInterval?: boolean;
}

export function runEventLoopEngine(input: EventLoopInput): ExecutionTrace<EventLoopState> {
  const steps: TraceStep<EventLoopState>[] = [];
  const warnings: I18nTextRef[] = [];

  const callStack: StackFrame[] = [];
  const webApis: PendingTimer[] = [];
  const microQueue: PendingMicro[] = [];
  const macroQueue: PendingMacro[] = [];
  const rafQueue: QueueItem[] = [];
  const idleQueue: QueueItem[] = [];
  const scriptQueue = [...input.tasks].sort((a, b) => a.atMs - b.atMs);

  let nowMs = 0;
  let nextSeq = 0;
  let nextFrameAtMs = input.frameBudgetMs;
  let frame = 1;
  let renderStatus: EventLoopState['render']['status'] = 'idle';
  let renderDirty = false;
  let lastSpan: EventLoopLaneSpan | null = null;
  let truncated = false;

  const counters = {
    syncRuns: 0,
    microRuns: 0,
    macroRuns: 0,
    renders: 0,
    droppedFrames: 0,
    timersThrottled: 0,
  };

  function uid(prefix: string): string {
    nextSeq += 1;
    return `${prefix}-${nextSeq}`;
  }

  function snapshot(): EventLoopState {
    return {
      callStack: callStack.map((f) => ({ ...f })),
      webApis: webApis.map((w) => ({
        id: w.id,
        label: w.label,
        kind: w.kind,
        readyAtMs: w.readyAtMs,
        ...(w.clamped ? { clamped: true } : {}),
      })),
      microQueue: microQueue.map((m) => ({ id: m.id, label: m.label, kind: m.kind })),
      macroQueue: macroQueue.map((m) => ({ id: m.id, label: m.label, kind: m.kind })),
      rafQueue: rafQueue.map((r) => ({ ...r })),
      idleQueue: idleQueue.map((i) => ({ ...i })),
      render: {
        status: renderStatus,
        frame,
        frameBudgetMs: input.frameBudgetMs,
      },
      backgroundTab: Boolean(input.backgroundTab),
      lastSpan: lastSpan ? { ...lastSpan } : null,
      counters: { ...counters },
    };
  }

  function pushStep(
    actor: string,
    kind: string,
    title: I18nTextRef,
    explanation: I18nTextRef,
    changes: StateChange[],
    id: string,
  ): void {
    if (steps.length >= EVENT_LOOP_LIMITS.maxSteps) {
      truncated = true;
      return;
    }
    steps.push({
      index: steps.length,
      atMs: nowMs,
      trigger: { id, atMs: nowMs, actor, kind },
      title,
      explanation,
      state: snapshot(),
      changes,
    });
  }

  function moveExpiredTimers(): void {
    webApis.sort((a, b) => a.readyAtMs - b.readyAtMs);
    while (webApis.length > 0 && webApis[0].readyAtMs <= nowMs) {
      const t = webApis.shift()!;
      macroQueue.push({
        id: t.id,
        label: t.label,
        kind: 'macro',
        durationMs: t.durationMs,
        sourceTask: t.sourceTask,
        depth: t.depth,
        remaining: t.remaining,
        isChannel: t.isChannel,
        isRecursive: t.isRecursive,
        isInterval: t.isInterval,
      });
      if (t.isInterval && t.remaining && t.remaining > 1 && t.sourceTask) {
        const rawPeriod = Math.max(1, t.sourceTask.delayMs ?? 10);
        const clampedBg = Boolean(input.backgroundTab && rawPeriod < 1000);
        const period = clampedBg ? 1000 : rawPeriod;
        if (clampedBg) counters.timersThrottled += 1;
        webApis.push({
          id: uid('iv'),
          label: `${t.sourceTask.label} #${(t.depth ?? 1) + 1}`,
          kind: 'set_interval',
          readyAtMs: t.readyAtMs + period,
          durationMs: t.durationMs,
          ...(clampedBg ? { clamped: true } : {}),
          sourceTask: t.sourceTask,
          depth: (t.depth ?? 1) + 1,
          remaining: t.remaining - 1,
          isInterval: true,
        });
      }
    }
  }

  function scheduleTimer(
    label: string,
    kind: string,
    rawDelayMs: number,
    durationMs: number,
    opts?: {
      sourceTask?: EventLoopTaskInput;
      depth?: number;
      remaining?: number;
      isChannel?: boolean;
      isRecursive?: boolean;
      isInterval?: boolean;
    },
  ): { readyAtMs: number; clamped: boolean; effectiveDelay: number } {
    const depth = opts?.depth ?? 1;
    let effectiveDelay = rawDelayMs;
    let clamped = false;
    if (!opts?.isChannel && input.backgroundTab && effectiveDelay < 1000) {
      effectiveDelay = 1000;
      clamped = true;
      counters.timersThrottled += 1;
    } else if (!opts?.isChannel && depth >= 5 && effectiveDelay < 4) {
      effectiveDelay = 4;
      clamped = true;
      counters.timersThrottled += 1;
    }
    const readyAtMs = nowMs + effectiveDelay;
    webApis.push({
      id: uid('tmr'),
      label,
      kind,
      readyAtMs,
      durationMs,
      ...(clamped ? { clamped: true } : {}),
      ...opts,
    });
    return { readyAtMs, clamped, effectiveDelay };
  }

  function runScriptTask(task: EventLoopTaskInput): void {
    const frameItem: StackFrame = { id: uid('stk'), label: task.label, kind: task.kind };
    const start = nowMs;

    if (task.kind === 'sync' || task.kind === 'long_task') {
      callStack.push(frameItem);
      const end = nowMs + task.durationMs;
      const isLong = task.kind === 'long_task' || task.durationMs > 50;
      lastSpan = {
        lane: 'stack',
        startMs: start,
        endMs: end,
        kind: isLong ? 'jank' : 'ok',
        label: task.label,
      };
      counters.syncRuns += 1;
      renderDirty = true;
      if (isLong) {
        const dropped = Math.max(1, Math.floor((end - start) / input.frameBudgetMs) - 1);
        counters.droppedFrames += dropped;
        renderStatus = 'jank';
        pushStep(
          'CallStack',
          'long_task',
          { key: 'step.long_task.title', params: { label: task.label, dur: task.durationMs } },
          { key: 'step.long_task.exp', params: { dropped, budget: input.frameBudgetMs } },
          [{ path: 'callStack', kind: 'added', label: { key: 'diff.longTask', params: { dur: task.durationMs } } }],
          uid('s'),
        );
      } else {
        pushStep(
          'CallStack',
          'sync_run',
          { key: 'step.sync_run.title', params: { label: task.label } },
          { key: 'step.sync_run.exp', params: { label: task.label, dur: task.durationMs } },
          [{ path: 'callStack', kind: 'added', label: { key: 'diff.stackPush', params: { label: task.label } } }],
          uid('s'),
        );
      }
      nowMs = end;
      callStack.pop();
      return;
    }

    if (task.kind === 'chunked_task') {
      const chunks = Math.max(2, task.chunks ?? 3);
      const chunkDur = Math.max(1, Math.ceil(task.durationMs / chunks));
      callStack.push({ id: uid('stk'), label: `${task.label} [1/${chunks}]`, kind: 'chunk' });
      lastSpan = { lane: 'stack', startMs: start, endMs: start + chunkDur, kind: 'ok', label: `${task.label} 1/${chunks}` };
      counters.syncRuns += 1;
      renderDirty = true;
      pushStep(
        'CallStack',
        'chunk_run',
        { key: 'step.chunk_run.title', params: { label: task.label, idx: 1, total: chunks } },
        { key: 'step.chunk_run.exp', params: { dur: chunkDur } },
        [{ path: 'macroQueue', kind: 'added', label: { key: 'diff.yieldScheduled' } }],
        uid('s'),
      );
      nowMs += chunkDur;
      callStack.pop();
      macroQueue.push({
        id: uid('chk'),
        label: `${task.label} [2/${chunks}]`,
        kind: 'macro',
        durationMs: chunkDur,
        sourceTask: task,
        chunkIdx: 2,
        chunkCount: chunks,
      });
      return;
    }

    if (task.kind === 'microtask' || task.kind === 'promise_then') {
      microQueue.push({ id: uid('mic'), label: task.label, kind: 'micro', durationMs: task.durationMs });
      pushStep(
        'CallStack',
        'micro_enqueue',
        { key: 'step.micro_enqueue.title', params: { label: task.label } },
        {
          key: task.kind === 'microtask' ? 'step.micro_enqueue.exp_queue' : 'step.micro_enqueue.exp_promise',
          params: { label: task.label },
        },
        [{ path: 'microQueue', kind: 'added', label: { key: 'diff.microQueued', params: { label: task.label } } }],
        uid('s'),
      );
      return;
    }

    if (task.kind === 'nested_micro') {
      microQueue.push({
        id: uid('mic'),
        label: task.label,
        kind: 'micro',
        durationMs: task.durationMs,
        nestedLabel: `${task.label} (nested)`,
      });
      pushStep(
        'CallStack',
        'micro_enqueue',
        { key: 'step.micro_enqueue.title', params: { label: task.label } },
        { key: 'step.micro_enqueue.exp_nested', params: { label: task.label } },
        [{ path: 'microQueue', kind: 'added', label: { key: 'diff.microQueued', params: { label: task.label } } }],
        uid('s'),
      );
      return;
    }

    if (task.kind === 'micro_storm') {
      microQueue.push({
        id: uid('mic'),
        label: `${task.label} #1`,
        kind: 'micro',
        durationMs: task.durationMs,
        stormLeft: 4,
      });
      pushStep(
        'CallStack',
        'micro_enqueue',
        { key: 'step.micro_storm_start.title' },
        { key: 'step.micro_storm_start.exp' },
        [{ path: 'microQueue', kind: 'added', label: { key: 'diff.microQueued', params: { label: task.label } } }],
        uid('s'),
      );
      return;
    }

    if (task.kind === 'async_await') {
      const syncDur = Math.max(1, Math.floor(task.durationMs / 2));
      callStack.push({ id: uid('stk'), label: `${task.label} (sync)`, kind: 'sync' });
      lastSpan = { lane: 'stack', startMs: start, endMs: start + syncDur, kind: 'ok', label: `${task.label} (sync)` };
      counters.syncRuns += 1;
      microQueue.push({ id: uid('mic'), label: `${task.label} (after await)`, kind: 'micro', durationMs: syncDur });
      pushStep(
        'CallStack',
        'async_split',
        { key: 'step.async_split.title', params: { label: task.label } },
        { key: 'step.async_split.exp', params: { label: task.label } },
        [{ path: 'microQueue', kind: 'added', label: { key: 'diff.microQueued', params: { label: `${task.label} (await)` } } }],
        uid('s'),
      );
      nowMs += syncDur;
      callStack.pop();
      return;
    }

    if (task.kind === 'set_timeout') {
      const delay = task.delayMs ?? 0;
      const res = scheduleTimer(task.label, 'set_timeout', delay, task.durationMs, { sourceTask: task });
      pushStep(
        'WebAPIs',
        'timer_register',
        { key: res.clamped ? 'step.timer_throttled.title' : 'step.timer_register.title', params: { label: task.label } },
        {
          key: res.clamped ? 'step.timer_throttled.exp' : 'step.timer_register.exp',
          params: { delay, effective: res.effectiveDelay, readyAt: res.readyAtMs },
        },
        [{ path: 'webApis', kind: 'added', label: { key: 'diff.timerAdded', params: { at: res.readyAtMs } } }],
        uid('s'),
      );
      return;
    }

    if (task.kind === 'nested_timeout') {
      const delay = task.delayMs ?? 0;
      const repeats = Math.max(2, task.repeats ?? 6);
      const res = scheduleTimer(`${task.label} #1`, 'nested_timeout', delay, task.durationMs, {
        sourceTask: task,
        depth: 1,
        remaining: repeats - 1,
      });
      pushStep(
        'WebAPIs',
        'timer_register',
        { key: 'step.timer_register.title', params: { label: `${task.label} #1` } },
        { key: 'step.timer_register.exp', params: { delay, effective: res.effectiveDelay, readyAt: res.readyAtMs } },
        [{ path: 'webApis', kind: 'added', label: { key: 'diff.timerAdded', params: { at: res.readyAtMs } } }],
        uid('s'),
      );
      return;
    }

    if (task.kind === 'message_channel') {
      const repeats = Math.max(2, task.repeats ?? 5);
      macroQueue.push({
        id: uid('mc'),
        label: `${task.label} #1`,
        kind: 'macro',
        durationMs: task.durationMs,
        sourceTask: task,
        depth: 1,
        remaining: repeats - 1,
        isChannel: true,
      });
      pushStep(
        'MacroQueue',
        'channel_enqueue',
        { key: 'step.channel_enqueue.title', params: { label: task.label } },
        { key: 'step.channel_enqueue.exp' },
        [{ path: 'macroQueue', kind: 'added', label: { key: 'diff.macroQueued', params: { label: task.label } } }],
        uid('s'),
      );
      return;
    }

    if (task.kind === 'set_interval') {
      const delay = task.delayMs ?? 15;
      const repeats = Math.max(2, task.repeats ?? 3);
      const res = scheduleTimer(`${task.label} #1`, 'set_interval', delay, task.durationMs, {
        sourceTask: task,
        depth: 1,
        remaining: repeats,
        isInterval: true,
      });
      pushStep(
        'WebAPIs',
        'interval_register',
        { key: 'step.interval_register.title', params: { label: task.label, delay } },
        { key: 'step.interval_register.exp', params: { delay, readyAt: res.readyAtMs } },
        [{ path: 'webApis', kind: 'added', label: { key: 'diff.timerAdded', params: { at: res.readyAtMs } } }],
        uid('s'),
      );
      return;
    }

    if (task.kind === 'recursive_timer') {
      const delay = task.delayMs ?? 15;
      const repeats = Math.max(2, task.repeats ?? 3);
      const res = scheduleTimer(`${task.label} #1`, 'recursive_timer', delay, task.durationMs, {
        sourceTask: task,
        depth: 1,
        remaining: repeats - 1,
        isRecursive: true,
      });
      pushStep(
        'WebAPIs',
        'timer_register',
        { key: 'step.timer_register.title', params: { label: `${task.label} #1` } },
        { key: 'step.timer_register.exp', params: { delay, effective: res.effectiveDelay, readyAt: res.readyAtMs } },
        [{ path: 'webApis', kind: 'added', label: { key: 'diff.timerAdded', params: { at: res.readyAtMs } } }],
        uid('s'),
      );
      return;
    }

    if (task.kind === 'raf') {
      rafQueue.push({ id: uid('raf'), label: task.label, kind: 'raf' });
      renderDirty = true;
      pushStep(
        'Render',
        'raf_enqueue',
        { key: 'step.raf_enqueue.title', params: { label: task.label } },
        { key: 'step.raf_enqueue.exp', params: { nextFrame: nextFrameAtMs } },
        [{ path: 'rafQueue', kind: 'added', label: { key: 'diff.rafQueued', params: { label: task.label } } }],
        uid('s'),
      );
      return;
    }

    if (task.kind === 'idle_callback') {
      idleQueue.push({ id: uid('idle'), label: task.label, kind: 'idle' });
      pushStep(
        'Idle',
        'idle_enqueue',
        { key: 'step.idle_enqueue.title', params: { label: task.label } },
        { key: 'step.idle_enqueue.exp' },
        [{ path: 'idleQueue', kind: 'added', label: { key: 'diff.idleQueued', params: { label: task.label } } }],
        uid('s'),
      );
    }
  }

  pushStep(
    'EventLoop',
    'init',
    { key: 'step.init.title' },
    { key: 'step.init.exp', params: { budget: input.frameBudgetMs } },
    [],
    'init',
  );

  // Main Event Loop simulation loop.
  let guard = 0;
  while (
    !truncated &&
    guard < EVENT_LOOP_LIMITS.maxSteps &&
    (scriptQueue.length > 0 ||
      microQueue.length > 0 ||
      macroQueue.length > 0 ||
      rafQueue.length > 0 ||
      idleQueue.length > 0 ||
      webApis.length > 0 ||
      renderDirty)
  ) {
    guard += 1;

    // 1. Run all synchronous script entries ready at <= nowMs.
    if (scriptQueue.length > 0 && scriptQueue[0].atMs <= nowMs) {
      const nextTask = scriptQueue.shift()!;
      runScriptTask(nextTask);
      moveExpiredTimers();
      continue;
    }

    // 2. Drain microtask queue completely before render or next macrotask.
    if (microQueue.length > 0) {
      const m = microQueue.shift()!;
      const start = nowMs;
      callStack.push({ id: m.id, label: m.label, kind: 'micro' });
      counters.microRuns += 1;
      const isStorm = m.stormLeft !== undefined;
      if (isStorm) {
        renderStatus = 'starved';
        if (m.stormLeft! > 0) {
          const nextNum = 6 - m.stormLeft!;
          microQueue.push({
            id: uid('mic'),
            label: `${m.label.replace(/ #\d+$/, '')} #${nextNum}`,
            kind: 'micro',
            durationMs: m.durationMs,
            stormLeft: m.stormLeft! - 1,
          });
        } else {
          counters.droppedFrames += 1;
          warnings.push({ key: 'warning.starvation' });
        }
      } else if (m.nestedLabel) {
        microQueue.push({ id: uid('mic'), label: m.nestedLabel, kind: 'micro', durationMs: m.durationMs });
      }
      lastSpan = {
        lane: 'micro',
        startMs: start,
        endMs: start + m.durationMs,
        kind: isStorm ? 'starved' : 'ok',
        label: m.label,
      };
      pushStep(
        'MicrotaskQueue',
        isStorm ? 'micro_starved' : 'micro_run',
        { key: isStorm ? 'step.micro_starved.title' : 'step.micro_run.title', params: { label: m.label } },
        { key: isStorm ? 'step.micro_starved.exp' : 'step.micro_run.exp', params: { label: m.label } },
        [{ path: 'microQueue', kind: 'updated', label: { key: 'diff.microRan', params: { label: m.label } } }],
        uid('s'),
      );
      nowMs += m.durationMs;
      callStack.pop();
      moveExpiredTimers();
      continue;
    }

    // 3. Render checkpoint (rAF + Paint) when rAF is queued after script/microtasks, or frame budget reached.
    if (
      (rafQueue.length > 0 && (scriptQueue.length === 0 || scriptQueue[0].atMs > nextFrameAtMs)) ||
      (renderDirty && (nowMs >= nextFrameAtMs || (macroQueue.length === 0 && scriptQueue.length === 0)))
    ) {
      if (nowMs < nextFrameAtMs && rafQueue.length > 0) {
        nowMs = nextFrameAtMs;
        moveExpiredTimers();
      }
      const hadRaf = rafQueue.length > 0;
      while (rafQueue.length > 0) {
        const r = rafQueue.shift()!;
        const start = nowMs;
        callStack.push({ id: r.id, label: r.label, kind: 'raf' });
        lastSpan = { lane: 'render', startMs: start, endMs: start + 2, kind: 'ok', label: r.label };
        pushStep(
          'Render',
          'raf_run',
          { key: 'step.raf_run.title', params: { label: r.label } },
          { key: 'step.raf_run.exp', params: { frame } },
          [{ path: 'rafQueue', kind: 'removed', label: { key: 'diff.rafRan', params: { label: r.label } } }],
          uid('s'),
        );
        nowMs += 2;
        callStack.pop();
      }
      const paintStart = nowMs;
      counters.renders += 1;
      renderStatus = 'painted';
      renderDirty = false;
      lastSpan = { lane: 'render', startMs: paintStart, endMs: paintStart + 2, kind: 'ok', label: `Frame #${frame}` };
      pushStep(
        'Render',
        'render_paint',
        { key: 'step.render_paint.title', params: { frame } },
        { key: hadRaf ? 'step.render_paint.exp_raf' : 'step.render_paint.exp', params: { frame, budget: input.frameBudgetMs } },
        [{ path: 'render', kind: 'updated', label: { key: 'diff.painted', params: { frame } } }],
        uid('s'),
      );
      nowMs += 2;
      frame += 1;
      while (nextFrameAtMs <= nowMs) nextFrameAtMs += input.frameBudgetMs;
      moveExpiredTimers();
      continue;
    }

    // 4. Execute one macrotask if available.
    if (macroQueue.length > 0) {
      const mc = macroQueue.shift()!;
      const start = nowMs;
      callStack.push({ id: mc.id, label: mc.label, kind: 'macro' });
      counters.macroRuns += 1;
      const isClamped = !mc.isChannel && (mc.depth ?? 0) >= 5 && (mc.sourceTask?.delayMs ?? 0) < 4;
      lastSpan = {
        lane: 'macro',
        startMs: start,
        endMs: start + mc.durationMs,
        kind: isClamped ? 'throttled' : 'ok',
        label: mc.label,
      };
      renderDirty = true;
      pushStep(
        'MacroQueue',
        'macro_run',
        { key: isClamped ? 'step.macro_clamped.title' : 'step.macro_run.title', params: { label: mc.label } },
        {
          key: isClamped ? 'step.macro_clamped.exp' : 'step.macro_run.exp',
          params: { label: mc.label, dur: mc.durationMs },
        },
        [{ path: 'macroQueue', kind: 'removed', label: { key: 'diff.macroRan', params: { label: mc.label } } }],
        uid('s'),
      );
      nowMs += mc.durationMs;
      callStack.pop();

      if (mc.chunkIdx && mc.chunkCount && mc.chunkIdx < mc.chunkCount && mc.sourceTask) {
        const nextIdx = mc.chunkIdx + 1;
        macroQueue.push({
          id: uid('chk'),
          label: `${mc.sourceTask.label} [${nextIdx}/${mc.chunkCount}]`,
          kind: 'macro',
          durationMs: mc.durationMs,
          sourceTask: mc.sourceTask,
          chunkIdx: nextIdx,
          chunkCount: mc.chunkCount,
        });
      } else if (mc.isChannel && mc.remaining && mc.remaining > 0 && mc.sourceTask) {
        const nextDepth = (mc.depth ?? 1) + 1;
        macroQueue.push({
          id: uid('mc'),
          label: `${mc.sourceTask.label} #${nextDepth}`,
          kind: 'macro',
          durationMs: mc.durationMs,
          sourceTask: mc.sourceTask,
          depth: nextDepth,
          remaining: mc.remaining - 1,
          isChannel: true,
        });
      } else if (mc.sourceTask && mc.remaining && mc.remaining > 0 && !mc.isInterval) {
        const nextDepth = (mc.depth ?? 1) + 1;
        const delay = mc.sourceTask.delayMs ?? 0;
        scheduleTimer(`${mc.sourceTask.label} #${nextDepth}`, mc.sourceTask.kind, delay, mc.durationMs, {
          sourceTask: mc.sourceTask,
          depth: nextDepth,
          remaining: mc.remaining - 1,
          isRecursive: mc.isRecursive,
        });
      }
      moveExpiredTimers();
      continue;
    }

    // 5. Idle callback only when queues are completely empty.
    if (idleQueue.length > 0 && scriptQueue.length === 0 && webApis.length === 0) {
      const idl = idleQueue.shift()!;
      const start = nowMs;
      callStack.push({ id: idl.id, label: idl.label, kind: 'idle' });
      lastSpan = { lane: 'idle', startMs: start, endMs: start + 3, kind: 'ok', label: idl.label };
      pushStep(
        'Idle',
        'idle_run',
        { key: 'step.idle_run.title', params: { label: idl.label } },
        { key: 'step.idle_run.exp' },
        [{ path: 'idleQueue', kind: 'removed', label: { key: 'diff.idleRan', params: { label: idl.label } } }],
        uid('s'),
      );
      nowMs += 3;
      callStack.pop();
      continue;
    }

    // 6. Advance virtual clock to the nearest scheduled script or WebAPI timer.
    const nextScriptAt = scriptQueue.length > 0 ? scriptQueue[0].atMs : Infinity;
    webApis.sort((a, b) => a.readyAtMs - b.readyAtMs);
    const nextTimerAt = webApis.length > 0 ? webApis[0].readyAtMs : Infinity;
    const nextAt = Math.min(nextScriptAt, nextTimerAt);
    if (!Number.isFinite(nextAt)) {
      if (idleQueue.length > 0) {
        const idl = idleQueue.shift()!;
        lastSpan = { lane: 'idle', startMs: nowMs, endMs: nowMs + 3, kind: 'ok', label: idl.label };
        pushStep(
          'Idle',
          'idle_run',
          { key: 'step.idle_run.title', params: { label: idl.label } },
          { key: 'step.idle_run.exp' },
          [{ path: 'idleQueue', kind: 'removed', label: { key: 'diff.idleRan', params: { label: idl.label } } }],
          uid('s'),
        );
        nowMs += 3;
        continue;
      }
      break;
    }
    nowMs = Math.max(nowMs, nextAt);
    moveExpiredTimers();
  }

  return {
    schemaVersion: 1,
    moduleId: 'event-loop',
    steps,
    truncated,
    warnings,
  };
}
