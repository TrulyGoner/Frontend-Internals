import type { Locale } from '@shared/lib';

interface Props {
  locale: Locale;
  onChange: (locale: Locale) => void;
}

export function LocaleSwitch({ locale, onChange }: Props) {
  return (
    <div className="locale-switch" role="group" aria-label="Language">
      <button
        type="button"
        className={locale === 'ru' ? 'locale-btn active' : 'locale-btn'}
        aria-pressed={locale === 'ru'}
        onClick={() => onChange('ru')}
      >
        RU
      </button>
      <button
        type="button"
        className={locale === 'en' ? 'locale-btn active' : 'locale-btn'}
        aria-pressed={locale === 'en'}
        onClick={() => onChange('en')}
      >
        EN
      </button>
    </div>
  );
}
