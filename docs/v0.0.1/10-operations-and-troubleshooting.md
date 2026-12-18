# Operations, Diagnostics & Troubleshooting Runbook

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`

---

## 1. Windows Audio & Virtual Driver Operations

### 1.1 VB-Cable / VoiceMeeter Routing Check
- **Symptom:** App starts in **Standby / Capture-Only** mode (`standbyMode: true`) and Discord/Zoom shows no Fake Visual mic input.
- **Cause:** `VB-Audio Virtual Cable` (`CABLE Input`) is not installed or disabled in Windows Sound Control Panel (`mmsys.cpl`).
- **Action:** Click **VB-Cable Download** in the `DriverStatusBanner` (allowlisted HTTPS link), install `VBCABLE_Driver_Pack`, click **Refresh Devices**, set Fake Visual output to `CABLE Input (VB-Audio Virtual Cable)`, and set Discord/Zoom input to `CABLE Output (VB-Audio Virtual Cable)`. Ensure both devices allow `48000 Hz` in Windows Sound Properties.

### 1.2 Audio Crackles, Pops or `xruns > 0`
- **Symptom:** Telemetry reports rising `xruns` or choppy output on older CPUs or Bluetooth headsets.
- **Action:** Open **Broadcast & Devices** / **Audio** tab and raise **Audio Buffer** from `Low Latency 256` → `Balanced 512` → `Safe 1024` (`ADR-18`). Avoid running Bluetooth HFP hands-free profile alongside high-bitrate `1080p30` WebGL.

### 1.3 ONNX Fail-Closed Mute Triggered (`onnx_error`)
- **Symptom:** Virtual mic output and recordings go silent with an ONNX error banner.
- **Cause:** Missing `.onnx`, corrupt protobuf, tensor rank/dtype mismatch, or incompatible `<model>.onnx.json`.
- **Expected Safety Behavior (`ADR-22`):** Output MUST stay muted (never leaks raw mic voice).
- **Recovery:** Check the **ONNX Auto-Inspection Card** + Diagnostics Drawer message, either provide a matching `<model>.onnx.json` (click **Copy Sample `.onnx.json`**) or switch preset back to `Bypass` / `Studio Warm` / DSP character preset.

---

## 2. Virtual Camera, WebGL & FFmpeg Operations

### 2.1 Virtual Camera Not Visible in Zoom / Discord / OBS
- **Check:** Ensure `OBS Studio >= 30` (with Virtual Camera registered once) or `Unity Video Capture` is installed. Verify `virtualCam` probe in **Diagnostics Drawer** or **First-Run Setup Checklist**.
- **If Busy:** Close other software holding `OBS Virtual Camera`, toggle `VCam` OFF then ON in the **Transport Pill Bar**.

### 2.2 High `vcamDroppedFrames` at `1080p30` (`"High GPU"`)
- **Action:**
  1. Enable WebGL **Performance Mode** (`30 FPS` + `DPR 1x`) so GPU resources go to tracking & frame capture rather than 60 Hz UI preview.
  2. Switch Virtual Cam resolution from `1080p30` → `720p30` (recommended default) or `480p30`.
  3. Minimize Fake Visual to the System Tray only *if* VCam is OFF; when VCam/Record/Stream is active, tray keeps WebGL frames alive by design (`ADR-30`).

### 2.3 FFmpeg / RTMP Streaming Issues
- **`FFMPEG_NOT_FOUND`:** Verify `resources/bin/ffmpeg.exe` exists in packaged installs or `ffmpeg` is on `PATH` in dev.
- **`ENCODER_INIT_FAILED`:** Switch encoder from specific GPU (`nvenc`/`amf`/`qsv`) back to `auto` so `broadcast_encoder.py` probes down to `libx264`.
- **`RTMP_CONNECT_FAILED`:** Verify ingest URL and Stream Key via DPAPI secret controls; check Diagnostics Drawer (note: Stream Keys are automatically shown as `***REDACTED***`).

---

## 3. Diagnostics Drawer & Process Health Verification

- **Diagnostics Drawer (`Copy Logs`):** Aggregates Electron Main lifecycle events (`3×` restart counter, `--port`), sanitized sidecar stdout/stderr ring buffer (`<= 500` lines), WebSocket close codes (`4001`), and `ffmpeg` redacted errors.
- **Zero-Orphan Check (PowerShell):**
  ```powershell
  Get-Process -Name "fake-visual*","python*","ffmpeg*" -ErrorAction SilentlyContinue | Select-Object ProcessName, Id, Path
  ```
  After closing Electron cleanly (or killing Electron via Task Manager), all sidecar/FFmpeg processes must terminate within `<= 5.0s` via the WS watchdog + Win32 parent-PID monitor (`ADR-25`).
