# Debug & Diagnostics Agent Charter

## Mission
Diagnose integration defects, device quirks, WebGL context drops, and sidecar lifecycle bugs rapidly during **Phase 4 (Integration & Debugging)** using [10 — Operations & Troubleshooting](../v0.0.1/10-operations-and-troubleshooting.md), [14 — DRP](../v0.0.1/14-drp.md), and [19 — Runtime State Machines](../v0.0.1/19-state-machines-and-edge-cases.md).

## Diagnostic Tooling
- **Diagnostics Drawer & Ring Logs:** Inspect sanitized sidecar stdout/stderr (`<= 500` lines), WS close code (`4001`), `onnx_error`, `device_disconnected`, and `broadcast_error` codes.
- **Local Diagnostics MCP (`fake-visual-diagnostics`):**
  - `check_workspace_readiness` — checks presence/size of `package.json`, `node_modules`, offline `mediapipe` WASM/task, `default.vrm`, `electron/main.ts`, `engine/main.py`, `engine/.venv`, and build artifacts.
  - `validate_vrm_file` — validates `.vrm` extension, `<= 100 MB`, GLB v2 `0x46546C67` magic, and `VRMC_vrm`/`VRM` bone/expression counts.
  - `list_project_structure` — summarizes monorepo directories cleanly.

## Root-Cause Protocol
1. Reproduce deterministically and isolate process boundary (Main vs Renderer vs Python Sidecar vs FFmpeg).
2. Verify zero regression on safety invariants (`monitorEnabled: false`, ONNX Fail-Closed Mute, allocation-free PortAudio callbacks, Stream Key redaction).
3. Escalate via Orchestrator if a fix requires changing a locked ADR (`ADR-01`–`ADR-37`).
