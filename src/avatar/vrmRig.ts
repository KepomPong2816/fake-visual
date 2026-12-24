import type { VRM } from '@pixiv/three-vrm';
import type { CalibrationOffset, EmotionOverrideId, LipSyncMode } from '../types/studio';
import {
  LAMBDA_EXPR,
  LAMBDA_GAZE,
  LAMBDA_HEAD,
  applyCalibrationAndMirror,
  audioDbToRmsWeight,
  createZeroExpressions,
  damp,
  mapAudioDbToVisemes,
  mapBlendshapesToExpressions,
  mapBlendshapesToEyeGaze,
  type EyeGaze,
  type HeadPose,
  type VrmExpressionWeights,
} from '../vision/poseMath';

export interface RigUpdateInput {
  dt: number;
  faceDetected: boolean;
  rawPose: HeadPose;
  blendshapes: Record<string, number>;
  inputDb: number;
  lipSyncMode: LipSyncMode;
  mirrorTracking: boolean;
  lookAtCamera: boolean;
  calibration: CalibrationOffset;
  emotionOverride: EmotionOverrideId | null;
}

const FACE_LOSS_THRESHOLD_SEC = 0.5;
const BLINK_DURATION_SEC = 0.14;
const IDLE_BREATH_HZ = 0.22;
const DEG_TO_RAD = Math.PI / 180;

const EXPRESSION_KEYS: ReadonlyArray<keyof VrmExpressionWeights> = [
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
];

const EMOTION_KEYS: ReadonlyArray<EmotionOverrideId> = ['happy', 'angry', 'sad', 'surprised'];

/**
 * Drives VRM 1.0 humanoid head/neck (70/30 split), eye gaze (+ Look at Camera),
 * Hybrid/Vision/Audio lip-sync, 1-4 emotion overrides, and face-loss idle motion.
 */
export class VrmRigController {
  private vrm: VRM | null = null;
  private smoothedPose: HeadPose = { pitch: 0, yaw: 0, roll: 0 };
  private smoothedExpr: VrmExpressionWeights = createZeroExpressions();
  private smoothedGaze: EyeGaze = { x: 0, y: 0 };
  private timeSec = 0;
  private faceLostSec = 0;
  private nextBlinkInSec = 3.8;
  private blinkElapsedSec = -1;
  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
    this.nextBlinkInSec = 3.2 + this.rng() * 2.6;
  }

  attach(vrm: VRM | null): void {
    this.vrm = vrm;
    if (this.vrm?.lookAt) {
      this.vrm.lookAt.autoUpdate = false;
    }
  }

  get currentPose(): Readonly<HeadPose> {
    return this.smoothedPose;
  }

  get currentExpressions(): Readonly<VrmExpressionWeights> {
    return this.smoothedExpr;
  }

  get currentGaze(): Readonly<EyeGaze> {
    return this.smoothedGaze;
  }

  get isIdleFallback(): boolean {
    return this.faceLostSec > FACE_LOSS_THRESHOLD_SEC;
  }

  resetPose(): void {
    this.smoothedPose = { pitch: 0, yaw: 0, roll: 0 };
    this.smoothedGaze = { x: 0, y: 0 };
  }

  private _sampleIdleBlink(dt: number): number {
    if (this.blinkElapsedSec >= 0) {
      this.blinkElapsedSec += dt;
      if (this.blinkElapsedSec >= BLINK_DURATION_SEC) {
        this.blinkElapsedSec = -1;
        this.nextBlinkInSec = 3.2 + this.rng() * 2.6;
        return 0;
      }
      const p = this.blinkElapsedSec / BLINK_DURATION_SEC;
      return Math.sin(p * Math.PI);
    }
    this.nextBlinkInSec -= dt;
    if (this.nextBlinkInSec <= 0) {
      this.blinkElapsedSec = 0;
      return 0;
    }
    return 0;
  }

  update(input: RigUpdateInput): void {
    const dt = Math.max(0, Math.min(input.dt, 0.25));
    this.timeSec += dt;

    if (input.faceDetected) {
      this.faceLostSec = 0;
      this.blinkElapsedSec = -1;
    } else {
      this.faceLostSec += dt;
    }

    const inIdleFallback = !input.faceDetected && this.faceLostSec > FACE_LOSS_THRESHOLD_SEC;

    // 1. Target head pose
    let targetPose: HeadPose;
    if (input.faceDetected) {
      targetPose = applyCalibrationAndMirror(
        input.rawPose,
        input.calibration,
        input.mirrorTracking,
      );
    } else if (inIdleFallback) {
      const breath = Math.sin(2 * Math.PI * IDLE_BREATH_HZ * this.timeSec);
      targetPose = {
        pitch: breath * 0.025,
        yaw: Math.sin(this.timeSec * 0.35) * 0.018,
        roll: Math.cos(this.timeSec * 0.28) * 0.012,
      };
    } else {
      targetPose = { pitch: 0, yaw: 0, roll: 0 };
    }

    this.smoothedPose.pitch = damp(this.smoothedPose.pitch, targetPose.pitch, LAMBDA_HEAD, dt);
    this.smoothedPose.yaw = damp(this.smoothedPose.yaw, targetPose.yaw, LAMBDA_HEAD, dt);
    this.smoothedPose.roll = damp(this.smoothedPose.roll, targetPose.roll, LAMBDA_HEAD, dt);

    // 2. Target expressions + lip-sync mode
    const visionExpr = input.faceDetected
      ? mapBlendshapesToExpressions(input.blendshapes)
      : createZeroExpressions();
    const targetExpr: VrmExpressionWeights = { ...visionExpr };

    const audioRms = audioDbToRmsWeight(input.inputDb);
    const audioVisemes = mapAudioDbToVisemes(input.inputDb, this.timeSec);
    const visionMouthEnergy = Math.max(visionExpr.aa, visionExpr.oh, visionExpr.ou, visionExpr.ih);

    const useAudioLipSync =
      input.lipSyncMode === 'audio' ||
      (input.lipSyncMode === 'hybrid' &&
        (!input.faceDetected || (visionMouthEnergy < 0.08 && audioRms > 0.22)));

    if (useAudioLipSync) {
      targetExpr.aa = audioVisemes.aa;
      targetExpr.oh = audioVisemes.oh;
      targetExpr.ou = audioVisemes.ou;
      targetExpr.ih = 0;
      targetExpr.ee = 0;
    } else if (input.lipSyncMode === 'vision' && !input.faceDetected) {
      targetExpr.aa = 0;
      targetExpr.oh = 0;
      targetExpr.ou = 0;
      targetExpr.ih = 0;
      targetExpr.ee = 0;
    }

    // Idle blinks on face loss (> 0.5s)
    if (inIdleFallback) {
      const idleBlink = this._sampleIdleBlink(dt);
      targetExpr.blinkLeft = idleBlink;
      targetExpr.blinkRight = idleBlink;
    }

    // Emotion override (1-4) NEVER suppresses lip-sync or blinks
    if (input.emotionOverride) {
      for (const emo of EMOTION_KEYS) {
        targetExpr[emo] = emo === input.emotionOverride ? 1.0 : 0.0;
      }
    }

    for (const key of EXPRESSION_KEYS) {
      this.smoothedExpr[key] = damp(this.smoothedExpr[key], targetExpr[key], LAMBDA_EXPR, dt);
    }

    // 3. Eye gaze (+ Look at Camera toggle)
    let targetGaze: EyeGaze = { x: 0, y: 0 };
    if (!input.lookAtCamera && input.faceDetected) {
      targetGaze = mapBlendshapesToEyeGaze(input.blendshapes, input.mirrorTracking);
    }
    this.smoothedGaze.x = damp(this.smoothedGaze.x, targetGaze.x, LAMBDA_GAZE, dt);
    this.smoothedGaze.y = damp(this.smoothedGaze.y, targetGaze.y, LAMBDA_GAZE, dt);

    // 4. Apply to attached VRM
    const vrm = this.vrm;
    if (!vrm) return;

    const headBone = vrm.humanoid?.getNormalizedBoneNode('head');
    const neckBone = vrm.humanoid?.getNormalizedBoneNode('neck');
    const chestBone = vrm.humanoid?.getNormalizedBoneNode('chest');

    // VRM 0.x models are rotated 180 deg around Y by rotateVRM0(), which inverts
    // normalized bone pitch & roll relative to VRM 1.0 (BUG-35).
    const vrm0Sign =
      (vrm.meta as { metaVersion?: string } | undefined)?.metaVersion === '0' ? -1 : 1;

    if (headBone) {
      headBone.rotation.order = 'YXZ';
      headBone.rotation.set(
        this.smoothedPose.pitch * 0.7 * vrm0Sign,
        this.smoothedPose.yaw * 0.7,
        this.smoothedPose.roll * 0.7 * vrm0Sign,
      );
    }
    if (neckBone) {
      neckBone.rotation.order = 'YXZ';
      neckBone.rotation.set(
        this.smoothedPose.pitch * 0.3 * vrm0Sign,
        this.smoothedPose.yaw * 0.3,
        this.smoothedPose.roll * 0.3 * vrm0Sign,
      );
    }
    if (chestBone && inIdleFallback) {
      const breath = Math.sin(2 * Math.PI * IDLE_BREATH_HZ * this.timeSec);
      chestBone.rotation.set(breath * 0.015 * vrm0Sign, 0, 0);
    } else if (chestBone && input.faceDetected) {
      chestBone.rotation.set(
        damp(chestBone.rotation.x, 0, LAMBDA_HEAD, dt),
        damp(chestBone.rotation.y, 0, LAMBDA_HEAD, dt),
        damp(chestBone.rotation.z, 0, LAMBDA_HEAD, dt),
      );
    }

    if (vrm.expressionManager) {
      for (const key of EXPRESSION_KEYS) {
        vrm.expressionManager.setValue(key, this.smoothedExpr[key]);
      }
      // Avoid 2.0x additive blink over-deformation when per-eye blink expressions exist (BUG-33).
      const hasPerEyeBlink =
        typeof vrm.expressionManager.getExpression === 'function' &&
        Boolean(
          vrm.expressionManager.getExpression('blinkLeft') ||
            vrm.expressionManager.getExpression('blinkRight'),
        );
      if (hasPerEyeBlink) {
        vrm.expressionManager.setValue('blink', 0);
      } else {
        vrm.expressionManager.setValue(
          'blink',
          Math.max(this.smoothedExpr.blinkLeft, this.smoothedExpr.blinkRight),
        );
      }
    }

    if (vrm.lookAt) {
      vrm.lookAt.yaw = this.smoothedGaze.x * 30;
      // VRMLookAt uses negative pitch for looking UP (BUG-34).
      vrm.lookAt.pitch = -this.smoothedGaze.y * 25;
    } else {
      const leftEye = vrm.humanoid?.getNormalizedBoneNode('leftEye');
      const rightEye = vrm.humanoid?.getNormalizedBoneNode('rightEye');
      const yawRad = this.smoothedGaze.x * 16 * DEG_TO_RAD;
      const pitchRad = -this.smoothedGaze.y * 12 * DEG_TO_RAD;
      if (leftEye) leftEye.rotation.set(pitchRad, yawRad, 0);
      if (rightEye) rightEye.rotation.set(pitchRad, yawRad, 0);
    }

    vrm.update(dt);
  }
}
