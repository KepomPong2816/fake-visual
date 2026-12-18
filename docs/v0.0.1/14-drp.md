# Disaster Recovery & Failover Plan (DRP)

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`
- **Scope:** Client-side resilience, fail-closed voice privacy, zero data loss, and zero orphan process guarantees for Fake Visual Studio v1.0.

---

## 1. Recovery Objectives Summary

| Failure Scenario | Severity | Automated Detection Signal | Recovery Time Objective (RTO) | Data / Privacy Guarantee (RPO) |
| --- | --- | --- | --- | --- |
| **F1. Python Sidecar Crash** | Critical | `child.on('exit')` in `pythonManager.ts` | `< 3.5s` (attempt 1 of 3) | **Monitor forced `false`**; ONNX fail-closed preserved |
| **F2. ONNX Load / Runtime Error** | Critical | Exception or NaN/Inf in `onnx_engine.py` | Immediate (`< 5 ms`) | **Fail-Closed Mute = `0.0`** — zero raw mic voice leak |
| **F3. USB / Bluetooth Device Disconnect** | High | `devicechange` + PortAudio `device_disconnected` | Immediate fail-safe silence; `< 2s` quick switch | Zero noise bursts; auto-recover or inline switch |
| **F4. Missing / Busy Physical Webcam** | Medium | `getUserMedia` `NotFound` / `NotReadable` | Immediate (`< 500 ms`) | Seamless **Audio-Only / Idle Avatar** fallback (no crash) |
| **F5. WebGL GPU Context Loss** | High | Canvas `webglcontextlost` event | `~1–3s` (`webglcontextrestored`) | Preserves active audio/sidecar uninterrupted |
| **F6. Corrupt `settings.json` / `.vrm` / Backdrop** | Medium | JSON parse error or invalid magic bytes | Immediate on startup | Clean factory/default fallback (`default.vrm` / `Studio Dark`) |
| **F7. Recording Interrupted / Disk Full** | High | FFmpeg non-zero exit / write error | Immediate alert (`broadcast_error`) | Default `.mkv` container remains playable up to last cluster |
| **F8. Electron Main Killed Abruptly** | High | `5.0s` ping timeout + Win32 PPID exit | `<= 5.0s` | Zero orphaned `python.exe` / `ffmpeg.exe` / VCam locks |
| **F9. Corrupt / Unwanted Update** | Low | User-declined or failed `electron-updater` | Immediate fail-silent | Offline studio launches normally on current working version |

---

## 2. Detailed Failover Procedures

### F1. Python Sidecar Crash Recovery (`electron/pythonManager.ts`, `ADR-25`)
1. Capture exit code and last stdout/stderr lines in Diagnostics ring buffer.
2. Retry spawn automatically up to **3×** with exponential backoff (`1s`, `2s`, `4s`), allocating a fresh `127.0.0.1` port and `SESSION_TOKEN`.
3. Re-dispatch active `audio_config` & `virtual_cam_config` while strictly forcing `monitorEnabled = false` and keeping `onnxFailClosed` locked if ONNX triggered the crash.
4. After 3 consecutive failures, enter `failed` state, keep Electron Studio UI open so Diagnostics Logs can be copied via **Copy Logs**, and expose manual **Restart Sidecar** button.

### F2. ONNX Fail-Closed Mute (`engine/onnx_engine.py`, `ADR-22`)
1. On load failure, `<model>.onnx.json` mismatch, tensor rank/shape error, or runtime NaN/Inf/exception, immediately set `onnx_fail_closed = True`.
2. Zero outgoing audio across Virtual Mic, Monitor, and `broadcast_encoder.py` tee bus.
3. Emit `onnx_error`; keep output locked at silence until user selects a working DSP preset or loads a valid `.onnx` model.

### F3 & F4. Hardware Disconnect & Camera Fallback (`ADR-29`, `ADR-36`)
- **Audio/Webcam Unplug:** Hold outgoing buffers at `0.0`, raise top warning banner with **Reconnect** (retries original device ID/name), auto-recover if plugged back in, and render an **inline quick dropdown** for active Input Mic, Virtual Mic Output, and Webcam.
- **No Webcam / Busy Camera:** Keep `Hybrid`/`Audio` lip-sync driven by Python `inputDb` telemetry + idle breathing/blinks so users can still stream VRM or record **Audio-Only** cleanly.

### F5 & F6. GPU Context Loss & Corrupted User State (`ADR-06`, `ADR-28`)
- **`webglcontextlost`:** Call `event.preventDefault()`, pause `FV01` frame reads cleanly (without disturbing audio), and re-hydrate Three.js scene, VRM model, lighting preset, and backdrop when `webglcontextrestored` fires.
- **Corrupt `settings.json` / `.vrm` / Backdrop:** Back up corrupted `settings.json` to `settings.corrupt.<ts>.json` before writing clean defaults (always `monitorEnabled: false`), fall back missing `.vrm` to `public/models/default.vrm`, fall back missing backdrop image to `Studio Dark`, and support one-click JSON restore via **Import Settings**.

### F7 & F8. Recording Resilience & Zero-Orphan Teardown (`ADR-35`)
- **Crash-Safe Recording Default:** Default Video+Audio container is `.mkv` (Matroska) so even an unexpected power cut leaves already-written footage readable; on stop, FFmpeg receives `q` + EOF on pipes (`stdin`) with a `3.0s` grace wait before terminate.
- **Clean & Abrupt Shutdown:** `before-quit` sends stop + `SIGTERM` and falls back to `taskkill /PID <pid> /T /F`. If Electron is force-killed, Python's `5.0s` WS watchdog and `1.0s` Win32 parent-PID (`OpenProcess`/`GetExitCodeProcess`) check close PortAudio, `pyvirtualcam`, and child `ffmpeg.exe` processes automatically.
