# Project Memory & Decision State

## Current Verified Workspace Snapshot (`2026-12-21`)
- **Lifecycle Stage:** **Phase 5 — Monitoring & Context Updating Complete (`v1.0.0` Built & Verified)**.
- **Host Environment Observed:** Windows 11 (`10.0.26320.0`), Intel Iris Xe Graphics + NVIDIA GeForce MX450 (no NVENC chip), Node.js `v26.14.0`, npm `11.21.3`, `uv 0.14.0` (isolated `CPython 3.11.18` in `engine/.venv`, host default Python `3.15.3` untouched), Electron `35.7.5`, PyInstaller `6.22.3`, FFmpeg `n8.1.4-43-gfc652537fd` (`win64` BtbN GPL pinned, `SHA256=f7127b252fbcc3459b98633a28f674afd6ba5501ce30e16e3cedb47890dabc30`).
- **Git Repository:** Remote `origin` (`https://github.com/KepomPong2816/fake-visual.git`) synced across feature branches (`feat/visual-avatar-ui`, `feat/python-audio-sidecar`, `feat/electron-desktop-shell`, `feat/windows-installer-ci`, `docs/v1-release-updates`, `feat/branding-assets`, `feat/ci-pr-workflows`, `fix/ci-sha256-checkout`, `fix/win-arm64-wheels`, `feat/persistent-error-logging`, `release/v1.0.1`) merged into `main`.
- **Release `v1.0.1`:** Adds persistent `error.log` / `app.log` (`2 MB` rotation + secret redaction), Main/Renderer/Sidecar/Updater global crash capture, React `ErrorBoundary`, **Open Logs Folder** / **Save Error Log** in Diagnostics Drawer (all 10 locales), GitHub Bug Report template (`.github/ISSUE_TEMPLATE/bug_report.yml`), and clean `win.target: [nsis]` matrix config (`x64` + `ARM64`, no combined `win.exe`).
- **Release `v1.0.2`:** Fixes two issues reported via `fake-visual-error-report.log`: (1) distinct React `key` props on 2D vs WebGL `<canvas>` elements + safe `try/catch` around `Avatar2DCanvas` preventing `2D canvas context unavailable` crash; (2) non-blocking background FFmpeg encoder probe in `BroadcastEncoder`, `30s` sidecar ready timeout, immediate `taskkill` of stale/timed-out children (zero zombie sidecars), and deduplicated sidecar log timestamps.
- **Verified Automated Checks:**
  - `npm run typecheck` (`src/` + `electron/`): **exit `0`**.
  - `npm test` (Vitest): **7/7 files, 29/29 tests passed** (incl. 10-language i18n parity & `deviceCapabilities`).
  - `engine\.venv\Scripts\pytest.exe engine\tests -v`: **5/5 files, 42/42 tests passed**.
  - MCP `validate_vrm_file` (`public/models/default.vrm`): valid VRM `1.0`, `351,548` B, `19` bones, `16` expressions.
  - Live E2E (`engine/main.py`): cleaned `24` in / `25` out audio names (`0` raw BT/ghost), valid `.wav` (`RIFF...WAVE`), valid `.mkv` (`EBML 1a45dfa3` w/ silence keepalive & `h264_qsv`), clean watchdog exit `0`, `0` orphan `ffmpeg.exe`.
  - Packaged `--self-test` (`release\win-unpacked\resources\engine\fake-visual-engine.exe`): `"ok": true`, `providers: ["DmlExecutionProvider", "CPUExecutionProvider"]`, `ffmpeg.encoders: ["h264_qsv", "libx264"]`.
- **Final Local Artifact (`x64` Unsigned NSIS — Per-Machine Admin Upfront + Branding + Full Uninstall):**
  - `release\Fake-Visual-Studio-1.0.0-win-x64.exe` (`228.52 MB`, `239,619,740` B)
  - `SHA256`: `217E92FA6FF4FA3DB4F242B9095D2A0800B6726AB438D0AB93A77832F5FD00F2`
  - Manifest: `level="requireAdministrator"` (1× UAC upfront via `nsis.perMachine: true`, `nsis.allowElevation: true`); `Fake Visual Studio.exe` embedded icon & metadata via `win.signExecutable: false` (`ProductName: Fake Visual Studio`, `FileVersion: 1.0.0`).
  - Branding assets: `docs/logo.png` → `public/icon.png` + 6-size `build/icon.ico`; `docs/vertical_banenr.jpeg` → `build/installerSidebar.bmp` & `build/uninstallerSidebar.bmp` (`164×314` 24-bit BMP); `docs/horizontal_banner.jpeg` → `build/installerHeader.bmp` (`150×57` 24-bit BMP).
  - Custom NSIS hook: `build/installer.nsh` + `build/install-drivers.ps1` (**Welcome** page, optional unchecked OBS Studio & VB-Audio Virtual Cable download-on-demand installers executed synchronously inside `customInstall`, dedicated **Installation Cancelled** page on abort, and full `customUnInstall` cleanup of AppData/LocalAppData/updater/temp/ProgramData/HKCU guarded by `!isUpdated`).
- **Locked Decisions:** All **`ADR-01`–`ADR-37`** (`GPL-3.0` incl.) in [02 — Design Decisions Log](../v0.0.1/02-design-decisions-log.md) and specs [05](../v0.0.1/05-ipc-and-api-specification.md)–[19](../v0.0.1/19-state-machines-and-edge-cases.md).

## Phase 5 Memory Update Checklist (Completed)
1. Updated `docs/v0.0.1/10-operations-and-troubleshooting.md`, `docs/agents/14-project-memory.md`, `docs/agents/15-workflow.md`, and `README.md` with verified Phase 4 runtime findings.
2. Synced `AGENTS.md` and `.agents/plugins/fake-visual-studio/skills/` (`python-audio-sidecar`, `vrm-avatar-pipeline`).
3. Delivered the final `walkthrough.md` artifact recording exact observed test counts, `--self-test` JSON, and NSIS `.exe` output paths.
