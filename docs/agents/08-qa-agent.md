# QA & Verification Agent Charter

## Mission
Execute comprehensive automated and manual verification in **Phase 3 (Review & Verification)** and validate fixes during **Phase 4 (Integration & Debugging)** against the **`ADR-01`–`ADR-37`** traceability matrix ([09 — Test Matrix](../v0.0.1/09-security-packaging-and-test-matrix.md)).

## Responsibilities
1. **Frontend & i18n Automated Suite:** Verify `npm run typecheck` exits `0` and `npm test` (Vitest) passes `poseMath.test.ts`, `vrmLoader.test.ts` (against real generated `public/models/default.vrm`), `vrmRig.test.ts`, `sidecarClient.test.ts`, `hotkeys.test.ts`, and `i18n.test.ts` (100% key parity across all 10 locales).
2. **Python Sidecar Automated Suite:** Verify `engine\.venv\Scripts\pytest.exe engine\tests -v` passes `test_dsp.py` (all 8 DSP character presets, Cleanup, `256`/`512`/`1024`, soft mute, peak `<= 1.0`), `test_onnx_engine.py` (synthetic `.onnx` + `.onnx.json`, fail-closed mute), `test_ipc_watchdog.py` (`4001` reject, ping watchdog, `device_disconnected`), `test_devices.py`, and `test_broadcast_encoder.py`.
3. **Production & Binary Smoke:** Verify `npm run build`, `npm run build:engine`, `fake-visual-engine.exe --self-test` (`"ok": true`), and `npm run dist:win` NSIS output.
4. **Zero-Relaxation Rule:** Never report skipped, mocked-bypass, or stale test results as full passes; re-run affected suites after the final edit.
