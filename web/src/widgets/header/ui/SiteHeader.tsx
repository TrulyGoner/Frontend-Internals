import { tShell, type Locale } from '@shared/lib';
import { IconLogo, IconRecord } from '@shared/ui';
import { LocaleSwitch } from '@features/switch-locale';
import { ThemeToggle, type Theme } from '@features/switch-theme';
import { ShareButton } from '@features/share-snapshot';

export interface ModuleOption {
  id: string;
  title: string;
}

interface Props {
  locale: Locale;
  moduleId: string;
  moduleOptions: ModuleOption[];
  theme: Theme;
  recordingMode: boolean;
  onModuleChange: (moduleId: string) => void;
  onLocaleChange: (locale: Locale) => void;
  onThemeToggle: () => void;
  onToggleRecording: () => void;
  onShare: () => Promise<'short' | 'hash' | 'failed'>;
}

export function SiteHeader({
  locale,
  moduleId,
  moduleOptions,
  theme,
  recordingMode,
  onModuleChange,
  onLocaleChange,
  onThemeToggle,
  onToggleRecording,
  onShare,
}: Props) {
  const activeTitle = moduleOptions.find((m) => m.id === moduleId)?.title ?? moduleId;

  return (
    <header className="header">
      <div className="header-inner">
        <div className="brand">
          <span className="brand-glyph">
            <IconLogo />
          </span>
          <h1 className="brand-name">{tShell(locale, 'appTitle')}</h1>
          <span className="brand-sep">/</span>
          {recordingMode || moduleOptions.length <= 1 ? (
            <span className="brand-module mono">{activeTitle}</span>
          ) : (
            <select
              className="module-select mono"
              aria-label={tShell(locale, 'modulesLabel')}
              value={moduleId}
              onChange={(e) => onModuleChange(e.target.value)}
            >
              {moduleOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="header-actions">
          <LocaleSwitch locale={locale} onChange={onLocaleChange} />
          <ThemeToggle locale={locale} theme={theme} onToggle={onThemeToggle} />
          <button
            type="button"
            className={recordingMode ? 'btn-primary header-icon-collapse' : 'btn-ghost header-icon-collapse'}
            aria-label={tShell(locale, recordingMode ? 'exitRecording' : 'recordingMode')}
            title={tShell(locale, recordingMode ? 'exitRecording' : 'recordingMode')}
            onClick={onToggleRecording}
          >
            <IconRecord />
            <span className="header-btn-label">{tShell(locale, recordingMode ? 'exitRecording' : 'recordingMode')}</span>
          </button>
          {!recordingMode && <ShareButton locale={locale} onShare={onShare} />}
        </div>
      </div>
    </header>
  );
}
