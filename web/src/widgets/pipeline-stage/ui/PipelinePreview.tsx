import type { Locale, PipelineState, TraceStep } from '@shared/lib';
import { BrowserPreviewFrame, ComparisonBarCard } from '@shared/ui';

interface PipelinePreviewProps {
  kind: 'async-races' | 'memory-workers';
  locale: Locale;
  scenario: string;
  enabled: boolean;
  trace: { steps: TraceStep<PipelineState>[] };
  ghostTrace?: { steps: TraceStep<PipelineState>[] };
  cursor: number;
  playheadMs: number;
}

function metricValue(step: TraceStep<PipelineState>, key: string): number {
  const m = step.state.metrics.find((x) => x.key === key);
  return typeof m?.value === 'number' ? m.value : Number(m?.value ?? 0) || 0;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function PipelinePreview({
  kind,
  locale,
  scenario,
  enabled,
  trace,
  ghostTrace,
  cursor,
  playheadMs,
}: PipelinePreviewProps) {
  const activeEndMs = Math.max(1, trace.steps[trace.steps.length - 1]?.atMs ?? 1);
  const ghostEndMs = ghostTrace?.steps[ghostTrace.steps.length - 1]?.atMs ?? 0;
  const p = clamp01(playheadMs / activeEndMs);
  const step = trace.steps[Math.min(cursor, trace.steps.length - 1)];
  const deltaMs = ghostTrace ? activeEndMs - ghostEndMs : 0;
  const en = locale === 'en';

  if (kind === 'async-races') {
    const reqs = metricValue(step, 'Requests');
    const dropped = metricValue(step, 'Dropped');
    const stale = metricValue(step, 'Stale hits');
    const isBug = stale > 0 || (!enabled && p >= 0.65 && Boolean(step.state.preview?.isBugWhenOff));

    const renderAsyncScene = () => {
      if (scenario === 'search_race' || scenario === 'abort_controller' || scenario === 'ignore_flag') {
        const req1Pct = scenario === 'abort_controller' && enabled ? Math.min(35, p * 100) : clamp01(p * 1.1) * 100;
        const req2Pct = clamp01((p - 0.15) / 0.45) * 100;
        const overwritten = !enabled && p >= 0.78;
        return (
          <div className="pv-stack">
            <div className="pl-input mono">
              <span className="muted-line">{en ? 'Search:' : 'Поиск:'}</span>
              <strong>"react"</strong>
              <span className={`tag ${enabled ? 'tag-fresh' : 'tag-stale'} mono`}>
                {enabled ? (scenario === 'abort_controller' ? 'AbortSignal' : 'latest guard') : 'no guard'}
              </span>
            </div>
            <div className="pv-lanes">
              <div className="pv-lane-row mono">
                <span>#1 "re"</span>
                <div className="pv-bar-track">
                  <div className={`pv-bar-fill ${enabled ? 'is-muted' : 'is-warn'}`} style={{ width: `${req1Pct}%` }} />
                </div>
                <span className={enabled ? 'is-ok' : 'is-error'}>
                  {enabled ? (scenario === 'abort_controller' ? 'aborted' : 'dropped') : overwritten ? 'OVERWROTE' : 'slow'}
                </span>
              </div>
              <div className="pv-lane-row mono">
                <span>#2 "react"</span>
                <div className="pv-bar-track">
                  <div className="pv-bar-fill is-ok" style={{ width: `${req2Pct}%` }} />
                </div>
                <span className="is-ok">{req2Pct >= 100 ? 'fresh' : 'active'}</span>
              </div>
            </div>
            <div className={`pl-result-card ${overwritten ? 'is-error' : 'is-ok'}`}>
              <div className="mono pl-result-title">
                {overwritten
                  ? en ? 'UI shows: results for "re" (STALE BUG)' : 'На экране: результаты "re" (УСТАРЕЛО)'
                  : p < 0.25
                    ? en ? 'Waiting for responses...' : 'Ожидание ответов...'
                    : en ? 'UI shows: results for "react"' : 'На экране: результаты "react"'}
              </div>
            </div>
          </div>
        );
      }

      if (scenario === 'debounce') {
        const keys = ['r', 'e', 'a', 'c', 't'];
        return (
          <div className="pv-stack">
            <div className="pv-key-row">
              {keys.map((k, i) => {
                const hit = p >= i * 0.12;
                return (
                  <div key={k} className={`pv-key-cap mono ${hit ? 'is-hit' : ''}`}>
                    <span>{k}</span>
                    {!enabled && hit && <i className="pv-dot is-error" />}
                  </div>
                );
              })}
            </div>
            <div className="pv-lane-row mono">
              <span>{enabled ? 'timer 300ms' : 'no debounce'}</span>
              <div className="pv-bar-track">
                <div className={`pv-bar-fill ${enabled ? 'is-ok' : 'is-error'}`} style={{ width: `${p * 100}%` }} />
              </div>
              <span className={enabled ? 'is-ok' : 'is-error'}>{enabled ? '1 GET' : '5 GETs'}</span>
            </div>
            <div className="muted-line mono">
              {enabled
                ? en ? 'Keystrokes reset the timer; only "react" hits the API.' : 'Клавиши сбрасывают таймер: в сеть уходит только "react".'
                : en ? 'Every single keystroke triggers a separate request.' : 'Каждая клавиша отправляет отдельный запрос.'}
            </div>
          </div>
        );
      }

      if (scenario === 'throttle') {
        const ticks = Array.from({ length: 12 }, (_, i) => i);
        return (
          <div className="pv-stack">
            <div className="mono pv-sublabel">{en ? 'Scroll events (12 bursts)' : 'События scroll (12 тиков)'}</div>
            <div className="pv-tick-strip">
              {ticks.map((i) => {
                const seen = p >= (i + 1) / 14;
                const ran = seen && (!enabled || i % 5 === 0);
                return <span key={i} className={`pv-tick ${ran ? (enabled ? 'is-ok' : 'is-error') : seen ? 'is-skip' : ''}`} />;
              })}
            </div>
            <div className="mono pv-sublabel">
              {enabled
                ? en ? 'Throttled: 3 smooth handler calls (green).' : 'Throttle: 3 плавных вызова (зелёные).'
                : en ? 'Unthrottled: all 12 calls hit main thread (red).' : 'Без throttle: все 12 вызовов грузят поток.'}
            </div>
          </div>
        );
      }

      if (scenario === 'double_submit') {
        const clicked1 = p >= 0.15;
        const clicked2 = p >= 0.4;
        return (
          <div className="pv-stack pv-center">
            <button type="button" disabled={enabled && clicked1} className={`pv-pay-btn mono ${enabled && clicked1 ? 'is-locked' : !enabled && clicked2 ? 'is-dup' : ''}`}>
              {enabled && clicked1
                ? en ? 'Processing... (locked)' : 'Оплата... (заблокировано)'
                : en ? 'Pay $49' : 'Оплатить $49'}
            </button>
            <div className="pv-charge-row mono">
              <span className={`tag ${clicked1 ? 'tag-fresh' : 'tag-idle'}`}>POST #1 {clicked1 ? 'sent' : 'wait'}</span>
              <span className={`tag ${clicked2 ? (enabled ? 'tag-fresh' : 'tag-error') : 'tag-idle'}`}>
                POST #2 {clicked2 ? (enabled ? 'blocked (idempotent)' : 'CHARGED TWICE!') : 'wait'}
              </span>
            </div>
          </div>
        );
      }

      if (scenario === 'promise_all' || scenario === 'promise_all_settled') {
        const settled = scenario === 'promise_all_settled';
        const failFast = !settled || !enabled;
        const bFailed = p >= 0.42;
        const allOk = scenario === 'promise_all' && enabled;
        return (
          <div className="pv-stack">
            <div className="pv-lanes">
              <div className="pv-lane-row mono">
                <span>GET /user</span>
                <div className="pv-bar-track">
                  <div className={`pv-bar-fill ${!allOk && failFast && bFailed ? 'is-muted' : 'is-ok'}`} style={{ width: `${clamp01(p * 1.15) * 100}%` }} />
                </div>
                <span className="is-ok">{!allOk && failFast && bFailed ? 'lost' : '200'}</span>
              </div>
              <div className="pv-lane-row mono">
                <span>GET /reco</span>
                <div className="pv-bar-track">
                  <div className={`pv-bar-fill ${allOk ? 'is-ok' : bFailed ? 'is-error' : 'is-info'}`} style={{ width: `${Math.min(allOk ? 100 : 48, p * 105)}%` }} />
                </div>
                <span className={allOk ? 'is-ok' : 'is-error'}>{allOk ? '200' : bFailed ? '500' : '...'}</span>
              </div>
              <div className="pv-lane-row mono">
                <span>GET /menu</span>
                <div className="pv-bar-track">
                  <div className={`pv-bar-fill ${!allOk && failFast && bFailed ? 'is-muted' : 'is-ok'}`} style={{ width: `${clamp01(p * 1.05) * 100}%` }} />
                </div>
                <span className="is-ok">{!allOk && failFast && bFailed ? 'lost' : '200'}</span>
              </div>
            </div>
            <div className={`pl-result-card ${allOk || (settled && enabled) ? 'is-ok' : 'is-error'}`}>
              <span className="mono pl-result-title">
                {allOk
                  ? en ? '3/3 fulfilled: full page ready' : '3/3 успешно: страница готова'
                  : settled && enabled
                    ? en ? 'allSettled: 2/3 widgets shown, fallback only for /reco' : 'allSettled: показаны 2/3 виджетов, fallback только для /reco'
                    : en ? 'Promise.all rejected: whole screen lost' : 'Promise.all упал: данные /user и /menu потеряны'}
              </span>
            </div>
          </div>
        );
      }

      if (scenario === 'promise_race_timeout') {
        const timedOut = enabled && p >= 0.45;
        return (
          <div className="pv-stack">
            <div className="pv-lanes">
              <div className="pv-lane-row mono">
                <span>slow API</span>
                <div className="pv-bar-track">
                  <div className={`pv-bar-fill ${timedOut ? 'is-muted' : 'is-error'}`} style={{ width: `${timedOut ? 42 : p * 100}%` }} />
                </div>
                <span>{timedOut ? 'aborted' : '180 ms'}</span>
              </div>
              <div className="pv-lane-row mono">
                <span>timeout</span>
                <div className="pv-bar-track">
                  <div className={`pv-bar-fill ${enabled ? 'is-warn' : 'is-muted'}`} style={{ width: `${enabled ? Math.min(100, p * 220) : 0}%` }} />
                </div>
                <span>{enabled ? '40 ms' : 'none'}</span>
              </div>
            </div>
            <div className={`pl-result-card ${enabled ? 'is-ok' : 'is-error'}`}>
              <span className="mono pl-result-title">
                {enabled
                  ? en ? 'Exited spinner cleanly at 40 ms' : 'Выход из спиннера на 40 ms с кнопкой Retry'
                  : en ? 'UI stuck spinning for 180 ms' : 'Бесконечный спиннер до 180 ms'}
              </span>
            </div>
          </div>
        );
      }

      if (scenario === 'concurrency_pool') {
        const count = enabled ? 6 : 12;
        return (
          <div className="pv-stack">
            <div className="mono pv-sublabel">
              {enabled ? (en ? 'Pool limit: 3 concurrent slots' : 'Пул: максимум 3 слота одновременно') : (en ? 'Unbounded burst: 12 requests (HTTP 429)' : 'Шквал: 12 запросов сразу (HTTP 429)')}
            </div>
            <div className="pv-pool-grid">
              {Array.from({ length: count }, (_, i) => {
                const wave = enabled ? Math.floor(i / 3) * 0.45 : 0;
                const fill = clamp01((p - wave) / 0.45) * 100;
                const hit429 = !enabled && i >= 6 && p >= 0.45;
                return (
                  <div key={i} className={`pv-slot ${hit429 ? 'is-error' : fill >= 100 ? 'is-ok' : ''}`}>
                    <span className="mono">#{i + 1}</span>
                    <div className="pv-slot-bar">
                      <div className={`pv-bar-fill ${hit429 ? 'is-error' : 'is-ok'}`} style={{ width: `${fill}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      if (scenario === 'short_polling') {
        const hidden = p >= 0.45;
        return (
          <div className="pv-stack">
            <div className="pv-tab-strip mono">
              <span className={`pv-mini-tab ${!hidden ? 'is-active' : ''}`}>App tab {hidden ? '(hidden)' : '(visible)'}</span>
              <span className={`pv-mini-tab ${hidden ? 'is-active' : ''}`}>{hidden ? 'Other tab (active)' : 'Other tab'}</span>
            </div>
            <div className={`pl-result-card ${enabled || !hidden ? 'is-ok' : 'is-error'}`}>
              <span className="mono pl-result-title">
                {!hidden
                  ? en ? 'Tab visible: polling active' : 'Вкладка открыта: опрос активен'
                  : enabled
                    ? en ? 'Tab hidden: timer paused (0 wasted GETs)' : 'Вкладка скрыта: таймер на паузе (0 лишних GET)'
                    : en ? 'Tab hidden: still hammering API!' : 'Вкладка скрыта: клиент продолжает долбить API'}
              </span>
            </div>
          </div>
        );
      }

      if (scenario === 'realtime_compare') {
        return (
          <div className="pv-stack">
            <div className="pv-lanes">
              <div className="pv-lane-row mono">
                <span>{enabled ? 'SSE / WS' : 'Poll #1'}</span>
                <div className="pv-bar-track">
                  <div className={`pv-bar-fill ${enabled ? 'is-ok' : 'is-warn'}`} style={{ width: `${clamp01(enabled ? p : p * 3) * 100}%` }} />
                </div>
                <span>{enabled ? '1 conn' : 'reopen'}</span>
              </div>
              {!enabled && (
                <>
                  <div className="pv-lane-row mono">
                    <span>Poll #2</span>
                    <div className="pv-bar-track">
                      <div className="pv-bar-fill is-warn" style={{ width: `${clamp01((p - 0.33) * 3) * 100}%` }} />
                    </div>
                    <span>reopen</span>
                  </div>
                  <div className="pv-lane-row mono">
                    <span>Poll #3</span>
                    <div className="pv-bar-track">
                      <div className="pv-bar-fill is-error" style={{ width: `${clamp01((p - 0.66) * 3) * 100}%` }} />
                    </div>
                    <span>80 ms</span>
                  </div>
                </>
              )}
            </div>
            <div className="muted-line mono">
              {enabled
                ? en ? '3 push events delivered over 1 persistent stream (20 ms).' : '3 push-события доставлены по 1 постоянному каналу (20 ms).'
                : en ? 'Long polling pays full HTTP headers on every reconnect.' : 'Long Polling платит полные HTTP-заголовки на каждое событие.'}
            </div>
          </div>
        );
      }

      const langIdx = en ? 1 : 0;
      const card = step.state.preview?.card;
      if (card) {
        return (
          <ComparisonBarCard
            variant="lane"
            ok={enabled}
            progressPct={p * 100}
            barLabel={card.bar}
            badge={enabled ? card.onBadge[langIdx] : card.offBadge[langIdx]}
            message={enabled ? card.onMsg[langIdx] : card.offMsg[langIdx]}
          />
        );
      }

      return (
        <div className="pv-stack">
          <div className={`pl-result-card ${isBug ? 'is-error' : 'is-ok'}`}>
            <span className="mono pl-result-title">
              {en ? 'Ready. Press Play to inspect steps.' : 'Готово. Нажмите Пуск для просмотра шагов.'}
            </span>
          </div>
        </div>
      );
    };

    return (
      <BrowserPreviewFrame
        url={`https://app.example.com/${scenario.replace(/_/g, '-')}`}
        statusText={isBug ? (en ? 'Race / bug' : 'Гонка / баг') : p >= 1 ? 'OK' : `${Math.round(playheadMs)} ms`}
        statusTone={isBug ? 'error' : p >= 1 ? 'ok' : 'info'}
        loadingProgress={p * 100}
        devtools={
          <div className="pv-devtools-bar mono num">
            <span>Req: <strong>{reqs}</strong></span>
            <span>Dropped: <strong>{dropped}</strong></span>
            <span>Stale: <strong>{stale}</strong></span>
            <span><strong>{Math.round(playheadMs)}</strong> / {activeEndMs} ms</span>
            {ghostTrace && deltaMs !== 0 && (
              <span className={`delta-pill ${deltaMs < 0 ? 'is-saved' : 'is-slower'}`}>
                {deltaMs < 0 ? deltaMs : `+${deltaMs}`} ms
              </span>
            )}
          </div>
        }
      >
        <div className="pl-preview">{renderAsyncScene()}</div>
      </BrowserPreviewFrame>
    );
  }

  // memory-workers
  const mb = metricValue(step, 'RAM MB');
  const leaks = metricValue(step, 'Leaks');
  const blocks = metricValue(step, 'UI blocks');
  const bad = leaks > 0 || blocks > 0;
  const ramPct = Math.min(100, Math.max(4, Math.round((mb / 100) * 100)));

  const renderMemoryScene = () => {
    if (scenario === 'mark_sweep') {
      const swept = enabled && p >= 0.7;
      return (
        <svg className="mw-gc-svg" viewBox="0 0 360 150" role="img" aria-label="GC mark and sweep">
          <rect x="16" y="48" width="84" height="50" rx="8" className="mw-box is-root" />
          <text x="58" y="70" textAnchor="middle" className="el-node-title">GC ROOTS</text>
          <text x="58" y="86" textAnchor="middle" className="el-node-mini">window</text>
          <line x1="100" y1="73" x2="152" y2="73" className={enabled ? 'mw-link is-cut' : 'mw-link is-live'} />
          <rect x="156" y="42" width="110" height="62" rx="8" className={`mw-box ${swept ? 'is-swept' : enabled ? 'is-free' : 'is-leak'}`} />
          <text x="211" y="68" textAnchor="middle" className="el-node-title">cache (24 MB)</text>
          <text x="211" y="88" textAnchor="middle" className="el-node-mini">
            {swept ? 'SWEPT (0 MB)' : enabled ? 'unreachable' : 'PINNED'}
          </text>
        </svg>
      );
    }

    const heap = step.state.preview?.heap;
    if (heap) {
      const items = enabled ? 1 : 3;
      return (
        <div className="pv-stack">
          <div className="pl-ram-card">
            <div className="mono pl-ram-head">
              <span>{en ? 'Retained heap objects' : 'Удерживаемые объекты в Heap'}</span>
              <strong className={bad ? 'is-error' : 'is-ok'}>{mb} MB</strong>
            </div>
            <div className="pl-ram-track">
              <div className={`pl-ram-fill ${bad ? 'is-error' : 'is-ok'}`} style={{ width: `${mb > 0 ? ramPct : 6}%` }} />
            </div>
          </div>
          <div className="pv-charge-row mono">
            {Array.from({ length: items }, (_, i) => (
              <span key={i} className={`tag ${enabled ? 'tag-fresh' : 'tag-error'}`}>
                {enabled
                  ? heap.okLabel
                  : `${heap.badPrefix}${(i + 1) * (heap.badStep ?? 1)}${heap.badSuffix ?? ''}`}
              </span>
            ))}
          </div>
        </div>
      );
    }

    if (scenario === 'web_worker' || scenario === 'localstorage_block' || scenario === 'indexeddb_async') {
      const blocked = !enabled;
      const dotX = blocked ? 48 : p * 92;
      return (
        <div className="pv-stack">
          <div className={`el-fps-box el-fps-compact ${blocked ? 'is-blocked' : ''}`}>
            <div className="el-fps-head mono">
              <span>Main Thread {blocked ? '(BLOCKED)' : '(60 FPS)'}</span>
              <span className={blocked ? 'is-error' : 'is-ok'}>{blocked ? 'FROZEN' : 'free'}</span>
            </div>
            <div className="el-heartbeat-track">
              <div className={`el-heartbeat-dot ${blocked ? 'is-frozen' : ''}`} style={{ left: `calc(${dotX}% - 6px)` }} />
            </div>
          </div>
          <div className="pv-lane-row mono">
            <span>{scenario === 'web_worker' ? 'Worker' : 'Storage'}</span>
            <div className="pv-bar-track">
              <div className={`pv-bar-fill ${blocked ? 'is-error' : 'is-ok'}`} style={{ width: `${p * 100}%` }} />
            </div>
            <span className={blocked ? 'is-error' : 'is-ok'}>
              {scenario === 'indexeddb_async' && !enabled ? 'QuotaErr' : `${activeEndMs} ms`}
            </span>
          </div>
        </div>
      );
    }

    if (scenario === 'structured_clone' || scenario === 'transferable') {
      const zeroCopy = scenario === 'transferable' && enabled;
      const compact = scenario === 'structured_clone' && enabled;
      return (
        <div className="pv-stack">
          <div className="pv-transfer-row mono">
            <div className="pv-thread-box">
              <strong>Main Thread</strong>
              <span>{zeroCopy ? '0 B (detached)' : compact ? '200 KB' : '50 MB'}</span>
            </div>
            <div className={`pv-transfer-arrow ${zeroCopy || compact ? 'is-ok' : 'is-error'}`}>
              {zeroCopy ? 'pointer ->' : compact ? 'tiny copy ->' : 'clone 50MB ->'}
            </div>
            <div className="pv-thread-box">
              <strong>Worker</strong>
              <span>{zeroCopy ? '50 MB (owned)' : compact ? '200 KB' : '50 MB (copy)'}</span>
            </div>
          </div>
          <div className={`pl-result-card ${zeroCopy || compact ? 'is-ok' : 'is-error'}`}>
            <span className="mono pl-result-title">
              {zeroCopy ? 'Total RAM: 50 MB (1 ms zero-copy)' : compact ? 'Total RAM: <1 MB (4 ms)' : 'Total RAM: 100 MB (48 ms spike)'}
            </span>
          </div>
        </div>
      );
    }

    if (scenario === 'broadcast_channel') {
      const synced = enabled && p >= 0.4;
      return (
        <div className="pv-transfer-row mono">
          <div className="pv-thread-box">
            <strong>Tab A</strong>
            <span className="tag tag-fresh">LOGOUT</span>
          </div>
          <div className={`pv-transfer-arrow ${enabled ? 'is-ok' : 'is-error'}`}>
            {enabled ? 'Broadcast ->' : 'no channel'}
          </div>
          <div className="pv-thread-box">
            <strong>Tab B</strong>
            <span className={`tag ${synced ? 'tag-fresh' : 'tag-error'}`}>
              {synced ? 'LOGOUT (3 ms)' : 'stale session'}
            </span>
          </div>
        </div>
      );
    }

    if (scenario === 'sw_strategy' || scenario === 'sw_lifecycle') {
      return (
        <div className="pv-stack">
          <div className="pv-sw-steps mono">
            <span className="tag tag-fresh">install</span>
            <span className={`tag ${!enabled && scenario === 'sw_lifecycle' ? 'tag-stale' : 'tag-fresh'}`}>
              {scenario === 'sw_lifecycle' ? (enabled ? 'skipWaiting' : 'waiting (stuck)') : 'offline'}
            </span>
            <span className={`tag ${enabled ? 'tag-fresh' : 'tag-error'}`}>
              {scenario === 'sw_lifecycle'
                ? enabled ? 'SW v2 active' : 'serving v1'
                : enabled ? 'Cache hit 4ms' : 'ERR_OFFLINE'}
            </span>
          </div>
          <div className={`pl-result-card ${enabled ? 'is-ok' : 'is-error'}`}>
            <span className="mono pl-result-title">
              {scenario === 'sw_lifecycle'
                ? enabled ? 'All tabs switched to SW v2' : 'Close all old tabs to activate v2'
                : enabled ? 'App shell loaded from Cache Storage offline' : 'Network failed with no cache fallback'}
            </span>
          </div>
        </div>
      );
    }

    const langIdx = en ? 1 : 0;
    const mCard = step.state.preview?.card;
    if (mCard) {
      return (
        <ComparisonBarCard
          variant="lane"
          ok={!bad}
          progressPct={p * 100}
          barLabel={mCard.bar}
          badge={enabled ? mCard.onBadge[langIdx] : mCard.offBadge[langIdx]}
          message={enabled ? mCard.onMsg[langIdx] : mCard.offMsg[langIdx]}
        />
      );
    }

    return (
      <div className="pv-stack">
        <div className={`pl-result-card ${bad ? 'is-error' : 'is-ok'}`}>
          <span className="mono pl-result-title">
            {en ? 'Ready. Press Play to inspect steps.' : 'Готово. Нажмите Пуск для просмотра шагов.'}
          </span>
        </div>
      </div>
    );
  };

  return (
    <BrowserPreviewFrame
      url={`https://app.example.com/perf/${scenario.replace(/_/g, '-')}`}
      statusText={bad ? (blocks > 0 ? 'UI blocked' : 'Leak') : p >= 1 ? 'Healthy' : `${Math.round(playheadMs)} ms`}
      statusTone={bad ? 'error' : p >= 1 ? 'ok' : 'info'}
      loadingProgress={p * 100}
      devtools={
        <div className="pv-devtools-bar mono num">
          <span>RAM: <strong>{mb} MB</strong></span>
          <span>Leaks: <strong>{leaks}</strong></span>
          <span>Blocks: <strong>{blocks}</strong></span>
          <span><strong>{Math.round(playheadMs)}</strong> / {activeEndMs} ms</span>
          {ghostTrace && deltaMs !== 0 && (
            <span className={`delta-pill ${deltaMs < 0 ? 'is-saved' : 'is-slower'}`}>
              {deltaMs < 0 ? deltaMs : `+${deltaMs}`} ms
            </span>
          )}
        </div>
      }
    >
      <div className="pl-preview">{renderMemoryScene()}</div>
    </BrowserPreviewFrame>
  );
}
