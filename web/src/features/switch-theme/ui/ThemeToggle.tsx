import { tShell, type Locale } from '@shared/lib';
import { IconMoon, IconSun } from '@shared/ui';

export type Theme = 'light' | 'dark';

interface Props {
  locale: Locale;
  theme: Theme;
  onToggle: () => void;
}

export function ThemeToggle({ locale, theme, onToggle }: Props) {
  const label = tShell(locale, theme === 'light' ? 'themeDark' : 'themeLight');
  return (
    <button
      type="button"
      className="tool-icon-btn"
      title={label}
      aria-label={label}
      onClick={onToggle}
    >
      {theme === 'light' ? <IconMoon /> : <IconSun />}
    </button>
  );
}
