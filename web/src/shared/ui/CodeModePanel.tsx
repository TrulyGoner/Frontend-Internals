import type { CodeSnippet, Locale } from '@shared/lib';
import { CodeEditor } from './CodeEditor';

interface Props {
  locale: Locale;
  code: string;
  snippets: ReadonlyArray<CodeSnippet>;
  busy?: boolean;
  error?: string | null;
  status?: string | null;
  truncated?: boolean;
  onChange: (nextCode: string) => void;
  onRun: (overrideCode?: string) => void;
}

export function CodeModePanel({
  locale,
  code,
  snippets,
  busy = false,
  error = null,
  status = null,
  truncated = false,
  onChange,
  onRun,
}: Props) {
  const isEn = locale === 'en';
  return (
    <div className="tab-panel code-panel">
      <div className="code-presets">
        {snippets.map((sn) => (
          <button
            key={sn.id}
            type="button"
            className="code-preset-btn"
            onClick={() => {
              onChange(sn.code);
              onRun(sn.code);
            }}
          >
            {sn.label[locale]}
          </button>
        ))}
      </div>
      <CodeEditor
        value={code}
        ariaLabel={isEn ? 'Code' : 'Код'}
        onChange={onChange}
        onRun={() => onRun()}
      />
      <div className="code-run-row">
        <button
          type="button"
          className="btn-primary code-run-btn"
          disabled={busy}
          onClick={() => onRun()}
        >
          {busy ? (isEn ? 'Running...' : 'Выполняю...') : isEn ? 'Run' : 'Запустить'}
        </button>
        <span className="code-hint">
          {isEn
            ? 'fetch, DOM, storage disabled. Timeout: 600 ms. Ctrl+Enter to run.'
            : 'fetch, DOM, storage отключены. Таймаут: 600 ms. Ctrl+Enter для запуска.'}
        </span>
      </div>
      {status && !error && (
        <p className="code-status" role="status">
          {status}
        </p>
      )}
      {truncated && (
        <p className="code-warn" role="status">
          {isEn ? 'Truncated at limit.' : 'Превышен лимит событий.'}
        </p>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
