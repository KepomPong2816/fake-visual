import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { MAX_BACKDROP_IMAGE_BYTES, MAX_VRM_BYTES } from '../constants/presets';

export const GLB_MAGIC = 0x46546c67; // "glTF" little-endian
export const MIN_GLB_BYTES = 12;

export { MAX_VRM_BYTES, MAX_BACKDROP_IMAGE_BYTES };

export interface FileValidationResult {
  ok: boolean;
  errorKey?: string;
  reason?: string;
}

export function validateVrmFile(fileName: string, bytes: Uint8Array): FileValidationResult {
  if (!fileName.toLowerCase().endsWith('.vrm')) {
    return {
      ok: false,
      errorKey: 'errors.invalidVrmExtension',
      reason: 'File must have a .vrm extension.',
    };
  }
  if (bytes.byteLength <= MIN_GLB_BYTES || bytes.byteLength > MAX_VRM_BYTES) {
    return {
      ok: false,
      errorKey: 'errors.invalidVrmSize',
      reason: 'VRM file must be between 13 bytes and 100 MB.',
    };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC) {
    return {
      ok: false,
      errorKey: 'errors.invalidVrmMagic',
      reason: 'Invalid GLB/VRM header magic.',
    };
  }
  return { ok: true };
}

export function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.byteLength < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // WEBP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function validateBackdropImage(
  fileName: string,
  bytes: Uint8Array,
): FileValidationResult & { mimeType?: string } {
  const lower = fileName.toLowerCase();
  if (
    !lower.endsWith('.png') &&
    !lower.endsWith('.jpg') &&
    !lower.endsWith('.jpeg') &&
    !lower.endsWith('.webp')
  ) {
    return {
      ok: false,
      errorKey: 'errors.invalidImageExtension',
      reason: 'Image must be .png, .jpg, .jpeg, or .webp.',
    };
  }
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BACKDROP_IMAGE_BYTES) {
    return {
      ok: false,
      errorKey: 'errors.invalidImageSize',
      reason: 'Image must be 20 MB or smaller.',
    };
  }
  const mimeType = detectImageMime(bytes);
  if (!mimeType) {
    return {
      ok: false,
      errorKey: 'errors.invalidImageMagic',
      reason: 'Invalid image header bytes.',
    };
  }
  return { ok: true, mimeType };
}

/**
 * Parses a VRM 0.x or 1.0 binary buffer via GLTFLoader + VRMLoaderPlugin.
 * Works in both Electron Renderer and Node/Vitest (uses loader.parse directly).
 */
export async function loadVrmFromBuffer(
  buffer: ArrayBuffer,
  fileName = 'avatar.vrm',
): Promise<VRM> {
  const bytes = new Uint8Array(buffer);
  const check = validateVrmFile(fileName, bytes);
  if (!check.ok) {
    throw new Error(check.reason ?? 'Invalid VRM file');
  }

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  // Ensure the buffer belongs to the active JS realm (fixes Node/jsdom cross-realm instanceof ArrayBuffer)
  const realmBuffer =
    buffer instanceof ArrayBuffer ? buffer : new Uint8Array(bytes).buffer;

  const gltf = await new Promise<{ userData: Record<string, unknown> }>((resolve, reject) => {
    loader.parse(
      realmBuffer,
      '',
      (result) => resolve(result),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });

  const vrm = gltf.userData.vrm as VRM | undefined;
  if (!vrm) {
    throw new Error('Parsed glTF does not contain a valid VRM extension.');
  }

  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((obj) => {
    obj.frustumCulled = false;
  });

  return vrm;
}

export async function loadVrmFromUrl(url: string): Promise<VRM> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch VRM from ${url}: HTTP ${res.status}`);
  }
  const buffer = await res.arrayBuffer();
  const cleanName = url.split(/[?#]/)[0] || 'default.vrm';
  const fileName = cleanName.toLowerCase().endsWith('.vrm') ? cleanName : `${cleanName}.vrm`;
  return loadVrmFromBuffer(buffer, fileName);
}

export function disposeVrm(vrm: VRM | null): void {
  if (!vrm) return;
  try {
    VRMUtils.deepDispose(vrm.scene);
  } catch {
    // Ignore dispose errors on already-cleaned scenes
  }
}
