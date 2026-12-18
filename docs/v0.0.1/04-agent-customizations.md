# Agent Customizations & Workspace Baseline

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Purpose:** Documents the Antigravity rules, plugin skills, lifecycle hooks, MCP server, and starter configuration files present in `d:\MyProject\fake-visual` at the end of planning.

---

## 1. Installed Antigravity Customizations

| Scope | Path | Role |
| --- | --- | --- |
| **Global Rule** | `~/.gemini/config/AGENTS.md` (`%USERPROFILE%\.gemini\config\AGENTS.md`) | Enforces plan-before-build approval and structured `(Recommended)` option prompts across all projects. |
| **Workspace Rule** | `AGENTS.md` | Enforces the **5-Phase one-way lifecycle with 2× confirmation gate (no rollback)** plus all locked Fake Visual v1.0 decisions and **Out-of-Scope** boundaries (Windows `x64` + `arm64` with optional `CSC_LINK` signing & `SHA256SUMS.txt`, Single-Instance default + `--allow-multi-instance`, Zero Telemetry + opt-in `electron-updater`, Modern Broadcast Deck UI with Scene Pill Strip / Studio Mode / 3-Tab Inspector / Transport Pill Bar, Stylized Bot-Mascot `default.vrm`, Graceful Degradation / Audio-Only mode, FFmpeg Video+Audio `.mkv`/`.mp4` + Audio-Only `.wav`/`.m4a` + RTMP streaming with `safeStorage` DPAPI Stream Keys, Hybrid lip-sync, eye-gaze, Key/Fill/Rim lighting, Mirror Tracking + Neutral Calibration, framing, Chroma Key + custom image backdrop, WebGL Performance Mode + smart tray pause, `480p`/`720p`/`1080p` Virtual Cam + Mirror VCam Output, hot-plug disconnect recovery + quick switcher, 10-language offline i18n, hotkeys, tray, Broadcast Voice Cleanup, selectable `256`/`512`/`1024` buffer, 9 built-in presets + custom CRUD, ONNX fail-closed + `.onnx.json`, Soft Mute, Reset & Export/Import Settings forcing Monitor OFF, Git initialized on `main` with push on explicit request). |
| **Plugin Manifest** | `.agents/plugins/fake-visual-studio/plugin.json` | Bundles all project customizations as the `fake-visual-studio` workspace plugin. |
| **Plugin Rules** | `.agents/plugins/fake-visual-studio/rules/AGENTS.md` | Enforces three-process architecture invariants, `127.0.0.1` + `SESSION_TOKEN` auth, 5s watchdog, Single-Instance lock, `safeStorage` DPAPI RTMP Stream Key encryption, FFmpeg post-processed audio privacy (zero raw voice leak), paired PortAudio streams (`256`/`512`/`1024` + disconnect `device_disconnected` safety), ONNX fail-closed mute, Soft Mute, smart tray render pause, JSON settings Reset/Export/Import, and PyInstaller `--onedir` rules. |
| **Skill 1** | `.agents/plugins/fake-visual-studio/skills/vrm-avatar-pipeline/SKILL.md` | Progressive-disclosure runbook for MediaPipe offline assets, Stylized Cyberpunk/Broadcast Bot-Mascot procedural VRM 1.0, `@pixiv/three-vrm` v3 rigging, gaze, Mirror Tracking, Neutral Face Calibration (`R` + Clear Calibration), Hybrid lip-sync, collapsible Advanced Lighting Key/Fill/Rim, framing/Camera Lock, Chroma Key + image backdrops (`Cover`/`Contain` + Blur), WebGL Performance Mode + smart tray pause, Graceful Degradation (no-webcam Audio-Only + `webglcontextlost`), `480p`/`720p`/`1080p` `"High GPU"` + Mirror Virtual Cam Output, Modern Broadcast Deck UI (Scene Pill Strip + Studio Mode `Cut / Fade` + 3-Tab Inspector + Transport Pill Bar), hot-plug disconnect banner + inline switcher, 10-language offline i18n, hotkeys, and onboarding. |
| **Skill 2** | `.agents/plugins/fake-visual-studio/skills/python-audio-sidecar/SKILL.md` | Progressive-disclosure runbook for Python 3.11 venv, paired `sounddevice` streams (`Low Latency 256` / `Balanced 512` / `Safe 1024` + disconnect `device_disconnected`), Broadcast Voice Cleanup, STFT DSP (9 built-in character presets + per-preset effects + custom CRUD), `.onnx` + `.onnx.json` DirectML fail-closed hooks, Soft Mute, `pyvirtualcam` (`480p30`/`720p30`/`1080p30` + Mirror Virtual Camera Output), `broadcast_encoder.py` FFmpeg Video+Audio/Audio-Only recording & RTMP streaming (`NVENC`/`AMF`/`QSV`/`libx264`), and watchdog tests. |
| **Skill 3** | `.agents/plugins/fake-visual-studio/skills/windows-release-packaging/SKILL.md` | Progressive-disclosure runbook for `build/icon.ico`, PyInstaller `--onedir` (`collect_all`, `upx=False`), `--self-test`, bundling `ffmpeg.exe` in `resources/bin/`, Assisted Per-User `electron-builder` `x64`/`arm64` NSIS installers (`electron-updater` GitHub Releases), and `.github/workflows/release-win.yml` (`CSC_LINK` + `SHA256SUMS.txt`). |
| **Lifecycle Hooks** | `.agents/plugins/fake-visual-studio/hooks.json` | Registers `PreToolUse` on `run_command` (`scripts/guard-build.mjs`: returns `force_ask` for `npm install`/`ci`/`i`, `npm run build`/`build:renderer`/`build:electron`/`build:engine`/`dist`/`dist:win`/`dist:win:arm64`, `pip install`, `winget install`, `pyinstaller`, `electron-builder`; returns `ask` for `rm -rf`, `Remove-Item -Recurse`, `rd /s`, `rmdir /s`, `del /s`; returns `allow` otherwise) and `SessionStart` (`scripts/session-context.mjs`). |
| **Local MCP Server** | `.agents/plugins/fake-visual-studio/mcp_config.json` | Registers zero-dependency Stdio MCP `fake-visual-diagnostics` (`mcp/diagnostics-server.mjs`, configured with `FAKE_VISUAL_WORKSPACE=d:/MyProject/fake-visual`), exposing read-only `check_workspace_readiness` (12 asset/engine/build targets), `validate_vrm_file` (`.vrm` size, GLB v2 header, `VRMC_vrm`/`VRM` metadata), and `list_project_structure` (`src`, `electron`, `engine`, `public`, `scripts`, `.agents`). |

---

## 2. Pre-Build Workspace Starter Files

Before pausing for plan approval, **7 starter web/TypeScript configuration files** were created in the workspace (6 at the workspace root plus `src/index.css`), with Git initialized on `main`, no `node_modules/`, no `engine/`, and no builds executed (host toolchain verified on disk: `Node v26.14.0`, `npm 11.21.3`):

- `package.json` — Already declares core dependencies/devDependencies, `"test": "vitest run"`, `"typecheck"`, `"build"`, `"build:engine"`, `"dist:win"`, and `"dist:win:arm64"`.
- `tsconfig.json` — Strict TypeScript settings (`src/`, `vitest/globals`, `node` types).
- `tsconfig.electron.json` — Strict CommonJS compile target (`electron/` → `dist-electron/`).
- `vite.config.ts` — Already configures `base: './'`, Tailwind CSS plugin, `127.0.0.1:5173`, and Vitest (`jsdom`, `globals: true`, `src/__tests__/**/*.test.{ts,tsx}`).
- `index.html` — Dark `#0B0E14` studio shell and CSP allowing `ws://127.0.0.1:*` / `http://127.0.0.1:*`.
- `src/index.css` — Tailwind CSS v4 import, `#0B0E14` dark palette variables, and `.studio-slider` styling.
- `.gitignore` — Excludes `node_modules/`, `dist*`, `build-engine/`, `release/`, `engine/.venv/`, `public/mediapipe/`, and `public/models/default.vrm`.

*(Planned Phase 2 (Milestone 2A / Milestone 2D) updates to these starter files once 2× confirmed authorization for Phase 2 is granted: (1) append `&& node scripts/generate-icons.mjs` to `assets:prepare` and include `npm run build:engine` in `dist:win:arm64` inside `package.json`, (2) add `<link rel="icon" type="image/svg+xml" href="./icon.svg" />` to `index.html`, and (3) align `.gitignore` if generated `public/icon.svg` and `build/icon.ico` should be excluded.)*
