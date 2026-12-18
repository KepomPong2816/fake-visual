# User Guide, First-Run Onboarding & Studio Shortcuts

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`

---

## 1. First-Run Setup Checklist (`ADR-17`)

On first launch (when `userData/settings.json` does not exist or `firstRunCompleted` is `false`), Fake Visual opens directly into the live studio with a compact **First-Run Setup Checklist** modal checking:
1. **Webcam Status:** Live camera detected (or gracefully running in **Audio-Only / Idle Avatar** mode if absent/busy).
2. **Input Microphone:** Active physical microphone signal (`inputDb` meter reacts as you speak).
3. **Virtual Audio Cable (`VB-Cable` / `VoiceMeeter`):** Installed check + official link if missing (runs safely in **Standby / Capture-Only** until selected).
4. **Virtual Camera (`OBS Virtual Cam` / `Unity Capture`):** Installed check + official link if missing.

Click **Dismiss** (or check *"Don't show again"* to set `firstRunCompleted: true`).

---

## 2. Modern Broadcast Deck Walkthrough (`ADR-34`)

1. **Top Scene Pill Strip:** Click scene pills (`Main Studio`, `Chroma Green`, `Podcast Close-Up`, `Cyber Stage`) or `+` to switch or create scenes storing framing, lighting, backdrop, PiP visibility, and optional linked voice preset.
2. **Toggle Studio Mode:** Splits the canvas into **Stage (Preview)** on the left and **On-Air (Program)** on the right. Adjust scenes/lighting safely on Stage, then click **`Cut`** or **`Fade`** in the center Transition Pill to send changes Live.
3. **3-Tab Right Inspector:**
   - **Voice Tab:** Pick from **9 built-in voice presets** (`Bypass`, `Deep Male`, `Female`, `Child`, `Cartoon`, `Monster`, `Robot`, `Studio Warm`, `ONNX Custom`), **Save / Rename / Delete** custom presets, toggle **Broadcast Voice Cleanup**, adjust Pitch/Formant/Noise Gate, load `.onnx` models (with auto-inspection & **Copy Sample `.onnx.json`**), select **Audio Buffer** (`256` / `512` / `1024`), and **Monitor** (always OFF on launch).
   - **Avatar & Scene Tab:** Drag-and-drop or browse custom `.vrm` (`<= 100 MB`), set Lip-Sync (`Hybrid` / `Vision` / `Audio`), toggle **Look at Camera** & **Mirror Tracking**, pick **Close-Up / Bust / Half-Body** + **Camera Lock**, choose **Lighting Preset** + **Exposure** + collapsible **Advanced Lighting** (Key/Fill/Rim + Reset), pick **Backdrop** (`Studio Dark`, Green `#00FF00`, Blue `#0000FF`, Custom Hex, or Custom Image `.png`/`.jpg`/`.webp` `Cover`/`Contain` + Blur), and toggle **Performance Mode** (`Smooth 60 FPS` vs `30 FPS + DPR 1x`).
   - **Broadcast & Devices Tab:** Select Webcam, Input Mic, Virtual Mic Output, Virtual Camera resolution (`480p30` / `720p30` / `1080p30` `"High GPU"`) + **Mirror Virtual Camera Output**, Recording mode (**Video+Audio** `.mkv`/`.mp4` or **Audio-Only** `.wav`/`.m4a`), RTMP Platform/URL & DPAPI-secured Stream Key, Language (**10 languages**), **Always on Top** / **Minimize to Tray**, **Reset Settings to Defaults**, and **Export / Import Settings**.
4. **Bottom Transport Pill Bar:** One-click **`Stream`**, **`Record`**, **`VCam`**, **`Studio Mode`**, **`Soft Mute (M)`**, **`Calibrate (R)`**, live Input/Output VU, and FPS/Bitrate status.

---

## 3. In-App Studio Hotkeys (`ADR-15`)

*(Ignored automatically whenever typing inside text, number, or select inputs.)*

| Key | Action | Notes |
| --- | --- | --- |
| **`M`** | **Soft Mute Toggle** | Click-free ~5 ms fade to zero on output/monitor/FFmpeg while keeping Input VU & `Hybrid` lip-sync active. |
| **`G`** | **Chroma Key Toggle** | Switches between active normal backdrop (`Studio Dark` / Custom Image) and active Chroma Key color. |
| **`R`** | **Calibrate & Reset** | Saves resting head posture as neutral `(0°/0°/0°)` offset, resets camera (if unlocked), and clears `1`–`4` overrides. |
| **`P`** | **Toggle PiP Webcam** | Shows or hides the corner webcam preview overlay. |
| **`1` / `2` / `3` / `4`** | **Optional Expression Toggles** | Toggles `happy` (`1`), `angry` (`2`), `sad` (`3`), or `surprised` (`4`) ON/OFF while camera auto-expressions stay default. |
