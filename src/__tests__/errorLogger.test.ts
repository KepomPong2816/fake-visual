import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ErrorLogger } from '../../electron/errorLogger';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-errlog-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ErrorLogger', () => {
  it('writes info only to app.log and error/fatal to both app.log and error.log', () => {
    const dir = makeTempDir();
    const logger = new ErrorLogger(dir);

    logger.log('info', 'main', 'Startup ok');
    logger.log('error', 'sidecar', 'Audio stream failed', 'stack line 1');
    logger.log('fatal', 'renderer', 'Crash detected');

    const appLog = fs.readFileSync(logger.getAppLogPath(), 'utf8');
    const errLog = fs.readFileSync(logger.getErrorLogPath(), 'utf8');

    expect(appLog).toContain('Startup ok');
    expect(appLog).toContain('Audio stream failed');
    expect(appLog).toContain('Crash detected');

    expect(errLog).not.toContain('Startup ok');
    expect(errLog).toContain('[ERROR] [sidecar] Audio stream failed');
    expect(errLog).toContain('  stack line 1');
    expect(errLog).toContain('[FATAL] [renderer] Crash detected');
  });

  it('redacts registered secrets, RTMP URL stream keys, and JSON tokens', () => {
    const dir = makeTempDir();
    const logger = new ErrorLogger(dir);
    logger.registerSecret('my_super_secret_key_99');

    logger.log(
      'error',
      'sidecar',
      'Failed push rtmps://a.rtmps.youtube.com/live2/yt_live_abc123 key=my_super_secret_key_99 {"token":"tok_xyz","streamKey":"sk_456"}',
    );

    const errLog = fs.readFileSync(logger.getErrorLogPath(), 'utf8');
    expect(errLog).not.toContain('my_super_secret_key_99');
    expect(errLog).not.toContain('yt_live_abc123');
    expect(errLog).not.toContain('tok_xyz');
    expect(errLog).not.toContain('sk_456');
    expect(errLog).toContain('rtmps://a.rtmps.youtube.com/live2/***REDACTED***');
    expect(errLog).toContain('"token":"***REDACTED***"');
    expect(errLog).toContain('"streamKey":"***REDACTED***"');
  });

  it('redacts userinfo credentials, stream_key, and query secrets and ignores short/non-string secrets', () => {
    const dir = makeTempDir();
    const logger = new ErrorLogger(dir);
    logger.registerSecret('ab'); // too short, must not corrupt normal text
    logger.registerSecret(12345 as unknown); // non-string ignored

    logger.log(
      'error',
      'sidecar',
      'about rtmp://alice:hunter2@ingest.example/app?key=querySecret99 {"stream_key":"sk_snake_1"}',
    );
    const errLog = fs.readFileSync(logger.getErrorLogPath(), 'utf8');
    expect(errLog).toContain('about');
    expect(errLog).not.toContain('alice:hunter2');
    expect(errLog).not.toContain('querySecret99');
    expect(errLog).not.toContain('sk_snake_1');
    expect(errLog).toContain('rtmp://***REDACTED***@');
    expect(errLog).toContain('?key=***REDACTED***');
    expect(errLog).toContain('"stream_key":"***REDACTED***"');
  });

  it('rotates log file to .1 when exceeding maxFileBytes', () => {
    const dir = makeTempDir();
    const logger = new ErrorLogger(dir, { maxFileBytes: 120 });

    for (let i = 0; i < 6; i++) {
      logger.log('error', 'main', `entry-${i}-${'x'.repeat(40)}`);
    }

    const rotatedPath = `${logger.getErrorLogPath()}.1`;
    expect(fs.existsSync(rotatedPath)).toBe(true);
    expect(fs.existsSync(logger.getErrorLogPath())).toBe(true);
    const current = fs.readFileSync(logger.getErrorLogPath(), 'utf8');
    expect(current).toContain('entry-5-');
  });

  it('exports a combined redacted diagnostic report bundle', () => {
    const dir = makeTempDir();
    const logger = new ErrorLogger(dir);
    logger.registerSecret('secret_export_1');
    logger.log('error', 'renderer', 'UI crash with secret_export_1');

    const outFile = path.join(dir, 'report.log');
    logger.exportDiagnosticBundle(outFile, ['[sidecar] ring line secret_export_1'], {
      AppVersion: '1.0.0',
    });

    const report = fs.readFileSync(outFile, 'utf8');
    expect(report).toContain('=== Fake Visual Studio Diagnostic Error Report ===');
    expect(report).toContain('AppVersion: 1.0.0');
    expect(report).toContain('UI crash with ***REDACTED***');
    expect(report).toContain('[sidecar] ring line ***REDACTED***');
    expect(report).not.toContain('secret_export_1');
  });
});
