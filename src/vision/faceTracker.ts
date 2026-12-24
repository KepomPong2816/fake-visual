import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { matrix4ToHeadPose, type HeadPose } from './poseMath';

export interface FaceTrackingFrame {
  faceDetected: boolean;
  rawPose: HeadPose;
  blendshapes: Record<string, number>;
}

export interface WebcamOpenResult {
  stream: MediaStream | null;
  audioOnlyFallback: boolean;
  reason?: string;
}

const ZERO_POSE: HeadPose = { pitch: 0, yaw: 0, roll: 0 };

/**
 * Opens a physical webcam stream with Graceful Degradation (ADR-36).
 * Never throws on missing/busy cameras; returns audioOnlyFallback: true instead.
 */
export async function openWebcamStream(deviceId?: string | null): Promise<WebcamOpenResult> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      stream: null,
      audioOnlyFallback: true,
      reason: 'mediaDevices unavailable',
    };
  }

  const videoConstraints: MediaTrackConstraints = {
    width: { ideal: 640 },
    height: { ideal: 480 },
    frameRate: { ideal: 30, max: 60 },
  };
  if (deviceId) {
    videoConstraints.deviceId = { exact: deviceId };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false,
    });
    return { stream, audioOnlyFallback: false };
  } catch (err) {
    const name = err instanceof DOMException ? err.name : 'Error';
    const message = err instanceof Error ? err.message : String(err);
    return {
      stream: null,
      audioOnlyFallback: true,
      reason: `${name}: ${message}`,
    };
  }
}

export async function listVideoInputDevices(): Promise<MediaDeviceInfo[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'videoinput');
  } catch {
    return [];
  }
}

/**
 * Offline MediaPipe FaceLandmarker wrapper (ADR-07).
 * Loads WASM and model from ./mediapipe/ with GPU delegate -> silent CPU fallback.
 */
export class FaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private delegate: 'GPU' | 'CPU' | null = null;
  private initPromise: Promise<boolean> | null = null;
  private lastTimestampMs = -1;
  private disposed = false;

  get activeDelegate(): 'GPU' | 'CPU' | null {
    return this.delegate;
  }

  get isReady(): boolean {
    return this.landmarker !== null;
  }

  async init(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.landmarker) return true;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this._initInternal();
    const ok = await this.initPromise;
    if (!ok) this.initPromise = null;
    return ok;
  }

  private async _initInternal(): Promise<boolean> {
    try {
      const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
      if (this.disposed) return false;
      const commonOptions = {
        runningMode: 'VIDEO' as const,
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };

      try {
        const created = await FaceLandmarker.createFromOptions(vision, {
          ...commonOptions,
          baseOptions: {
            modelAssetPath: './mediapipe/face_landmarker.task',
            delegate: 'GPU',
          },
        });
        if (this.disposed) {
          try {
            created.close();
          } catch {
            // ignore
          }
          return false;
        }
        this.landmarker = created;
        this.delegate = 'GPU';
        return true;
      } catch {
        if (this.disposed) return false;
        const created = await FaceLandmarker.createFromOptions(vision, {
          ...commonOptions,
          baseOptions: {
            modelAssetPath: './mediapipe/face_landmarker.task',
            delegate: 'CPU',
          },
        });
        if (this.disposed) {
          try {
            created.close();
          } catch {
            // ignore
          }
          return false;
        }
        this.landmarker = created;
        this.delegate = 'CPU';
        return true;
      }
    } catch {
      this.landmarker = null;
      this.delegate = null;
      return false;
    }
  }

  detectForVideo(video: HTMLVideoElement, timestampMs: number): FaceTrackingFrame {
    if (
      !this.landmarker ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return { faceDetected: false, rawPose: ZERO_POSE, blendshapes: {} };
    }

    const safeTs = timestampMs > this.lastTimestampMs ? timestampMs : this.lastTimestampMs + 1;
    this.lastTimestampMs = safeTs;

    try {
      const result = this.landmarker.detectForVideo(video, safeTs);
      const hasMatrix = result.facialTransformationMatrixes?.length > 0;
      const hasBlendshapes = result.faceBlendshapes?.length > 0;

      if (!hasMatrix && !hasBlendshapes) {
        return { faceDetected: false, rawPose: ZERO_POSE, blendshapes: {} };
      }

      const rawPose = hasMatrix
        ? matrix4ToHeadPose(result.facialTransformationMatrixes[0].data)
        : ZERO_POSE;

      const blendshapes: Record<string, number> = {};
      if (hasBlendshapes) {
        for (const cat of result.faceBlendshapes[0].categories) {
          blendshapes[cat.categoryName] = cat.score;
        }
      }

      return { faceDetected: true, rawPose, blendshapes };
    } catch {
      return { faceDetected: false, rawPose: ZERO_POSE, blendshapes: {} };
    }
  }

  dispose(): void {
    this.disposed = true;
    try {
      this.landmarker?.close();
    } catch {
      // Ignore cleanup errors during teardown
    }
    this.landmarker = null;
    this.delegate = null;
    this.initPromise = null;
    this.lastTimestampMs = -1;
  }
}
