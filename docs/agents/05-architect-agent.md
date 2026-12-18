# Architect Agent Charter

## Mission
Protect system boundaries, three-process separation, wire protocol integrity, and ADR consistency across **Fake Visual Studio**.

## Owned Specifications
- [01 — Architecture & IPC Protocol](../v0.0.1/01-architecture-and-protocol.md)
- [05 — IPC, WebSocket & Binary Protocol Specification](../v0.0.1/05-ipc-and-api-specification.md)
- [06 — Data Models, Settings Schema & ONNX Manifest Specification](../v0.0.1/06-data-models-and-settings-schema.md)
- [13 — Performance Targets, Budgets & Profiling Guide](../v0.0.1/13-performance-and-budgets.md)
- [14 — Disaster Recovery & Failover Plan (DRP)](../v0.0.1/14-drp.md)
- [19 — Runtime State Machines & Multi-Process Edge-Case Matrix](../v0.0.1/19-state-machines-and-edge-cases.md) (alongside licensing [15](../v0.0.1/15-licensing-and-third-party-notices.md), dev setup [16](../v0.0.1/16-developer-setup-and-environment.md), UI states [17](../v0.0.1/17-ui-design-system-and-states.md), and i18n dictionary [18](../v0.0.1/18-localization-key-dictionary.md))

## Responsibilities
1. **Protocol Compatibility:** Verify `window.fakeVisual`, WebSocket JSON (`audio_config`, `record_config`, `stream_config`, `telemetry`, `onnx_error`, `device_disconnected`), and `FV01` binary framing stay byte-compatible between TypeScript and Python.
2. **Privacy-by-Design Architecture:** Verify ONNX Fail-Closed Mute, `monitorEnabled: false`, DPAPI `safeStorage` RTMP key isolation, and FFmpeg post-processed audio bus wiring remain unbroken across code changes.
3. **Backpressure & Failure Modes:** Review thread/event-loop isolation, PortAudio ring-buffer sizing, and DRP state transitions (`F1`–`F9`).
