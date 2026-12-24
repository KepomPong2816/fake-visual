#!/usr/bin/env node
/**
 * Fetches and SHA-256 verifies a pinned static GPL FFmpeg binary (ADR-37)
 * from BtbN/FFmpeg-Builds into resources/bin/ffmpeg.exe.
 *
 * Usage:
 *   node scripts/fetch-ffmpeg.mjs              # auto-detects host arch (x64 / arm64)
 *   node scripts/fetch-ffmpeg.mjs --arch x64   # force x64
 *   node scripts/fetch-ffmpeg.mjs --arch arm64 # force arm64
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BIN_DIR = resolve(ROOT, 'resources', 'bin');
const CACHE_DIR = resolve(ROOT, '.cache');
const FFMPEG_EXE = join(BIN_DIR, 'ffmpeg.exe');
const STAMP_FILE = join(BIN_DIR, '.ffmpeg-sha256');

const PINNED_BUILDS = {
  x64: {
    tag: 'autobuild-2026-12-18-12-47',
    file: 'ffmpeg-n8.1.4-43-gfc652537fd-win64-gpl-8.1.zip',
    url: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-12-18-12-47/ffmpeg-n8.1.4-43-gfc652537fd-win64-gpl-8.1.zip',
    sha256: 'f7127b252fbcc3459b98633a28f674afd6ba5501ce30e16e3cedb47890dabc30',
  },
  arm64: {
    tag: 'autobuild-2026-12-18-12-47',
    file: 'ffmpeg-n8.1.4-43-gfc652537fd-winarm64-gpl-8.1.zip',
    url: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-12-18-12-47/ffmpeg-n8.1.4-43-gfc652537fd-winarm64-gpl-8.1.zip',
    sha256: 'd4625601ed67b10d149ed6bb86d82d6ceb616d27ae2830fd6af3e952222d9e83',
  },
};

function log(msg) {
  console.log(`[fetch-ffmpeg] ${msg}`);
}

function parseArch() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--arch');
  const raw = idx >= 0 && args[idx + 1] ? args[idx + 1] : args.find((a) => a.startsWith('--arch='))?.slice(7);
  const arch = (raw || (process.arch === 'arm64' ? 'arm64' : 'x64')).toLowerCase();
  if (arch !== 'x64' && arch !== 'arm64') {
    throw new Error(`Unsupported arch "${arch}". Expected "x64" or "arm64".`);
  }
  return arch;
}

function sha256File(filePath) {
  const buf = readFileSync(filePath);
  return createHash('sha256').update(buf).digest('hex');
}

function verifyPeMachine(filePath, expectedArch) {
  const buf = readFileSync(filePath);
  if (buf.length < 0x40 || buf[0] !== 0x4d || buf[1] !== 0x5a) {
    throw new Error(`Invalid PE header in ${filePath}`);
  }
  const peOffset = buf.readUInt32LE(0x3c);
  if (peOffset + 6 > buf.length || buf.readUInt32LE(peOffset) !== 0x00004550) {
    throw new Error(`Missing PE signature in ${filePath}`);
  }
  const machine = buf.readUInt16LE(peOffset + 4);
  const expected = expectedArch === 'arm64' ? 0xaa64 : 0x8664;
  if (machine !== expected) {
    throw new Error(
      `PE machine mismatch in ${filePath}: expected 0x${expected.toString(16)} (${expectedArch}), got 0x${machine.toString(16)}`,
    );
  }
}

function isAlreadyProvisioned(spec, arch) {
  if (!existsSync(FFMPEG_EXE) || !existsSync(STAMP_FILE)) return false;
  const parts = readFileSync(STAMP_FILE, 'utf8').trim().split(/\s+/);
  if (parts[0] !== spec.sha256 || parts[1] !== spec.file) return false;
  if (parts[2]) {
    try {
      return sha256File(FFMPEG_EXE) === parts[2];
    } catch {
      return false;
    }
  }
  try {
    verifyPeMachine(FFMPEG_EXE, arch);
    return true;
  } catch {
    return false;
  }
}

async function downloadAndHash(url, destPath) {
  mkdirSync(dirname(destPath), { recursive: true });
  log(`Downloading ${url} ...`);
  const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'fake-visual-studio' } });
  if (!res.ok || !res.body) {
    throw new Error(`Download failed: HTTP ${res.status} ${res.statusText}`);
  }
  const hash = createHash('sha256');
  const fileStream = createWriteStream(destPath);
  const totalBytes = Number(res.headers.get('content-length') || '0');
  let downloaded = 0;
  let lastLoggedPct = -1;

  try {
    const reader = Readable.fromWeb(res.body);
    for await (const chunk of reader) {
      hash.update(chunk);
      downloaded += chunk.length;
      if (!fileStream.write(chunk)) {
        await new Promise((resWrite) => fileStream.once('drain', resWrite));
      }
      if (totalBytes > 0) {
        const pct = Math.floor((downloaded / totalBytes) * 100);
        if (pct >= lastLoggedPct + 20 || pct === 100) {
          lastLoggedPct = pct;
          log(`Progress: ${pct}% (${(downloaded / (1024 * 1024)).toFixed(1)} MB)`);
        }
      }
    }
    await new Promise((resEnd, rejEnd) => {
      fileStream.end((err) => (err ? rejEnd(err) : resEnd()));
    });
  } catch (err) {
    await new Promise((resClose) => {
      fileStream.once('close', resClose);
      fileStream.destroy();
    });
    try {
      if (existsSync(destPath)) unlinkSync(destPath);
    } catch {
      // ignore cleanup error so original network error surfaces
    }
    throw err;
  }

  return hash.digest('hex');
}

function extractFfmpegExe(zipPath, outExe) {
  mkdirSync(dirname(outExe), { recursive: true });
  if (process.platform === 'win32') {
    const psScript = [
      'Add-Type -AssemblyName System.IO.Compression.FileSystem',
      `$zip = [System.IO.Compression.ZipFile]::OpenRead('${zipPath.replace(/'/g, "''")}')`,
      'try {',
      "  $entry = $zip.Entries | Where-Object { $_.FullName -match '(^|/)bin/ffmpeg\\.exe$' } | Select-Object -First 1",
      "  if (-not $entry) { throw 'ffmpeg.exe not found inside archive' }",
      `  [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, '${outExe.replace(/'/g, "''")}', $true)`,
      '} finally { $zip.Dispose() }',
    ].join('; ');
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { stdio: 'inherit' });
  } else {
    throw new Error('fetch-ffmpeg.mjs currently supports Windows archive extraction via PowerShell.');
  }
}

async function main() {
  const arch = parseArch();
  const spec = PINNED_BUILDS[arch];
  log(`Target arch: ${arch} (${spec.tag})`);

  if (isAlreadyProvisioned(spec, arch)) {
    log(`ffmpeg.exe already matches pinned SHA-256 (${spec.sha256.slice(0, 12)}...), skipping.`);
    return;
  }

  mkdirSync(CACHE_DIR, { recursive: true });
  const zipPath = join(CACHE_DIR, `ffmpeg-${arch}.zip`);

  const digest = await downloadAndHash(spec.url, zipPath);
  if (digest !== spec.sha256) {
    if (existsSync(zipPath)) rmSync(zipPath, { force: true });
    throw new Error(`SHA-256 mismatch! expected=${spec.sha256} actual=${digest}`);
  }
  log(`SHA-256 verified: ${digest}`);

  log(`Extracting bin/ffmpeg.exe -> ${FFMPEG_EXE}`);
  extractFfmpegExe(zipPath, FFMPEG_EXE);
  if (existsSync(zipPath)) rmSync(zipPath, { force: true });

  verifyPeMachine(FFMPEG_EXE, arch);
  const canExecuteOnHost = arch === 'x64' || process.arch === 'arm64';
  if (canExecuteOnHost) {
    const versionOut = execFileSync(FFMPEG_EXE, ['-version'], { encoding: 'utf8' }).split(/\r?\n/)[0];
    log(`Verified executable: ${versionOut}`);
  } else {
    log(`Cross-arch PE header verified for ${arch} (skipping host execution on ${process.arch}).`);
  }

  const exeSha = sha256File(FFMPEG_EXE);
  writeFileSync(STAMP_FILE, `${spec.sha256} ${spec.file} ${exeSha}\n`, 'utf8');
}

main().catch((err) => {
  console.error(`[fetch-ffmpeg] FAILED: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
