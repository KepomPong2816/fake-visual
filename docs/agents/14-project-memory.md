# Project Memory & Decision State

## Current Verified Workspace Snapshot (`2026-12-18`)
- **Lifecycle Stage:** **Phase 1.5 — Pre-Execution Detailed Documentation Complete** *(parked awaiting explicit authorization + 2× confirmation for Phase 2)*.
- **Host Environment Observed:** Windows 11 (`10.0.26320.0`), Node.js `v26.14.0`, npm `11.21.3` (`pnpm` absent), `winget.exe` present, `C:\Windows\py.exe` present (host Python 3.11 x64 to be verified/installed outside sandbox upon Phase 2 authorization).
- **Pre-Build Starter Files on Disk (7 config files):** `package.json`, `tsconfig.json`, `tsconfig.electron.json`, `vite.config.ts`, `index.html`, `src/index.css`, `.gitignore`.
- **Git Repository:** Local Git initialized on `main` (`ADR-05`); awaiting remote URL / explicit push command if pushing upstream.
- **Absent Until Phase 2 Approval:** `node_modules/`, `engine/`, `electron/`, `scripts/`, `public/`, `build/`, `dist*`, `release/`.
- **Locked Decisions:** All **`ADR-01`–`ADR-37`** (`GPL-3.0` incl.) in [02 — Design Decisions Log](../v0.0.1/02-design-decisions-log.md) and specs [05](../v0.0.1/05-ipc-and-api-specification.md)–[19](../v0.0.1/19-state-machines-and-edge-cases.md).

## Phase 5 Memory Update Checklist
When completing **Phase 5 (Monitoring & Context Updating)**:
1. Update `docs/v0.0.1/` (or snapshot `v1.0.0`) with any Phase 3/4 runtime lessons or Windows driver notes.
2. Sync `AGENTS.md` and `.agents/plugins/fake-visual-studio/skills/` if any CLI flags or packaging fixes changed.
3. Deliver the final `walkthrough.md` artifact recording exact observed test counts, `--self-test` JSON, and NSIS `.exe` output paths.
