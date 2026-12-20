---
name: vrm-avatar-pipeline
description: >-
  Use this skill when working on MediaPipe Face Landmarker vision tracking,
  offline WASM/task assets, procedural VRM 1.0 generation, @pixiv/three-vrm v3
  loading or rigging, eye-gaze tracking, Hybrid/Vision/Audio lip-sync, lighting
  presets, framing presets/Camera Lock, Chroma Key backdrops, studio hotkeys,
  first-run onboarding, or avatar Vitest tests.
---

# VRM Avatar & Vision Pipeline Runbook

## Key Invariants
1. **100% Offline Assets:** Bundle MediaPipe WASM files and `face_landmarker.task` into `public/mediapipe/` via `scripts/fetch-mediapipe-assets.mjs` so Electron `file://` builds work without internet access. Keep `base: './'` in `vite.config.ts`.
2. **Valid Default VRM 1.0:** `scripts/generate-default-vrm.mjs` produces `public/models/default.vrm` as a **Stylized Cyberpunk/Broadcast Bot-Mascot** bust (expressive visor head, glowing eyes, crisp animated mouth/viseme morphs, studio headset + shoulders) with valid GLB v2 headers, 4-byte chunk alignment, all 15 mandatory `VRMC_vrm` humanoid bones (`hips`, `spine`, `head`, limbs), and `VRMC_vrm.expressions.preset` bindings (`aa`, `ih`, `ou`, `ee`, `oh`, `blinkLeft`, `blinkRight`, `happy`, `angry`, `sad`, `surprised`).
3. **Custom `.vrm` Validation (`src/avatar/vrmLoader.ts`):**
   - Require `.vrm` extension (case-insensitive).
   - Enforce `12 < byteLength <= 100 * 1024 * 1024` (100 MB).
   - Verify little-endian GLB magic `0x46546C67` (`"glTF"`).
   - Call `VRMUtils.rotateVRM0(vrm)` on load and `VRMUtils.deepDispose(prev.scene)` on swap.
4. **Rigging, Eye Gaze, Mirror Tracking, Calibration & Face-Loss Idle (`src/vision/poseMath.ts`, `src/avatar/vrmRig.ts`):**
   - Clamp head pose (`pitch`, `yaw`, `roll`) and smooth with `1 - Math.exp(-lambda * dt)`.
   - Support an independent **Mirror Tracking** toggle and **Neutral Face Angle Calibration** (`R` / "Calibrate & Reset" captures resting head pitch/yaw/roll offset `(0°/0°/0°)`; separate "Clear Calibration" button clears offset).
   - Split normalized bone rotation 70% to `vrm.humanoid.getNormalizedBoneNode('head')` and 30% to `vrm.humanoid.getNormalizedBoneNode('neck')`.
   - Wire MediaPipe eye gaze (`eyeLookIn/Out/Up/Down`) to VRM `lookAt`/eye bones with damping, plus a **"Look at Camera"** presenter eye-contact toggle.
   - Drive facial weights via `vrm.expressionManager.setValue(...)` and call `vrm.update(dt)`.
   - On face loss (`> 0.5s` without tracking or webcam off), ease smoothly back to neutral pose with gentle idle breathing and periodic natural blinks.
5. **Selectable Lip-Sync (`Hybrid` default / `Vision` / `Audio`):**
   - `Hybrid`: uses MediaPipe mouth blendshapes when face is tracked and smoothly blends/falls back to Python sidecar `inputDb` mic RMS volume when webcam is off or mouth is occluded.
   - `Vision`: MediaPipe mouth shapes only.
   - `Audio`: drives visemes from mic RMS telemetry even when webcam tracking is active.
6. **Lighting, Framing, Backdrops & Hotkeys (`src/avatar/AvatarScene.ts`, `src/components/AvatarViewport.tsx`):**
   - Provide 3 studio lighting presets (`Broadcast Neutral`, `Warm Studio`, `Cyber Neon Rim`) + Exposure/Brightness slider **+ collapsible "Advanced Lighting"** (custom per-light hex color & intensity sliders for Key, Fill, and Rim lights + **Reset to Preset** button, persisted in `userData`).
   - Auto-frame around VRM head bone on load, provide quick presets (`Close-Up`, `Bust`, `Half-Body`), allow mouse pan/zoom with a **Camera Lock** toggle (`R` triggers Calibrate & Reset).
   - Support 60 FPS backdrop modes: `Studio Dark`, Green Screen (`#00FF00`), Blue Screen (`#0000FF`), Custom Hex color picker, and **Custom Background Image** (`.png`/`.jpg`/`.jpeg`/`.webp`, `<= 20 MB`, persisted in `userData/backdrops/last-backdrop.<ext>` with `Studio Dark` fallback, default **`Cover`** mode + **`Cover`/`Contain` Fit toggle** + lightweight **Blur** slider); `G` toggles active normal backdrop (`Studio Dark` / Custom Image) ↔ active Chroma Key color.
   - Support optional `720p30` (default) / `480p30` (low-CPU) / `1080p30` (with `"High GPU"` label + live FPS/frame-drop badge) RGBA readback + separate **Mirror Virtual Camera Output** toggle (`FV01`, dropped on backpressure).
   - Cap WebGL `devicePixelRatio <= 2`, provide **`Smooth 60 FPS` (default)** vs **`Performance Mode` (`30 FPS` preview + `DPR 1x`)**, and automatically pause WebGL rendering when minimized to System Tray **except when Virtual Camera is active**.
   - Support in-app hotkeys (`M`: Soft Mute, `G`: Chroma Key toggle, `R`: Calibrate & Reset Pose/Camera, `P`: Toggle PiP, `1`–`4`: optional toggle ON/OFF expression overrides while default mode stays 100% automatic 52-ARKit camera detection and keeps lip-sync & blinks active on top) ignored whenever focus is inside text/select/slider inputs.
7. **First-Run Onboarding, Modern Broadcast Deck Layout & Graceful Fallbacks:**
   - Organize the UI as an original **Modern Broadcast Deck** (non-OBS-clone): top floating **Scene Pill Strip** (each scene saves framing, lighting, backdrop/image, PiP, & optional voice preset link), toggleable **Studio Mode** (`Stage Preview` → glowing `Cut / Fade` Transition Pill → `On-Air Program`), **3-Tab Right Inspector** (`Voice`, `Avatar & Scene`, `Broadcast & Devices`), and bottom floating **Transport Pill Bar** (`Stream`, `Record`, `VCam`, `Studio Mode`, `Soft Mute`, `Calibrate R`, live VU & bitrate/FPS).
   - Graceful Degradation: when webcam is missing or busy, keep **Audio-Only / Idle Avatar** mode active (idle breathing, blinks, `Audio` lip-sync, and Audio-Only Recording) with zero crash; auto-recover from `webglcontextlost`.
   - Detect webcam/audio USB & Bluetooth disconnects automatically (`devicechange` + sidecar `device_disconnected`), keep audio output fail-safe silent, show a warning banner with **Reconnect** + auto-recover, and provide an **inline quick Input/Output/Webcam switcher**.
   - When `userData/settings.json` is absent or `firstRunCompleted` is `false` on first launch, open straight into the live Studio UI with a compact, dismissible **First-Run Setup Checklist** modal showing live Webcam, Mic, VB-Cable, and Virtual Cam status plus a *"Don't show again"* toggle.
8. **10-Language Offline Localization (`src/i18n/`):** Bundle typed offline JSON locales (`en`, `id` mandatory + `ja`, `ko`, `zh-CN`, `es`, `pt-BR`, `fr`, `de`, `ru`), auto-detect Windows OS locale on first launch (`en` fallback), synchronize Electron System Tray menu labels, and persist selected `language` in `userData/settings.json`.

## Verification
1. Run `npm run typecheck`
2. Run `npm test` (confirming `poseMath`, `vrmLoader` against `default.vrm`, `vrmRig`, `hotkeys`, `sidecarClient`, `deviceCapabilities`, and `i18n.test.ts` key parity across all 10 locales pass).

## Verified Phase 4 Additions
- **3 Avatar Render Modes (`3D` / `2.5D` / `2D`):** `AvatarScene.ts` supports `'3d'` and `'2.5d'` (flattened `22°` FOV + parallax framing) and disposes `bgQuadGeometry`. `Avatar2DCanvas.ts` provides a zero-WebGL `2D` PNGTuber canvas (procedural Bot-Mascot 2D + custom `Idle`/`Talk`/`Blink` sprites) with full backdrop support and `FV01` RGBA readback.
- **Device-Tier Auto-Detection:** `src/vision/deviceCapabilities.ts` classifies host WebGL2/GPU/CPU cores into `low`/`medium`/`high` to recommend `avatarMode`, `performanceMode`, and Studio Mode `previewQuality` (`auto`/`live`/`lightweight`).
- **Cross-Realm `ArrayBuffer` Guard:** `vrmLoader.ts` ensures buffers passed to `GLTFLoader.parse()` belong to the active JS realm so Vitest/jsdom parses Node `readFileSync()` `.vrm` files cleanly.
