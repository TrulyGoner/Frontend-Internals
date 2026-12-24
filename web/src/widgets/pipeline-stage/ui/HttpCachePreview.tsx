import { useMemo } from 'react';
import type { I18nTextRef, Locale, PipelineState, PipelineTone, TraceStep } from '@shared/lib';
import { BrowserPreviewFrame } from '@shared/ui';

interface HttpCachePreviewProps {
  locale: Locale;
  scenario: string;
  enabled: boolean;
  trace: { steps: TraceStep<PipelineState>[] };
  ghostTrace?: { steps: TraceStep<PipelineState>[] };
  cursor: number;
  playheadMs: number;
  translate: (locale: Locale, ref: I18nTextRef) => string;
}

function toneBar(tone: PipelineTone): string {
  if (tone === 'ok') return 'is-ok';
  if (tone === 'info') return 'is-info';
  if (tone === 'warn') return 'is-warn';
  if (tone === 'error') return 'is-error';
  return 'is-idle';
}

function metricValue(step: TraceStep<PipelineState>, key: string): number {
  const m = step.state.metrics.find((x) => x.key === key);
  return typeof m?.value === 'number' ? m.value : Number(m?.value ?? 0) || 0;
}

function inferStatus(title: string, scenario: string): string {
  if (/504/.test(title)) return '504';
  if (/503/.test(title)) return '503';
  if (/206/.test(title)) return '206';
  if (/103/.test(title)) return '103';
  if (/304/.test(title)) return '304';
  if (/bfcache/i.test(title)) return 'bfcache';
  if (/bypass/i.test(title)) return 'BYPASS';
  if (scenario === 'http3_quic' && /stream/i.test(title)) return 'HTTP/3';
  if (/QUIC/i.test(title)) return 'HTTP/3';
  if (/без OPTIONS|without OPTIONS/i.test(title)) return '200 (cache)';
  if (/OPTIONS/i.test(title)) return 'OPTIONS';
  if (/TLS 1\.3/i.test(title)) return 'TLS 1.3';
  if (/TLS 1\.2/i.test(title)) return 'TLS 1.2';
  if (/DNS|TCP/i.test(title)) return 'HANDSHAKE';
  if (/miss/i.test(title)) return '200 OK';
  if (/hit|immutable|cache/i.test(title)) return '200 (cache)';
  if (/no-store/i.test(title)) return '200 (raw)';
  return '200 OK';
}

export function HttpCachePreview({
  locale,
  scenario,
  enabled,
  trace,
  ghostTrace,
  cursor,
  playheadMs,
  translate,
}: HttpCachePreviewProps) {
  const activeEndMs = Math.max(1, trace.steps[trace.steps.length - 1]?.atMs ?? 1);
  const ghostEndMs = ghostTrace?.steps[ghostTrace.steps.length - 1]?.atMs ?? 0;
  const sharedMaxMs = Math.max(20, activeEndMs, ghostEndMs);
  const loadingPct = Math.max(0, Math.min(100, (playheadMs / activeEndMs) * 100));
  const done = playheadMs >= activeEndMs - 0.1;

  const rows = useMemo(() => {
    let prevKb = 0;
    return trace.steps.slice(1).map((s) => {
      const sp = s.state.lastSpan;
      const start = sp?.startMs ?? 0;
      const end = sp?.endMs ?? s.atMs;
      const curKb = metricValue(s, 'KB');
      const kbDelta = Math.max(0, curKb - prevKb);
      prevKb = curKb;
      const title = translate(locale, s.title);
      return {
        id: `${s.trigger.id}-${s.index}`,
        actor: s.trigger.actor,
        lane: sp?.lane ?? s.trigger.actor,
        title,
        status: inferStatus(title, scenario),
        start,
        end: Math.max(end, start + 1),
        dur: Math.max(0, end - start),
        tone: sp?.tone ?? 'info',
        kb: kbDelta,
      };
    });
  }, [trace.steps, locale, translate, scenario]);

  const currentStep = trace.steps[Math.min(cursor, trace.steps.length - 1)];
  const reqs = metricValue(currentStep, 'Requests');
  const hits = metricValue(currentStep, 'Hits');
  const kb = metricValue(currentStep, 'KB');
  const deltaMs = ghostTrace ? activeEndMs - ghostEndMs : 0;

  const url = currentStep.state.preview?.url ?? 'https://cdn.example.com/resource';
  const statusTone = done ? (hits > 0 || enabled ? 'ok' : 'warn') : 'info';
  const statusText = done
    ? hits > 0
      ? locale === 'en' ? 'Cache / 304' : 'Кэш / 304'
      : locale === 'en' ? 'Loaded' : 'Загружено'
    : `${Math.round(playheadMs)} ms`;

  return (
    <BrowserPreviewFrame
      url={url}
      statusText={statusText}
      statusTone={statusTone}
      loadingProgress={loadingPct}
      devtools={
        <div className="pv-devtools-bar mono num">
          <span>
            {locale === 'en' ? 'Req' : 'Запр'}: <strong>{reqs}</strong>
          </span>
          <span>
            {locale === 'en' ? 'Hits' : 'Хиты'}: <strong>{hits}</strong>
          </span>
          <span>
            {locale === 'en' ? 'Size' : 'Трафик'}: <strong>{kb} KB</strong>
          </span>
          <span>
            {locale === 'en' ? 'Finish' : 'Финиш'}: <strong>{activeEndMs} ms</strong>
          </span>
          {ghostTrace && deltaMs !== 0 && (
            <span className={`delta-pill ${deltaMs < 0 ? 'is-saved' : 'is-slower'}`}>
              {deltaMs < 0 ? deltaMs : `+${deltaMs}`} ms
            </span>
          )}
        </div>
      }
    >
      <div className="hc-preview">
        <div className="hc-page-strip">
          <div className={`hc-asset-card ${done ? (hits > 0 ? 'is-cached' : 'is-loaded') : 'is-loading'}`}>
            <span className="mono hc-asset-name">{url.split('/').pop()}</span>
            {!done ? (
              <div className="hc-skeleton-bar">
                <div className="hc-skeleton-fill" style={{ width: `${loadingPct}%` }} />
              </div>
            ) : (
              <span className={`tag ${hits > 0 ? 'tag-fresh' : 'tag-stale'} mono num`}>
                {hits > 0
                  ? locale === 'en' ? `served · ${activeEndMs} ms` : `готово · ${activeEndMs} ms`
                  : locale === 'en' ? `fetched · ${kb} KB` : `скачано · ${kb} KB`}
              </span>
            )}
          </div>
          <div className="hc-page-hint">
            {done
              ? locale === 'en'
                ? hits > 0
                  ? 'Resource reused without downloading body bytes.'
                  : 'Browser waited for origin response over the network.'
                : enabled
                  ? 'Оптимизация включена.'
                  : 'Оптимизация выключена.'
              : locale === 'en'
                ? 'Request in flight along the waterfall below.'
                : 'Запрос выполняется: прогресс идёт по таблице Network ниже.'}
          </div>
        </div>

        <div className="net-table" role="table" aria-label="Network waterfall">
          <div className="net-head mono" role="row">
            <span>{locale === 'en' ? 'Event / Resource' : 'Событие / ресурс'}</span>
            <span>{locale === 'en' ? 'Status' : 'Статус'}</span>
            <span>{locale === 'en' ? 'Size' : 'Размер'}</span>
            <span>{locale === 'en' ? 'Time' : 'Время'}</span>
            <span>Waterfall ({sharedMaxMs} ms)</span>
          </div>
          <div className="net-body">
            {rows.map((r) => {
              const started = playheadMs > r.start;
              const finished = playheadMs >= r.end;
              const fillPct =
                playheadMs <= r.start
                  ? 0
                  : finished
                    ? 100
                    : ((playheadMs - r.start) / Math.max(1, r.end - r.start)) * 100;
              const leftPct = (r.start / sharedMaxMs) * 100;
              const widthPct = Math.max(2, ((r.end - r.start) / sharedMaxMs) * 100);
              const elapsed = finished
                ? r.dur
                : started
                  ? Math.max(0, Math.round(playheadMs - r.start))
                  : 0;

              return (
                <div
                  key={r.id}
                  role="row"
                  className={`net-row ${finished ? 'is-done' : started ? 'is-active' : 'is-pending'}`}
                >
                  <span className="net-name mono" title={r.title}>{r.title}</span>
                  <span className={`net-status mono ${toneBar(r.tone)}`}>{r.status}</span>
                  <span className="net-size mono num">{r.kb > 0 ? `${r.kb} KB` : '0 KB'}</span>
                  <span className="net-time mono num">{elapsed} ms</span>
                  <div className="net-waterfall">
                    <div
                      className={`net-wf-track ${toneBar(r.tone)}`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    >
                      <div className={`net-wf-fill ${toneBar(r.tone)}`} style={{ width: `${fillPct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </BrowserPreviewFrame>
  );
}
