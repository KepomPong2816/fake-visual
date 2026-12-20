import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GLB_MAGIC,
  MAX_VRM_BYTES,
  loadVrmFromBuffer,
  validateBackdropImage,
  validateVrmFile,
} from '../avatar/vrmLoader';

const REQUIRED_BONES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'rightUpperLeg',
  'rightLowerLeg',
] as const;

const REQUIRED_EXPRESSIONS = [
  'aa',
  'ih',
  'ou',
  'ee',
  'oh',
  'blinkLeft',
  'blinkRight',
  'happy',
  'angry',
  'sad',
  'surprised',
] as const;

describe('vrmLoader', () => {
  it('rejects bad extensions, invalid sizes, and bad GLB magic', () => {
    const validMagic = new Uint8Array(64);
    new DataView(validMagic.buffer).setUint32(0, GLB_MAGIC, true);

    expect(validateVrmFile('model.glb', validMagic).ok).toBe(false);
    expect(validateVrmFile('tiny.vrm', new Uint8Array(12)).ok).toBe(false);
    expect(validateVrmFile('badmagic.vrm', new Uint8Array(64)).ok).toBe(false);

    const fakeHuge = new Uint8Array(MAX_VRM_BYTES + 1);
    new DataView(fakeHuge.buffer).setUint32(0, GLB_MAGIC, true);
    expect(validateVrmFile('huge.vrm', fakeHuge).ok).toBe(false);

    expect(validateVrmFile('Avatar.VRM', validMagic).ok).toBe(true);
  });

  it('validates backdrop image extensions and magic bytes', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(validateBackdropImage('bg.png', png)).toEqual({ ok: true, mimeType: 'image/png' });
    expect(validateBackdropImage('bg.exe', png).ok).toBe(false);
    expect(validateBackdropImage('bg.png', new Uint8Array(16)).ok).toBe(false);
  });

  it('loads the generated default.vrm via @pixiv/three-vrm VRMLoaderPlugin', async () => {
    const vrmPath = resolve(process.cwd(), 'public', 'models', 'default.vrm');
    const raw = readFileSync(vrmPath);
    const arrayBuffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);

    const vrm = await loadVrmFromBuffer(arrayBuffer, 'default.vrm');
    expect(vrm.humanoid).toBeDefined();
    expect(vrm.expressionManager).toBeDefined();

    for (const bone of REQUIRED_BONES) {
      expect(vrm.humanoid.getNormalizedBoneNode(bone), `missing bone ${bone}`).not.toBeNull();
    }
    for (const expr of REQUIRED_EXPRESSIONS) {
      expect(
        vrm.expressionManager?.getExpression(expr),
        `missing expression ${expr}`,
      ).not.toBeNull();
    }
  });
});
