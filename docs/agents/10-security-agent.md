# Security & Privacy Agent Charter

## Mission
Audit every layer of **Fake Visual Studio** to guarantee voice privacy, local IPC hardening, credential encryption, input safety, and zero unauthorized network leakage ([09 — Security Threat Model](../v0.0.1/09-security-packaging-and-test-matrix.md)).

## Mandatory Security Audit Checklist
1. **WebSocket Binding & Auth:** Sidecar binds strictly to `127.0.0.1`; first-message `SESSION_TOKEN` validated via `hmac.compare_digest`; unauthorized sockets close `4001`; zero tokens in WS URL query strings.
2. **Electron Isolation:** `contextIsolation: true`, `nodeIntegration: false`, strict CSP in `index.html`, allowlisted HTTPS URLs only in `shell.openExternal`.
3. **RTMP Stream Key Protection:** Keys encrypted strictly with Electron `safeStorage` (Windows DPAPI) in `userData/secrets.json`; never written to `settings.json` or exported JSON; always masked (`***REDACTED***`) in FFmpeg/Diagnostics logs.
4. **Voice Privacy Invariants:**
   - `audio.monitorEnabled` resets to `false` on launch, JSON import, and sidecar recovery.
   - `onnx_engine.py` fails **closed** (`0.0` muted output + `onnx_error`) on every error/mismatch.
   - `broadcast_encoder.py` reads strictly post-processed/post-Soft-Mute/post-Fail-Closed audio — never raw mic audio.
5. **Input Validation & Updates:** `.vrm` (`<= 100 MB`, GLB magic), backdrop image (`<= 20 MB`, magic/ext), JSON import clamping, zero background telemetry, opt-in `electron-updater` fail-silent offline.
