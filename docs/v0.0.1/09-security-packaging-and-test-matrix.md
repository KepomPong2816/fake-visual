# Security Threat Model, Windows Packaging Spec & Verification Matrix

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`
- **Status:** Finalized Blueprint (Awaiting 2× Confirmed Authorization for Phase 2)

---

## 1. Security & Privacy Threat Model

| Asset / Attack Surface | Threat | Mitigation & Verification Invariant |
| --- | --- | --- |
| **Local WebSocket IPC (`engine/ipc_server.py`)** | Local rogue process or browser tab connects to sidecar audio/VCam stream | Bind strictly to `127.0.0.1` (never `0.0.0.0`); require first-message `{"type":"auth","token":"<64-hex>"}` validated with `hmac.compare_digest` within `2s`; close with `4001` on failure; **never** pass tokens in URL query strings. |
| **Renderer Process (`index.html`, `electron/main.ts`)** | XSS / prototype pollution invoking Node.js or spawning OS shells | Enforce `contextIsolation: true`, `nodeIntegration: false`, strict CSP (`default-src 'self'`, `connect-src 'self' ws://127.0.0.1:* http://127.0.0.1:*`), and expose only narrow typed channels in `preload.ts`. |
| **RTMP Stream Keys (`ADR-35`)** | Credential leakage in `settings.json`, exported backups, or Diagnostics logs | Encrypt via Electron `safeStorage.encryptString()` (Windows DPAPI) in `userData/secrets.json`; never write plaintext keys to `settings.json` or exported JSON; redact active key from all FFmpeg stderr logs & UI drawers. |
| **Live Voice Privacy (`ADR-22`, `ADR-23`, `ADR-24`, `ADR-35`)** | Accidental raw mic leak on ONNX crash, startup monitor feedback, or recording/stream | Enforce **ONNX Fail-Closed Mute** (zero audio + `onnx_error` event on any ONNX error/mismatch); feed FFmpeg strictly from post-processed / post-Soft-Mute / post-Fail-Closed audio bus; always reset `monitorEnabled: false` on launch, import, and sidecar recovery; use Standby / Capture-Only mode if VB-Cable is missing. |
| **Custom File Inputs (`.vrm`, backdrop images, `.json`)** | OOM crash, malformed binary/image parser exploit, or unsafe settings injection | `.vrm`: extension check, `12 < bytes <= 100 MB`, GLB v2 `0x46546C67` magic; backdrop image: `.png`/`.jpg`/`.jpeg`/`.webp`, `<= 20 MB`, magic byte check; JSON import: schema validation, clamp bounds, strip secrets, force `monitorEnabled: false`. |
| **External Links & Network Privacy (`ADR-32`)** | Arbitrary URL launch or unwanted background telemetry/crash uploads | Zero analytics/telemetry; `shell.openExternal` strictly limited to HTTPS allowlist (`vb-audio.com`, `obsproject.com`, `github.com/schellingb/UnityCapture`); `electron-updater` fail-silent offline and always prompts user confirmation before downloading/restarting. |

---

## 2. Windows Packaging & CI Release Specification (`x64` + `ARM64`)

### 2.1 PyInstaller `--onedir` Spec (`engine/fake_visual_engine.spec`)
- **Mode:** `--onedir` (fast launch, avoids temp-unpack antivirus delays) with `upx=False` (prevents corrupting DirectML / VC++ / PortAudio DLLs) and `console=True` (Electron spawns with `windowsHide: true` and reads stdout JSON `{"event":"ready"}`).
- **Hidden Collects:** `collect_all('onnxruntime')`, `collect_all('pyvirtualcam')`, `collect_all('_sounddevice_data')`.
- **Output:** `dist-engine/fake-visual-engine/fake-visual-engine.exe`.

### 2.2 Electron Builder Config (`electron-builder.yml`)
- **App Metadata:** `appId: com.fakevisual.studio`, `productName: Fake Visual Studio`, `win.icon: build/icon.ico` (`256/64/32/16px`).
- **Unsigned Local Default (`ADR-31`):** `win.signAndEditExecutable: false` when `CSC_LINK` is unset; GitHub Actions CI passes `CSC_LINK` / `CSC_KEY_PASSWORD` optionally when signing certs are configured.
- **Assisted Per-User NSIS (`ADR-01`):**
  ```yaml
  nsis:
    oneClick: false
    perMachine: false
    allowToChangeInstallationDirectory: true
    createDesktopShortcut: true
    createStartMenuShortcut: true
  ```
- **Bundled Resources (`extraResources`):**
  - `dist-engine/fake-visual-engine` → `resources/engine`
  - `resources/bin/ffmpeg.exe` → `resources/bin/ffmpeg.exe`
- **Auto-Update (`publish`):** GitHub Releases provider (`electron-updater`).

### 2.3 GitHub Actions Release Matrix (`.github/workflows/release-win.yml`)
- **Job 1 (`x64`):** `runs-on: windows-latest` → Node `22+` + Python `3.11` (`engine/requirements.txt` with `onnxruntime-directml`) → `npm run typecheck`, `npm test`, `pytest`, `npm run dist:win`.
- **Job 2 (`arm64`):** `runs-on: windows-11-arm` → Python `3.11` ARM64 (`engine/requirements-arm64.txt` CPU/DSP fallback) → `npm run dist:win:arm64` (runs `npm run build && npm run build:engine && electron-builder --win --arm64`).
- **Checksums:** Generates `SHA256SUMS.txt` covering all produced `.exe` installers and attaches artifacts/release assets.

---

## 3. Complete `ADR-01`–`ADR-37` Traceability & Verification Matrix

| ADR | Feature / Invariant | Implementing Modules | Phase 3 Automated Verification | Phase 4 Manual Studio Check |
| --- | --- | --- | --- | --- |
| **ADR-01** | Win `x64` + `ARM64` + Assisted Per-User NSIS | `electron-builder.yml`, `.github/workflows/release-win.yml`, `engine/requirements*.txt` | `npm run dist:win` / `dist:win:arm64` artifact check | Run NSIS wizard without Admin UAC, pick custom folder |
| **ADR-02** | Python `3.11` venv isolation | `engine/.venv`, `engine/requirements.txt` | `engine\.venv\Scripts\pytest.exe engine\tests -v` | Verify DirectML/Audio imports clean |
| **ADR-03** | Frontend Electron + Vite + React + TS + Tailwind | `package.json`, `vite.config.ts`, `tsconfig*.json` | `npm run typecheck`, `npm run build` | Confirm dev & packaged `file://` launch clean |
| **ADR-04** | App SVG + multi-res `build/icon.ico` | `scripts/generate-icons.mjs`, `public/icon.svg`, `build/icon.ico` | Verify `build/icon.ico` asset generated (`256/64/32/16px`) | Taskbar, Tray & NSIS icon clarity |
| **ADR-05** | Git initialized on `main`; remote pushes gated by explicit user request | `.git/`, `AGENTS.md` | `git status` clean tree check | Verify remote URL & push only when requested |
| **ADR-06** | Bot-Mascot `default.vrm` + custom `.vrm` validation | `scripts/generate-default-vrm.mjs`, `src/avatar/vrmLoader.ts` | `vrmLoader.test.ts` (loads `default.vrm`, rejects bad magic/`>100MB`) | Drag valid/invalid `.vrm`, confirm Bot-Mascot & persistence |
| **ADR-07** | 100% Offline MediaPipe WASM + `.task` | `scripts/fetch-mediapipe-assets.mjs`, `src/vision/faceTracker.ts` | File existence check under `public/mediapipe/` + `vite build` | Launch offline without internet access |
| **ADR-08** | Selectable `Hybrid` / `Vision` / `Audio` lip-sync | `src/avatar/vrmRig.ts`, `engine/audio_pipeline.py` | `vrmRig.test.ts` (`inputDb` RMS blend/fallback) | Test webcam OFF & hand-over-mouth `Hybrid` fallback |
| **ADR-09** | Eye gaze + "Look at Camera" toggle | `src/vision/poseMath.ts`, `src/avatar/vrmRig.ts` | `poseMath.test.ts` & `vrmRig.test.ts` | Look left/right then toggle "Look at Camera" |
| **ADR-10** | Head-bone auto-framing + presets + Camera Lock | `src/avatar/AvatarScene.ts`, `AvatarViewport.tsx` | Framing projection unit test in Vitest | Switch `Close-Up`/`Bust`/`Half-Body` + lock camera |
| **ADR-11** | 3 Lighting presets + Exposure + collapsible Advanced Key/Fill/Rim + Reset | `src/avatar/AvatarScene.ts`, UI Inspector | Lighting state preset/reset check | Edit Key/Fill/Rim hex/intensity, then Reset to Preset |
| **ADR-12** | 60 FPS Backdrops + Custom Image (`Cover`/`Contain` + Blur) | `src/avatar/AvatarScene.ts`, `electron/settingsStore.ts` | Asset size/format validation check | Upload image, toggle `Cover`/`Contain`, slide Blur |
| **ADR-13** | Face-loss neutral idle breathing & blinks (`>0.5s`) | `src/avatar/vrmRig.ts` | `vrmRig.test.ts` (elapsed `>0.5s` idle motion) | Cover webcam and verify smooth breathing + blinks |
| **ADR-14** | `pyvirtualcam` `480p`/`720p`/`1080p` (`"High GPU"`+FPS/drop) + dual Mirror | `engine/virtual_cam.py`, `src/services/sidecarClient.ts`, `DeviceBar.tsx` | `sidecarClient.test.ts` (`FV01` encoding + drop-on-backpressure) | Check `1080p30` FPS/drop badge + VCam Mirror in OBS |
| **ADR-15** | Auto-expressions + `1`–`4` toggle + `R` Calibrate & Reset + Clear Calibration | `src/vision/poseMath.ts`, `AvatarViewport.tsx`, `hotkeys.test.ts` | `hotkeys.test.ts` + `poseMath.test.ts` (calibration offset) | Sit off-angle, press `R`, toggle `1`–`4`, check input focus ignore |
| **ADR-16** | Always on Top + Minimize to System Tray (localized labels) | `electron/main.ts` | Electron startup/quit smoke test | Pin on top, minimize to Tray, trigger Soft Mute & Quit |
| **ADR-17** | First-Run Setup Checklist modal (`firstRunCompleted`) | `src/components/OnboardingChecklistModal.tsx`, `settingsStore.ts` | Render test for checklist status states | Fresh `userData` shows modal; *"Don't show again"* hides |
| **ADR-18** | Paired streams + Buffer (`256`/`512`/`1024`) + Standby without VB-Cable | `engine/audio_pipeline.py`, `engine/protocol.py` | `test_dsp.py` + `test_devices.py` | Verify `Balanced 512`/`Safe 1024` & Standby mode without VB-Cable |
| **ADR-19** | Broadcast Voice Cleanup (`80 Hz` HPF + `3:1` comp) | `engine/dsp_processor.py` | `test_dsp.py` (sub-80Hz attenuation, peak <= 1.0) | Toggle Voice Cleanup on noisy mic input |
| **ADR-20** | 9 Built-in character presets (`Robot`/`Monster`/`Studio Warm` DSP) + Custom CRUD | `engine/dsp_processor.py`, `AudioControlDock.tsx`, `settingsStore.ts` | `test_dsp.py` (all 8 DSP presets, zero NaN/Inf) | Test all 8 DSP presets + Save/Rename/Delete custom preset |
| **ADR-21** | Custom `.onnx` + `.onnx.json` manifest + Copy Sample + UI auto-inspection | `engine/onnx_engine.py`, `AudioControlDock.tsx` | `test_onnx_engine.py` (synthetic `.onnx` + `.onnx.json` resample) | Load `.onnx`, view tensor summary, click Copy Sample `.onnx.json` |
| **ADR-22** | ONNX Fail-Closed Mute (`onnx_error`) | `engine/onnx_engine.py`, `engine/audio_pipeline.py` | `test_onnx_engine.py` (corrupt/mismatch asserts zero output + `onnx_error`) | Load invalid `.onnx`; verify zero raw voice leak + banner |
| **ADR-23** | Soft Mute (`M`, ~5 ms ramp keeping input VU live) | `engine/audio_pipeline.py`, `src/components/TransportBar.tsx` | `test_dsp.py` (click-free ramp to zero, `inputDb` active) | Press `M`; output VU = 0 while input VU & Hybrid lip-sync live |
| **ADR-24** | Persistence + Monitor ALWAYS OFF on startup | `electron/settingsStore.ts`, `engine/audio_pipeline.py` | Settings load/init assertions | Turn Monitor ON, restart app → Monitor resets OFF |
| **ADR-25** | 3× Sidecar auto-restart + Diagnostics Drawer + 5s Watchdog / Win32 PPID | `electron/pythonManager.ts`, `engine/main.py`, `DiagnosticsDrawer.tsx` | `test_ipc_watchdog.py` (`4001`, ping watchdog, parent-PID) | Kill `python` subprocess → auto-restart (`Monitor` stays OFF) |
| **ADR-26** | 10-Language Offline Localization + OS Auto-detect + Tray sync | `src/i18n/`, `electron/main.ts` | `src/__tests__/i18n.test.ts` (100% key parity across 10 locales) | Switch EN/ID/JA; check Tray menu labels match |
| **ADR-27** | Modern Broadcast Deck 3-Tab Dock & Persistent Bar | `src/App.tsx`, `SceneStrip.tsx`, `TransportBar.tsx` | Render smoke test cleanly | Check `1280×720` and `1440×860` window fit |
| **ADR-28** | Reset Settings to Defaults (keep presets opt-out) + Export/Import JSON | `electron/settingsStore.ts`, `DeviceBar.tsx` | Settings sanitize/import unit test (`monitorEnabled=false`) | Export JSON, Reset keeping custom presets, Import JSON |
| **ADR-29** | Hot-plug disconnect recovery + inline quick device switcher | `engine/audio_pipeline.py`, `src/App.tsx`, `DeviceBar.tsx` | `test_ipc_watchdog.py` (`device_disconnected` event) | Unplug USB mic/cam → banner + fail-safe silence + quick switch |
| **ADR-30** | WebGL Performance Mode + Smart Tray render pause | `src/avatar/AvatarScene.ts`, `electron/main.ts` | Scene pacing / visibility handler check | Minimize to Tray: paused when VCam OFF, live when VCam ON |
| **ADR-31** | Unsigned local + CI optional `CSC_LINK` + `SHA256SUMS.txt` | `electron-builder.yml`, `.github/workflows/release-win.yml` | Verify spec/workflow YAML keys | Inspect generated `.exe` & `SHA256SUMS.txt` |
| **ADR-32** | Zero Telemetry + Offline Core + opt-in `electron-updater` | `electron/main.ts`, `electron-builder.yml` | Verify offline update fails silently | Disconnect internet & click Check Updates → graceful offline state |
| **ADR-33** | Single-Instance default + `--allow-multi-instance` | `electron/main.ts` | CLI arg parse / lock check | Launch 2nd instance → focuses Tray window cleanly |
| **ADR-34** | Multi-Scene Pill Strip + Studio Mode (`Stage` → `Cut/Fade` → `On-Air`) | `SceneStrip.tsx`, `AvatarViewport.tsx`, `settingsStore.ts` | Scene/Studio transition state test | Edit Stage Preview then click `Cut` / `Fade` to On-Air |
| **ADR-35** | FFmpeg Video+Audio, Audio-Only & RTMP + `safeStorage` DPAPI | `engine/broadcast_encoder.py`, `electron/main.ts` | `test_broadcast_encoder.py` (privacy, cmd build, key redaction) | Record `.mkv`/`.wav` & stream RTMP with DPAPI key & muted mic test |
| **ADR-36** | Hardware Minimums, Graceful Fallback & Out-of-Scope Boundaries | `src/vision/faceTracker.ts`, `AvatarScene.ts`, `AGENTS.md` | No-webcam fallback + context-lost test | Launch while Zoom holds webcam → Audio-Only Avatar works cleanly |
| **ADR-37** | `GPL-3.0` License, `THIRD-PARTY-NOTICES.txt` & `scripts/fetch-ffmpeg.mjs` | `LICENSE`, `THIRD-PARTY-NOTICES.txt`, `scripts/fetch-ffmpeg.mjs`, `electron-builder.yml` | Verify SHA-256 check in `fetch-ffmpeg.mjs` + license files in `dist` | Confirm *About/Licenses* modal & `THIRD-PARTY-NOTICES.txt` shipped |
