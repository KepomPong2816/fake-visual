# Fake Visual — Planning Documentation

This folder archives the finalized planning blueprints, architecture specifications, design decision logs, and agent customizations for **Fake Visual**.

## Document Versions

| Version | Date | Status | Target Platform |
| --- | --- | --- | --- |
| `0.0.1` | `2026-12-18` | Phase 1.5: Complete Pre-Execution Spec Suite (`00`–`19`, `ADR-01`–`ADR-37`) & Multi-Agent Playbook (`agents/`) — Awaiting 2× Confirmed Authorization for Phase 2 | Windows `x64` + `ARM64` Desktop (`GPL-3.0`) |

---

## `v0.0.1` Index (`00`–`19`)

0. [00 — Master Documentation Index (v0.0.1)](./v0.0.1/00-index.md) — Role-based navigation portal across all 20 `v0.0.1` blueprints, detailed specs, operations, licensing, design system, state machines, and DRP.
1. [01 — Architecture & IPC Protocol](./v0.0.1/01-architecture-and-protocol.md) — Three-process responsibility split, dataflow & WebSocket auth/watchdog sequence diagrams, WebSocket/binary `FV01` overview, and target monorepo layout.
2. [02 — Design Decisions Log](./v0.0.1/02-design-decisions-log.md) — Complete ADR-style record (`ADR-01`–`ADR-37`) of all locked product, Modern Broadcast Deck UX, audio privacy, ONNX manifest, FFmpeg, localization, tray, licensing, packaging, and v1.0 Out-of-Scope decisions.
3. [03 — Execution Roadmap & Verification Plan](./v0.0.1/03-execution-roadmap.md) — 5-Phase one-way governance lifecycle (2× confirmation gate), Phase 2 Milestones `2A`–`2D`, automated Vitest / pytest / PyInstaller verification gates, manual studio checklist, and Windows engineering guardrails.
4. [04 — Agent Customizations & Workspace Baseline](./v0.0.1/04-agent-customizations.md) — Inventory of workspace/global rules, the `fake-visual-studio` plugin (skills, hooks, local diagnostics MCP), and existing starter files.
5. [05 — IPC, WebSocket & Binary Protocol Specification](./v0.0.1/05-ipc-and-api-specification.md) — Complete `window.fakeVisual` preload TypeScript contract, sidecar `--port`/`--token`/`--self-test` handshake, JSON message schemas, standard error codes, and `FV01` binary video frame layout.
6. [06 — Data Models, Settings Schema & ONNX Manifest Specification](./v0.0.1/06-data-models-and-settings-schema.md) — Full `StudioSettings` (`schemaVersion: 1`) TypeScript schema, reset/import sanitization invariants, `SceneProfile`, tuning matrix for all 9 built-in voice presets, and `<model>.onnx.json` + fail-closed state machine.
7. [07 — Visual Pipeline, VRM Rigging, Broadcast Deck UI & i18n Specification](./v0.0.1/07-visual-vrm-and-ui-specification.md) — MediaPipe 52-ARKit → VRM 1.0 mapping math, calibration/mirroring, `Hybrid`/`Vision`/`Audio` lip-sync, Bot-Mascot `default.vrm` spec, lighting/framing/backdrop formulas, Modern Broadcast Deck wireframe, and 10-language offline localization table.
8. [08 — Audio Engine, DSP Chain, FFmpeg Encoder & Watchdog Specification](./v0.0.1/08-audio-dsp-and-broadcast-encoder-specification.md) — Paired PortAudio ring-buffer design (`256`/`512`/`1024`), Standby mode, ordered DSP graph (`80 Hz` HPF, `3:1` comp, STFT pitch/formant, character FX, Soft Mute), `broadcast_encoder.py` FFmpeg Video+Audio/Audio-Only/RTMP architecture, and 5s watchdog/3× recovery flow.
9. [09 — Security Threat Model, Windows Packaging Spec & Verification Matrix](./v0.0.1/09-security-packaging-and-test-matrix.md) — Security/privacy threat model (`127.0.0.1`, DPAPI `safeStorage`, voice privacy), PyInstaller `--onedir` + Assisted NSIS + CI `x64`/`ARM64` (`CSC_LINK` & `SHA256SUMS.txt`), and complete traceability matrix across **`ADR-01`–`ADR-37`**.
10. [10 — Operations, Diagnostics & Troubleshooting Runbook](./v0.0.1/10-operations-and-troubleshooting.md) — WASAPI/VB-Cable routing, Virtual Cam/DirectML/`xruns` triage, `1080p30` drop checks, Diagnostics Drawer logs, and zero-orphan checks.
11. [11 — User Guide, First-Run Onboarding & Studio Shortcuts](./v0.0.1/11-user-guide-and-onboarding.md) — First-run checklist walkthrough, Modern Broadcast Deck user guide, Audio-Only recording, custom assets, and studio hotkeys (`M`, `G`, `R`, `P`, `1`–`4`).
12. [12 — Release, Code Signing & Auto-Update Runbook](./v0.0.1/12-release-and-signing-runbook.md) — Local unsigned builds, GitHub Actions `x64` + `ARM64` matrix, `ffmpeg.exe` staging, optional `CSC_LINK` signing, `SHA256SUMS.txt`, and opt-in `electron-updater` checks.
13. [13 — Performance Targets, Budgets & Profiling Guide](./v0.0.1/13-performance-and-budgets.md) — Audio latency targets (`256`/`512`/`1024`), WebGL `60 FPS` vs `Performance Mode` budgets, `FV01` bandwidth, hardware encoder hierarchy, and RAM/installer budgets.
14. [14 — Disaster Recovery & Failover Plan (DRP)](./v0.0.1/14-drp.md) — RTO/RPO targets and automated/manual failover procedures (`F1`–`F9`: sidecar crash recovery, ONNX fail-closed mute, USB disconnects, no-webcam fallback, `webglcontextlost`, corrupt settings recovery, `.mkv` crash safety, and 5s watchdog teardown).
15. [15 — Licensing, Open-Source Compliance & Third-Party Notices](./v0.0.1/15-licensing-and-third-party-notices.md) — `GPL-3.0` project license, FFmpeg/`pyvirtualcam`/dependency compliance matrix, `THIRD-PARTY-NOTICES.txt`, and in-app About/Licenses spec.
16. [16 — Developer Environment Setup & Asset Bootstrap Guide](./v0.0.1/16-developer-setup-and-environment.md) — Windows host prerequisites, Phase 2 bootstrap steps, `scripts/fetch-ffmpeg.mjs` (SHA-256 verification), and daily targeted Vitest/pytest commands.
17. [17 — UI Design System, Accessibility & Component State Matrix](./v0.0.1/17-ui-design-system-and-states.md) — Dark Broadcast Obsidian (`#0B0E14`) WCAG AA tokens, `1280×720`/`1440×860` layout rules, 10-state component matrix, and ARIA/focus guardrails.
18. [18 — Master Localization Key Dictionary & Style Guide (10 Locales)](./v0.0.1/18-localization-key-dictionary.md) — 10-locale overflow budgets, technical glossary, and master EN/ID key dictionary across all 13 namespaces (`i18n.test.ts`).
19. [19 — Runtime State Machines & Multi-Process Edge-Case Matrix](./v0.0.1/19-state-machines-and-edge-cases.md) — Sidecar crash/RTMP recovery state machine, Tray Pause truth table, Mute priority stack, Studio Mode voice-link gating, and edge-case resolutions.

---

## Multi-Agent Playbook (`docs/agents/`)

- [Fake Visual — Multi-Agent Operating Playbook](./agents/README.md) (`00`–`20`: Project Rules, System Overview, Architecture, Agent Charters, Communication Protocol, Memory, 5-Phase Workflow, Repo Structure, Coding/Testing Standards, Deployment, and Roadmap).
