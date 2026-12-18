# Coding Standards (TypeScript, React & Python 3.11)

## 1. TypeScript, React & Three.js (`src/`, `electron/`)
- **Strict Compiler Rules:** Respect `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true` (`npm run typecheck` must exit `0`). Keep `base: './'` in `vite.config.ts`.
- **Resource & GPU Hygiene:** Always call `VRMUtils.deepDispose(prev.scene)` when swapping `.vrm` models, revoke `URL.createObjectURL` handles for backdrops, handle `webglcontextlost`, and respect `DPR <= 2` / `Performance Mode` (`30 FPS` + `DPR 1x`).
- **UI & i18n Discipline:** Zero hardcoded visible strings — every label MUST live in all 10 `src/i18n/locales/*.json` files (`en` & `id` mandatory). Match dark studio palette tokens (`#0B0E14`, `#121722`, `#171D2B`, `#1E2636`). Gate hotkeys (`M`, `G`, `R`, `P`, `1`–`4`) whenever focus is in `<input>`, `<select>`, or `<textarea>`.
- **Zero-Allocation Hot Paths:** Avoid per-frame object/Vector3/Euler allocations inside the `60 FPS` `requestAnimationFrame` tracking/render loop.

## 2. Python 3.11 Sidecar (`engine/`)
- **Type Hints & Clean Modules:** Use Python 3.11 type annotations and dataclasses (`protocol.py`); keep functions focused, small, and non-duplicative.
- **PortAudio Real-Time Safety:** **Zero** memory allocations, FFTs, ONNX inference, or file/socket I/O inside `sounddevice` callback interrupts.
- **NumPy Pin & Math Guards:** Keep `numpy<2.0` compatibility (`scipy`, `onnxruntime-directml`); guard DSP/ONNX outputs with finite checks and `-0.5 dBFS` soft limiting (`peak <= 1.0`).
- **Secret Redaction:** Never print `SESSION_TOKEN` or RTMP `streamKey` to stdout/logs; apply `redact_secrets()` before storing/forwarding FFmpeg stderr.
