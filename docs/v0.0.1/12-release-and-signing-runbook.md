# Release, Code Signing & Auto-Update Runbook

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`

---

## 1. Local Windows x64 Build (Unsigned)

Prerequisites: Phase 3 automated tests pass (`npm run typecheck`, `npm test`, `engine\.venv\Scripts\pytest.exe engine\tests -v`).

1. **Prepare Offline Assets & Icons (`Milestone 2A`):**
   - `npm run assets:prepare` (generates MediaPipe offline assets, procedural Bot-Mascot `public/models/default.vrm`, plus branding icons & NSIS banners from `docs/logo.png`, `docs/vertical_banenr.jpeg`, and `docs/horizontal_banner.jpeg`: `public/icon.png`, 6-size `build/icon.ico`, `build/installerSidebar.bmp`, `build/uninstallerSidebar.bmp`, and `build/installerHeader.bmp`).
   - Verify `resources/bin/ffmpeg.exe` is staged for bundling.
2. **Bundle Python Sidecar (`PyInstaller --onedir`):**
   - `npm run build:engine`
   - Smoke-verify standalone binary:
     `dist-engine\fake-visual-engine\fake-visual-engine.exe --self-test`
   - Confirm JSON output returns `"ok": true` and lists `DmlExecutionProvider` / `CPUExecutionProvider` with zero missing DLL errors.
3. **Package NSIS `.exe` Installer:**
   - `npm run dist:win` (or `npx electron-builder --win --x64`)
   - Produces Assisted Per-Machine NSIS installer under `release/` (`perMachine: true`, `allowElevation: true`, `deleteAppDataOnUninstall: true`, `include: build/installer.nsh`; `signExecutable: false` for local unsigned builds so `Fake Visual Studio.exe` keeps embedded icon & version metadata).
   - Requests **Administrator (`requireAdministrator`)** once upfront so installing to `C:\Program Files\Fake Visual Studio` and any opted-in sub-installer requires no secondary UAC prompt.
   - Custom NSIS wizard (`build/installer.nsh` + `build/install-drivers.ps1`) includes a **Welcome** page (`installerSidebar.bmp`), header artwork (`installerHeader.bmp`), two unchecked optional checkboxes — **OBS Studio** (Virtual Camera) and **VB-Audio Virtual Cable** (Virtual Mic) — downloading directly from official upstream servers at install time (never bundled, preserving `GPL-3.0` and VB-Audio licensing) and waiting synchronously before advancing to Finish, plus a dedicated **Installation Cancelled** wizard page when aborted before completion.
   - **Full Uninstall Cleanup (`customUnInstall`):** On real uninstalls (skipped during in-place upgrades via `${isUpdated}`), terminates lingering `fake-visual-engine.exe` and removes `%APPDATA%`, `%LOCALAPPDATA%`, updater cache, legacy `Programs`, installer `%TEMP%` folders, `%PROGRAMDATA%`, and residual `HKCU` registry keys.
   - Generate local SHA-256 verification hash (`Get-FileHash release\*.exe -Algorithm SHA256`).

---

## 2. GitHub Actions PR Quality Gate & Windows Release Matrix (`x64` + `ARM64`)

### 2.0 PR Quality Gate (`.github/workflows/ci.yml`)
- Runs automatically on every `pull_request` targeting `main` and pushes to `main` / `feat/**` / `fix/**` / `docs/**`.
- Parallel jobs: **`frontend-electron`** (`assets:prepare`, `typecheck`, `vitest`, `build`, non-blocking `npm audit`), **`python-sidecar`** (`compileall`, `pytest`), and **`installer-and-invariants`** (PowerShell parser check for `build/install-drivers.ps1`, required packaging/branding assets, 10 locale JSON checks, and core security invariants).
- Consolidated status check **`CI Gate`** is designed to be configured as the single Required Status Check for Branch Protection on `main`.
- Paired with `.github/PULL_REQUEST_TEMPLATE.md` for consistent PR review checklists.

### 2.1 Windows Release Matrix (`.github/workflows/release-win.yml`)

| Matrix Job | Runner | Sidecar Deps | Build & Package | Output Installer |
| --- | --- | --- | --- | --- |
| **`win-x64`** | `windows-latest` | `engine/requirements.txt` (`onnxruntime-directml`) | `npm run build` + `build:engine` + `electron-builder --win --x64` | `Fake-Visual-Studio-<ver>-win-x64.exe` |
| **`win-arm64`** | `windows-11-arm` (`continue-on-error`) | `engine/requirements-arm64.txt` (CPU/DSP fallback) | `npm run build` + `build:engine` + `electron-builder --win --arm64` | `Fake-Visual-Studio-<ver>-win-arm64.exe` |

### 2.2 Optional Code Signing & Checksums (`ADR-31`)
- When GitHub repository secrets `CSC_LINK` (base64 `.pfx`) and `CSC_KEY_PASSWORD` are unset, CI builds cleanly unsigned (`signExecutable: false` preserves icon/metadata) for personal/open-source testing (users click *More info → Run anyway* on Windows SmartScreen, verified against `SHA256SUMS.txt`).
- When `CSC_LINK` and `CSC_KEY_PASSWORD` are provided, CI passes `-c.win.signExecutable=true` so `electron-builder` signs both the Electron executable and NSIS installer automatically.
- Both matrix jobs verify `level="requireAdministrator"` in the installer manifest and emit `SHA256SUMS.txt` into the GitHub Release alongside `latest.yml` metadata for `electron-updater`.

---

## 3. Opt-In Auto-Updater Policy (`ADR-32`)

- **Zero Background Telemetry:** No analytics, no crash pings, no hardware telemetry leaves the user's machine.
- **GitHub Releases Check (`electron-updater`):**
  - Fails silently if the user is offline or on an air-gapped studio PC.
  - Never auto-downloads or auto-restarts during active broadcast/recording; prompts user via banner/dialog (*Update Available → Download → Restart to Install*).
  - Unsigned local builds show update notification + fallback release page link if signature verification is unavailable; signed CI releases support seamless in-app `quitAndInstall()`.
