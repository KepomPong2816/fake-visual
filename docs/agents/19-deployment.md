# Deployment & Distribution Guide

Refer to [12 — Release, Code Signing & Auto-Update Runbook](../v0.0.1/12-release-and-signing-runbook.md) for full step-by-step release commands.

## Distribution Summary
1. **Supported Installers:** Windows `x64` (`Fake-Visual-Studio-<ver>-win-x64.exe`, full `onnxruntime-directml` GPU) and Windows `ARM64` (`Fake-Visual-Studio-<ver>-win-arm64.exe`, CPU/DSP fallback). No 32-bit `x86`.
2. **Installer Experience (`ADR-01`):** Assisted Per-User NSIS Wizard (`oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`, Desktop + Start Menu shortcuts) requiring zero Admin UAC elevation.
3. **Bundled Native Runtime:** Electron app + PyInstaller `--onedir` sidecar (`resources/engine/`) + bundled `ffmpeg.exe` (`resources/bin/ffmpeg.exe`) + offline MediaPipe WASM/`.task` (`public/mediapipe/`) + procedural Bot-Mascot `public/models/default.vrm` — runs **100% offline** after install.
4. **Signing & Integrity (`ADR-31`):** Local builds are unsigned (`signAndEditExecutable: false`). CI `.github/workflows/release-win.yml` wires optional `CSC_LINK` / `CSC_KEY_PASSWORD` secrets and publishes `SHA256SUMS.txt` on GitHub Releases.
5. **Opt-In Auto-Update (`ADR-32`):** Uses `electron-updater` against GitHub Releases with zero background telemetry, fail-silent offline handling, and explicit user prompt before download or restart.
