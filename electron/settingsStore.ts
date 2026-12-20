import fs from 'node:fs';
import path from 'node:path';
import { safeStorage } from 'electron';
import {
  createDefaultSettings,
  normalizeLocale,
  type CustomVoicePreset,
  type LoadedBinaryAsset,
  type LoadedImageAsset,
  type SceneProfile,
  type StudioSettings,
  type SupportedLocale,
} from './types';

const MAX_VRM_BYTES = 100 * 1024 * 1024;
const MAX_BACKDROP_BYTES = 20 * 1024 * 1024;
const GLB_MAGIC = 0x46546c67;

function clamp(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function writeAtomic(filePath: string, data: string | Buffer): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, filePath);
}

function detectImageMime(bytes: Uint8Array): { ext: string; mimeType: string } | null {
  if (bytes.byteLength < 12) return null;
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: '.png', mimeType: 'image/png' };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: '.jpg', mimeType: 'image/jpeg' };
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: '.webp', mimeType: 'image/webp' };
  }
  return null;
}

function sanitizeSettings(
  raw: Partial<StudioSettings> | null | undefined,
  defaultLocale: SupportedLocale,
): StudioSettings {
  const base = createDefaultSettings(defaultLocale);
  if (!raw || typeof raw !== 'object') return base;

  const bufferRaw = raw.audio?.bufferSize;
  const bufferSize =
    bufferRaw === 256 || bufferRaw === 512 || bufferRaw === 1024 ? bufferRaw : 256;

  const scenes: SceneProfile[] = Array.isArray(raw.scenes) && raw.scenes.length > 0
    ? raw.scenes.map((s) => ({
        id: String(s.id || 'scene'),
        name: String(s.name || 'Scene'),
        framing: {
          preset: s.framing?.preset === 'closeup' || s.framing?.preset === 'half_body'
            ? s.framing.preset
            : 'bust',
          locked: Boolean(s.framing?.locked),
          panX: clamp(s.framing?.panX, -5, 5, 0),
          panY: clamp(s.framing?.panY, -5, 5, 0),
          zoom: clamp(s.framing?.zoom, 0.25, 4, 1),
        },
        lighting: {
          preset:
            s.lighting?.preset === 'warm_studio' || s.lighting?.preset === 'cyber_neon_rim'
              ? s.lighting.preset
              : 'broadcast_neutral',
          customized: Boolean(s.lighting?.customized),
          exposure: clamp(s.lighting?.exposure, 0.5, 2.0, 1.1),
          key: {
            color: typeof s.lighting?.key?.color === 'string' ? s.lighting.key.color : '#FFFFFF',
            intensity: clamp(s.lighting?.key?.intensity, 0, 4, 1.85),
          },
          fill: {
            color: typeof s.lighting?.fill?.color === 'string' ? s.lighting.fill.color : '#DCE6FF',
            intensity: clamp(s.lighting?.fill?.intensity, 0, 4, 0.85),
          },
          rim: {
            color: typeof s.lighting?.rim?.color === 'string' ? s.lighting.rim.color : '#818CF8',
            intensity: clamp(s.lighting?.rim?.intensity, 0, 4, 1.2),
          },
        },
        backdrop: {
          mode:
            s.backdrop?.mode === 'chroma_green' ||
            s.backdrop?.mode === 'chroma_blue' ||
            s.backdrop?.mode === 'custom_hex' ||
            s.backdrop?.mode === 'custom_image'
              ? s.backdrop.mode
              : 'studio_dark',
          lastChromaMode:
            s.backdrop?.lastChromaMode === 'chroma_blue' ||
            s.backdrop?.lastChromaMode === 'custom_hex'
              ? s.backdrop.lastChromaMode
              : 'chroma_green',
          customHex:
            typeof s.backdrop?.customHex === 'string' ? s.backdrop.customHex : '#00FF00',
          imageFit: s.backdrop?.imageFit === 'contain' ? 'contain' : 'cover',
          imageBlurPx: clamp(s.backdrop?.imageBlurPx, 0, 20, 0),
        },
        pipVisible: Boolean(s.pipVisible),
        linkedVoicePresetId: s.linkedVoicePresetId ? String(s.linkedVoicePresetId) : null,
      }))
    : base.scenes;

  const customVoicePresets: CustomVoicePreset[] = Array.isArray(raw.customVoicePresets)
    ? raw.customVoicePresets.map((p) => ({
        id: String(p.id),
        name: String(p.name),
        baseEffect:
          p.baseEffect === 'ring_mod' ||
          p.baseEffect === 'sub_octave' ||
          p.baseEffect === 'warm_eq'
            ? p.baseEffect
            : 'none',
        effectMix: clamp(p.effectMix, 0, 1, 0),
        pitchSemitones: clamp(p.pitchSemitones, -12, 12, 0),
        formantShift: clamp(p.formantShift, -0.5, 0.5, 0),
        noiseGateDb: clamp(p.noiseGateDb, -70, -15, -48),
        voiceCleanup: Boolean(p.voiceCleanup),
        createdAt: String(p.createdAt || new Date().toISOString()),
        updatedAt: String(p.updatedAt || new Date().toISOString()),
      }))
    : [];

  return {
    schemaVersion: 1,
    language: raw.language ? normalizeLocale(raw.language) : base.language,
    firstRunCompleted: Boolean(raw.firstRunCompleted),
    alwaysOnTop: Boolean(raw.alwaysOnTop),
    minimizeToTray: Boolean(raw.minimizeToTray),
    allowMultiInstance: Boolean(raw.allowMultiInstance),
    autoUpdateCheck: Boolean(raw.autoUpdateCheck),
    performanceMode:
      raw.performanceMode === 'performance_30' ? 'performance_30' : 'smooth_60',
    avatarMode:
      raw.avatarMode === '2.5d' || raw.avatarMode === '2d' ? raw.avatarMode : '3d',
    pipVisible: raw.pipVisible !== undefined ? Boolean(raw.pipVisible) : base.pipVisible,
    lipSyncMode:
      raw.lipSyncMode === 'vision' || raw.lipSyncMode === 'audio' ? raw.lipSyncMode : 'hybrid',
    lookAtCamera: Boolean(raw.lookAtCamera),
    mirrorTracking:
      raw.mirrorTracking !== undefined ? Boolean(raw.mirrorTracking) : base.mirrorTracking,
    calibration: {
      active: Boolean(raw.calibration?.active),
      pitchRad: clamp(raw.calibration?.pitchRad, -1.5, 1.5, 0),
      yawRad: clamp(raw.calibration?.yawRad, -1.5, 1.5, 0),
      rollRad: clamp(raw.calibration?.rollRad, -1.5, 1.5, 0),
    },
    audio: {
      inputDeviceName: raw.audio?.inputDeviceName ?? null,
      outputDeviceName: raw.audio?.outputDeviceName ?? null,
      monitorOutputName: raw.audio?.monitorOutputName ?? null,
      // STRICT INVARIANT: monitorEnabled MUST ALWAYS reset to false on load/import/reset
      monitorEnabled: false,
      bufferSize,
      activePresetId: String(raw.audio?.activePresetId || 'bypass'),
      pitchSemitones: clamp(raw.audio?.pitchSemitones, -12, 12, 0),
      formantShift: clamp(raw.audio?.formantShift, -0.5, 0.5, 0),
      noiseGateDb: clamp(raw.audio?.noiseGateDb, -70, -15, -60),
      voiceCleanup: Boolean(raw.audio?.voiceCleanup),
      onnxModelPath: raw.audio?.onnxModelPath ?? null,
    },
    virtualCam: {
      resolution:
        raw.virtualCam?.resolution === '480p30' || raw.virtualCam?.resolution === '1080p30'
          ? raw.virtualCam.resolution
          : '720p30',
      mirrorOutput: Boolean(raw.virtualCam?.mirrorOutput),
    },
    recording: {
      mode: raw.recording?.mode === 'audio_only' ? 'audio_only' : 'video_audio',
      format:
        raw.recording?.format === 'mp4' ||
        raw.recording?.format === 'wav' ||
        raw.recording?.format === 'm4a'
          ? raw.recording.format
          : 'mkv',
      outputDir: typeof raw.recording?.outputDir === 'string' ? raw.recording.outputDir : '',
      encoder:
        raw.recording?.encoder === 'nvenc' ||
        raw.recording?.encoder === 'amf' ||
        raw.recording?.encoder === 'qsv' ||
        raw.recording?.encoder === 'libx264'
          ? raw.recording.encoder
          : 'auto',
      videoBitrateKbps: Math.round(clamp(raw.recording?.videoBitrateKbps, 500, 50000, 6000)),
      audioBitrateKbps: Math.round(clamp(raw.recording?.audioBitrateKbps, 64, 320, 160)),
    },
    streaming: {
      selectedTargetId: String(raw.streaming?.selectedTargetId || 'default'),
      platform:
        raw.streaming?.platform === 'twitch' || raw.streaming?.platform === 'custom'
          ? raw.streaming.platform
          : 'youtube',
      rtmpUrl:
        typeof raw.streaming?.rtmpUrl === 'string'
          ? raw.streaming.rtmpUrl
          : base.streaming.rtmpUrl,
      encoder:
        raw.streaming?.encoder === 'nvenc' ||
        raw.streaming?.encoder === 'amf' ||
        raw.streaming?.encoder === 'qsv' ||
        raw.streaming?.encoder === 'libx264'
          ? raw.streaming.encoder
          : 'auto',
      videoBitrateKbps: Math.round(clamp(raw.streaming?.videoBitrateKbps, 500, 25000, 4500)),
      audioBitrateKbps: Math.round(clamp(raw.streaming?.audioBitrateKbps, 64, 320, 160)),
    },
    studioMode: {
      enabled: Boolean(raw.studioMode?.enabled),
      previewQuality:
        raw.studioMode?.previewQuality === 'live' || raw.studioMode?.previewQuality === 'lightweight'
          ? raw.studioMode.previewQuality
          : 'auto',
      transitionType: raw.studioMode?.transitionType === 'cut' ? 'cut' : 'fade',
      transitionDurationMs: Math.round(
        clamp(raw.studioMode?.transitionDurationMs, 0, 2000, 300),
      ),
      previewSceneId: scenes.some((s) => s.id === raw.studioMode?.previewSceneId)
        ? String(raw.studioMode?.previewSceneId)
        : scenes[0].id,
      programSceneId: scenes.some((s) => s.id === raw.studioMode?.programSceneId)
        ? String(raw.studioMode?.programSceneId)
        : scenes[0].id,
    },
    activeSceneId: scenes.some((s) => s.id === raw.activeSceneId)
      ? String(raw.activeSceneId)
      : scenes[0].id,
    scenes,
    customVoicePresets,
    lastCustomVrmPath: raw.lastCustomVrmPath ?? null,
    lastBackdropPath: raw.lastBackdropPath ?? null,
  };
}

export class SettingsStore {
  private readonly userDataDir: string;
  private readonly settingsPath: string;
  private readonly secretsPath: string;
  private readonly avatarsDir: string;
  private readonly backdropsDir: string;
  private current: StudioSettings | null = null;
  private defaultLocale: SupportedLocale = 'en';

  constructor(userDataDir: string) {
    this.userDataDir = userDataDir;
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.secretsPath = path.join(userDataDir, 'secrets.json');
    this.avatarsDir = path.join(userDataDir, 'avatars');
    this.backdropsDir = path.join(userDataDir, 'backdrops');
  }

  get userData(): string {
    return this.userDataDir;
  }

  getCachedSettings(osLocale: SupportedLocale): StudioSettings {
    return this.current ?? this.loadSettings(osLocale);
  }

  loadSettings(osLocale: SupportedLocale): StudioSettings {
    this.defaultLocale = osLocale;
    if (!fs.existsSync(this.settingsPath)) {
      this.current = createDefaultSettings(osLocale);
      return this.current;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.settingsPath, 'utf8')) as Partial<StudioSettings>;
      this.current = sanitizeSettings(raw, osLocale);
    } catch {
      this.current = createDefaultSettings(osLocale);
    }
    this.current.audio.monitorEnabled = false;
    return this.current;
  }

  saveSettings(partial: Partial<StudioSettings>): StudioSettings {
    const base = this.current ?? this.loadSettings(this.defaultLocale);
    const merged: Partial<StudioSettings> = {
      ...base,
      ...partial,
      calibration: partial.calibration
        ? { ...base.calibration, ...partial.calibration }
        : base.calibration,
      audio: partial.audio ? { ...base.audio, ...partial.audio } : base.audio,
      virtualCam: partial.virtualCam
        ? { ...base.virtualCam, ...partial.virtualCam }
        : base.virtualCam,
      recording: partial.recording ? { ...base.recording, ...partial.recording } : base.recording,
      streaming: partial.streaming ? { ...base.streaming, ...partial.streaming } : base.streaming,
      studioMode: partial.studioMode
        ? { ...base.studioMode, ...partial.studioMode }
        : base.studioMode,
    };
    const sanitized = sanitizeSettings(merged, this.defaultLocale);
    writeAtomic(this.settingsPath, JSON.stringify(sanitized, null, 2));
    this.current = sanitized;
    return sanitized;
  }

  resetSettings(opts?: { deleteCustomVoicePresets?: boolean }): StudioSettings {
    const prev = this.current ?? this.loadSettings(this.defaultLocale);
    const defaults = createDefaultSettings(prev.language);
    if (!opts?.deleteCustomVoicePresets) {
      defaults.customVoicePresets = prev.customVoicePresets;
    }
    defaults.audio.monitorEnabled = false;

    // Remove persisted custom avatar & backdrop files
    try {
      const vrmFile = path.join(this.avatarsDir, 'last-custom.vrm');
      if (fs.existsSync(vrmFile)) fs.unlinkSync(vrmFile);
    } catch {
      // ignore
    }
    this.removeOldBackdrops();

    writeAtomic(this.settingsPath, JSON.stringify(defaults, null, 2));
    this.current = defaults;
    return defaults;
  }

  exportSettingsToFile(filePath: string): void {
    const current = this.current ?? this.loadSettings(this.defaultLocale);
    const sanitized = sanitizeSettings(current, this.defaultLocale);
    sanitized.audio.monitorEnabled = false;
    writeAtomic(filePath, JSON.stringify(sanitized, null, 2));
  }

  importSettingsFromFile(filePath: string): StudioSettings {
    const rawText = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Settings JSON root must be an object.');
    }
    delete parsed.streamKey;
    delete parsed.token;
    const sanitized = sanitizeSettings(parsed as Partial<StudioSettings>, this.defaultLocale);
    sanitized.audio.monitorEnabled = false;
    writeAtomic(this.settingsPath, JSON.stringify(sanitized, null, 2));
    this.current = sanitized;
    return sanitized;
  }

  // --- Windows DPAPI Stream Key Encryption ---
  private readSecretsMap(): Record<string, string> {
    if (!fs.existsSync(this.secretsPath)) return {};
    try {
      const obj = JSON.parse(fs.readFileSync(this.secretsPath, 'utf8'));
      return obj && typeof obj === 'object' ? (obj as Record<string, string>) : {};
    } catch {
      return {};
    }
  }

  setStreamKey(targetId: string, rawKey: string): { ok: boolean } {
    const map = this.readSecretsMap();
    const trimmed = rawKey.trim();
    if (!trimmed) {
      delete map[targetId];
      writeAtomic(this.secretsPath, JSON.stringify(map, null, 2));
      return { ok: true };
    }
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('OS encryption (DPAPI) is unavailable; refusing plaintext stream key storage.');
    }
    const encrypted = safeStorage.encryptString(trimmed).toString('base64');
    map[targetId] = encrypted;
    writeAtomic(this.secretsPath, JSON.stringify(map, null, 2));
    return { ok: true };
  }

  hasStreamKey(targetId: string): boolean {
    const map = this.readSecretsMap();
    return Boolean(map[targetId]);
  }

  getDecryptedStreamKey(targetId: string): string | null {
    const map = this.readSecretsMap();
    const encoded = map[targetId];
    if (!encoded || !safeStorage.isEncryptionAvailable()) return null;
    try {
      return safeStorage.decryptString(Buffer.from(encoded, 'base64'));
    } catch {
      return null;
    }
  }

  clearStreamKey(targetId: string): void {
    const map = this.readSecretsMap();
    if (targetId in map) {
      delete map[targetId];
      writeAtomic(this.secretsPath, JSON.stringify(map, null, 2));
    }
  }

  // --- Binary Asset Persistence ---
  saveVrm(bytes: Uint8Array, fileName: string): LoadedBinaryAsset {
    if (!fileName.toLowerCase().endsWith('.vrm')) {
      throw new Error('File must have a .vrm extension.');
    }
    if (bytes.byteLength <= 12 || bytes.byteLength > MAX_VRM_BYTES) {
      throw new Error('VRM file must be between 13 bytes and 100 MB.');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== GLB_MAGIC) {
      throw new Error('Invalid GLB/VRM header magic.');
    }
    const dest = path.join(this.avatarsDir, 'last-custom.vrm');
    writeAtomic(dest, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    this.saveSettings({ lastCustomVrmPath: dest });
    return { fileName, path: dest, bytes };
  }

  loadLastVrm(): LoadedBinaryAsset | null {
    const src = path.join(this.avatarsDir, 'last-custom.vrm');
    if (!fs.existsSync(src)) return null;
    try {
      const buf = fs.readFileSync(src);
      if (buf.byteLength <= 12 || buf.byteLength > MAX_VRM_BYTES) return null;
      if (buf.readUInt32LE(0) !== GLB_MAGIC) return null;
      return {
        fileName: 'last-custom.vrm',
        path: src,
        bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
      };
    } catch {
      return null;
    }
  }

  private removeOldBackdrops(): void {
    if (!fs.existsSync(this.backdropsDir)) return;
    try {
      for (const name of fs.readdirSync(this.backdropsDir)) {
        if (name.startsWith('last-backdrop.')) {
          fs.unlinkSync(path.join(this.backdropsDir, name));
        }
      }
    } catch {
      // ignore
    }
  }

  saveBackdropImage(bytes: Uint8Array, fileName: string): LoadedImageAsset {
    const lower = fileName.toLowerCase();
    if (
      !lower.endsWith('.png') &&
      !lower.endsWith('.jpg') &&
      !lower.endsWith('.jpeg') &&
      !lower.endsWith('.webp')
    ) {
      throw new Error('Image must be .png, .jpg, .jpeg, or .webp.');
    }
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_BACKDROP_BYTES) {
      throw new Error('Image must be 20 MB or smaller.');
    }
    const info = detectImageMime(bytes);
    if (!info) {
      throw new Error('Invalid image header bytes.');
    }
    this.removeOldBackdrops();
    const dest = path.join(this.backdropsDir, `last-backdrop${info.ext}`);
    writeAtomic(dest, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    this.saveSettings({ lastBackdropPath: dest });
    return { fileName, path: dest, mimeType: info.mimeType, bytes };
  }

  loadLastBackdropImage(): LoadedImageAsset | null {
    if (!fs.existsSync(this.backdropsDir)) return null;
    try {
      const files = fs.readdirSync(this.backdropsDir).filter((n) => n.startsWith('last-backdrop.'));
      if (files.length === 0) return null;
      const src = path.join(this.backdropsDir, files[0]);
      const buf = fs.readFileSync(src);
      const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      const info = detectImageMime(bytes);
      if (!info) return null;
      return { fileName: files[0], path: src, mimeType: info.mimeType, bytes };
    } catch {
      return null;
    }
  }
}
