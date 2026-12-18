# Licensing, Open-Source Compliance & Third-Party Notices

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`
- **Project License:** **GNU General Public License v3.0 (`GPL-3.0`)** (`ADR-37`)

---

## 1. Project License Choice (`ADR-37`)

**Fake Visual Studio** is licensed under **GPL-3.0** (`LICENSE` at repository root in Phase 2). Choosing `GPL-3.0` ensures unambiguous legal compatibility when bundling **`ffmpeg.exe` (GPL build with `libx264`)** and **`pyvirtualcam` (`GPL-2.0+`)** inside the standalone Windows `.exe` installer without complex LGPL-only dynamic-link shims or dropping software x264 fallback.

---

## 2. Third-Party Dependency License Matrix

| Component / Package | Subsystem | License | Packaging / Compliance Action |
| --- | --- | --- | --- |
| **Electron** | Desktop Host | `MIT` | Ship copyright notice in `THIRD-PARTY-NOTICES.txt`. |
| **React & ReactDOM** | Renderer UI | `MIT` | Ship MIT notice in `THIRD-PARTY-NOTICES.txt`. |
| **Three.js** | 3D Engine | `MIT` | Ship MIT notice in `THIRD-PARTY-NOTICES.txt`. |
| **`@pixiv/three-vrm` (v3)** | VRM Rigging | `MIT` | Ship MIT notice in `THIRD-PARTY-NOTICES.txt`. |
| **`@mediapipe/tasks-vision`** | Vision / WASM | `Apache-2.0` | Include Apache-2.0 notice + offline `.task` attribution. |
| **Tailwind CSS & Lucide Icons** | Styling / Icons | `MIT` / `ISC` | Ship MIT & ISC notices in `THIRD-PARTY-NOTICES.txt`. |
| **Python 3.11 Runtime** | Sidecar Host | `PSF-2.0` | Ship Python Software Foundation attribution. |
| **`sounddevice` / PortAudio** | Audio I/O | `MIT` | Ship MIT notice for `sounddevice` & PortAudio binaries. |
| **`numpy` & `scipy`** | DSP / Resampling | `BSD-3-Clause` | Ship NumPy & SciPy BSD-3-Clause notices. |
| **`websockets`** | Local IPC | `BSD-3-Clause` | Ship `websockets` BSD notice. |
| **`onnxruntime-directml`** | AI Voice Inference | `MIT` | Ship Microsoft ONNX Runtime MIT notice (`x64` only). |
| **`pyvirtualcam`** | Virtual Camera | `GPL-2.0` | Covered under Fake Visual `GPL-3.0` compatibility. |
| **`FFmpeg` (`ffmpeg.exe` + `libx264`)** | Recording / RTMP | `GPL-3.0` | Ship `THIRD-PARTY-NOTICES.txt` + exact upstream source link/commit/SHA-256 build attribution. |

---

## 3. Distribution & UI Requirements

1. **Packaged Files (`electron-builder.yml`):** Bundle root `LICENSE` (`GPL-3.0`) and `THIRD-PARTY-NOTICES.txt` alongside `resources/`.
2. **In-App About / Licenses View:** Expose a compact **About & Open-Source Licenses** modal from the studio header/inspector displaying version (`1.0.0`), `GPL-3.0` license notice, third-party credits (`FFmpeg`, `pyvirtualcam`, `MediaPipe`, `@pixiv/three-vrm`, `ONNX Runtime`), and upstream FFmpeg source link.
3. **Unbundled External Assets / Drivers Notice:** Explicitly state that user-supplied `.vrm` avatars, `.onnx` voice checkpoints, `VB-Audio Virtual Cable`, and `OBS Virtual Camera` remain subject to their respective creators' licenses and are **not** bundled with Fake Visual Studio.
