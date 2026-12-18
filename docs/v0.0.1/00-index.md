# Master Documentation Index (v0.0.1)

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Current Lifecycle Stage:** `Phase 1.5 — Pre-Execution Detailed Documentation Complete` (Awaiting **2× Confirmed Authorization** for Phase 2)

---

## 1. Architecture, Decisions & Roadmap (`01`–`04`)

| # | Document | Focus |
| --- | --- | --- |
| `00` | [Master Documentation Index (v0.0.1)](./00-index.md) | This navigation portal linking all `v0.0.1` specs and the multi-agent playbook. |
| `01` | [Architecture & IPC Protocol](./01-architecture-and-protocol.md) | Three-process split, Mermaid dataflow/watchdog diagrams, `FV01` protocol overview, target monorepo tree. |
| `02` | [Design Decisions Log](./02-design-decisions-log.md) | Complete locked decision register (**`ADR-01`–`ADR-37`**) + hardware baseline & v1.0 Out-of-Scope rules. |
| `03` | [Execution Roadmap & Verification Plan](./03-execution-roadmap.md) | 5-Phase one-way governance lifecycle, Phase 2 Milestones `2A`–`2D`, automated/manual checks, Windows guardrails. |
| `04` | [Agent Customizations & Workspace Baseline](./04-agent-customizations.md) | Global/workspace `AGENTS.md`, `fake-visual-studio` plugin (skills, hooks, MCP), and 7 starter config files. |

## 2. Detailed Pre-Execution Engineering Specs (`05`–`09`)

| # | Document | Focus |
| --- | --- | --- |
| `05` | [IPC, WebSocket & Binary Protocol Specification](./05-ipc-and-api-specification.md) | Complete `window.fakeVisual` preload TS API, CLI handshake, JSON WS schemas, error codes, `FV01` binary layout. |
| `06` | [Data Models, Settings Schema & ONNX Manifest Specification](./06-data-models-and-settings-schema.md) | `StudioSettings` (`schemaVersion: 1`), reset/import sanitization, `SceneProfile`, 9 voice presets, `<model>.onnx.json`. |
| `07` | [Visual Pipeline, VRM Rigging, Broadcast Deck UI & i18n Specification](./07-visual-vrm-and-ui-specification.md) | MediaPipe 52-ARKit → VRM math, Bot-Mascot `default.vrm`, Key/Fill/Rim lighting, backdrops, UI wireframe, 10-locale table. |
| `08` | [Audio Engine, DSP Chain, FFmpeg Encoder & Watchdog Specification](./08-audio-dsp-and-broadcast-encoder-specification.md) | Paired PortAudio streams, Standby mode, DSP chain (`80 Hz` HPF, STFT, FX, Soft Mute), FFmpeg recording/RTMP, watchdog. |
| `09` | [Security Threat Model, Windows Packaging Spec & Verification Matrix](./09-security-packaging-and-test-matrix.md) | Threat model (`127.0.0.1`, DPAPI, Fail-Closed privacy), PyInstaller/NSIS/CI matrix, full **`ADR-01`–`ADR-37`** traceability. |

## 3. Operations, Onboarding, Release, Budgets, DRP & Readiness (`10`–`19`)

| # | Document | Focus |
| --- | --- | --- |
| `10` | [Operations, Diagnostics & Troubleshooting Runbook](./10-operations-and-troubleshooting.md) | WASAPI/VB-Cable routing, VCam/DirectML/xrun triage, `1080p30` drop checks, Diagnostics Drawer logs, orphan checks. |
| `11` | [User Guide, First-Run Onboarding & Studio Shortcuts](./11-user-guide-and-onboarding.md) | First-run checklist, Modern Broadcast Deck guide, Audio-Only recording, custom `.vrm`/backdrop/`.onnx`, `M/G/R/P/1–4`. |
| `12` | [Release, Code Signing & Auto-Update Runbook](./12-release-and-signing-runbook.md) | Local unsigned builds, GitHub Actions `x64` + `ARM64` matrix, `ffmpeg.exe` staging, `CSC_LINK`, `SHA256SUMS.txt`, updater. |
| `13` | [Performance Targets, Budgets & Profiling Guide](./13-performance-and-budgets.md) | Latency targets (`256`/`512`/`1024`), WebGL FPS/DPR budgets, `FV01` bandwidth, NVENC/AMF/QSV profiles, telemetry thresholds. |
| `14` | [Disaster Recovery & Failover Plan (DRP)](./14-drp.md) | RTO/RPO and failover steps for sidecar crashes, ONNX fail-closed mute, USB disconnects, no webcam, `webglcontextlost`, settings corruption. |
| `15` | [Licensing, Open-Source Compliance & Third-Party Notices](./15-licensing-and-third-party-notices.md) | `GPL-3.0` project license, `FFmpeg`/`pyvirtualcam`/dependency compliance matrix, `THIRD-PARTY-NOTICES.txt`, & About modal spec. |
| `16` | [Developer Environment Setup & Asset Bootstrap Guide](./16-developer-setup-and-environment.md) | Host prereqs, Phase 2 bootstrap steps, `scripts/fetch-ffmpeg.mjs` (SHA-256 verification), and targeted Vitest/pytest commands. |
| `17` | [UI Design System, Accessibility & Component State Matrix](./17-ui-design-system-and-states.md) | Dark Broadcast Obsidian (`#0B0E14`) WCAG AA tokens, `1280×720`/`1440×860` layout rules, 10-state UI matrix, ARIA/focus traps. |
| `18` | [Master Localization Key Dictionary & Style Guide (10 Locales)](./18-localization-key-dictionary.md) | 10-locale overflow budgets, technical glossary, and master EN/ID key dictionary across all 13 namespaces (`i18n.test.ts`). |
| `19` | [Runtime State Machines & Multi-Process Edge-Case Matrix](./19-state-machines-and-edge-cases.md) | Sidecar recovery SM, Tray Pause truth table, Mute priority stack, Studio Mode voice-link gating, & edge-case resolutions. |

## 4. Multi-Agent Playbook (`docs/agents/`)

- See [Fake Visual — Multi-Agent Operating Playbook](../agents/README.md) (`00-project-rules.md` through `20-roadmap.md`) for role charters, inter-agent handoffs, 5-Phase gating, and coding/testing standards.
