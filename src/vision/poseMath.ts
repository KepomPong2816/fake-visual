import * as THREE from 'three';
import type { CalibrationOffset } from '../types/studio';

export const LAMBDA_HEAD = 14;
export const LAMBDA_EXPR = 18;
export const LAMBDA_GAZE = 20;

const DEG_TO_RAD = Math.PI / 180;

export const MAX_PITCH_RAD = 35 * DEG_TO_RAD;
export const MAX_YAW_RAD = 45 * DEG_TO_RAD;
export const MAX_ROLL_RAD = 30 * DEG_TO_RAD;

export interface HeadPose {
  pitch: number; // radians (X axis)
  yaw: number; // radians (Y axis)
  roll: number; // radians (Z axis)
}

export interface EyeGaze {
  x: number; // [-1, 1] positive = looking right (viewer's perspective when mirrored)
  y: number; // [-1, 1] positive = looking up
}

export interface VrmExpressionWeights {
  aa: number;
  ih: number;
  ou: number;
  ee: number;
  oh: number;
  blinkLeft: number;
  blinkRight: number;
  happy: number;
  angry: number;
  sad: number;
  surprised: number;
}

export interface VisemeWeights {
  aa: number;
  oh: number;
  ou: number;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min < 0 && max > 0 ? 0 : min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Frame-rate-independent exponential smoothing.
 * alpha = 1 - exp(-lambda * dt)
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  const safeTarget = Number.isFinite(target) ? target : 0;
  const safeCurrent = Number.isFinite(current) ? current : safeTarget;
  const safeDt = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const alpha = 1 - Math.exp(-lambda * safeDt);
  return safeCurrent + (safeTarget - safeCurrent) * alpha;
}

const _tmpMatrix = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Converts a MediaPipe 4x4 column-major facialTransformationMatrix into Euler('YXZ') radians.
 * Decomposes out affine scale so non-unit scales cannot distort pitch extraction (BUG-40).
 */
export function matrix4ToHeadPose(elements: ArrayLike<number>): HeadPose {
  if (elements.length < 16) {
    return { pitch: 0, yaw: 0, roll: 0 };
  }
  _tmpMatrix.fromArray(elements as number[]);
  _tmpMatrix.decompose(_tmpPos, _tmpQuat, _tmpScale);
  _tmpEuler.setFromQuaternion(_tmpQuat.normalize(), 'YXZ');
  return {
    pitch: Number.isFinite(_tmpEuler.x) ? _tmpEuler.x : 0,
    yaw: Number.isFinite(_tmpEuler.y) ? _tmpEuler.y : 0,
    roll: Number.isFinite(_tmpEuler.z) ? _tmpEuler.z : 0,
  };
}

/**
 * Applies neutral face angle calibration offset, optional Mirror Tracking sign flip,
 * and safe physiological clamping (pitch +-35 deg, yaw +-45 deg, roll +-30 deg).
 */
export function applyCalibrationAndMirror(
  raw: HeadPose,
  calibration: CalibrationOffset,
  mirrorTracking: boolean,
): HeadPose {
  let pitch = calibration.active ? raw.pitch - calibration.pitchRad : raw.pitch;
  let yaw = calibration.active ? raw.yaw - calibration.yawRad : raw.yaw;
  let roll = calibration.active ? raw.roll - calibration.rollRad : raw.roll;

  if (mirrorTracking) {
    yaw = -yaw;
    roll = -roll;
  }

  return {
    pitch: clamp(pitch, -MAX_PITCH_RAD, MAX_PITCH_RAD),
    yaw: clamp(yaw, -MAX_YAW_RAD, MAX_YAW_RAD),
    roll: clamp(roll, -MAX_ROLL_RAD, MAX_ROLL_RAD),
  };
}

function b(map: Record<string, number>, key: string): number {
  const val = map[key];
  return Number.isFinite(val) ? val : 0;
}

/**
 * Maps MediaPipe 52 ARKit blendshapes to VRM 1.0 preset expression weights
 * per docs/v0.0.1/07-visual-vrm-and-ui-specification.md section 1.3.
 */
export function mapBlendshapesToExpressions(
  blendshapes: Record<string, number>,
): VrmExpressionWeights {
  const jawOpen = b(blendshapes, 'jawOpen');
  const mouthClose = b(blendshapes, 'mouthClose');
  const mouthStretchLeft = b(blendshapes, 'mouthStretchLeft');
  const mouthStretchRight = b(blendshapes, 'mouthStretchRight');
  const mouthFunnel = b(blendshapes, 'mouthFunnel');
  const mouthPucker = b(blendshapes, 'mouthPucker');
  const mouthSmileLeft = b(blendshapes, 'mouthSmileLeft');
  const mouthSmileRight = b(blendshapes, 'mouthSmileRight');
  const mouthFrownLeft = b(blendshapes, 'mouthFrownLeft');
  const mouthFrownRight = b(blendshapes, 'mouthFrownRight');
  const eyeBlinkLeft = b(blendshapes, 'eyeBlinkLeft');
  const eyeBlinkRight = b(blendshapes, 'eyeBlinkRight');
  const browDownLeft = b(blendshapes, 'browDownLeft');
  const browDownRight = b(blendshapes, 'browDownRight');
  const browInnerUp = b(blendshapes, 'browInnerUp');
  const browOuterUpLeft = b(blendshapes, 'browOuterUpLeft');
  const browOuterUpRight = b(blendshapes, 'browOuterUpRight');
  const eyeWideLeft = b(blendshapes, 'eyeWideLeft');
  const eyeWideRight = b(blendshapes, 'eyeWideRight');

  return {
    aa: clamp(jawOpen * 1.15 - mouthClose * 0.6, 0, 1),
    ih: clamp((mouthStretchLeft + mouthStretchRight) * 0.6, 0, 1),
    ou: clamp(mouthFunnel * 0.85, 0, 1),
    ee: clamp((mouthSmileLeft + mouthSmileRight) * 0.45, 0, 1),
    oh: clamp(mouthPucker * 0.8 + jawOpen * 0.25, 0, 1),
    blinkLeft: smoothstep(0.15, 0.72, eyeBlinkLeft),
    blinkRight: smoothstep(0.15, 0.72, eyeBlinkRight),
    happy: clamp(
      (mouthSmileLeft + mouthSmileRight) * 0.65 - (mouthFrownLeft + mouthFrownRight) * 0.3,
      0,
      1,
    ),
    angry: clamp((browDownLeft + browDownRight) * 0.65, 0, 1),
    sad: clamp(browInnerUp * 0.5 + (mouthFrownLeft + mouthFrownRight) * 0.4, 0, 1),
    surprised: clamp(
      (browOuterUpLeft + browOuterUpRight + eyeWideLeft + eyeWideRight) * 0.35,
      0,
      1,
    ),
  };
}

/**
 * Extracts normalized eye gaze [-1, 1] from MediaPipe eyeLook* ARKit blendshapes.
 * When mirrorTracking is true, flips horizontal gaze sign to stay symmetric.
 */
export function mapBlendshapesToEyeGaze(
  blendshapes: Record<string, number>,
  mirrorTracking: boolean,
): EyeGaze {
  const lookOutL = b(blendshapes, 'eyeLookOutLeft');
  const lookInL = b(blendshapes, 'eyeLookInLeft');
  const lookOutR = b(blendshapes, 'eyeLookOutRight');
  const lookInR = b(blendshapes, 'eyeLookInRight');
  const lookUpL = b(blendshapes, 'eyeLookUpLeft');
  const lookUpR = b(blendshapes, 'eyeLookUpRight');
  const lookDownL = b(blendshapes, 'eyeLookDownLeft');
  const lookDownR = b(blendshapes, 'eyeLookDownRight');

  const rawX = (lookOutL + lookInR - (lookInL + lookOutR)) * 0.5;
  const rawY = (lookUpL + lookUpR - (lookDownL + lookDownR)) * 0.5;

  return {
    x: clamp(mirrorTracking ? -rawX : rawX, -1, 1),
    y: clamp(rawY, -1, 1),
  };
}

/**
 * Computes normalized audio RMS energy in [0, 1] from dBFS telemetry (-55..-12 dBFS).
 */
export function audioDbToRmsWeight(inputDb: number): number {
  if (!Number.isFinite(inputDb)) return 0;
  const normalized = clamp((inputDb - -55) / (-12 - -55), 0, 1);
  return Math.pow(normalized, 1.2);
}

/**
 * Maps Python sidecar inputDb telemetry to VRM vowel visemes.
 */
export function mapAudioDbToVisemes(inputDb: number, timeSec: number): VisemeWeights {
  const v = audioDbToRmsWeight(inputDb);
  return {
    aa: v * 0.85,
    oh: v * 0.35,
    ou: v * 0.2 * (0.5 + 0.5 * Math.sin(timeSec * 11)),
  };
}

export function createZeroExpressions(): VrmExpressionWeights {
  return {
    aa: 0,
    ih: 0,
    ou: 0,
    ee: 0,
    oh: 0,
    blinkLeft: 0,
    blinkRight: 0,
    happy: 0,
    angry: 0,
    sad: 0,
    surprised: 0,
  };
}
