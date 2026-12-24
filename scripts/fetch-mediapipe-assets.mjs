#!/usr/bin/env node
/**
 * Bundles MediaPipe Face Landmarker assets for 100% offline use (ADR-07):
 *   - public/mediapipe/wasm/*               (copied from node_modules/@mediapipe/tasks-vision/wasm)
 *   - public/mediapipe/face_landmarker.task (downloaded once from Google's official model bucket)
 *
 * Idempotent: skips the model download when a valid file already exists.
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WASM_SRC = resolve(ROOT, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const OUT_DIR = resolve(ROOT, 'public', 'mediapipe');
const WASM_OUT = join(OUT_DIR, 'wasm');
const MODEL_OUT = join(OUT_DIR, 'face_landmarker.task');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const EXPECTED_MODEL_SHA256 =
  '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';
const MIN_MODEL_BYTES = 3_000_000;

function log(msg) {
  console.log(`[fetch-mediapipe-assets] ${msg}`);
}

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function copyWasm() {
  if (!existsSync(WASM_SRC)) {
    throw new Error(`Missing ${WASM_SRC}. Run "npm install" first.`);
  }
  rmSync(WASM_OUT, { recursive: true, force: true });
  mkdirSync(WASM_OUT, { recursive: true });
  cpSync(WASM_SRC, WASM_OUT, { recursive: true });
  const files = readdirSync(WASM_OUT);
  if (!files.some((f) => f.endsWith('.wasm'))) throw new Error('No .wasm files were copied.');
  log(`WASM bundled (${files.length} files) -> ${WASM_OUT}`);
}

async function fetchModel() {
  if (existsSync(MODEL_OUT) && statSync(MODEL_OUT).size >= MIN_MODEL_BYTES) {
    const existingSha = sha256Buffer(readFileSync(MODEL_OUT));
    if (existingSha === EXPECTED_MODEL_SHA256) {
      log(`Model verified (${statSync(MODEL_OUT).size} bytes, sha256 ${existingSha.slice(0, 12)}...), skipping download.`);
      return;
    }
    log(`Cached model SHA-256 mismatch (${existingSha.slice(0, 12)}...), re-downloading.`);
  }
  log(`Downloading face_landmarker.task ...`);
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < MIN_MODEL_BYTES) throw new Error(`Model too small (${buf.length} bytes).`);
  const sha = sha256Buffer(buf);
  if (sha !== EXPECTED_MODEL_SHA256) {
    throw new Error(`Model SHA-256 mismatch! expected=${EXPECTED_MODEL_SHA256} actual=${sha}`);
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const tmp = `${MODEL_OUT}.tmp`;
  try {
    writeFileSync(tmp, buf);
    renameSync(tmp, MODEL_OUT);
  } finally {
    if (existsSync(tmp)) {
      rmSync(tmp, { force: true });
    }
  }
  log(`Model saved (${buf.length} bytes, sha256 ${sha}) -> ${MODEL_OUT}`);
}

try {
  copyWasm();
  await fetchModel();
} catch (err) {
  console.error(`[fetch-mediapipe-assets] FAILED: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}
