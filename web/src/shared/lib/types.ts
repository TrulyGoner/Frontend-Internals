export type Locale = 'ru' | 'en';

export interface I18nTextRef {
  key: string;
  params?: Record<string, string | number | boolean>;
}

export type Dictionary = Record<string, string>;
