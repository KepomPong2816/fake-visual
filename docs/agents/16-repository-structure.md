# Repository Structure & Ownership Map

Full monorepo tree: [01 — Architecture & IPC Protocol Section 4](../v0.0.1/01-architecture-and-protocol.md).

## Current vs Target Ownership Table

| Path / Directory | Current State (Phase 1.5) | Owning Agent (Phase 2+) | Role |
| --- | --- | --- | --- |
| `README.md`, `AGENTS.md`, `docs/**` | Present & audited | **Planner / Architect / Reporter** | Governance rules, `v0.0.1` specs (`00`–`19`), and `docs/agents/` (`00`–`20`) |
| `.agents/plugins/fake-visual-studio/` | Present & active | **Planner / DevOps** | Plugin rules, 3 progressive skills, build-gate hooks, `fake-visual-diagnostics` MCP |
| `package.json`, `tsconfig*.json`, `vite.config.ts`, `index.html`, `src/index.css`, `.gitignore` | Starter configs present | **Frontend / DevOps** | Finalize `assets:prepare` + favicon + `dist:win:arm64` in Phase 2 (`2A`/`2D`) |
| `scripts/` (`fetch-mediapipe-assets.mjs`, `fetch-ffmpeg.mjs`, `generate-default-vrm.mjs`, `generate-icons.mjs`) | Planned (Phase 2 `2A`) | **Frontend / DevOps** | Offline MediaPipe WASM/`.task`, SHA-256 `ffmpeg.exe`, Bot-Mascot `default.vrm`, SVG + `build/icon.ico` |
| `src/` (`vision/`, `avatar/`, `services/`, `i18n/`, `components/`, `__tests__/`) | `index.css` only | **Frontend / QA** | Tracking, VRM rigging, Modern Broadcast Deck UI, 10 locales, Vitest suites |
| `electron/` (`main.ts`, `preload.ts`, `pythonManager.ts`, `settingsStore.ts`) | Planned (Phase 2 `2C`) | **Backend** | Single-Instance, Tray, DPAPI `safeStorage`, `settings.json`, updater, 3× restart |
| `engine/` (`*.py`, `requirements*.txt`, `fake_visual_engine.spec`, `tests/`) | Planned (Phase 2 `2B`) | **Backend / DevOps / QA** | Paired PortAudio DSP, DirectML ONNX fail-closed, `pyvirtualcam`, `broadcast_encoder.py`, pytest |
| `LICENSE`, `THIRD-PARTY-NOTICES.txt`, `resources/bin/`, `electron-builder.yml`, `.github/workflows/release-win.yml` | Planned (Phase 2 `2D`) | **DevOps** | `GPL-3.0` license & notices, bundled `ffmpeg.exe`, Assisted NSIS `.exe`, `x64`/`ARM64` CI + `SHA256SUMS.txt` |
