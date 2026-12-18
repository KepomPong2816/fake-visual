# Architecture & IPC Protocol

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Status:** Finalized Blueprint (Pre-Build)

---

## 1. Three-Process Responsibility Split

Fake Visual separates UI/3D rendering, native window supervision, and real-time audio/virtual-camera I/O across three processes so WebGL frame drops never glitch audio and audio/Python crashes cannot freeze the desktop window.

1. **Electron Main (`electron/`)**
   - Owns `BrowserWindow` lifecycle (`1440×860`, dark `#0B0E14` backdrop, `contextIsolation: true`, `nodeIntegration: false`).
   - Window & Tray UX: `app.requestSingleInstanceLock()` default (`--allow-multi-instance` override focusing active/tray window), **"Always on Top"** toggle + optional **Minimize to System Tray** (`build/icon.ico` tray menu: *Show Studio*, *Soft Mute*, clean *Quit* stopping sidecar, with localized labels synced to active `language`, signaling smart WebGL render pause on tray minimize unless Virtual Camera, Recording, or Live Stream is active), Windows OS first-launch locale detection (`app.getLocale()`), and opt-in `electron-updater` (GitHub Releases, zero telemetry, fail-silent offline, prompt user before download/restart).
   - Security & Supervision: generates per-session 32-byte hex `SESSION_TOKEN` (`crypto.randomBytes(32).toString('hex')`), reserves an ephemeral `127.0.0.1` TCP port, encrypts RTMP Stream Keys using Electron `safeStorage` (Windows DPAPI, never stored plaintext or logged), spawns the Python sidecar (`--port`, `--token`, `--parent-pid`), auto-restarts up to 3× with backoff on unexpected crashes (re-applying active devices/preset while keeping `monitorEnabled: false` and honoring ONNX fail-closed state), captures stdout/stderr in a ring buffer for the **Diagnostics Drawer** (with Copy Logs), handles media permission checks and allowlisted HTTPS `shell.openExternal` driver install URLs, and guarantees teardown (`before-quit` graceful `SIGTERM` stop + Windows `taskkill /PID <pid> /T /F` fallback).
   - Persistence: stores `language`, scene presets, studio preferences, selectable audio buffer (`Low Latency 256` / `Balanced 512` / `Safe 1024`), WebGL performance mode, custom user voice presets, neutral face calibration offset, custom lighting (Key/Fill/Rim) & dual Mirror/Virtual Camera settings, last custom `.vrm` (`userData/avatars/last-custom.vrm`, falling back to bundled `public/models/default.vrm` if missing or invalid), and last custom backdrop image (`userData/backdrops/last-backdrop.<ext>`, Fit & Blur, falling back to `Studio Dark`) in `userData/settings.json` — plus **"Reset Settings to Defaults"** (restoring `default.vrm` & `Studio Dark`, with an optional *"Also delete my Custom Voice Presets"* checkbox unchecked by default) and **"Export / Import Settings"** JSON backup/restore (forcing `monitorEnabled: false` on import) — while **always forcing `monitorEnabled: false` on every startup**.

2. **Electron Renderer (`src/`)**
   - Physical webcam capture via WebRTC (`getUserMedia`) + **Graceful Degradation** (when webcam is missing/busy, run in **Audio-Only / Idle Avatar** mode + automatic `webglcontextlost` recovery) + offline **MediaPipe Face Landmarker** (`public/mediapipe/` WASM + `face_landmarker.task`).
   - **Three.js + `@pixiv/three-vrm` v3** 3D avatar rendering (`public/models/default.vrm`: **Stylized Cyberpunk/Broadcast Bot-Mascot** starter bust):
     - Head/neck normalized bone rigging (70/30 split) + frame-rate-independent exponential `damp()`, independent **Mirror Tracking** toggle, and **Neutral Face Angle Calibration** (`R` / "Calibrate & Reset" + "Clear Calibration").
     - Live MediaPipe eye-gaze tracking (`eyeLookIn/Out/Up/Down`) wired to VRM `lookAt`/eye bones + **"Look at Camera"** presenter eye-contact toggle.
     - Selectable Lip-Sync: **`Hybrid` (default)** (MediaPipe mouth blendshapes when tracked, smoothly blending/falling back to Python sidecar `inputDb` mic RMS telemetry when webcam is off or mouth is occluded), **`Vision`** (MediaPipe mouth shapes only), or **`Audio`** (drives visemes from mic RMS `inputDb` telemetry even when webcam tracking is active).
     - Auto-framing around VRM head bone + `Close-Up` / `Bust` / `Half-Body` presets + mouse pan/zoom with **Camera Lock**.
     - 3 lighting presets (`Broadcast Neutral`, `Warm Studio`, `Cyber Neon Rim`) + Exposure slider + collapsible **Advanced Lighting** (custom per-light hex color & intensity sliders for Key, Fill, and Rim lights + **Reset to Preset**).
     - Smooth neutral return with gentle idle breathing + periodic natural blinks on face loss (`> 0.5s`, while keeping `Hybrid` lip-sync active).
     - WebGL performance control: cap `DPR <= 2`, toggle **`Smooth 60 FPS` (default)** vs **`Performance Mode` (`30 FPS` + `DPR 1x`)**, and automatically pause WebGL render on System Tray minimize **except when Virtual Camera, Recording, or Live Stream is active**.
     - 60 FPS backdrops: `Studio Dark`, Green Screen (`#00FF00`), Blue Screen (`#0000FF`), Custom Hex Color picker, and **Custom Background Image** (`.png`/`.jpg`/`.jpeg`/`.webp`, `<= 20 MB`, persisted in `userData/backdrops/`, default **`Cover`** mode + **`Cover`/`Contain` Fit toggle** + lightweight **Blur** slider); `G` toggles active normal backdrop (`Studio Dark` / Custom Image) ↔ active Chroma Key color.
     - In-app studio hotkeys (`M`: Soft Mute, `G`: Chroma Key toggle, `R`: Calibrate & Reset Pose/Camera, `P`: Toggle PiP, `1`–`4`: optional toggle ON/OFF expression overrides for `happy`, `angry`, `sad`, `surprised` — normal default stays 100% real-time automatic camera expression detection and keeps lip-sync & blinks active on top; disabled when focus is inside text/select/slider form inputs).
   - **10-Language Offline Localization (`src/i18n/`):** Typed offline JSON locales (`en`, `id` mandatory + `ja`, `ko`, `zh-CN`, `es`, `pt-BR`, `fr`, `de`, `ru`) with Windows OS first-launch auto-detect (`en` fallback) and synced System Tray labels.
   - Original **Modern Broadcast Deck** UI (non-OBS-clone): top floating **Scene Pill Strip** (each scene saves framing, lighting, backdrop/image, PiP, & optional voice preset link), toggleable **Studio Mode** (`Stage Preview` → `Cut / Fade` Transition Pill → `On-Air Program`), **3-Tab Right Inspector** (`Voice`, `Avatar & Scene`, `Broadcast & Devices`), and bottom floating **Transport Pill Bar** (`Stream`, `Record` Video+Audio `.mkv`/`.mp4` or **Audio-Only** `.wav`/`.m4a`, `VCam`, `Studio Mode`, `Soft Mute`, `Calibrate R`, `Always on Top`, live VU & bitrate/FPS), collapsible PiP webcam, device pickers + **hot-plug/disconnect recovery banner** (fail-safe silence, Reconnect + auto-recover + **inline quick Input/Output/Webcam switcher**), voice dock (**9 built-in voice changer presets** — 8 real-time DSP character profiles `Bypass`, `Deep Male`, `Female`, `Child`, `Cartoon`, `Monster`, `Robot`, `Studio Warm` plus `ONNX Custom` — alongside Save/Rename/Delete custom user presets, Broadcast Voice Cleanup toggle, ONNX picker with live auto-inspection summary + **"Copy Sample `.onnx.json`"** button, Audio Buffer selector `256`/`512`/`1024`, Soft Mute, and Monitor OFF by default), Driver Status Banner, Virtual Camera controls (`720p30` default, `480p30` low-CPU, `1080p30` with `"High GPU"` badge + live FPS/frame-drop indicator, and separate **Mirror Virtual Camera Output** toggle), Settings Reset & Export/Import JSON buttons, collapsible Diagnostics Drawer (live logs + Copy Logs), and dismissible **First-Run Setup Checklist** modal (shown when `userData/settings.json` is absent or `firstRunCompleted` is `false`, with *"Don't show again"*).
   - Authenticated WebSocket client (`SidecarClient`) sending `1.5s` heartbeats and optional `480p`/`720p`/`1080p` @ 30 FPS RGBA frames (`FV01` binary frames, dropped on backpressure when `ws.bufferedAmount > 0`).

3. **Python 3.11 Sidecar (`engine/`)**
   - Paired `sounddevice.InputStream` + `OutputStream` connected via bounded ring buffer and dedicated DSP worker thread (`48000 Hz`, `float32`, selectable `blockSize`: **`Low Latency 256` default**, **`Balanced 512`**, or **`Safe 1024`**; PortAudio callbacks remain strictly allocation-free). On startup when VB-Cable (or a virtual mic output) is absent, starts in **Standby / Capture-Only** mode keeping mic capture, `inputDb` VU telemetry, and `Hybrid` lip-sync active without auto-routing to default speakers. On USB/Bluetooth disconnect or PortAudio error, maintains fail-safe silent output (zero noise/pop) and emits structured `device_disconnected` event.
   - Monitor stream safety: `monitor_enabled` initializes to `False` on startup and only opens the monitor `OutputStream` when explicitly toggled ON by the user.
   - Optional **"Broadcast Voice Cleanup"** (`80 Hz` biquad high-pass + gentle `3:1` compressor, ~0.2 ms CPU), smooth RMS noise gate, STFT overlap-add pitch + cepstral formant shifter with lightweight per-preset character DSP (`Robot` metallic ring-mod, `Monster` sub-octave/deep formant, `Studio Warm` warm low-shelf EQ at ~15–25 ms latency), bypass fast-path (when preset is `bypass`, cleanup is disabled, and pitch/formant are near zero), `tanh` soft limiter (`-0.5 dBFS`), and **Soft Mute** (~5 ms fade ramp keeping input capture and `inputDb` VU telemetry live).
   - Pluggable **`onnxruntime-directml`** (`DmlExecutionProvider` → `CPUExecutionProvider`) with auto-tensor inspection (`[1, T]` / `[1, 1, T]` float32 + optional pitch) + optional `<model>.onnx.json` manifest + auto-resampling, enforcing **ONNX fail-closed mute** (immediately muting virtual mic output and emitting a structured WebSocket `onnx_error` event until the user switches preset or loads a valid `.onnx` model — never silently falling back to raw passthrough voice).
   - Lazy **`pyvirtualcam`** writer (OBS Virtual Camera / Unity Capture) using a single-slot latest-frame queue.
   - **`engine/broadcast_encoder.py` (`ffmpeg.exe` pipe):** Consumes `FV01` frames + **post-processed audio** (post-DSP/ONNX, post-Soft-Mute, post-ONNX Fail-Closed Mute — zero raw voice leaks) for local Video+Audio (`.mkv`/`.mp4`), **Audio-Only** (`.wav`/`.m4a`), and **RTMP/RTMPS** streaming (`NVENC`/`AMF`/`QSV`/`libx264` auto-probe; Stream Keys never logged).
   - Read-only Windows driver detection (`VB-Cable / VoiceMeeter` + `OBS Virtual Camera / Unity Capture` DirectShow registry probe).
   - Strict `127.0.0.1` WebSocket server with first-message token auth (`hmac.compare_digest`, close code `4001`), `5.0s` ping watchdog, and Win32 parent-PID liveness check (`OpenProcess` / `GetExitCodeProcess`).

---

## 2. System Dataflow Diagram

```mermaid
flowchart LR
    subgraph Renderer["Electron Renderer (React + Vite + TypeScript)"]
        CAM["Physical Webcam\ngetUserMedia"] --> MP["MediaPipe Face Landmarker\n(Offline WASM + .task)"]
        MP --> VRM["Three.js + @pixiv/three-vrm\n(Rig, Gaze, Lighting, Chroma Key)"]
        UI["Dark Studio UI\n(PiP, Devices, Voice Dock,\nDiagnostics, Onboarding)"]
        VRM -->|"Optional 480p/720p/1080p 30fps\nFV01 Binary WS (drop-on-backpressure)"| WS_CLIENT
        UI <-->|"Auth, Ping (1.5s), Config,\n20Hz Telemetry & Mic RMS"| WS_CLIENT["SidecarClient"]
    end

    subgraph Main["Electron Main (Node.js)"]
        PM["PythonProcessManager\n(SESSION_TOKEN, free port, 3x restart,\ntaskkill fallback)"]
        TRAY["System Tray + Always on Top\n(build/icon.ico)"]
        STORE["SettingsStore\n(userData + custom presets + .vrm)"]
        PRELOAD["preload.ts\n(contextBridge IPC)"]
        PRELOAD <--> PM
        PRELOAD <--> STORE
        PRELOAD <--> TRAY
    end

    UI <-->|"Electron IPC"| PRELOAD
    PM -->|"spawn --port --token --parent-pid"| PY_MAIN

    subgraph Sidecar["Python 3.11 Sidecar (engine/)"]
        PY_MAIN["main.py\n(5s Watchdog + Win32 Parent PID)"]
        WS_SRV["ipc_server.py\n(127.0.0.1 WS, Token Auth)"]
        AUDIO["audio_pipeline.py\n(Paired In/Out + RingBuffer + Soft Mute)"]
        DSP["dsp_processor.py\n(Cleanup 80Hz+3:1, Gate, STFT Pitch/Formant)"]
        ONNX["onnx_engine.py\n(DirectML + .onnx.json + Fail-Closed Mute)"]
        VCAM["virtual_cam.py\n(pyvirtualcam Single-Slot Writer)"]
        ENC["broadcast_encoder.py\n(FFmpeg Record / Audio-Only / RTMP)"]
        DEV["device_discovery.py\n(WASAPI Audio + VB-Cable + VCam Probe)"]

        WS_CLIENT <-->|"ws://127.0.0.1:PORT"| WS_SRV
        WS_SRV <--> AUDIO
        WS_SRV --> VCAM
        WS_SRV <--> ENC
        WS_SRV --> DEV
        AUDIO --> DSP
        AUDIO --> ONNX
        AUDIO -->|"Post-Processed Audio"| ENC
    end

    MIC["Physical Microphone"] --> AUDIO
    AUDIO --> VMIC["Target / VB-Cable Virtual Mic"]
    AUDIO -.->|"Monitor (ALWAYS OFF on launch)"| SPK["Headphones / Monitor"]
    VCAM --> VCAM_OUT["OBS Virtual Cam / Unity Capture"]
    ENC --> REC_OUT["Local .mkv/.mp4/.wav/.m4a & RTMP"]
```

---

## 3. Authenticated IPC & Watchdog Sequence

```mermaid
sequenceDiagram
    participant M as Electron Main
    participant R as Renderer (React)
    participant P as Python Sidecar

    M->>P: spawn(--port P --token T --parent-pid PID)
    P-->>M: stdout JSON {"event":"ready","port":P}
    R->>M: ipcRenderer.invoke("sidecar:get-config")
    M-->>R: { port: P, token: T, status: "running" }

    R->>P: WebSocket Connect (ws://127.0.0.1:P)
    R->>P: {"type":"auth","token":T}
    alt Invalid or missing token within 2s
        P-->>R: Close 4001 Unauthorized
    else Valid token (hmac.compare_digest)
        P-->>R: {"type":"auth_ok","providers":["DmlExecutionProvider","CPUExecutionProvider"]}
    end

    loop Every 1500ms (Watchdog timeout = 5000ms)
        R->>P: {"type":"ping","ts":1734000000}
        P-->>R: {"type":"pong","ts":1734000000}
    end

    R->>P: {"type":"get_devices"}
    P-->>R: {"type":"devices","inputs":[...],"outputs":[...],"drivers":{"vbCable":bool,"virtualCam":bool}}

    R->>P: {"type":"audio_config","inputId":1,"outputId":4,"monitorEnabled":false,"voiceCleanup":true,...}
    P-->>R: {"type":"telemetry","inputDb":-24.1,"outputDb":-18.3,"latencyMs":18.4,"backend":"dsp","muted":false}

    opt ONNX Load / Manifest / Runtime Error (Fail-Closed Mute)
        P-->>R: {"type":"onnx_error","code":"LOAD_FAILED","message":"...","muted":true}
    end

    opt Virtual Camera Enabled (480p/720p/1080p @ 30fps, bufferedAmount === 0)
        R->>P: Binary Frame [magic "FV01" (4B) | width (u16 LE) | height (u16 LE) | RGBA bytes]
    end
```

### 3.1 WebSocket Message & Binary Protocol Summary

| Message / Frame | Direction | Purpose & Key Invariants |
| --- | --- | --- |
| `auth` | Renderer → Sidecar | First message within `2s`: `{"type":"auth","token":"<SESSION_TOKEN>"}` checked via `hmac.compare_digest` (close `4001` on failure). |
| `auth_ok` | Sidecar → Renderer | Confirms auth and reports available ONNX providers (e.g., `["DmlExecutionProvider","CPUExecutionProvider"]`). |
| `ping` / `pong` | Bidirectional | Renderer sends `ping` every `1.5s`; Sidecar resets `5.0s` watchdog and replies `pong`. |
| `get_devices` / `devices` | Bidirectional | Enumerates WASAPI audio inputs/outputs and read-only driver flags (`vbCable`, `virtualCam`). |
| `audio_config` | Renderer → Sidecar | Applies device IDs, selectable `blockSize` (`256` default / `512` / `1024`), preset (`bypass`/`deep_male`/`female`/`child`/`cartoon`/`monster`/`robot`/`studio_warm`/`onnx_custom` or custom params), `voiceCleanup`, `onnxModelPath`, and `monitorEnabled` (always `false` on startup/recovery). |
| `set_mute` | Renderer → Sidecar | Triggers click-free ~5 ms **Soft Mute** ramp on output/monitor while keeping mic capture and `inputDb` telemetry live. |
| `virtual_cam_config` | Renderer → Sidecar | Starts/stops `pyvirtualcam` writer at `720p30` (default), `480p30` (low-CPU), or `1080p30` (high-res) with optional `mirror` boolean (**Mirror Virtual Camera Output**, independent of Renderer Mirror Tracking). |
| `record_config` | Renderer → Sidecar | Starts/stops `broadcast_encoder.py` local FFmpeg recording in Video+Audio (`.mkv`/`.mp4`) or **Audio-Only** (`.wav`/`.m4a`) consuming post-processed/post-Soft-Mute audio. |
| `stream_config` | Renderer → Sidecar | Starts/stops RTMP/RTMPS live broadcast (`NVENC`/`AMF`/`QSV`/`libx264`, bitrate/FPS); Stream Key supplied via DPAPI-decrypted `safeStorage` and redacted from logs. |
| `telemetry` | Sidecar → Renderer | ~20 Hz `inputDb`, `outputDb`, latency, active backend (`dsp`/`onnx`), mute/fail-closed state, plus active record/stream bitrate & dropped-frame counters. |
| `onnx_error` | Sidecar → Renderer | Emitted immediately on ONNX load, `.onnx.json` manifest, tensor, or runtime failure alongside forced fail-closed output mute. |
| `device_disconnected` | Sidecar → Renderer | Structured event emitted on USB/Bluetooth audio stream disconnect/error while holding output fail-safe silent so UI triggers Reconnect + inline quick switcher. |
| `FV01` binary frame | Renderer → Sidecar | Little-endian `<4sHH` (`"FV01"`, `width`, `height`) + raw RGBA frame bytes; Renderer drops frame if `ws.bufferedAmount > 0`. |

---

## 4. Target Monorepo Directory Structure

```text
fake-visual/
├── .github/workflows/
│   └── release-win.yml              # GitHub Actions matrix (windows-latest x64 + windows-11-arm arm64)
├── .agents/plugins/fake-visual-studio/ # Antigravity plugin (rules, skills, hooks, diagnostics MCP)
├── AGENTS.md                        # Workspace-level locked rules & approval policy
├── LICENSE / THIRD-PARTY-NOTICES.txt # GNU GPL-3.0 project license & FFmpeg/pyvirtualcam/OSS attributions
├── package.json / tsconfig.json / tsconfig.electron.json / vite.config.ts
├── index.html / .gitignore / electron-builder.yml
├── docs/                            # Versioned planning documentation (v0.0.1+)
├── build/
│   └── icon.ico                     # Multi-size Windows icon (256/64/32/16px)
├── scripts/
│   ├── fetch-mediapipe-assets.mjs   # Bundles WASM & face_landmarker.task into public/mediapipe/
│   ├── fetch-ffmpeg.mjs             # Downloads & SHA-256 verifies pinned Win x64/ARM64 ffmpeg.exe into resources/bin/
│   ├── generate-default-vrm.mjs     # Generates Stylized Cyberpunk/Broadcast Bot-Mascot VRM 1.0 bust at public/models/default.vrm
│   └── generate-icons.mjs           # Generates public/icon.svg and multi-res build/icon.ico
├── public/
│   ├── icon.svg                     # Minimalist studio icon SVG
│   ├── mediapipe/
│   │   ├── wasm/                    # Offline MediaPipe WASM runtime files
│   │   └── face_landmarker.task     # Offline MediaPipe Face Landmarker model
│   └── models/default.vrm           # Default bundled VRM 1.0 avatar
├── electron/
│   ├── main.ts                      # BrowserWindow, Always-on-Top, localized System Tray, OS locale detect, teardown
│   ├── preload.ts                   # Secure contextBridge API (window.fakeVisual)
│   ├── pythonManager.ts             # Ephemeral port, SESSION_TOKEN, 3x restart, log ring buffer, taskkill
│   └── settingsStore.ts             # userData/settings.json (Reset + Export/Import JSON), language, buffer/perf, calibration, presets, .vrm, last-backdrop.<ext>
├── src/
│   ├── main.tsx / App.tsx / index.css
│   ├── types/{ipc.ts,tracking.ts}
│   ├── i18n/
│   │   ├── index.ts                 # Typed offline i18n hook/provider + OS locale fallback to en
│   │   └── locales/                 # 10 offline JSON locales: en, id, ja, ko, zh-CN, es, pt-BR, fr, de, ru
│   ├── services/sidecarClient.ts    # Authenticated WS client, 1.5s ping, FV01 binary sender
│   ├── vision/
│   │   ├── faceTracker.ts           # MediaPipe FaceLandmarker (VIDEO mode, GPU -> CPU fallback)
│   │   └── poseMath.ts              # 4x4 matrix -> Euler, clamping, Mirror Tracking, R calibration, damp(), ARKit -> VRM
│   ├── avatar/
│   │   ├── AvatarScene.ts           # Three.js scene, presets + collapsible Advanced Lighting, DPR<=2 / Performance Mode + tray pause, Chroma Key/image, RGBA capture
│   │   ├── vrmLoader.ts             # GLTFLoader + VRMLoaderPlugin + .vrm validation (ext/size/GLB magic)
│   │   └── vrmRig.ts                # Head/neck 70/30, eye-gaze + Look at Camera, Hybrid lip-sync, idle blinks
│   ├── components/
│   ├── AvatarViewport.tsx       # 16:9 / Studio Mode Stage->Program viewport, drag/drop .vrm, Chroma Key & image backdrop, lighting/framing/Camera Lock, hotkeys
│   │   ├── SceneStrip.tsx           # Floating Scene Pill Strip + Cut / Fade transition pill
│   │   ├── TransportBar.tsx         # Floating bottom Transport Pill Bar (Stream, Record, VCam, Studio Mode, Mute, Calibrate R, VU/bitrate)
│   │   ├── WebcamPip.tsx            # Collapsible PiP webcam + tracking lock & FPS
│   │   ├── DeviceBar.tsx            # Devices, disconnect Reconnect + inline quick switcher, Mirror Tracking, Virtual Cam (High GPU+FPS/drop) & Mirror VCam, language, Reset/Export/Import
│   │   ├── AudioControlDock.tsx     # 9 built-in character presets + custom CRUD, Voice Cleanup, sliders, ONNX, Soft Mute, Monitor (OFF)
│   │   ├── DriverStatusBanner.tsx   # VB-Cable & Virtual Cam status + official install links
│   │   ├── DiagnosticsDrawer.tsx    # Collapsible live sidecar log viewer + Copy Logs
│   │   ├── OnboardingChecklistModal.tsx # Dismissible First-Run Setup Checklist
│   │   └── LevelMeter.tsx           # Real-time dBFS input/output VU meters
│   └── __tests__/                   # Vitest unit suites (poseMath, vrmLoader, vrmRig, sidecarClient, hotkeys, i18n)
├── resources/bin/                   # Optional bundled ffmpeg.exe for packaged recording & RTMP streaming
└── engine/
    ├── requirements.txt             # Windows x64 Python 3.11 deps (onnxruntime-directml)
    ├── requirements-arm64.txt       # Windows ARM64 fallback deps (onnxruntime CPU/DSP)
    ├── requirements-dev.txt         # pytest, pytest-asyncio, pyinstaller, onnx
    ├── fake_visual_engine.spec      # PyInstaller --onedir spec (collect_all + upx=False)
    ├── main.py                      # CLI entry, 5s watchdog, Win32 parent-PID monitor, --self-test
    ├── protocol.py                  # FV01 binary parser, AudioConfig, Record/Stream configs, presets
    ├── ipc_server.py                # 127.0.0.1 WebSocket server + first-message token auth
    ├── device_discovery.py          # WASAPI-first sounddevice listing + VB-Cable / Virtual Cam probe
    ├── audio_pipeline.py            # Paired InputStream/OutputStream + ring buffer + Soft Mute + Monitor + post-processed tee
    ├── dsp_processor.py             # 80Hz HPF + 3:1 compressor cleanup, noise gate, STFT pitch/formant
    ├── onnx_engine.py               # Auto-tensor inspection, <model>.onnx.json, resampling, fail-closed mute
    ├── virtual_cam.py               # pyvirtualcam single-slot writer (480p30 / 720p30 / 1080p30 + Mirror Virtual Camera Output)
    ├── broadcast_encoder.py         # FFmpeg pipe encoder: Video+Audio (.mkv/.mp4), Audio-Only (.wav/.m4a), RTMP (NVENC/AMF/QSV/x264)
    └── tests/
        ├── test_dsp.py
        ├── test_onnx_engine.py
        ├── test_ipc_watchdog.py
        ├── test_devices.py
        └── test_broadcast_encoder.py
