# Performance Targets, Budgets & Profiling Guide

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`

---

## 1. Real-Time Latency & CPU Budgets

### 1.1 Audio Pipeline (`48000 Hz`, `float32`, Mono/Dual)

| Profile (`audio.bufferSize`) | Hop Duration | End-to-End Target (DSP Mode) | Target CPU Usage (1 Core) | Intended Scenario |
| --- | --- | --- | --- | --- |
| **`Low Latency 256`** *(default)* | `5.33 ms` | `<= 25 ms` (`~15–22 ms` typical) | `< 6%` | Modern desktops/laptops, wired USB mics |
| **`Balanced 512`** | `10.67 ms` | `<= 35 ms` | `< 4.5%` | Mid-range laptops sharing GPU + OBS |
| **`Safe 1024`** | `21.33 ms` | `<= 55 ms` | `< 3.5%` | Older CPUs, Bluetooth headsets, heavy game loads |

- **Broadcast Voice Cleanup (`80 Hz` HPF + `3:1` comp):** Budget `<= 0.25 ms` per 256-sample block.
- **ONNX Inference (`DmlExecutionProvider`):** Block processing budget must remain `< block_size / sample_rate` (e.g., `< 21.3 ms` per 1024-sample chunk) to avoid `xruns`; if DirectML exceeds budget or errors, fail-closed mute protects stream integrity.
- **Soft Mute (`M`):** `5.0 ms` (`240` samples) fade ramp — zero audible click.

---

## 2. Visual, WebGL & `FV01` IPC Budgets

### 2.1 WebGL Rendering Modes (`ADR-30`)

| Mode | Frame Rate Target | Pixel Ratio (`DPR`) | System Tray Minimized Behavior |
| --- | --- | --- | --- |
| **`Smooth 60 FPS`** *(default)* | `60 FPS` (`16.6 ms`) | `min(devicePixelRatio, 2)` | **Paused** (`0% GPU`) unless VCam, Record, or Stream active |
| **`Performance Mode`** | `30 FPS` (`33.3 ms`) | `1.0x` | **Paused** (`0% GPU`) unless VCam, Record, or Stream active |

### 2.2 `FV01` Virtual Cam & FFmpeg Readback Bandwidth

| Resolution | Frame Size (`RGBA + 8B hdr`) | Data Rate @ `30 FPS` | UI Badge / Policy |
| --- | --- | --- | --- |
| `480p30` (`854×480`) | `1.64 MB` | `~49.2 MB/s` | Low-CPU laptop mode; drops frame if `ws.bufferedAmount > 0` |
| `720p30` (`1280×720`) *(default)* | `3.69 MB` | `~110.6 MB/s` | Standard Zoom/Discord/OBS profile; drops frame on backpressure |
| `1080p30` (`1920×1080`) | `8.29 MB` | `~248.8 MB/s` | Labeled **`"High GPU"`** + live FPS/dropped-frame badge; no forced auto-downgrade |

---

## 3. FFmpeg Recording / Streaming & Footprint Targets

- **Encoder Preference:** Hardware (`h264_nvenc` / `h264_amf` / `h264_qsv` at `< 5% CPU`) → `libx264` (`veryfast` + `zerolatency` CPU fallback).
- **Recommended Streaming Bitrates:** `720p30`: `3500–4500 kbps` video + `160 kbps` AAC audio | `1080p30`: `6000 kbps` video + `192 kbps` AAC audio.
- **Audio-Only Recording:** `< 2%` CPU (`pcm_s24le` `.wav` or `aac 192 kbps` `.m4a`), works with paused WebGL / no webcam.
- **Memory & Disk Footprint Budgets:**
  - Idle Studio RAM (`Smooth 60`, DSP mode): `< 550 MB` total across Electron Main, Renderer, and Python sidecar.
  - Packaged Installer Size (`x64` w/ Python DirectML sidecar + `ffmpeg.exe`): ~`180–260 MB` compressed NSIS `.exe`.

---

## 4. Profiling Checkpoints (Phase 3 & Phase 4)
1. Monitor `telemetry.latencyMs`, `telemetry.xruns`, and `vcamDroppedFrames` under a 10-minute continuous `720p30` + `Deep Male` DSP soak run.
2. Verify GPU utilization drops near `0%` within `1s` of Tray minimize when VCam/Record/Stream are OFF, and remains stable at `30 FPS` when VCam is active in Tray.
