import { tShell, type Locale } from '@shared/lib';
import { IconLogo, IconRecord } from '@shared/ui';
import { LocaleSwitch } from '@features/switch-locale';
import { ThemeToggle, type Theme } from '@features/switch-theme';
import { ShareButton } from '@features/share-snapshot';

interface Props {
  locale: Locale;
  moduleTitle: string;
  theme: Theme;
  recordingMode: boolean;
  onLocaleChange: (locale: Locale) => void;
  onThemeToggle: () => void;
  onToggleRecording: () => void;
  onShare: () => Promise<'short' | 'hash' | 'failed'>;
}

export function SiteHeader({
  locale,
  moduleTitle,
  theme,
  recordingMode,
  onLocaleChange,
  onThemeToggle,
  onToggleRecording,
  onShare,
}: Props) {
  return (
    <header className="header">
      <div className="header-inner">
        <div className="brand">
          <span className="brand-glyph">
            <IconLogo />
          </span>
          <h1 className="brand-name">{tShell(locale, 'appTitle')}</h1>
          <span className="brand-sep">/</span>
          <span className="brand-module mono">{moduleTitle}</span>
        </div>
        <div className="header-actions">
          <LocaleSwitch locale={locale} onChange={onLocaleChange} />
          <ThemeToggle locale={locale} theme={theme} onToggle={onThemeToggle} />
          <button
            type="button"
            className={recordingMode ? 'btn-primary' : 'btn-ghost'}
            onClick={onToggleRecording}
          >
            <IconRecord />
            <span>{tShell(locale, recordingMode ? 'exitRecording' : 'recordingMode')}</span>
          </button>
          {!recordingMode && <ShareButton locale={locale} onShare={onShare} />}
        </div>
      </div>
    </header>
  );
}
