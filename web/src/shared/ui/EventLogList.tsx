import { useEffect, useRef } from 'react';
import type { I18nTextRef, Locale, TraceStep } from '@shared/lib';

interface EventLogListProps {
  locale: Locale;
  steps: ReadonlyArray<Pick<TraceStep<unknown>, 'index' | 'atMs' | 'trigger' | 'title'>>;
  cursor: number;
  translate: (locale: Locale, ref: I18nTextRef) => string;
  onSelect: (index: number) => void;
}

export function EventLogList({
  locale,
  steps,
  cursor,
  translate,
  onSelect,
}: EventLogListProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [cursor, steps]);

  return (
    <div className="ev-log-list" role="list">
      {steps.map((s) => {
        const status = s.index === cursor ? 'is-active' : s.index < cursor ? 'is-past' : 'is-future';
        return (
          <button
            key={`${s.trigger.id}-${s.index}`}
            ref={s.index === cursor ? activeRef : undefined}
            type="button"
            role="listitem"
            className={`ev-log-item ${status}`}
            aria-current={s.index === cursor ? 'step' : undefined}
            onClick={() => onSelect(s.index)}
          >
            <div className="ev-log-meta">
              <span className="ev-log-time mono num">{s.atMs} ms</span>
              <span className="ev-log-actor mono">{s.trigger.actor}</span>
              <span className="ev-log-idx mono num">#{s.index + 1}</span>
            </div>
            <div className="ev-log-title">{translate(locale, s.title)}</div>
          </button>
        );
      })}
    </div>
  );
}
