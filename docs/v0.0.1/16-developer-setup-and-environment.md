# Developer Environment Setup & Asset Bootstrap Guide

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`

---

## 1. Windows 11 Host Prerequisites

| Requirement | Version / Spec | Notes |
| --- | --- | --- |
| **OS** | Windows 10 / 11 64-bit (`x64` or `ARM64`) | Required for WebGL2, DX12 DirectML, and native PyInstaller bundling. |
| **Node.js & npm** | `Node >= 22` (`v26.14.0` verified), `npm >= 11` | Workspace uses `npm` (`package-lock.json`), not `pnpm`. |
| **Python 3.11** | `Python 3.11.x (x64)` (`winget install -e --id Python.Python.3.11`) | Required for `numpy<2.0` + `onnxruntime-directml` + `pyvirtualcam` wheel compatibility. |
| **Runtime Drivers *(for Phase 4 live tests)*** | `VB-Cable` + `OBS Studio >= 30` (or `Unity Capture`) | Optional during Phase 2–3 unit tests; required for end-to-end live broadcast tests. |

---

## 2. Phase 2 One-Time Bootstrap Commands *(Run Only After 2× Confirmed Authorization)*

```powershell
# 1. Install frontend & Electron dependencies
npm install

# 2. Generate offline MediaPipe WASM/.task, Bot-Mascot default.vrm, icon.svg & build/icon.ico
npm run assets:prepare

# 3. Fetch pinned FFmpeg binary (x64 or arm64) with SHA-256 verification into resources/bin/ffmpeg.exe
node scripts/fetch-ffmpeg.mjs

# 4. Create isolated Python 3.11 virtualenv & install Windows x64 + test deps
py -3.11 -m venv engine\.venv
engine\.venv\Scripts\python.exe -m pip install --upgrade pip
engine\.venv\Scripts\pip.exe install -r engine\requirements.txt -r engine\requirements-dev.txt
```

---

## 3. `scripts/fetch-ffmpeg.mjs` Specification (`ADR-37`)

1. **Purpose:** Deterministically provision `resources/bin/ffmpeg.exe` without committing a large binary into source folders.
2. **Pinned Checksums:** Maintain an immutable map in `scripts/fetch-ffmpeg.mjs` for pinned upstream GPL static Windows archives (`win64` for `x64`, `winarm64` for `ARM64` CI), verifying the downloaded archive's **SHA-256 digest** before extracting `ffmpeg.exe` to `resources/bin/ffmpeg.exe`.
3. **Dev Convenience Fallback:** During `npm run dev`, if `resources/bin/ffmpeg.exe` has not been fetched yet, `engine/broadcast_encoder.py` automatically falls back to `shutil.which("ffmpeg")` on `PATH`; `npm run dist:win*` always requires `resources/bin/ffmpeg.exe` on disk.

---

## 4. Daily Development & Targeted Test Commands

- **Start Dev Studio (Vite + Electron tsc watch + Electron):** `npm run dev`
- **Typecheck Everything:** `npm run typecheck`
- **Run Single Vitest File:** `npx vitest run src/__tests__/poseMath.test.ts`
- **Run All Vitest Suites:** `npm test`
- **Run Single Pytest File:** `engine\.venv\Scripts\pytest.exe engine\tests\test_dsp.py -v`
- **Run All Python Tests:** `engine\.venv\Scripts\pytest.exe engine\tests -v`
- **Windows Sandbox Tip:** If an offline sandbox blocks network fetches during `npm install` or `fetch-ffmpeg.mjs`, only those network steps run with sandbox bypass (`BypassSandbox: true`); if Node hits a transient `EPERM: mkdir` inside sandbox on Windows, retry the command once cleanly.
