import type { ReactNode } from 'react';

interface BrowserPreviewFrameProps {
  url: string;
  statusText?: string;
  statusTone?: 'idle' | 'info' | 'ok' | 'warn' | 'error';
  loadingProgress?: number;
  devtools?: ReactNode;
  children: ReactNode;
}

export function BrowserPreviewFrame({
  url,
  statusText,
  statusTone = 'idle',
  loadingProgress = 0,
  devtools,
  children,
}: BrowserPreviewFrameProps) {
  const pct = Math.max(0, Math.min(100, loadingProgress));
  const statusClass =
    statusTone === 'ok'
      ? 'tag-fresh'
      : statusTone === 'info'
        ? 'tag-fetching'
        : statusTone === 'warn'
          ? 'tag-stale'
          : statusTone === 'error'
            ? 'tag-error'
            : 'tag-idle';

  return (
    <div className="surface-card browser-frame">
      <div className="browser-chrome">
        <div className="browser-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="browser-url mono">{url}</div>
        {statusText && <span className={`tag ${statusClass} mono num`}>{statusText}</span>}
        <div className="browser-progress-track" aria-hidden="true">
          <div
            className={`browser-progress-fill is-${statusTone}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <div className="browser-viewport">{children}</div>
      {devtools && <div className="browser-devtools">{devtools}</div>}
    </div>
  );
}
