import { tShell, type I18nTextRef, type Locale, type TraceStep } from '@shared/lib';
import { IconFastForward } from './Icons';
import { PresenceSwap } from './Presence';

interface Props<TState> {
  locale: Locale;
  step: TraceStep<TState>;
  playheadMs: number;
  isFastForward: boolean;
  pauseProgress: number; // 0..1 while dwelling in autoplay
  showPauseBar: boolean;
  translate: (locale: Locale, ref: I18nTextRef) => string;
}

export function RationalePanel<TState>({
  locale,
  step,
  playheadMs,
  isFastForward,
  pauseProgress,
  showPauseBar,
  translate,
}: Props<TState>) {
  const displayMs = Math.round(playheadMs);

  return (
    <section className="narrative">
      <div className="narrative-meta">
        <span
          className={isFastForward ? 'time-badge mono num is-ff' : 'time-badge mono num'}
          title={isFastForward ? tShell(locale, 'fastForward') : undefined}
        >
          {isFastForward && <IconFastForward />}
          <span>
            {tShell(locale, 'timeLabel')} = {displayMs} ms
          </span>
        </span>
        <span className="narrative-actor mono">{step.trigger.actor}</span>
      </div>

      <div aria-live="polite" aria-atomic="true">
        <PresenceSwap
          stateKey={`${step.index}-${locale}`}
          value={step}
          exitMs={190}
          className="narrative-swap"
        >
          {(s) => (
            <div className="narrative-content">
              <h2 className="narrative-title">{translate(locale, s.title)}</h2>
              <p className="narrative-body">{translate(locale, s.explanation)}</p>

              <div className="diff-strip">
                {s.changes.length === 0 ? (
                  <span className="muted-line">{tShell(locale, 'noChanges')}</span>
                ) : (
                  s.changes.map((c, idx) => (
                    <span key={`${c.path}-${idx}`} className={`diff-tag diff-${c.kind}`}>
                      <span className="diff-sig mono">{tShell(locale, `change_${c.kind}`)}</span>
                      <span>{translate(locale, c.label)}</span>
                    </span>
                  ))
                )}
              </div>
            </div>
          )}
        </PresenceSwap>
      </div>

      <div className="dwell-bar" aria-hidden="true">
        <div
          className={showPauseBar ? 'dwell-fill is-active' : 'dwell-fill'}
          style={{ transform: `scaleX(${showPauseBar ? Math.min(1, Math.max(0, pauseProgress)) : 0})` }}
        />
      </div>
    </section>
  );
}
