import { useLayoutEffect, useRef, useState } from 'react';

export interface IndicatorRect {
  left: number;
  width: number;
  ready: boolean;
}

/**
 * Measures the active child element inside a horizontal tab/pill container
 * so a GPU-translated indicator slides smoothly to any button width.
 */
export function useSlidingIndicator(activeKey: string, extraDep?: string) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [rect, setRect] = useState<IndicatorRect>({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const target = container.querySelector<HTMLElement>('[data-active="true"]');
      if (!target) {
        setRect((prev) => (prev.ready ? { ...prev, ready: false } : prev));
        return;
      }
      setRect({ left: target.offsetLeft, width: target.offsetWidth, ready: true });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    return () => ro.disconnect();
  }, [activeKey, extraDep]);

  return { containerRef, rect };
}
