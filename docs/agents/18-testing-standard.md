# Testing Standards & Quality Gates

Full traceability mapping: [09 — Verification Matrix](../v0.0.1/09-security-packaging-and-test-matrix.md).

## 1. Frontend & TypeScript Quality Gates (`Vitest` + `tsc`)
- `npm run typecheck` (`tsc --noEmit && tsc -p tsconfig.electron.json --noEmit`) exits `0`.
- `npm test` (`src/__tests__/**/*.test.ts`):
  1. `poseMath.test.ts` — 4×4 matrix → Euler angles, clamping, Mirror Tracking, `R` Neutral Calibration + Clear Calibration, `damp()`, ARKit → VRM + gaze.
  2. `vrmLoader.test.ts` — rejects non-`.vrm`, `> 100 MB`, bad GLB magic; loads real generated `public/models/default.vrm` via `@pixiv/three-vrm` and verifies 15 bones + 11 preset expressions.
  3. `vrmRig.test.ts` — 70/30 head/neck split, Look-at-Camera toggle, `Hybrid` `inputDb` RMS fallback, `> 0.5s` face-loss idle breathing/blinks.
  4. `sidecarClient.test.ts` — auth-first handshake, `1.5s` heartbeat, `FV01` encoding, `bufferedAmount > 0` drop.
  5. `hotkeys.test.ts` — `M`/`G`/`R`/`P`/`1`–`4` behavior + input focus ignore.
  6. `i18n.test.ts` — 100% key parity & non-empty strings across all 10 locales (`en`..`ru`) + Windows locale normalization.

## 2. Python Sidecar Quality Gates (`pytest`)
Command: `engine\.venv\Scripts\pytest.exe engine\tests -v`
1. `test_dsp.py` — noise gate, Broadcast Voice Cleanup (`80 Hz` HPF + `3:1` comp), all 8 DSP character presets (`Bypass`..`Studio Warm` incl. `Robot`/`Monster`/`Studio Warm` FX), buffer sizes `256`/`512`/`1024`, soft mute ~5 ms ramp, zero NaN/Inf, peak `<= 1.0`.
2. `test_onnx_engine.py` — synthetic `.onnx` + `.onnx.json` manifest inference (`DmlExecutionProvider` or `CPUExecutionProvider`), auto-resampling, strict **fail-closed mute** (`onnx_error` + zero output) on corrupt/mismatched models.
3. `test_ipc_watchdog.py` — real subprocess test verifying `4001` auth rejection, `auth_ok`/`pong`/`devices`, `device_disconnected`, and `5.0s` watchdog auto-exit.
4. `test_devices.py` — VB-Cable / VoiceMeeter / OBS / Unity Capture probe heuristics.
5. `test_broadcast_encoder.py` — FFmpeg `.mkv`/`.mp4`/`.wav`/`.m4a`/RTMP args, GPU encoder probe fallback, post-processed audio tee invariant, Stream Key redaction.

## 3. Binary & Packaging Gates
- `npm run build` + `npm run build:engine` + `dist-engine\fake-visual-engine\fake-visual-engine.exe --self-test` (`"ok": true`) + `npm run dist:win` (`release/*.exe`).
