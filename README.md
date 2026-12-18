# Fake Visual Studio

Real-time **VTuber 3D Avatar & Voice-Transformation Broadcast Studio** for Windows (`x64` + `ARM64`) licensed under **`GPL-3.0`** and built with Electron, Vite, React, TypeScript, Three.js (`@pixiv/three-vrm` v3), offline MediaPipe Face Landmarker, and a paired Python 3.11 DSP / ONNX Runtime DirectML / Virtual Camera / FFmpeg sidecar.

> **Current Project Status:** **Phase 1.5 (Pre-Execution Detailed Documentation Complete)** — Awaiting explicit user authorization + **2× confirmation** before entering **Phase 2: AI Execution / Code Generation** (no dependencies installed, no app builds run, local Git initialized on `main`).

---

## Core v1.0 Capabilities

- **3D Avatar & Face Tracking (100% Offline):** Offline-bundled MediaPipe Face Landmarker (`52 ARKit` blendshapes) driving a procedural VRM 1.0 **Stylized Cyberpunk/Broadcast Bot-Mascot** starter bust (`default.vrm`) or custom `.vrm` (`0.x`/`1.0`, `<= 100 MB`), with `70/30` head/neck rigging, live eye gaze + **"Look at Camera"**, **Mirror Tracking**, **`R` Neutral Face Angle Calibration**, auto-expressions + optional `1`–`4` toggles, and selectable **`Hybrid` (default) / `Vision` / `Audio`** lip-sync.
- **Voice Changer & Strict Privacy:** Paired Windows PortAudio streams (`256` / `512` / `1024` sample buffers) with **Broadcast Voice Cleanup** (`80 Hz` HPF + `3:1` compressor), **9 built-in presets** (`Bypass`, `Deep Male`, `Female`, `Child`, `Cartoon`, `Monster`, `Robot`, `Studio Warm`, `ONNX Custom`) + custom preset CRUD, pluggable `.onnx` + `<model>.onnx.json` DirectML hooks with **ONNX Fail-Closed Mute**, **Soft Mute (`M`)**, **Standby / Capture-Only** fallback without VB-Cable, and **Monitor OFF on every startup**.
- **Modern Broadcast Deck (Anti-OBS-Clone):** Top floating **Scene Pill Strip**, toggleable **Studio Mode** (`Stage Preview` → `Cut / Fade` → `On-Air Program`), **3-Tab Right Inspector** (`Voice`, `Avatar & Scene`, `Broadcast & Devices`), bottom **Transport Pill Bar**, collapsible **Advanced Lighting** (Key/Fill/Rim + Exposure), 60 FPS Chroma Key & custom backdrop image (`Cover`/`Contain` + Blur), WebGL **Performance Mode** + smart System Tray pause, and hot-plug disconnect recovery with inline device switcher.
- **Virtual Cam, FFmpeg Recording & RTMP Streaming:** `pyvirtualcam` (`480p30` / `720p30` / `1080p30` + **Mirror Virtual Camera Output**), plus `ffmpeg.exe` recording in Video+Audio (`.mkv`/`.mp4`) and **Audio-Only** (`.wav`/`.m4a`), and **RTMP/RTMPS** streaming (`NVENC`/`AMF`/`QSV`/`libx264`) with DPAPI `safeStorage`-encrypted Stream Keys and strictly post-processed audio privacy.
- **10-Language Offline UI:** `en` & `id` (mandatory) + `ja`, `ko`, `zh-CN`, `es`, `pt-BR`, `fr`, `de`, `ru`, with Windows OS auto-detect and synchronized System Tray menu labels.

---

## Hardware Baseline & v1.0 Non-Goals

- **Minimum / Recommended Windows Specs:** Windows 10/11 64-bit (`x64` or `ARM64`), `8 GB RAM` min (`16 GB` rec), WebGL2 GPU, DX12 GPU for DirectML + NVENC/AMF/QSV. Missing/busy webcams degrade cleanly to **Audio-Only / Idle Avatar** mode.
- **Explicit v1.0 Out-of-Scope:** No 32-bit `x86`/macOS/Linux; no hand/finger or full-body pose tracking; no OBS-style Screen/Game/Window Capture or Browser Source compositor; no bundled third-party copyrighted `.vrm`/`.onnx` models or silent driver installers.

---

## Navigation

- **Workspace Governance & Locked Rules:** [AGENTS.md](./AGENTS.md)
- **Documentation Portal (`docs/`):** [docs/README.md](./docs/README.md)
- **Master Specification Index (`v0.0.1`):** [00-index.md](./docs/v0.0.1/00-index.md) (`00`–`19`, `ADR-01`–`ADR-37`, including `14-drp.md` & `15`–`19`)
- **Multi-Agent Operating Playbook:** [docs/agents/README.md](./docs/agents/README.md) (`00`–`20`)
