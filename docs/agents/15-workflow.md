# 5-Phase Governance Workflow & Transition Gates

## Strict One-Way Lifecycle (`AGENTS.md`)

```mermaid
flowchart LR
    P1["Phase 1 & 1.5\nPlanning, ADRs & Detailed Specs"] -->|"Explicit Auth + 2x Confirm"| P2["Phase 2\nAI Execution (2A - 2D)"]
    P2 -->|"Explicit Auth + 2x Confirm"| P3["Phase 3\nReview & Verification"]
    P3 -->|"Explicit Auth + 2x Confirm"| P4["Phase 4\nIntegration & Debugging"]
    P4 -->|"Explicit Auth + 2x Confirm"| P5["Phase 5\nMonitoring & Context Updating\n(COMPLETE - v1.0.0)"]
```

## Transition Protocol (`Phase N` → `Phase N+1`)
1. **Strict No-Rollback Rule:** Once transitioned past Phase N, agents MUST NOT revert back to Phase N. All fixes stay within the active forward phase.
2. **2× Confirmation Gate:** Before transitioning, **Orchestrator** presents the Phase N exit summary with structured `(Recommended)` choices (`Confirmation 1`), then requests a second explicit confirmation (`Confirmation 2`) stating clearly that rollback is disabled before executing any Phase N+1 tools.
3. **Hook Enforcement During Phase 2+:** Even after Phase 2 is authorized, `.agents/plugins/fake-visual-studio/scripts/guard-build.mjs` forces interactive confirmation (`force_ask`) for `npm install`, `npm run build*`/`dist*`, `pip install`, `winget install`, `pyinstaller`, and `electron-builder`.
