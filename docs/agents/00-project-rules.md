# Project Rules & Governance Guardrails

Authoritative rules derive from [AGENTS.md](../../AGENTS.md) and [.agents/plugins/fake-visual-studio/rules/AGENTS.md](../../.agents/plugins/fake-visual-studio/rules/AGENTS.md). No agent may override them.

## 1. Non-Negotiable Workflow Rules
1. **5-Phase One-Way Lifecycle (`2× Confirmation Gate`):** Phases advance strictly in order (`Phase 1` → `Phase 2` → `Phase 3` → `Phase 4` → `Phase 5`). Every phase transition requires explicit user authorization **and 2× confirmation**. Rolling back to an earlier phase is **strictly prohibited**.
2. **Plan Before Build:** Never run `npm install`, `pip install`, `winget`, `vite build`, `tsc`, `pyinstaller`, or `electron-builder` without explicit approval (enforced by `.agents/plugins/fake-visual-studio/scripts/guard-build.mjs`).
3. **Structured Interactive Choices:** Always present selectable options with a `(Recommended)` default when asking clarifying or approval questions.
4. **Git Hygiene:** Repository initialized on `main` upon user authorization (`ADR-05`); never force-push or push to a remote without explicit user instruction.

## 2. Hard Runtime & Privacy Invariants
- **Monitor Safety:** `audio.monitorEnabled` MUST ALWAYS initialize and reset to `false` on launch, settings import, and sidecar recovery.
- **ONNX Fail-Closed Mute:** Any `.onnx` load failure, `.onnx.json` mismatch, tensor shape/dtype mismatch, or runtime error MUST immediately mute output (`0.0`) and emit `onnx_error` — never leak raw passthrough voice.
- **FFmpeg Audio Privacy:** `engine/broadcast_encoder.py` MUST strictly read from the post-processed, post-Soft-Mute, post-Fail-Closed audio tee — never raw microphone input. RTMP Stream Keys MUST use Electron `safeStorage` (DPAPI) encryption and never be logged.
- **Local IPC Security:** Bind sidecar WebSocket strictly to `127.0.0.1`, enforce first-message `SESSION_TOKEN` check via `hmac.compare_digest` (close `4001`), never put tokens in URLs, and enforce `5.0s` watchdog + Win32 parent-PID termination.
- **Windows PortAudio Guardrail:** Never open a full-duplex `sounddevice.Stream` across mismatched Windows devices; pair `InputStream` + `OutputStream` via allocation-free callbacks and a bounded ring buffer.
