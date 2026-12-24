import { useEffect, useRef, useState, type DragEvent } from 'react';
import { ArrowRight, Sparkles, Upload } from 'lucide-react';
import { Avatar2DCanvas } from '../avatar/Avatar2DCanvas';
import { AvatarScene } from '../avatar/AvatarScene';
import { loadVrmFromBuffer, loadVrmFromUrl, MAX_BACKDROP_IMAGE_BYTES, MAX_VRM_BYTES } from '../avatar/vrmLoader';
import { CHROMA_BLUE_HEX, CHROMA_GREEN_HEX, STUDIO_DARK_HEX } from '../constants/presets';
import { useI18n } from '../i18n';
import { getBridge } from '../services/bridge';
import { useStudio } from '../state/studioStore';
import { FaceTracker, openWebcamStream } from '../vision/faceTracker';
import {
  applyCalibrationAndMirror,
  mapBlendshapesToExpressions,
  mapBlendshapesToEyeGaze,
} from '../vision/poseMath';
import type { SceneProfile } from '../types/studio';
import { WebcamPip } from './WebcamPip';

function sceneBackdropPreviewStyle(
  scene: SceneProfile,
  imageUrl: string | null,
): React.CSSProperties {
  if (scene.backdrop.mode === 'custom_image' && imageUrl) {
    return {
      backgroundImage: `url(${imageUrl})`,
      backgroundSize: scene.backdrop.imageFit,
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
      filter: scene.backdrop.imageBlurPx > 0 ? `blur(${scene.backdrop.imageBlurPx}px)` : undefined,
    };
  }
  const color =
    scene.backdrop.mode === 'chroma_green'
      ? CHROMA_GREEN_HEX
      : scene.backdrop.mode === 'chroma_blue'
        ? CHROMA_BLUE_HEX
        : scene.backdrop.mode === 'custom_hex'
          ? scene.backdrop.customHex
          : STUDIO_DARK_HEX;
  return { backgroundColor: color };
}

export function AvatarViewport() {
  const { t } = useI18n();
  const {
    settings,
    updateSettings,
    programScene,
    previewScene,
    transitionNonce,
    vrmBuffer,
    loadVrmAsset,
    backdropImage,
    setBackdropImage,
    selectedWebcamId,
    webcamReconnectSeq,
    reportWebcamDisconnected,
    updateSceneBackdrop,
    audioOnlyMode,
    setAudioOnlyMode,
    telemetry,
    softMuted,
    emotionOverride,
    lastRawPoseRef,
    resetCameraSeq,
    hiddenInTray,
    togglePip,
    triggerTransition,
    sendVideoFrame,
    deviceProfile,
    sprites2d,
    pushToast,
  } = useStudio();

  const is2D = settings.avatarMode === '2d';
  const effectivePreview =
    settings.studioMode.previewQuality === 'auto'
      ? deviceProfile.recommendedPreviewQuality
      : settings.studioMode.previewQuality;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvas2dRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvas2dRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sceneRef = useRef<AvatarScene | null>(null);
  const avatar2dRef = useRef<Avatar2DCanvas | null>(null);
  const preview2dRef = useRef<Avatar2DCanvas | null>(null);
  const trackerRef = useRef<FaceTracker | null>(null);
  const dragDepthRef = useRef(0);

  const stateRef = useRef({
    settings,
    programScene,
    previewScene,
    telemetry,
    softMuted,
    emotionOverride,
    hiddenInTray,
    audioOnlyMode,
    sendVideoFrame,
    effectivePreview,
  });
  stateRef.current = {
    settings,
    programScene,
    previewScene,
    telemetry,
    softMuted,
    emotionOverride,
    hiddenInTray,
    audioOnlyMode,
    sendVideoFrame,
    effectivePreview,
  };

  const [contextLost, setContextLost] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fadeFlash, setFadeFlash] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [renderFps, setRenderFps] = useState(0);

  // Fade flash on Studio Mode transition
  useEffect(() => {
    if (transitionNonce === 0) return;
    if (settings.studioMode.transitionType !== 'fade') return;
    setFadeFlash(true);
    const timer = window.setTimeout(() => setFadeFlash(false), 320);
    return () => window.clearTimeout(timer);
  }, [transitionNonce, settings.studioMode.transitionType]);

  // Object URL for backdrop image preview / 2D canvas
  useEffect(() => {
    if (!backdropImage) {
      setImagePreviewUrl(null);
      return;
    }
    const copy = new Uint8Array(backdropImage.bytes.byteLength);
    copy.set(backdropImage.bytes);
    const url = URL.createObjectURL(new Blob([copy], { type: backdropImage.mimeType }));
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [backdropImage]);

  useEffect(() => {
    avatar2dRef.current?.setBackdropImageUrl(imagePreviewUrl);
    preview2dRef.current?.setBackdropImageUrl(imagePreviewUrl);
  }, [imagePreviewUrl]);

  useEffect(() => {
    avatar2dRef.current?.setSprites(sprites2d);
    preview2dRef.current?.setSprites(sprites2d);
  }, [sprites2d]);

  // Initialize WebGL AvatarScene (3D / 2.5D) OR fall back cleanly to 2D on WebGL failure
  useEffect(() => {
    if (is2D) {
      sceneRef.current?.dispose();
      sceneRef.current = null;
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    let avatarScene: AvatarScene;
    try {
      avatarScene = new AvatarScene(canvas, {
        onContextLost: () => setContextLost(true),
        onContextRestored: () => setContextLost(false),
        onStats: (s) => setRenderFps(s.renderFps),
      });
    } catch {
      updateSettings((prev) => ({ ...prev, avatarMode: '2d' }));
      return;
    }
    sceneRef.current = avatarScene;
    avatarScene.setPerformanceMode(stateRef.current.settings.performanceMode);
    avatarScene.setRenderStyle(settings.avatarMode === '2.5d' ? '2.5d' : '3d');

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) avatarScene.resize(width, height);
      }
    });
    resizeObserver.observe(canvas);

    return () => {
      resizeObserver.disconnect();
      avatarScene.dispose();
      sceneRef.current = null;
    };
  }, [is2D, updateSettings]);

  // Initialize 2D PNGTuber Canvas when in 2D mode
  useEffect(() => {
    if (!is2D) {
      avatar2dRef.current = null;
      return;
    }
    const canvas = canvas2dRef.current;
    if (!canvas) return;
    let a2d: Avatar2DCanvas;
    try {
      a2d = new Avatar2DCanvas(canvas);
    } catch (err) {
      getBridge().reportRendererError({
        source: 'avatar-2d-canvas',
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      });
      return;
    }
    a2d.setBackdropImageUrl(imagePreviewUrl);
    a2d.setSprites(sprites2d);
    avatar2dRef.current = a2d;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) a2d.resize(width, height);
      }
    });
    ro.observe(canvas);

    return () => {
      ro.disconnect();
      avatar2dRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [is2D]);

  // Initialize lightweight live Studio Mode Stage (Preview) canvas when Preview Quality === 'live'
  useEffect(() => {
    if (!settings.studioMode.enabled || effectivePreview !== 'live') {
      preview2dRef.current = null;
      return;
    }
    const canvas = previewCanvas2dRef.current;
    if (!canvas) return;
    let p2d: Avatar2DCanvas;
    try {
      p2d = new Avatar2DCanvas(canvas);
    } catch (err) {
      getBridge().reportRendererError({
        source: 'avatar-2d-canvas',
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      });
      return;
    }
    p2d.setBackdropImageUrl(imagePreviewUrl);
    p2d.setSprites(sprites2d);
    preview2dRef.current = p2d;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) p2d.resize(width, height);
      }
    });
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      preview2dRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.studioMode.enabled, effectivePreview]);

  // Main unified RAF loop driving 3D/2.5D OR 2D + FV01 frame feed + SM-2 Smart Tray Pause
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsWinStart = lastTime;

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const st = stateRef.current;
      const needsVideoFeed =
        st.telemetry.vcamActive ||
        st.telemetry.streaming ||
        (st.telemetry.recording && st.settings.recording.mode === 'video_audio');
      if (st.hiddenInTray && !needsVideoFeed) {
        lastTime = now;
        return;
      }

      const targetMinDt =
        st.settings.performanceMode === 'performance_30' ? 1000 / 30 - 1 : 0;
      const elapsedMs = now - lastTime;
      if (targetMinDt > 0 && elapsedMs < targetMinDt) {
        return;
      }
      const dt = Math.min(elapsedMs / 1000, 0.1);
      lastTime = now;

      let faceDetected = false;
      let rawPose = lastRawPoseRef.current;
      let blendshapes: Record<string, number> = {};

      if (!st.audioOnlyMode && videoRef.current && trackerRef.current?.isReady) {
        const result = trackerRef.current.detectForVideo(videoRef.current, now);
        faceDetected = result.faceDetected;
        if (faceDetected) {
          rawPose = result.rawPose;
          lastRawPoseRef.current = result.rawPose;
          blendshapes = result.blendshapes;
        }
      }

      const modeIs2D = st.settings.avatarMode === '2d';
      const expr = faceDetected ? mapBlendshapesToExpressions(blendshapes) : null;
      const gaze =
        !st.settings.lookAtCamera && faceDetected
          ? mapBlendshapesToEyeGaze(blendshapes, st.settings.mirrorTracking)
          : { x: 0, y: 0 };
      const pose2d = faceDetected
        ? applyCalibrationAndMirror(rawPose, st.settings.calibration, st.settings.mirrorTracking)
        : { pitch: 0, yaw: 0, roll: 0 };

      if (!modeIs2D && sceneRef.current) {
        sceneRef.current.step({
          dt,
          faceDetected,
          rawPose,
          blendshapes,
          inputDb: st.telemetry.inputDb,
          lipSyncMode: st.settings.lipSyncMode,
          mirrorTracking: st.settings.mirrorTracking,
          lookAtCamera: st.settings.lookAtCamera,
          calibration: st.settings.calibration,
          emotionOverride: st.emotionOverride,
        });
        if (needsVideoFeed) {
          const frame = sceneRef.current.readbackFrame(st.settings.virtualCam.resolution, now);
          if (frame) {
            const sent = st.sendVideoFrame(frame.width, frame.height, frame.rgba);
            if (!sent) sceneRef.current.recordDroppedFrame();
          }
        }
      } else if (modeIs2D && avatar2dRef.current) {
        const input2d = {
          dt,
          faceDetected,
          pose: pose2d,
          inputDb: st.telemetry.inputDb,
          mouthOpen: expr ? expr.aa : 0,
          blink: expr ? Math.max(expr.blinkLeft, expr.blinkRight) : 0,
          gazeX: gaze.x,
          gazeY: gaze.y,
          emotion: st.emotionOverride,
          framing: st.programScene.framing,
          lighting: st.programScene.lighting,
          backdrop: st.programScene.backdrop,
        };
        avatar2dRef.current.step(input2d);
        fpsFrames += 1;
        if (now - fpsWinStart >= 1000) {
          setRenderFps(Math.round((fpsFrames * 1000) / (now - fpsWinStart)));
          fpsFrames = 0;
          fpsWinStart = now;
        }
        if (needsVideoFeed) {
          const frame = avatar2dRef.current.readbackFrame(
            st.settings.virtualCam.resolution,
            input2d,
            now,
          );
          if (frame) {
            st.sendVideoFrame(frame.width, frame.height, frame.rgba);
          }
        }
      }

      // Live Studio Mode Preview (Stage) when Preview Quality === 'live'
      if (st.settings.studioMode.enabled && st.effectivePreview === 'live' && preview2dRef.current) {
        preview2dRef.current.step({
          dt,
          faceDetected,
          pose: pose2d,
          inputDb: st.telemetry.inputDb,
          mouthOpen: expr ? expr.aa : 0,
          blink: expr ? Math.max(expr.blinkLeft, expr.blinkRight) : 0,
          gazeX: gaze.x,
          gazeY: gaze.y,
          emotion: st.emotionOverride,
          framing: st.previewScene.framing,
          lighting: st.previewScene.lighting,
          backdrop: st.previewScene.backdrop,
        });
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [lastRawPoseRef]);

  // Load VRM (3D / 2.5D)
  useEffect(() => {
    if (is2D) return;
    let cancelled = false;
    const load = async () => {
      const scene = sceneRef.current;
      if (!scene) return;
      try {
        const vrm = vrmBuffer
          ? await loadVrmFromBuffer(vrmBuffer.slice(0), 'custom.vrm')
          : await loadVrmFromUrl('./models/default.vrm');
        if (!cancelled) {
          scene.setVrm(vrm, stateRef.current.programScene.framing);
          scene.applyLighting(stateRef.current.programScene.lighting);
          scene.setBackdrop(stateRef.current.programScene.backdrop);
          scene.setRenderStyle(stateRef.current.settings.avatarMode === '2.5d' ? '2.5d' : '3d');
        }
      } catch (err) {
        if (!cancelled) {
          pushToast(
            'error',
            t('avatar.vrmError', { reason: err instanceof Error ? err.message : String(err) }),
          );
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [is2D, vrmBuffer, pushToast, t]);

  // Sync render style, lighting, backdrop, framing, performance mode
  useEffect(() => {
    if (!is2D) {
      sceneRef.current?.setRenderStyle(settings.avatarMode === '2.5d' ? '2.5d' : '3d');
    }
  }, [is2D, settings.avatarMode]);

  useEffect(() => {
    sceneRef.current?.applyLighting(programScene.lighting);
  }, [programScene.lighting]);

  useEffect(() => {
    sceneRef.current?.setBackdrop(programScene.backdrop);
  }, [programScene.backdrop]);

  useEffect(() => {
    sceneRef.current?.applyFraming(programScene.framing, true);
  }, [programScene.framing.preset]);

  useEffect(() => {
    sceneRef.current?.applyFraming(programScene.framing, false);
  }, [programScene.framing.locked]);

  useEffect(() => {
    if (resetCameraSeq > 0) {
      sceneRef.current?.applyFramingPreset(programScene.framing.preset);
    }
  }, [resetCameraSeq, programScene.framing.preset]);

  useEffect(() => {
    sceneRef.current?.setPerformanceMode(settings.performanceMode);
  }, [settings.performanceMode]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (!backdropImage) {
      scene.clearBackdropImage();
      return;
    }
    void scene.setBackdropImageFromBytes(backdropImage.bytes, backdropImage.mimeType);
  }, [backdropImage, is2D]);

  // Webcam + MediaPipe Face Landmarker lifecycle
  useEffect(() => {
    let active = true;
    let currentStream: MediaStream | null = null;
    const endedListeners: Array<{ track: MediaStreamTrack; fn: () => void }> = [];
    const tracker = new FaceTracker();
    trackerRef.current = tracker;

    (async () => {
      const cam = await openWebcamStream(selectedWebcamId);
      if (!active) {
        cam.stream?.getTracks().forEach((tr) => tr.stop());
        return;
      }
      if (cam.audioOnlyFallback || !cam.stream) {
        setAudioOnlyMode(true, cam.reason);
        return;
      }
      currentStream = cam.stream;
      for (const tr of cam.stream.getVideoTracks()) {
        const onEnded = () => {
          if (active) reportWebcamDisconnected('Webcam disconnected');
        };
        tr.addEventListener('ended', onEnded);
        endedListeners.push({ track: tr, fn: onEnded });
      }
      setAudioOnlyMode(false);
      if (videoRef.current) {
        videoRef.current.srcObject = cam.stream;
        try {
          await videoRef.current.play();
        } catch {
          // ignore autoplay block
        }
      }
      await tracker.init();
    })();

    return () => {
      active = false;
      for (const { track, fn } of endedListeners) {
        track.removeEventListener('ended', fn);
      }
      currentStream?.getTracks().forEach((tr) => tr.stop());
      tracker.dispose();
      trackerRef.current = null;
    };
  }, [selectedWebcamId, webcamReconnectSeq, setAudioOnlyMode, reportWebcamDisconnected]);

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const bridge = getBridge();
    const lower = file.name.toLowerCase();

    // Validate extension & file size BEFORE reading file.arrayBuffer() into RAM (BUG-43)
    if (lower.endsWith('.vrm')) {
      if (file.size <= 12 || file.size > MAX_VRM_BYTES) {
        pushToast(
          'error',
          t('avatar.vrmError', { reason: 'VRM file must be between 13 bytes and 100 MB.' }),
        );
        return;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const saved = await bridge.saveDroppedVrm(bytes, file.name);
        loadVrmAsset(saved.bytes, saved.fileName);
        pushToast('success', t('avatar.vrmLoaded', { name: saved.fileName }));
      } catch (err) {
        pushToast(
          'error',
          t('avatar.vrmError', { reason: err instanceof Error ? err.message : String(err) }),
        );
      }
      return;
    }

    if (
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp')
    ) {
      if (file.size <= 0 || file.size > MAX_BACKDROP_IMAGE_BYTES) {
        pushToast(
          'error',
          t('backdrop.imageError', { reason: 'Image must be 20 MB or smaller.' }),
        );
        return;
      }
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const saved = await bridge.saveDroppedBackdrop(bytes, file.name);
        setBackdropImage({
          bytes: saved.bytes,
          mimeType: saved.mimeType,
          fileName: saved.fileName,
        });
        updateSceneBackdrop((prev) => ({ ...prev, mode: 'custom_image' }));
        pushToast('success', t('backdrop.imageLoaded', { name: saved.fileName }));
      } catch (err) {
        pushToast(
          'error',
          t('backdrop.imageError', { reason: err instanceof Error ? err.message : String(err) }),
        );
      }
      return;
    }

    if (/\.(gif|bmp|svg|tiff?|ico|avif)$/i.test(lower)) {
      pushToast(
        'error',
        t('backdrop.imageError', { reason: 'Supported image formats: .png, .jpg, .jpeg, .webp' }),
      );
      return;
    }

    pushToast('error', t('errors.invalidVrmExtension'));
  };

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepthRef.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragging(false);
      }}
      onDrop={(e) => void handleDrop(e)}
      className="relative flex flex-1 min-h-0 items-center justify-center gap-3 overflow-hidden p-3"
    >
      {settings.studioMode.enabled && (
        <>
          <div className="flex h-full max-h-full w-1/2 max-w-[640px] flex-col justify-center">
            <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-medium uppercase tracking-wider text-indigo-300">
              <span>{t('scenes.stagePreview')}</span>
              <span className="truncate text-slate-400">{previewScene.name}</span>
            </div>
            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-indigo-500/60 bg-[#0B0E14] shadow-lg">
              {effectivePreview === 'live' ? (
                <canvas key="stage-preview-2d" ref={previewCanvas2dRef} className="block h-full w-full" />
              ) : (
                <>
                  <div
                    className="absolute inset-0 scale-105 transition-all duration-200"
                    style={sceneBackdropPreviewStyle(previewScene, imagePreviewUrl)}
                  />
                  <div className="relative flex h-full w-full flex-col items-center justify-center gap-2 bg-black/25 text-center">
                    <Sparkles className="h-6 w-6 text-indigo-300" />
                    <span className="rounded-full bg-[#0B0E14]/80 px-3 py-1 text-xs font-medium text-slate-100">
                      {previewScene.name}
                    </span>
                    <span className="text-[11px] text-slate-300">
                      {previewScene.framing.preset} · {previewScene.lighting.preset}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {t('scenes.transition')}
            </span>
            <button
              type="button"
              onClick={() => triggerTransition('cut')}
              className="flex items-center gap-1 rounded-full border border-[#2C364C] bg-[#171D2B] px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:border-rose-500 hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <span>{t('scenes.cut')}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => triggerTransition('fade')}
              className="flex items-center gap-1 rounded-full border border-rose-500/60 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 shadow-lg shadow-rose-500/20 transition hover:bg-rose-500/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <span>{t('scenes.fade')}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </>
      )}

      <div
        className={`flex h-full max-h-full flex-col justify-center ${
          settings.studioMode.enabled ? 'w-1/2 max-w-[640px]' : 'w-full max-w-[1120px]'
        }`}
      >
        {settings.studioMode.enabled && (
          <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-medium uppercase tracking-wider text-rose-300">
            <span>{t('scenes.onAirProgram')}</span>
            <span className="truncate text-slate-400">{programScene.name}</span>
          </div>
        )}
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-[#1E2636] bg-[#0B0E14] shadow-2xl">
          {is2D ? (
            <canvas key="avatar-canvas-2d" ref={canvas2dRef} className="block h-full w-full" />
          ) : (
            <canvas key="avatar-canvas-webgl" ref={canvasRef} className="block h-full w-full" />
          )}

          {fadeFlash && (
            <div className="pointer-events-none absolute inset-0 bg-[#0B0E14] opacity-70 transition-opacity duration-300" />
          )}

          <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5">
            <span className="rounded-full border border-[#1E2636] bg-[#0B0E14]/80 px-2.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-300 backdrop-blur">
              {renderFps} FPS
            </span>
            <span className="rounded-full border border-indigo-500/40 bg-[#0B0E14]/80 px-2 py-0.5 font-mono text-[10px] uppercase text-indigo-200 backdrop-blur">
              {settings.avatarMode}
            </span>
            {emotionOverride && (
              <span className="rounded-full bg-indigo-500/80 px-2.5 py-0.5 text-[10px] font-medium uppercase text-white backdrop-blur">
                {emotionOverride}
              </span>
            )}
          </div>

          <WebcamPip
            videoRef={videoRef}
            visible={settings.pipVisible}
            audioOnlyMode={audioOnlyMode}
            mirror={settings.mirrorTracking}
            onClose={togglePip}
          />

          {!is2D && contextLost && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B0E14]/90 text-sm font-medium text-amber-300">
              {t('avatar.contextLost')}
            </div>
          )}

          {dragging && (
            <div className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center gap-2 border-2 border-dashed border-indigo-400 bg-indigo-950/75 text-indigo-100 backdrop-blur-sm">
              <Upload className="h-8 w-8" />
              <p className="text-xs font-medium">{t('avatar.dropHint')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
