interface ComparisonBarCardProps {
  variant: 'doc' | 'lane';
  ok: boolean;
  progressPct: number;
  barLabel?: string;
  title?: string;
  badge: string;
  message: string;
}

export function ComparisonBarCard({
  variant,
  ok,
  progressPct,
  barLabel,
  title,
  badge,
  message,
}: ComparisonBarCardProps) {
  const pct = Math.max(8, Math.min(100, progressPct));
  const toneClass = ok ? 'is-ok' : 'is-error';

  if (variant === 'doc') {
    return (
      <div className="crp-scene crp-doc">
        <div className={`pl-result-card ${toneClass}`}>
          <div className="crp-motion-meta mono">
            <strong>{title}</strong>
            <span className={`tag ${ok ? 'tag-fresh' : 'tag-error'}`}>{badge}</span>
          </div>
          <div className="crp-bar-track">
            <div className={`crp-bar-fill ${toneClass}`} style={{ width: `${pct}%` }} />
          </div>
          <div className="crp-note">{message}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="pv-stack">
      <div className="pv-lane-row mono">
        <span>{barLabel}</span>
        <div className="pv-bar-track">
          <div className={`pv-bar-fill ${toneClass}`} style={{ width: `${pct}%` }} />
        </div>
        <span className={toneClass}>{badge}</span>
      </div>
      <div className={`pl-result-card ${toneClass}`}>
        <span className="mono pl-result-title">{message}</span>
      </div>
    </div>
  );
}
