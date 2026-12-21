import { createDefaultStudioSettings } from '../constants/presets';
import { validateBackdropImage, validateVrmFile } from '../avatar/vrmLoader';
import { normalizeLocale } from '../i18n';
import type {
  FakeVisualAPI,
  LoadedBinaryAsset,
  LoadedImageAsset,
  StudioSettings,
  SupportedLocale,
} from '../types/studio';

const STORAGE_KEY = 'fake-visual.settings.v1';

function sanitizeSettings(raw: Partial<StudioSettings> | null | undefined): StudioSettings {
  const browserLocale = normalizeLocale(
    typeof navigator !== 'undefined' ? navigator.language : 'en',
  );
  const base = createDefaultStudioSettings(browserLocale);
  if (!raw || typeof raw !== 'object') return base;

  const merged: StudioSettings = {
    ...base,
    ...raw,
    schemaVersion: 1,
    language: raw.language ? normalizeLocale(raw.language) : base.language,
    calibration: { ...base.calibration, ...(raw.calibration ?? {}) },
    audio: {
      ...base.audio,
      ...(raw.audio ?? {}),
      // STRICT INVARIANT: monitorEnabled MUST ALWAYS reset to false on load/import/reset
      monitorEnabled: false,
    },
    virtualCam: { ...base.virtualCam, ...(raw.virtualCam ?? {}) },
    recording: { ...base.recording, ...(raw.recording ?? {}) },
    streaming: { ...base.streaming, ...(raw.streaming ?? {}) },
    studioMode: { ...base.studioMode, ...(raw.studioMode ?? {}) },
    scenes:
      Array.isArray(raw.scenes) && raw.scenes.length > 0 ? raw.scenes : base.scenes,
    customVoicePresets: Array.isArray(raw.customVoicePresets)
      ? raw.customVoicePresets
      : base.customVoicePresets,
  };
  return merged;
}

function readLocalSettings(): StudioSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultStudioSettings(normalizeLocale(navigator.language));
    return sanitizeSettings(JSON.parse(raw) as Partial<StudioSettings>);
  } catch {
    return createDefaultStudioSettings(normalizeLocale(navigator.language));
  }
}

function writeLocalSettings(settings: StudioSettings): StudioSettings {
  const safe: StudioSettings = {
    ...settings,
    audio: { ...settings.audio, monitorEnabled: false },
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // Ignore storage quota errors in preview stub
  }
  return safe;
}

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      resolve(input.files?.[0] ?? null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

const ALLOWLISTED_DRIVERS = {
  vbcable: 'https://vb-audio.com/Cable/',
  obs: 'https://obsproject.com/',
  unitycapture: 'https://github.com/schellingb/UnityCapture',
  bugReport: 'https://github.com/KepomPong2816/fake-visual/issues/new?template=bug_report.yml',
  releases: 'https://github.com/KepomPong2816/fake-visual/releases',
} as const;

let stubSettings: StudioSettings | null = null;
const stubStreamKeys = new Set<string>();

/**
 * Milestone 2A safe offline stub implementing FakeVisualAPI until
 * Electron Main / Preload (Milestone 2C) provides window.fakeVisual.
 */
const offlineStub: FakeVisualAPI = {
  async getSidecarConfig() {
    return {
      port: 0,
      token: '',
      status: 'stopped',
      ffmpegAvailable: false,
      encoders: [],
    };
  },
  async restartSidecar() {
    return {
      port: 0,
      token: '',
      status: 'stopped',
      ffmpegAvailable: false,
      encoders: [],
    };
  },
  async getSidecarLogs() {
    return [];
  },
  onSidecarLog() {
    return () => {};
  },
  onSidecarStatus() {
    return () => {};
  },
  reportRendererError(payload) {
    console.error('[renderer-error]', payload);
  },
  async openLogsFolder() {
    return { ok: false, path: '' };
  },
  async exportErrorLog() {
    const blob = new Blob(
      [`Fake Visual Studio Error Report\nGenerated: ${new Date().toISOString()}\n(No desktop log file in browser preview)\n`],
      { type: 'text/plain' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fake-visual-error-report.log';
    a.click();
    URL.revokeObjectURL(url);
    return { canceled: false, filePath: 'fake-visual-error-report.log' };
  },
  async loadSettings() {
    stubSettings = readLocalSettings();
    stubSettings.audio.monitorEnabled = false;
    return stubSettings;
  },
  async saveSettings(partial) {
    const current = stubSettings ?? readLocalSettings();
    const merged: StudioSettings = {
      ...current,
      ...partial,
      calibration: partial.calibration
        ? { ...current.calibration, ...partial.calibration }
        : current.calibration,
      audio: partial.audio
        ? { ...current.audio, ...partial.audio }
        : current.audio,
      virtualCam: partial.virtualCam
        ? { ...current.virtualCam, ...partial.virtualCam }
        : current.virtualCam,
      recording: partial.recording
        ? { ...current.recording, ...partial.recording }
        : current.recording,
      streaming: partial.streaming
        ? { ...current.streaming, ...partial.streaming }
        : current.streaming,
      studioMode: partial.studioMode
        ? { ...current.studioMode, ...partial.studioMode }
        : current.studioMode,
    };
    // Keep runtime monitor toggle in memory only; persisted copy always stores false
    writeLocalSettings(merged);
    stubSettings = merged;
    return merged;
  },
  async resetSettings(opts) {
    const current = stubSettings ?? readLocalSettings();
    const defaults = createDefaultStudioSettings(current.language);
    if (!opts?.deleteCustomVoicePresets) {
      defaults.customVoicePresets = current.customVoicePresets;
    }
    defaults.audio.monitorEnabled = false;
    stubSettings = writeLocalSettings(defaults);
    return stubSettings;
  },
  async exportSettings() {
    const current = stubSettings ?? readLocalSettings();
    const sanitized = sanitizeSettings(current);
    sanitized.audio.monitorEnabled = false;
    const blob = new Blob([JSON.stringify(sanitized, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fake-visual-settings.json';
    a.click();
    URL.revokeObjectURL(url);
    return { canceled: false, filePath: 'fake-visual-settings.json' };
  },
  async importSettings() {
    const file = await pickFile('.json,application/json');
    if (!file) return { canceled: true };
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<StudioSettings>;
      const sanitized = sanitizeSettings(parsed);
      sanitized.audio.monitorEnabled = false;
      stubSettings = writeLocalSettings(sanitized);
      return { canceled: false, settings: stubSettings };
    } catch (err) {
      return {
        canceled: false,
        error: err instanceof Error ? err.message : 'Invalid settings JSON',
      };
    }
  },
  async setStreamKey(targetId, rawKey) {
    if (rawKey.trim()) stubStreamKeys.add(targetId);
    else stubStreamKeys.delete(targetId);
    return { ok: true };
  },
  async hasStreamKey(targetId) {
    return { exists: stubStreamKeys.has(targetId) };
  },
  async clearStreamKey(targetId) {
    stubStreamKeys.delete(targetId);
    return { ok: true };
  },
  async dispatchStreamStart() {
    return { ok: false, error: 'Engine offline in Milestone 2A preview.' };
  },
  async pickAndSaveVrm(): Promise<LoadedBinaryAsset | null> {
    const file = await pickFile('.vrm');
    if (!file) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    return offlineStub.saveDroppedVrm(bytes, file.name);
  },
  async saveDroppedVrm(bytes, fileName): Promise<LoadedBinaryAsset> {
    const check = validateVrmFile(fileName, bytes);
    if (!check.ok) throw new Error(check.reason ?? 'Invalid .vrm file');
    return { fileName, path: fileName, bytes };
  },
  async loadLastVrm() {
    return null;
  },
  async pickAndSaveBackdropImage(): Promise<LoadedImageAsset | null> {
    const file = await pickFile('.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp');
    if (!file) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    return offlineStub.saveDroppedBackdrop(bytes, file.name);
  },
  async saveDroppedBackdrop(bytes, fileName): Promise<LoadedImageAsset> {
    const check = validateBackdropImage(fileName, bytes);
    if (!check.ok || !check.mimeType) {
      throw new Error(check.reason ?? 'Invalid backdrop image');
    }
    return { fileName, path: fileName, mimeType: check.mimeType, bytes };
  },
  async loadLastBackdropImage() {
    return null;
  },
  async pickOnnxModel() {
    return null;
  },
  async pickRecordingDir() {
    return null;
  },
  async openRecordingFolder() {
    return { ok: false, path: '' };
  },
  async setAlwaysOnTop(enabled) {
    return enabled;
  },
  onTrayVisibilityChange() {
    return () => {};
  },
  onTraySoftMuteToggle() {
    return () => {};
  },
  async getOsLocale(): Promise<SupportedLocale> {
    return normalizeLocale(
      typeof navigator !== 'undefined' ? navigator.language : 'en',
    );
  },
  syncTrayLabels() {},
  async openDriverUrl(driver) {
    const url = ALLOWLISTED_DRIVERS[driver];
    if (!url) return false;
    window.open(url, '_blank', 'noopener,noreferrer');
    return true;
  },
  onMenuAction() {
    return () => {};
  },
  async checkForUpdates() {},
  async downloadUpdate() {},
  quitAndInstall() {},
  onUpdaterEvent() {
    return () => {};
  },
};

export function isElectronBridgeAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.fakeVisual);
}

export function getBridge(): FakeVisualAPI {
  if (typeof window !== 'undefined' && window.fakeVisual) {
    return window.fakeVisual;
  }
  return offlineStub;
}
