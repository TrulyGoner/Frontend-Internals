import { tShell, type Locale } from '@shared/lib';
import { tRR, type ReactRenderingInput } from '@entities/react-rendering';

interface Props {
  locale: Locale;
  value: ReactRenderingInput;
  errorKey: string | null;
  onChange: (next: ReactRenderingInput) => void;
}

export function ReactRenderingInputPanel({ locale, value, errorKey, onChange }: Props) {
  function patch<K extends keyof ReactRenderingInput>(key: K, fieldVal: ReactRenderingInput[K]) {
    onChange({ ...value, [key]: fieldVal });
  }

  return (
    <div className="inspector-form">
      <div className="lesson-rail-head">
        <span className="lesson-rail-title">{tShell(locale, 'tabConfig')}</span>
      </div>
      <div className="tab-panel">
        <div className="param-grid">
          <label className="field field-wide">
            <span className="label-prose">{tRR(locale, 'param.updatesInBatch')}</span>
            <input
              type="number"
              className="num mono"
              min={1}
              max={10}
              value={value.updatesInBatch ?? 3}
              onChange={(e) => patch('updatesInBatch', Number(e.target.value))}
            />
          </label>
        </div>

        <div className="toggle-list">
          <label className="check-row">
            <input type="checkbox" checked={Boolean(value.useMemo)} onChange={(e) => patch('useMemo', e.target.checked)} />
            <span className="label-tech">{tRR(locale, 'param.useMemo')}</span>
          </label>
          <label className="check-row">
            <input type="checkbox" checked={Boolean(value.stableProps)} onChange={(e) => patch('stableProps', e.target.checked)} />
            <span className="label-prose">{tRR(locale, 'param.stableProps')}</span>
          </label>
          <label className="check-row">
            <input type="checkbox" checked={Boolean(value.strictMode)} onChange={(e) => patch('strictMode', e.target.checked)} />
            <span className="label-tech">{tRR(locale, 'param.strictMode')}</span>
          </label>
          <label className="check-row">
            <input type="checkbox" checked={Boolean(value.splitContext)} onChange={(e) => patch('splitContext', e.target.checked)} />
            <span className="label-prose">{tRR(locale, 'param.splitContext')}</span>
          </label>
          <label className="check-row">
            <input type="checkbox" checked={Boolean(value.parallelFetch)} onChange={(e) => patch('parallelFetch', e.target.checked)} />
            <span className="label-prose">{tRR(locale, 'param.parallelFetch')}</span>
          </label>
        </div>
      </div>

      {errorKey && (
        <p className="inline-error" role="alert">
          {tRR(locale, errorKey as Parameters<typeof tRR>[1])}
        </p>
      )}
    </div>
  );
}
