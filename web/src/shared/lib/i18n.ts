import type { Dictionary, I18nTextRef, Locale } from './types';

export function formatTemplate(dict: Dictionary, ref: I18nTextRef): string {
  const template = dict[ref.key] ?? ref.key;
  if (!ref.params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) => {
    const val = ref.params?.[k];
    return val === undefined ? `{${k}}` : String(val);
  });
}

const shellRU = {
  appTitle: 'Frontend Internals',
  modulesLabel: 'Модули',
  presetsLabel: 'Разделы',
  level_1: 'База',
  level_2: 'Практика',
  level_3: 'Память и GC',
  level_4: 'Ошибки и ретраи',
  level_5: 'Мутации и пагинация',
  sectionsToggle: 'Разделы',
  inspectorToggle: 'Параметры',
  closePanel: 'Закрыть',
  lessonCounter: 'Раздел #{current} из {total}',
  prevLesson: 'Предыдущий раздел',
  nextLesson: 'Следующий раздел',
  tabConfig: 'Конфигурация',
  tabSetup: 'Настройка',
  tabTriggers: 'Триггеры',
  tabEvents: 'События',
  tabTheory: 'Теоретическая база',
  tabTheoryShort: 'Теория',
  tabVisualizer: 'Хронология',
  tabPreview: 'Визуализация',
  tabPreviewShort: 'Превью',
  theoryMechanics: 'Как это работает',
  theoryCode: 'Пример кода',
  theoryGotcha: 'Подводный камень',
  theoryTakeaway: 'Правило выбора',
  theoryCustomTitle: 'Пользовательский сценарий',
  copyCode: 'Копировать',
  codeCopied: 'Скопировано',
  recordingMode: 'Кадр',
  exitRecording: 'Выход',
  share: 'Поделиться',
  sharing: 'Сохраняю...',
  copiedShort: 'Короткая ссылка скопирована',
  copiedHash: 'API недоступен. Скопирована hash-ссылка',
  copyFailed: 'Не удалось скопировать ссылку',
  shareInvalidHash: 'Ссылка недействительна. Открыт первый сценарий.',
  snapshotLoadFailed: 'Сервер не вернул снимок. Открыт первый сценарий.',
  play: 'Пуск',
  pause: 'Пауза',
  stepBack: 'Предыдущий шаг',
  stepForward: 'Следующий шаг',
  reset: 'В начало',
  speed: 'Скорость',
  stepCounter: '{current} / {total}',
  timeLabel: 't',
  fastForward: 'Ускоренное ожидание (> 3 s)',
  changesLabel: 'Изменения',
  noChanges: 'Без изменений',
  truncatedWarning: 'Симуляция остановлена на лимите {max} шагов.',
  category_basics: 'База',
  category_bug: 'Баг',
  category_pattern: 'Паттерн',
  category_edge: 'Граничный',
  change_added: '+',
  change_updated: '~',
  change_removed: '-',
  addEvent: 'Добавить',
  removeEvent: 'Удалить',
  errorTitle: 'Визуализатор упал при рендере.',
  errorRetry: 'Открыть первый сценарий',
  themeLight: 'Светлая тема',
  themeDark: 'Тёмная тема',
};

export type ShellDictKey = keyof typeof shellRU;

const shellEN: Record<ShellDictKey, string> = {
  appTitle: 'Frontend Internals',
  modulesLabel: 'Modules',
  presetsLabel: 'Sections',
  level_1: 'Basics',
  level_2: 'Practice',
  level_3: 'Memory & GC',
  level_4: 'Errors & Retries',
  level_5: 'Mutations & Pagination',
  sectionsToggle: 'Sections',
  inspectorToggle: 'Config',
  closePanel: 'Close',
  lessonCounter: 'Section #{current} of {total}',
  prevLesson: 'Prev section',
  nextLesson: 'Next section',
  tabConfig: 'Config',
  tabSetup: 'Setup',
  tabTriggers: 'Triggers',
  tabEvents: 'Events',
  tabTheory: 'Theory',
  tabTheoryShort: 'Theory',
  tabVisualizer: 'Timeline',
  tabPreview: 'Live preview',
  tabPreviewShort: 'Preview',
  theoryMechanics: 'How it works',
  theoryCode: 'Code example',
  theoryGotcha: 'Pitfall',
  theoryTakeaway: 'Rule of thumb',
  theoryCustomTitle: 'Custom scenario',
  copyCode: 'Copy',
  codeCopied: 'Copied',
  recordingMode: 'Frame',
  exitRecording: 'Exit',
  share: 'Share',
  sharing: 'Saving...',
  copiedShort: 'Short link copied',
  copiedHash: 'API offline. Copied hash link',
  copyFailed: 'Copy failed',
  shareInvalidHash: 'Invalid link. Loaded the first scenario.',
  snapshotLoadFailed: 'Could not load snapshot. Loaded the first scenario.',
  play: 'Play',
  pause: 'Pause',
  stepBack: 'Previous step',
  stepForward: 'Next step',
  reset: 'Reset',
  speed: 'Speed',
  stepCounter: '{current} / {total}',
  timeLabel: 't',
  fastForward: 'Fast-forward wait (> 3 s)',
  changesLabel: 'Diff',
  noChanges: 'No state changes',
  truncatedWarning: 'Stopped at {max} steps.',
  category_basics: 'Basics',
  category_bug: 'Bug',
  category_pattern: 'Pattern',
  category_edge: 'Edge',
  change_added: '+',
  change_updated: '~',
  change_removed: '-',
  addEvent: 'Add',
  removeEvent: 'Remove',
  errorTitle: 'Visualizer failed to render.',
  errorRetry: 'Load first scenario',
  themeLight: 'Light theme',
  themeDark: 'Dark theme',
};

const shellDicts: Record<Locale, Record<ShellDictKey, string>> = {
  ru: shellRU,
  en: shellEN,
};

export function tShell(
  locale: Locale,
  key: ShellDictKey,
  params?: Record<string, string | number | boolean>,
): string {
  return formatTemplate(shellDicts[locale], { key, params });
}

const STORAGE_KEY = 'fis.locale';

export function detectInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'ru';
  const params = new URLSearchParams(window.location.search);
  const queryLang = params.get('lang');
  if (queryLang === 'ru' || queryLang === 'en') return queryLang;

  const pathSeg = window.location.pathname.split('/')[1];
  if (pathSeg === 'ru' || pathSeg === 'en') return pathSeg;

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'ru' || stored === 'en') return stored;
  } catch {
    // Private browsing storage error.
  }

  return navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

export function persistLocale(locale: Locale): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Ignore storage error.
  }
}
