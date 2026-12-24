import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { SupportedLocale } from '../types/studio';
import en from './locales/en.json';
import id from './locales/id.json';
import ja from './locales/ja.json';
import ko from './locales/ko.json';
import zhCN from './locales/zh-CN.json';
import es from './locales/es.json';
import ptBR from './locales/pt-BR.json';
import fr from './locales/fr.json';
import de from './locales/de.json';
import ru from './locales/ru.json';

export type LocaleDictionary = typeof en;

export const SUPPORTED_LOCALES: readonly SupportedLocale[] = [
  'en',
  'id',
  'ja',
  'ko',
  'zh-CN',
  'es',
  'pt-BR',
  'fr',
  'de',
  'ru',
];

export const LOCALE_DISPLAY_NAMES: Record<SupportedLocale, string> = {
  en: 'English',
  id: 'Bahasa Indonesia',
  ja: '日本語',
  ko: '한국어',
  'zh-CN': '简体中文',
  es: 'Español',
  'pt-BR': 'Português (Brasil)',
  fr: 'Français',
  de: 'Deutsch',
  ru: 'Русский',
};

export const LOCALE_DICTIONARIES: Record<SupportedLocale, LocaleDictionary> = {
  en,
  id,
  ja,
  ko,
  'zh-CN': zhCN,
  es,
  'pt-BR': ptBR,
  fr,
  de,
  ru,
};

export function normalizeLocale(raw?: string | null): SupportedLocale {
  if (!raw) return 'en';
  const cleaned = raw.trim().replace(/_/g, '-');
  if (!cleaned) return 'en';
  const lower = cleaned.toLowerCase();

  if (lower === 'id' || lower.startsWith('id-')) return 'id';
  if (lower === 'ja' || lower.startsWith('ja-')) return 'ja';
  if (lower === 'ko' || lower.startsWith('ko-')) return 'ko';
  if (
    lower === 'zh' ||
    lower === 'zh-cn' ||
    lower === 'zh-sg' ||
    lower.startsWith('zh-hans')
  ) {
    return 'zh-CN';
  }
  if (lower === 'es' || lower.startsWith('es-')) return 'es';
  if (lower === 'pt' || lower === 'pt-br' || lower.startsWith('pt-')) return 'pt-BR';
  if (lower === 'fr' || lower.startsWith('fr-')) return 'fr';
  if (lower === 'de' || lower.startsWith('de-')) return 'de';
  if (lower === 'ru' || lower.startsWith('ru-')) return 'ru';
  if (lower === 'en' || lower.startsWith('en-')) return 'en';
  return 'en';
}

function lookupPath(dict: unknown, key: string): string | undefined {
  const parts = key.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

export function translate(
  locale: SupportedLocale,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const template =
    lookupPath(LOCALE_DICTIONARIES[locale], key) ?? lookupPath(en, key) ?? key;
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
    const val = vars[name];
    return val === undefined ? `{{${name}}}` : String(val);
  });
}

export function getAllKeys(obj: unknown, prefix = ''): string[] {
  if (!obj || typeof obj !== 'object') return [];
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') {
      keys.push(...getAllKeys(v, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

export interface I18nContextValue {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => {},
  t: (key, vars) => translate('en', key, vars),
});

export function I18nProvider({
  locale,
  setLocale,
  children,
}: {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, vars) => translate(locale, key, vars),
    }),
    [locale, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
