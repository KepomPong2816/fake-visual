# UI Design System, Accessibility & Component State Matrix

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`

---

## 1. Dark Broadcast Obsidian Visual System

Fake Visual Studio enforces a single cohesive **Dark Broadcast Obsidian** theme designed for low eye strain during long streams and unmistakable status legibility (`WCAG AA` contrast `>= 4.5:1` for text, `>= 3:1` for status pills/icons).

| Token | Hex | Semantic Usage |
| --- | --- | --- |
| `--studio-bg` | `#0B0E14` | Root window & canvas dark backdrop (`Studio Dark`) |
| `--studio-panel` | `#121722` | Right 3-Tab Inspector & top Scene Strip backdrop |
| `--studio-elevated` | `#171D2B` | Transport Pill Bar, cards, modal surfaces |
| `--studio-border` | `#1E2636` | Subtle 1px hairline dividers & pill borders |
| `--text-primary` | `#F1F5F9` | Primary headings & active control labels (`> 14:1` contrast on `#0B0E14`) |
| `--text-muted` | `#94A3B8` | Secondary hints, metadata, telemetry units (`~7:1` contrast) |
| `--accent-primary` | `#6366F1` | Selected tabs, sliders, primary interactive CTA |
| `--status-live` | `#F43F5E` | On-Air / Live Stream / Recording active pill & `Cut`/`Fade` indicator |
| `--status-ok` | `#10B981` | Connected devices, active Virtual Cam, healthy ONNX ready |
| `--status-warn` | `#F59E0B` | Standby mode, disconnect alert, `1080p30 "High GPU"`, frame drop warning |

### Typography
- **UI Sans:** `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` (Body `13px`, Section headers `12px uppercase tracking-wider`, Modal titles `16px–18px`).
- **Telemetry Monospace:** `"JetBrains Mono", Consolas, monospace` with `font-variant-numeric: tabular-nums` so `-24.1 dBFS`, `30 FPS`, `3850 kbps`, and `00:14:22` never jitter horizontally.

---

## 2. Responsive Layout Matrix

| Window Size | Viewport Area | Right Inspector Width | Transport Bar Behavior |
| --- | --- | --- | --- |
| `1280×720` *(min supported)* | Fluid 16:9 Stage (Single or split Studio Mode) | `320px` fixed collapsible | Compact pill icons + short localized labels (`truncate`) |
| `1440×860` *(default launch)* | Generous Stage + Scene Pill Strip | `360px` | FullTransport Pill Bar (`Stream`, `Record`, `VCam`, `Studio`, `Mute`, `Calibrate`, `Pin`, VU) |
| `>= 1920×1080` | Wide Stage (Studio Mode displays two full `16:9` frames cleanly) | `380px` | Full labels + inline telemetry spacing |

---

## 3. Complete 10-State Component Matrix

| Global / Subsystem State | Top Alert Banner | Transport Pill Bar | Avatar Viewport | Right Inspector / Audio Controls |
| --- | --- | --- | --- | --- |
| **1. Starting / Connecting** | Subtle *"Starting Audio Engine..."* | `Stream`/`Record`/`VCam` disabled until `auth_ok` | `default.vrm` idle load visible | Controls disabled with skeleton/spinner |
| **2. Ready (Live Tracking)** | Hidden | All broadcast pills enabled (`emerald` ready) | 60 FPS (or `Performance 30 FPS`) tracked avatar | Live VU meters active; all presets editable |
| **3. Standby (No VB-Cable)** | Dismissible amber driver banner w/ link | `VCam`/`Record`/`Stream` enabled; `Standby` pill badge | Full tracking + `Hybrid` lip-sync active | Input VU live; virtual output selector prompts VB-Cable |
| **4. Audio-Only (No/Busy Webcam)** | Compact info pill *"Camera unavailable — Audio Mode"* | All active (Audio-Only Recording highlighted) | Idle breathing + periodic blinks + `Audio` lip-sync | PiP shows clean offline camera placeholder |
| **5. Soft-Muted (`M`)** | None | `Soft Mute (M)` glowing amber/rose active | Normal tracking + `Hybrid` lip-sync stays alive | Input VU stays live; Output VU drops cleanly to `-inf` |
| **6. ONNX Fail-Closed** | Persistent red/amber error banner (`onnx_error`) | Output stays forced silent (`0.0`) | Visuals unaffected | ONNX status badge `Fail-Closed (Muted)`; prompts switch to DSP or valid `.onnx` |
| **7. Device Disconnected** | Urgent amber banner w/ **Reconnect** + **inline quick switcher** | Audio output fail-safe silent | Missing webcam shows placeholder if cam dropped | Inline dropdown switches active Input / Output / Webcam immediately |
| **8. Recording Active** | None (timer in Transport) | `Record` pill pulsing rose + live `HH:MM:SS` (`MKV`/`WAV`) | Captures `FV01` (unless Audio-Only mode!) | Output format/dir locked while recording |
| **9. Live Streaming (RTMP)** | None | `Stream` pill pulsing rose + `kbps` + `drop` counter | Captures `FV01` continuously | RTMP URL/Key controls locked until stream stops |
| **10. WebGL Context Lost** | Overlay badge *"Restoring 3D GPU Context..."* | Audio/recording audio track stays alive | Canvas shows clean dark fallback until `webglcontextrestored` | Reloads VRM + active lighting/backdrop automatically |

---

## 4. Accessibility & Keyboard Guardrails
- Every icon-only button (`Pin`, `PiP`, `Clear Calibration`, `Copy Logs`, `Reset`) carries localized `aria-label` and `title`.
- Visible `focus-visible` 2px `#6366F1` ring on all buttons, tabs, and sliders.
- Modals (**First-Run Setup Checklist**, **Reset Confirmation**, **About/Licenses**) trap Tab focus and close cleanly via `Esc`.
- Global studio hotkeys (`M`, `G`, `R`, `P`, `1`–`4`) ignore keypresses when focus is inside `<input>`, `<select>`, `<textarea>`, or `[contenteditable]`.
