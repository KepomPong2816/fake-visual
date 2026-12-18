# Implementation Roadmap & Post-v1.0 Backlog

## 1. Active Execution Sequence (`AGENTS.md` 5-Phase Governance)
1. **Phase 1 & 1.5 *(Current)*:** Planning, Context Engineering, `ADR-01`–`ADR-37`, specs `00`–`19`, and `docs/agents/` `00`–`20` — **complete**.
2. **Phase 2 (`2× Confirmation Required`):**
   - **Milestone `2A`:** `npm install`, MediaPipe offline assets, Bot-Mascot `default.vrm`, `icon.svg`/`icon.ico`, `src/` vision/VRM/i18n/Modern Broadcast Deck UI + Vitest suites.
   - **Milestone `2B`:** Python 3.11 (`engine/.venv`), paired PortAudio DSP + 9 presets + fail-closed DirectML ONNX, `pyvirtualcam`, `broadcast_encoder.py` (FFmpeg), WS watchdog + pytest suites.
   - **Milestone `2C`:** Electron Main/Preload (`Single-Instance`, Tray, DPAPI `safeStorage`, `settingsStore.ts` Monitor-OFF + Reset/Export/Import, `electron-updater`, 3× restart backoff) + `sidecarClient.ts`.
   - **Milestone `2D`:** `scripts/fetch-ffmpeg.mjs` (SHA-256 `ffmpeg.exe`), PyInstaller `--onedir`, `GPL-3.0` `LICENSE` + `THIRD-PARTY-NOTICES.txt`, Assisted NSIS `electron-builder.yml`, `.github/workflows/release-win.yml` (`x64` + `ARM64`, `CSC_LINK`, `SHA256SUMS.txt`).
3. **Phase 3 (`2× Confirmation`):** Full automated verification gate (`typecheck`, Vitest, `pytest`, `--self-test`, `dist:win`).
4. **Phase 4 (`2× Confirmation`):** Live Windows hardware/OBS/VB-Cable/RTMP integration testing & debugging.
5. **Phase 5 (`2× Confirmation`):** Update `docs/`, `AGENTS.md`, plugin skills, and final `walkthrough.md` memory.

## 2. Explicit Post-v1.0 Backlog (`v1.1+` — Do Not Build in v1.0)
- Cross-platform builds (`macOS` CoreAudio/Metal & `Linux` PipeWire/V4L2Loopback).
- MediaPipe Hands / Upper-Body pose tracking.
- OBS-style Screen / Window / Game / Browser Source multi-layer compositing.
- Optional community `.vrm` / `.onnx` model browser or hardware controller/Elgato Stream Deck integrations.
