import { useState } from 'react';
import { tShell, type Locale } from '@shared/lib';
import { PresenceSwap } from '@shared/ui';
import {
  EVENT_LOOP_LIMITS,
  tEL,
  type EventLoopInput,
  type EventLoopTaskInput,
  type EventLoopTaskKind,
} from '@entities/event-loop';

interface Props {
  locale: Locale;
  value: EventLoopInput;
  errorKey: string | null;
  onChange: (next: EventLoopInput) => void;
}

const TASK_KINDS: EventLoopTaskKind[] = [
  'sync',
  'long_task',
  'chunked_task',
  'microtask',
  'promise_then',
  'nested_micro',
  'micro_storm',
  'async_await',
  'set_timeout',
  'nested_timeout',
  'set_interval',
  'recursive_timer',
  'message_channel',
  'raf',
  'idle_callback',
];

export function EventLoopInputPanel({ locale, value, errorKey, onChange }: Props) {
  const [tab, setTab] = useState<'config' | 'events'>('config');

  function patch<K extends keyof EventLoopInput>(key: K, fieldVal: EventLoopInput[K]) {
    onChange({ ...value, [key]: fieldVal });
  }

  function updateTask(idx: number, nextTask: Partial<EventLoopTaskInput>) {
    const tasks = value.tasks.map((t, i) => (i === idx ? { ...t, ...nextTask } : t));
    patch('tasks', tasks);
  }

  function addTask() {
    if (value.tasks.length >= EVENT_LOOP_LIMITS.maxEvents) return;
    const lastMs = value.tasks.reduce((max, t) => Math.max(max, t.atMs), 0);
    patch('tasks', [
      ...value.tasks,
      {
        id: `t${Date.now().toString(36)}`,
        kind: 'set_timeout',
        label: `task${value.tasks.length + 1}`,
        atMs: Math.min(lastMs + 2, EVENT_LOOP_LIMITS.maxAtMs),
        durationMs: 3,
        delayMs: 0,
      },
    ]);
  }

  function removeTask(idx: number) {
    if (value.tasks.length <= 1) return;
    patch(
      'tasks',
      value.tasks.filter((_, i) => i !== idx),
    );
  }

  return (
    <div className="inspector-form">
      <div className="tabs" role="tablist" data-tab={tab}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'config'}
          className={tab === 'config' ? 'tab is-active' : 'tab'}
          onClick={() => setTab('config')}
        >
          {tShell(locale, 'tabConfig')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'events'}
          className={tab === 'events' ? 'tab is-active' : 'tab'}
          onClick={() => setTab('events')}
        >
          {tShell(locale, 'tabTriggers')}
          <span className="tab-count num">{value.tasks.length}</span>
        </button>
      </div>

      <PresenceSwap
        stateKey={tab}
        value={{ tab, value, locale }}
        exitMs={220}
        className={`inspector-swap dir-${tab === 'events' ? 'forward' : 'back'}`}
      >
        {(snap) =>
          snap.tab === 'config' ? (
            <div className="tab-panel">
              <div className="param-grid">
                <label className="field field-wide">
                  <span className="label-prose">{tEL(snap.locale, 'param.frameBudget')}</span>
                  <input
                    type="number"
                    className="num mono"
                    min={8}
                    max={100}
                    step={1}
                    value={snap.value.frameBudgetMs}
                    onChange={(e) => patch('frameBudgetMs', Number(e.target.value))}
                  />
                </label>
              </div>
              <div className="toggle-list">
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(snap.value.backgroundTab)}
                    onChange={(e) => patch('backgroundTab', e.target.checked)}
                  />
                  <span className="label-prose">{tEL(snap.locale, 'param.backgroundTab')}</span>
                </label>
              </div>
            </div>
          ) : (
            <div className="tab-panel">
              <div className="event-list">
                {snap.value.tasks.map((task, idx) => (
                  <div key={task.id} className="event-row">
                    <input
                      type="number"
                      className="mono num ev-time"
                      aria-label={tEL(snap.locale, 'param.atMs')}
                      min={0}
                      max={EVENT_LOOP_LIMITS.maxAtMs}
                      value={task.atMs}
                      onChange={(e) => updateTask(idx, { atMs: Number(e.target.value) })}
                    />
                    <select
                      className="ev-kind"
                      value={task.kind}
                      onChange={(e) => updateTask(idx, { kind: e.target.value as EventLoopTaskKind })}
                    >
                      {TASK_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="mono ev-obs"
                      aria-label={tEL(snap.locale, 'param.label')}
                      maxLength={EVENT_LOOP_LIMITS.maxObserverIdLen}
                      value={task.label}
                      onChange={(e) => updateTask(idx, { label: e.target.value })}
                    />
                    <button
                      type="button"
                      className="ev-remove"
                      disabled={snap.value.tasks.length <= 1}
                      aria-label={tShell(snap.locale, 'removeEvent')}
                      onClick={() => removeTask(idx)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="add-event-btn"
                disabled={snap.value.tasks.length >= EVENT_LOOP_LIMITS.maxEvents}
                onClick={addTask}
              >
                + {tShell(snap.locale, 'addEvent')}
              </button>
            </div>
          )
        }
      </PresenceSwap>

      {errorKey && (
        <p className="inline-error" role="alert">
          {tEL(locale, errorKey as Parameters<typeof tEL>[1])}
        </p>
      )}
    </div>
  );
}
