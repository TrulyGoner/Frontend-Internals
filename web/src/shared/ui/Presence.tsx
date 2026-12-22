import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Keeps the previous value mounted during exit so two block states cross-fade cleanly.
 */
export function PresenceSwap<T>({
  stateKey,
  value,
  exitMs = 320,
  className,
  children,
}: {
  stateKey: string;
  value: T;
  exitMs?: number;
  className?: string;
  children: (val: T) => ReactNode;
}) {
  const prevRef = useRef<{ key: string; value: T }>({ key: stateKey, value });
  const [exiting, setExiting] = useState<{ key: string; value: T } | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (prevRef.current.key === stateKey) {
      prevRef.current = { key: stateKey, value };
      return;
    }
    const leaving = prevRef.current;
    prevRef.current = { key: stateKey, value };
    setExiting(leaving);

    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setExiting(null);
      timerRef.current = null;
    }, exitMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [stateKey, value, exitMs]);

  return (
    <div className={className ? `presence-swap ${className}` : 'presence-swap'}>
      {exiting && exiting.key !== stateKey && (
        <div key={`exit-${exiting.key}`} className="presence-item is-exiting" aria-hidden="true">
          {children(exiting.value)}
        </div>
      )}
      <div key={`enter-${stateKey}`} className="presence-item is-entering">
        {children(value)}
      </div>
    </div>
  );
}

/**
 * Smooth height + opacity collapse using CSS grid-template-rows (0fr <-> 1fr).
 */
export function PresenceCollapse({
  show,
  children,
}: {
  show: boolean;
  children: ReactNode;
}) {
  return (
    <div className={show ? 'collapse-slot is-open' : 'collapse-slot'} aria-hidden={!show}>
      <div className="collapse-inner">{children}</div>
    </div>
  );
}

export type PresencePhase = 'entering' | 'open' | 'exiting';

export interface PresenceEntry<T> {
  id: string;
  item: T;
  phase: PresencePhase;
}

/**
 * Tracks enter/open/exit phases so keyed rows smoothly expand on mount and collapse on removal.
 */
export function usePresenceList<T extends { id: string }>(
  items: T[],
  exitMs = 380,
): PresenceEntry<T>[] {
  const [entries, setEntries] = useState<PresenceEntry<T>[]>(() =>
    items.map((item) => ({ id: item.id, item, phase: 'open' })),
  );
  const exitTimersRef = useRef<Map<string, number>>(new Map());
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const liveIds = new Set(items.map((i) => i.id));

    for (const id of liveIds) {
      const t = exitTimersRef.current.get(id);
      if (t !== undefined) {
        window.clearTimeout(t);
        exitTimersRef.current.delete(id);
      }
    }

    setEntries((prev) => {
      const prevMap = new Map(prev.map((e) => [e.id, e]));
      const next: PresenceEntry<T>[] = items.map((item) => {
        const old = prevMap.get(item.id);
        if (!old || old.phase === 'exiting') {
          return { id: item.id, item, phase: 'entering' };
        }
        return { id: item.id, item, phase: old.phase };
      });

      for (const old of prev) {
        if (!liveIds.has(old.id)) {
          next.push({ id: old.id, item: old.item, phase: 'exiting' });
          if (!exitTimersRef.current.has(old.id)) {
            const timer = window.setTimeout(() => {
              exitTimersRef.current.delete(old.id);
              setEntries((cur) => cur.filter((e) => !(e.id === old.id && e.phase === 'exiting')));
            }, exitMs);
            exitTimersRef.current.set(old.id, timer);
          }
        }
      }
      return next;
    });
  }, [items, exitMs]);

  const hasEntering = entries.some((e) => e.phase === 'entering');
  useEffect(() => {
    if (!hasEntering) return;
    // Wait two frames so browsers paint initial 0fr/opacity:0 before transitioning to 1fr/opacity:1.
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        setEntries((cur) =>
          cur.some((e) => e.phase === 'entering')
            ? cur.map((e) => (e.phase === 'entering' ? { ...e, phase: 'open' } : e))
            : cur,
        );
      });
    });
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [hasEntering]);

  useEffect(() => {
    const timers = exitTimersRef.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
    };
  }, []);

  return entries;
}
