# Data Models, Settings Schema & ONNX Manifest Specification

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`
- **Status:** Finalized Blueprint (Awaiting 2× Confirmed Authorization for Phase 2)

---

## 1. `userData/settings.json` Schema (`schemaVersion: 1`)

Electron Main (`electron/settingsStore.ts`) owns atomic read/write persistence at `path.join(app.getPath('userData'), 'settings.json')`, alongside binary user assets in `userData/avatars/last-custom.vrm`, `userData/backdrops/last-backdrop.<ext>`, and DPAPI-encrypted stream keys in `userData/secrets.json`.

### 1.1 TypeScript Interface (`StudioSettings`)

```ts
export type SupportedLocale =
  | 'en' | 'id' | 'ja' | 'ko' | 'zh-CN'
  | 'es' | 'pt-BR' | 'fr' | 'de' | 'ru';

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
export type BackdropMode = 'studio_dark' | 'chroma_green' | 'chroma_blue' | 'custom_hex' | 'custom_image';
export type ImageFitMode = 'cover' | 'contain';
export type VirtualCamResolution = '480p30' | '720p30' | '1080p30';

export interface LightChannelConfig {
  color: string;     // #RRGGBB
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
  lastChromaMode: 'chroma_green' | 'chroma_blue' | 'custom_hex';
  customHex: string;
  imageFit: ImageFitMode;    // default 'cover'
  imageBlurPx: number;       // 0 .. 20
}

export interface CustomVoicePreset {
  id: string;
  name: string;
  baseEffect: CharacterEffectType;
  effectMix: number;         // 0.0 .. 1.0
  pitchSemitones: number;    // -12.0 .. +12.0
  formantShift: number;      // -0.50 .. +0.50
  noiseGateDb: number;       // -70 .. -15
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
  performanceMode: 'smooth_60' | 'performance_30';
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
    monitorEnabled: false; // ALWAYS reset to false on load/import/recovery
    bufferSize: AudioBufferSize;
    activePresetId: BuiltinVoicePresetId | string;
    pitchSemitones: number;
    formantShift: number;
    noiseGateDb: number;
    voiceCleanup: boolean;
    onnxModelPath: string | null;
  };
  virtualCam: {
    resolution: VirtualCamResolution; // default '720p30'
    mirrorOutput: boolean;
  };
  recording: {
    mode: 'video_audio' | 'audio_only';
    format: 'mkv' | 'mp4' | 'wav' | 'm4a';
    outputDir: string;
    encoder: 'auto' | 'nvenc' | 'amf' | 'qsv' | 'libx264';
    videoBitrateKbps: number;
    audioBitrateKbps: number;
  };
  streaming: {
    selectedTargetId: string;
    platform: 'youtube' | 'twitch' | 'custom';
    rtmpUrl: string; // NOTE: Stream Key is NEVER stored here (uses safeStorage DPAPI)
    encoder: 'auto' | 'nvenc' | 'amf' | 'qsv' | 'libx264';
    videoBitrateKbps: number;
    audioBitrateKbps: number;
  };
  studioMode: {
    enabled: boolean;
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
```

### 1.2 Factory Default Values, Reset & Export/Import Invariants
1. **Monitor Safety Invariant:** Both `settings:load` and `settings:import` (and sidecar crash recovery) unconditionally clamp `audio.monitorEnabled = false`.
2. **Language Auto-Detection:** On first launch (`settings.json` absent), `language` initializes from Windows `app.getLocale()`, normalized to one of the 10 supported locales (defaulting to `'en'`).
3. **Reset Settings to Defaults (`ADR-28`):**
   - Resets visual, lighting, framing, backdrop (`Studio Dark`), buffer (`256`), performance (`smooth_60`), scenes, and avatar (`public/models/default.vrm`) to defaults.
   - Displays unchecked checkbox *"Also delete my Custom Voice Presets"*; unless ticked by the user, `customVoicePresets` is preserved across reset.
4. **Export / Import Sanitization:**
   - Export strips DPAPI-encrypted stream keys and writes clean formatted JSON (`schemaVersion: 1`).
   - Import validates JSON structure, rejects malformed files, clamps numeric ranges (e.g., `pitchSemitones ∈ [-12, 12]`, `imageBlurPx ∈ [0, 20]`), preserves or defaults missing `schemaVersion` fields safely, and forces `audio.monitorEnabled = false`.

---

## 2. Multi-Scene & Studio Mode Starter Profiles (`ADR-34`)

First launch seeds 4 ready-to-use `SceneProfile` pills (all user-editable/duplicatable):

| Scene ID | Default Name | Framing | Lighting Preset | Backdrop Mode | PiP |
| --- | --- | --- | --- | --- | --- |
| `scene_main` | `Main Studio` | `bust` | `broadcast_neutral` | `studio_dark` | `true` |
| `scene_chroma` | `Chroma Green` | `bust` | `broadcast_neutral` | `chroma_green` | `false` |
| `scene_closeup` | `Podcast Close-Up` | `closeup` | `warm_studio` | `studio_dark` | `false` |
| `scene_cyber` | `Cyber Stage` | `half_body` | `cyber_neon_rim` | `studio_dark` | `true` |

When **Studio Mode** is active:
- Edits to lighting, framing, backdrop, or scene selection update `Stage (Preview)` (`previewSceneId`) only.
- Clicking the center **Transition Pill** (`Cut` `0 ms` or `Fade` `300 ms`) atomically promotes `previewSceneId → programSceneId` (`On-Air Program`), interpolating camera/lighting/backdrop cross-fade when `Fade` is selected.

---

## 3. 9 Built-In Voice Changer Presets & Custom CRUD (`ADR-20`)

| Preset ID | Display Label (EN / ID) | `pitchSemitones` | `formantShift` | `noiseGateDb` | `voiceCleanup` | `effectType` (`effectMix`) | Intended Character |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `bypass` | `Bypass` / `Asli` | `0.0` | `0.00` | `-60` | `false` | `none` (`0.0`) | Zero-modification fast-path passthrough |
| `deep_male` | `Deep Male` / `Pria Berat` | `-3.5` | `-0.14` | `-48` | `true` | `none` (`0.0`) | Rich, chesty male narrator / radio voice |
| `female` | `Female` / `Wanita` | `+4.2` | `+0.18` | `-48` | `true` | `none` (`0.0`) | Brighter feminine formant & fundamental shift |
| `child` | `Child` / `Anak-Anak` | `+6.5` | `+0.26` | `-48` | `true` | `none` (`0.0`) | Youthful high-register character voice |
| `cartoon` | `Cartoon` / `Kartun` | `+9.5` | `+0.32` | `-48` | `true` | `none` (`0.0`) | Playful animated / chipmunk character |
| `monster` | `Monster` / `Monster` | `-6.5` | `-0.30` | `-50` | `false` | `sub_octave` (`0.45`) | Deep demonic growl with subtle sub-octave layer |
| `robot` | `Robot` / `Robot` | `-0.5` | `-0.08` | `-48` | `true` | `ring_mod` (`0.65`) | Metallic vocoder/ring-modulation synth voice |
| `studio_warm` | `Studio Warm` / `Studio Hangat` | `-0.5` | `-0.04` | `-46` | `true` | `warm_eq` (`0.50`) | Polished broadcast EQ (`80 Hz` HPF + `3:1` comp + warm low-shelf) |
| `onnx_custom` | `ONNX Custom` / `AI ONNX` | `0.0` *(model/f0 opt)* | `0.00` | `-48` | `true` | `none` | Neural conversion via DirectML/CPU `.onnx` (fail-closed guarded) |

- **Custom Preset CRUD:** Clicking **Save As Custom** saves a `CustomVoicePreset` with a unique ID; users can **Rename** or **Delete** custom presets at any time (built-in presets `bypass`..`onnx_custom` are read-only and reset sliders back to factory preset values when clicked).

---

## 4. Custom `.onnx` & `<model>.onnx.json` Manifest Contract (`ADR-21`, `ADR-22`)

### 4.1 Manifest JSON Schema (`<model_filename>.onnx.json`)
Placed alongside `<model>.onnx` (auto-discovered when picking the `.onnx` file):

```json
{
  "sample_rate": 48000,
  "block_size": 1024,
  "input_audio_name": "audio",
  "output_audio_name": "converted_audio",
  "input_layout": "[1,T]",
  "pitch_input_name": "pitch_shift",
  "pitch_mode": "semitones",
  "normalize": false
}
```

*(This exact template is copied to the clipboard when the user clicks **"Copy Sample `.onnx.json`"** in the ONNX panel.)*

| Field | Required | Default / Auto-Inspection Fallback | Validation Constraint |
| --- | --- | --- | --- |
| `sample_rate` | Optional | Defaults to `48000` (if `!= 48000`, `scipy.signal.resample_poly` converts input & output automatically) | Integer `8000` .. `96000` |
| `block_size` | Optional | Auto-read from model input fixed dim `T`, or falls back to `1024` chunk accumulator | Integer `128` .. `16384` |
| `input_audio_name` | Optional | First `float32` tensor with rank 2 `[1, T]` or rank 3 `[1, 1, T]` | Must exist in `session.get_inputs()` |
| `output_audio_name` | Optional | First `float32` output tensor with rank 2 or 3 | Must exist in `session.get_outputs()` |
| `input_layout` | Optional | Inferred from input tensor shape (`[1,T]` vs `[1,1,T]`) | `"[1,T]"` or `"[1,1,T]"` |
| `pitch_input_name` | Optional | Auto-matched if scalar/1D second input (`pitch` / `f0_up_key` / `pitch_shift`) exists | Float/Int scalar or `[1]` tensor |
| `pitch_mode` | Optional | `"semitones"` | `"semitones"` \| `"ratio"` |
| `normalize` | Optional | `false` | Boolean (peak-normalize output block safely) |

### 4.2 ONNX Fail-Closed State Machine

```mermaid
stateDiagram-v2
    [*] --> DSPMode : Startup (or user selects DSP preset)
    DSPMode --> LoadingONNX : User selects onnx_custom + .onnx path
    LoadingONNX --> ONNXReady : Valid session + manifest/tensors OK
    LoadingONNX --> FailClosedMuted : Corrupt file / Mismatch / Exception (emit onnx_error)
    ONNXReady --> ONNXReady : Streaming blocks OK (DmlExecutionProvider -> CPU)
    ONNXReady --> FailClosedMuted : Runtime error or NaN/Inf output (emit onnx_error)
    FailClosedMuted --> LoadingONNX : User picks new valid .onnx model
    FailClosedMuted --> DSPMode : User switches to DSP preset (e.g. Bypass)
```

> [!CAUTION]
> Inside `FailClosedMuted`, **virtual mic output AND the `broadcast_encoder.py` audio bus remain muted (`0.0`)** even if Soft Mute (`M`) is OFF — raw microphone audio is **never** passed through.
