export type SupportedLocale =
  | 'en'
  | 'id'
  | 'ja'
  | 'ko'
  | 'zh-CN'
  | 'es'
  | 'pt-BR'
  | 'fr'
  | 'de'
  | 'ru';

export type BuiltinVoicePresetId =
  | 'bypass'
  | 'deep_male'
  | 'female'
  | 'child'
  | 'cartoon'
  | 'monster'
  | 'robot'
  | 'studio_warm'
  | 'onnx_custom';

export type CharacterEffectType = 'none' | 'ring_mod' | 'sub_octave' | 'warm_eq';
export type AudioBufferSize = 256 | 512 | 1024;
export type LipSyncMode = 'hybrid' | 'vision' | 'audio';
export type FramingPreset = 'closeup' | 'bust' | 'half_body';
export type LightingPresetId = 'broadcast_neutral' | 'warm_studio' | 'cyber_neon_rim';
export type BackdropMode =
  | 'studio_dark'
  | 'chroma_green'
  | 'chroma_blue'
  | 'custom_hex'
  | 'custom_image';
export type ImageFitMode = 'cover' | 'contain';
export type VirtualCamResolution = '480p30' | '720p30' | '1080p30';
export type RecordingMode = 'video_audio' | 'audio_only';
export type RecordingFormat = 'mkv' | 'mp4' | 'wav' | 'm4a';
export type EncoderOption = 'auto' | 'nvenc' | 'amf' | 'qsv' | 'libx264';
export type StreamPlatform = 'youtube' | 'twitch' | 'custom';
export type PerformanceMode = 'smooth_60' | 'performance_30';
export type AvatarRenderMode = '3d' | '2.5d' | '2d';
export type StudioPreviewQuality = 'auto' | 'live' | 'lightweight';
export type SidecarStatus = 'starting' | 'running' | 'restarting' | 'stopped' | 'failed';

export interface LightChannelConfig {
  color: string;
  intensity: number;
}

export interface LightingSettings {
  preset: LightingPresetId;
  customized: boolean;
  exposure: number;
  key: LightChannelConfig;
  fill: LightChannelConfig;
  rim: LightChannelConfig;
}

export interface FramingSettings {
  preset: FramingPreset;
  locked: boolean;
  panX: number;
  panY: number;
  zoom: number;
}

export interface BackdropSettings {
  mode: BackdropMode;
  lastChromaMode: 'chroma_green' | 'chroma_blue' | 'custom_hex';
  customHex: string;
  imageFit: ImageFitMode;
  imageBlurPx: number;
}

export interface CustomVoicePreset {
  id: string;
  name: string;
  baseEffect: CharacterEffectType;
  effectMix: number;
  pitchSemitones: number;
  formantShift: number;
  noiseGateDb: number;
  voiceCleanup: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SceneProfile {
  id: string;
  name: string;
  framing: FramingSettings;
  lighting: LightingSettings;
  backdrop: BackdropSettings;
  pipVisible: boolean;
  linkedVoicePresetId: string | null;
}

export interface StudioSettings {
  schemaVersion: 1;
  language: SupportedLocale;
  firstRunCompleted: boolean;
  alwaysOnTop: boolean;
  minimizeToTray: boolean;
  allowMultiInstance: boolean;
  autoUpdateCheck: boolean;
  performanceMode: PerformanceMode;
  avatarMode: AvatarRenderMode;
  pipVisible: boolean;
  lipSyncMode: LipSyncMode;
  lookAtCamera: boolean;
  mirrorTracking: boolean;
  calibration: {
    active: boolean;
    pitchRad: number;
    yawRad: number;
    rollRad: number;
  };
  audio: {
    inputDeviceName: string | null;
    outputDeviceName: string | null;
    monitorOutputName: string | null;
    monitorEnabled: boolean; // ALWAYS forced to false on load/import/reset/startup
    bufferSize: AudioBufferSize;
    activePresetId: BuiltinVoicePresetId | string;
    pitchSemitones: number;
    formantShift: number;
    noiseGateDb: number;
    voiceCleanup: boolean;
    onnxModelPath: string | null;
  };
  virtualCam: {
    resolution: VirtualCamResolution;
    mirrorOutput: boolean;
  };
  recording: {
    mode: RecordingMode;
    format: RecordingFormat;
    outputDir: string;
    encoder: EncoderOption;
    videoBitrateKbps: number;
    audioBitrateKbps: number;
  };
  streaming: {
    selectedTargetId: string;
    platform: StreamPlatform;
    rtmpUrl: string;
    encoder: EncoderOption;
    videoBitrateKbps: number;
    audioBitrateKbps: number;
  };
  studioMode: {
    enabled: boolean;
    previewQuality: StudioPreviewQuality;
    transitionType: 'cut' | 'fade';
    transitionDurationMs: number;
    previewSceneId: string;
    programSceneId: string;
  };
  activeSceneId: string;
  scenes: SceneProfile[];
  customVoicePresets: CustomVoicePreset[];
  lastCustomVrmPath: string | null;
  lastBackdropPath: string | null;
}

export interface SidecarConfigSnapshot {
  port: number;
  token: string;
  status: SidecarStatus;
  ffmpegAvailable: boolean;
  encoders: string[];
}

export interface SidecarLifecycleEvent {
  status: SidecarStatus;
  attempt: number;
  maxAttempts: number;
  message?: string;
}

export interface LoadedBinaryAsset {
  fileName: string;
  path: string;
  bytes: Uint8Array;
}

export interface LoadedImageAsset {
  fileName: string;
  path: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface OnnxPickedModel {
  path: string;
  manifestPath: string | null;
  manifestJson: string | null;
}

export interface StreamStartRequestWithoutKey {
  platform: StreamPlatform;
  rtmpUrl: string;
  width?: number;
  height?: number;
  fps?: 30 | 60;
  videoBitrateKbps?: number;
  audioBitrateKbps?: number;
  encoder?: EncoderOption;
}

export interface UpdaterEvent {
  state:
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error';
  version?: string;
  percent?: number;
  message?: string;
}

export const ALLOWLISTED_DRIVER_URLS = {
  vbcable: 'https://vb-audio.com/Cable/',
  obs: 'https://obsproject.com/',
  unitycapture: 'https://github.com/schellingb/UnityCapture',
  bugReport: 'https://github.com/KepomPong2816/fake-visual/issues/new?template=bug_report.yml',
  releases: 'https://github.com/KepomPong2816/fake-visual/releases',
} as const;

export type MenuActionId =
  | 'file:load-vrm'
  | 'file:load-backdrop'
  | 'file:load-onnx'
  | 'file:export-settings'
  | 'file:import-settings'
  | 'studio:soft-mute'
  | 'studio:calibrate'
  | 'studio:clear-calibration'
  | 'studio:chroma-key'
  | 'studio:toggle-pip'
  | 'studio:toggle-studio-mode'
  | 'studio:avatar-3d'
  | 'studio:avatar-25d'
  | 'studio:avatar-2d'
  | 'studio:expr-happy'
  | 'studio:expr-angry'
  | 'studio:expr-sad'
  | 'studio:expr-surprised'
  | 'studio:expr-clear'
  | 'broadcast:toggle-vcam'
  | 'broadcast:toggle-record'
  | 'broadcast:toggle-stream'
  | 'broadcast:refresh-devices'
  | 'broadcast:restart-engine'
  | 'broadcast:reset-settings'
  | 'view:toggle-always-on-top'
  | 'view:toggle-diagnostics'
  | 'view:perf-60'
  | 'view:perf-30'
  | 'help:setup-checklist'
  | 'help:shortcuts'
  | 'help:check-updates'
  | 'help:about';

export function normalizeLocale(raw?: unknown): SupportedLocale {
  if (typeof raw !== 'string') return 'en';
  const lower = raw.trim().replace(/_/g, '-').toLowerCase();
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
  return 'en';
}

const LIGHTING_DEFAULTS: Record<LightingPresetId, LightingSettings> = {
  broadcast_neutral: {
    preset: 'broadcast_neutral',
    customized: false,
    exposure: 1.1,
    key: { color: '#FFFFFF', intensity: 1.85 },
    fill: { color: '#DCE6FF', intensity: 0.85 },
    rim: { color: '#818CF8', intensity: 1.2 },
  },
  warm_studio: {
    preset: 'warm_studio',
    customized: false,
    exposure: 1.15,
    key: { color: '#FFE4C4', intensity: 2.0 },
    fill: { color: '#FDE68A', intensity: 0.9 },
    rim: { color: '#F97316', intensity: 1.35 },
  },
  cyber_neon_rim: {
    preset: 'cyber_neon_rim',
    customized: false,
    exposure: 1.05,
    key: { color: '#E0F2FE', intensity: 1.5 },
    fill: { color: '#C084FC', intensity: 0.95 },
    rim: { color: '#22D3EE', intensity: 2.4 },
  },
};

function cloneLight(preset: LightingPresetId): LightingSettings {
  const p = LIGHTING_DEFAULTS[preset];
  return {
    preset: p.preset,
    customized: false,
    exposure: p.exposure,
    key: { ...p.key },
    fill: { ...p.fill },
    rim: { ...p.rim },
  };
}

export function createDefaultScenes(): SceneProfile[] {
  return [
    {
      id: 'scene_main',
      name: 'Main Studio',
      framing: { preset: 'bust', locked: false, panX: 0, panY: 0, zoom: 1 },
      lighting: cloneLight('broadcast_neutral'),
      backdrop: {
        mode: 'studio_dark',
        lastChromaMode: 'chroma_green',
        customHex: '#00FF00',
        imageFit: 'cover',
        imageBlurPx: 0,
      },
      pipVisible: true,
      linkedVoicePresetId: null,
    },
    {
      id: 'scene_chroma',
      name: 'Chroma Green',
      framing: { preset: 'bust', locked: false, panX: 0, panY: 0, zoom: 1 },
      lighting: cloneLight('broadcast_neutral'),
      backdrop: {
        mode: 'chroma_green',
        lastChromaMode: 'chroma_green',
        customHex: '#00FF00',
        imageFit: 'cover',
        imageBlurPx: 0,
      },
      pipVisible: false,
      linkedVoicePresetId: null,
    },
    {
      id: 'scene_closeup',
      name: 'Podcast Close-Up',
      framing: { preset: 'closeup', locked: false, panX: 0, panY: 0, zoom: 1 },
      lighting: cloneLight('warm_studio'),
      backdrop: {
        mode: 'studio_dark',
        lastChromaMode: 'chroma_green',
        customHex: '#00FF00',
        imageFit: 'cover',
        imageBlurPx: 0,
      },
      pipVisible: false,
      linkedVoicePresetId: null,
    },
    {
      id: 'scene_cyber',
      name: 'Cyber Stage',
      framing: { preset: 'half_body', locked: false, panX: 0, panY: 0, zoom: 1 },
      lighting: cloneLight('cyber_neon_rim'),
      backdrop: {
        mode: 'studio_dark',
        lastChromaMode: 'chroma_blue',
        customHex: '#0000FF',
        imageFit: 'cover',
        imageBlurPx: 0,
      },
      pipVisible: true,
      linkedVoicePresetId: null,
    },
  ];
}

export function createDefaultSettings(locale: SupportedLocale = 'en'): StudioSettings {
  const scenes = createDefaultScenes();
  return {
    schemaVersion: 1,
    language: locale,
    firstRunCompleted: false,
    alwaysOnTop: false,
    minimizeToTray: false,
    allowMultiInstance: false,
    autoUpdateCheck: false,
    performanceMode: 'smooth_60',
    avatarMode: '3d',
    pipVisible: true,
    lipSyncMode: 'hybrid',
    lookAtCamera: false,
    mirrorTracking: true,
    calibration: {
      active: false,
      pitchRad: 0,
      yawRad: 0,
      rollRad: 0,
    },
    audio: {
      inputDeviceName: null,
      outputDeviceName: null,
      monitorOutputName: null,
      monitorEnabled: false,
      bufferSize: 256,
      activePresetId: 'bypass',
      pitchSemitones: 0,
      formantShift: 0,
      noiseGateDb: -60,
      voiceCleanup: false,
      onnxModelPath: null,
    },
    virtualCam: {
      resolution: '720p30',
      mirrorOutput: false,
    },
    recording: {
      mode: 'video_audio',
      format: 'mkv',
      outputDir: '',
      encoder: 'auto',
      videoBitrateKbps: 6000,
      audioBitrateKbps: 160,
    },
    streaming: {
      selectedTargetId: 'default',
      platform: 'youtube',
      rtmpUrl: 'rtmps://a.rtmps.youtube.com/live2',
      encoder: 'auto',
      videoBitrateKbps: 4500,
      audioBitrateKbps: 160,
    },
    studioMode: {
      enabled: false,
      previewQuality: 'auto',
      transitionType: 'fade',
      transitionDurationMs: 300,
      previewSceneId: scenes[0].id,
      programSceneId: scenes[0].id,
    },
    activeSceneId: scenes[0].id,
    scenes,
    customVoicePresets: [],
    lastCustomVrmPath: null,
    lastBackdropPath: null,
  };
}
