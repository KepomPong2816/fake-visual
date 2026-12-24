import { spawn, execFile, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { SidecarConfigSnapshot, SidecarLifecycleEvent, SidecarStatus } from './types';

const MAX_LOG_LINES = 500;
const READY_TIMEOUT_MS = 30_000;
const MAX_RESTART_ATTEMPTS = 3;
const BACKOFF_MS = [1000, 2000, 4000];

function reserveFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Failed to reserve ephemeral port')));
        return;
      }
      const { port } = addr;
      server.close(() => resolve(port));
    });
  });
}

export interface PythonSidecarCallbacks {
  onLog?: (line: string) => void;
  onStatus?: (ev: SidecarLifecycleEvent) => void;
  onToken?: (token: string) => void;
}

export class PythonSidecarManager {
  private readonly isPackaged: boolean;
  private readonly projectRoot: string;
  private readonly resourcesPath: string;
  private readonly callbacks: PythonSidecarCallbacks;

  private proc: ChildProcess | null = null;
  private port = 0;
  private token = '';
  private status: SidecarStatus = 'stopped';
  private ffmpegAvailable = false;
  private encoders: string[] = [];
  private logs: string[] = [];
  private secrets = new Set<string>();
  private stopping = false;
  private spawnGen = 0;
  private readyTimeout: NodeJS.Timeout | null = null;
  private restartAttempts = 0;
  private restartTimer: NodeJS.Timeout | null = null;

  constructor(opts: {
    isPackaged: boolean;
    projectRoot: string;
    resourcesPath: string;
    callbacks?: PythonSidecarCallbacks;
  }) {
    this.isPackaged = opts.isPackaged;
    this.projectRoot = opts.projectRoot;
    this.resourcesPath = opts.resourcesPath;
    this.callbacks = opts.callbacks ?? {};
  }

  getConfigSnapshot(): SidecarConfigSnapshot {
    return {
      port: this.port,
      token: this.token,
      status: this.status,
      ffmpegAvailable: this.ffmpegAvailable,
      encoders: [...this.encoders],
    };
  }

  getLogs(): string[] {
    return [...this.logs];
  }

  registerSecret(secret: unknown): void {
    if (typeof secret !== 'string') return;
    const trimmed = secret.trim();
    if (trimmed.length >= 6) this.secrets.add(trimmed);
  }

  private redact(text: string): string {
    let out = text;
    if (this.token) {
      out = out.split(this.token).join('***TOKEN***');
    }
    for (const s of this.secrets) {
      out = out.split(s).join('***REDACTED***');
    }
    out = out.replace(/(rtmps?:\/\/)([^:\s/@]+:[^@\s/]+@)/gi, '$1***REDACTED***@');
    out = out.replace(/(rtmps?:\/\/[^\s/]+\/[^\s/]+\/)([^\s"']+)/gi, '$1***REDACTED***');
    out = out.replace(
      /(["'](?:streamKey|stream_key|token)["']\s*:\s*["'])([^"']+)(["'])/gi,
      '$1***REDACTED***$3',
    );
    out = out.replace(
      /([?&](?:key|token|auth|stream_key|sig|secret)=)([^&\s"']+)/gi,
      '$1***REDACTED***',
    );
    return out;
  }

  private pushLog(raw: string): void {
    const clean = this.redact(raw.trim());
    if (!clean) return;
    const entry = `[${new Date().toISOString()}] ${clean}`;
    this.logs.push(entry);
    if (this.logs.length > MAX_LOG_LINES) {
      this.logs.splice(0, this.logs.length - MAX_LOG_LINES);
    }
    this.callbacks.onLog?.(entry);
  }

  private setStatus(status: SidecarStatus, message?: string): void {
    this.status = status;
    this.callbacks.onStatus?.({
      status,
      attempt: this.restartAttempts,
      maxAttempts: MAX_RESTART_ATTEMPTS,
      message,
    });
  }

  private resolveCommand(port: number): { cmd: string; args: string[]; cwd: string } {
    if (this.isPackaged) {
      const exe = path.join(this.resourcesPath, 'engine', 'fake-visual-engine.exe');
      return {
        cmd: exe,
        args: ['--port', String(port), '--parent-pid', String(process.pid)],
        cwd: path.dirname(exe),
      };
    }

    const venvPython = path.join(this.projectRoot, 'engine', '.venv', 'Scripts', 'python.exe');
    const mainPy = path.join(this.projectRoot, 'engine', 'main.py');
    const cmd = fs.existsSync(venvPython) ? venvPython : 'python';
    return {
      cmd,
      args: [mainPy, '--port', String(port), '--parent-pid', String(process.pid)],
      cwd: this.projectRoot,
    };
  }

  private killChildProcess(child: ChildProcess): void {
    const pid = child.pid;
    try {
      if (process.platform === 'win32' && pid) {
        execFile('taskkill', ['/PID', String(pid), '/T', '/F'], () => {});
      } else {
        child.kill('SIGKILL');
      }
    } catch {
      // ignore errors terminating stale child
    }
  }

  async start(): Promise<SidecarConfigSnapshot> {
    this.stopping = false;
    const myGen = ++this.spawnGen;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.readyTimeout) {
      clearTimeout(this.readyTimeout);
      this.readyTimeout = null;
    }
    if (this.proc && this.status === 'running') {
      return this.getConfigSnapshot();
    }
    if (this.proc) {
      const stale = this.proc;
      this.proc = null;
      if (stale.exitCode === null && stale.signalCode === null) {
        this.killChildProcess(stale);
      }
    }

    this.setStatus(this.restartAttempts > 0 ? 'restarting' : 'starting');
    const reservedPort = await reserveFreePort();
    if (this.stopping || myGen !== this.spawnGen) {
      return this.getConfigSnapshot();
    }
    this.port = reservedPort;
    this.token = crypto.randomBytes(32).toString('hex');
    this.callbacks.onToken?.(this.token);

    const { cmd, args, cwd } = this.resolveCommand(this.port);
    this.pushLog(`Spawning sidecar on 127.0.0.1:${this.port} (${path.basename(cmd)})`);

    const child = spawn(cmd, args, {
      cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FAKE_VISUAL_SESSION_TOKEN: this.token },
    });
    this.proc = child;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let stdoutBuf = '';
      let stderrBuf = '';

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          if (this.readyTimeout === timeout) {
            this.readyTimeout = null;
          }
          if (myGen !== this.spawnGen) {
            this.killChildProcess(child);
            resolve();
            return;
          }
          if (this.proc === child) {
            this.proc = null;
          }
          this.killChildProcess(child);
          reject(new Error(`Sidecar ready handshake timed out after ${READY_TIMEOUT_MS}ms`));
        }
      }, READY_TIMEOUT_MS);
      this.readyTimeout = timeout;

      const clearHandshakeTimer = () => {
        clearTimeout(timeout);
        if (this.readyTimeout === timeout) {
          this.readyTimeout = null;
        }
      };

      child.stdout?.on('data', (chunk: Buffer) => {
        if (this.proc !== child) return;
        stdoutBuf += chunk.toString('utf8');
        const lines = stdoutBuf.split(/\r?\n/);
        stdoutBuf = lines.pop() ?? '';
        for (const line of lines) {
          if (!settled) {
            try {
              const parsed = JSON.parse(line) as {
                event?: string;
                port?: number;
                ffmpegAvailable?: boolean;
                encoders?: string[];
              };
              if (parsed.event === 'ready') {
                settled = true;
                clearHandshakeTimer();
                this.port = parsed.port ?? this.port;
                this.ffmpegAvailable = Boolean(parsed.ffmpegAvailable);
                this.encoders = Array.isArray(parsed.encoders) ? parsed.encoders : [];
                this.restartAttempts = 0;
                this.setStatus('running');
                this.pushLog(`Sidecar ready on 127.0.0.1:${this.port} (ffmpeg=${this.ffmpegAvailable})`);
                resolve();
                continue;
              }
            } catch {
              // Non-JSON log line
            }
          }
          this.pushLog(line);
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        if (this.proc !== child) return;
        stderrBuf += chunk.toString('utf8');
        const lines = stderrBuf.split(/\r?\n/);
        stderrBuf = lines.pop() ?? '';
        for (const line of lines) {
          this.pushLog(`[stderr] ${line}`);
        }
      });

      child.on('error', (err) => {
        clearHandshakeTimer();
        if (this.proc !== child) return;
        this.pushLog(`Sidecar spawn error: ${err.message}`);
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      child.on('exit', (code, signal) => {
        clearHandshakeTimer();
        if (this.proc !== child) return;
        if (stderrBuf.trim()) {
          this.pushLog(`[stderr] ${stderrBuf}`);
          stderrBuf = '';
        }
        this.proc = null;
        this.pushLog(`Sidecar exited (code=${code}, signal=${signal})`);
        if (!settled) {
          settled = true;
          reject(new Error(`Sidecar exited prematurely (code=${code})`));
          return;
        }
        if (!this.stopping && myGen === this.spawnGen) {
          this.scheduleAutoRestart(`Unexpected exit (code=${code})`);
        } else {
          this.setStatus('stopped');
        }
      });
    }).catch((err) => {
      if (this.proc === child) {
        this.proc = null;
        this.killChildProcess(child);
      }
      this.pushLog(`Sidecar startup failed: ${err instanceof Error ? err.message : String(err)}`);
      if (!this.stopping && myGen === this.spawnGen) {
        this.scheduleAutoRestart(err instanceof Error ? err.message : String(err));
      } else if (myGen === this.spawnGen) {
        this.setStatus('failed', err instanceof Error ? err.message : String(err));
      }
    });

    return this.getConfigSnapshot();
  }

  private scheduleAutoRestart(reason: string): void {
    if (this.restartAttempts >= MAX_RESTART_ATTEMPTS) {
      this.setStatus('failed', reason);
      return;
    }
    const delay = BACKOFF_MS[Math.min(this.restartAttempts, BACKOFF_MS.length - 1)];
    this.restartAttempts += 1;
    this.setStatus('restarting', `${reason} (retrying in ${delay}ms)`);
    this.restartTimer = setTimeout(() => {
      void this.start();
    }, delay);
  }

  async restart(): Promise<SidecarConfigSnapshot> {
    this.restartAttempts = 0;
    await this.stop();
    return this.start();
  }

  /**
   * Dispatches a privileged control message (e.g. RTMP stream_config with DPAPI-decrypted key)
   * directly from Electron Main to the sidecar over an authenticated role="control" socket.
   */
  async dispatchControlMessage(
    message: Record<string, unknown>,
    secretToRedact?: string,
  ): Promise<{ ok: boolean; error?: string }> {
    if (secretToRedact) this.registerSecret(secretToRedact);
    if (this.status !== 'running' || this.port <= 0 || !this.token) {
      return { ok: false, error: 'Sidecar is not running.' };
    }

    return new Promise((resolve) => {
      let settled = false;
      const done = (res: { ok: boolean; error?: string }) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res);
        }
      };

      const ws = new WebSocket(`ws://127.0.0.1:${this.port}`);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          // ignore
        }
        done({ ok: false, error: 'Control dispatch timed out.' });
      }, 3000);

      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ type: 'auth', token: this.token, role: 'control' }));
      });
      ws.addEventListener('message', (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as {
            type?: string;
            ok?: boolean;
            error?: string;
          };
          if (parsed.type === 'auth_ok') {
            ws.send(JSON.stringify(message));
          } else if (parsed.type === 'control_ack') {
            try {
              ws.close();
            } catch {
              // ignore
            }
            done({ ok: Boolean(parsed.ok), error: parsed.error });
          }
        } catch {
          // ignore
        }
      });
      ws.addEventListener('error', () => {
        done({ ok: false, error: 'Control WebSocket error.' });
      });
      ws.addEventListener('close', () => {
        if (!settled) done({ ok: false, error: 'Control socket closed early.' });
      });
    });
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.spawnGen += 1;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.readyTimeout) {
      clearTimeout(this.readyTimeout);
      this.readyTimeout = null;
    }
    const child = this.proc;
    const wasRunning = this.status === 'running' && this.port > 0 && Boolean(this.token);
    this.proc = null;
    if (!child || child.exitCode !== null || child.signalCode !== null) {
      this.setStatus('stopped');
      return;
    }

    const pid = child.pid;
    if (process.platform === 'win32') {
      // Request graceful shutdown over control WS first so FFmpeg finalizes recordings cleanly,
      // then fall back to taskkill /T /F so no orphaned ffmpeg.exe survives.
      if (wasRunning) {
        const exitedGracefully = new Promise<boolean>((resolve) => {
          const t = setTimeout(() => resolve(false), 1200);
          child.once('exit', () => {
            clearTimeout(t);
            resolve(true);
          });
          void this.dispatchControlMessage({ type: 'shutdown' }).catch(() => {});
        });
        const clean = await exitedGracefully;
        if (clean) {
          this.setStatus('stopped');
          return;
        }
      }
      if (pid && child.exitCode === null && child.signalCode === null) {
        await new Promise<void>((resolve) => {
          execFile('taskkill', ['/PID', String(pid), '/T', '/F'], () => resolve());
        });
      }
      this.setStatus('stopped');
      return;
    }

    await new Promise<void>((resolve) => {
      const killTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve();
      }, 3000);

      child.once('exit', () => {
        clearTimeout(killTimer);
        resolve();
      });

      try {
        child.kill('SIGTERM');
      } catch {
        clearTimeout(killTimer);
        resolve();
      }
    });
    this.setStatus('stopped');
  }
}
