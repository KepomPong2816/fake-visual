---
name: windows-release-packaging
description: >-
  Use this skill when generating Windows app icons, bundling the Python sidecar
  with PyInstaller (--onedir), running --self-test binary checks, configuring
  electron-builder for Windows x64/ARM64 .exe NSIS installers, or updating the
  GitHub Actions Windows release matrix.
---

# Windows Release Packaging Runbook

## Prerequisites
- Obtain explicit user approval before running `pyinstaller` or `electron-builder`.
- Ensure frontend + Electron TypeScript builds succeed (`npm run typecheck`, `npm test`, `npm run build`).
- Ensure Python sidecar tests pass (`engine\.venv\Scripts\pytest.exe engine\tests -v`).

## Steps
1. **Branding & Icons:**
   - Generate minimalist studio SVG (`public/icon.svg`) and multi-resolution Windows `.ico` (`256/64/32/16px` at `build/icon.ico`) for the Electron `BrowserWindow` and NSIS `.exe` installer.
2. **PyInstaller `--onedir` Bundle (`engine/fake_visual_engine.spec`):**
   - Use `collect_all('onnxruntime')`, `collect_all('pyvirtualcam')`, and `collect_all('_sounddevice_data')`.
   - Keep `upx=False` so DirectML and VC++ DLLs are not corrupted.
   - Keep `console=True` (Electron spawns with `windowsHide: true` and reads stdout `{"event":"ready"}`).
   - Run `npm run build:engine` to output `dist-engine/fake-visual-engine/fake-visual-engine.exe`.
3. **Binary Self-Test:**
   - Run `dist-engine\fake-visual-engine\fake-visual-engine.exe --self-test` and verify JSON output shows `"ok": true` and lists `DmlExecutionProvider` / `CPUExecutionProvider` with zero missing DLL errors.
4. **Electron Builder (`electron-builder.yml`):**
   - Copy `dist-engine/fake-visual-engine` to `resources/engine` and bundled `ffmpeg.exe` to `resources/bin/` via `extraResources`, and point `win.icon` to `build/icon.ico`.
   - Configure Assisted Per-User NSIS installer (`nsis`: `oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`, `createDesktopShortcut: true`, `createStartMenuShortcut: true`) so no Admin/UAC prompt is required and users can pick an install directory.
   - Keep `signAndEditExecutable: false` for clean local unsigned Windows NSIS builds; configure `publish` GitHub Releases metadata for opt-in `electron-updater` (fail-silent offline, prompt user before download/restart).
   - Run `npm run dist:win` (for Windows `x64`) or `npm run dist:win:arm64` (for Windows `arm64`).
5. **CI Matrix (`.github/workflows/release-win.yml`):**
   - Build `x64` on `windows-latest` using `engine/requirements.txt` (`onnxruntime-directml`) and `arm64` on `windows-11-arm` using `engine/requirements-arm64.txt` (CPU/DSP fallback), wiring optional signing env vars (`CSC_LINK` / `CSC_KEY_PASSWORD`) and publishing `SHA256SUMS.txt`.
6. **Output Check:**
   - Verify the `.exe` NSIS installer exists under `release/`.
