import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HEARTBEAT_INTERVAL_MS,
  SidecarClient,
  encodeFv01Frame,
  type WebSocketLike,
} from '../services/sidecarClient';

class FakeWebSocket implements WebSocketLike {
  static lastInstance: FakeWebSocket | null = null;
  url: string;
  readyState = 0;
  bufferedAmount = 0;
  binaryType: BinaryType = 'arraybuffer';
  sent: Array<string | ArrayBufferLike | Uint8Array> = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.lastInstance = this;
  }

  triggerOpen() {
    this.readyState = 1;
    this.onopen?.(new Event('open'));
  }

  triggerMessage(data: unknown) {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(data) }));
  }

  triggerClose(code = 1000) {
    this.readyState = 3;
    this.onclose?.(new CloseEvent('close', { code }));
  }

  send(data: string | ArrayBufferLike | Uint8Array) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
  }
}

describe('SidecarClient & FV01', () => {
  afterEach(() => {
    vi.useRealTimers();
    FakeWebSocket.lastInstance = null;
  });

  it('encodes FV01 binary frames with 8-byte header and RGBA payload', () => {
    const rgba = new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255]);
    const pkt = encodeFv01Frame(2, 2, rgba);
    expect(pkt.byteLength).toBe(8 + 16);
    expect(String.fromCharCode(pkt[0], pkt[1], pkt[2], pkt[3])).toBe('FV01');
    const dv = new DataView(pkt.buffer);
    expect(dv.getUint16(4, true)).toBe(2);
    expect(dv.getUint16(6, true)).toBe(2);
    expect(Array.from(pkt.slice(8))).toEqual(Array.from(rgba));
  });

  it('sends auth first without token in URL and starts 1.5s ping heartbeat after auth_ok', () => {
    vi.useFakeTimers();
    const onAuthOk = vi.fn();
    const client = new SidecarClient({ onAuthOk }, FakeWebSocket);

    client.connect(54321, 'super-secret-token');
    const ws = FakeWebSocket.lastInstance!;
    expect(ws.url).toBe('ws://127.0.0.1:54321');
    expect(ws.url).not.toContain('super-secret-token');

    ws.triggerOpen();
    expect(JSON.parse(ws.sent[0] as string)).toEqual({
      type: 'auth',
      token: 'super-secret-token',
    });

    ws.triggerMessage({
      type: 'auth_ok',
      providers: ['DmlExecutionProvider', 'CPUExecutionProvider'],
      ffmpegAvailable: true,
      encoders: ['libx264'],
    });
    expect(onAuthOk).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS * 2 + 10);
    const pings = ws.sent
      .filter((m): m is string => typeof m === 'string')
      .map((s) => JSON.parse(s) as { type: string })
      .filter((m) => m.type === 'ping');
    expect(pings).toHaveLength(2);

    client.disconnect();
  });

  it('drops FV01 frames when bufferedAmount > 0 and sends when clear', () => {
    const client = new SidecarClient({}, FakeWebSocket);
    client.connect(50000, 'tok');
    const ws = FakeWebSocket.lastInstance!;
    ws.triggerOpen();
    ws.triggerMessage({ type: 'auth_ok', providers: [], ffmpegAvailable: false, encoders: [] });

    const rgba = new Uint8Array(2 * 2 * 4);
    ws.bufferedAmount = 1024;
    expect(client.sendVideoFrame(2, 2, rgba)).toBe(false);
    expect(client.localDroppedFrames).toBe(1);

    ws.bufferedAmount = 0;
    expect(client.sendVideoFrame(2, 2, rgba)).toBe(true);
    expect(ws.sent.at(-1)).toBeInstanceOf(Uint8Array);

    client.disconnect();
  });

  it('dispatches telemetry, onnx_error, and device_disconnected events', () => {
    const onTelemetry = vi.fn();
    const onOnnxError = vi.fn();
    const onDeviceDisconnected = vi.fn();
    const client = new SidecarClient(
      { onTelemetry, onOnnxError, onDeviceDisconnected },
      FakeWebSocket,
    );
    client.connect(50001, 'tok');
    const ws = FakeWebSocket.lastInstance!;
    ws.triggerOpen();
    ws.triggerMessage({ type: 'auth_ok', providers: [], ffmpegAvailable: true, encoders: [] });
    ws.triggerMessage({ type: 'telemetry', inputDb: -22, outputDb: -18 });
    ws.triggerMessage({ type: 'onnx_error', code: 'LOAD_FAILED', message: 'bad', muted: true });
    ws.triggerMessage({
      type: 'device_disconnected',
      role: 'input',
      deviceId: 1,
      deviceName: 'Mic',
      reason: 'DEVICE_LOST',
      silenced: true,
    });

    expect(onTelemetry).toHaveBeenCalledTimes(1);
    expect(onOnnxError).toHaveBeenCalledWith({
      type: 'onnx_error',
      code: 'LOAD_FAILED',
      message: 'bad',
      muted: true,
    });
    expect(onDeviceDisconnected).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'input', silenced: true }),
    );
    client.disconnect();
  });
});
