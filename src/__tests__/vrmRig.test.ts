import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { VRM } from '@pixiv/three-vrm';
import { VrmRigController } from '../avatar/vrmRig';

function createMockVrm() {
  const head = new THREE.Object3D();
  const neck = new THREE.Object3D();
  const chest = new THREE.Object3D();
  const expressions = new Map<string, number>();
  const lookAt = { autoUpdate: true, yaw: 0, pitch: 0 };
  const update = vi.fn();

  const vrm = {
    humanoid: {
      getNormalizedBoneNode: (name: string) => {
        if (name === 'head') return head;
        if (name === 'neck') return neck;
        if (name === 'chest') return chest;
        return null;
      },
    },
    expressionManager: {
      setValue: (name: string, val: number) => {
        expressions.set(name, val);
      },
    },
    lookAt,
    update,
  } as unknown as VRM;

  return { vrm, head, neck, chest, expressions, lookAt, update };
}

const NO_CAL = { active: false, pitchRad: 0, yawRad: 0, rollRad: 0 };

describe('VrmRigController', () => {
  it('splits head rotation 70% to head bone and 30% to neck bone', () => {
    const mock = createMockVrm();
    const rig = new VrmRigController(() => 0.5);
    rig.attach(mock.vrm);

    expect(mock.lookAt.autoUpdate).toBe(false);

    for (let i = 0; i < 30; i++) {
      rig.update({
        dt: 1 / 60,
        faceDetected: true,
        rawPose: { pitch: 0.2, yaw: 0.3, roll: -0.1 },
        blendshapes: {},
        inputDb: -70,
        lipSyncMode: 'hybrid',
        mirrorTracking: false,
        lookAtCamera: false,
        calibration: NO_CAL,
        emotionOverride: null,
      });
    }

    expect(mock.head.rotation.x / mock.neck.rotation.x).toBeCloseTo(7 / 3, 4);
    expect(mock.head.rotation.y / mock.neck.rotation.y).toBeCloseTo(7 / 3, 4);
    expect(mock.update).toHaveBeenCalledTimes(30);
  });

  it('damps eye gaze toward (0,0) when Look at Camera is enabled', () => {
    const mock = createMockVrm();
    const rig = new VrmRigController(() => 0.5);
    rig.attach(mock.vrm);

    const gazeShapes = { eyeLookOutLeft: 0.9, eyeLookInRight: 0.9 };
    for (let i = 0; i < 20; i++) {
      rig.update({
        dt: 1 / 60,
        faceDetected: true,
        rawPose: { pitch: 0, yaw: 0, roll: 0 },
        blendshapes: gazeShapes,
        inputDb: -70,
        lipSyncMode: 'hybrid',
        mirrorTracking: false,
        lookAtCamera: false,
        calibration: NO_CAL,
        emotionOverride: null,
      });
    }
    expect(Math.abs(mock.lookAt.yaw)).toBeGreaterThan(10);

    for (let i = 0; i < 40; i++) {
      rig.update({
        dt: 1 / 60,
        faceDetected: true,
        rawPose: { pitch: 0, yaw: 0, roll: 0 },
        blendshapes: gazeShapes,
        inputDb: -70,
        lipSyncMode: 'hybrid',
        mirrorTracking: false,
        lookAtCamera: true,
        calibration: NO_CAL,
        emotionOverride: null,
      });
    }
    expect(Math.abs(mock.lookAt.yaw)).toBeLessThan(0.5);
  });

  it('falls back to audio lip-sync in Hybrid mode when mouth is occluded or face is lost', () => {
    const mock = createMockVrm();
    const rig = new VrmRigController(() => 0.5);
    rig.attach(mock.vrm);

    for (let i = 0; i < 20; i++) {
      rig.update({
        dt: 1 / 60,
        faceDetected: true,
        rawPose: { pitch: 0, yaw: 0, roll: 0 },
        blendshapes: { jawOpen: 0.01 },
        inputDb: -16,
        lipSyncMode: 'hybrid',
        mirrorTracking: false,
        lookAtCamera: false,
        calibration: NO_CAL,
        emotionOverride: null,
      });
    }
    expect(mock.expressions.get('aa') ?? 0).toBeGreaterThan(0.5);
  });

  it('keeps lip-sync and blinks active while emotion override (1-4) is enabled', () => {
    const mock = createMockVrm();
    const rig = new VrmRigController(() => 0.5);
    rig.attach(mock.vrm);

    for (let i = 0; i < 25; i++) {
      rig.update({
        dt: 1 / 60,
        faceDetected: true,
        rawPose: { pitch: 0, yaw: 0, roll: 0 },
        blendshapes: { jawOpen: 0.7, eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 },
        inputDb: -70,
        lipSyncMode: 'hybrid',
        mirrorTracking: false,
        lookAtCamera: false,
        calibration: NO_CAL,
        emotionOverride: 'happy',
      });
    }
    expect(mock.expressions.get('happy') ?? 0).toBeGreaterThan(0.9);
    expect(mock.expressions.get('aa') ?? 0).toBeGreaterThan(0.6);
    expect(mock.expressions.get('blinkLeft') ?? 0).toBeGreaterThan(0.9);
  });

  it('prevents 2x additive blink, uses max() for blink-only fallback, negates lookAt.pitch, and flips VRM 0.x pitch/roll (BUG-33/34/35)', () => {
    // 1. Model with per-eye blinkLeft must zero combined 'blink'
    const mockPerEye = createMockVrm();
    (mockPerEye.vrm.expressionManager as unknown as { getExpression: (n: string) => unknown }).getExpression = (
      name: string,
    ) => (name === 'blinkLeft' || name === 'blinkRight' ? {} : null);
    const rig1 = new VrmRigController(() => 0.5);
    rig1.attach(mockPerEye.vrm);
    for (let i = 0; i < 20; i++) {
      rig1.update({
        dt: 1 / 60,
        faceDetected: true,
        rawPose: { pitch: 0.2, yaw: 0, roll: 0.1 },
        blendshapes: { eyeBlinkLeft: 1.0, eyeBlinkRight: 0.0, eyeLookUpLeft: 0.8, eyeLookUpRight: 0.8 },
        inputDb: -70,
        lipSyncMode: 'hybrid',
        mirrorTracking: false,
        lookAtCamera: false,
        calibration: NO_CAL,
        emotionOverride: null,
      });
    }
    expect(mockPerEye.expressions.get('blink')).toBe(0);
    // BUG-34: looking up must produce NEGATIVE vrm.lookAt.pitch
    expect(mockPerEye.lookAt.pitch).toBeLessThan(-5);

    // 2. Model with blink-only must use Math.max(L, R) on wink
    const mockSingle = createMockVrm();
    (mockSingle.vrm as unknown as { meta: { metaVersion: string } }).meta = { metaVersion: '0' };
    const rig2 = new VrmRigController(() => 0.5);
    rig2.attach(mockSingle.vrm);
    for (let i = 0; i < 20; i++) {
      rig2.update({
        dt: 1 / 60,
        faceDetected: true,
        rawPose: { pitch: 0.2, yaw: 0.2, roll: 0.1 },
        blendshapes: { eyeBlinkLeft: 1.0, eyeBlinkRight: 0.0 },
        inputDb: -70,
        lipSyncMode: 'hybrid',
        mirrorTracking: false,
        lookAtCamera: false,
        calibration: NO_CAL,
        emotionOverride: null,
      });
    }
    expect(mockSingle.expressions.get('blink') ?? 0).toBeGreaterThan(0.9);
    // BUG-35: VRM 0.x must invert head pitch & roll relative to VRM 1.0
    expect(mockSingle.head.rotation.x).toBeLessThan(0);
    expect(mockSingle.head.rotation.z).toBeLessThan(0);
    expect(mockSingle.head.rotation.y).toBeGreaterThan(0);
  });

  it('enters idle breathing and blinks after > 0.5s face loss', () => {
    const mock = createMockVrm();
    const rig = new VrmRigController(() => 0); // next blink at 3.2s
    rig.attach(mock.vrm);

    for (let i = 0; i < 20; i++) {
      rig.update({
        dt: 0.05,
        faceDetected: false,
        rawPose: { pitch: 0.5, yaw: 0.5, roll: 0.5 },
        blendshapes: {},
        inputDb: -70,
        lipSyncMode: 'hybrid',
        mirrorTracking: false,
        lookAtCamera: false,
        calibration: NO_CAL,
        emotionOverride: null,
      });
    }
    expect(rig.isIdleFallback).toBe(true);
    expect(Math.abs(rig.currentPose.yaw)).toBeLessThan(0.05);
  });
});
