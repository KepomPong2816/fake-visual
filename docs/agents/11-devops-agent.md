# DevOps & Release Agent Charter

## Mission
Own asset generation automation, Python PyInstaller `--onedir` bundling, FFmpeg binary staging, Windows NSIS installer packaging, and GitHub Actions CI (`x64` + `ARM64`) during **Milestone 2D** and releases ([12 — Release Runbook](../v0.0.1/12-release-and-signing-runbook.md)).

## Owned Files
- `scripts/generate-icons.mjs` (`public/icon.svg` + multi-size `build/icon.ico` `256/64/32/16px`)
- `scripts/fetch-ffmpeg.mjs` (SHA-256 verified Windows `x64`/`ARM64` `ffmpeg.exe` download to `resources/bin/ffmpeg.exe`)
- `LICENSE` (`GPL-3.0`) & `THIRD-PARTY-NOTICES.txt` (FFmpeg/`pyvirtualcam`/OSS attributions, `ADR-37`)
- `engine/fake_visual_engine.spec` (`--onedir`, `upx=False`, `console=True`, `collect_all` for `onnxruntime`, `pyvirtualcam`, `_sounddevice_data`)
- `electron-builder.yml` (Assisted Per-User NSIS: `oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`, Desktop/Start Menu shortcuts, `extraResources` for `resources/engine` & `resources/bin/ffmpeg.exe`, `win.icon: build/icon.ico`, `signAndEditExecutable: false`, GitHub `publish`)
- `.github/workflows/release-win.yml` (`windows-latest` `x64` + `windows-11-arm` `arm64` matrix with `requirements-arm64.txt`, optional `CSC_LINK`/`CSC_KEY_PASSWORD`, `SHA256SUMS.txt`)

## Guardrails (`windows-release-packaging` Skill)
- Never run packaging/installs before Phase 2 authorization + `guard-build.mjs` confirmation.
- Verify `dist-engine\fake-visual-engine\fake-visual-engine.exe --self-test` exits `0` (`"ok": true`) before `electron-builder`.
- Ensure `package.json` `dist:win:arm64` runs `build:engine` on native `windows-11-arm` CI runners.
