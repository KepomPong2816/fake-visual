---
name: python-audio-sidecar
description: >-
  Use this skill when building, modifying, or debugging the Python 3.11 sidecar
  in engine/: sounddevice streaming, Broadcast Voice Cleanup, STFT DSP
  pitch/formant/noise-gate, ONNX Runtime DirectML fail-closed voice hooks &
  .onnx.json manifests, soft mute, pyvirtualcam, driver detection, or WS watchdog.
---

# Python Audio & Virtual Camera Sidecar Runbook

## Environment & Architecture
1. **Python 3.11 Virtualenv:** Use `engine/.venv` on Windows x64 (`engine/requirements.txt` with `onnxruntime-directml`, `numpy<2.0`, `sounddevice`, `scipy`, `websockets`, `pyvirtualcam`). Use `engine/requirements-arm64.txt` for Windows ARM64 CPU/DSP fallback.
2. **Paired Streams & Hot-Plug Safety (`engine/audio_pipeline.py`):** Open separate `sounddevice.InputStream` and `OutputStream` connected via a bounded ring buffer and dedicated DSP worker thread (`48000 Hz`, `float32`, selectable `blockSize`: **`Low Latency 256` default**, **`Balanced 512`**, or **`Safe 1024`**). Never allocate heavy memory or run FFT/ONNX inside PortAudio callbacks. On input/output USB or Bluetooth stream disconnect/error, keep outgoing audio fail-safe silent (no noise/pop) and emit a structured `device_disconnected` WebSocket event so the UI can trigger Reconnect or inline device switching.
3. **Monitor & Soft Mute Safety:**
   - `monitor_enabled` must initialize to `False` on startup and only open the monitor `OutputStream` when toggled ON by the user.
   - **Soft Mute (`M`):** Zeroes output and monitor buffers using a click-free ~5 ms fade ramp while keeping input capture and `inputDb` RMS telemetry active (for talking-while-muted detection and Hybrid lip-sync).
   - **Standby / Capture-Only Startup:** When VB-Cable (or a chosen output device) is absent on startup, run in Standby / Capture-Only mode keeping mic capture, `inputDb` VU meter, and `Hybrid`/`Audio` lip-sync active without auto-routing audio to default speakers.
4. **DSP Chain & Broadcast Voice Cleanup (`dsp_processor.py`):**
   - Optional **"Broadcast Voice Cleanup"** stage (`80 Hz` biquad high-pass rumble filter + gentle `3:1` voice compressor, ~0.2 ms CPU) ahead of pitch/formant.
   - Bypass fast-path when preset is `bypass`, cleanup is disabled, and pitch/formant are near zero.
   - Smooth RMS noise gate (attack/release envelope) + STFT overlap-add pitch & cepstral formant shift + lightweight per-preset character DSP (`Robot`: metallic ring-modulation; `Monster`: sub-octave/deep formant; `Studio Warm`: warm low-shelf EQ) keeping ~15–25 ms latency + `tanh` soft limiter (`-0.5 dBFS`).
   - Support **9 built-in voice changer presets** (8 real-time DSP character profiles: `Bypass`, `Deep Male`, `Female`, `Child`, `Cartoon`, `Monster`, `Robot`, `Studio Warm`, plus `ONNX Custom`) plus Save/Rename/Delete custom user presets persisted in `userData/settings.json`.
5. **ONNX Auto-Inspection, Manifest & Fail-Closed Mute (`onnx_engine.py`):**
   - Initialize `OnnxVoiceEngine` with `['DmlExecutionProvider', 'CPUExecutionProvider']`.
   - Auto-inspect `.onnx` input/output tensors (`[1, T]` / `[1, 1, T]` float32 + optional scalar pitch input) and load optional `<model>.onnx.json` sidecar manifest (`sample_rate`, `block_size`, tensor names) with automatic resampling if needed, emitting inspected metadata (active provider, tensor names/shapes, sample rate, manifest status) so the UI can show the auto-inspection summary + **"Copy Sample `.onnx.json`"** helper.
   - **ONNX Fail-Closed Mute:** If a custom `.onnx` model fails to load, mismatches manifest/tensor expectations, or throws an error during streaming, mute virtual mic output immediately and emit a structured error event over WebSocket until the user switches to a DSP preset or loads a valid `.onnx` model — **never** leak raw passthrough voice.
6. **IPC, Binary Video & Watchdog (`ipc_server.py`, `main.py`):**
   - Bind `127.0.0.1` only; enforce first-message token auth (`hmac.compare_digest`, close `4001` on failure).
   - Parse `FV01` binary frames (`<4sHH` + RGBA bytes) into a single-slot drop-old-frames `VirtualCamOutput` writer (`720p30` default, `480p30` low-CPU, `1080p30` high-res) with optional **Mirror Virtual Camera Output** (`mirror` boolean in `virtual_cam_config`, independent of Renderer Mirror Tracking).
   - Enforce `5.0s` heartbeat watchdog and Win32 parent-PID check so the sidecar self-terminates if Electron disconnects or exits.
7. **FFmpeg Broadcast Recording & RTMP Streaming (`engine/broadcast_encoder.py`):**
   - Pipe `FV01` frames + **post-processed audio** (post-DSP/ONNX, post-Soft-Mute, honoring ONNX Fail-Closed Mute — **never** leaking raw mic audio) into bundled `ffmpeg.exe` (`resources/bin/ffmpeg.exe` or detected system FFmpeg in dev) for Video+Audio recording (`.mkv`/`.mp4`), **Audio-Only recording** (`.wav`/`.m4a` without requiring webcam/WebGL), and **RTMP/RTMPS** live streaming (YouTube, Twitch, Custom RTMP) with GPU encoder auto-probe (`h264_nvenc` → `h264_amf` → `h264_qsv` → `libx264` fallback).
   - Never log RTMP Stream Keys to stdout, log ring buffer, or Diagnostics Drawer; pass secrets only via authenticated WS/ephemeral stdin/env.

## Verification
Run `engine\.venv\Scripts\pytest.exe engine\tests -v` to verify DSP stability, Broadcast Voice Cleanup, synthetic `.onnx` + `.onnx.json` manifest DirectML/CPU inference, ONNX fail-closed mute behavior, soft mute ramp, WS auth rejection, 5s watchdog subprocess exit, FFmpeg encoder command/privacy guards, and driver detection heuristics.

## Verified Phase 4 Runtime Notes
- **Python 3.11 Isolation via `uv`:** When the host uses Python 3.15+, create `engine/.venv` with `uv venv engine\.venv --python 3.11 --seed` (`onnxruntime-directml` and `pyvirtualcam` require Python 3.11–3.14 wheels).
- **Real 1-Frame Encoder Probe & Silence Keepalive:** `probe_video_encoders()` runs a 1-frame null FFmpeg test per hardware codec so GPUs without NVENC (e.g., `GeForce MX450`) fall cleanly to `h264_qsv`/`libx264`. `_FfmpegSession` injects digital silence (`0.0`) after `> 100 ms` without mic data so `.mkv`/`.mp4`/RTMP never stall at 0 bytes.
- **Windows Bluetooth Cleanup:** `device_discovery.py` cleans `@System32\drivers\bthhfenum.sys...` indirect names (including nested parentheses) and drops ghost empty-parenthesis entries (`Headphones ()`, `Input ()`, `Microphone Array 1 ()`).
- **Control-Role Auth:** `ipc_server.py` supports optional `"role": "control"` (still requiring `hmac.compare_digest` token auth) so Electron Main can dispatch DPAPI-decrypted `stream_config` without displacing the Renderer telemetry socket.
