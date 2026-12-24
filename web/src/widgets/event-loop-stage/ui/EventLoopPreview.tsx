import { useEffect, useRef } from 'react';
import { tEL, type EventLoopState } from '@entities/event-loop';
import type { I18nTextRef, Locale, TraceStep } from '@shared/lib';
import { BrowserPreviewFrame } from '@shared/ui';

interface EventLoopPreviewProps {
  locale: Locale;
  steps: TraceStep<EventLoopState>[];
  cursor: number;
  playheadMs: number;
  maxStepMs: number;
  translate: (locale: Locale, ref: I18nTextRef) => string;
}

export function EventLoopPreview({
  locale,
  steps,
  cursor,
  playheadMs,
  maxStepMs,
  translate,
}: EventLoopPreviewProps) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const step = steps[Math.min(cursor, steps.length - 1)];
  const state = step.state;
  const blocked = state.render.status === 'jank' || state.render.status === 'starved';
  const progressPct = maxStepMs > 0 ? Math.max(0, Math.min(100, (playheadMs / maxStepMs) * 100)) : 0;
  const logs = steps.slice(0, cursor + 1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const statusTone = blocked
    ? 'error'
    : state.render.status === 'painted'
      ? 'ok'
      : state.callStack.length > 0
        ? 'info'
        : 'idle';
  const statusText = blocked
    ? state.render.status === 'starved' ? 'Starved' : 'Jank'
    : state.backgroundTab
      ? 'bg 1000ms'
      : `Frame #${state.render.frame}`;

  const dotX = blocked ? 50 : ((playheadMs / Math.max(1, maxStepMs)) * 100) % 100;
  const kind = step.trigger.kind;
  const toApi = kind === 'async_split';
  const toMicro = kind.includes('micro') && kind.includes('enqueue');
  const toMacro = kind.includes('enqueue') && !toMicro;
  const fromMicro = kind === 'micro_run' || (kind.includes('micro') && !kind.includes('enqueue'));
  const fromMacro = kind === 'macro_run' || (kind.includes('macro') && !kind.includes('enqueue'));
  const toRender = kind === 'render_paint' || kind === 'raf_run';
  const loopAngle = blocked ? 0 : (playheadMs * 1.4) % 360;
  const topFrame = state.callStack[state.callStack.length - 1]?.label ?? 'idle';
  const topApi = state.webApis[0] ? `${state.webApis[0].label}` : 'empty';
  const topMicro = state.microQueue[0]?.label ?? '';
  const topMacro = state.macroQueue[0]?.label ?? '';

  return (
    <BrowserPreviewFrame
      url="https://app.example.com/event-loop"
      statusText={statusText}
      statusTone={statusTone}
      loadingProgress={progressPct}
      devtools={
        <div className="pv-devtools-bar mono num">
          <span>Sync: <strong>{state.counters.syncRuns}</strong></span>
          <span>Micro: <strong>{state.counters.microRuns}</strong></span>
          <span>Macro: <strong>{state.counters.macroRuns}</strong></span>
          <span>Render: <strong>{state.counters.renders}</strong></span>
          <span>{tEL(locale, 'viz.dropped')}: <strong>{state.counters.droppedFrames}</strong></span>
          <span><strong>{Math.round(playheadMs)}</strong> / {maxStepMs} ms</span>
        </div>
      }
    >
      <div className="el-preview">
        <div className="el-pv-page">
          <div className={`el-fps-box el-fps-compact ${blocked ? 'is-blocked' : ''}`}>
            <div className="el-fps-head mono">
              <span>{blocked ? (locale === 'en' ? 'UI blocked' : 'UI заблокирован') : '60 FPS'}</span>
              <span className={blocked ? 'is-error' : 'is-ok'}>
                {blocked ? 'FROZEN' : `${state.render.frameBudgetMs} ms`}
              </span>
            </div>
            <div className="el-heartbeat-track">
              <div
                className={`el-heartbeat-dot ${blocked ? 'is-frozen' : ''}`}
                style={{ left: `calc(${dotX}% - 6px)` }}
              />
            </div>
          </div>

          <svg className="el-graph" viewBox="8 8 364 220" role="img" aria-label="Event Loop diagram">
            <defs>
              <marker id="el-arr-muted" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--border-strong)" />
              </marker>
              <marker id="el-arr-net" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--color-network)" />
              </marker>
              <marker id="el-arr-ok" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--color-fresh)" />
              </marker>
              <marker id="el-arr-warn" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--color-stale)" />
              </marker>
              <marker id="el-arr-gc" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--color-gc)" />
              </marker>
            </defs>

            {/* Edges */}
            <path d="M 132 52 L 246 52" className={toApi ? 'el-edge is-net' : 'el-edge'} markerEnd={toApi ? 'url(#el-arr-net)' : 'url(#el-arr-muted)'} />
            <path d="M 308 100 L 308 138" className={toMicro ? 'el-edge is-ok' : 'el-edge'} markerEnd={toMicro ? 'url(#el-arr-ok)' : 'url(#el-arr-muted)'} />
            <path d="M 250 86 Q 192 98 132 145" className={toMacro ? 'el-edge is-warn' : 'el-edge'} markerEnd={toMacro ? 'url(#el-arr-warn)' : 'url(#el-arr-muted)'} />
            <path d="M 248 163 Q 220 158 210 143" className={fromMicro ? 'el-edge is-ok' : 'el-edge'} markerEnd={fromMicro ? 'url(#el-arr-ok)' : 'url(#el-arr-muted)'} />
            <path d="M 132 163 Q 160 158 170 143" className={fromMacro ? 'el-edge is-warn' : 'el-edge'} markerEnd={fromMacro ? 'url(#el-arr-warn)' : 'url(#el-arr-muted)'} />
            <path d="M 170 96 Q 148 80 132 74" className={fromMicro || fromMacro ? 'el-edge is-net' : 'el-edge'} markerEnd={fromMicro || fromMacro ? 'url(#el-arr-net)' : 'url(#el-arr-muted)'} />
            <path d="M 190 148 L 190 182" className={toRender ? 'el-edge is-gc' : 'el-edge'} markerEnd={toRender ? 'url(#el-arr-gc)' : 'url(#el-arr-muted)'} />

            {/* Call Stack */}
            <g className={`el-node ${state.callStack.length > 0 ? 'is-net' : ''}`}>
              <rect x="14" y="14" width="116" height="84" rx="8" />
              <text x="24" y="33" className="el-node-title">CALL STACK</text>
              <text x="120" y="33" textAnchor="end" className="el-node-count">{state.callStack.length}</text>
              <line x1="14" y1="42" x2="130" y2="42" className="el-node-sep" />
              <text x="72" y="66" textAnchor="middle" className="el-node-sub">
                {topFrame.length > 14 ? `${topFrame.slice(0, 13)}…` : topFrame}
              </text>
            </g>

            {/* Web APIs */}
            <g className={`el-node ${state.webApis.length > 0 ? 'is-net' : ''}`}>
              <rect x="250" y="14" width="116" height="84" rx="8" />
              <text x="260" y="33" className="el-node-title">WEB APIs</text>
              <text x="356" y="33" textAnchor="end" className="el-node-count">{state.webApis.length}</text>
              <line x1="250" y1="42" x2="366" y2="42" className="el-node-sep" />
              <text x="308" y="66" textAnchor="middle" className="el-node-sub">
                {topApi.length > 14 ? `${topApi.slice(0, 13)}…` : topApi}
              </text>
            </g>

            {/* Event Loop Rotor */}
            <g className={`el-rotor ${blocked ? 'is-blocked' : ''}`}>
              <circle cx="190" cy="118" r="28" className="el-rotor-bg" />
              <g transform={`rotate(${loopAngle} 190 118)`}>
                <circle cx="190" cy="118" r="24" className="el-rotor-arc" />
                <path d="M 190 90 L 196 95 L 188 99 Z" className="el-rotor-head" />
              </g>
              <text x="190" y="121" textAnchor="middle" className="el-rotor-label">
                {blocked ? 'JANK' : 'LOOP'}
              </text>
            </g>

            {/* Macrotasks */}
            <g className={`el-node ${state.macroQueue.length > 0 || fromMacro ? 'is-warn' : ''}`}>
              <rect x="14" y="142" width="116" height="44" rx="8" />
              <text x="24" y="160" className="el-node-title">MACRO</text>
              <text x="120" y="160" textAnchor="end" className="el-node-count">{state.macroQueue.length}</text>
              <text x="24" y="176" className="el-node-mini">
                {topMacro ? (topMacro.length > 15 ? `${topMacro.slice(0, 14)}…` : topMacro) : 'queue empty'}
              </text>
            </g>

            {/* Microtasks */}
            <g className={`el-node ${state.microQueue.length > 0 || fromMicro ? 'is-ok' : ''}`}>
              <rect x="250" y="142" width="116" height="44" rx="8" />
              <text x="260" y="160" className="el-node-title">MICRO</text>
              <text x="356" y="160" textAnchor="end" className="el-node-count">{state.microQueue.length}</text>
              <text x="260" y="176" className="el-node-mini">
                {topMicro ? (topMicro.length > 15 ? `${topMicro.slice(0, 14)}…` : topMicro) : 'queue empty'}
              </text>
            </g>

            {/* rAF / Render */}
            <g className={`el-node ${blocked ? 'is-err' : toRender || state.rafQueue.length > 0 ? 'is-gc' : ''}`}>
              <rect x="134" y="186" width="112" height="36" rx="8" />
              <text x="144" y="203" className="el-node-title">rAF / RENDER</text>
              <text x="236" y="203" textAnchor="end" className="el-node-count">{state.rafQueue.length}</text>
              <text x="190" y="216" textAnchor="middle" className="el-node-mini">{state.render.status}</text>
            </g>
          </svg>
        </div>

        <div className="el-console">
          <div className="el-console-head mono">Console ({logs.length})</div>
          <div className="el-console-body mono">
            {logs.map((s) => (
              <div
                key={`${s.trigger.id}-${s.index}`}
                className={`el-log-line ${s.index === cursor ? 'is-current' : ''}`}
              >
                <span className="el-log-ts num">{s.atMs}ms</span>
                <span className="el-log-msg">{translate(locale, s.title)}</span>
              </div>
            ))}
            <div ref={endRef} />
          </div>
        </div>
      </div>
    </BrowserPreviewFrame>
  );
}
