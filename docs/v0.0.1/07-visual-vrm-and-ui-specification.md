# Visual Pipeline, VRM Rigging, Broadcast Deck UI & i18n Specification

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`
- **Status:** Finalized Blueprint (Awaiting 2× Confirmed Authorization for Phase 2)

---

## 1. MediaPipe Face Landmarker & 52 ARKit → VRM 1.0 Mapping

### 1.1 Offline Initialization (`src/vision/faceTracker.ts`)
- **WASM Base Path:** `./mediapipe/wasm` (`FilesetResolver.forVisionTasks('./mediapipe/wasm')`).
- **Model Asset Path:** `./mediapipe/face_landmarker.task`.
- **Options:** `runningMode: 'VIDEO'`, `numFaces: 1`, `outputFaceBlendshapes: true`, `outputFacialTransformationMatrixes: true`, `minFaceDetectionConfidence: 0.5`, `minFacePresenceConfidence: 0.5`, `minTrackingConfidence: 0.5`.
- **Delegate Fallback:** Attempt `GPU` first; on init failure or WebGL context error, fall back silently to `CPU`.
- **Graceful Degradation (`ADR-36`):** If no webcam exists or `getUserMedia` returns `NotFoundError` / `NotReadableError` (camera busy in Zoom/OBS), enter **Audio-Only / Idle Avatar** mode without blocking app launch.

### 1.2 Head Pose Math, Mirror Tracking & Neutral Calibration (`src/vision/poseMath.ts`)
1. Convert MediaPipe 4×4 `facialTransformationMatrixes[0]` into `THREE.Euler('YXZ')`.
2. **Neutral Face Angle Calibration (`R`):**
   - If `calibration.active`: `calibratedPitch = rawPitch - offsetPitch`, `calibratedYaw = rawYaw - offsetYaw`, `calibratedRoll = rawRoll - offsetRoll`.
   - Clicking **Clear Calibration** resets `calibration = { active: false, pitchRad: 0, yawRad: 0, rollRad: 0 }`.
3. **Mirror Tracking Toggle (`mirrorTracking`):**
   - When `mirrorTracking === true` (default natural mirror view), invert `yaw` and `roll` signs (`yaw = -yaw`, `roll = -roll`) and swap `eyeLookIn`/`eyeLookOut` left-right symmetry cleanly.
4. **Safe Clamping:** `pitch ∈ [-35°, +35°]`, `yaw ∈ [-45°, +45°]`, `roll ∈ [-30°, +30°]`.
5. **Frame-Rate-Independent Smoothing:**
   $$\alpha = 1 - e^{-\lambda \cdot \Delta t}, \quad \lambda_{\text{head}} = 14\text{ s}^{-1}, \quad \lambda_{\text{expr}} = 18\text{ s}^{-1}, \quad \lambda_{\text{gaze}} = 20\text{ s}^{-1}$$
6. **70/30 Normalized Bone Split (`vrmRig.ts`):**
   - `vrm.humanoid.getNormalizedBoneNode('head')` receives `0.70 × smoothedEuler`.
   - `vrm.humanoid.getNormalizedBoneNode('neck')` receives `0.30 × smoothedEuler`.

### 1.3 ARKit Blendshapes → VRM 1.0 Expressions & Eye Gaze

| Target VRM 1.0 Expression | Source ARKit Blendshape Formula / Rule | Notes |
| --- | --- | --- |
| `aa` | `clamp(jawOpen * 1.15 - mouthClose * 0.6, 0, 1)` | Blended/replaced by `Audio` RMS when `Hybrid`/`Audio` active |
| `ih` | `clamp((mouthStretchLeft + mouthStretchRight) * 0.6, 0, 1)` | Secondary vowel shaping |
| `ou` | `clamp(mouthFunnel * 0.85, 0, 1)` | Rounded vowel mouth |
| `ee` | `clamp((mouthSmileLeft + mouthSmileRight) * 0.45, 0, 1)` | Wide vowel shape |
| `oh` | `clamp(mouthPucker * 0.8 + jawOpen * 0.25, 0, 1)` | Open-rounded shape |
| `blinkLeft` / `blinkRight` | `smoothstep(0.15, 0.72, eyeBlinkLeft / eyeBlinkRight)` | Also driven periodically (`3–6s`) on face loss |
| `happy` | `clamp((mouthSmileLeft + mouthSmileRight) * 0.65 - (mouthFrownLeft + mouthFrownRight) * 0.3, 0, 1)` | Auto-tracked from camera; overridable by hotkey `1` |
| `angry` | `clamp((browDownLeft + browDownRight) * 0.65, 0, 1)` | Auto-tracked from camera; overridable by hotkey `2` |
| `sad` | `clamp((browInnerUp * 0.5 + (mouthFrownLeft + mouthFrownRight) * 0.4), 0, 1)` | Auto-tracked from camera; overridable by hotkey `3` |
| `surprised` | `clamp((browOuterUpLeft + browOuterUpRight + eyeWideLeft + eyeWideRight) * 0.35, 0, 1)` | Auto-tracked from camera; overridable by hotkey `4` |

- **Eye Gaze (`eyeLookIn/Out/Up/Down`):** Computes horizontal gaze `gazeX ∈ [-1, 1]` and vertical gaze `gazeY ∈ [-1, 1]`, driving `vrm.lookAt` (or normalized `leftEye`/`rightEye` bones if `lookAt` missing). When **"Look at Camera"** is ON, smoothly damps gaze toward `(0, 0)`.
- **Optional `1`–`4` Toggle Overrides (`ADR-15`):** Pressing `1`–`4` toggles that emotional preset ON (`1.0`); pressing the same key again or `R` turns the override OFF and returns to 100% live camera blendshape tracking. **`aa`/`ih`/`ou`/`ee`/`oh` lip-sync and `blinkLeft`/`blinkRight` ALWAYS remain active on top.**

### 1.4 Lip-Sync Modes (`Hybrid` / `Vision` / `Audio`) & Face-Loss Idle
- **Audio RMS Mapping (`inputDb` telemetry):**
  $$v_{\text{rms}} = \text{clamp}\left(\frac{\text{inputDb} - (-55)}{(-12) - (-55)}, 0, 1\right)^{1.2}$$
  Drives `aa = v_rms * 0.85`, `oh = v_rms * 0.35`, `ou = sin-modulated subtle variation` during speech.
- **`Hybrid` *(default)*:** Uses MediaPipe mouth weights when face is tracked (`v_vision`), switching smoothly to `v_rms` when face is lost, webcam is disabled, or `v_vision < 0.08 && v_rms > 0.22` (mouth occluded by physical mic).
- **`Vision`:** MediaPipe mouth weights only.
- **`Audio`:** Uses `v_rms` continuously even while camera tracks head/eye movement.
- **Face Loss (`> 0.5s`):** Damps head/neck toward neutral `(0, 0, 0)`, adds subtle chest/head breathing (`0.22 Hz` sine wave), and triggers natural 140 ms blinks every `3.2–5.8s`.

---

## 2. Procedural Starter VRM 1.0 (`scripts/generate-default-vrm.mjs` → `public/models/default.vrm`)

- **Aesthetic (`ADR-06`):** **Stylized Cyberpunk/Broadcast Bot-Mascot** bust featuring a sculpted dark metallic helmet/head shell, expressive glowing LED visor, luminous animated pupils/eyelids, high-contrast illuminated mouth/jaw rig for crisp lip-sync visibility, and studio broadcast headset + shoulders.
- **Binary Container:** Valid GLB v2 (`0x46546C67` magic, version `2`, JSON chunk `0x4E4F534A` + BIN chunk `0x004E4942`, each padded with spaces/zeros to 4-byte boundaries).
- **Mandatory `VRMC_vrm` v1.0 Humanoid Bones (15 required):** `hips`, `spine`, `chest`, `neck`, `head`, `leftUpperArm`, `leftLowerArm`, `leftHand`, `rightUpperArm`, `rightLowerArm`, `rightHand`, `leftUpperLeg`, `leftLowerLeg`, `rightUpperLeg`, `rightLowerLeg` (with `leftEye`/`rightEye` optional nodes wired for gaze).
- **Preset Expressions (`VRMC_vrm.expressions.preset`):** All 11 required presets (`aa`, `ih`, `ou`, `ee`, `oh`, `blinkLeft`, `blinkRight`, `happy`, `angry`, `sad`, `surprised`).

---

## 3. Lighting, Framing, Backdrops & WebGL Performance Spec

### 3.1 Studio Lighting Presets (Default Values)

| Preset ID | Exposure | Key Light (Hex / Intensity) | Fill Light (Hex / Intensity) | Rim Light (Hex / Intensity) |
| --- | --- | --- | --- | --- |
| `broadcast_neutral` | `1.10` | `#FFFFFF` / `1.85` (front-right `45°`) | `#DCE6FF` / `0.85` (front-left) | `#818CF8` / `1.20` (back-rim) |
| `warm_studio` | `1.15` | `#FFE4C4` / `2.00` (front-right `45°`) | `#FDE68A` / `0.90` (front-left) | `#F97316` / `1.35` (back-rim) |
| `cyber_neon_rim` | `1.05` | `#E0F2FE` / `1.50` (front-right `45°`) | `#C084FC` / `0.95` (front-left) | `#22D3EE` / `2.40` (back-rim) |

- Collapsible **"Advanced Lighting"** exposes hex color pickers & `0.0–4.0` intensity sliders for **Key**, **Fill**, and **Rim** lights plus **Reset to Preset**.

### 3.2 Framing Presets & Backdrops
- **Auto-Frame:** On VRM load, reads `head` bone world Y (`y_head`) and computes camera target `(0, y_head - offset, 0)` per preset (`closeup`: `z = 0.65m`, `bust`: `z = 1.05m` default, `half_body`: `z = 1.55m`), disabling Orbit/pan-zoom whenever **Camera Lock** is ON (`R` resets when unlocked).
- **Backdrops (`60 FPS`):** `Studio Dark` (`#0B0E14`), Green (`#00FF00`), Blue (`#0000FF`), Custom Hex picker, and Custom Image (`.png`/`.jpg`/`.jpeg`/`.webp`, `<= 20 MB`, persisted at `userData/backdrops/last-backdrop.<ext>`, rendered via background shader/quad supporting **`Cover`** [default 16:9 center-crop], **`Contain`**, and **`Blur 0–20px`**).

### 3.3 WebGL Performance & Smart Tray Pause (`ADR-30`)
- **`Smooth 60 FPS` (default):** Targets `requestAnimationFrame` at 60 Hz with `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))`.
- **`Performance Mode`:** Throttles preview loop to `30 FPS` (`>= 33.3 ms` frame pacing) and locks `renderer.setPixelRatio(1)`.
- **Smart System Tray Pause:** When `Main` emits `{ hiddenInTray: true }`, pauses `requestAnimationFrame` unless `virtualCamActive || recordingActive || streamingActive`.
- **`webglcontextlost` Recovery:** Prevents default browser discard (`e.preventDefault()`), shows non-blocking *"Restoring 3D GPU Context..."* badge, and re-initializes scene/avatar automatically upon `webglcontextrestored`.

---

## 4. Original Modern Broadcast Deck UI Wireframe & Tokens (`ADR-34`)

```text
+---------------------------------------------------------------------------------------------------+
| [ Scene Pills: (● Main Studio) (Chroma Green) (Podcast Close-Up) (Cyber Stage) (+) ] [Studio Mode]|
+-----------------------------------------------------------------------+---------------------------+
| (Optional Disconnect / ONNX Fail-Closed Alert Banner w/ Quick Switcher) | [Voice][Avatar][Devices]  |
|                                                                       |                           |
|   +-------------------------------+    +--------------------------+   |  Active Tab Inspector:    |
|   |  STAGE (PREVIEW)              | -> |  ON-AIR (PROGRAM)        |   |  - Voice: 9 presets,      |
|   |  (only shown in Studio Mode)  |Cut |  (16:9 Avatar Canvas +   |   |    Custom CRUD, Cleanup,  |
|   |                               |Fade|   Collapsible PiP Cam)   |   |    Pitch/Formant/Gate,    |
|   +-------------------------------+    +--------------------------+   |    ONNX + Copy .onnx.json,|
|                                                                       |    Buffer (256/512/1024),  |
|                                                                       |    Soft Mute / Monitor OFF|
+-----------------------------------------------------------------------+---------------------------+
| Transport Pill Bar: [Stream] [Record v] [VCam 720p30] [Studio] [Soft Mute M] [Calibrate R] [Pin]  |
|   Live VU [|||||---]  In:-21dB Out:-16dB  |  VCam: 30fps (0 drop) |  Logs Drawer ^  | Lang [EN v] |
+---------------------------------------------------------------------------------------------------+
```

- **Color Tokens:** Background `#0B0E14`, Panels `#121722`, Elevated `#171D2B`, Borders `#1E2636`, Primary Accent Indigo `#6366F1`, Live/On-Air Rose `#F43F5E`, Safe/Connected Emerald `#10B981`, Warning Amber `#F59E0B`.
- **In-App Hotkeys (disabled whenever focus is in `<input>`, `<select>`, `<textarea>`):**
  `M` = Soft Mute | `G` = Toggle Normal Backdrop ↔ Chroma Key | `R` = Calibrate & Reset Pose/Camera (+ Clear Override) | `P` = Toggle Webcam PiP | `1`–`4` = Toggle `happy`/`angry`/`sad`/`surprised`.

---

## 5. 10-Language Offline Localization (`src/i18n/`, `ADR-26`)

### 5.1 Supported Locales & Windows OS Auto-Detection Mapping
Every UI string and Electron Tray label is backed by typed JSON dictionaries under `src/i18n/locales/*.json` (verified to 100% key parity by `src/__tests__/i18n.test.ts`):

| Code | Language | Windows `app.getLocale()` Prefix Mapping |
| --- | --- | --- |
| `en` *(mandatory fallback)* | English | `en`, `en-*`, or any unsupported OS locale |
| `id` *(mandatory)* | Bahasa Indonesia | `id`, `id-*` |
| `ja` | 日本語 | `ja`, `ja-*` |
| `ko` | 한국어 | `ko`, `ko-*` |
| `zh-CN` | 简体中文 | `zh`, `zh-CN`, `zh-SG`, `zh-Hans*` |
| `es` | Español | `es`, `es-*` |
| `pt-BR` | Português (Brasil) | `pt`, `pt-BR`, `pt-*` |
| `fr` | Français | `fr`, `fr-*` |
| `de` | Deutsch | `de`, `de-*` |
| `ru` | Русский | `ru`, `ru-*` |

- **Key Namespaces:** `common`, `scenes`, `transport`, `voice`, `avatar`, `lighting`, `backdrop`, `broadcast`, `devices`, `onboarding`, `diagnostics`, `tray`, `errors`.
