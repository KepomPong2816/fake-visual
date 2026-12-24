import fs from 'node:fs';
import path from 'node:path';

export type LogLevel = 'info' | 'warn' | 'error' | 'fatal';
export type LogSource = 'main' | 'renderer' | 'sidecar' | 'updater';

export interface ErrorLoggerOptions {
  maxFileBytes?: number;
}

export interface SessionMeta {
  version: string;
  platform: string;
  arch: string;
  electron: string;
  node: string;
}

const DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const EXPORT_TAIL_BYTES = 200 * 1024; // 200 KB per log file

function readTailUtf8(filePath: string, maxBytes: number): string {
  try {
    if (!fs.existsSync(filePath)) return '';
    const stat = fs.statSync(filePath);
    if (stat.size === 0) return '';
    const start = Math.max(0, stat.size - maxBytes);
    const length = stat.size - start;
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(length);
      const bytesRead = fs.readSync(fd, buf, 0, length, start);
      const text = buf.subarray(0, bytesRead).toString('utf8');
      if (start > 0) {
        const firstNewline = text.indexOf('\n');
        return firstNewline >= 0 ? text.slice(firstNewline + 1) : text;
      }
      return text;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
}

export class ErrorLogger {
  private readonly logsDir: string;
  private readonly appLogPath: string;
  private readonly errorLogPath: string;
  private readonly maxFileBytes: number;
  private readonly secrets = new Set<string>();

  constructor(userDataDir: string, opts?: ErrorLoggerOptions) {
    this.logsDir = path.join(userDataDir, 'logs');
    this.appLogPath = path.join(this.logsDir, 'app.log');
    this.errorLogPath = path.join(this.logsDir, 'error.log');
    this.maxFileBytes = opts?.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  }

  registerSecret(secret: unknown): void {
    if (typeof secret !== 'string') return;
    const trimmed = secret.trim();
    if (trimmed.length >= 6) {
      this.secrets.add(trimmed);
    }
  }

  redact(text: string): string {
    let out = text;
    for (const secret of this.secrets) {
      out = out.split(secret).join('***REDACTED***');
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

  getLogDir(): string {
    try {
      fs.mkdirSync(this.logsDir, { recursive: true });
    } catch {
      // ignore mkdir failures; callers handle unavailable directory gracefully
    }
    return this.logsDir;
  }

  getAppLogPath(): string {
    return this.appLogPath;
  }

  getErrorLogPath(): string {
    return this.errorLogPath;
  }

  private rotateIfNeeded(filePath: string): void {
    if (!fs.existsSync(filePath)) return;
    const stat = fs.statSync(filePath);
    if (stat.size < this.maxFileBytes) return;
    const backupPath = `${filePath}.1`;
    if (fs.existsSync(backupPath)) {
      fs.rmSync(backupPath, { force: true });
    }
    fs.renameSync(filePath, backupPath);
  }

  private appendLine(filePath: string, line: string): void {
    try {
      fs.mkdirSync(this.logsDir, { recursive: true });
      this.rotateIfNeeded(filePath);
      fs.appendFileSync(filePath, `${line}\n`, 'utf8');
    } catch {
      // logging must never crash the application
    }
  }

  log(level: LogLevel, source: LogSource, message: string, detail?: string): string {
    const ts = new Date().toISOString();
    const safeMessage = this.redact(String(message)).trim();
    const header = `[${ts}] [${level.toUpperCase()}] [${source}] ${safeMessage}`;
    let entry = header;
    if (detail && detail.trim()) {
      const safeDetail = this.redact(String(detail))
        .trim()
        .split(/\r?\n/)
        .map((line) => `  ${line}`)
        .join('\n');
      entry = `${header}\n${safeDetail}`;
    }

    this.appendLine(this.appLogPath, entry);
    if (level === 'error' || level === 'fatal') {
      this.appendLine(this.errorLogPath, entry);
    }
    return entry;
  }

  logSessionHeader(meta: SessionMeta): string {
    const summary = `--- Session start v${meta.version} | ${meta.platform}-${meta.arch} | Electron ${meta.electron} | Node ${meta.node} ---`;
    return this.log('info', 'main', summary);
  }

  exportDiagnosticBundle(
    destPath: string,
    recentSidecarLogs: string[],
    meta: Record<string, string> = {},
  ): void {
    const lines: string[] = [];
    lines.push('=== Fake Visual Studio Diagnostic Error Report ===');
    lines.push(`Generated: ${new Date().toISOString()}`);
    for (const [key, value] of Object.entries(meta)) {
      lines.push(`${key}: ${this.redact(value)}`);
    }
    lines.push('');

    lines.push('--- error.log (tail) ---');
    const errorTail = readTailUtf8(this.errorLogPath, EXPORT_TAIL_BYTES);
    lines.push(errorTail ? this.redact(errorTail).trimEnd() : '(empty)');
    lines.push('');

    lines.push('--- app.log (tail) ---');
    const appTail = readTailUtf8(this.appLogPath, EXPORT_TAIL_BYTES);
    lines.push(appTail ? this.redact(appTail).trimEnd() : '(empty)');
    lines.push('');

    lines.push('--- recent sidecar ring buffer ---');
    if (recentSidecarLogs.length === 0) {
      lines.push('(empty)');
    } else {
      for (const entry of recentSidecarLogs) {
        lines.push(this.redact(entry));
      }
    }
    lines.push('');

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, lines.join('\n'), 'utf8');
  }
}
