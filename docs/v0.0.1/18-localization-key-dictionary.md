# Master Localization Key Dictionary & Style Guide (10 Locales)

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`
- **Testing Gate:** `src/__tests__/i18n.test.ts` asserts **100% key parity** and non-empty strings across all 10 JSON files (`ADR-26`).

---

## 1. Supported Locales & Overflow Discipline

- **Mandatory Locales:** `en` (English, master reference & fallback) and `id` (Bahasa Indonesia).
- **8 Additional Global Locales:** `ja`, `ko`, `zh-CN`, `es`, `pt-BR`, `fr`, `de`, `ru`.
- **Interpolation Format:** Use double curly braces (`{{name}}`, `{{count}}`, `{{seconds}}`, `{{resolution}}`) consistently across every locale file.
- **UI Overflow Budgets:**
  - Top Scene Pills: target `<= 18` chars (`truncate` + full tooltip).
  - Bottom Transport Pills: target `<= 14` chars (`Soft Mute` / `Bisu Halus`, `Studio Mode` / `Mode Studio`).
  - Right Inspector Tabs (`Voice`, `Avatar & Scene`, `Broadcast & Devices`): target `<= 18` chars.
  - System Tray Menu Items: target `<= 24` chars.
- **Untranslated Technical Glossary:** Keep verbatim in all 10 languages: `Fake Visual Studio`, `VRM`, `ONNX`, `.onnx.json`, `DirectML`, `RTMP`, `RTMPS`, `FPS`, `dBFS`, `VB-Cable`, `OBS Virtual Camera`, `Unity Capture`, `Chroma Key`, `WebGL`, `SHA-256`, `FV01`, `NVENC`, `AMF`, `QSV`.

---

## 2. Master Key Namespace & EN / ID Reference Dictionary

| Namespace.Key | English (`en.json`) | Bahasa Indonesia (`id.json`) |
| --- | --- | --- |
| `common.appTitle` | `Fake Visual Studio` | `Fake Visual Studio` |
| `common.cancel` / `common.confirm` / `common.close` | `Cancel` / `Confirm` / `Close` | `Batal` / `Konfirmasi` / `Tutup` |
| `common.save` / `common.rename` / `common.delete` | `Save` / `Rename` / `Delete` | `Simpan` / `Ubah Nama` / `Hapus` |
| `common.copy` / `common.copied` | `Copy` / `Copied` | `Salin` / `Tersalin` |
| `scenes.studioMode` | `Studio Mode` | `Mode Studio` |
| `scenes.stagePreview` / `scenes.onAirProgram` | `Stage (Preview)` / `On-Air (Program)` | `Panggung (Pratinjau)` / `Tayang (Program)` |
| `scenes.cut` / `scenes.fade` | `Cut` / `Fade` | `Potong` / `Pudar` |
| `scenes.addScene` | `New Scene` | `Adegan Baru` |
| `transport.stream` / `transport.stopStream` | `Stream` / `Stop Stream` | `Siaran` / `Hentikan Siaran` |
| `transport.record` / `transport.stopRecord` | `Record` / `Stop Rec` | `Rekam` / `Stop Rekam` |
| `transport.vcam` / `transport.softMute` | `VCam` / `Soft Mute` | `Kamera Virtual` / `Bisu Halus` |
| `transport.calibrate` / `transport.alwaysOnTop` | `Calibrate (R)` / `Always on Top` | `Kalibrasi (R)` / `Selalu di Atas` |
| `tabs.voice` / `tabs.avatarScene` / `tabs.broadcastDevices` | `Voice` / `Avatar & Scene` / `Broadcast & Devices` | `Suara` / `Avatar & Adegan` / `Siaran & Perangkat` |
| `voice.presetLabel` / `voice.customSave` | `Voice Preset` / `Save Custom` | `Preset Suara` / `Simpan Kustom` |
| `voice.cleanup` / `voice.noiseGate` | `Broadcast Voice Cleanup` / `Noise Gate` | `Pembersih Suara Siaran` / `Gerbang Derau` |
| `voice.pitch` / `voice.formant` | `Pitch Shift` / `Formant Shift` | `Ubah Nada` / `Ubah Forman` |
| `voice.bufferSize` / `voice.buffer256` / `voice.buffer512` / `voice.buffer1024` | `Audio Buffer` / `Low Latency (256)` / `Balanced (512)` / `Safe (1024)` | `Buffer Audio` / `Latensi Rendah (256)` / `Seimbang (512)` / `Aman (1024)` |
| `voice.monitorWarning` | `Monitor Output (Always OFF on launch)` | `Monitor Suara (Selalu MATI saat mulai)` |
| `voice.onnxPick` / `voice.onnxCopySample` | `Load .onnx Model` / `Copy Sample .onnx.json` | `Muat Model .onnx` / `Salin Contoh .onnx.json` |
| `voice.onnxFailClosed` | `ONNX Fail-Closed: Virtual mic muted to protect raw voice.` | `ONNX Gagal-Aman: Mikrofon virtual dibisukan agar suara asli tidak bocor.` |
| `avatar.loadVrm` / `avatar.lipSync` | `Load .vrm Avatar` / `Lip-Sync Mode` | `Muat Avatar .vrm` / `Mode Sinkron Bibir` |
| `avatar.hybrid` / `avatar.vision` / `avatar.audio` | `Hybrid` / `Vision` / `Audio` | `Hibrida` / `Kamera` / `Audio` |
| `avatar.lookAtCamera` / `avatar.mirrorTracking` | `Look at Camera` / `Mirror Tracking` | `Tatap Kamera` / `Cermin Pelacakan` |
| `avatar.clearCalibration` / `avatar.cameraLock` | `Clear Calibration` / `Camera Lock` | `Hapus Kalibrasi` / `Kunci Kamera` |
| `avatar.framingCloseup` / `avatar.framingBust` / `avatar.framingHalf` | `Close-Up` / `Bust` / `Half-Body` | `Wajah Dekat` / `Dada` / `Setengah Badan` |
| `lighting.title` / `lighting.exposure` | `Lighting Preset` / `Exposure` | `Preset Pencahayaan` / `Eksposur` |
| `lighting.advanced` / `lighting.resetPreset` | `Advanced Lighting` / `Reset to Preset` | `Pencahayaan Lanjut` / `Reset ke Preset` |
| `lighting.key` / `lighting.fill` / `lighting.rim` | `Key Light` / `Fill Light` / `Rim Light` | `Lampu Utama` / `Lampu Pengisi` / `Lampu Tepi` |
| `backdrop.title` / `backdrop.uploadImage` | `Backdrop` / `Upload Image` | `Latar Belakang` / `Unggah Gambar` |
| `backdrop.fitCover` / `backdrop.fitContain` / `backdrop.blur` | `Cover` / `Contain` / `Background Blur` | `Penuh (Cover)` / `Utuh (Contain)` / `Blur Latar` |
| `broadcast.vcamRes` / `broadcast.highGpuBadge` | `Virtual Cam Resolution` / `High GPU` | `Resolusi Kamera Virtual` / `GPU Tinggi` |
| `broadcast.mirrorOutput` / `broadcast.perfMode` | `Mirror Virtual Cam` / `Performance Mode (30 FPS)` | `Cermin Kamera Virtual` / `Mode Performa (30 FPS)` |
| `broadcast.recModeVideo` / `broadcast.recModeAudio` | `Video + Audio` / `Audio Only` | `Video + Audio` / `Audio Saja` |
| `broadcast.rtmpUrl` / `broadcast.streamKey` | `RTMP Server URL` / `Stream Key (DPAPI Encrypted)` | `URL Server RTMP` / `Kunci Siaran (Terenkripsi DPAPI)` |
| `devices.webcam` / `devices.inputMic` / `devices.outputMic` | `Webcam` / `Input Microphone` / `Virtual Mic Output` | `Kamera` / `Mikrofon Masuk` / `Output Mikrofon Virtual` |
| `devices.disconnectTitle` / `devices.reconnect` | `Device disconnected ({{name}}). Audio held silent.` / `Reconnect` | `Perangkat terputus ({{name}}). Audio ditahan senyap.` / `Hubungkan Ulang` |
| `devices.resetDefaults` / `devices.deleteCustomPresetsOpt` | `Reset Settings to Defaults` / `Also delete my Custom Voice Presets` | `Reset ke Setelan Bawaan` / `Hapus juga Preset Suara Kustom saya` |
| `devices.exportSettings` / `devices.importSettings` | `Export Settings` / `Import Settings` | `Ekspor Setelan` / `Impor Setelan` |
| `onboarding.title` / `onboarding.dontShowAgain` | `First-Run Studio Setup Checklist` / `Don't show again` | `Daftar Periksa Awal Studio` / `Jangan tampilkan lagi` |
| `diagnostics.title` / `diagnostics.copyLogs` | `Diagnostics Logs` / `Copy Logs` | `Log Diagnostik` / `Salin Log` |
| `tray.showStudio` / `tray.softMute` / `tray.quit` | `Show Studio` / `Soft Mute` / `Quit Fake Visual` | `Tampilkan Studio` / `Bisu Halus` / `Keluar Fake Visual` |
| `errors.noWebcamAudioMode` | `Webcam unavailable — running in Audio-Only / Idle Avatar mode.` | `Kamera tidak tersedia — berjalan di mode Audio / Avatar Diam.` |
| `errors.standbyNoVbCable` | `VB-Cable not found — Standby Capture-Only active.` | `VB-Cable tidak ditemukan — mode Siaga Tangkapan Aktif.` |
