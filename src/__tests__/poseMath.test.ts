import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  MAX_PITCH_RAD,
  MAX_ROLL_RAD,
  MAX_YAW_RAD,
  applyCalibrationAndMirror,
  clamp,
  damp,
  mapAudioDbToVisemes,
  mapBlendshapesToExpressions,
  mapBlendshapesToEyeGaze,
  matrix4ToHeadPose,
} from '../vision/poseMath';

describe('poseMath', () => {
  it('converts a 4x4 transformation matrix to YXZ Euler angles', () => {
    const euler = new THREE.Euler(0.2, -0.3, 0.1, 'YXZ');
    const mat = new THREE.Matrix4().makeRotationFromEuler(euler);
    const pose = matrix4ToHeadPose(mat.elements);
    expect(pose.pitch).toBeCloseTo(0.2, 4);
    expect(pose.yaw).toBeCloseTo(-0.3, 4);
    expect(pose.roll).toBeCloseTo(0.1, 4);
  });

  it('clamps extreme head poses safely', () => {
    const clamped = applyCalibrationAndMirror(
      { pitch: 1.5, yaw: -2.0, roll: 1.2 },
      { active: false, pitchRad: 0, yawRad: 0, rollRad: 0 },
      false,
    );
    expect(clamped.pitch).toBeCloseTo(MAX_PITCH_RAD, 5);
    expect(clamped.yaw).toBeCloseTo(-MAX_YAW_RAD, 5);
    expect(clamped.roll).toBeCloseTo(MAX_ROLL_RAD, 5);
  });

  it('applies calibration offset and clears cleanly when inactive', () => {
    const raw = { pitch: 0.25, yaw: 0.15, roll: -0.05 };
    const cal = { active: true, pitchRad: 0.25, yawRad: 0.15, rollRad: -0.05 };
    const zeroed = applyCalibrationAndMirror(raw, cal, false);
    expect(zeroed.pitch).toBeCloseTo(0, 5);
    expect(zeroed.yaw).toBeCloseTo(0, 5);
    expect(zeroed.roll).toBeCloseTo(0, 5);

    const cleared = applyCalibrationAndMirror(raw, { ...cal, active: false }, false);
    expect(cleared.pitch).toBeCloseTo(0.25, 5);
    expect(cleared.yaw).toBeCloseTo(0.15, 5);
    expect(cleared.roll).toBeCloseTo(-0.05, 5);
  });

  it('inverts yaw and roll when Mirror Tracking is enabled', () => {
    const raw = { pitch: 0.1, yaw: 0.2, roll: 0.15 };
    const noMirror = applyCalibrationAndMirror(
      raw,
      { active: false, pitchRad: 0, yawRad: 0, rollRad: 0 },
      false,
    );
    const mirrored = applyCalibrationAndMirror(
      raw,
      { active: false, pitchRad: 0, yawRad: 0, rollRad: 0 },
      true,
    );
    expect(mirrored.pitch).toBeCloseTo(noMirror.pitch, 5);
    expect(mirrored.yaw).toBeCloseTo(-noMirror.yaw, 5);
    expect(mirrored.roll).toBeCloseTo(-noMirror.roll, 5);
  });

  it('performs frame-rate-independent exponential damping', () => {
    const oneStep = damp(0, 1, 14, 0.1);
    const twoHalfSteps = damp(damp(0, 1, 14, 0.05), 1, 14, 0.05);
    expect(oneStep).toBeCloseTo(twoHalfSteps, 6);
    expect(oneStep).toBeGreaterThan(0);
    expect(oneStep).toBeLessThan(1);
  });

  it('maps ARKit blendshapes to VRM expressions and eye gaze', () => {
    const expr = mapBlendshapesToExpressions({
      jawOpen: 0.8,
      mouthClose: 0.1,
      mouthSmileLeft: 0.7,
      mouthSmileRight: 0.7,
      eyeBlinkLeft: 0.9,
      eyeBlinkRight: 0.05,
    });
    expect(expr.aa).toBeCloseTo(0.86, 4);
    expect(expr.happy).toBeCloseTo(0.91, 4);
    expect(expr.blinkLeft).toBe(1);
    expect(expr.blinkRight).toBe(0);

    const gazeNormal = mapBlendshapesToEyeGaze(
      { eyeLookOutLeft: 0.8, eyeLookInRight: 0.8 },
      false,
    );
    const gazeMirrored = mapBlendshapesToEyeGaze(
      { eyeLookOutLeft: 0.8, eyeLookInRight: 0.8 },
      true,
    );
    expect(gazeNormal.x).toBeGreaterThan(0.5);
    expect(gazeMirrored.x).toBeCloseTo(-gazeNormal.x, 5);
  });

  it('maps audio dB telemetry to vowel visemes', () => {
    const silent = mapAudioDbToVisemes(-70, 0);
    expect(silent.aa).toBe(0);
    expect(silent.oh).toBe(0);
    const loud = mapAudioDbToVisemes(-12, 0.1);
    expect(loud.aa).toBeCloseTo(0.85, 4);
    expect(loud.oh).toBeCloseTo(0.35, 4);
  });

  it('sanitizes NaN in clamp/damp and decomposes scaled affine matrices (BUG-40)', () => {
    expect(clamp(Number.NaN, -1, 1)).toBe(0);
    expect(clamp(Number.NaN, 0, 1)).toBe(0);
    expect(Number.isFinite(damp(Number.NaN, 0.5, 10, 0.016))).toBe(true);
    expect(damp(0.2, Number.NaN, 10, 0.016)).toBeLessThan(0.2);

    const euler = new THREE.Euler(0.25, -0.35, 0.15, 'YXZ');
    const q = new THREE.Quaternion().setFromEuler(euler);
    const scaled = new THREE.Matrix4().compose(
      new THREE.Vector3(1, 2, 3),
      q,
      new THREE.Vector3(2.5, 2.5, 2.5),
    );
    const pose = matrix4ToHeadPose(scaled.elements);
    expect(pose.pitch).toBeCloseTo(0.25, 4);
    expect(pose.yaw).toBeCloseTo(-0.35, 4);
    expect(pose.roll).toBeCloseTo(0.15, 4);
  });
});
