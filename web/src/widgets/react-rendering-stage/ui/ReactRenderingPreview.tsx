import { tRR, type ReactRenderingState } from '@entities/react-rendering';
import type { Locale, TraceStep } from '@shared/lib';
import { BrowserPreviewFrame } from '@shared/ui';

interface ReactRenderingPreviewProps {
  locale: Locale;
  steps: TraceStep<ReactRenderingState>[];
  cursor: number;
  playheadMs: number;
  maxStepMs: number;
}

const PHASES = ['trigger', 'render', 'commit', 'paint', 'effect'] as const;

export function ReactRenderingPreview({
  locale,
  steps,
  cursor,
  playheadMs,
  maxStepMs,
}: ReactRenderingPreviewProps) {
  const step = steps[Math.min(cursor, steps.length - 1)];
  const state = step.state;
  const progressPct = maxStepMs > 0 ? Math.max(0, Math.min(100, (playheadMs / maxStepMs) * 100)) : 0;
  const activeLane = state.lastSpan?.lane ?? step.trigger.kind;

  const statusTone = state.paintStatus === 'blocked'
    ? 'error'
    : state.paintStatus === 'painted'
      ? 'ok'
      : state.renderNodes.some((n) => n.status === 'remounted')
        ? 'error'
        : 'info';

  const statusText = state.paintStatus === 'blocked'
    ? locale === 'en' ? 'Paint blocked' : 'Paint заблокирован'
    : state.paintStatus === 'painted'
      ? locale === 'en' ? 'Painted' : 'Отрисовано'
      : state.triggerLabel !== '-'
        ? state.triggerLabel
        : 'idle';

  return (
    <BrowserPreviewFrame
      url="https://app.example.com/react-profiler"
      statusText={statusText}
      statusTone={statusTone}
      loadingProgress={progressPct}
      devtools={
        <div className="pv-devtools-bar mono num">
          <div className="crp-phase-leds">
            {PHASES.map((ph) => (
              <span key={ph} className={`crp-led ${activeLane === ph ? 'is-on' : ''}`}>
                {ph}
              </span>
            ))}
          </div>
          <span>{tRR(locale, 'viz.renders')}: <strong>{state.counters.renders}</strong></span>
          <span>{tRR(locale, 'viz.skipped')}: <strong>{state.counters.skipped}</strong></span>
          <span>{tRR(locale, 'viz.remounts')}: <strong>{state.counters.remounts}</strong></span>
          <span><strong>{Math.round(playheadMs)}</strong> / {maxStepMs} ms</span>
        </div>
      }
    >
      <div className="rr-preview">
        <div className="rr-pv-trigger mono">
          <span className="muted-line">{tRR(locale, 'viz.trigger')}:</span>
          <strong>{state.triggerLabel}</strong>
        </div>

        <div className="rr-tree-frame">
          <div className="rr-tree-label mono">&lt;App /&gt;</div>
          {state.renderNodes.length === 0 ? (
            <div className="rr-tree-empty muted-line">
              {locale === 'en' ? 'Waiting for render trigger...' : 'Ожидание триггера рендера...'}
            </div>
          ) : (
            <div className="rr-node-grid">
              {state.renderNodes.map((node) => (
                <div key={node.id} className={`rr-comp-card is-${node.status}`}>
                  <div className="rr-comp-head">
                    <span className="mono">{node.id.startsWith('<') ? node.id : `<${node.id} />`}</span>
                    <span className={`tag ${node.status === 'skipped' ? 'tag-fresh' : node.status === 'remounted' ? 'tag-error' : node.status === 'stale' || node.status === 'waiting' || node.status === 'interrupted' ? 'tag-stale' : 'tag-fetching'}`}>
                      {node.status}
                    </span>
                  </div>
                  <div className="rr-comp-note">
                    {node.status === 'skipped'
                      ? locale === 'en' ? 'Memoized: render skipped' : 'Мемоизация: рендер пропущен'
                      : node.status === 'remounted'
                        ? locale === 'en' ? 'State lost: full remount' : 'Состояние сброшено: remount'
                        : node.status === 'interrupted'
                          ? node.id.includes('threw')
                            ? locale === 'en' ? 'Threw during render' : 'Ошибка в фазе render'
                            : node.id.includes('Form')
                              ? locale === 'en' ? 'Unmounted from tree' : 'Размонтирован из дерева'
                              : locale === 'en' ? 'Yielded to urgent input' : 'Прерван срочным вводом'
                          : node.status === 'waiting'
                            ? locale === 'en' ? 'Suspended on data' : 'Ожидание данных (Suspense)'
                            : node.status === 'stale'
                              ? state.effectQueue.some((e) => e.includes('count=0'))
                                ? locale === 'en' ? 'Closure reads old value' : 'Замыкание читает старое значение'
                                : locale === 'en' ? 'Shifted DOM state' : 'Смещённое состояние узла'
                              : locale === 'en' ? 'Re-rendered this commit' : 'Перерендерен в этом цикле'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`rr-paint-bar is-${state.paintStatus} mono`}>
          <span>
            {state.paintStatus === 'blocked'
              ? state.effectQueue[0]?.includes('useInsertionEffect')
                ? locale === 'en' ? 'useInsertionEffect injects <style> before Paint' : 'useInsertionEffect вставляет <style> до Paint'
                : locale === 'en' ? 'useLayoutEffect blocked Browser Paint' : 'useLayoutEffect задержал Browser Paint'
              : state.paintStatus === 'painted'
                ? locale === 'en' ? 'Frame painted to screen' : 'Кадр отрисован на экране'
                : state.commitOps.length > 0
                  ? `${locale === 'en' ? 'Commit DOM' : 'Коммит DOM'}: ${state.commitOps[0]}`
                  : locale === 'en' ? 'DOM unchanged' : 'DOM не изменён'}
          </span>
          {state.effectQueue.length > 0 && (
            <span className="rr-eff-badge">{state.effectQueue.length} effect(s)</span>
          )}
        </div>
      </div>
    </BrowserPreviewFrame>
  );
}
