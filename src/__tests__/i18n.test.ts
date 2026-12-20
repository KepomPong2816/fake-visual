import { describe, expect, it } from 'vitest';
import {
  LOCALE_DICTIONARIES,
  SUPPORTED_LOCALES,
  getAllKeys,
  normalizeLocale,
  translate,
} from '../i18n';

function extractPlaceholders(str: string): string[] {
  return [...str.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
}

describe('i18n (10 offline locales)', () => {
  const referenceKeys = getAllKeys(LOCALE_DICTIONARIES.en);

  it('provides exactly 10 supported locales including en and id', () => {
    expect(SUPPORTED_LOCALES).toHaveLength(10);
    expect(SUPPORTED_LOCALES).toContain('en');
    expect(SUPPORTED_LOCALES).toContain('id');
  });

  it('maintains 100% key parity, non-empty values, and matching placeholders across all locales', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const dict = LOCALE_DICTIONARIES[locale];
      const keys = getAllKeys(dict);
      expect(keys, `key mismatch for locale ${locale}`).toEqual(referenceKeys);

      for (const key of referenceKeys) {
        const val = translate(locale, key);
        expect(val.trim().length, `empty string for ${locale}:${key}`).toBeGreaterThan(0);

        const expectedVars = extractPlaceholders(translate('en', key));
        const actualVars = extractPlaceholders(val);
        expect(actualVars, `placeholder mismatch for ${locale}:${key}`).toEqual(expectedVars);
      }
    }
  });

  it('normalizes Windows OS locale strings and falls back to en', () => {
    expect(normalizeLocale('id-ID')).toBe('id');
    expect(normalizeLocale('ja-JP')).toBe('ja');
    expect(normalizeLocale('ko-KR')).toBe('ko');
    expect(normalizeLocale('zh-CN')).toBe('zh-CN');
    expect(normalizeLocale('zh-SG')).toBe('zh-CN');
    expect(normalizeLocale('zh-Hans-CN')).toBe('zh-CN');
    expect(normalizeLocale('es-MX')).toBe('es');
    expect(normalizeLocale('pt-BR')).toBe('pt-BR');
    expect(normalizeLocale('fr-FR')).toBe('fr');
    expect(normalizeLocale('de-DE')).toBe('de');
    expect(normalizeLocale('ru-RU')).toBe('ru');
    expect(normalizeLocale('sv-SE')).toBe('en');
    expect(normalizeLocale('')).toBe('en');
    expect(normalizeLocale(null)).toBe('en');
  });

  it('interpolates template variables cleanly', () => {
    expect(translate('en', 'devices.disconnectTitle', { name: 'Blue Yeti' })).toContain(
      'Blue Yeti',
    );
    expect(translate('id', 'transport.vcamTelemetry', { fps: 30, drops: 0 })).toContain(
      '30 FPS',
    );
  });
});
