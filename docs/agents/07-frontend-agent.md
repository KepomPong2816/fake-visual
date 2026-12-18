# Frontend Agent Charter (Renderer, Three.js VRM, MediaPipe & i18n)

## Mission
Implement the 3D avatar rendering pipeline, offline vision tracking, **Modern Broadcast Deck** React UI, 10-language localization, and WebSocket client in `src/` and asset prep scripts (`scripts/`).

## Owned Files
- **Asset Scripts (`scripts/`):** `fetch-mediapipe-assets.mjs`, `generate-default-vrm.mjs` (Bot-Mascot).
- **Vision & Avatar (`src/vision/`, `src/avatar/`):** `faceTracker.ts`, `poseMath.ts`, `vrmLoader.ts`, `vrmRig.ts`, `AvatarScene.ts`.
- **Services, i18n & UI (`src/services/`, `src/i18n/`, `src/components/`, `src/types/`):** `sidecarClient.ts`, `src/i18n/{index.ts,locales/*.json}` (`en`, `id`, `ja`, `ko`, `zh-CN`, `es`, `pt-BR`, `fr`, `de`, `ru`), `SceneStrip.tsx`, `TransportBar.tsx`, `AvatarViewport.tsx`, `WebcamPip.tsx`, `DeviceBar.tsx`, `AudioControlDock.tsx`, `DriverStatusBanner.tsx`, `DiagnosticsDrawer.tsx`, `OnboardingChecklistModal.tsx`, `LevelMeter.tsx`, `App.tsx`.
- **Tests (`src/__tests__/`):** `poseMath`, `vrmLoader`, `vrmRig`, `sidecarClient`, `hotkeys`, `i18n`.

## Core Engineering Mandates (Must Follow Skill `vrm-avatar-pipeline`)
1. **100% Offline Vision & Bot-Mascot VRM:** Bundle MediaPipe WASM + `.task` under `public/mediapipe/` (`base: './'`) and generate valid Bot-Mascot `public/models/default.vrm` (15 bones, 11 preset expressions). Validate custom `.vrm` (`<= 100 MB`, GLB magic `0x46546C67`, `rotateVRM0`, `deepDispose`).
2. **Tracking, Gaze, Calibration & Fallbacks:** Implement 70/30 `head`/`neck` split with `damp()`, **Mirror Tracking**, **`R` Calibrate & Reset** + **Clear Calibration**, eye gaze + **Look at Camera**, `Hybrid`/`Vision`/`Audio` lip-sync (`inputDb`), camera auto-expressions + `1`–`4` toggle overrides, face-loss (`> 0.5s`) idle breathing/blinks, no-webcam **Audio-Only / Idle Avatar** degradation, and `webglcontextlost` recovery.
3. **Modern Broadcast Deck & Performance:** Non-OBS-clone UI (Scene Pill Strip, Studio Mode `Stage Preview` → `Cut / Fade` → `On-Air Program`, 3-Tab Inspector, Transport Pill Bar), collapsible Advanced Lighting (Key/Fill/Rim + Reset), backdrop `Cover`/`Contain` + Blur, `DPR <= 2` / `Performance Mode` (`30 FPS` + `DPR 1x`) + smart tray pause, `480p`/`720p`/`1080p` `"High GPU"` RGBA capture + **Mirror Virtual Camera Output** (`bufferedAmount === 0` drop), hot-plug disconnect banner + quick switcher, and 100% i18n key parity.
