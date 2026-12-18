# IPC, WebSocket & Binary Protocol Specification

- **Version:** `0.0.1`
- **Date:** `2026-12-18`
- **Phase:** `Phase 1.5 — Pre-Execution Detailed Specification`
- **Status:** Finalized Blueprint (Awaiting 2× Confirmed Authorization for Phase 2)

---

## 1. Electron Preload Bridge (`window.fakeVisual` in `electron/preload.ts`)

`BrowserWindow` enforces `contextIsolation: true`, `nodeIntegration: false`, and strict sandbox/CSP boundaries (`index.html`). All host-OS operations cross `contextBridge.exposeInMainWorld('fakeVisual', ...)` via typed IPC channels.

### 1.1 Typed Renderer API & IPC Channel Matrix

| API Method (`window.fakeVisual`) | IPC Channel (`ipcMain`) | Direction | Payload / Return Contract & Safety Rules |
| --- | --- | --- | --- |
| `getSidecarConfig()` | `sidecar:get-config` | `invoke` | Returns `{ port: number; token: string; status: 'starting' \| 'running' \| 'restarting' \| 'stopped' \| 'failed'; ffmpegAvailable: boolean; encoders: string[] }`. |
| `restartSidecar()` | `sidecar:restart` | `invoke` | Manually resets restart backoff counter and respawns sidecar with a fresh ephemeral port + `SESSION_TOKEN`. |
| `getSidecarLogs()` | `sidecar:get-logs` | `invoke` | Returns ring buffer (`<= 500` lines) of timestamped sidecar stdout/stderr entries (RTMP Stream Keys redacted). |
| `onSidecarLog(cb)` | `sidecar:on-log` | `on` | Subscribes to live log line events; returns unsubscribe cleanup function. |
| `onSidecarStatus(cb)` | `sidecar:on-status` | `on` | Subscribes to `{ status, attempt, maxAttempts, message? }` lifecycle events. |
| `loadSettings()` | `settings:load` | `invoke` | Loads `userData/settings.json` (or defaults if missing), validates schema, and **forces `audio.monitorEnabled = false`**. |
| `saveSettings(partial)` | `settings:save` | `invoke` | Deep-merges validated `StudioSettings` fields to `userData/settings.json` atomically (`write-tmp` + `rename`). |
| `resetSettings(opts)` | `settings:reset` | `invoke` | `{ deleteCustomVoicePresets?: boolean }` (default `false`). Restores defaults (`default.vrm`, `Studio Dark`, `monitorEnabled: false`). |
| `exportSettings()` | `settings:export` | `invoke` | Opens native save dialog; exports sanitized JSON (never exports DPAPI RTMP Stream Keys or `SESSION_TOKEN`). |
| `importSettings()` | `settings:import` | `invoke` | Opens native open dialog; validates schema, strips unknown/secret fields, and **forces `audio.monitorEnabled = false`**. |
| `setStreamKey(targetId, rawKey)` | `secrets:set-stream-key` | `invoke` | Encrypts RTMP Stream Key via Electron `safeStorage.encryptString()` (Windows DPAPI) and stores ciphertext in `userData/secrets.json`. |
| `hasStreamKey(targetId)` | `secrets:has-stream-key` | `invoke` | Returns `{ exists: boolean }` without ever returning the decrypted key to the Renderer. |
| `clearStreamKey(targetId)` | `secrets:clear-stream-key` | `invoke` | Deletes stored encrypted Stream Key for `targetId`. |
| `startRtmpStream(params)` | `stream:start` | `invoke` | Main decrypts DPAPI Stream Key for `params.targetId` in-process and forwards `stream_config` (`action: "start"`) over the Main-held authenticated WS control or one-time token-authorized dispatch so plaintext keys never touch `settings.json` or logs; if Renderer forwards `stream_config`, Main returns a single-use short-lived secret handle or dispatches directly to sidecar. |
| `pickAndSaveVrm()` / `saveDroppedVrm(bytes, name)` | `avatar:pick-and-save-vrm` / `avatar:save-dropped-vrm` | `invoke` | Validates `.vrm` extension, `12 < byteLength <= 100 MB`, GLB v2 `0x46546C67` magic; saves to `userData/avatars/last-custom.vrm`. |
| `loadLastVrm()` | `avatar:load-last-vrm` | `invoke` | Reads `userData/avatars/last-custom.vrm` if valid; otherwise signals Renderer to fall back cleanly to `./models/default.vrm`. |
| `pickAndSaveBackdropImage()` / `saveDroppedBackdrop(bytes, name)` | `backdrop:pick-and-save-image` / `backdrop:save-dropped-image` | `invoke` | Validates `.png`/`.jpg`/`.jpeg`/`.webp`, `<= 20 MB`, magic bytes; saves to `userData/backdrops/last-backdrop.<ext>`. |
| `loadLastBackdropImage()` | `backdrop:load-last-image` | `invoke` | Reads saved backdrop bytes/MIME or returns `null` (falling back to `Studio Dark`). |
| `pickOnnxModel()` | `onnx:pick-model` | `invoke` | Native file picker (`*.onnx`) returning `{ path: string; manifestPath: string \| null; manifestJson: string \| null }`. |
| `pickRecordingDir()` | `recording:pick-output-dir` | `invoke` | Native folder picker for FFmpeg recordings (defaults to `app.getPath('videos')/Fake Visual`). |
| `setAlwaysOnTop(flag)` | `window:set-always-on-top` | `invoke` | Calls `BrowserWindow.setAlwaysOnTop(flag)` and persists preference. |
| `onTrayVisibilityChange(cb)` | `window:on-tray-visibility` | `on` | Fires `{ hiddenInTray: boolean }` so WebGL smart-pauses when hidden unless VCam, Recording, or Stream is active. |
| `getOsLocale()` | `locale:get-os-locale` | `invoke` | Returns normalized locale (`en`, `id`, `ja`, `ko`, `zh-CN`, `es`, `pt-BR`, `fr`, `de`, `ru`) from `app.getLocale()`. |
| `syncTrayLabels(labels)` | `tray:sync-labels` | `send` | Updates System Tray context menu strings (`showStudio`, `softMute`, `quit`) when `language` or `muted` changes. |
| `openDriverUrl(driverKey)` | `shell:open-driver-url` | `invoke` | Only opens allowlisted HTTPS URLs (`vbcable`, `obs`, `unitycapture`); rejects any arbitrary URL. |
| `checkForUpdates()` / `downloadUpdate()` / `quitAndInstall()` | `updater:check` / `updater:download` / `updater:install` | `invoke` | Opt-in `electron-updater` (GitHub Releases); fail-silent offline; always waits for explicit user confirmation before download/restart. |
| `onUpdaterEvent(cb)` | `updater:on-event` | `on` | Emits `{ state: 'idle' \| 'checking' \| 'available' \| 'not-available' \| 'downloading' \| 'downloaded' \| 'error'; version?: string; percent?: number; message?: string }`. |

```ts
export interface FakeVisualAPI {
  getSidecarConfig(): Promise<SidecarConfigSnapshot>;
  restartSidecar(): Promise<SidecarConfigSnapshot>;
  getSidecarLogs(): Promise<string[]>;
  onSidecarLog(cb: (line: string) => void): () => void;
  onSidecarStatus(cb: (status: SidecarLifecycleEvent) => void): () => void;
  loadSettings(): Promise<StudioSettings>;
  saveSettings(partial: Partial<StudioSettings>): Promise<StudioSettings>;
  resetSettings(opts?: { deleteCustomVoicePresets?: boolean }): Promise<StudioSettings>;
  exportSettings(): Promise<{ canceled: boolean; filePath?: string }>;
  importSettings(): Promise<{ canceled: boolean; settings?: StudioSettings; error?: string }>;
  setStreamKey(targetId: string, rawKey: string): Promise<{ ok: boolean }>;
  hasStreamKey(targetId: string): Promise<{ exists: boolean }>;
  clearStreamKey(targetId: string): Promise<{ ok: boolean }>;
  dispatchStreamStart(payload: StreamStartRequestWithoutKey & { targetId: string }): Promise<{ ok: boolean; error?: string }>;
  pickAndSaveVrm(): Promise<LoadedBinaryAsset | null>;
  saveDroppedVrm(bytes: Uint8Array, fileName: string): Promise<LoadedBinaryAsset>;
  loadLastVrm(): Promise<LoadedBinaryAsset | null>;
  pickAndSaveBackdropImage(): Promise<LoadedImageAsset | null>;
  saveDroppedBackdrop(bytes: Uint8Array, fileName: string): Promise<LoadedImageAsset>;
  loadLastBackdropImage(): Promise<LoadedImageAsset | null>;
  pickOnnxModel(): Promise<OnnxPickedModel | null>;
  pickRecordingDir(): Promise<string | null>;
  setAlwaysOnTop(enabled: boolean): Promise<boolean>;
  onTrayVisibilityChange(cb: (state: { hiddenInTray: boolean }) => void): () => void;
  getOsLocale(): Promise<SupportedLocale>;
  syncTrayLabels(labels: { showStudio: string; softMute: string; quit: string; muted: boolean }): void;
  openDriverUrl(driver: 'vbcable' | 'obs' | 'unitycapture'): Promise<boolean>;
  checkForUpdates(): Promise<void>;
  downloadUpdate(): Promise<void>;
  quitAndInstall(): void;
  onUpdaterEvent(cb: (ev: UpdaterEvent) => void): () => void;
}
```

---

## 2. Sidecar Process Spawn, CLI Contract & Ready Handshake

### 2.1 Spawn Arguments
Electron Main reserves an ephemeral TCP port on `127.0.0.1` (`net.createServer().listen(0, '127.0.0.1')`), generates `SESSION_TOKEN = crypto.randomBytes(32).toString('hex')`, and launches:
- **Dev:** `engine/.venv/Scripts/python.exe engine/main.py --port <P> --token <T> --parent-pid <PID>`
- **Packaged:** `resources/engine/fake-visual-engine.exe --port <P> --token <T> --parent-pid <PID>` (spawned with `windowsHide: true`)

### 2.2 Stdout Handshake & `--self-test`
1. **Runtime Ready Line (stdout):**
   ```json
   {"event":"ready","port":51942,"pid":14820,"providers":["DmlExecutionProvider","CPUExecutionProvider"],"ffmpegAvailable":true,"encoders":["h264_nvenc","libx264"]}
   ```
   Electron Main rejects startup if no valid `ready` JSON line arrives within **`10,000 ms`**.
2. **`--self-test` Contract (stdout JSON, exit code `0` on pass):**
   ```json
   {"ok":true,"python":"3.11.x","providers":["DmlExecutionProvider","CPUExecutionProvider"],"sounddevice":{"ok":true,"hostApis":["Windows WASAPI","MME"]},"pyvirtualcam":{"importOk":true},"ffmpeg":{"available":true,"encoders":["libx264"]}}
   ```

---

## 3. Local WebSocket JSON Protocol (`ws://127.0.0.1:<port>`)

- **Bind Host:** Strictly `127.0.0.1` (`0.0.0.0` is strictly forbidden).
- **Authentication Gate:** First text frame MUST arrive within `2.0s` matching `{"type":"auth","token":"<SESSION_TOKEN>"}`, verified in constant time via `hmac.compare_digest`. Any failure, timeout, or non-auth first frame closes the socket immediately with close code **`4001`** (`Unauthorized`). Tokens MUST NEVER be placed in WebSocket URLs.

### 3.1 Client → Sidecar Messages

| Message `type` | Payload Fields & Types | Behavior / Validation |
| --- | --- | --- |
| `auth` | `{ type: "auth", token: string }` | First message only. Returns `auth_ok` or closes `4001`. |
| `ping` | `{ type: "ping", ts: number }` | Sent by Renderer every `1500 ms`. Resets `5000 ms` watchdog timer. |
| `get_devices` | `{ type: "get_devices" }` | Enumerates WASAPI-first audio inputs/outputs + VB-Cable / VoiceMeeter / OBS / Unity Capture / FFmpeg probes. |
| `audio_config` | `{ type: "audio_config", inputId: number \| null, outputId: number \| null, monitorOutputId: number \| null, monitorEnabled: boolean, blockSize: 256 \| 512 \| 1024, preset: VoicePresetId, pitchSemitones: number, formantShift: number, noiseGateDb: number, voiceCleanup: boolean, onnxModelPath: string \| null, effectType?: CharacterEffectType, effectMix?: number }` | Applies audio pipeline & DSP/ONNX config. On startup or crash recovery, `monitorEnabled` MUST be `false`. If `outputId` is `null` (VB-Cable missing), runs **Standby / Capture-Only**. |
| `set_mute` | `{ type: "set_mute", muted: boolean }` | Applies click-free ~5 ms fade ramp to virtual output & monitor while keeping mic capture + `inputDb` telemetry active. |
| `virtual_cam_config` | `{ type: "virtual_cam_config", enabled: boolean, width: 854 \| 1280 \| 1920, height: 480 \| 720 \| 1080, fps: 30, mirror: boolean }` | Starts/stops `pyvirtualcam` writer (`480p30`, `720p30` default, `1080p30` `"High GPU"`). `mirror` flips Virtual Camera output horizontally without changing Renderer Mirror Tracking. |
| `record_config` | `{ type: "record_config", action: "start" \| "stop", mode: "video_audio" \| "audio_only", format: "mkv" \| "mp4" \| "wav" \| "m4a", outputDir: string, width?: number, height?: number, fps?: 30 \| 60, videoBitrateKbps?: number, audioBitrateKbps?: number, encoder?: "auto" \| "nvenc" \| "amf" \| "qsv" \| "libx264" }` | Starts/stops `engine/broadcast_encoder.py` local FFmpeg recording consuming strictly **post-processed** audio. |
| `stream_config` | `{ type: "stream_config", action: "start" \| "stop", platform: "youtube" \| "twitch" \| "custom", rtmpUrl?: string, streamKey?: string, width?: number, height?: number, fps?: 30 \| 60, videoBitrateKbps?: number, audioBitrateKbps?: number, encoder?: "auto" \| "nvenc" \| "amf" \| "qsv" \| "libx264" }` | Starts/stops RTMP/RTMPS broadcast via FFmpeg. `streamKey` is stripped/redacted from all sidecar logs and error payloads. |

### 3.2 Sidecar → Client Messages

| Message `type` | Payload Fields & Types | Notes |
| --- | --- | --- |
| `auth_ok` | `{ type: "auth_ok", providers: string[], ffmpegAvailable: boolean, encoders: string[] }` | Sent once after valid `auth`. |
| `pong` | `{ type: "pong", ts: number }` | Echoes client timestamp immediately. |
| `devices` | `{ type: "devices", inputs: AudioDeviceInfo[], outputs: AudioDeviceInfo[], drivers: DriverProbeResult }` | `AudioDeviceInfo = { id, name, hostApi, maxChannels, defaultSampleRate, isDefault, isVirtualCable }`; `DriverProbeResult = { vbCable, voiceMeeter, obsVirtualCam, unityCapture, virtualCam, ffmpeg, encoders }`. |
| `telemetry` | `{ type: "telemetry", inputDb: number, outputDb: number, latencyMs: number, backend: "dsp" \| "onnx", muted: boolean, standbyMode: boolean, onnxFailClosed: boolean, vcamActive: boolean, vcamFps: number, vcamDroppedFrames: number, recording: boolean, recordingFile: string \| null, recordingDurationSec: number, streaming: boolean, streamBitrateKbps: number, streamDroppedFrames: number, xruns: number }` | Pushed at ~20 Hz (50 ms interval). `inputDb` drives `Hybrid` / `Audio` lip-sync in `vrmRig.ts`. |
| `onnx_status` | `{ type: "onnx_status", loaded: boolean, provider: string \| null, modelPath: string \| null, manifestFound: boolean, sampleRate: number \| null, blockSize: number \| null, inputTensors: TensorInfo[], outputTensors: TensorInfo[] }` | Drives the ONNX custom panel's live auto-inspection summary card. |
| `onnx_error` | `{ type: "onnx_error", code: OnnxErrorCode, message: string, muted: true }` | **Fail-closed signal:** virtual mic + FFmpeg audio bus stay zeroed until user switches to DSP or loads a valid `.onnx`. |
| `device_disconnected` | `{ type: "device_disconnected", role: "input" \| "output" \| "monitor", deviceId: number \| null, deviceName: string, reason: string, silenced: true }` | Emitted on PortAudio USB/Bluetooth stream disconnect so UI displays warning banner + Reconnect + inline quick switcher. |
| `broadcast_error` | `{ type: "broadcast_error", scope: "record" \| "stream" \| "vcam", code: BroadcastErrorCode, message: string }` | Reports FFmpeg/VirtualCam/RTMP failures without crashing audio pipeline. |

---

## 4. Standard Error & Close Codes

| Scope | Code | Trigger Condition | Required Recovery / UI Action |
| --- | --- | --- | --- |
| **WebSocket Close** | `4001` | Invalid token, missing token, or >2s auth timeout | Do not auto-retry with bad token; re-fetch fresh token from Electron Main. |
| **ONNX (`onnx_error`)** | `LOAD_FAILED` | Corrupt file, missing path, invalid ONNX protobuf | Hold output muted; display error banner + fallback prompt to DSP preset. |
| **ONNX (`onnx_error`)** | `MANIFEST_MISMATCH` | `<model>.onnx.json` invalid JSON or references missing tensor/invalid rate | Hold output muted; surface exact manifest key mismatch. |
| **ONNX (`onnx_error`)** | `TENSOR_MISMATCH` | Unsupported tensor rank/dtype (not `[1, T]` / `[1, 1, T]` float32) | Hold output muted; display inspected tensor shapes in ONNX card. |
| **ONNX (`onnx_error`)** | `RUNTIME_ERROR` | DirectML/CPU execution throws or outputs NaN/Inf | Hold output muted immediately; prevent raw mic passthrough. |
| **Audio (`device_disconnected`)** | `DEVICE_LOST` | PortAudio callback status error or missing device handle | Hold output silent; show disconnect banner + Reconnect + quick switcher. |
| **Broadcast (`broadcast_error`)** | `FFMPEG_NOT_FOUND` | Missing `resources/bin/ffmpeg.exe` and `ffmpeg` absent on `PATH` | Disable Record/Stream start cleanly and surface actionable diagnostics message. |
| **Broadcast (`broadcast_error`)** | `ENCODER_INIT_FAILED` | Selected hardware encoder (`NVENC`/`AMF`/`QSV`) failed init | Report failure or retry with `libx264` CPU fallback if `encoder === "auto"`. |
| **Broadcast (`broadcast_error`)** | `RTMP_CONNECT_FAILED` | Handshake rejected / socket dropped (Stream Key redacted from message) | Stop stream cleanly, preserve local studio & audio, show masked error banner. |
| **Broadcast (`broadcast_error`)** | `DISK_FULL` | Recording write failed due to insufficient disk space | Finalize `.mkv` / `.wav` header cleanly if possible and alert user. |

---

## 5. Binary `FV01` Video Frame Protocol

Used exclusively after WebSocket authentication (`auth_ok`) to stream rendered 3D avatar frames from Electron Renderer (`AvatarScene.ts` / `SidecarClient`) to Python (`VirtualCamOutput` & `BroadcastEncoder`).

### 5.1 Packet Header Layout (8-Byte Header + Raw RGBA Payload)

```text
Offset (Bytes):  0   1   2   3   4   5   6   7   8 .......................... 8 + W*H*4 - 1
               +---+---+---+---+---+---+---+---+--------------------------------------------+
Field:         | 'F'|'V'|'0'|'1'| width |height |         Raw RGBA Pixels (top-to-bottom)    |
               +---+---+---+---+---+---+---+---+--------------------------------------------+
Type:            4-byte ASCII    u16 LE  u16 LE   uint8[width * height * 4] (4 bytes / px)
```

### 5.2 Supported Frame Profiles & Backpressure Rule
- **Profiles:**
  - `480p30`: `854 × 480` → `1,639,688` bytes/packet (~49.2 MB/s @ 30 fps)
  - `720p30` *(default)*: `1280 × 720` → `3,686,408` bytes/packet (~110.6 MB/s @ 30 fps)
  - `1080p30` *(`"High GPU"`)*: `1920 × 1080` → `8,294,408` bytes/packet (~248.8 MB/s @ 30 fps)
- **Drop-on-Backpressure Rule (Renderer):** Before sending a binary frame, `SidecarClient` checks `ws.readyState === WebSocket.OPEN && ws.bufferedAmount === 0`. If `bufferedAmount > 0`, the frame is immediately dropped (`vcamDroppedFrames++` in UI telemetry) so WebSocket queues never accumulate latency.
- **Single-Slot Frame Hub (Python):** Python validates `magic == b"FV01"`, `width > 0`, `height > 0`, and `len(payload) == 8 + width * height * 4`, then atomically swaps the single latest-frame slot consumed by `virtual_cam.py` (when VCam enabled) and `broadcast_encoder.py` (when Video+Audio recording or RTMP streaming is active).
