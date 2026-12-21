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

## 3. Diagnostics Drawer, Persistent Error Logs & Process Health

- **Persistent Log Files (`electron/errorLogger.ts`):**
  - Stored under `%APPDATA%\Fake Visual Studio\logs\`:
    - `error.log` — `error` & `fatal` events across **Electron Main** (`uncaughtException`, `unhandledRejection`, `child-process-gone`), **Renderer** (`window.error`, `unhandledrejection`, React `ErrorBoundary`, `render-process-gone`), **Python Sidecar** (error/traceback lines & `crashed`/`error` status), and **Auto-Updater**.
    - `app.log` — full session timeline including session headers and info/warn/error entries.
  - **Automatic Log Rotation:** Rotates to `error.log.1` / `app.log.1` at `2 MB` per file.
  - **Automatic Secret Redaction:** Masks session tokens, registered secrets, RTMP URL stream keys, and JSON `"streamKey"` / `"token"` values as `***REDACTED***`.
- **Diagnostics Drawer (`Copy Logs`, `Open Logs Folder`, `Save Error Log`):**
  - Click **Open Logs Folder** to inspect `error.log` / `app.log` directly in Explorer.
  - Click **Save Error Log** to export a redacted combined diagnostic report (`fake-visual-error-report.log`) containing the tail of `error.log`, `app.log`, app metadata, and the sidecar ring buffer (`<= 500` lines).
- **Reporting Bugs on GitHub:** Use the **Bug Report** issue template (`.github/ISSUE_TEMPLATE/bug_report.yml`) and attach `error.log` or the exported diagnostic report.
- **Zero-Orphan Check (PowerShell):**
  ```powershell
  Get-Process -Name "fake-visual*","python*","ffmpeg*" -ErrorAction SilentlyContinue | Select-Object ProcessName, Id, Path
  ```
  After closing Electron cleanly (or killing Electron via Task Manager), all sidecar/FFmpeg processes must terminate within `<= 5.0s` via the WS watchdog + Win32 parent-PID monitor (`ADR-25`).

---

## 4. Verified Phase 4 Runtime Notes (`2026-12-21`)

- **Host Python 3.15+ Compatibility (`uv`):** Because `onnxruntime-directml` and `pyvirtualcam` do not yet ship `cp315` Windows wheels on PyPI, keep `engine/.venv` isolated on **CPython 3.11** using `uv venv engine\.venv --python 3.11 --seed` (leaves the system Python untouched).
- **Hardware Encoder Probe (`MX450` / `Iris Xe`):** `broadcast_encoder.py` executes a real 1-frame null FFmpeg test (`h264_nvenc` → `h264_amf` → `h264_qsv` → `libx264`) instead of relying solely on `ffmpeg -encoders`. Laptops with `NVIDIA GeForce MX450` (no NVENC chip) automatically skip `h264_nvenc` and select `h264_qsv` or `libx264`.
- **Fail-Safe Silence Keepalive on FFmpeg Pipe:** When Video+Audio recording or RTMP streaming runs without an active microphone block for `> 100 ms`, `_FfmpegSession` injects digital silence (`0.0`) so output containers (`.mkv`/`.mp4`) never stall at 0 bytes.
- **Windows Bluetooth Audio Device Names:** `device_discovery.py` cleans raw PortAudio indirect strings (`@System32\drivers\bthhfenum.sys...`, including nested parentheses) into readable labels and filters empty-parenthesis ghost entries (`Headphones ()`, `Input ()`, `Microphone Array 1 ()`).
- **Electron Hardening:** `electron/main.ts` runs with `sandbox: true` and reads `settingsStore.getCachedSettings()` inside `minimize`/`close`/`window-all-closed` events.
- **Standalone PyInstaller `--self-test`:** Run against `release\win-unpacked\resources\engine\fake-visual-engine.exe --self-test` (not `dist-engine/`) when verifying bundled `ffmpeg.exe` resolution (`exe_dir/../bin/ffmpeg.exe`).
