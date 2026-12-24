import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { BUILTIN_VOICE_PRESETS, cloneLightingPreset, createDefaultStudioSettings, VCAM_PROFILES } from '../constants/presets';
import { translate } from '../i18n';
import { getBridge, isElectronBridgeAvailable } from '../services/bridge';
import { SidecarClient } from '../services/sidecarClient';
import { detectDeviceCapabilities, type DeviceProfile } from '../vision/deviceCapabilities';
import { listVideoInputDevices } from '../vision/faceTracker';
import type { HeadPose } from '../vision/poseMath';
import type { Sprite2DSet } from '../avatar/Avatar2DCanvas';
import type {
  AudioDeviceInfo,
  BackdropSettings,
  CustomVoicePreset,
  DeviceDisconnectedEvent,
  DriverProbeResult,
  EmotionOverrideId,
  FramingSettings,
  LightingPresetId,
  LightingSettings,
  OnnxErrorEvent,
  OnnxStatusSnapshot,
  SceneProfile,
  SidecarStatus,
  StudioSettings,
  SupportedLocale,
  TelemetrySnapshot,
  UpdaterEvent,
} from '../types/studio';

export interface ToastItem {
  id: number;
  kind: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface LoadedBackdropImageData {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
}

const DEFAULT_TELEMETRY: TelemetrySnapshot = {
  inputDb: -72,
  outputDb: -72,
  latencyMs: 0,
  backend: 'dsp',
  muted: false,
  standbyMode: true,
  onnxFailClosed: false,
  vcamActive: false,
  vcamFps: 0,
  vcamDroppedFrames: 0,
  recording: false,
  recordingFile: null,
  recordingDurationSec: 0,
  streaming: false,
  streamBitrateKbps: 0,
  streamDroppedFrames: 0,
  xruns: 0,
};

const DEFAULT_DRIVERS: DriverProbeResult = {
  vbCable: false,
  voiceMeeter: false,
  obsVirtualCam: false,
  unityCapture: false,
  virtualCam: false,
  ffmpeg: false,
  encoders: [],
};

export interface StudioContextValue {
  settings: StudioSettings;
  hydrated: boolean;
  isElectron: boolean;
  sidecarStatus: SidecarStatus;
  sidecarLogs: string[];
  telemetry: TelemetrySnapshot;
  drivers: DriverProbeResult;
  webcamsProbing: boolean;
  devicesProbing: boolean;
  audioInputs: AudioDeviceInfo[];
  audioOutputs: AudioDeviceInfo[];
  webcams: MediaDeviceInfo[];
  selectedWebcamId: string | null;
  setSelectedWebcamId: (id: string | null) => void;
  webcamReconnectSeq: number;
  reportWebcamDisconnected: (reason?: string) => void;
  audioOnlyMode: boolean;
  setAudioOnlyMode: (v: boolean, reason?: string) => void;
  webcamError: string | null;
  softMuted: boolean;
  toggleSoftMute: () => void;
  emotionOverride: EmotionOverrideId | null;
  toggleEmotion: (emotion: EmotionOverrideId) => void;
  clearEmotionOverride: () => void;
  lastRawPoseRef: React.MutableRefObject<HeadPose>;
  resetCameraSeq: number;
  calibrateAndReset: () => void;
  clearCalibration: () => void;
  hiddenInTray: boolean;
  vrmBuffer: ArrayBuffer | null;
  vrmName: string;
  loadVrmAsset: (bytes: Uint8Array, fileName: string) => void;
  backdropImage: LoadedBackdropImageData | null;
  setBackdropImage: (data: LoadedBackdropImageData | null) => void;
  onnxStatus: OnnxStatusSnapshot | null;
  onnxError: OnnxErrorEvent | null;
  clearOnnxError: () => void;
  disconnectedDevice: DeviceDisconnectedEvent | null;
  dismissDisconnect: () => void;
  onboardingOpen: boolean;
  setOnboardingOpen: (open: boolean) => void;
  resetModalOpen: boolean;
  setResetModalOpen: (open: boolean) => void;
  aboutModalOpen: boolean;
  setAboutModalOpen: (open: boolean) => void;
  shortcutsModalOpen: boolean;
  setShortcutsModalOpen: (open: boolean) => void;
  diagnosticsOpen: boolean;
  setDiagnosticsOpen: (open: boolean) => void;
  toasts: ToastItem[];
  pushToast: (kind: ToastItem['kind'], message: string) => void;
  dismissToast: (id: number) => void;
  activeScene: SceneProfile;
  previewScene: SceneProfile;
  programScene: SceneProfile;
  transitionNonce: number;
  updateSettings: (updater: (prev: StudioSettings) => StudioSettings) => void;
  setLanguage: (locale: SupportedLocale) => void;
  selectScene: (sceneId: string) => void;
  addScene: (name: string) => void;
  duplicateScene: (sceneId: string) => void;
  deleteScene: (sceneId: string) => void;
  updateSceneFraming: (updater: (prev: FramingSettings) => FramingSettings) => void;
  updateSceneLighting: (updater: (prev: LightingSettings) => LightingSettings) => void;
  setLightingPreset: (preset: LightingPresetId) => void;
  updateSceneBackdrop: (updater: (prev: BackdropSettings) => BackdropSettings) => void;
  toggleChromaKey: () => void;
  togglePip: () => void;
  setStudioModeEnabled: (enabled: boolean) => void;
  triggerTransition: (type: 'cut' | 'fade') => void;
  applyVoicePreset: (presetId: string) => void;
  saveCustomVoicePreset: (name: string) => void;
  renameCustomVoicePreset: (id: string, newName: string) => void;
  deleteCustomVoicePreset: (id: string) => void;
  performResetSettings: (deleteCustomPresets: boolean) => Promise<void>;
  refreshWebcams: () => Promise<void>;
  toggleAlwaysOnTop: () => Promise<void>;
  hasStreamKey: boolean;
  refreshStreamKeyState: () => Promise<void>;
  streamKeySet: (key: string) => Promise<void>;
  streamKeyClear: () => Promise<void>;
  toggleVcam: () => void;
  toggleRecord: () => void;
  toggleStream: () => Promise<void>;
  reconnectDevices: () => void;
  sendVideoFrame: (width: number, height: number, rgba: Uint8Array) => boolean;
  deviceProfile: DeviceProfile;
  applyRecommendedProfile: () => void;
  sprites2d: Sprite2DSet;
  setSprite2d: (slot: keyof Sprite2DSet, dataUrl: string | null) => void;
  clearSprites2d: () => void;
  updaterEvent: UpdaterEvent;
  checkForUpdates: () => Promise<void>;
  downloadUpdate: () => Promise<void>;
  quitAndInstall: () => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: ReactNode }) {
  const bridge = useMemo(() => getBridge(), []);
  const isElectron = isElectronBridgeAvailable();

  const [settings, setSettings] = useState<StudioSettings>(() =>
    createDefaultStudioSettings('en'),
  );
  const [hydrated, setHydrated] = useState(false);
  const [sidecarStatus, setSidecarStatus] = useState<SidecarStatus>('stopped');
  const [sidecarLogs, setSidecarLogs] = useState<string[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(DEFAULT_TELEMETRY);
  const [drivers, setDrivers] = useState<DriverProbeResult>(DEFAULT_DRIVERS);
  const [webcamsProbing, setWebcamsProbing] = useState(true);
  const [devicesProbing, setDevicesProbing] = useState(() => isElectron);
  const [audioInputs, setAudioInputs] = useState<AudioDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<AudioDeviceInfo[]>([]);
  const [webcams, setWebcams] = useState<MediaDeviceInfo[]>([]);
  const [selectedWebcamId, setSelectedWebcamId] = useState<string | null>(null);
  const [webcamReconnectSeq, setWebcamReconnectSeq] = useState(0);
  const [audioOnlyMode, setAudioOnlyModeState] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [softMuted, setSoftMuted] = useState(false);
  const [emotionOverride, setEmotionOverride] = useState<EmotionOverrideId | null>(null);
  const [resetCameraSeq, setResetCameraSeq] = useState(0);
  const [hiddenInTray, setHiddenInTray] = useState(false);
  const [vrmBuffer, setVrmBuffer] = useState<ArrayBuffer | null>(null);
  const [vrmName, setVrmName] = useState('default.vrm');
  const [backdropImage, setBackdropImage] = useState<LoadedBackdropImageData | null>(null);
  const [onnxStatus, setOnnxStatus] = useState<OnnxStatusSnapshot | null>(null);
  const [onnxError, setOnnxError] = useState<OnnxErrorEvent | null>(null);
  const [disconnectedDevice, setDisconnectedDevice] =
    useState<DeviceDisconnectedEvent | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [transitionNonce, setTransitionNonce] = useState(0);
  const [hasStreamKey, setHasStreamKey] = useState(false);
  const [deviceProfile] = useState<DeviceProfile>(() => detectDeviceCapabilities());
  const [sprites2d, setSprites2d] = useState<Sprite2DSet>({
    idle: null,
    talk: null,
    blink: null,
  });
  const [updaterEvent, setUpdaterEvent] = useState<UpdaterEvent>({ state: 'idle' });

  const lastRawPoseRef = useRef<HeadPose>({ pitch: 0, yaw: 0, roll: 0 });
  const toastIdRef = useRef(1);
  const prevWebcamCountRef = useRef<number | null>(null);
  const sidecarClientRef = useRef<SidecarClient | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const audioInputsRef = useRef(audioInputs);
  audioInputsRef.current = audioInputs;
  const audioOutputsRef = useRef(audioOutputs);
  audioOutputsRef.current = audioOutputs;
  const selectedWebcamIdRef = useRef<string | null>(null);
  selectedWebcamIdRef.current = selectedWebcamId;
  const onnxFailClosedRef = useRef(false);
  const skipNextAudioSyncRef = useRef(false);
  const softMutedRef = useRef(false);
  softMutedRef.current = softMuted;

  const pushToast = useCallback((kind: ToastItem['kind'], message: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const persist = useCallback(
    (next: StudioSettings) => {
      void bridge.saveSettings(next);
    },
    [bridge],
  );

  const updateSettings = useCallback(
    (updater: (prev: StudioSettings) => StudioSettings) => {
      setSettings((prev) => {
        const next = updater(prev);
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const refreshWebcams = useCallback(async () => {
    setWebcamsProbing(true);
    try {
      const list = await listVideoInputDevices();
      setWebcams(list);
      const curId = selectedWebcamIdRef.current;
      if (
        prevWebcamCountRef.current !== null &&
        list.length < prevWebcamCountRef.current &&
        (list.length === 0 || (curId !== null && !list.some((d) => d.deviceId === curId)))
      ) {
        setDisconnectedDevice({
          role: 'webcam',
          deviceId: null,
          deviceName: 'Webcam',
          reason: 'devicechange',
          silenced: false,
        });
        setAudioOnlyModeState(true);
        setWebcamError('Webcam disconnected');
      }
      prevWebcamCountRef.current = list.length;
    } finally {
      setWebcamsProbing(false);
    }
  }, []);

  const reportWebcamDisconnected = useCallback((reason?: string) => {
    setAudioOnlyModeState(true);
    setWebcamError(reason ?? 'Webcam disconnected');
    setDisconnectedDevice({
      role: 'webcam',
      deviceId: null,
      deviceName: 'Webcam',
      reason: reason ?? 'track_ended',
      silenced: false,
    });
  }, []);

  const refreshStreamKeyState = useCallback(async () => {
    const res = await bridge.hasStreamKey(settings.streaming.selectedTargetId);
    setHasStreamKey(res.exists);
  }, [bridge, settings.streaming.selectedTargetId]);

  // Initial hydration
  useEffect(() => {
    let active = true;
    (async () => {
      const loaded = await bridge.loadSettings();
      if (!active) return;
      // Strict startup invariant: monitorEnabled ALWAYS false
      loaded.audio.monitorEnabled = false;
      setSettings(loaded);
      setOnboardingOpen(!loaded.firstRunCompleted);
      const sidecar = await bridge.getSidecarConfig();
      if (!active) return;
      setSidecarStatus(sidecar.status);
      if (sidecar.status === 'failed' || sidecar.status === 'stopped') {
        setDevicesProbing(false);
      }
      const logs = await bridge.getSidecarLogs();
      if (!active) return;
      setSidecarLogs(logs);
      const lastVrm = await bridge.loadLastVrm();
      if (active && lastVrm) {
        const ab = lastVrm.bytes.slice().buffer;
        setVrmBuffer(ab);
        setVrmName(lastVrm.fileName);
      }
      const lastBg = await bridge.loadLastBackdropImage();
      if (active && lastBg) {
        setBackdropImage({
          bytes: lastBg.bytes,
          mimeType: lastBg.mimeType,
          fileName: lastBg.fileName,
        });
      }
      const keyRes = await bridge.hasStreamKey(loaded.streaming.selectedTargetId);
      if (active) setHasStreamKey(keyRes.exists);
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, [bridge]);

  // Initial webcam enumeration (separate from settings/VRM/backdrop hydration — BUG-29)
  useEffect(() => {
    void refreshWebcams();
  }, [refreshWebcams]);

  // Bridge subscriptions
  useEffect(() => {
    const unsubLog = bridge.onSidecarLog((line) => {
      setSidecarLogs((prev) => [...prev.slice(-499), line]);
    });
    const unsubStatus = bridge.onSidecarStatus((ev) => {
      setSidecarStatus(ev.status);
      if (ev.status === 'starting' || ev.status === 'restarting') {
        setDevicesProbing(true);
      } else if (ev.status === 'failed' || ev.status === 'stopped') {
        setDevicesProbing(false);
      }
      // STRICT INVARIANT: never leave monitorEnabled true or stale live telemetry across restarts/crashes
      if (ev.status === 'restarting' || ev.status === 'failed' || ev.status === 'stopped') {
        setTelemetry(DEFAULT_TELEMETRY);
        if (settingsRef.current.audio.monitorEnabled) {
          settingsRef.current = {
            ...settingsRef.current,
            audio: { ...settingsRef.current.audio, monitorEnabled: false },
          };
        }
        setSettings((prev) =>
          prev.audio.monitorEnabled
            ? { ...prev, audio: { ...prev.audio, monitorEnabled: false } }
            : prev,
        );
      }
    });
    const unsubTray = bridge.onTrayVisibilityChange((state) => {
      setHiddenInTray(state.hiddenInTray);
    });
    const unsubUpdater = bridge.onUpdaterEvent((ev) => {
      setUpdaterEvent(ev);
    });
    return () => {
      unsubLog();
      unsubStatus();
      unsubTray();
      unsubUpdater();
    };
  }, [bridge]);

  // Webcam hot-plug detection
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) {
      return;
    }
    const handler = () => {
      void refreshWebcams();
    };
    navigator.mediaDevices.addEventListener('devicechange', handler);
    return () => navigator.mediaDevices.removeEventListener('devicechange', handler);
  }, [refreshWebcams]);

  const setAudioOnlyMode = useCallback((v: boolean, reason?: string) => {
    setAudioOnlyModeState(v);
    setWebcamError(v ? reason ?? null : null);
  }, []);

  const toggleSoftMute = useCallback(() => {
    setSoftMuted((prev) => {
      const next = !prev;
      setTelemetry((t) => ({ ...t, muted: next }));
      sidecarClientRef.current?.setMute(next);
      return next;
    });
  }, []);

  const buildAudioConfigPayload = useCallback(
    (s: StudioSettings, inputs: AudioDeviceInfo[], outputs: AudioDeviceInfo[], forceMonitorOff = false) => {
      const inputMatch = s.audio.inputDeviceName
        ? inputs.find((d) => d.name === s.audio.inputDeviceName)
        : inputs.find((d) => d.isDefault) ?? inputs[0];
      const outputMatch = s.audio.outputDeviceName
        ? outputs.find((d) => d.name === s.audio.outputDeviceName)
        : outputs.find((d) => d.isVirtualCable);
      const monitorMatch = s.audio.monitorOutputName
        ? outputs.find((d) => d.name === s.audio.monitorOutputName)
        : outputs.find((d) => d.isDefault && !d.isVirtualCable);
      const builtin = BUILTIN_VOICE_PRESETS.find((p) => p.id === s.audio.activePresetId);
      const custom = s.customVoicePresets.find((c) => c.id === s.audio.activePresetId);

      return {
        inputId: inputMatch ? inputMatch.id : null,
        outputId: outputMatch ? outputMatch.id : null,
        monitorOutputId: monitorMatch ? monitorMatch.id : null,
        monitorEnabled: forceMonitorOff ? false : s.audio.monitorEnabled,
        blockSize: s.audio.bufferSize,
        preset: builtin ? builtin.id : custom ? 'custom' : s.audio.activePresetId,
        pitchSemitones: s.audio.pitchSemitones,
        formantShift: s.audio.formantShift,
        noiseGateDb: s.audio.noiseGateDb,
        voiceCleanup: s.audio.voiceCleanup,
        onnxModelPath: s.audio.onnxModelPath,
        effectType: builtin?.effectType ?? custom?.baseEffect ?? 'none',
        effectMix: builtin?.effectMix ?? custom?.effectMix ?? 0,
      };
    },
    [],
  );

  // Sidecar WebSocket client lifecycle (connects automatically when sidecar is running)
  useEffect(() => {
    if (!hydrated || sidecarStatus !== 'running') {
      sidecarClientRef.current?.disconnect();
      sidecarClientRef.current = null;
      return;
    }
    let cancelled = false;
    (async () => {
      const cfg = await bridge.getSidecarConfig();
      if (cancelled || cfg.port <= 0 || !cfg.token) return;
      const client = new SidecarClient({
        onAuthOk: () => {
          client.requestDevices();
          client.setMute(softMutedRef.current);
        },
        onDevices: (payload) => {
          // On initial connect / crash recovery: strictly force monitorEnabled: false
          // in BOTH React state and the immediate audio_config payload, and skip the
          // redundant follow-up live-sync effect triggered by array identity changes.
          skipNextAudioSyncRef.current = true;
          if (settingsRef.current.audio.monitorEnabled) {
            settingsRef.current = {
              ...settingsRef.current,
              audio: { ...settingsRef.current.audio, monitorEnabled: false },
            };
          }
          setSettings((prev) =>
            prev.audio.monitorEnabled
              ? { ...prev, audio: { ...prev.audio, monitorEnabled: false } }
              : prev,
          );
          setAudioInputs(payload.inputs);
          setAudioOutputs(payload.outputs);
          setDrivers(payload.drivers);
          setDevicesProbing(false);
          client.sendAudioConfig(
            buildAudioConfigPayload(settingsRef.current, payload.inputs, payload.outputs, true),
          );
          if (onnxFailClosedRef.current) {
            client.setMute(true);
          }
        },
        onTelemetry: (t) => {
          setTelemetry(t);
        },
        onOnnxStatus: (st) => {
          setOnnxStatus(st);
          if (st.loaded) onnxFailClosedRef.current = false;
        },
        onOnnxError: (err) => {
          onnxFailClosedRef.current = true;
          setOnnxError(err);
          pushToast('error', `${err.code}: ${err.message}`);
        },
        onDeviceDisconnected: (ev) => {
          setDisconnectedDevice(ev);
          pushToast('warning', ev.reason);
        },
        onBroadcastError: (err) => {
          pushToast('error', `${err.scope.toUpperCase()} (${err.code}): ${err.message}`);
        },
        onClose: (code) => {
          setTelemetry(DEFAULT_TELEMETRY);
          if (code === 4001) {
            setDevicesProbing(false);
            pushToast('error', 'Sidecar auth rejected (4001).');
          }
        },
      });
      sidecarClientRef.current = client;
      client.connect(cfg.port, cfg.token);
    })();
    return () => {
      cancelled = true;
      sidecarClientRef.current?.disconnect();
      sidecarClientRef.current = null;
    };
  }, [hydrated, sidecarStatus, bridge, buildAudioConfigPayload, pushToast]);

  // Sync audio_config changes live to running sidecar
  useEffect(() => {
    if (skipNextAudioSyncRef.current) {
      skipNextAudioSyncRef.current = false;
      return;
    }
    const client = sidecarClientRef.current;
    if (!client?.isConnected) return;
    client.sendAudioConfig(
      buildAudioConfigPayload(settings, audioInputs, audioOutputs, false),
    );
  }, [settings.audio, settings.customVoicePresets, audioInputs, audioOutputs, buildAudioConfigPayload]);

  // Audit Fix #1: Sync Virtual Camera resolution & mirrorOutput live when VCam is active
  useEffect(() => {
    const client = sidecarClientRef.current;
    if (!client?.isConnected || !telemetry.vcamActive) return;
    const profile = VCAM_PROFILES[settings.virtualCam.resolution];
    client.sendVirtualCamConfig({
      enabled: true,
      width: profile.width,
      height: profile.height,
      fps: profile.fps,
      mirror: settings.virtualCam.mirrorOutput,
    });
  }, [settings.virtualCam.resolution, settings.virtualCam.mirrorOutput, telemetry.vcamActive]);

  // Sync localized System Tray labels & Soft Mute check state
  useEffect(() => {
    bridge.syncTrayLabels({
      showStudio: translate(settings.language, 'tray.showStudio'),
      softMute: translate(settings.language, 'tray.softMute'),
      quit: translate(settings.language, 'tray.quit'),
      muted: softMuted,
    });
  }, [bridge, settings.language, softMuted]);

  // Handle System Tray Soft Mute menu click
  useEffect(() => {
    if (!bridge.onTraySoftMuteToggle) return;
    return bridge.onTraySoftMuteToggle(() => {
      toggleSoftMute();
    });
  }, [bridge, toggleSoftMute]);

  const toggleVcam = useCallback(() => {
    const client = sidecarClientRef.current;
    if (!client?.isConnected) {
      pushToast('warning', translate(settingsRef.current.language, 'errors.sidecarUnavailable'));
      return;
    }
    const profile = VCAM_PROFILES[settingsRef.current.virtualCam.resolution];
    client.sendVirtualCamConfig({
      enabled: !telemetry.vcamActive,
      width: profile.width,
      height: profile.height,
      fps: profile.fps,
      mirror: settingsRef.current.virtualCam.mirrorOutput,
    });
  }, [telemetry.vcamActive, pushToast]);

  const toggleRecord = useCallback(() => {
    const client = sidecarClientRef.current;
    if (!client?.isConnected) {
      pushToast('warning', translate(settingsRef.current.language, 'errors.sidecarUnavailable'));
      return;
    }
    const rec = settingsRef.current.recording;
    const profile = VCAM_PROFILES[settingsRef.current.virtualCam.resolution];
    if (telemetry.recording) {
      client.sendRecordConfig({
        action: 'stop',
        mode: rec.mode,
        format: rec.format,
        outputDir: rec.outputDir,
      });
    } else {
      client.sendRecordConfig({
        action: 'start',
        mode: rec.mode,
        format: rec.format,
        outputDir: rec.outputDir,
        width: profile.width,
        height: profile.height,
        fps: profile.fps,
        videoBitrateKbps: rec.videoBitrateKbps,
        audioBitrateKbps: rec.audioBitrateKbps,
        encoder: rec.encoder,
      });
    }
  }, [telemetry.recording, pushToast]);

  const toggleStream = useCallback(async () => {
    const client = sidecarClientRef.current;
    if (!client?.isConnected) {
      pushToast('warning', translate(settingsRef.current.language, 'errors.sidecarUnavailable'));
      return;
    }
    if (telemetry.streaming) {
      client.stopStream();
      return;
    }
    const st = settingsRef.current.streaming;
    const profile = VCAM_PROFILES[settingsRef.current.virtualCam.resolution];
    const res = await bridge.dispatchStreamStart({
      targetId: st.selectedTargetId,
      platform: st.platform,
      rtmpUrl: st.rtmpUrl,
      width: profile.width,
      height: profile.height,
      fps: profile.fps,
      videoBitrateKbps: st.videoBitrateKbps,
      audioBitrateKbps: st.audioBitrateKbps,
      encoder: st.encoder,
    });
    if (!res.ok && res.error) {
      pushToast('error', res.error);
    }
  }, [bridge, telemetry.streaming, pushToast]);

  const reconnectDevices = useCallback(() => {
    void refreshWebcams();
    setWebcamReconnectSeq((s) => s + 1);
    const client = sidecarClientRef.current;
    if (client?.isConnected) {
      setDevicesProbing(true);
      client.requestDevices();
      client.sendAudioConfig(
        buildAudioConfigPayload(
          settingsRef.current,
          audioInputsRef.current,
          audioOutputsRef.current,
          false,
        ),
      );
    } else if (sidecarStatus === 'starting' || sidecarStatus === 'restarting') {
      setDevicesProbing(true);
    }
    setDisconnectedDevice(null);
  }, [refreshWebcams, buildAudioConfigPayload, sidecarStatus]);

  const sendVideoFrame = useCallback((width: number, height: number, rgba: Uint8Array) => {
    const client = sidecarClientRef.current;
    if (!client?.isConnected) return false;
    return client.sendVideoFrame(width, height, rgba);
  }, []);

  const applyRecommendedProfile = useCallback(() => {
    updateSettings((prev) => ({
      ...prev,
      avatarMode: deviceProfile.recommendedAvatarMode,
      performanceMode: deviceProfile.recommendedPerformanceMode,
      studioMode: {
        ...prev.studioMode,
        previewQuality: deviceProfile.recommendedPreviewQuality,
      },
    }));
  }, [deviceProfile, updateSettings]);

  const setSprite2d = useCallback((slot: keyof Sprite2DSet, dataUrl: string | null) => {
    setSprites2d((prev) => ({ ...prev, [slot]: dataUrl }));
  }, []);

  const clearSprites2d = useCallback(() => {
    setSprites2d({ idle: null, talk: null, blink: null });
  }, []);

  const checkForUpdates = useCallback(() => bridge.checkForUpdates(), [bridge]);
  const downloadUpdate = useCallback(() => bridge.downloadUpdate(), [bridge]);
  const quitAndInstall = useCallback(() => bridge.quitAndInstall(), [bridge]);

  const toggleEmotion = useCallback((emotion: EmotionOverrideId) => {
    setEmotionOverride((prev) => (prev === emotion ? null : emotion));
  }, []);

  const clearEmotionOverride = useCallback(() => {
    setEmotionOverride(null);
  }, []);

  const calibrateAndReset = useCallback(() => {
    const raw = lastRawPoseRef.current;
    setEmotionOverride(null);
    setResetCameraSeq((s) => s + 1);
    updateSettings((prev) => ({
      ...prev,
      calibration: {
        active: true,
        pitchRad: raw.pitch,
        yawRad: raw.yaw,
        rollRad: raw.roll,
      },
    }));
  }, [updateSettings]);

  const clearCalibration = useCallback(() => {
    updateSettings((prev) => ({
      ...prev,
      calibration: { active: false, pitchRad: 0, yawRad: 0, rollRad: 0 },
    }));
  }, [updateSettings]);

  const loadVrmAsset = useCallback((bytes: Uint8Array, fileName: string) => {
    const copy = bytes.slice().buffer;
    setVrmBuffer(copy);
    setVrmName(fileName);
  }, []);

  const setLanguage = useCallback(
    (language: SupportedLocale) => {
      updateSettings((prev) => ({ ...prev, language }));
    },
    [updateSettings],
  );

  // Scene helpers (SM-4 Studio Mode aware)
  const getScene = useCallback(
    (id: string): SceneProfile =>
      settings.scenes.find((s) => s.id === id) ?? settings.scenes[0],
    [settings.scenes],
  );

  const activeScene = useMemo(() => getScene(settings.activeSceneId), [getScene, settings.activeSceneId]);
  const previewScene = useMemo(
    () => getScene(settings.studioMode.previewSceneId),
    [getScene, settings.studioMode.previewSceneId],
  );
  const programScene = useMemo(
    () => getScene(settings.studioMode.programSceneId),
    [getScene, settings.studioMode.programSceneId],
  );

  const targetEditSceneId = settings.studioMode.enabled
    ? settings.studioMode.previewSceneId
    : settings.activeSceneId;

  const updateTargetScene = useCallback(
    (updater: (scene: SceneProfile) => SceneProfile) => {
      updateSettings((prev) => {
        const rawTargetId = prev.studioMode.enabled
          ? prev.studioMode.previewSceneId
          : prev.activeSceneId;
        const targetId = prev.scenes.some((s) => s.id === rawTargetId)
          ? rawTargetId
          : prev.scenes[0]?.id;
        return {
          ...prev,
          scenes: prev.scenes.map((s) => (s.id === targetId ? updater(s) : s)),
        };
      });
    },
    [updateSettings],
  );

  const applyVoicePresetToSettings = useCallback(
    (prev: StudioSettings, presetId: string): StudioSettings => {
      const builtin = BUILTIN_VOICE_PRESETS.find((p) => p.id === presetId);
      if (builtin) {
        return {
          ...prev,
          audio: {
            ...prev.audio,
            activePresetId: builtin.id,
            pitchSemitones: builtin.pitchSemitones,
            formantShift: builtin.formantShift,
            noiseGateDb: builtin.noiseGateDb,
            voiceCleanup: builtin.voiceCleanup,
          },
        };
      }
      const custom = prev.customVoicePresets.find((c) => c.id === presetId);
      if (custom) {
        return {
          ...prev,
          audio: {
            ...prev.audio,
            activePresetId: custom.id,
            pitchSemitones: custom.pitchSemitones,
            formantShift: custom.formantShift,
            noiseGateDb: custom.noiseGateDb,
            voiceCleanup: custom.voiceCleanup,
          },
        };
      }
      return prev;
    },
    [],
  );

  const selectScene = useCallback(
    (sceneId: string) => {
      updateSettings((prev) => {
        const scene = prev.scenes.find((s) => s.id === sceneId);
        if (!scene) return prev;
        if (prev.studioMode.enabled) {
          return {
            ...prev,
            studioMode: { ...prev.studioMode, previewSceneId: sceneId },
          };
        }
        let next: StudioSettings = {
          ...prev,
          activeSceneId: sceneId,
          pipVisible: scene.pipVisible,
          studioMode: {
            ...prev.studioMode,
            previewSceneId: sceneId,
            programSceneId: sceneId,
          },
        };
        if (scene.linkedVoicePresetId) {
          next = applyVoicePresetToSettings(next, scene.linkedVoicePresetId);
        }
        return next;
      });
    },
    [applyVoicePresetToSettings, updateSettings],
  );

  const addScene = useCallback(
    (name: string) => {
      const id = `scene_${Date.now()}`;
      updateSettings((prev) => {
        const source =
          prev.scenes.find((s) => s.id === prev.activeSceneId) ?? prev.scenes[0];
        const newScene: SceneProfile = {
          id,
          name: name.trim() || `Scene ${prev.scenes.length + 1}`,
          framing: { ...source.framing },
          lighting: {
            ...source.lighting,
            key: { ...source.lighting.key },
            fill: { ...source.lighting.fill },
            rim: { ...source.lighting.rim },
          },
          backdrop: { ...source.backdrop },
          pipVisible: source.pipVisible,
          linkedVoicePresetId: null,
        };
        return {
          ...prev,
          scenes: [...prev.scenes, newScene],
          activeSceneId: prev.studioMode.enabled ? prev.activeSceneId : id,
          studioMode: prev.studioMode.enabled
            ? { ...prev.studioMode, previewSceneId: id }
            : { ...prev.studioMode, previewSceneId: id, programSceneId: id },
        };
      });
    },
    [updateSettings],
  );

  const duplicateScene = useCallback(
    (sceneId: string) => {
      updateSettings((prev) => {
        const src = prev.scenes.find((s) => s.id === sceneId);
        if (!src) return prev;
        const id = `scene_${Date.now()}`;
        const copy: SceneProfile = {
          ...src,
          id,
          name: `${src.name} (2)`,
          framing: { ...src.framing },
          lighting: {
            ...src.lighting,
            key: { ...src.lighting.key },
            fill: { ...src.lighting.fill },
            rim: { ...src.lighting.rim },
          },
          backdrop: { ...src.backdrop },
        };
        return { ...prev, scenes: [...prev.scenes, copy] };
      });
    },
    [updateSettings],
  );

  const deleteScene = useCallback(
    (sceneId: string) => {
      updateSettings((prev) => {
        if (prev.scenes.length <= 1) return prev;
        const remaining = prev.scenes.filter((s) => s.id !== sceneId);
        const fallback = remaining[0].id;
        return {
          ...prev,
          scenes: remaining,
          activeSceneId: prev.activeSceneId === sceneId ? fallback : prev.activeSceneId,
          studioMode: {
            ...prev.studioMode,
            previewSceneId:
              prev.studioMode.previewSceneId === sceneId
                ? fallback
                : prev.studioMode.previewSceneId,
            programSceneId:
              prev.studioMode.programSceneId === sceneId
                ? fallback
                : prev.studioMode.programSceneId,
          },
        };
      });
    },
    [updateSettings],
  );

  const updateSceneFraming = useCallback(
    (updater: (prev: FramingSettings) => FramingSettings) => {
      updateTargetScene((s) => ({ ...s, framing: updater(s.framing) }));
    },
    [updateTargetScene],
  );

  const updateSceneLighting = useCallback(
    (updater: (prev: LightingSettings) => LightingSettings) => {
      updateTargetScene((s) => ({ ...s, lighting: updater(s.lighting) }));
    },
    [updateTargetScene],
  );

  const setLightingPreset = useCallback(
    (preset: LightingPresetId) => {
      updateTargetScene((s) => ({ ...s, lighting: cloneLightingPreset(preset) }));
    },
    [updateTargetScene],
  );

  const updateSceneBackdrop = useCallback(
    (updater: (prev: BackdropSettings) => BackdropSettings) => {
      updateTargetScene((s) => ({ ...s, backdrop: updater(s.backdrop) }));
    },
    [updateTargetScene],
  );

  const toggleChromaKey = useCallback(() => {
    updateTargetScene((s) => {
      const isChroma =
        s.backdrop.mode === 'chroma_green' ||
        s.backdrop.mode === 'chroma_blue' ||
        s.backdrop.mode === 'custom_hex';
      if (isChroma) {
        return {
          ...s,
          backdrop: {
            ...s.backdrop,
            mode: backdropImage ? 'custom_image' : 'studio_dark',
          },
        };
      }
      return {
        ...s,
        backdrop: {
          ...s.backdrop,
          mode: s.backdrop.lastChromaMode || 'chroma_green',
        },
      };
    });
  }, [backdropImage, updateTargetScene]);

  const togglePip = useCallback(() => {
    updateSettings((prev) => ({ ...prev, pipVisible: !prev.pipVisible }));
  }, [updateSettings]);

  const setStudioModeEnabled = useCallback(
    (enabled: boolean) => {
      updateSettings((prev) => ({
        ...prev,
        studioMode: {
          ...prev.studioMode,
          enabled,
          previewSceneId: prev.activeSceneId,
          programSceneId: prev.activeSceneId,
        },
      }));
    },
    [updateSettings],
  );

  const triggerTransition = useCallback(
    (type: 'cut' | 'fade') => {
      setTransitionNonce((n) => n + 1);
      updateSettings((prev) => {
        const preview = prev.scenes.find((s) => s.id === prev.studioMode.previewSceneId);
        let next: StudioSettings = {
          ...prev,
          activeSceneId: prev.studioMode.previewSceneId,
          pipVisible: preview ? preview.pipVisible : prev.pipVisible,
          studioMode: {
            ...prev.studioMode,
            transitionType: type,
            transitionDurationMs: type === 'fade' ? 300 : 0,
            programSceneId: prev.studioMode.previewSceneId,
          },
        };
        if (preview?.linkedVoicePresetId) {
          next = applyVoicePresetToSettings(next, preview.linkedVoicePresetId);
        }
        return next;
      });
    },
    [applyVoicePresetToSettings, updateSettings],
  );

  const applyVoicePreset = useCallback(
    (presetId: string) => {
      if (presetId !== 'onnx_custom') {
        onnxFailClosedRef.current = false;
        setOnnxError(null);
      }
      updateSettings((prev) => applyVoicePresetToSettings(prev, presetId));
    },
    [applyVoicePresetToSettings, updateSettings],
  );

  const saveCustomVoicePreset = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const now = new Date().toISOString();
      const id = `custom_${Date.now()}`;
      updateSettings((prev) => {
        const builtin = BUILTIN_VOICE_PRESETS.find((b) => b.id === prev.audio.activePresetId);
        const prevCustom = prev.customVoicePresets.find((c) => c.id === prev.audio.activePresetId);
        const entry: CustomVoicePreset = {
          id,
          name: trimmed,
          baseEffect: builtin?.effectType ?? prevCustom?.baseEffect ?? 'none',
          effectMix: builtin?.effectMix ?? prevCustom?.effectMix ?? 0,
          pitchSemitones: prev.audio.pitchSemitones,
          formantShift: prev.audio.formantShift,
          noiseGateDb: prev.audio.noiseGateDb,
          voiceCleanup: prev.audio.voiceCleanup,
          createdAt: now,
          updatedAt: now,
        };
        return {
          ...prev,
          audio: { ...prev.audio, activePresetId: id },
          customVoicePresets: [...prev.customVoicePresets, entry],
        };
      });
    },
    [updateSettings],
  );

  const renameCustomVoicePreset = useCallback(
    (id: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      updateSettings((prev) => ({
        ...prev,
        customVoicePresets: prev.customVoicePresets.map((p) =>
          p.id === id ? { ...p, name: trimmed, updatedAt: new Date().toISOString() } : p,
        ),
      }));
    },
    [updateSettings],
  );

  const deleteCustomVoicePreset = useCallback(
    (id: string) => {
      updateSettings((prev) => {
        const next: StudioSettings = {
          ...prev,
          customVoicePresets: prev.customVoicePresets.filter((p) => p.id !== id),
          scenes: prev.scenes.map((s) =>
            s.linkedVoicePresetId === id ? { ...s, linkedVoicePresetId: null } : s,
          ),
        };
        if (prev.audio.activePresetId === id) {
          onnxFailClosedRef.current = false;
          return applyVoicePresetToSettings(next, 'bypass');
        }
        return next;
      });
    },
    [applyVoicePresetToSettings, updateSettings],
  );

  const performResetSettings = useCallback(
    async (deleteCustomPresets: boolean) => {
      const next = await bridge.resetSettings({
        deleteCustomVoicePresets: deleteCustomPresets,
      });
      next.audio.monitorEnabled = false;
      setSettings(next);
      setVrmBuffer(null);
      setVrmName('default.vrm');
      setBackdropImage(null);
      clearSprites2d();
      setEmotionOverride(null);
      setResetCameraSeq((s) => s + 1);
      setResetModalOpen(false);
      await refreshStreamKeyState();
    },
    [bridge, clearSprites2d, refreshStreamKeyState],
  );

  const toggleAlwaysOnTop = useCallback(async () => {
    const next = !settings.alwaysOnTop;
    const actual = await bridge.setAlwaysOnTop(next);
    updateSettings((prev) => ({ ...prev, alwaysOnTop: actual }));
  }, [bridge, settings.alwaysOnTop, updateSettings]);

  const streamKeySet = useCallback(
    async (key: string) => {
      await bridge.setStreamKey(settings.streaming.selectedTargetId, key);
      await refreshStreamKeyState();
    },
    [bridge, refreshStreamKeyState, settings.streaming.selectedTargetId],
  );

  const streamKeyClear = useCallback(async () => {
    await bridge.clearStreamKey(settings.streaming.selectedTargetId);
    setHasStreamKey(false);
  }, [bridge, settings.streaming.selectedTargetId]);

  void targetEditSceneId;

  const value: StudioContextValue = {
    settings,
    hydrated,
    isElectron,
    sidecarStatus,
    sidecarLogs,
    telemetry,
    drivers,
    webcamsProbing,
    devicesProbing,
    audioInputs,
    audioOutputs,
    webcams,
    selectedWebcamId,
    setSelectedWebcamId,
    webcamReconnectSeq,
    reportWebcamDisconnected,
    audioOnlyMode,
    setAudioOnlyMode,
    webcamError,
    softMuted,
    toggleSoftMute,
    emotionOverride,
    toggleEmotion,
    clearEmotionOverride,
    lastRawPoseRef,
    resetCameraSeq,
    calibrateAndReset,
    clearCalibration,
    hiddenInTray,
    vrmBuffer,
    vrmName,
    loadVrmAsset,
    backdropImage,
    setBackdropImage,
    onnxStatus,
    onnxError,
    clearOnnxError: () => setOnnxError(null),
    disconnectedDevice,
    dismissDisconnect: () => setDisconnectedDevice(null),
    onboardingOpen,
    setOnboardingOpen,
    resetModalOpen,
    setResetModalOpen,
    aboutModalOpen,
    setAboutModalOpen,
    shortcutsModalOpen,
    setShortcutsModalOpen,
    diagnosticsOpen,
    setDiagnosticsOpen,
    toasts,
    pushToast,
    dismissToast,
    activeScene,
    previewScene,
    programScene,
    transitionNonce,
    updateSettings,
    setLanguage,
    selectScene,
    addScene,
    duplicateScene,
    deleteScene,
    updateSceneFraming,
    updateSceneLighting,
    setLightingPreset,
    updateSceneBackdrop,
    toggleChromaKey,
    togglePip,
    setStudioModeEnabled,
    triggerTransition,
    applyVoicePreset,
    saveCustomVoicePreset,
    renameCustomVoicePreset,
    deleteCustomVoicePreset,
    performResetSettings,
    refreshWebcams,
    toggleAlwaysOnTop,
    hasStreamKey,
    refreshStreamKeyState,
    streamKeySet,
    streamKeyClear,
    toggleVcam,
    toggleRecord,
    toggleStream,
    reconnectDevices,
    sendVideoFrame,
    deviceProfile,
    applyRecommendedProfile,
    sprites2d,
    setSprite2d,
    clearSprites2d,
    updaterEvent,
    checkForUpdates,
    downloadUpdate,
    quitAndInstall,
  };

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
