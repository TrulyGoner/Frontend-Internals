import type { Locale, PipelineState, TraceStep } from '@shared/lib';
import { BrowserPreviewFrame, ComparisonBarCard } from '@shared/ui';

interface CrpPreviewProps {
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

const PHASES = ['Parser', 'Layout', 'Paint', 'Composite'] as const;

export function CrpPreview({
  locale,
  scenario,
  enabled,
  trace,
  ghostTrace,
  cursor,
  playheadMs,
}: CrpPreviewProps) {
  const activeEndMs = Math.max(1, trace.steps[trace.steps.length - 1]?.atMs ?? 1);
  const ghostEndMs = ghostTrace?.steps[ghostTrace.steps.length - 1]?.atMs ?? 0;
  const progress = Math.max(0, Math.min(1, playheadMs / activeEndMs));
  const step = trace.steps[Math.min(cursor, trace.steps.length - 1)];
  const activeLane = step.state.lastSpan?.lane ?? '';
  const layouts = metricValue(step, 'Layouts');
  const paints = metricValue(step, 'Paints');
  const shifts = metricValue(step, 'CLS shifts');
  const deltaMs = ghostTrace ? activeEndMs - ghostEndMs : 0;

  const isJank = !enabled && Boolean(step.state.preview?.isJankWhenOff);
  const isClsShift = scenario === 'cls' && !enabled && progress >= 0.45;
  const statusTone = shifts > 0 ? 'error' : isJank ? 'error' : progress >= 1 ? 'ok' : 'info';
  const statusText = shifts > 0
    ? 'CLS 0.24'
    : isJank
      ? locale === 'en' ? 'Jank' : 'Фризы'
      : progress >= 1
        ? locale === 'en' ? '60 FPS' : 'Готово'
        : `${Math.round(playheadMs)} ms`;

  function renderScene() {
    if (scenario === 'blocking_script' || scenario === 'async_defer' || scenario === 'blocking_css') {
      const fcpRatio = enabled ? 0.35 : 0.88;
      const painted = progress >= fcpRatio;
      return (
        <div className="crp-scene crp-doc">
          {!painted ? (
            <div className="crp-blank">
              <div className={`crp-spinner ${enabled ? 'is-ok' : 'is-block'}`} />
              <div className="mono crp-blank-label">
                {scenario === 'blocking_css'
                  ? locale === 'en' ? 'Waiting for CSSOM (FCP blocked)...' : 'Ожидание CSSOM (FCP заблокирован)...'
                  : enabled
                    ? locale === 'en' ? 'Parsing HTML while script downloads...' : 'HTML строится параллельно загрузке JS...'
                    : locale === 'en' ? 'White screen: parser blocked by JS' : 'Белый экран: парсер остановлен JS'}
              </div>
              <div className="crp-bar-track">
                <div className={`crp-bar-fill ${enabled ? 'is-ok' : 'is-error'}`} style={{ width: `${progress * 100}%` }} />
              </div>
            </div>
          ) : (
            <div className="crp-article is-revealed">
              <div className="crp-hero-title">
                {locale === 'en' ? 'Article headline painted' : 'Первый экран отрисован'}
              </div>
              <div className="crp-line" />
              <div className="crp-line is-short" />
              <div className="crp-cta-row">
                <span className="crp-fake-btn">{locale === 'en' ? 'Read more' : 'Читать'}</span>
                <span className="mono crp-fcp-tag">FCP: {activeEndMs} ms</span>
              </div>
            </div>
          )}
        </div>
      );
    }

    if (scenario === 'fout_foit') {
      const webFontLoaded = progress >= 0.72;
      const hidden = !enabled && !webFontLoaded;
      return (
        <div className="crp-scene crp-doc">
          <div className={`crp-font-box ${hidden ? 'is-foit' : webFontLoaded ? 'is-inter' : 'is-fallback'}`}>
            <div className="crp-hero-title">
              {locale === 'en' ? 'Typography arrives immediately or hides.' : 'Текст виден сразу или исчезает.'}
            </div>
            <p className="crp-font-copy">
              {locale === 'en'
                ? 'font-display: swap renders fallback text while the webfont loads.'
                : 'font-display: swap рисует системный шрифт до конца загрузки файла.'}
            </p>
          </div>
          <div className="mono crp-note">
            {hidden
              ? locale === 'en' ? 'FOIT: invisible text until font download completes' : 'FOIT: текст скрыт до окончания загрузки шрифта'
              : webFontLoaded
                ? locale === 'en' ? 'Webfont loaded and applied' : 'Веб-шрифт загружен и применён'
                : locale === 'en' ? 'FOUT: fallback font visible right away' : 'FOUT: показан запасной шрифт'}
          </div>
        </div>
      );
    }

    if (scenario === 'cls') {
      const imgLoaded = progress >= 0.45;
      return (
        <div className="crp-scene crp-cls">
          <div className="crp-hero-title">{locale === 'en' ? 'Product page' : 'Карточка товара'}</div>
          <div className={`crp-img-slot ${enabled ? 'is-reserved' : imgLoaded ? 'is-expanded' : 'is-collapsed'}`}>
            {(enabled || imgLoaded) && (
              <div className={`crp-img-body ${imgLoaded ? 'is-loaded' : 'is-skeleton'}`}>
                <span className="mono">
                  {imgLoaded ? 'hero.jpg (800×450)' : locale === 'en' ? 'reserved aspect-ratio' : 'место зарезервировано'}
                </span>
              </div>
            )}
            {isClsShift && <div className="crp-shift-badge mono">↓ shift +72px (CLS 0.24)</div>}
          </div>
          <div className="crp-cls-footer">
            <span className="crp-fake-btn">{locale === 'en' ? 'Buy now' : 'Купить'}</span>
            <span className={`tag ${isClsShift ? 'tag-error' : 'tag-fresh'} mono num`}>
              {isClsShift ? 'CLS: 0.24' : 'CLS: 0.00'}
            </span>
          </div>
        </div>
      );
    }

    if (scenario === 'full_pipeline' || scenario === 'gpu_only') {
      const smoothPos = progress * 220;
      const jankPos = Math.floor(progress * 5) * 44;
      const x = enabled ? smoothPos : jankPos;
      return (
        <div className="crp-scene crp-motion">
          <div className="crp-motion-meta mono">
            <span>{enabled ? 'transform: translateX()' : 'width / left (reflow)'}</span>
            <span className={enabled ? 'is-ok' : 'is-error'}>
              {enabled ? '60 FPS (2 ms)' : locale === 'en' ? 'Frame drop (>16 ms)' : 'Пропуск кадров (>16 ms)'}
            </span>
          </div>
          <div className="crp-track">
            <div
              className={`crp-box ${enabled ? 'is-gpu' : 'is-reflow'}`}
              style={{ transform: `translateX(${x}px)` }}
            >
              {enabled ? 'GPU' : 'CPU'}
            </div>
          </div>
          <div className="mono crp-note">
            {enabled
              ? locale === 'en' ? 'Interpolated smoothly on compositor thread.' : 'Плавное движение на потоке композитора.'
              : locale === 'en' ? 'Stepped motion simulates dropped frames from reflow.' : 'Рывки показывают пропущенные кадры из-за reflow.'}
          </div>
        </div>
      );
    }

    if (scenario === 'paint_only') {
      const blend = progress;
      return (
        <div className="crp-scene crp-motion">
          <div className="crp-paint-card" style={{ opacity: enabled ? 0.35 + blend * 0.65 : 1, background: !enabled ? `color-mix(in srgb, var(--color-network) ${Math.round(blend * 32)}%, var(--bg-surface))` : undefined }}>
            <strong className="mono">{enabled ? 'opacity (GPU)' : 'background-color (Paint)'}</strong>
            <span>{enabled ? 'Layout: skip · Paint: skip' : 'Layout: skip · Paint: 4 ms'}</span>
          </div>
        </div>
      );
    }

    if (scenario === 'thrashing' || scenario === 'batch_dom') {
      const bars = [0.42, 0.78, 0.56, 0.9, 0.64, 0.85];
      return (
        <div className="crp-scene crp-bars">
          <div className="crp-motion-meta mono">
            <span>{enabled ? 'Read all → Write all (1 reflow)' : 'Read after Write loop (forced reflow)'}</span>
            <span className={enabled ? 'is-ok' : 'is-error'}>{enabled ? '1 Layout' : `${Math.max(1, layouts)} Layouts`}</span>
          </div>
          <div className="crp-bar-grid">
            {bars.map((h, i) => {
              const localP = enabled ? progress : Math.max(0, Math.min(1, progress * bars.length - i));
              return (
                <div key={i} className="crp-vbar-slot">
                  <div
                    className={`crp-vbar ${enabled ? 'is-ok' : 'is-error'}`}
                    style={{ height: `${Math.round(localP * h * 100)}%` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (scenario === 'will_change') {
      return (
        <div className="crp-scene crp-layers">
          <div className="crp-motion-meta mono">
            <span>{enabled ? '.card.is-animating { will-change }' : '* { will-change: transform }'}</span>
            <span className={enabled ? 'is-ok' : 'is-error'}>{enabled ? '1 GPU layer' : '120 GPU layers'}</span>
          </div>
          <div className="crp-card-grid">
            {Array.from({ length: 12 }, (_, i) => {
              const promoted = !enabled || i === 4;
              return (
                <div key={i} className={`crp-mini-card mono ${promoted ? (enabled ? 'is-one' : 'is-many') : ''}`}>
                  {promoted ? 'GPU' : `c${i + 1}`}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (scenario === 'content_vis') {
      return (
        <div className="crp-scene crp-feed">
          <div className="crp-feed-viewport">
            <span className="crp-vp-label mono">viewport</span>
            <div className="crp-feed-item is-rendered">{locale === 'en' ? 'Card #1 (rendered)' : 'Карточка #1 (render)'}</div>
            <div className="crp-feed-item is-rendered">{locale === 'en' ? 'Card #2 (rendered)' : 'Карточка #2 (render)'}</div>
          </div>
          <div className="crp-feed-offscreen">
            {[3, 4, 5].map((n) => (
              <div key={n} className={`crp-feed-item ${enabled ? 'is-skipped' : 'is-rendered is-warn'}`}>
                {enabled
                  ? locale === 'en' ? `Card #${n} (offscreen skipped)` : `Карточка #${n} (пропущена)`
                  : locale === 'en' ? `Card #${n} (wasted layout)` : `Карточка #${n} (лишний layout)`}
              </div>
            ))}
          </div>
        </div>
      );
    }

    const en = locale === 'en';
    const langIdx = en ? 1 : 0;
    const card = step.state.preview?.card;
    if (card) {
      return (
        <ComparisonBarCard
          variant="doc"
          ok={enabled}
          progressPct={progress * 100}
          title={enabled ? card.onTitle?.[langIdx] : card.offTitle?.[langIdx]}
          badge={enabled ? card.onBadge[langIdx] : card.offBadge[langIdx]}
          message={enabled ? card.onMsg[langIdx] : card.offMsg[langIdx]}
        />
      );
    }

    return (
      <div className="crp-scene crp-doc">
        <div className={`pl-result-card ${enabled ? 'is-ok' : 'is-error'}`}>
          <div className="crp-bar-track">
            <div className={`crp-bar-fill ${enabled ? 'is-ok' : 'is-error'}`} style={{ width: `${Math.max(8, progress * 100)}%` }} />
          </div>
          <div className="mono crp-note">
            {en ? `Elapsed ${Math.round(playheadMs)} / ${activeEndMs} ms` : `Прогресс ${Math.round(playheadMs)} / ${activeEndMs} ms`}
          </div>
        </div>
      </div>
    );
  }

  return (
    <BrowserPreviewFrame
      url="https://site.example.com/article"
      statusText={statusText}
      statusTone={statusTone}
      loadingProgress={progress * 100}
      devtools={
        <div className="pv-devtools-bar mono num">
          <div className="crp-phase-leds">
            {PHASES.map((ph) => (
              <span key={ph} className={`crp-led ${activeLane === ph ? 'is-on' : ''}`}>
                {ph}
              </span>
            ))}
          </div>
          <span>L:{layouts} P:{paints} CLS:{shifts}</span>
          <span><strong>{Math.round(playheadMs)}</strong> / {activeEndMs} ms</span>
          {ghostTrace && deltaMs !== 0 && (
            <span className={`delta-pill ${deltaMs < 0 ? 'is-saved' : 'is-slower'}`}>
              {deltaMs < 0 ? deltaMs : `+${deltaMs}`} ms
            </span>
          )}
        </div>
      }
    >
      {renderScene()}
    </BrowserPreviewFrame>
  );
}
