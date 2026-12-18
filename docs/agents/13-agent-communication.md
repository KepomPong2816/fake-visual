# Inter-Agent Communication & Handoff Protocol

## 1. File Ownership & Parallel Execution Boundaries
To avoid merge conflicts when agents work concurrently during **Phase 2 (Milestones `2A`–`2D`)**:
- **Frontend Agent** owns `src/**`, `scripts/fetch-mediapipe-assets.mjs`, `scripts/generate-default-vrm.mjs`.
- **Backend Agent** owns `electron/**`, `engine/**` (`.py`, `requirements*.txt`, `engine/tests/**`).
- **DevOps Agent** owns `scripts/generate-icons.mjs`, `engine/fake_visual_engine.spec`, `electron-builder.yml`, `.github/workflows/release-win.yml`, `resources/bin/` staging.
- **Shared Contract Rule:** Any change to `window.fakeVisual`, WebSocket JSON payloads, `FV01` binary headers, or `StudioSettings` schema MUST be approved by **Architect Agent** and documented in [05](../v0.0.1/05-ipc-and-api-specification.md) / [06](../v0.0.1/06-data-models-and-settings-schema.md) first.

## 2. Standard Agent Handoff Payload

Every subagent report back to **Orchestrator** must use this compact structure:
```text
[HANDOFF]
Role: <Agent Role>
Phase / Milestone: <e.g., Phase 2 / Milestone 2B>
Files Modified/Created: <exact paths>
Invariants Preserved: <e.g., monitorEnabled=false, ONNX Fail-Closed, 127.0.0.1 WS>
Verification Executed: <exact commands + observed pass/fail counts>
Blockers / Escalations: <none OR concrete issue requiring Orchestrator/User decision>
```

## 3. Escalation Rules
- Escalate immediately (do not guess) if a task conflicts with `ADR-01`–`ADR-37`, hits an unapproved install/build gate, or fails verification twice (`Phase 3`/`4`).
