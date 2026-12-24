import { describe, expect, it, vi } from 'vitest';
import { sanitizeSettings } from '../services/bridge';
import { SidecarClient, type WebSocketLike } from '../services/sidecarClient';

describe('Batch 3B frontend core regressions', () => {
  it('deep-sanitizes partial scenes, invalid vcam resolution, and orphaned scene IDs (BUG-38)', () => {
    const sanitized = sanitizeSettings({
      activeSceneId: 'non_existent',
      virtualCam: { resolution: '4k60' as unknown as '720p30', mirrorOutput: false },
      scenes: [
        { id: 's1', name: 'Partial Only' } as unknown as ReturnType<typeof sanitizeSettings>['scenes'][0],
      ],
    });

    expect(sanitized.virtualCam.resolution).toBe('720p30');
    expect(sanitized.activeSceneId).toBe('s1');
    expect(sanitized.studioMode.previewSceneId).toBe('s1');
    expect(sanitized.studioMode.programSceneId).toBe('s1');
    expect(sanitized.scenes[0].lighting.key.color).toBe('#FFFFFF');
    expect(sanitized.scenes[0].framing.preset).toBe('bust');
    expect(sanitized.audio.monitorEnabled).toBe(false);
  });

  it('schedules bounded reconnect on unexpected close and cancels on disconnect (BUG-30)', () => {
    vi.useFakeTimers();
    const sockets: MockWs[] = [];

    class MockWs implements WebSocketLike {
      readonly readyState = 1;
      readonly bufferedAmount = 0;
      binaryType: BinaryType = 'arraybuffer';
      onopen: ((ev: Event) => void) | null = null;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onclose: ((ev: CloseEvent) => void) | null = null;
      onerror: ((ev: Event) => void) | null = null;
      send = vi.fn();
      close = vi.fn();
      constructor() {
        sockets.push(this);
      }
    }

    const client = new SidecarClient({}, MockWs as unknown as new (url: string) => WebSocketLike);
    client.connect(9999, 'tok');
    expect(sockets.length).toBe(1);

    // Unexpected 1006 close before auth_ok must schedule a reconnect
    sockets[0].onclose?.({ code: 1006 } as CloseEvent);
    vi.advanceTimersByTime(600);
    expect(sockets.length).toBe(2);

    // Intentional disconnect cancels further retries
    client.disconnect();
    vi.advanceTimersByTime(10000);
    expect(sockets.length).toBe(2);
    vi.useRealTimers();
  });
});
