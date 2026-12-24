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
export type ChromaBackdropMode = 'chroma_green' | 'chroma_blue' | 'custom_hex';
export type ImageFitMode = 'cover' | 'contain';
export type VirtualCamResolution = '480p30' | '720p30' | '1080p30';
export type RecordingMode = 'video_audio' | 'audio_only';
export type RecordingFormat = 'mkv' | 'mp4' | 'wav' | 'm4a';
export type EncoderOption = 'auto' | 'nvenc' | 'amf' | 'qsv' | 'libx264';
export type StreamPlatform = 'youtube' | 'twitch' | 'custom';
export type PerformanceMode = 'smooth_60' | 'performance_30';
export type AvatarRenderMode = '3d' | '2.5d' | '2d';
export type StudioPreviewQuality = 'auto' | 'live' | 'lightweight';
export type EmotionOverrideId = 'happy' | 'angry' | 'sad' | 'surprised';

export interface LightChannelConfig {
  color: string; // #RRGGBB
  intensity: number; // 0.0 .. 4.0
}

export interface LightingSettings {
  preset: LightingPresetId;
  customized: boolean;
  exposure: number; // 0.5 .. 2.0 (default 1.1)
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
  lastChromaMode: ChromaBackdropMode;
  customHex: string;
  imageFit: ImageFitMode; // default 'cover'
  imageBlurPx: number; // 0 .. 20
}

export interface CustomVoicePreset {
  id: string;
  name: string;
  baseEffect: CharacterEffectType;
  effectMix: number; // 0.0 .. 1.0
  pitchSemitones: number; // -12.0 .. +12.0
  formantShift: number; // -0.50 .. +0.50
  noiseGateDb: number; // -70 .. -15
  voiceCleanup: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BuiltinVoicePresetDef {
  id: BuiltinVoicePresetId;
  pitchSemitones: number;
  formantShift: number;
  noiseGateDb: number;
  voiceCleanup: boolean;
  effectType: CharacterEffectType;
  effectMix: number;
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

export interface CalibrationOffset {
  active: boolean;
  pitchRad: number;
  yawRad: number;
  rollRad: number;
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
  calibration: CalibrationOffset;
  audio: {
    inputDeviceName: string | null;
    outputDeviceName: string | null;
    monitorOutputName: string | null;
    monitorEnabled: boolean; // ALWAYS forced to false on load/import/reset/recovery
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
    rtmpUrl: string; // Stream Key is NEVER stored here (uses safeStorage DPAPI)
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

export interface AudioDeviceInfo {
  id: number;
  name: string;
  hostApi: string;
  maxChannels: number;
  defaultSampleRate: number;
  isDefault: boolean;
  isVirtualCable: boolean;
}

export interface DriverProbeResult {
  vbCable: boolean;
  voiceMeeter: boolean;
  obsVirtualCam: boolean;
  unityCapture: boolean;
  virtualCam: boolean;
  ffmpeg: boolean;
  encoders: string[];
}

export type SidecarStatus = 'starting' | 'running' | 'restarting' | 'stopped' | 'failed';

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

export interface TelemetrySnapshot {
  inputDb: number;
  outputDb: number;
  latencyMs: number;
  backend: 'dsp' | 'onnx';
  muted: boolean;
  standbyMode: boolean;
  onnxFailClosed: boolean;
  vcamActive: boolean;
  vcamFps: number;
  vcamDroppedFrames: number;
  recording: boolean;
  recordingFile: string | null;
  recordingDurationSec: number;
  streaming: boolean;
  streamBitrateKbps: number;
  streamDroppedFrames: number;
  xruns: number;
}

export interface OnnxTensorInfo {
  name: string;
  shape: Array<number | string>;
  dtype: string;
}

export interface OnnxStatusSnapshot {
  loaded: boolean;
  provider: string | null;
  modelPath: string | null;
  manifestFound: boolean;
  sampleRate: number | null;
  blockSize: number | null;
  inputTensors: OnnxTensorInfo[];
  outputTensors: OnnxTensorInfo[];
}

export type OnnxErrorCode =
  | 'LOAD_FAILED'
  | 'MANIFEST_MISMATCH'
  | 'TENSOR_MISMATCH'
  | 'RUNTIME_ERROR';

export interface OnnxErrorEvent {
  code: OnnxErrorCode;
  message: string;
  muted: true;
}

export interface DeviceDisconnectedEvent {
  role: 'input' | 'output' | 'monitor' | 'webcam';
  deviceId: number | null;
  deviceName: string;
  reason: string;
  silenced: boolean;
}

export type BroadcastErrorCode =
  | 'FFMPEG_NOT_FOUND'
  | 'ENCODER_INIT_FAILED'
  | 'RTMP_CONNECT_FAILED'
  | 'DISK_FULL'
  | 'UNKNOWN';

export interface BroadcastErrorEvent {
  scope: 'record' | 'stream' | 'vcam';
  code: BroadcastErrorCode;
  message: string;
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

export interface FakeVisualAPI {
  getSidecarConfig(): Promise<SidecarConfigSnapshot>;
  restartSidecar(): Promise<SidecarConfigSnapshot>;
  getSidecarLogs(): Promise<string[]>;
  onSidecarLog(cb: (line: string) => void): () => void;
  onSidecarStatus(cb: (status: SidecarLifecycleEvent) => void): () => void;
  reportRendererError(payload: {
    source?: string;
    message: string;
    stack?: string;
    context?: string;
  }): void;
  openLogsFolder(): Promise<{ ok: boolean; path: string; error?: string }>;
  exportErrorLog(): Promise<{ canceled: boolean; filePath?: string; error?: string }>;
  loadSettings(): Promise<StudioSettings>;
  saveSettings(partial: Partial<StudioSettings>): Promise<StudioSettings>;
  resetSettings(opts?: { deleteCustomVoicePresets?: boolean }): Promise<StudioSettings>;
  exportSettings(): Promise<{ canceled: boolean; filePath?: string; error?: string }>;
  importSettings(): Promise<{ canceled: boolean; settings?: StudioSettings; error?: string }>;
  setStreamKey(targetId: string, rawKey: string): Promise<{ ok: boolean }>;
  hasStreamKey(targetId: string): Promise<{ exists: boolean }>;
  clearStreamKey(targetId: string): Promise<{ ok: boolean }>;
  dispatchStreamStart(
    payload: StreamStartRequestWithoutKey & { targetId: string },
  ): Promise<{ ok: boolean; error?: string }>;
  pickAndSaveVrm(): Promise<LoadedBinaryAsset | null>;
  saveDroppedVrm(bytes: Uint8Array, fileName: string): Promise<LoadedBinaryAsset>;
  loadLastVrm(): Promise<LoadedBinaryAsset | null>;
  pickAndSaveBackdropImage(): Promise<LoadedImageAsset | null>;
  saveDroppedBackdrop(bytes: Uint8Array, fileName: string): Promise<LoadedImageAsset>;
  loadLastBackdropImage(): Promise<LoadedImageAsset | null>;
  pickOnnxModel(): Promise<OnnxPickedModel | null>;
  pickRecordingDir(): Promise<string | null>;
  openRecordingFolder(): Promise<{ ok: boolean; path: string; error?: string }>;
  setAlwaysOnTop(enabled: boolean): Promise<boolean>;
  onTrayVisibilityChange(cb: (state: { hiddenInTray: boolean }) => void): () => void;
  onTraySoftMuteToggle?(cb: () => void): () => void;
  getOsLocale(): Promise<SupportedLocale>;
  syncTrayLabels(labels: {
    showStudio: string;
    softMute: string;
    quit: string;
    muted: boolean;
  }): void;
  openDriverUrl(
    driver: 'vbcable' | 'obs' | 'unitycapture' | 'bugReport' | 'releases',
  ): Promise<boolean>;
  onMenuAction(cb: (action: string) => void): () => void;
  checkForUpdates(): Promise<void>;
  downloadUpdate(): Promise<void>;
  quitAndInstall(): void;
  onUpdaterEvent(cb: (ev: UpdaterEvent) => void): () => void;
}

declare global {
  interface Window {
    fakeVisual?: FakeVisualAPI;
  }
}
