# Audio Engine, DSP Chain, FFmpeg Encoder & Watchdog Specification

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`
- **Status:** Finalized Blueprint (Awaiting 2× Confirmed Authorization for Phase 2)

---

## 1. Paired PortAudio Stream & Ring-Buffer Architecture (`engine/audio_pipeline.py`)

### 1.1 Why Paired Streams Are Mandatory on Windows (`ADR-18`)
- Physical microphones on Windows often run under `MME` or `DirectSound`, whereas VB-Cable (`CABLE Input`) or VoiceMeeter frequently exposes `Windows WASAPI` / `WDM-KS` at fixed `48000 Hz` or `44100 Hz`.
- Opening a single full-duplex `sounddevice.Stream` across mismatched host APIs raises `PortAudioError` on Windows. Therefore `AudioPipeline` **always** opens:
  1. Dedicated `sounddevice.InputStream` (`channels=1`, `dtype='float32'`, `samplerate=48000`)
  2. Dedicated `sounddevice.OutputStream` (`channels=1` or `2` duplicated, `dtype='float32'`, `samplerate=48000`)
  3. Lazy Monitor `sounddevice.OutputStream` — **strictly `None` (closed) on startup**, opened only when `monitor_enabled == True` is explicitly requested by the user.

### 1.2 Allocation-Free Callback & Selectable Buffer Policy
- **Supported `blockSize` Values:** `256` (`Low Latency`, ~5.3 ms hop / ~15–22 ms total latency — default), `512` (`Balanced`), `1024` (`Safe` anti-crackle for older CPUs or Bluetooth headsets).
- **PortAudio Callbacks:** Pre-allocated fixed NumPy circular ring buffers (`Lock`/SPSC indices); **zero** heap allocations, **zero** FFTs, **zero** ONNX inference, and **zero** logging I/O inside PortAudio interrupt callbacks.
- **Standby / Capture-Only Mode:** When VB-Cable (`outputId is None`) is absent on startup, `InputStream` + worker DSP + `inputDb` telemetry + `Hybrid` lip-sync still run normally, while virtual output writing is skipped cleanly — never auto-routing mic audio to default Windows speakers.
- **Disconnect Safety (`ADR-29`):** Any PortAudio callback `status` flag error or stream exception immediately zeros outgoing buffers (fail-safe silence), prevents clicks/pops, and pushes `device_disconnected` over WebSocket.

---

## 2. Real-Time DSP & Voice Privacy Pipeline (`engine/dsp_processor.py`)

```mermaid
flowchart LR
    MIC["Physical Mic Input\n(48 kHz float32)"] --> RB_IN["Input Ring Buffer\n(Allocation-Free Callback)"]
    RB_IN --> IN_RMS["Compute inputDb\n(Always Active for VU & Hybrid Lip-Sync)"]
    RB_IN --> CLEAN["Broadcast Voice Cleanup\n(80 Hz Butterworth HPF + 3:1 Comp)"]
    CLEAN --> GATE["Smooth RMS Noise Gate\n(Attack/Release Envelope)"]
    GATE --> MODE{"Backend?"}
    MODE -->|"Bypass Fast-Path"| GAIN["1:1 Zero-Copy Pass"]
    MODE -->|"DSP Character Preset"| STFT["STFT Overlap-Add (75% Hann)\nPitch + Cepstral Formant + Effect"]
    MODE -->|"ONNX Custom"| ONNX["onnx_engine.py\n(DirectML -> CPU + Auto-Resample)"]
    ONNX -.->|"Error / Mismatch"| FAIL["Fail-Closed Gate = 0.0\n(+ emit onnx_error)"]
    GAIN --> LIM["tanh Soft Limiter (-0.5 dBFS)"]
    STFT --> LIM
    ONNX --> LIM
    FAIL --> MUTE
    LIM --> MUTE["Soft Mute (~5 ms Fade Ramp)"]
    MUTE --> OUT_VMIC["Virtual Mic OutputStream\n(VB-Cable / Target)"]
    MUTE -.->|"If monitor_enabled == True"| OUT_MON["Headphone Monitor OutputStream"]
    MUTE -->|"Post-Processed Audio Tee"| ENC["broadcast_encoder.py\n(FFmpeg Record / RTMP Stream)"]
```

### 2.1 DSP Stage Parameters & Constraints
1. **Broadcast Voice Cleanup (`voiceCleanup: bool`):**
   - `scipy.signal.butter(2, 80.0, btype='highpass', fs=48000, output='sos')` stateful `sosfilt` (cuts desk/AC rumble with ~0.05 ms CPU).
   - Gentle `3:1` soft-knee RMS compressor (`threshold = -20 dBFS`, `attack = 5 ms`, `release = 80 ms`, `+2.5 dB` makeup) keeping ~0.2 ms total cleanup overhead.
2. **Bypass Fast-Path:** If `preset == 'bypass'`, `voiceCleanup == False`, and `abs(pitchSemitones) < 0.05` & `abs(formantShift) < 0.01`, skips STFT completely for minimum latency.
3. **STFT Pitch & Cepstral Formant Shifter:** `N_fft = 1024`, `hop = blockSize` (75% overlap at 256), Hann analysis/synthesis window, phase-vocoder / spectral-envelope formant warp keeping output finite (`np.nan_to_num` sanity guard).
4. **Per-Preset Lightweight Character Effects:**
   - `robot` (`ring_mod`): multiplies modulated speech with synthesized `85 Hz` carrier sine/sawtooth wave (`effectMix = 0.65`) for metallic vocoder crispness.
   - `monster` (`sub_octave`): blends `-12 semitone` low-passed sub-harmonic layer (`effectMix = 0.45`) with deep `-0.30` formant shift.
   - `studio_warm` (`warm_eq`): `+3 dB` low-shelf warmth at `160 Hz` combined with `80 Hz` cleanup HPF.
5. **Soft Limiter & Soft Mute (`M`):**
   - Soft limiter clamps transients smoothly at `-0.5 dBFS` (`~0.944` peak amplitude) using `0.944 * np.tanh(x / 0.944)`.
   - **Soft Mute:** Transitions gain `1.0 → 0.0` (or `0.0 → 1.0`) linearly over `240 samples` (`5.0 ms` @ `48000 Hz`) on the output/monitor/FFmpeg bus while `inputDb` remains live.

---

## 3. FFmpeg Broadcast Recording & RTMP Streaming (`engine/broadcast_encoder.py`, `ADR-35`)

### 3.1 Binary Discovery & Hardware Encoder Probing
1. **FFmpeg Resolution:** Checks `Path(sys._MEIPASS_or_exe_dir).parent / "bin" / "ffmpeg.exe"` (packaged `resources/bin/ffmpeg.exe`) → `shutil.which("ffmpeg")` in dev → otherwise emits `FFMPEG_NOT_FOUND`.
2. **Hardware Encoder Probe (Startup Cache):** Probes `ffmpeg -hide_banner -encoders` + quick 1-frame null init test in priority order:
   `h264_nvenc` (NVIDIA) → `h264_amf` (AMD) → `h264_qsv` (Intel) → `libx264` (CPU fallback, preset `veryfast`, tune `zerolatency`).

### 3.2 FFmpeg Command Profiles & Voice Privacy Guarantee
- **Privacy Guarantee:** Audio fed into FFmpeg (`-f f32le -ar 48000 -ac 1`) comes **strictly** from the post-processed, post-Soft-Mute, post-ONNX-Fail-Closed tee queue inside `audio_pipeline.py` — **never** directly from PortAudio input.
- **Mode 1 — Video + Audio Recording (`.mkv` default crash-safe / `.mp4`):**
  - Uses Windows named pipes (or stdin for video + anonymous pipe handle passed via `-i pipe:<fd>` for audio).
  - Video: `-f rawvideo -pix_fmt rgba -s {W}x{H} -r {FPS}` → `-c:v {encoder} -b:v {VBR}k -pix_fmt yuv420p`
  - Audio: `-f f32le -ar 48000 -ac 1` → `-c:a aac -b:a 192k`
- **Mode 2 — Audio-Only Recording (`.wav` lossless / `.m4a`):**
  - Zero video stream opened (works seamlessly with no webcam and paused WebGL!).
  - `.wav`: `-c:a pcm_s24le` (or `-c:a pcm_s16le`) | `.m4a`: `-c:a aac -b:a 192k`.
- **Mode 3 — RTMP / RTMPS Live Streaming (`YouTube` / `Twitch` / `Custom`):**
  - Target URL composed in memory (`rtmp://.../app/<STREAM_KEY>`), `-f flv`, `-g {FPS * 2}`, `-maxrate {VBR}k -bufsize {VBR * 2}k`.
  - **Secret Redaction:** Every stderr log line captured from `ffmpeg.exe` passes through `redact_secrets(line)` replacing any occurrence of active `streamKey` with `***REDACTED***` before entering Python logs or Electron's Diagnostics Drawer.

---

## 4. Watchdog, Parent-PID Liveness & Recovery State Machine

1. **Dual Termination Guard (`engine/main.py`):**
   - **WebSocket Heartbeat Watchdog:** Exits cleanly (`exit 0`, closing audio & VCam handles) if authenticated client sends no `ping` for **`> 5.0s`** (client pings every `1.5s`).
   - **Win32 Parent-PID Monitor:** Polls `kernel32.OpenProcess(SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, False, parent_pid)` / `GetExitCodeProcess` every `1.0s`; if Electron terminates abruptly (`Task Manager` / crash), Python cleanly exits within `<= 2.0s`.
2. **Electron Sidecar Supervision (`electron/pythonManager.ts`):**
   - On unexpected exit while app is not quitting, auto-restarts up to **3×** with backoff (`1s`, `2s`, `4s`).
   - On recovery, re-applies active `audio_config` & `virtual_cam_config` while **strictly forcing `monitorEnabled: false`** and preserving `onnxFailClosed` if the previous ONNX model caused the fault.
   - Shutdown (`before-quit`): sends WS stop / `SIGTERM`, waits up to `2.0s`, then executes Windows `taskkill /PID <pid> /T /F` fallback so zero orphan `python.exe` or `ffmpeg.exe` handles survive.
3. **Windows Driver Detection (`engine/device_discovery.py`):**
   - Audio devices: scans `sounddevice.query_devices()` prioritizing `Windows WASAPI`, tagging `VB-Audio` / `CABLE Input` (`isVirtualCable`) and `VoiceMeeter`.
   - Virtual Camera registry probe (read-only `winreg` under `HKLM\SOFTWARE\Classes\CLSID\{860BB310-5D01-11d0-BD3B-00A0C911CE86}\Instance` & WOW6432Node) detecting `OBS Virtual Camera` and `Unity Video Capture`.
