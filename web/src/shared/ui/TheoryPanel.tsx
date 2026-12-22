import { useState } from 'react';
import { tShell, type Locale, type TheoryEntry } from '@shared/lib';

interface Props {
  locale: Locale;
  entry: TheoryEntry;
}

export function TheoryPanel({ locale, entry }: Props) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(entry.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors in restricted contexts.
    }
  }

  return (
    <article className="surface-card theory-card">
      <header className="theory-head">
        <h2 className="theory-title">{entry.title}</h2>
        <p className="theory-summary">{entry.summary}</p>
      </header>

      <div className="theory-section">
        <h3 className="theory-label">{tShell(locale, 'theoryMechanics')}</h3>
        <ul className="theory-list">
          {entry.mechanics.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </div>

      <div className="theory-section">
        <div className="theory-code-head">
          <h3 className="theory-label">{tShell(locale, 'theoryCode')}</h3>
          <button type="button" className="copy-code-btn" onClick={handleCopy}>
            {tShell(locale, copied ? 'codeCopied' : 'copyCode')}
          </button>
        </div>
        <pre className="theory-code mono">
          <code>{entry.code}</code>
        </pre>
      </div>

      <div className="theory-callouts">
        <div className="callout callout-pitfall">
          <span className="callout-tag">{tShell(locale, 'theoryGotcha')}</span>
          <p>{entry.gotcha}</p>
        </div>
        <div className="callout callout-rule">
          <span className="callout-tag">{tShell(locale, 'theoryTakeaway')}</span>
          <p>{entry.takeaway}</p>
        </div>
      </div>
    </article>
  );
}
