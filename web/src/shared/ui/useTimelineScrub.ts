import { useCallback, useRef, useState, type PointerEvent } from 'react';

const LABEL_COL_PX = 96;

export function useTimelineScrub(maxMs: number, onScrubMs?: (ms: number) => void) {
  const ref = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  const scrubAtClientX = useCallback(
    (clientX: number) => {
      if (!onScrubMs || !ref.current || maxMs <= 0) return;
      const rect = ref.current.getBoundingClientRect();
      const trackWidth = Math.max(1, rect.width - LABEL_COL_PX);
      const x = Math.min(Math.max(0, clientX - (rect.left + LABEL_COL_PX)), trackWidth);
      onScrubMs((x / trackWidth) * maxMs);
    },
    [maxMs, onScrubMs],
  );

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!onScrubMs || e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest('button')) return;
      draggingRef.current = true;
      setIsDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      scrubAtClientX(e.clientX);
    },
    [onScrubMs, scrubAtClientX],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      scrubAtClientX(e.clientX);
    },
    [scrubAtClientX],
  );

  const onPointerUp = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released.
    }
  }, []);

  return {
    ref,
    isDragging,
    handlers: onScrubMs ? { onPointerDown, onPointerMove, onPointerUp } : {},
  };
}
