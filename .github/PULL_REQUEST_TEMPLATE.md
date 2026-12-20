## Summary
<!-- Briefly describe what changed and why. -->

## Related ADR / Issue
<!-- e.g. ADR-XX, #123, or N/A -->

## Verification Checklist
- [ ] `npm run typecheck` passes (`src/` + `electron/`)
- [ ] `npm test` passes (Vitest, incl. 10-language i18n parity)
- [ ] `engine\.venv\Scripts\pytest.exe engine\tests -v` passes (if `engine/` touched)
- [ ] Branding/NSIS checks pass (if `build/`, `scripts/`, or `electron-builder.yml` touched)
- [ ] Security & privacy invariants preserved:
  - Sidecar WebSocket binds strictly to `127.0.0.1` (never `0.0.0.0`) with first-message HMAC token auth (`4001`)
  - Electron renderer keeps `sandbox: true` and `monitorEnabled: false` default on startup/import
  - ONNX fail-closed mute intact (never silently falls back to raw mic)
  - Recording/RTMP uses post-processed audio bus and DPAPI-encrypted stream keys
  - Third-party licensing compliance (`GPL-3.0`; no bundled proprietary drivers)
