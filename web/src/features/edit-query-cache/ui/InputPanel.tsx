import { useState } from 'react';
import { tShell, type Locale } from '@shared/lib';
import { PresenceSwap } from '@shared/ui';
import {
  QUERY_CACHE_LIMITS,
  tQC,
  type QueryCacheInput,
  type QueryEventInput,
  type QueryEventKind,
} from '@entities/query-cache';

interface Props {
  locale: Locale;
  value: QueryCacheInput;
  errorKey: string | null;
  onChange: (next: QueryCacheInput) => void;
}

const EVENT_KINDS: QueryEventKind[] = [
  'mount_observer',
  'unmount_observer',
  'invalidate',
  'window_focus',
  'go_offline',
  'go_online',
  'mutate_optimistic',
  'switch_key',
];

export function InputPanel({ locale, value, errorKey, onChange }: Props) {
  const [tab, setTab] = useState<'config' | 'events'>('config');

  function patch<K extends keyof QueryCacheInput>(key: K, fieldVal: QueryCacheInput[K]) {
    onChange({ ...value, [key]: fieldVal });
  }

  function updateEvent(idx: number, nextEv: Partial<QueryEventInput>) {
    const events = value.events.map((ev, i) => (i === idx ? { ...ev, ...nextEv } : ev));
    patch('events', events);
  }

  function addEvent() {
    if (value.events.length >= QUERY_CACHE_LIMITS.maxEvents) return;
    const lastMs = value.events.reduce((max, ev) => Math.max(max, ev.atMs), 0);
    const ev: QueryEventInput = {
      id: `e${Date.now().toString(36)}`,
      atMs: Math.min(lastMs + 1000, QUERY_CACHE_LIMITS.maxAtMs),
      kind: 'mount_observer',
      observerId: `Obs${value.events.length + 1}`,
    };
    patch('events', [...value.events, ev]);
  }

  function removeEvent(idx: number) {
    if (value.events.length <= 1) return;
    patch(
      'events',
      value.events.filter((_, i) => i !== idx),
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
          <span className="tab-count num">{value.events.length}</span>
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
                  <span className="label-tech">{tQC(snap.locale, 'param.queryKey')}</span>
                  <input
                    type="text"
                    className="mono"
                    maxLength={QUERY_CACHE_LIMITS.maxKeyLen}
                    value={snap.value.queryKey}
                    onChange={(e) => patch('queryKey', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="label-tech">{tQC(snap.locale, 'param.staleTime')}</span>
                  <input
                    type="number"
                    className="num mono"
                    min={0}
                    max={QUERY_CACHE_LIMITS.maxStaleTimeMs}
                    step={500}
                    disabled={Boolean(snap.value.infiniteStale)}
                    value={snap.value.staleTimeMs}
                    onChange={(e) => patch('staleTimeMs', Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span className="label-tech">{tQC(snap.locale, 'param.gcTime')}</span>
                  <input
                    type="number"
                    className="num mono"
                    min={0}
                    max={QUERY_CACHE_LIMITS.maxGcTimeMs}
                    step={500}
                    value={snap.value.gcTimeMs}
                    onChange={(e) => patch('gcTimeMs', Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span className="label-prose">{tQC(snap.locale, 'param.latency')}</span>
                  <input
                    type="number"
                    className="num mono"
                    min={50}
                    max={QUERY_CACHE_LIMITS.maxLatencyMs}
                    step={50}
                    value={snap.value.latencyMs}
                    onChange={(e) => patch('latencyMs', Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span className="label-tech">{tQC(snap.locale, 'param.retryCount')}</span>
                  <input
                    type="number"
                    className="num mono"
                    min={0}
                    max={QUERY_CACHE_LIMITS.maxRetryCount}
                    step={1}
                    value={snap.value.retryCount}
                    onChange={(e) => patch('retryCount', Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span className="label-prose">{tQC(snap.locale, 'param.failFirstN')}</span>
                  <input
                    type="number"
                    className="num mono"
                    min={0}
                    max={QUERY_CACHE_LIMITS.maxRetryCount + 1}
                    step={1}
                    value={snap.value.failFirstNAttempts}
                    onChange={(e) => patch('failFirstNAttempts', Number(e.target.value))}
                  />
                </label>
                <label className="field">
                  <span className="label-prose">{tQC(snap.locale, 'param.failFromAttempt')}</span>
                  <input
                    type="number"
                    className="num mono"
                    min={1}
                    max={QUERY_CACHE_LIMITS.maxRetryCount + 2}
                    step={1}
                    value={snap.value.failFromAttempt ?? 1}
                    onChange={(e) => patch('failFromAttempt', Number(e.target.value))}
                  />
                </label>
              </div>

              <div className="toggle-list">
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(snap.value.infiniteStale)}
                    onChange={(e) => patch('infiniteStale', e.target.checked)}
                  />
                  <span className="label-tech">{tQC(snap.locale, 'param.infiniteStale')}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={snap.value.refetchOnMount}
                    onChange={(e) => patch('refetchOnMount', e.target.checked)}
                  />
                  <span className="label-tech">{tQC(snap.locale, 'param.refetchOnMount')}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={snap.value.refetchOnWindowFocus}
                    onChange={(e) => patch('refetchOnWindowFocus', e.target.checked)}
                  />
                  <span className="label-tech">{tQC(snap.locale, 'param.refetchOnWindowFocus')}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={snap.value.refetchOnReconnect ?? true}
                    onChange={(e) => patch('refetchOnReconnect', e.target.checked)}
                  />
                  <span className="label-tech">{tQC(snap.locale, 'param.refetchOnReconnect')}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(snap.value.abortOnUnmount)}
                    onChange={(e) => patch('abortOnUnmount', e.target.checked)}
                  />
                  <span className="label-tech">{tQC(snap.locale, 'param.abortOnUnmount')}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(snap.value.skipRetryOn4xx)}
                    onChange={(e) => patch('skipRetryOn4xx', e.target.checked)}
                  />
                  <span className="label-tech">{tQC(snap.locale, 'param.skipRetryOn4xx')}</span>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(snap.value.placeholderPrevData)}
                    onChange={(e) => patch('placeholderPrevData', e.target.checked)}
                  />
                  <span className="label-tech">{tQC(snap.locale, 'param.placeholderPrevData')}</span>
                </label>
              </div>
            </div>
          ) : (
            <div className="tab-panel">
              <div className="event-list">
                {snap.value.events.map((ev, idx) => (
                  <div key={ev.id} className="event-row">
                    <input
                      type="number"
                      className="mono num ev-time"
                      aria-label={tQC(snap.locale, 'event.timeMs')}
                      min={0}
                      max={QUERY_CACHE_LIMITS.maxAtMs}
                      step={100}
                      value={ev.atMs}
                      onChange={(e) => updateEvent(idx, { atMs: Number(e.target.value) })}
                    />
                    <select
                      className="ev-kind"
                      value={ev.kind}
                      onChange={(e) => {
                        const kind = e.target.value as QueryEventKind;
                        updateEvent(
                          idx,
                          kind === 'mount_observer' || kind === 'unmount_observer'
                            ? { kind, observerId: ev.observerId ?? 'ObserverA', targetKey: undefined }
                            : kind === 'switch_key'
                              ? { kind, observerId: undefined, targetKey: ev.targetKey ?? '["items", 2]' }
                              : { kind, observerId: undefined, targetKey: undefined },
                        );
                      }}
                    >
                      {EVENT_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {tQC(snap.locale, `event.${k}`)}
                        </option>
                      ))}
                    </select>
                    {(ev.kind === 'mount_observer' || ev.kind === 'unmount_observer') && (
                      <input
                        type="text"
                        className="mono ev-obs"
                        aria-label={tQC(snap.locale, 'event.observer')}
                        maxLength={QUERY_CACHE_LIMITS.maxObserverIdLen}
                        value={ev.observerId ?? ''}
                        onChange={(e) => updateEvent(idx, { observerId: e.target.value })}
                      />
                    )}
                    {ev.kind === 'switch_key' && (
                      <input
                        type="text"
                        className="mono ev-obs"
                        aria-label={tQC(snap.locale, 'param.queryKey')}
                        maxLength={QUERY_CACHE_LIMITS.maxKeyLen}
                        value={ev.targetKey ?? ''}
                        onChange={(e) => updateEvent(idx, { targetKey: e.target.value })}
                      />
                    )}
                    <button
                      type="button"
                      className="ev-remove"
                      disabled={snap.value.events.length <= 1}
                      aria-label={tShell(snap.locale, 'removeEvent')}
                      onClick={() => removeEvent(idx)}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="add-event-btn"
                disabled={snap.value.events.length >= QUERY_CACHE_LIMITS.maxEvents}
                onClick={addEvent}
              >
                + {tShell(snap.locale, 'addEvent')}
              </button>
            </div>
          )
        }
      </PresenceSwap>

      {errorKey && (
        <p className="inline-error" role="alert">
          {tQC(locale, errorKey as Parameters<typeof tQC>[1])}
        </p>
      )}
    </div>
  );
}
