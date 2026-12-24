(function () {
  'use strict';

  var MAX_EVENTS = 100;
  var MAX_LABEL = 64;
  var MAX_TICKS = 60;
  var MAX_INTERVAL_RUNS = 3;

  var nativeSetTimeout = globalThis.setTimeout.bind(globalThis);
  var nativeQueueMicrotask = globalThis.queueMicrotask.bind(globalThis);
  var origThen = Promise.prototype.then;

  var BLOCKED_NAMES = [
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'EventSource',
    'Worker',
    'SharedWorker',
    'importScripts',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'caches',
    'document',
    'window',
    'globalThis',
    'parent',
    'top',
    'frames',
    'self',
    'alert',
    'confirm',
    'prompt',
    'open',
    'location',
    'navigator',
    'history',
  ];

  function clip(value) {
    var text = '';
    try {
      if (typeof value === 'string') text = value;
      else if (value instanceof Error) text = value.name + ': ' + value.message;
      else if (typeof value === 'function') text = value.name || 'fn';
      else text = JSON.stringify(value);
    } catch (_err) {
      text = String(value);
    }
    if (text === undefined) text = 'undefined';
    text = text.replace(/\s+/g, ' ').trim();
    return text.length > MAX_LABEL ? text.slice(0, MAX_LABEL - 1) + '…' : text;
  }

  function fnLabel(fn, fallback) {
    if (typeof fn === 'function' && fn.name) return clip(fn.name);
    return fallback;
  }

  function clampInt(n, min, max) {
    var num = Number(n);
    if (!Number.isFinite(num)) return min;
    return Math.min(max, Math.max(min, Math.round(num)));
  }

  function reply(target, payload) {
    if (target && typeof target.postMessage === 'function') {
      target.postMessage(payload, '*');
    }
  }

  function sendError(target, runId, err, events, truncated) {
    var msg = err instanceof Error ? err.name + ': ' + err.message : String(err);
    reply(target, {
      type: 'ERROR',
      runId: runId,
      error: msg.slice(0, 180),
      events: events || [],
      truncated: Boolean(truncated),
    });
  }

  function runWithBlockedGlobals(extraNames, extraValues, code) {
    var names = extraNames.concat(BLOCKED_NAMES);
    var values = extraValues.slice();
    while (values.length < names.length) values.push(undefined);
    var compiled = new Function(names.join(','), '"use strict";\n' + code);
    compiled.apply(undefined, values);
  }

  function executeQueryCacheDsl(runId, code, replyTarget) {
    var nowMs = 0;
    var evSeq = 1;
    var config = {};
    var events = [];
    var truncated = false;

    function pushEv(kind, extra) {
      if (events.length >= 30) {
        truncated = true;
        return;
      }
      var ev = { id: 'c' + evSeq++, atMs: clampInt(nowMs, 0, 600000), kind: kind };
      if (extra) {
        Object.keys(extra).forEach(function (k) {
          if (extra[k] !== undefined) ev[k] = extra[k];
        });
      }
      events.push(ev);
    }

    var queryClient = {
      configure: function (opts) {
        if (opts && typeof opts === 'object') {
          Object.keys(opts).forEach(function (k) { config[k] = opts[k]; });
        }
      },
      mount: function (observerId) {
        pushEv('mount_observer', { observerId: String(observerId || 'Component').slice(0, 24) });
      },
      fetchQuery: function (observerId) {
        pushEv('mount_observer', { observerId: String(observerId || 'Component').slice(0, 24) });
      },
      unmount: function (observerId) {
        pushEv('unmount_observer', { observerId: String(observerId || 'Component').slice(0, 24) });
      },
      invalidateQueries: function (arg) {
        if (typeof arg === 'string') {
          pushEv('invalidate', { targetKey: arg.slice(0, 64) });
        } else if (arg && typeof arg === 'object') {
          pushEv('invalidate', {
            targetKey: typeof arg.queryKey === 'string' ? arg.queryKey.slice(0, 64) : undefined,
            exact: typeof arg.exact === 'boolean' ? arg.exact : undefined,
          });
        } else {
          pushEv('invalidate');
        }
      },
      focusWindow: function () { pushEv('window_focus'); },
      goOffline: function () { pushEv('go_offline'); },
      goOnline: function () { pushEv('go_online'); },
      mutateOptimistic: function () { pushEv('mutate_optimistic'); },
      switchKey: function (targetKey) {
        pushEv('switch_key', { targetKey: String(targetKey || '["items", 2]').slice(0, 64) });
      },
      advanceTime: function (ms) {
        nowMs = clampInt(nowMs + clampInt(ms, 0, 600000), 0, 600000);
      },
    };

    var safeConsole = { log: function () {}, info: function () {}, warn: function () {}, error: function () {} };

    try {
      runWithBlockedGlobals(['queryClient', 'console'], [queryClient, safeConsole], code);
    } catch (err) {
      sendError(replyTarget, runId, err);
      return;
    }

    reply(replyTarget, {
      type: 'DSL_RESULT',
      runId: runId,
      payload: { config: config, events: events },
      truncated: truncated,
    });
  }

  function executeReactDsl(runId, code, replyTarget) {
    var payload = {};
    function assignOpts(opts) {
      if (!opts || typeof opts !== 'object') return;
      ['scenario', 'useMemo', 'stableProps', 'strictMode', 'splitContext', 'parallelFetch', 'updatesInBatch'].forEach(function (k) {
        if (opts[k] !== undefined) payload[k] = opts[k];
      });
    }
    var reactApi = {
      scenario: function (name) { payload.scenario = String(name); },
      setMemo: function (v) { payload.useMemo = Boolean(v); },
      setStableProps: function (v) { payload.stableProps = Boolean(v); },
      setStrictMode: function (v) { payload.strictMode = Boolean(v); },
      setSplitContext: function (v) { payload.splitContext = Boolean(v); },
      setParallelFetch: function (v) { payload.parallelFetch = Boolean(v); },
      setBatch: function (n) { payload.updatesInBatch = clampInt(n, 1, 10); },
      configure: assignOpts,
    };
    function renderScenario(name, opts) {
      payload.scenario = String(name);
      assignOpts(opts);
    }
    var safeConsole = { log: function () {}, info: function () {}, warn: function () {}, error: function () {} };
    try {
      runWithBlockedGlobals(['react', 'renderScenario', 'console'], [reactApi, renderScenario, safeConsole], code);
    } catch (err) {
      sendError(replyTarget, runId, err);
      return;
    }
    reply(replyTarget, { type: 'DSL_RESULT', runId: runId, payload: payload, truncated: false });
  }

  function executePipelineDsl(runId, code, replyTarget) {
    var payload = { flags: {} };
    var pipelineApi = {
      scenario: function (name) { payload.scenario = String(name); },
      flag: function (key, val) {
        if (typeof key === 'string') payload.flags[key] = Boolean(val);
      },
      configure: function (opts) {
        if (!opts || typeof opts !== 'object') return;
        if (typeof opts.scenario === 'string') payload.scenario = opts.scenario;
        if (opts.flags && typeof opts.flags === 'object') {
          Object.keys(opts.flags).forEach(function (k) {
            payload.flags[k] = Boolean(opts.flags[k]);
          });
        }
        if (typeof opts.enabled === 'boolean') payload.flags.enabled = opts.enabled;
      },
    };
    function run(name, opts) {
      payload.scenario = String(name);
      if (opts && typeof opts === 'object') {
        if (typeof opts.enabled === 'boolean') payload.flags.enabled = opts.enabled;
      } else if (typeof opts === 'boolean') {
        payload.flags.enabled = opts;
      }
    }
    var safeConsole = { log: function () {}, info: function () {}, warn: function () {}, error: function () {} };
    try {
      runWithBlockedGlobals(['pipeline', 'run', 'console'], [pipelineApi, run, safeConsole], code);
    } catch (err) {
      sendError(replyTarget, runId, err);
      return;
    }
    reply(replyTarget, { type: 'DSL_RESULT', runId: runId, payload: payload, truncated: false });
  }

  function executeEventLoop(runId, code, replyTarget) {
    var events = [];
    var truncated = false;
    var seq = 0;
    var virtualNow = 0;
    var nextFrameAt = 16;
    var timerSeq = 1;
    var activeRun = true;
    var inInternal = false;
    var macroQueue = [];
    var rafQueue = [];
    var idleQueue = [];
    var clearedIds = Object.create(null);

    function record(kind, label, delayMs, durationMs) {
      if (!activeRun) return;
      if (events.length >= MAX_EVENTS) {
        truncated = true;
        return;
      }
      events.push({
        seq: seq++,
        kind: kind,
        label: clip(label || kind),
        delayMs: clampInt(delayMs || 0, 0, 60000),
        durationMs: clampInt(durationMs || 1, 1, 1000),
      });
    }

    function reportError(err) {
      activeRun = false;
      Promise.prototype.then = origThen;
      sendError(replyTarget, runId, err, events, truncated);
    }

    var safeConsole = {
      log: function () {
        var parts = [];
        for (var i = 0; i < arguments.length; i++) parts.push(clip(arguments[i]));
        record('log', parts.join(' ') || 'log', 0, 1);
      },
      info: function () { safeConsole.log.apply(null, arguments); },
      warn: function () { safeConsole.log.apply(null, arguments); },
      error: function () { safeConsole.log.apply(null, arguments); },
    };

    function safeQueueMicrotask(fn) {
      if (typeof fn !== 'function') return;
      record('microtask', fnLabel(fn, 'queueMicrotask'), 0, 1);
      nativeQueueMicrotask(function () {
        if (!activeRun) return;
        try { fn(); } catch (err) { reportError(err); }
      });
    }

    function safeSetTimeout(fn, delay) {
      var id = timerSeq++;
      if (typeof fn !== 'function') return id;
      var ms = clampInt(delay || 0, 0, 60000);
      macroQueue.push({
        id: id,
        kind: 'set_timeout',
        label: fnLabel(fn, 'setTimeout(' + ms + ')'),
        readyAt: virtualNow + ms,
        order: id,
        fn: fn,
      });
      return id;
    }

    function safeClearTimeout(id) {
      clearedIds[id] = true;
    }

    function safeSetInterval(fn, delay) {
      var id = timerSeq++;
      if (typeof fn !== 'function') return id;
      var ms = Math.max(1, clampInt(delay || 16, 1, 60000));
      var runsLeft = MAX_INTERVAL_RUNS;
      function tick() {
        if (clearedIds[id] || runsLeft <= 0) return;
        runsLeft--;
        fn();
        if (!clearedIds[id] && runsLeft > 0 && events.length < MAX_EVENTS) {
          macroQueue.push({
            id: id,
            kind: 'set_interval',
            label: fnLabel(fn, 'setInterval(' + ms + ')'),
            readyAt: virtualNow + ms,
            order: timerSeq++,
            fn: tick,
          });
        }
      }
      macroQueue.push({
        id: id,
        kind: 'set_interval',
        label: fnLabel(fn, 'setInterval(' + ms + ')'),
        readyAt: virtualNow + ms,
        order: id,
        fn: tick,
      });
      return id;
    }

    function safeRaf(fn) {
      var id = timerSeq++;
      if (typeof fn !== 'function') return id;
      rafQueue.push({ id: id, label: fnLabel(fn, 'rAF'), fn: fn });
      return id;
    }

    function safeIdle(fn) {
      var id = timerSeq++;
      if (typeof fn !== 'function') return id;
      idleQueue.push({ id: id, label: fnLabel(fn, 'idleCallback'), fn: fn });
      return id;
    }

    function FakeMessageChannel() {
      var self = this;
      var handler1 = null;
      var handler2 = null;
      self.port1 = {
        get onmessage() { return handler1; },
        set onmessage(fn) { handler1 = fn; },
        postMessage: function (data) {
          macroQueue.push({
            id: timerSeq++,
            kind: 'message_channel',
            label: 'port1->port2',
            readyAt: virtualNow,
            order: timerSeq++,
            fn: function () { if (typeof handler2 === 'function') handler2({ data: data }); },
          });
        },
        close: function () {},
      };
      self.port2 = {
        get onmessage() { return handler2; },
        set onmessage(fn) { handler2 = fn; },
        postMessage: function (data) {
          macroQueue.push({
            id: timerSeq++,
            kind: 'message_channel',
            label: 'port2->port1',
            readyAt: virtualNow,
            order: timerSeq++,
            fn: function () { if (typeof handler1 === 'function') handler1({ data: data }); },
          });
        },
        close: function () {},
      };
    }

    Promise.prototype.then = function (onFulfilled, onRejected) {
      if (inInternal) return origThen.call(this, onFulfilled, onRejected);
      var wrappedOk = typeof onFulfilled === 'function'
        ? function (val) {
            record('promise_then', fnLabel(onFulfilled, 'Promise.then'), 0, 1);
            return onFulfilled(val);
          }
        : onFulfilled;
      var wrappedErr = typeof onRejected === 'function'
        ? function (err) {
            record('promise_then', fnLabel(onRejected, 'Promise.catch'), 0, 1);
            return onRejected(err);
          }
        : onRejected;
      return origThen.call(this, wrappedOk, wrappedErr);
    };

    function flushMicrotasks(done) {
      inInternal = true;
      nativeSetTimeout(function () {
        inInternal = false;
        if (!activeRun) return;
        done();
      }, 0);
    }

    function finish() {
      if (!activeRun) return;
      activeRun = false;
      Promise.prototype.then = origThen;
      reply(replyTarget, { type: 'RESULT', runId: runId, events: events, truncated: truncated });
    }

    var ticks = 0;
    function stepNext() {
      if (!activeRun) return;
      if (ticks++ >= MAX_TICKS || events.length >= MAX_EVENTS) {
        if (macroQueue.length || rafQueue.length || idleQueue.length) truncated = true;
        finish();
        return;
      }
      macroQueue = macroQueue.filter(function (item) { return !clearedIds[item.id]; });
      macroQueue.sort(function (a, b) {
        if (a.readyAt !== b.readyAt) return a.readyAt - b.readyAt;
        return a.order - b.order;
      });
      var nextTimer = macroQueue[0];
      if (rafQueue.length > 0 && (!nextTimer || nextTimer.readyAt >= nextFrameAt)) {
        virtualNow = Math.max(virtualNow, nextFrameAt);
        nextFrameAt = virtualNow + 16;
        var rafBatch = rafQueue.splice(0, rafQueue.length);
        try {
          for (var i = 0; i < rafBatch.length; i++) {
            record('raf', rafBatch[i].label, 0, 2);
            rafBatch[i].fn(virtualNow);
          }
        } catch (err) { reportError(err); return; }
        flushMicrotasks(stepNext);
        return;
      }
      if (nextTimer) {
        macroQueue.shift();
        var delay = Math.max(0, nextTimer.readyAt - virtualNow);
        virtualNow = Math.max(virtualNow, nextTimer.readyAt);
        record(nextTimer.kind, nextTimer.label, delay, 2);
        try { nextTimer.fn(); } catch (err) { reportError(err); return; }
        flushMicrotasks(stepNext);
        return;
      }
      if (idleQueue.length > 0) {
        var idle = idleQueue.shift();
        record('idle_callback', idle.label, 0, 1);
        try { idle.fn({ didTimeout: false, timeRemaining: function () { return 10; } }); } catch (err) { reportError(err); return; }
        flushMicrotasks(stepNext);
        return;
      }
      finish();
    }

    try {
      record('sync', 'script()', 0, 1);
      runWithBlockedGlobals(
        ['console', 'queueMicrotask', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'requestIdleCallback', 'MessageChannel'],
        [safeConsole, safeQueueMicrotask, safeSetTimeout, safeClearTimeout, safeSetInterval, safeClearTimeout, safeRaf, safeIdle, FakeMessageChannel],
        code,
      );
    } catch (err) {
      reportError(err);
      return;
    }
    flushMicrotasks(stepNext);
  }

  window.addEventListener('message', function (ev) {
    var data = ev.data;
    if (!data || data.type !== 'RUN') return;
    if (typeof data.runId !== 'string' || typeof data.code !== 'string') return;
    if (data.dsl === 'query-cache') executeQueryCacheDsl(data.runId, data.code, ev.source);
    else if (data.dsl === 'react-rendering') executeReactDsl(data.runId, data.code, ev.source);
    else if (data.dsl === 'pipeline') executePipelineDsl(data.runId, data.code, ev.source);
    else executeEventLoop(data.runId, data.code, ev.source);
  });
})();
