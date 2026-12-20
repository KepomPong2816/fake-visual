import type {
  BuiltinVoicePresetDef,
  LightingPresetId,
  LightingSettings,
  SceneProfile,
  StudioSettings,
  SupportedLocale,
  VirtualCamResolution,
} from '../types/studio';

export const STUDIO_DARK_HEX = '#0B0E14';
export const CHROMA_GREEN_HEX = '#00FF00';
export const CHROMA_BLUE_HEX = '#0000FF';

export const MAX_VRM_BYTES = 100 * 1024 * 1024;
export const MAX_BACKDROP_IMAGE_BYTES = 20 * 1024 * 1024;

export const BUILTIN_VOICE_PRESETS: readonly BuiltinVoicePresetDef[] = [
  {
    id: 'bypass',
    pitchSemitones: 0.0,
    formantShift: 0.0,
    noiseGateDb: -60,
    voiceCleanup: false,
    effectType: 'none',
    effectMix: 0.0,
  },
  {
    id: 'deep_male',
    pitchSemitones: -3.5,
    formantShift: -0.14,
    noiseGateDb: -48,
    voiceCleanup: true,
    effectType: 'none',
    effectMix: 0.0,
  },
  {
    id: 'female',
    pitchSemitones: 4.2,
    formantShift: 0.18,
    noiseGateDb: -48,
    voiceCleanup: true,
    effectType: 'none',
    effectMix: 0.0,
  },
  {
    id: 'child',
    pitchSemitones: 6.5,
    formantShift: 0.26,
    noiseGateDb: -48,
    voiceCleanup: true,
    effectType: 'none',
    effectMix: 0.0,
  },
  {
    id: 'cartoon',
    pitchSemitones: 9.5,
    formantShift: 0.32,
    noiseGateDb: -48,
    voiceCleanup: true,
    effectType: 'none',
    effectMix: 0.0,
  },
  {
    id: 'monster',
    pitchSemitones: -6.5,
    formantShift: -0.3,
    noiseGateDb: -50,
    voiceCleanup: false,
    effectType: 'sub_octave',
    effectMix: 0.45,
  },
  {
    id: 'robot',
    pitchSemitones: -0.5,
    formantShift: -0.08,
    noiseGateDb: -48,
    voiceCleanup: true,
    effectType: 'ring_mod',
    effectMix: 0.65,
  },
  {
    id: 'studio_warm',
    pitchSemitones: -0.5,
    formantShift: -0.04,
    noiseGateDb: -46,
    voiceCleanup: true,
    effectType: 'warm_eq',
    effectMix: 0.5,
  },
  {
    id: 'onnx_custom',
    pitchSemitones: 0.0,
    formantShift: 0.0,
    noiseGateDb: -48,
    voiceCleanup: true,
    effectType: 'none',
    effectMix: 0.0,
  },
];

export const LIGHTING_PRESETS: Record<LightingPresetId, LightingSettings> = {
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

export function cloneLightingPreset(preset: LightingPresetId): LightingSettings {
  const p = LIGHTING_PRESETS[preset];
  return {
    preset: p.preset,
    customized: false,
    exposure: p.exposure,
    key: { ...p.key },
    fill: { ...p.fill },
    rim: { ...p.rim },
  };
}

export const VCAM_PROFILES: Record<
  VirtualCamResolution,
  { width: 854 | 1280 | 1920; height: 480 | 720 | 1080; fps: 30; highGpu: boolean }
> = {
  '480p30': { width: 854, height: 480, fps: 30, highGpu: false },
  '720p30': { width: 1280, height: 720, fps: 30, highGpu: false },
  '1080p30': { width: 1920, height: 1080, fps: 30, highGpu: true },
};

export function createDefaultScenes(): SceneProfile[] {
  return [
    {
      id: 'scene_main',
      name: 'Main Studio',
      framing: { preset: 'bust', locked: false, panX: 0, panY: 0, zoom: 1 },
      lighting: cloneLightingPreset('broadcast_neutral'),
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
      lighting: cloneLightingPreset('broadcast_neutral'),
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
      lighting: cloneLightingPreset('warm_studio'),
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
      lighting: cloneLightingPreset('cyber_neon_rim'),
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

export const SAMPLE_ONNX_MANIFEST_JSON = JSON.stringify(
  {
    sample_rate: 48000,
    block_size: 1024,
    input_audio_name: 'audio',
    output_audio_name: 'converted_audio',
    input_layout: '[1,T]',
    pitch_input_name: 'pitch_shift',
    pitch_mode: 'semitones',
    normalize: false,
  },
  null,
  2,
);

export const RTMP_DEFAULT_URLS = {
  youtube: 'rtmps://a.rtmps.youtube.com/live2',
  twitch: 'rtmp://live.twitch.tv/app',
  custom: '',
} as const;

export function createDefaultStudioSettings(locale: SupportedLocale = 'en'): StudioSettings {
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
      rtmpUrl: RTMP_DEFAULT_URLS.youtube,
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
