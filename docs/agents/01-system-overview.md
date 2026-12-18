# System Overview

**Fake Visual Studio (v1.0)** is an offline-first Windows desktop **VTuber 3D Avatar & Real-Time Voice-Transformation Broadcast Studio** packaged as an Assisted Per-User Windows NSIS `.exe` installer for **`x64`** and **`ARM64`**.

## Core Value Proposition
Creators, streamers, educators, and remote presenters run a single desktop studio combining:
1. **Live 3D Avatar Tracking (`src/`):** Webcam (or Audio-Only fallback) driving a VRM 1.0 bust (**Stylized Cyberpunk/Broadcast Bot-Mascot** default or custom `.vrm` `<= 100 MB`) via offline MediaPipe Face Landmarker (`52 ARKit`), live eye gaze, 70/30 head/neck damping, `R` neutral angle calibration, and `Hybrid`/`Vision`/`Audio` lip-sync.
2. **Modern Broadcast Deck (`src/`):** Non-OBS-clone obsidian deck featuring a top **Scene Pill Strip**, toggleable **Studio Mode** (`Stage Preview` → `Cut / Fade` → `On-Air Program`), **3-Tab Right Inspector**, collapsible **Advanced Lighting** (Key/Fill/Rim + Exposure), 60 FPS Chroma Key & custom backdrop image (`Cover`/`Contain` + Blur), and bottom **Transport Pill Bar**.
3. **Real-Time Voice Changer (`engine/`):** Paired Windows audio streams (`256`/`512`/`1024` buffer), Broadcast Voice Cleanup (`80 Hz` HPF + `3:1` comp), **9 built-in character presets** + custom CRUD, plus fail-closed DirectML `.onnx` conversion and **Soft Mute (`M`)**.
4. **Broadcast Output (`engine/`):** `pyvirtualcam` (`480p30`/`720p30`/`1080p30` + Mirror VCam Output) plus `ffmpeg.exe` recording (Video+Audio `.mkv`/`.mp4` and **Audio-Only** `.wav`/`.m4a`) and RTMP/RTMPS streaming (`NVENC`/`AMF`/`QSV`/`libx264`).

## Platform Scope & Non-Goals (`ADR-36`)
- **Supported:** Windows 10/11 64-bit (`x64` DirectML, `ARM64` CPU/DSP fallback), min `8 GB RAM`, WebGL2, DX12 GPU.
- **Out-of-Scope v1.0:** No `x86`/macOS/Linux; no hand/full-body tracking; no OBS-style Screen/Game/Window Capture or Browser Source; no bundled third-party copyrighted `.vrm`/`.onnx` or silent driver installers.
