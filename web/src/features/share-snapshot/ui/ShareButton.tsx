import { useState } from 'react';
import { tShell, type Locale } from '@shared/lib';
import { IconShare } from '@shared/ui';

interface Props {
  locale: Locale;
  onShare: () => Promise<'short' | 'hash' | 'failed'>;
}

export function ShareButton({ locale, onShare }: Props) {
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  async function handleClick() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await onShare();
      const key =
        result === 'short' ? 'copiedShort' : result === 'hash' ? 'copiedHash' : 'copyFailed';
      setToast(tShell(locale, key));
      window.setTimeout(() => setToast(null), 2600);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="share-wrap">
      <button
        type="button"
        className="btn-secondary header-icon-collapse"
        aria-label={busy ? tShell(locale, 'sharing') : tShell(locale, 'share')}
        title={tShell(locale, 'share')}
        onClick={handleClick}
        disabled={busy}
      >
        <IconShare />
        <span className="header-btn-label">{busy ? tShell(locale, 'sharing') : tShell(locale, 'share')}</span>
      </button>
      {toast && (
        <span className="share-toast" role="status">
          {toast}
        </span>
      )}
    </div>
  );
}
