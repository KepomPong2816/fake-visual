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
const MAX_SETTINGS_JSON_BYTES = 5 * 1024 * 1024;
const MAX_SCENES = 32;
const MAX_CUSTOM_PRESETS = 64;
const GLB_MAGIC = 0x46546c67;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function asNullableString(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed : null;
}

function asHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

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
  if (!isPlainObject(raw)) return base;

  const rawAudio = isPlainObject(raw.audio) ? (raw.audio as Partial<StudioSettings['audio']>) : {};
  const rawCal = isPlainObject(raw.calibration)
    ? (raw.calibration as Partial<StudioSettings['calibration']>)
    : {};
  const rawVcam = isPlainObject(raw.virtualCam)
    ? (raw.virtualCam as Partial<StudioSettings['virtualCam']>)
    : {};
  const rawRec = isPlainObject(raw.recording)
    ? (raw.recording as Partial<StudioSettings['recording']>)
    : {};
  const rawStream = isPlainObject(raw.streaming)
    ? (raw.streaming as Partial<StudioSettings['streaming']>)
    : {};
  const rawStudio = isPlainObject(raw.studioMode)
    ? (raw.studioMode as Partial<StudioSettings['studioMode']>)
    : {};

  const bufferRaw = rawAudio.bufferSize;
  const bufferSize =
    bufferRaw === 256 || bufferRaw === 512 || bufferRaw === 1024 ? bufferRaw : 256;

  const rawScenes = Array.isArray(raw.scenes)
    ? (raw.scenes.filter(isPlainObject).slice(0, MAX_SCENES) as Partial<SceneProfile>[])
    : [];

  const scenes: SceneProfile[] =
    rawScenes.length > 0
      ? rawScenes.map((s, idx) => {
          const fr: Record<string, unknown> = isPlainObject(s.framing) ? s.framing : {};
          const lt: Record<string, unknown> = isPlainObject(s.lighting) ? s.lighting : {};
          const lk: Record<string, unknown> = isPlainObject(lt.key) ? lt.key : {};
          const lf: Record<string, unknown> = isPlainObject(lt.fill) ? lt.fill : {};
          const lr: Record<string, unknown> = isPlainObject(lt.rim) ? lt.rim : {};
          const bd: Record<string, unknown> = isPlainObject(s.backdrop) ? s.backdrop : {};
          return {
            id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `scene-${idx + 1}`,
            name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : 'Scene',
            framing: {
              preset:
                fr.preset === 'closeup' || fr.preset === 'half_body' ? fr.preset : 'bust',
              locked: Boolean(fr.locked),
              panX: clamp(fr.panX, -5, 5, 0),
              panY: clamp(fr.panY, -5, 5, 0),
              zoom: clamp(fr.zoom, 0.25, 4, 1),
            },
            lighting: {
              preset:
                lt.preset === 'warm_studio' || lt.preset === 'cyber_neon_rim'
                  ? lt.preset
                  : 'broadcast_neutral',
              customized: Boolean(lt.customized),
              exposure: clamp(lt.exposure, 0.5, 2.0, 1.1),
              key: {
                color: asHexColor(lk.color, '#FFFFFF'),
                intensity: clamp(lk.intensity, 0, 4, 1.85),
              },
              fill: {
                color: asHexColor(lf.color, '#DCE6FF'),
                intensity: clamp(lf.intensity, 0, 4, 0.85),
              },
              rim: {
                color: asHexColor(lr.color, '#818CF8'),
                intensity: clamp(lr.intensity, 0, 4, 1.2),
              },
            },
            backdrop: {
              mode:
                bd.mode === 'chroma_green' ||
                bd.mode === 'chroma_blue' ||
                bd.mode === 'custom_hex' ||
                bd.mode === 'custom_image'
                  ? bd.mode
                  : 'studio_dark',
              lastChromaMode:
                bd.lastChromaMode === 'chroma_blue' || bd.lastChromaMode === 'custom_hex'
                  ? bd.lastChromaMode
                  : 'chroma_green',
              customHex: asHexColor(bd.customHex, '#00FF00'),
              imageFit: bd.imageFit === 'contain' ? 'contain' : 'cover',
              imageBlurPx: clamp(bd.imageBlurPx, 0, 20, 0),
            },
            pipVisible: Boolean(s.pipVisible),
            linkedVoicePresetId: asNullableString(s.linkedVoicePresetId),
          };
        })
      : base.scenes;

  const customVoicePresets: CustomVoicePreset[] = Array.isArray(raw.customVoicePresets)
    ? raw.customVoicePresets
        .filter(isPlainObject)
        .slice(0, MAX_CUSTOM_PRESETS)
        .filter(
          (p) =>
            typeof p.id === 'string' &&
            Boolean(p.id.trim()) &&
            typeof p.name === 'string' &&
            Boolean(p.name.trim()),
        )
        .map((p) => ({
          id: String(p.id).trim(),
          name: String(p.name).trim(),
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
          createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
          updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
        }))
    : [];

  return {
    schemaVersion: 1,
    language: raw.language !== undefined ? normalizeLocale(raw.language) : base.language,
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
      active: Boolean(rawCal.active),
      pitchRad: clamp(rawCal.pitchRad, -1.5, 1.5, 0),
      yawRad: clamp(rawCal.yawRad, -1.5, 1.5, 0),
      rollRad: clamp(rawCal.rollRad, -1.5, 1.5, 0),
    },
    audio: {
      inputDeviceName: asNullableString(rawAudio.inputDeviceName),
      outputDeviceName: asNullableString(rawAudio.outputDeviceName),
      monitorOutputName: asNullableString(rawAudio.monitorOutputName),
      // STRICT INVARIANT: monitorEnabled MUST ALWAYS reset to false on load/import/reset
      monitorEnabled: false,
      bufferSize,
      activePresetId:
        typeof rawAudio.activePresetId === 'string' && rawAudio.activePresetId.trim()
          ? rawAudio.activePresetId.trim()
          : 'bypass',
      pitchSemitones: clamp(rawAudio.pitchSemitones, -12, 12, 0),
      formantShift: clamp(rawAudio.formantShift, -0.5, 0.5, 0),
      noiseGateDb: clamp(rawAudio.noiseGateDb, -70, -15, -60),
      voiceCleanup: Boolean(rawAudio.voiceCleanup),
      onnxModelPath: asNullableString(rawAudio.onnxModelPath),
    },
    virtualCam: {
      resolution:
        rawVcam.resolution === '480p30' || rawVcam.resolution === '1080p30'
          ? rawVcam.resolution
          : '720p30',
      mirrorOutput: Boolean(rawVcam.mirrorOutput),
    },
    recording: {
      mode: rawRec.mode === 'audio_only' ? 'audio_only' : 'video_audio',
      format:
        rawRec.format === 'mp4' || rawRec.format === 'wav' || rawRec.format === 'm4a'
          ? rawRec.format
          : 'mkv',
      outputDir: typeof rawRec.outputDir === 'string' ? rawRec.outputDir : '',
      encoder:
        rawRec.encoder === 'nvenc' ||
        rawRec.encoder === 'amf' ||
        rawRec.encoder === 'qsv' ||
        rawRec.encoder === 'libx264'
          ? rawRec.encoder
          : 'auto',
      videoBitrateKbps: Math.round(clamp(rawRec.videoBitrateKbps, 500, 50000, 6000)),
      audioBitrateKbps: Math.round(clamp(rawRec.audioBitrateKbps, 64, 320, 160)),
    },
    streaming: {
      selectedTargetId:
        typeof rawStream.selectedTargetId === 'string' && rawStream.selectedTargetId.trim()
          ? rawStream.selectedTargetId.trim()
          : 'default',
      platform:
        rawStream.platform === 'twitch' || rawStream.platform === 'custom'
          ? rawStream.platform
          : 'youtube',
      rtmpUrl:
        typeof rawStream.rtmpUrl === 'string' ? rawStream.rtmpUrl : base.streaming.rtmpUrl,
      encoder:
        rawStream.encoder === 'nvenc' ||
        rawStream.encoder === 'amf' ||
        rawStream.encoder === 'qsv' ||
        rawStream.encoder === 'libx264'
          ? rawStream.encoder
          : 'auto',
      videoBitrateKbps: Math.round(clamp(rawStream.videoBitrateKbps, 500, 25000, 4500)),
      audioBitrateKbps: Math.round(clamp(rawStream.audioBitrateKbps, 64, 320, 160)),
    },
    studioMode: {
      enabled: Boolean(rawStudio.enabled),
      previewQuality:
        rawStudio.previewQuality === 'live' || rawStudio.previewQuality === 'lightweight'
          ? rawStudio.previewQuality
          : 'auto',
      transitionType: rawStudio.transitionType === 'cut' ? 'cut' : 'fade',
      transitionDurationMs: Math.round(clamp(rawStudio.transitionDurationMs, 0, 2000, 300)),
      previewSceneId: scenes.some((s) => s.id === rawStudio.previewSceneId)
        ? String(rawStudio.previewSceneId)
        : scenes[0].id,
      programSceneId: scenes.some((s) => s.id === rawStudio.programSceneId)
        ? String(rawStudio.programSceneId)
        : scenes[0].id,
    },
    activeSceneId: scenes.some((s) => s.id === raw.activeSceneId)
      ? String(raw.activeSceneId)
      : scenes[0].id,
    scenes,
    customVoicePresets,
    lastCustomVrmPath: asNullableString(raw.lastCustomVrmPath),
    lastBackdropPath: asNullableString(raw.lastBackdropPath),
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
    if (!isPlainObject(partial)) {
      return base;
    }
    const merged: Partial<StudioSettings> = {
      ...base,
      ...partial,
      calibration: isPlainObject(partial.calibration)
        ? { ...base.calibration, ...partial.calibration }
        : base.calibration,
      audio: isPlainObject(partial.audio) ? { ...base.audio, ...partial.audio } : base.audio,
      virtualCam: isPlainObject(partial.virtualCam)
        ? { ...base.virtualCam, ...partial.virtualCam }
        : base.virtualCam,
      recording: isPlainObject(partial.recording)
        ? { ...base.recording, ...partial.recording }
        : base.recording,
      streaming: isPlainObject(partial.streaming)
        ? { ...base.streaming, ...partial.streaming }
        : base.streaming,
      studioMode: isPlainObject(partial.studioMode)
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
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > MAX_SETTINGS_JSON_BYTES) {
      throw new Error('Settings JSON file must be a regular file of 5 MB or smaller.');
    }
    const rawText = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!isPlainObject(parsed)) {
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
    const clean: Record<string, string> = Object.create(null);
    if (!fs.existsSync(this.secretsPath)) return clean;
    try {
      const obj = JSON.parse(fs.readFileSync(this.secretsPath, 'utf8'));
      if (!isPlainObject(obj)) return clean;
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === 'string') {
          clean[k] = v;
        }
      }
      return clean;
    } catch {
      return clean;
    }
  }

  setStreamKey(targetId: string, rawKey: string): { ok: boolean } {
    if (typeof targetId !== 'string' || typeof rawKey !== 'string') {
      return { ok: false };
    }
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
    if (typeof targetId !== 'string') return false;
    const map = this.readSecretsMap();
    return Object.prototype.hasOwnProperty.call(map, targetId) && Boolean(map[targetId]);
  }

  getStreamKeyStatus(
    targetId: string,
  ): { status: 'ok'; key: string } | { status: 'missing' } | { status: 'decrypt_failed' } {
    const map = this.readSecretsMap();
    if (!Object.prototype.hasOwnProperty.call(map, targetId) || !map[targetId]) {
      return { status: 'missing' };
    }
    if (!safeStorage.isEncryptionAvailable()) {
      return { status: 'decrypt_failed' };
    }
    try {
      return {
        status: 'ok',
        key: safeStorage.decryptString(Buffer.from(map[targetId], 'base64')),
      };
    } catch {
      return { status: 'decrypt_failed' };
    }
  }

  getDecryptedStreamKey(targetId: string): string | null {
    const st = this.getStreamKeyStatus(targetId);
    return st.status === 'ok' ? st.key : null;
  }

  clearStreamKey(targetId: string): void {
    const map = this.readSecretsMap();
    if (Object.prototype.hasOwnProperty.call(map, targetId)) {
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
      const st = fs.statSync(src);
      if (!st.isFile() || st.size <= 12 || st.size > MAX_VRM_BYTES) return null;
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
      const files = fs
        .readdirSync(this.backdropsDir)
        .filter((n) => n.startsWith('last-backdrop.') && !n.endsWith('.tmp'));
      if (files.length === 0) return null;
      const src = path.join(this.backdropsDir, files[0]);
      const st = fs.statSync(src);
      if (!st.isFile() || st.size <= 0 || st.size > MAX_BACKDROP_BYTES) return null;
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
