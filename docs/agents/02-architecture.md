# System Architecture Reference

For full diagrams and exact wire contracts, refer to [01 — Architecture & IPC Protocol](../v0.0.1/01-architecture-and-protocol.md) and specs [05](../v0.0.1/05-ipc-and-api-specification.md)–[08](../v0.0.1/08-audio-dsp-and-broadcast-encoder-specification.md).

## Three-Process Isolation Model
1. **Electron Main (`electron/`):** Single-Instance lock (`--allow-multi-instance` override), window/tray lifecycle (`build/icon.ico`, localized labels, smart WebGL tray pause), `safeStorage` DPAPI stream keys, `userData/settings.json` + binary assets (`last-custom.vrm`, `last-backdrop.<ext>`), `electron-updater`, ephemeral `127.0.0.1` port + `SESSION_TOKEN` generation, Python 3× auto-restart supervision, and guaranteed teardown (`SIGTERM` + `taskkill /PID /T /F`).
2. **Electron Renderer (`src/`):** Sandboxed React + TypeScript + Tailwind UI, webcam WebRTC + Graceful Degradation (Audio-Only / Idle Avatar mode + `webglcontextlost` recovery), offline MediaPipe Face Landmarker, Three.js + `@pixiv/three-vrm` v3 rendering, 10-language offline i18n, and authenticated WebSocket client (`1.5s` ping, `FV01` RGBA capture with `bufferedAmount === 0` drop-on-backpressure).
3. **Python 3.11 Sidecar (`engine/`):** Strict `127.0.0.1` WebSocket server (`hmac.compare_digest`, close `4001`, `5.0s` ping watchdog, Win32 parent-PID monitor), paired PortAudio `InputStream`/`OutputStream` ring buffer (`256`/`512`/`1024`), Standby mode without VB-Cable, STFT DSP + character FX + fail-closed `onnxruntime-directml`, `pyvirtualcam`, Windows driver probe, and `broadcast_encoder.py` (`ffmpeg.exe` pipe consuming strictly post-processed audio).

## Key Cross-Process Boundaries
- **Renderer ↔ Main:** Strict typed `contextBridge` (`window.fakeVisual`).
- **Renderer ↔ Sidecar:** Local authenticated JSON WebSocket + `FV01` `<4sHH` RGBA binary packets.
- **Main ↔ Sidecar:** CLI `--port`, `--token`, `--parent-pid`, stdout `ready` JSON, ring log capture (redacting stream keys), process supervision.
