# Execution Roadmap & Verification Plan

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Execution Policy:** Governed by the strict **5-Phase One-Way Lifecycle** — every transition requires explicit user authorization AND **2× confirmation** (returning to an earlier phase is prohibited). Currently parked in **Phase 1: Planning & Context Engineering**.

---

## 1. 5-Phase Governance Lifecycle (One-Way, 2× Confirmation Gate)

| Phase | Name | Scope & Exit / Transition Rule |
| --- | --- | --- |
| **Phase 1** *(Current)* | Planning & Context Engineering (Perencanaan & Konteks) | Architecture blueprints (`docs/v0.0.1/`), ADRs, `AGENTS.md`, and `fake-visual-studio` plugin context. Exits only after explicit authorization + **2× confirmation** for Phase 2. |
| **Phase 2** | AI Execution / Code Generation (Eksekusi oleh Agent) | Build Milestones **`2A`–`2D`** (`npm install`, assets, TypeScript/React UI, Python 3.11 sidecar, Electron main/tray, PyInstaller/NSIS packaging). Exits via 2× confirmation to Phase 3. |
| **Phase 3** | Review & Verification (Audit Kode & Pengujian) | Code audit, `npm run typecheck`, Vitest suites, `pytest`, `--self-test` binary checks, and `dist:win` artifact inspection. Exits via 2× confirmation to Phase 4. |
| **Phase 4** | Integration & Debugging (Integrasi & Perbaikan) | End-to-end Electron ↔ Python sidecar integration, live driver/OBS/VB-Cable studio validation, and targeted bug fixes. Exits via 2× confirmation to Phase 5. |
| **Phase 5** | Monitoring & Context Updating (Pemantauan & Pembaruan Memori) | Post-integration observation and updating `docs/`, `AGENTS.md`, plugin skills, and final `walkthrough.md` memory. |

---

## 2. Phase 2 — AI Execution / Code Generation Milestones (`2A`–`2D`)

### Milestone 2A — Visual Core (TypeScript)
1. **Dependencies & Assets:**
   - Install npm packages already declared in starter `package.json` (runtime: `react`, `react-dom`, `three`, `@pixiv/three-vrm`, `@mediapipe/tasks-vision`, `lucide-react`; dev/test/build: `electron`, `electron-builder`, `vite`, `typescript`, `tailwindcss`, `@tailwindcss/vite`, `@vitejs/plugin-react`, `vitest`, `@testing-library/react`, `jsdom`, `concurrently`, `cross-env`, `wait-on`, `@types/node`, `@types/react`, `@types/react-dom`, `@types/three`).
   - Finalize Milestone 2A starter files before running asset generation: append `&& node scripts/generate-icons.mjs` to `assets:prepare` in `package.json`, add `<link rel="icon" type="image/svg+xml" href="./icon.svg" />` to `index.html`, and align `.gitignore` if generated icons should be excluded.
   - Run `scripts/fetch-mediapipe-assets.mjs` to bundle MediaPipe WASM (`public/mediapipe/wasm/`) and `face_landmarker.task` (`public/mediapipe/face_landmarker.task`).
   - Run `scripts/generate-default-vrm.mjs` to generate a valid GLB v2 (4-byte chunk-aligned) VRM 1.0 **Stylized Cyberpunk/Broadcast Bot-Mascot** starter bust (`public/models/default.vrm`: expressive visor, glowing eyes, clear animated mouth, studio headset + shoulders) with all 15 mandatory `VRMC_vrm` humanoid bones (`hips`, `spine`, `head`, limbs) + 11 preset expressions (`aa`, `ih`, `ou`, `ee`, `oh`, `blinkLeft`, `blinkRight`, `happy`, `angry`, `sad`, `surprised`).
   - Run `scripts/generate-icons.mjs` to generate `public/icon.svg` + multi-size Windows `build/icon.ico` (`256/64/32/16px`).
   - Run `scripts/fetch-ffmpeg.mjs` to download & SHA-256 verify `resources/bin/ffmpeg.exe` (`x64`/`ARM64`).
2. **Vision & Pose Math (`src/vision/`):**
   - `faceTracker.ts`: MediaPipe `FaceLandmarker` in `VIDEO` mode (`GPU` delegate with `CPU` fallback), extracting 52 ARKit blendshapes (including eye-gaze `eyeLookIn/Out/Up/Down`) and 4×4 `facialTransformationMatrixes`, with **Graceful Degradation** (no-webcam / busy-camera falls back cleanly to **Audio-Only / Idle Avatar** mode without blocking launch).
   - `poseMath.ts`: 4×4 matrix → `Euler('YXZ')`, safe clamping, **Mirror Tracking** toggle, **Neutral Face Angle Calibration** resting pitch/yaw/roll `(0°/0°/0°)` offset + Clear Calibration support, exponential `damp()`, and ARKit → VRM expression mapping.
3. **Avatar & Studio Scene (`src/avatar/`):**
   - `vrmLoader.ts`: validates `.vrm` extension, `12 < byteLength <= 100 MB`, GLB `glTF` header magic `0x46546C67`, calls `VRMUtils.rotateVRM0(vrm)` and `VRMUtils.deepDispose(prev.scene)`.
   - `vrmRig.ts`: 70/30 normalized `head`/`neck` split, eye-gaze + **"Look at Camera"** toggle, automatic 52-ARKit camera expression tracking + optional `1`–`4` toggle overrides keeping lip-sync & blinks active on top, selectable `Hybrid`/`Vision`/`Audio` lip-sync (using Python sidecar `inputDb` mic RMS telemetry), and smooth neutral return + idle breathing/blinks on face loss (`> 0.5s`).
   - `AvatarScene.ts`: 3 lighting presets (`Broadcast Neutral`, `Warm Studio`, `Cyber Neon Rim`) + Exposure slider + collapsible **Advanced Lighting** (custom Key/Fill/Rim hex color & intensity sliders + Reset to Preset), VRM head-bone auto-framing + `Close-Up`/`Bust`/`Half-Body` presets + mouse pan/zoom with **Camera Lock**, 60 FPS backdrops (`Studio Dark`, `#00FF00`, `#0000FF`, Custom Hex, Custom Background Image `.png`/`.jpg`/`.jpeg`/`.webp` `<= 20 MB` with default `Cover`, `Cover`/`Contain` Fit toggle & Blur slider), WebGL `DPR <= 2`, **`Smooth 60 FPS` vs `Performance Mode` (`30 FPS` + `DPR 1x`)** + smart System Tray render pause (paused unless Virtual Cam, Recording, or Live Stream is active), `webglcontextlost` recovery handler, and `480p`/`720p`/`1080p` @ 30 FPS RGBA frame readback + live FPS/frame-drop telemetry.
4. **Modern Broadcast Deck UI & Localization (`src/components/`, `src/i18n/`):**
   - `src/i18n/index.ts` & `src/i18n/locales/{en,id,ja,ko,zh-CN,es,pt-BR,fr,de,ru}.json`: 10 offline locales (`en` & `id` mandatory) with Windows OS first-launch auto-detect (`en` fallback) and language selector.
   - Original **Modern Broadcast Deck** (non-OBS-clone): `SceneStrip.tsx` (Scene Pill Strip + `Studio Mode` toggle with `Stage Preview` → `Cut / Fade` Transition Pill → `On-Air Program`), **3-Tab Right Inspector** (`Voice`, `Avatar & Scene`, `Broadcast & Devices`), and `TransportBar.tsx` (bottom floating **Transport Pill Bar**: `Stream`, `Record` Video+Audio/Audio-Only, `VCam`, `Studio Mode`, `Soft Mute`, `Calibrate R`, `Always on Top`, live VU & bitrate/FPS), `AvatarViewport.tsx`, `WebcamPip.tsx`, `DeviceBar.tsx` (devices, hot-plug disconnect banner with **Reconnect** + **inline quick Input/Output/Webcam switcher**, **Mirror Tracking**, Virtual Cam `480p30`/`720p30`/`1080p30` with `"High GPU"` badge + live FPS/drop indicator, **Mirror Virtual Camera Output**, FFmpeg Video+Audio `.mkv`/`.mp4` & Audio-Only `.wav`/`.m4a` recording settings, RTMP/RTMPS platform/Stream Key controls, WebGL Performance Mode, language picker, **Reset Settings to Defaults** with optional *"Also delete my Custom Voice Presets"* checkbox unchecked by default, and **Export / Import Settings**), `AudioControlDock.tsx` (9 built-in character presets + custom preset Save/Rename/Delete, Broadcast Voice Cleanup, ONNX panel with live auto-inspection summary + **"Copy Sample `.onnx.json`"** button, Audio Buffer selector `Low Latency 256` / `Balanced 512` / `Safe 1024`, Soft Mute, Monitor OFF by default), `DriverStatusBanner.tsx`, `DiagnosticsDrawer.tsx`, `OnboardingChecklistModal.tsx`, `LevelMeter.tsx`, **"Clear Calibration"** button, and in-app hotkeys (`M`, `G`, `R`, `P`, `1`–`4`, disabled in form inputs).

### Milestone 2B — Audio Engine & Virtual Camera Sidecar (Python 3.11)
1. **Python 3.11 Setup:**
   - Verify/install Python 3.11 (`x64`) via `winget` if missing; create `engine/.venv` with `engine/requirements.txt` (`sounddevice`, `numpy<2.0`, `scipy`, `websockets`, `onnxruntime-directml`, `pyvirtualcam`) + `engine/requirements-dev.txt`, and author `engine/requirements-arm64.txt` (CPU/DSP fallback).
2. **Sidecar Modules (`engine/`):**
   - `protocol.py`: `FV01` binary parser, `AudioConfig` dataclass (including `blockSize`: `256`/`512`/`1024`), 9 built-in character preset definitions (`Bypass`, `Deep Male`, `Female`, `Child`, `Cartoon`, `Monster`, `Robot`, `Studio Warm`, `ONNX Custom`), `VirtualCamConfig` (`480p30`/`720p30`/`1080p30`, `mirror`), `RecordConfig` (`.mkv`/`.mp4`/`.wav`/`.m4a`), `StreamConfig` (RTMP/RTMPS), `device_disconnected` event schema.
   - `dsp_processor.py`: `80 Hz` biquad high-pass + `3:1` compressor Broadcast Voice Cleanup, smooth RMS noise gate, STFT overlap-add pitch + cepstral formant shifter supporting all 8 DSP character presets (`Bypass`, `Deep Male`, `Female`, `Child`, `Cartoon`, `Monster`, `Robot`, `Studio Warm`) with lightweight per-preset effects (`Robot` metallic ring-mod, `Monster` sub-octave/deep formant, `Studio Warm` warm low-shelf EQ) at ~15–25 ms latency, bypass fast-path (when preset is `bypass`, cleanup is disabled, and pitch/formant are near zero), `tanh` soft limiter (`-0.5 dBFS`).
   - `onnx_engine.py`: `DmlExecutionProvider` → `CPUExecutionProvider`, auto-tensor inspection (`[1, T]` / `[1, 1, T]` + optional pitch), optional `<model>.onnx.json` manifest + auto-resampling, emits inspected model metadata (provider, shapes, sample rate) for the UI summary, and **fail-closed mute** with structured WebSocket `onnx_error` event on any error/mismatch.
   - `audio_pipeline.py`: paired `InputStream` + `OutputStream` ring buffer + worker thread with selectable `blockSize` (`Low Latency 256` default / `Balanced 512` / `Safe 1024`), Standby / Capture-Only startup when VB-Cable is absent (no auto-routing to default speakers), allocation-free callbacks, fail-safe silent output + `device_disconnected` WebSocket event on USB/Bluetooth stream disconnect, ~5 ms click-free **Soft Mute**, monitor `OutputStream` strictly OFF (`False`) on startup and opened lazily only when toggled ON, post-processed audio tee into `broadcast_encoder.py`, 20 Hz RMS/latency telemetry.
   - `device_discovery.py`, `virtual_cam.py` & `broadcast_encoder.py`: WASAPI-first device list, `VB-Cable / VoiceMeeter & OBS Virtual Camera / Unity Capture` DirectShow registry probe, single-slot latest-frame `pyvirtualcam` writer (`480p30`/`720p30`/`1080p30` + **Mirror Virtual Camera Output**), and FFmpeg pipe encoder (`resources/bin/ffmpeg.exe`) for Video+Audio (`.mkv`/`.mp4`), **Audio-Only** (`.wav`/`.m4a`), and **RTMP/RTMPS** (`NVENC`/`AMF`/`QSV`/`libx264` auto-probe; Stream Keys never logged).
   - `ipc_server.py` & `main.py`: `127.0.0.1` WebSocket, first-message `hmac.compare_digest` token auth (`4001` close on invalid), `5.0s` ping watchdog, Win32 parent-PID check, `--self-test`.

### Milestone 2C — Electron Integration, Supervision, Tray & Onboarding
- `electron/pythonManager.ts`: cryptographic `SESSION_TOKEN`, ephemeral port, dev & packaged sidecar resolution, 3× auto-restart with backoff (re-applying active devices/preset while keeping `monitorEnabled: false` and honoring ONNX fail-closed state), ring log buffer for Diagnostics Drawer (redacting RTMP Stream Keys), `before-quit` graceful `SIGTERM` stop + Windows `taskkill /PID <pid> /T /F` fallback.
- `electron/settingsStore.ts`: `userData/settings.json` (`language`, scenes, `audioBufferSize` `256`/`512`/`1024`, `performanceMode`, custom voice presets, neutral face calibration offset, lighting presets + Exposure + Key/Fill/Rim & Reset to Preset, backdrop color/image path + `Cover`/`Contain` Fit & Blur, framing, **Mirror Tracking**, Virtual Cam `480p30`/`720p30`/`1080p30` + **Mirror Virtual Camera Output**, RTMP targets with Stream Keys encrypted via Electron `safeStorage` Windows DPAPI, tray/topmost prefs, `firstRunCompleted` defaulting Onboarding modal open when file absent or `false`) + `userData/avatars/last-custom.vrm` (`public/models/default.vrm` fallback) + `userData/backdrops/last-backdrop.<ext>` (`Studio Dark` fallback), **"Reset Settings to Defaults"** & **"Export / Import Settings"** JSON persistence (always forcing `monitorEnabled: false` on launch and import).
- `electron/main.ts` & `electron/preload.ts`: `app.requestSingleInstanceLock()` default (`--allow-multi-instance` override), Always on Top, optional System Tray (`build/icon.ico`) with localized menu labels synced to active `language` + smart WebGL tray pause notification (kept running during active VCam/Recording/Stream), Windows OS first-launch locale detection (`app.getLocale()`), opt-in `electron-updater` (GitHub Releases, zero telemetry, fail-silent offline, prompt before download/restart), media permissions, allowlisted external driver URLs, secure `window.fakeVisual` IPC bridge.
- `src/services/sidecarClient.ts`: auth-first WS handshake, `1.5s` heartbeat, `FV01` binary frame sender (`bufferedAmount === 0`), telemetry & fail-closed error events.

### Milestone 2D — Packaging & CI
- `engine/fake_visual_engine.spec`: PyInstaller `--onedir`, `upx=False`, `console=True`, `collect_all` for `onnxruntime`, `pyvirtualcam`, `_sounddevice_data`.
- `electron-builder.yml`: Assisted Per-User Windows NSIS `.exe` installer (`x64` + `arm64` target support; `nsis`: `oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`, `createDesktopShortcut: true`, `createStartMenuShortcut: true`), `extraResources` copying `dist-engine/fake-visual-engine` → `resources/engine` and bundled `ffmpeg.exe` → `resources/bin/`, `win.icon: build/icon.ico`, `signAndEditExecutable: false`, `publish` GitHub Releases metadata for `electron-updater`, plus root **`LICENSE` (`GPL-3.0`)** and **`THIRD-PARTY-NOTICES.txt`**.
- Finalize `package.json` `dist:win:arm64` to include `npm run build:engine` on native Windows ARM64 hosts before running `electron-builder --win --arm64`.
- `.github/workflows/release-win.yml`: matrix build for `windows-latest` (`x64`) and `windows-11-arm` (`arm64` using `requirements-arm64.txt`), optional `CSC_LINK` / `CSC_KEY_PASSWORD` code-signing env-var hooks, and `SHA256SUMS.txt` checksum publication.

---

## 3. Phase 3–5 — Verification, Integration & Context Updating

### Automated Checks (Phase 3 — Review & Verification)
1. **Frontend & TypeScript:**
   - `npm run typecheck` (exits `0`)
   - `npm test` (Vitest, matching `src/__tests__/**/*.test.ts` in `vite.config.ts`):
     - `src/__tests__/poseMath.test.ts`: 4×4 matrix → Euler angles, clamping, Mirror Tracking, Neutral Face Angle Calibration (`R` offset + Clear Calibration), `damp()`, ARKit blendshapes + gaze mapping.
     - `src/__tests__/vrmLoader.test.ts`: rejects bad extension, >100 MB, bad GLB magic; loads generated `public/models/default.vrm` via real `@pixiv/three-vrm` `VRMLoaderPlugin` and verifies humanoid bones & preset expressions.
     - `src/__tests__/vrmRig.test.ts`: 70/30 head/neck split, Look-at-Camera toggle, Hybrid lip-sync fallback, face-loss idle breathing/blinks.
     - `src/__tests__/sidecarClient.test.ts`: auth-first handshake, `1.5s` ping, `FV01` binary frame encoding & backpressure drop.
     - `src/__tests__/hotkeys.test.ts`: `M`/`G`/`R`/`P`/`1`–`4` triggers and ignores input focus.
     - `src/__tests__/i18n.test.ts`: verifies all 10 offline locales (`en`, `id`, `ja`, `ko`, `zh-CN`, `es`, `pt-BR`, `fr`, `de`, `ru`) share 100% key parity with `en`, have non-empty strings, and auto-detect/fallback to `en` cleanly.
2. **Python Sidecar (`engine\.venv\Scripts\pytest.exe engine\tests -v`):**
   - `test_dsp.py`: noise gate, Broadcast Voice Cleanup (`80 Hz` HPF + `3:1` compressor), all 8 DSP character presets (`Bypass`, `Deep Male`, `Female`, `Child`, `Cartoon`, `Monster`, `Robot` ring-mod, `Studio Warm` low-shelf EQ), selectable `blockSize` (`Low Latency 256` / `Balanced 512` / `Safe 1024`), extreme pitch/formant, soft mute ramp, zero NaN/Inf, peak <= 1.0.
   - `test_onnx_engine.py`: synthetic `.onnx` + `.onnx.json` manifest inference (`DmlExecutionProvider` or `CPUExecutionProvider`), auto-resampling, and **fail-closed mute** on corrupt/mismatched models.
   - `test_ipc_watchdog.py`: real subprocess test verifying `4001` auth rejection, valid `auth_ok`/`pong`/`devices`, `device_disconnected` event emission on audio disconnect, and automatic exit within watchdog timeout when pings stop.
   - `test_devices.py`: VB-Cable & Virtual Camera detection heuristics.
   - `test_broadcast_encoder.py`: FFmpeg Video+Audio (`.mkv`/`.mp4`), Audio-Only (`.wav`/`.m4a`), and RTMP command construction, encoder probe (`NVENC` → `AMF` → `QSV` → `libx264`), fail-closed mute/post-processed audio guarantee, and Stream Key log redaction.
3. **Production & Installer Packaging:**
   - `npm run build` (`vite build` + `tsc -p tsconfig.electron.json`)
   - `npm run build:engine` + `dist-engine\fake-visual-engine\fake-visual-engine.exe --self-test` (JSON `"ok": true`, lists `DmlExecutionProvider` / `CPUExecutionProvider`, zero missing DLL errors)
   - `npm run dist:win` (`x64`) / `npm run dist:win:arm64` (native `arm64` or CI) → outputs `.exe` NSIS installer in `release/`

### Manual Windows Studio Checklist (Phase 4 — Integration & Debugging)
- First-Run Setup Checklist modal appears once, reflects live device/driver status, and respects *"Don't show again"*.
- Webcam tracking drives head rotation, eye gaze (+ Look at Camera), blinks, and Hybrid lip-sync; covering mouth or toggling webcam off cleanly activates mic RMS lip-sync and neutral idle breathing/blinks.
- Lighting presets (`Broadcast Neutral`, `Warm Studio`, `Cyber Neon Rim`), Exposure + collapsible Advanced Lighting (Key/Fill/Rim color/intensity + Reset to Preset), framing presets (`Close-Up`/`Bust`/`Half-Body`), Camera Lock, `R` Neutral Face Calibration + Clear Calibration, Chroma Key backdrops (`Studio Dark`/`#00FF00`/`#0000FF`/Custom Hex) + Custom Background Image (`Cover`/`Contain` Fit & Blur), and Virtual Cam `480p30`/`720p30`/`1080p30` (`"High GPU"` + live FPS/frame-drop badge) + independent **Mirror Tracking** & **Mirror Virtual Camera Output** toggles work smoothly; dragging invalid vs. valid custom `.vrm` handles errors cleanly and persists across restart.
- Studio UI layout (**Modern Broadcast Deck**: Scene Pill Strip, Studio Mode `Stage Preview → Cut / Fade → On-Air Program`, **3-Tab Right Inspector** `Voice`/`Avatar & Scene`/`Broadcast & Devices`, bottom **Transport Pill Bar**) stays clean at `1280×720` and `1440×860`; missing/busy webcam launches cleanly into **Audio-Only / Idle Avatar** mode; `webglcontextlost` recovers smoothly; WebGL **Performance Mode** (`Smooth 60 FPS` vs `Performance Mode` `30 FPS` + `DPR 1x`) and System Tray minimize pause render when VCam/Recording/Stream are OFF while keeping rendering active when any broadcast output is ON.
- Audio Monitor is **OFF on every launch** (and stays OFF after JSON settings import); without VB-Cable installed, app starts safely in **Standby / Capture-Only** mode (mic VU & Hybrid lip-sync work without routing audio to speakers); Soft Mute (`M`) silences output while keeping input VU live; selectable Audio Buffer (`Low Latency 256` / `Balanced 512` / `Safe 1024`), all 9 built-in voice changer presets (`Bypass`, `Deep Male`, `Female`, `Child`, `Cartoon`, `Monster`, `Robot`, `Studio Warm`, `ONNX Custom`) + custom preset save/rename/delete work cleanly; ONNX panel displays auto-inspection summary + "Copy Sample `.onnx.json`" and invalid `.onnx` triggers fail-closed mute + banner without leaking raw voice or spilling raw audio into FFmpeg recordings/streams; unplugging mic or webcam triggers disconnect banner with fail-safe silence, Reconnect + **inline quick active device switcher**.
- Local Video+Audio (`.mkv`/`.mp4`), **Audio-Only** (`.wav`/`.m4a`), and RTMP/RTMPS streaming record/broadcast post-processed audio with `safeStorage` DPAPI Stream Key encryption and zero key leaks in logs; **Single-Instance** second launch focuses the minimized window from Tray (while `--allow-multi-instance` permits parallel instances); **Reset Settings to Defaults** (preserving Custom Voice Presets unless opted in) + **Export / Import Settings** JSON work cleanly; 10-language switching (`en`..`ru`) syncs UI & Tray labels; closing or killing Electron exits the Python sidecar within 5 seconds with zero orphan processes.

### Context & Memory Updating (Phase 5 — Monitoring & Context Updating)
- After Phase 3 verification and Phase 4 integration pass, update `docs/`, `AGENTS.md`, `fake-visual-studio` plugin skills, and the final `walkthrough.md` artifact with verified runtime outcomes and troubleshooting notes.

---

## 4. Key Windows Guardrails
- **Never** use a single full-duplex `sounddevice.Stream` across physical mics and VB-Cable; always pair `InputStream` + `OutputStream` via a ring buffer.
- **Never** perform FFT, ONNX inference, or allocations inside PortAudio callbacks.
- **Never** pass `SESSION_TOKEN` in WebSocket query URLs; always use first-message auth + `hmac.compare_digest`.
- Keep `base: './'` in `vite.config.ts` so Electron `file://` resolves `./mediapipe/` and `./models/default.vrm`.
- Keep `upx=False` and `collect_all` in PyInstaller so DirectML/PortAudio DLLs remain intact.
