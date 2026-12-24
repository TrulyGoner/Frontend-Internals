interface SpanBarProps {
  className: string;
  start: number;
  end: number;
  maxMs: number;
  minWidthPct?: number;
  playheadMs: number;
  progressActive: boolean;
  title?: string;
}

function pct(val: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, (val / max) * 100));
}

export function SpanBar({
  className,
  start,
  end,
  maxMs,
  minWidthPct = 1,
  playheadMs,
  progressActive,
  title,
}: SpanBarProps) {
  const leftPct = pct(start, maxMs);
  const widthPct = Math.max(minWidthPct, pct(end - start, maxMs));
  const style = { left: `${leftPct}%`, width: `${widthPct}%` };

  if (!progressActive || end <= playheadMs) {
    return <div className={`span-bar ${className}`} title={title} style={style} />;
  }

  if (start >= playheadMs) {
    return <div className={`span-bar ${className} is-future`} title={title} style={style} />;
  }

  const dur = Math.max(0.0001, end - start);
  const fillPct = Math.max(0, Math.min(100, ((playheadMs - start) / dur) * 100));

  return (
    <div className="span-bar-wrap" title={title} style={style}>
      <div className={`span-bar ${className} is-future`} />
      <div
        className={`span-bar ${className}`}
        style={{ clipPath: `inset(0 ${Math.max(0, 100 - fillPct)}% 0 0)` }}
      />
    </div>
  );
}
