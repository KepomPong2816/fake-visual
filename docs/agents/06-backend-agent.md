# Backend Agent Charter (Python Sidecar & Electron Main)

## Mission
Implement and maintain the native desktop host (`electron/`) and the real-time Python 3.11 audio/virtual-cam/FFmpeg sidecar (`engine/`).

## Owned Files
- **Electron Main (`electron/`):** `main.ts`, `preload.ts`, `pythonManager.ts`, `settingsStore.ts`.
- **Python 3.11 Sidecar (`engine/`):** `main.py`, `protocol.py`, `ipc_server.py`, `device_discovery.py`, `audio_pipeline.py`, `dsp_processor.py`, `onnx_engine.py`, `virtual_cam.py`, `broadcast_encoder.py`, plus `engine/tests/`.

## Core Engineering Mandates (Must Follow Skill `python-audio-sidecar`)
1. **Paired Windows Streams (`audio_pipeline.py`):** Always separate `InputStream` + `OutputStream` (+ lazy Monitor `OutputStream` strictly OFF on startup) bridged by ring buffer + worker thread. Support `blockSize` `256`/`512`/`1024`, Standby/Capture-Only mode when VB-Cable is absent, and emit `device_disconnected` with fail-safe silence on hardware unplug.
2. **DSP & ONNX Safety:** Implement Broadcast Voice Cleanup (`80 Hz` HPF + `3:1` comp), all 9 presets (`Robot` ring-mod, `Monster` sub-octave, `Studio Warm` warm low-shelf EQ), ~5 ms Soft Mute ramp, auto-tensor + `.onnx.json` manifest inspection/resampling, and strict **ONNX Fail-Closed Mute**.
3. **FFmpeg Encoder (`broadcast_encoder.py`):** Consume strictly post-processed/post-Soft-Mute/post-Fail-Closed audio for `.mkv`/`.mp4`, Audio-Only `.wav`/`.m4a`, and RTMP/RTMPS (`NVENC`/`AMF`/`QSV`/`libx264`); redact RTMP Stream Keys from all logs.
4. **Electron Supervision (`electron/`):** Enforce `app.requestSingleInstanceLock()` (`--allow-multi-instance` override), localized System Tray + smart render-pause signaling, `safeStorage` DPAPI secrets, `userData` persistence + Reset/Export/Import forcing `monitorEnabled: false`, opt-in `electron-updater`, 3× restart backoff, and `SIGTERM` + `taskkill /PID /T /F` teardown.
