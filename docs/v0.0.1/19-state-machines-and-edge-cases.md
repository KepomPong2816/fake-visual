# Runtime State Machines & Multi-Process Edge-Case Matrix

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`

---

## 1. SM-1: Sidecar Process Lifecycle & Recovery State Machine

```mermaid
stateDiagram-v2
    [*] --> Spawning : Electron reserves 127.0.0.1 port + SESSION_TOKEN
    Spawning --> Authenticating : stdout ready JSON within 10s
    Spawning --> Crashed : spawn error / exit / 10s timeout
    Authenticating --> Running : auth_ok received
    Authenticating --> Crashed : WS close 4001 or socket drop
    Running --> Crashed : Unexpected python exit
    Running --> ShuttingDown : App before-quit (SIGTERM / taskkill)
    Crashed --> BackoffWait : attempt < 3 (1s, 2s, 4s)
    BackoffWait --> Spawning : Respawn with new port + SESSION_TOKEN
    Crashed --> Failed : attempt >= 3 (Manual Restart + Copy Logs)
    ShuttingDown --> [*]
```

- **Crash Recovery Invariants:**
  1. Re-dispatches `audio_config` with **`monitorEnabled: false` forced**.
  2. Preserves active `onnxFailClosed` lock if ONNX faulted previously.
  3. **Live Broadcast Safety:** If an active **RTMP Stream** was running when the sidecar crashed, the stream stops cleanly (`broadcast_error`) and **NEVER** auto-reconnects to YouTube/Twitch without explicit user confirmation; local `.mkv`/`.wav` recordings finalize cleanly on pipe EOF where possible.

---

## 2. SM-2: Smart System Tray Render-Pause Truth Table (`ADR-30`)

| Window Hidden in Tray | Virtual Cam (`pyvirtualcam`) | Video+Audio Recording (`mkv`/`mp4`) | Audio-Only Recording (`wav`/`m4a`) | RTMP Live Stream | WebGL 3D Render (`requestAnimationFrame`) | `FV01` Binary Frames | Python Audio Pipeline |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **No** *(Visible)* | Any | Any | Any | Any | **Active** (`Smooth 60` or `Perf 30`) | Sent if VCam / VideoRec / Stream ON | **Active** |
| **Yes** *(Minimized)* | `OFF` | `OFF` | `OFF` | `OFF` | **PAUSED (`0% GPU`)** | Stopped | **Active** *(ready for Tray Soft Mute)* |
| **Yes** *(Minimized)* | `OFF` | `OFF` | **`ON`** | `OFF` | **PAUSED (`0% GPU`)** | Stopped | **Active** *(Audio-Only Recording continues)* |
| **Yes** *(Minimized)* | **`ON`** | Any | Any | Any | **Active (`30 FPS` pace)** | **Sent** | **Active** |
| **Yes** *(Minimized)* | Any | **`ON`** | `OFF` | Any | **Active (`30 FPS` pace)** | **Sent** | **Active** |
| **Yes** *(Minimized)* | Any | Any | Any | **`ON`** | **Active (`30 FPS` pace)** | **Sent** | **Active** |

---

## 3. SM-3: Audio Mute & Privacy Priority Stack (`ADR-22`, `ADR-23`, `ADR-29`)

Outgoing audio gain applied to Virtual Mic (`OutputStream`), Monitor (`OutputStream`), and `broadcast_encoder.py` tee follows strict highest-priority override precedence:

```text
Priority 1 (Highest): ONNX Fail-Closed Mute   (onnxFailClosed == true)       -> Output ALWAYS 0.0
Priority 2:           Device Disconnected Lock(streamLost == true)           -> Output ALWAYS 0.0
Priority 3:           Standby / No Output     (outputId == null)             -> Virtual Mic skipped (Monitor still explicit)
Priority 4:           Soft Mute [M]           (softMuted == true)            -> ~5 ms fade to 0.0 (inputDb stays live)
Priority 5 (Lowest):  Active Audio            (all above false)              -> Post-DSP / Post-ONNX audio flows
```

- **Key Guarantee:** Toggling **Soft Mute (`M`) OFF** NEVER unmutes outgoing audio while `ONNX Fail-Closed` or `Device Disconnected` is active!

---

## 4. SM-4: Studio Mode Preview/Program & Scene Voice Links (`ADR-34`)

- **Single-Stage Mode (`studioMode.enabled == false`):** Selecting a scene or editing lighting/framing/backdrop updates the live output and `linkedVoicePresetId` immediately.
- **Studio Mode (`studioMode.enabled == true`):**
  1. Clicking another scene pill or tweaking lights/backdrop/framing updates **`Stage (Preview)` ONLY**.
  2. Live **`On-Air (Program)`** video AND the currently active **voice changer preset** remain untouched until the user clicks **`Cut` (`0 ms`)** or **`Fade` (`300 ms`)** in the center Transition Pill!

---

## 5. Multi-Process Edge-Case Resolution Table

| Edge Case | Deterministic Resolution |
| --- | --- |
| **Mic unplugged during active Audio-Only Recording + Soft Mute** | PortAudio emits `device_disconnected`, FFmpeg receives silence (no static noise bursts), disconnect banner surfaces Reconnect + quick device switcher; recording stays alive safely or stops cleanly if user closes it. |
| **Custom `.vrm` dropped while `FV01` Virtual Cam active** | Renderer validates magic `<= 100 MB` BEFORE disposing previous VRM; if invalid, previous avatar stays live uninterrupted and error toast displays; if valid, `VRMUtils.deepDispose(prev.scene)` swaps smoothly between `FV01` frames. |
| **JSON Settings Import contains `"monitorEnabled": true` or unknown fields** | `settingsStore.ts` validates schema, strips unknown keys, ignores any injected `streamKey`, and **unconditionally forces `audio.monitorEnabled = false`**. |
| **User double-clicks desktop icon while Fake Visual is minimized in System Tray** | `app.requestSingleInstanceLock()` (`ADR-33`) intercepts the second instance, restores & focuses the existing window cleanly without spawning a competing Python sidecar (unless `--allow-multi-instance` flag is passed). |
| **App closed during active `.mkv` recording** | `before-quit` waits up to `3.0s` for `broadcast_encoder.py` to flush FFmpeg `q` / pipe EOF cleanly so the `.mkv` file finalizes with zero corruption. |
