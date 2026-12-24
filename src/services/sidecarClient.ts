import type {
  AudioBufferSize,
  AudioDeviceInfo,
  BroadcastErrorEvent,
  CharacterEffectType,
  DeviceDisconnectedEvent,
  DriverProbeResult,
  EncoderOption,
  OnnxErrorEvent,
  OnnxStatusSnapshot,
  RecordingFormat,
  RecordingMode,
  TelemetrySnapshot,
} from '../types/studio';

export const FV01_HEADER_SIZE = 8;
export const HEARTBEAT_INTERVAL_MS = 1500;

export function encodeFv01Frame(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const expected = width * height * 4;
  if (rgba.byteLength !== expected) {
    throw new Error(`FV01 payload size mismatch: expected ${expected}, got ${rgba.byteLength}`);
  }
  const packet = new Uint8Array(FV01_HEADER_SIZE + expected);
  packet[0] = 0x46; // 'F'
  packet[1] = 0x56; // 'V'
  packet[2] = 0x30; // '0'
  packet[3] = 0x31; // '1'
  const view = new DataView(packet.buffer);
  view.setUint16(4, width, true);
  view.setUint16(6, height, true);
  packet.set(rgba, FV01_HEADER_SIZE);
  return packet;
}

export interface AudioConfigPayload {
  inputId: number | null;
  outputId: number | null;
  monitorOutputId: number | null;
  monitorEnabled: boolean;
  blockSize: AudioBufferSize;
  preset: string;
  pitchSemitones: number;
  formantShift: number;
  noiseGateDb: number;
  voiceCleanup: boolean;
  onnxModelPath: string | null;
  effectType?: CharacterEffectType;
  effectMix?: number;
}

export interface VirtualCamConfigPayload {
  enabled: boolean;
  width: 854 | 1280 | 1920;
  height: 480 | 720 | 1080;
  fps: 30;
  mirror: boolean;
}

export interface RecordConfigPayload {
  action: 'start' | 'stop';
  mode: RecordingMode;
  format: RecordingFormat;
  outputDir: string;
  width?: number;
  height?: number;
  fps?: 30 | 60;
  videoBitrateKbps?: number;
  audioBitrateKbps?: number;
  encoder?: EncoderOption;
}

export interface SidecarClientCallbacks {
  onAuthOk?: (info: { providers: string[]; ffmpegAvailable: boolean; encoders: string[] }) => void;
  onDevices?: (payload: {
    inputs: AudioDeviceInfo[];
    outputs: AudioDeviceInfo[];
    drivers: DriverProbeResult;
  }) => void;
  onTelemetry?: (telemetry: TelemetrySnapshot) => void;
  onOnnxStatus?: (status: OnnxStatusSnapshot) => void;
  onOnnxError?: (error: OnnxErrorEvent) => void;
  onDeviceDisconnected?: (event: DeviceDisconnectedEvent) => void;
  onBroadcastError?: (error: BroadcastErrorEvent) => void;
  onClose?: (code: number) => void;
}

export interface WebSocketLike {
  readonly readyState: number;
  readonly bufferedAmount: number;
  binaryType: BinaryType;
  onopen: ((ev: Event) => void) | null;
  onmessage: ((ev: MessageEvent) => void) | null;
  onclose: ((ev: CloseEvent) => void) | null;
  onerror: ((ev: Event) => void) | null;
  send(data: string | ArrayBufferLike | Uint8Array): void;
  close(code?: number, reason?: string): void;
}

export type WebSocketConstructor = new (url: string) => WebSocketLike;

const WS_OPEN = 1;

/**
 * Authenticated localhost WebSocket client for the Python 3.11 sidecar.
 *
 * Security invariants:
 *   - Never passes SESSION_TOKEN in the WebSocket URL query string.
 *   - Authenticates strictly via first text message `{"type":"auth","token":"..."}`.
 *   - Sends `ping` every 1500 ms to satisfy the sidecar's 5.0 s watchdog.
 *   - Drops FV01 video frames immediately when `ws.bufferedAmount > 0`.
 */
export class SidecarClient {
  private ws: WebSocketLike | null = null;
  private authenticated = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPort = 0;
  private lastToken = '';
  private intentionalClose = false;
  private reconnectAttempts = 0;
  private static readonly RECONNECT_BACKOFF_MS = [500, 1000, 2000, 3000, 5000];
  private callbacks: SidecarClientCallbacks;
  private WebSocketCtor: WebSocketConstructor;
  public localDroppedFrames = 0;

  constructor(
    callbacks: SidecarClientCallbacks = {},
    WebSocketCtor: WebSocketConstructor = WebSocket as unknown as WebSocketConstructor,
  ) {
    this.callbacks = callbacks;
    this.WebSocketCtor = WebSocketCtor;
  }

  get isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WS_OPEN && this.authenticated;
  }

  connect(port: number, token: string): void {
    this.disconnect();
    this.intentionalClose = false;
    this.lastPort = port;
    this.lastToken = token;
    this.reconnectAttempts = 0;
    this._openSocket(port, token);
  }

  private _openSocket(port: number, token: string): void {
    const url = `ws://127.0.0.1:${port}`;
    const ws = new this.WebSocketCtor(url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.authenticated = false;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
    };

    ws.onmessage = (ev: MessageEvent) => {
      if (typeof ev.data !== 'string') return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(ev.data) as Record<string, unknown>;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'auth_ok':
          this.authenticated = true;
          this.reconnectAttempts = 0;
          this._startHeartbeat();
          this.callbacks.onAuthOk?.({
            providers: Array.isArray(msg.providers) ? (msg.providers as string[]) : [],
            ffmpegAvailable: Boolean(msg.ffmpegAvailable),
            encoders: Array.isArray(msg.encoders) ? (msg.encoders as string[]) : [],
          });
          break;
        case 'devices':
          this.callbacks.onDevices?.({
            inputs: (msg.inputs as AudioDeviceInfo[]) ?? [],
            outputs: (msg.outputs as AudioDeviceInfo[]) ?? [],
            drivers: msg.drivers as DriverProbeResult,
          });
          break;
        case 'telemetry':
          this.callbacks.onTelemetry?.(msg as unknown as TelemetrySnapshot);
          break;
        case 'onnx_status':
          this.callbacks.onOnnxStatus?.(msg as unknown as OnnxStatusSnapshot);
          break;
        case 'onnx_error':
          this.callbacks.onOnnxError?.(msg as unknown as OnnxErrorEvent);
          break;
        case 'device_disconnected':
          this.callbacks.onDeviceDisconnected?.(msg as unknown as DeviceDisconnectedEvent);
          break;
        case 'broadcast_error':
          this.callbacks.onBroadcastError?.(msg as unknown as BroadcastErrorEvent);
          break;
        default:
          break;
      }
    };

    ws.onclose = (ev: CloseEvent) => {
      this._stopHeartbeat();
      this.authenticated = false;
      if (this.ws === ws) this.ws = null;
      this.callbacks.onClose?.(ev.code);
      if (
        !this.intentionalClose &&
        ev.code !== 4001 &&
        this.reconnectAttempts < SidecarClient.RECONNECT_BACKOFF_MS.length &&
        this.lastPort > 0 &&
        this.lastToken
      ) {
        const delay = SidecarClient.RECONNECT_BACKOFF_MS[this.reconnectAttempts++];
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (!this.intentionalClose && !this.ws) {
            this._openSocket(this.lastPort, this.lastToken);
          }
        }, delay);
      }
    };

    ws.onerror = () => {
      // onclose fires immediately after onerror
    };
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this._stopHeartbeat();
    this.authenticated = false;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onclose = null;
      ws.onerror = null;
      try {
        ws.close();
      } catch {
        // ignore close errors
      }
    }
  }

  private _startHeartbeat(): void {
    this._stopHeartbeat();
    this.pingTimer = setInterval(() => {
      this._sendJson({ type: 'ping', ts: Date.now() });
    }, HEARTBEAT_INTERVAL_MS);
  }

  private _stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private _sendJson(payload: Record<string, unknown>): boolean {
    if (!this.isConnected || !this.ws) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  requestDevices(): boolean {
    return this._sendJson({ type: 'get_devices' });
  }

  sendAudioConfig(payload: AudioConfigPayload): boolean {
    return this._sendJson({ type: 'audio_config', ...payload });
  }

  setMute(muted: boolean): boolean {
    return this._sendJson({ type: 'set_mute', muted });
  }

  sendVirtualCamConfig(payload: VirtualCamConfigPayload): boolean {
    return this._sendJson({ type: 'virtual_cam_config', ...payload });
  }

  sendRecordConfig(payload: RecordConfigPayload): boolean {
    return this._sendJson({ type: 'record_config', ...payload });
  }

  stopStream(): boolean {
    return this._sendJson({ type: 'stream_config', action: 'stop' });
  }

  /**
   * Sends an FV01 RGBA frame to the sidecar, dropping immediately if the WS buffer is backed up.
   */
  sendVideoFrame(width: number, height: number, rgba: Uint8Array): boolean {
    if (!this.isConnected || !this.ws) return false;
    if (this.ws.bufferedAmount > 0) {
      this.localDroppedFrames += 1;
      return false;
    }
    const packet = encodeFv01Frame(width, height, rgba);
    this.ws.send(packet);
    return true;
  }
}
