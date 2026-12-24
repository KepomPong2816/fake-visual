import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(`enc:${s}`, 'utf8'),
    decryptString: (b: Buffer) => {
      const text = b.toString('utf8');
      if (!text.startsWith('enc:')) throw new Error('DPAPI failure');
      return text.slice(4);
    },
  },
}));

import { SettingsStore } from '../../electron/settingsStore';
import { normalizeLocale } from '../../electron/types';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-sec-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Batch 2 security & input hardening', () => {
  it('handles non-string locales without throwing (BUG-11)', () => {
    expect(normalizeLocale(123)).toBe('en');
    expect(normalizeLocale({})).toBe('en');
    expect(normalizeLocale(null)).toBe('en');
    expect(normalizeLocale('id-ID')).toBe('id');
  });

  it('recovers from array secrets.json and avoids prototype collisions (BUG-10)', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'secrets.json'), '[]', 'utf8');
    const store = new SettingsStore(dir);

    expect(store.hasStreamKey('toString')).toBe(false);
    expect(store.hasStreamKey('constructor')).toBe(false);
    expect(store.setStreamKey('youtube', 'secret_key_123')).toEqual({ ok: true });
    expect(store.hasStreamKey('youtube')).toBe(true);
    expect(store.getStreamKeyStatus('youtube')).toEqual({
      status: 'ok',
      key: 'secret_key_123',
    });

    // Non-string inputs must not crash
    expect(store.setStreamKey('youtube', 999 as unknown as string)).toEqual({ ok: false });
  });

  it('sanitizes malformed settings, null saves, invalid hex, and decrypt failures (BUG-07/11)', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify({
        language: 42,
        audio: 'corrupted',
        scenes: [null, { id: 'ok-1', name: 'Main', backdrop: { customHex: 'javascript:alert(1)' } }],
        customVoicePresets: [null, { id: '', name: '' }],
      }),
      'utf8',
    );
    const store = new SettingsStore(dir);
    const loaded = store.loadSettings('en');
    expect(loaded.language).toBe('en');
    expect(loaded.audio.monitorEnabled).toBe(false);
    expect(loaded.scenes.length).toBe(1);
    expect(loaded.scenes[0].backdrop.customHex).toBe('#00FF00');
    expect(loaded.customVoicePresets.length).toBe(0);

    // saveSettings(null) must not crash
    expect(() => store.saveSettings(null as unknown as Record<string, unknown>)).not.toThrow();

    // Corrupt ciphertext returns decrypt_failed instead of silent empty string
    fs.writeFileSync(
      path.join(dir, 'secrets.json'),
      JSON.stringify({ broken: Buffer.from('bad-cipher').toString('base64') }),
      'utf8',
    );
    expect(store.getStreamKeyStatus('broken')).toEqual({ status: 'decrypt_failed' });
  });
});
