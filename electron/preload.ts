import { contextBridge, ipcRenderer } from 'electron';
import type {
  SidecarLifecycleEvent,
  StreamStartRequestWithoutKey,
  StudioSettings,
  UpdaterEvent,
} from './types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, data: T) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld('fakeVisual', {
  getSidecarConfig: () => ipcRenderer.invoke('sidecar:get-config'),
  restartSidecar: () => ipcRenderer.invoke('sidecar:restart'),
  getSidecarLogs: () => ipcRenderer.invoke('sidecar:get-logs'),
  onSidecarLog: (cb: (line: string) => void) => subscribe<string>('sidecar:on-log', cb),
  onSidecarStatus: (cb: (status: SidecarLifecycleEvent) => void) =>
    subscribe<SidecarLifecycleEvent>('sidecar:on-status', cb),
  reportRendererError: (payload: {
    source?: string;
    message: string;
    stack?: string;
    context?: string;
  }) => ipcRenderer.send('diagnostics:report-renderer-error', payload),
  openLogsFolder: () => ipcRenderer.invoke('diagnostics:open-logs-folder'),
  exportErrorLog: () => ipcRenderer.invoke('diagnostics:export-error-log'),

  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (partial: Partial<StudioSettings>) => ipcRenderer.invoke('settings:save', partial),
  resetSettings: (opts?: { deleteCustomVoicePresets?: boolean }) =>
    ipcRenderer.invoke('settings:reset', opts),
  exportSettings: () => ipcRenderer.invoke('settings:export'),
  importSettings: () => ipcRenderer.invoke('settings:import'),

  setStreamKey: (targetId: string, rawKey: string) =>
    ipcRenderer.invoke('secrets:set-stream-key', targetId, rawKey),
  hasStreamKey: (targetId: string) => ipcRenderer.invoke('secrets:has-stream-key', targetId),
  clearStreamKey: (targetId: string) => ipcRenderer.invoke('secrets:clear-stream-key', targetId),
  dispatchStreamStart: (payload: StreamStartRequestWithoutKey & { targetId: string }) =>
    ipcRenderer.invoke('stream:start', payload),

  pickAndSaveVrm: () => ipcRenderer.invoke('avatar:pick-and-save-vrm'),
  saveDroppedVrm: (bytes: Uint8Array, fileName: string) =>
    ipcRenderer.invoke('avatar:save-dropped-vrm', bytes, fileName),
  loadLastVrm: () => ipcRenderer.invoke('avatar:load-last-vrm'),

  pickAndSaveBackdropImage: () => ipcRenderer.invoke('backdrop:pick-and-save-image'),
  saveDroppedBackdrop: (bytes: Uint8Array, fileName: string) =>
    ipcRenderer.invoke('backdrop:save-dropped-image', bytes, fileName),
  loadLastBackdropImage: () => ipcRenderer.invoke('backdrop:load-last-image'),

  pickOnnxModel: () => ipcRenderer.invoke('onnx:pick-model'),
  pickRecordingDir: () => ipcRenderer.invoke('recording:pick-output-dir'),
  openRecordingFolder: () => ipcRenderer.invoke('recording:open-output-dir'),

  setAlwaysOnTop: (enabled: boolean) => ipcRenderer.invoke('window:set-always-on-top', enabled),
  onTrayVisibilityChange: (cb: (state: { hiddenInTray: boolean }) => void) =>
    subscribe<{ hiddenInTray: boolean }>('window:on-tray-visibility', cb),
  onTraySoftMuteToggle: (cb: () => void) => subscribe<void>('tray:on-soft-mute-toggle', cb),

  getOsLocale: () => ipcRenderer.invoke('locale:get-os-locale'),
  syncTrayLabels: (labels: {
    showStudio: string;
    softMute: string;
    quit: string;
    muted: boolean;
  }) => ipcRenderer.send('tray:sync-labels', labels),

  openDriverUrl: (driver: 'vbcable' | 'obs' | 'unitycapture' | 'bugReport' | 'releases') =>
    ipcRenderer.invoke('shell:open-driver-url', driver),
  onMenuAction: (cb: (action: string) => void) => subscribe<string>('menu:on-action', cb),

  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  quitAndInstall: () => ipcRenderer.invoke('updater:install'),
  onUpdaterEvent: (cb: (ev: UpdaterEvent) => void) => subscribe<UpdaterEvent>('updater:on-event', cb),
});
