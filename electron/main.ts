import { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { autoUpdater } from 'electron-updater';
import { ErrorLogger } from './errorLogger';
import { PythonSidecarManager } from './pythonManager';
import { SettingsStore } from './settingsStore';
import {
  ALLOWLISTED_DRIVER_URLS,
  normalizeLocale,
  type MenuActionId,
  type StreamStartRequestWithoutKey,
  type StudioSettings,
  type UpdaterEvent,
} from './types';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitRequested = false;
let quitCleanupDone = false;
let quitCleanupInFlight = false;
let settingsStore: SettingsStore;
let sidecarManager: PythonSidecarManager;
let errorLogger: ErrorLogger | null = null;

function safeSendToRenderer(channel: string, ...args: unknown[]): void {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
  mainWindow.webContents.send(channel, ...args);
}

async function runQuitCleanup(): Promise<void> {
  if (quitCleanupDone || quitCleanupInFlight) return;
  quitCleanupInFlight = true;
  try {
    await sidecarManager?.stop();
  } catch (err) {
    errorLogger?.log('error', 'main', 'Error stopping sidecar during quit', String(err));
  } finally {
    try {
      tray?.destroy();
    } catch {
      // ignore tray destroy errors
    }
    tray = null;
    quitCleanupDone = true;
    quitCleanupInFlight = false;
  }
}

const SIDECAR_ERROR_RE = /\b(error|traceback|exception|fatal|fail_closed|failed)\b/i;

process.on('uncaughtException', (err) => {
  errorLogger?.log('fatal', 'main', err.message || 'Uncaught exception', err.stack);
});
process.on('unhandledRejection', (reason) => {
  if (reason instanceof Error) {
    errorLogger?.log('fatal', 'main', reason.message || 'Unhandled rejection', reason.stack);
  } else {
    errorLogger?.log('fatal', 'main', 'Unhandled rejection', String(reason));
  }
});

let trayLabels = {
  showStudio: 'Show Studio',
  softMute: 'Soft Mute',
  quit: 'Quit Fake Visual',
  muted: false,
};

const PROJECT_ROOT = path.resolve(__dirname, '..');

function resolveIconPath(): string {
  const candidates = [
    path.join(process.resourcesPath, 'build', 'icon.ico'),
    path.join(PROJECT_ROOT, 'build', 'icon.ico'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[1];
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  safeSendToRenderer('window:on-tray-visibility', { hiddenInTray: false });
}

function updateTrayMenu(): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: trayLabels.showStudio,
      click: () => showMainWindow(),
    },
    {
      label: trayLabels.softMute,
      type: 'checkbox',
      checked: trayLabels.muted,
      click: () => {
        safeSendToRenderer('tray:on-soft-mute-toggle');
      },
    },
    { type: 'separator' },
    {
      label: trayLabels.quit,
      click: () => {
        quitRequested = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function sendMenuAction(action: MenuActionId): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible() || mainWindow.isMinimized()) {
    showMainWindow();
  }
  safeSendToRenderer('menu:on-action', action);
}

function isSafeLocalDirectory(rawPath: unknown): rawPath is string {
  if (typeof rawPath !== 'string') return false;
  const trimmed = rawPath.trim();
  if (!trimmed || /[\0\r\n]/.test(trimmed)) return false;
  // Reject UNC shares and Windows device paths to prevent NTLMv2 leaks / device probes
  if (trimmed.startsWith('\\\\') || trimmed.startsWith('//') || /^\\\\[.?]\\/.test(trimmed)) {
    return false;
  }
  return path.isAbsolute(trimmed);
}

function isTrustedAppUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    try {
      const target = new URL(rawUrl);
      const allowed = new URL(devUrl);
      if (target.origin === allowed.origin) return true;
    } catch {
      // ignore invalid URL
    }
  }
  try {
    if (rawUrl.startsWith('file://')) {
      const filePath = path.resolve(fileURLToPath(rawUrl));
      const expected = path.resolve(PROJECT_ROOT, 'dist', 'index.html');
      return filePath.toLowerCase() === expected.toLowerCase();
    }
  } catch {
    return false;
  }
  return false;
}

function isValidRtmpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'rtmp:' || parsed.protocol === 'rtmps:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function ensureSafeRecordingDir(dir: string): { ok: boolean; error?: string } {
  if (!isSafeLocalDirectory(dir)) {
    return { ok: false, error: 'Recording path must be a local absolute directory.' };
  }
  try {
    if (fs.existsSync(dir)) {
      if (!fs.statSync(dir).isDirectory()) {
        return { ok: false, error: 'Recording path is not a directory.' };
      }
    } else {
      fs.mkdirSync(dir, { recursive: true });
    }
    return fs.statSync(dir).isDirectory()
      ? { ok: true }
      : { ok: false, error: 'Recording path is not a directory.' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function resolveRecordingDir(): string {
  const osLocale = normalizeLocale(app.getLocale());
  const fallback = path.join(app.getPath('videos'), 'Fake Visual');
  const custom = settingsStore?.getCachedSettings(osLocale).recording.outputDir;
  if (!custom || !isSafeLocalDirectory(custom)) return fallback;
  try {
    if (fs.existsSync(custom) && !fs.statSync(custom).isDirectory()) {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return custom.trim();
}

function buildApplicationMenu(): void {
  const osLocale = normalizeLocale(app.getLocale());
  const current = settingsStore?.getCachedSettings(osLocale);
  const alwaysOnTop = Boolean(current?.alwaysOnTop);

  const openLogs = () => {
    const dir = errorLogger?.getLogDir() ?? path.join(app.getPath('userData'), 'logs');
    void shell.openPath(dir);
  };

  const exportLogs = async () => {
    const result = await showSaveDialogModal({
      title: 'Save Error Log Report',
      defaultPath: 'fake-visual-error-report.log',
      filters: [{ name: 'Log File', extensions: ['log', 'txt'] }],
    });
    if (result.canceled || !result.filePath) return;
    try {
      errorLogger?.exportDiagnosticBundle(result.filePath, sidecarManager.getLogs(), {
        AppVersion: app.getVersion(),
        Platform: `${process.platform}-${process.arch}`,
        Electron: process.versions.electron,
        Node: process.versions.node,
        SidecarStatus: sidecarManager.getConfigSnapshot().status,
      });
    } catch (err) {
      errorLogger?.log(
        'error',
        'main',
        'Failed to export diagnostic log bundle from menu',
        err instanceof Error ? err.message : String(err),
      );
    }
  };

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Load Custom Avatar (.vrm)…',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendMenuAction('file:load-vrm'),
        },
        {
          label: 'Load Backdrop Image…',
          click: () => sendMenuAction('file:load-backdrop'),
        },
        {
          label: 'Load Custom ONNX Voice Model (.onnx)…',
          click: () => sendMenuAction('file:load-onnx'),
        },
        { type: 'separator' },
        {
          label: 'Export Settings (.json)…',
          click: () => sendMenuAction('file:export-settings'),
        },
        {
          label: 'Import Settings (.json)…',
          click: () => sendMenuAction('file:import-settings'),
        },
        {
          label: 'Open Recording Folder',
          click: () => {
            const dir = resolveRecordingDir();
            if (ensureSafeRecordingDir(dir).ok) {
              void shell.openPath(dir);
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Minimize to System Tray',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed() && !quitRequested) {
              mainWindow.hide();
              safeSendToRenderer('window:on-tray-visibility', { hiddenInTray: true });
            }
          },
        },
        {
          label: 'Quit Fake Visual Studio',
          accelerator: 'CmdOrCtrl+Q',
          click: () => {
            quitRequested = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: 'Studio',
      submenu: [
        { label: 'Toggle Soft Mute', click: () => sendMenuAction('studio:soft-mute') },
        { label: 'Calibrate & Reset Head Pose', click: () => sendMenuAction('studio:calibrate') },
        { label: 'Clear Calibration', click: () => sendMenuAction('studio:clear-calibration') },
        { label: 'Toggle Chroma Key Backdrop', click: () => sendMenuAction('studio:chroma-key') },
        { label: 'Toggle Webcam PiP', click: () => sendMenuAction('studio:toggle-pip') },
        { label: 'Toggle Studio Mode', click: () => sendMenuAction('studio:toggle-studio-mode') },
        { type: 'separator' },
        {
          label: 'Avatar Render Mode',
          submenu: [
            { label: '3D VRM', click: () => sendMenuAction('studio:avatar-3d') },
            { label: '2.5D Toon-Flat', click: () => sendMenuAction('studio:avatar-25d') },
            { label: '2D PNGTuber', click: () => sendMenuAction('studio:avatar-2d') },
          ],
        },
        {
          label: 'Expressions',
          submenu: [
            { label: 'Happy (1)', click: () => sendMenuAction('studio:expr-happy') },
            { label: 'Angry (2)', click: () => sendMenuAction('studio:expr-angry') },
            { label: 'Sad (3)', click: () => sendMenuAction('studio:expr-sad') },
            { label: 'Surprised (4)', click: () => sendMenuAction('studio:expr-surprised') },
            { type: 'separator' },
            { label: 'Clear Expression', click: () => sendMenuAction('studio:expr-clear') },
          ],
        },
      ],
    },
    {
      label: 'Broadcast',
      submenu: [
        { label: 'Start / Stop Virtual Camera', click: () => sendMenuAction('broadcast:toggle-vcam') },
        { label: 'Start / Stop Recording', click: () => sendMenuAction('broadcast:toggle-record') },
        { label: 'Start / Stop RTMP Stream', click: () => sendMenuAction('broadcast:toggle-stream') },
        { type: 'separator' },
        {
          label: 'Refresh Audio & Webcam Devices',
          click: () => sendMenuAction('broadcast:refresh-devices'),
        },
        {
          label: 'Restart Python Audio Engine',
          click: () => sendMenuAction('broadcast:restart-engine'),
        },
        { type: 'separator' },
        {
          label: 'Reset Settings to Defaults…',
          click: () => sendMenuAction('broadcast:reset-settings'),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Always on Top',
          type: 'checkbox',
          checked: alwaysOnTop,
          click: () => sendMenuAction('view:toggle-always-on-top'),
        },
        {
          label: 'Toggle Diagnostics Drawer',
          click: () => sendMenuAction('view:toggle-diagnostics'),
        },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        {
          label: 'Performance Mode',
          submenu: [
            { label: 'Smooth 60 FPS', click: () => sendMenuAction('view:perf-60') },
            { label: 'Performance Mode (30 FPS)', click: () => sendMenuAction('view:perf-30') },
          ],
        },
        { type: 'separator' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        { role: 'reload' },
        ...(!app.isPackaged
          ? ([{ type: 'separator' }, { role: 'toggleDevTools' }] as Electron.MenuItemConstructorOptions[])
          : []),
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Setup Checklist / First-Run Guide',
          click: () => sendMenuAction('help:setup-checklist'),
        },
        {
          label: 'Keyboard Shortcuts…',
          click: () => sendMenuAction('help:shortcuts'),
        },
        { type: 'separator' },
        {
          label: 'Download Virtual Drivers',
          submenu: [
            {
              label: 'VB-Audio Virtual Cable (Virtual Mic)',
              click: () => void shell.openExternal(ALLOWLISTED_DRIVER_URLS.vbcable),
            },
            {
              label: 'OBS Studio (Virtual Camera)',
              click: () => void shell.openExternal(ALLOWLISTED_DRIVER_URLS.obs),
            },
            {
              label: 'Unity Capture (Virtual Camera)',
              click: () => void shell.openExternal(ALLOWLISTED_DRIVER_URLS.unitycapture),
            },
          ],
        },
        { type: 'separator' },
        { label: 'Open Logs Folder', click: openLogs },
        { label: 'Save Error Log Report (.log)…', click: () => void exportLogs() },
        {
          label: 'Report a Bug on GitHub',
          click: () => void shell.openExternal(ALLOWLISTED_DRIVER_URLS.bugReport),
        },
        { type: 'separator' },
        { label: 'Check for Updates…', click: () => sendMenuAction('help:check-updates') },
        {
          label: 'About Fake Visual Studio & Licenses',
          click: () => sendMenuAction('help:about'),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray(): void {
  const iconPath = resolveIconPath();
  const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('Fake Visual Studio');
  tray.on('double-click', () => showMainWindow());
  updateTrayMenu();
}

function openDialogParent(): BrowserWindow | undefined {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
}

function showSaveDialogModal(options: Electron.SaveDialogOptions) {
  const parent = openDialogParent();
  return parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options);
}

function showOpenDialogModal(options: Electron.OpenDialogOptions) {
  const parent = openDialogParent();
  return parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
}

function syncWindowAndMenuPrefs(s: StudioSettings): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(Boolean(s.alwaysOnTop));
  }
  buildApplicationMenu();
}

function sendUpdaterEvent(ev: UpdaterEvent): void {
  safeSendToRenderer('updater:on-event', ev);
}

function configureUpdater(): void {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('checking-for-update', () => sendUpdaterEvent({ state: 'checking' }));
  autoUpdater.on('update-available', (info) =>
    sendUpdaterEvent({ state: 'available', version: info.version }),
  );
  autoUpdater.on('update-not-available', () => sendUpdaterEvent({ state: 'not-available' }));
  autoUpdater.on('download-progress', (p) =>
    sendUpdaterEvent({ state: 'downloading', percent: Math.round(p.percent) }),
  );
  autoUpdater.on('update-downloaded', (info) =>
    sendUpdaterEvent({ state: 'downloaded', version: info.version }),
  );
  autoUpdater.on('error', (err) => {
    errorLogger?.log('error', 'updater', err.message || 'Updater error', err.stack);
    sendUpdaterEvent({ state: 'error', message: err.message });
  });
}

function createMainWindow(): BrowserWindow {
  const osLocale = normalizeLocale(app.getLocale());
  const settings = settingsStore.loadSettings(osLocale);

  const win = new BrowserWindow({
    width: 1440,
    height: 860,
    minWidth: 1280,
    minHeight: 720,
    backgroundColor: '#0B0E14',
    show: false,
    icon: resolveIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (settings.alwaysOnTop) {
    win.setAlwaysOnTop(true);
  }

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('minimize', () => {
    const current = settingsStore.getCachedSettings(osLocale);
    if (current.minimizeToTray && !quitRequested) {
      win.hide();
      safeSendToRenderer('window:on-tray-visibility', { hiddenInTray: true });
    }
  });

  win.on('close', (event) => {
    const current = settingsStore.getCachedSettings(osLocale);
    if (current.minimizeToTray && !quitRequested) {
      event.preventDefault();
      win.hide();
      safeSendToRenderer('window:on-tray-visibility', { hiddenInTray: true });
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  win.on('show', () => {
    safeSendToRenderer('window:on-tray-visibility', { hiddenInTray: false });
  });

  // Block untrusted navigation / redirects / external window opens
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, navUrl) => {
    if (!isTrustedAppUrl(navUrl)) {
      event.preventDefault();
    }
  });
  win.webContents.on('will-redirect', (event, navUrl) => {
    if (!isTrustedAppUrl(navUrl)) {
      event.preventDefault();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(PROJECT_ROOT, 'dist', 'index.html'));
  }

  return win;
}

function registerIpcHandlers(): void {
  const osLocale = normalizeLocale(app.getLocale());

  // Sidecar lifecycle
  ipcMain.handle('sidecar:get-config', () => sidecarManager.getConfigSnapshot());
  ipcMain.handle('sidecar:restart', async () => {
    const snap = await sidecarManager.restart();
    if (snap.token) errorLogger?.registerSecret(snap.token);
    return snap;
  });
  ipcMain.handle('sidecar:get-logs', () => sidecarManager.getLogs());

  // Diagnostics & persistent error logs
  ipcMain.on(
    'diagnostics:report-renderer-error',
    (_ev, payload: { source?: string; message: string; stack?: string; context?: string }) => {
      if (!payload || typeof payload.message !== 'string') return;
      const src = payload.source ? `[${payload.source}] ` : '';
      const detailParts: string[] = [];
      if (payload.stack) detailParts.push(payload.stack);
      if (payload.context) detailParts.push(payload.context);
      const entry = errorLogger?.log(
        'error',
        'renderer',
        `${src}${payload.message}`,
        detailParts.length > 0 ? detailParts.join('\n') : undefined,
      );
      if (entry) {
        safeSendToRenderer('sidecar:on-log', entry);
      }
    },
  );
  ipcMain.handle('diagnostics:open-logs-folder', async () => {
    const dir = errorLogger?.getLogDir() ?? path.join(app.getPath('userData'), 'logs');
    const errMsg = await shell.openPath(dir);
    return { ok: errMsg === '', path: dir, error: errMsg || undefined };
  });
  ipcMain.handle('diagnostics:export-error-log', async () => {
    const result = await showSaveDialogModal({
      title: 'Save Error Log Report',
      defaultPath: 'fake-visual-error-report.log',
      filters: [{ name: 'Log File', extensions: ['log', 'txt'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    try {
      errorLogger?.exportDiagnosticBundle(result.filePath, sidecarManager.getLogs(), {
        AppVersion: app.getVersion(),
        Platform: `${process.platform}-${process.arch}`,
        Electron: process.versions.electron,
        Node: process.versions.node,
        SidecarStatus: sidecarManager.getConfigSnapshot().status,
      });
      return { canceled: false, filePath: result.filePath };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errorLogger?.log('error', 'main', 'Failed to export diagnostic log bundle', msg);
      return { canceled: false, error: msg };
    }
  });

  // Settings persistence (alwaysMonitorOff enforced inside SettingsStore)
  ipcMain.handle('settings:load', () => settingsStore.loadSettings(osLocale));
  ipcMain.handle('settings:save', (_ev, partial: Partial<StudioSettings>) => {
    const saved = settingsStore.saveSettings(partial);
    if (partial && typeof partial === 'object' && 'alwaysOnTop' in partial) {
      syncWindowAndMenuPrefs(saved);
    }
    return saved;
  });
  ipcMain.handle('settings:reset', (_ev, opts?: { deleteCustomVoicePresets?: boolean }) => {
    const next = settingsStore.resetSettings(opts);
    syncWindowAndMenuPrefs(next);
    return next;
  });
  ipcMain.handle('settings:export', async () => {
    const result = await showSaveDialogModal({
      title: 'Export Fake Visual Settings',
      defaultPath: 'fake-visual-settings.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    try {
      settingsStore.exportSettingsToFile(result.filePath);
      return { canceled: false, filePath: result.filePath };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errorLogger?.log('error', 'main', 'Failed to export settings', msg);
      return { canceled: false, error: msg };
    }
  });
  ipcMain.handle('settings:import', async () => {
    const result = await showOpenDialogModal({
      title: 'Import Fake Visual Settings',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    try {
      const settings = settingsStore.importSettingsFromFile(result.filePaths[0]);
      syncWindowAndMenuPrefs(settings);
      return { canceled: false, settings };
    } catch (err) {
      return {
        canceled: false,
        error: err instanceof Error ? err.message : 'Invalid settings JSON',
      };
    }
  });

  // DPAPI Stream Key secrets (never returned to Renderer)
  ipcMain.handle('secrets:set-stream-key', (_ev, targetId: unknown, rawKey: unknown) => {
    if (typeof targetId !== 'string' || typeof rawKey !== 'string') {
      return { ok: false };
    }
    sidecarManager.registerSecret(rawKey);
    errorLogger?.registerSecret(rawKey);
    return settingsStore.setStreamKey(targetId, rawKey);
  });
  ipcMain.handle('secrets:has-stream-key', (_ev, targetId: unknown) => ({
    exists: typeof targetId === 'string' ? settingsStore.hasStreamKey(targetId) : false,
  }));
  ipcMain.handle('secrets:clear-stream-key', (_ev, targetId: unknown) => {
    if (typeof targetId === 'string') {
      settingsStore.clearStreamKey(targetId);
    }
    return { ok: true };
  });
  ipcMain.handle(
    'stream:start',
    async (_ev, payload: StreamStartRequestWithoutKey & { targetId: string }) => {
      if (!payload || !isValidRtmpUrl(payload.rtmpUrl)) {
        return {
          ok: false,
          error: 'Invalid RTMP/RTMPS URL. Must start with rtmp:// or rtmps://.',
        };
      }
      const keyStatus = settingsStore.getStreamKeyStatus(String(payload.targetId ?? 'default'));
      if (keyStatus.status === 'decrypt_failed') {
        return {
          ok: false,
          error:
            'Failed to decrypt stored stream key (Windows DPAPI error). Please re-enter your stream key.',
        };
      }
      const key = keyStatus.status === 'ok' ? keyStatus.key : '';
      if (key) errorLogger?.registerSecret(key);
      return sidecarManager.dispatchControlMessage(
        {
          type: 'stream_config',
          action: 'start',
          platform: payload.platform,
          rtmpUrl: payload.rtmpUrl.trim(),
          streamKey: key,
          width: payload.width ?? 1280,
          height: payload.height ?? 720,
          fps: payload.fps ?? 30,
          videoBitrateKbps: payload.videoBitrateKbps ?? 4500,
          audioBitrateKbps: payload.audioBitrateKbps ?? 160,
          encoder: payload.encoder ?? 'auto',
        },
        key,
      );
    },
  );

  // VRM & Backdrop assets
  ipcMain.handle('avatar:pick-and-save-vrm', async () => {
    const res = await showOpenDialogModal({
      filters: [{ name: 'VRM Avatar', extensions: ['vrm'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const p = res.filePaths[0];
    const st = fs.statSync(p);
    if (!st.isFile() || st.size <= 12 || st.size > 100 * 1024 * 1024) {
      throw new Error('VRM file must be between 13 bytes and 100 MB.');
    }
    const buf = fs.readFileSync(p);
    return settingsStore.saveVrm(
      new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
      path.basename(p),
    );
  });
  ipcMain.handle('avatar:save-dropped-vrm', (_ev, bytes: Uint8Array, fileName: string) =>
    settingsStore.saveVrm(bytes, fileName),
  );
  ipcMain.handle('avatar:load-last-vrm', () => settingsStore.loadLastVrm());

  ipcMain.handle('backdrop:pick-and-save-image', async () => {
    const res = await showOpenDialogModal({
      filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const p = res.filePaths[0];
    const st = fs.statSync(p);
    if (!st.isFile() || st.size <= 0 || st.size > 20 * 1024 * 1024) {
      throw new Error('Image must be 20 MB or smaller.');
    }
    const buf = fs.readFileSync(p);
    return settingsStore.saveBackdropImage(
      new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
      path.basename(p),
    );
  });
  ipcMain.handle('backdrop:save-dropped-image', (_ev, bytes: Uint8Array, fileName: string) =>
    settingsStore.saveBackdropImage(bytes, fileName),
  );
  ipcMain.handle('backdrop:load-last-image', () => settingsStore.loadLastBackdropImage());

  // ONNX & Recording Dir pickers
  ipcMain.handle('onnx:pick-model', async () => {
    const res = await showOpenDialogModal({
      filters: [{ name: 'ONNX Model', extensions: ['onnx'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const modelPath = res.filePaths[0];
    const manifestPath = `${modelPath}.json`;
    let validManifestPath: string | null = null;
    let manifestJson: string | null = null;
    try {
      if (fs.existsSync(manifestPath)) {
        const st = fs.statSync(manifestPath);
        if (st.isFile() && st.size <= 256 * 1024) {
          manifestJson = fs.readFileSync(manifestPath, 'utf8');
          validManifestPath = manifestPath;
        }
      }
    } catch {
      validManifestPath = null;
      manifestJson = null;
    }
    return {
      path: modelPath,
      manifestPath: validManifestPath,
      manifestJson,
    };
  });
  ipcMain.handle('recording:pick-output-dir', async () => {
    const res = await showOpenDialogModal({
      defaultPath: path.join(app.getPath('videos'), 'Fake Visual'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return res.filePaths[0];
  });
  ipcMain.handle('recording:open-output-dir', async () => {
    const dir = resolveRecordingDir();
    const check = ensureSafeRecordingDir(dir);
    if (!check.ok) {
      return { ok: false, path: dir, error: check.error };
    }
    const errMsg = await shell.openPath(dir);
    return { ok: errMsg === '', path: dir, error: errMsg || undefined };
  });

  // Window, Locale, Tray & Driver URL allowlist
  ipcMain.handle('window:set-always-on-top', (_ev, enabled: boolean) => {
    const flag = Boolean(enabled);
    mainWindow?.setAlwaysOnTop(flag);
    settingsStore.saveSettings({ alwaysOnTop: flag });
    buildApplicationMenu();
    return flag;
  });
  ipcMain.handle('locale:get-os-locale', () => normalizeLocale(app.getLocale()));
  ipcMain.on(
    'tray:sync-labels',
    (_ev, labels: { showStudio: string; softMute: string; quit: string; muted: boolean }) => {
      trayLabels = { ...labels };
      updateTrayMenu();
    },
  );
  ipcMain.handle('shell:open-driver-url', async (_ev, driver: string) => {
    const url = ALLOWLISTED_DRIVER_URLS[driver as keyof typeof ALLOWLISTED_DRIVER_URLS];
    if (!url) return false;
    await shell.openExternal(url);
    return true;
  });

  // Opt-in updater (fail-silent offline)
  ipcMain.handle('updater:check', async () => {
    if (!app.isPackaged) {
      sendUpdaterEvent({ state: 'not-available' });
      return;
    }
    try {
      await autoUpdater.checkForUpdates();
    } catch {
      sendUpdaterEvent({ state: 'idle' });
    }
  });
  ipcMain.handle('updater:download', async () => {
    if (!app.isPackaged) return;
    try {
      await autoUpdater.downloadUpdate();
    } catch {
      sendUpdaterEvent({ state: 'error', message: 'Download failed.' });
    }
  });
  ipcMain.handle('updater:install', async () => {
    if (app.isPackaged) {
      quitRequested = true;
      await runQuitCleanup();
      autoUpdater.quitAndInstall();
    }
  });
}

// Single-instance lock (default) with --allow-multi-instance override
const allowMulti = process.argv.includes('--allow-multi-instance');
const gotLock = allowMulti ? true : app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
      const reqUrl = details?.requestingUrl || wc?.getURL() || '';
      const allowedOrigin = isTrustedAppUrl(reqUrl);
      callback(allowedOrigin && (permission === 'media' || permission === 'mediaKeySystem'));
    });

    errorLogger = new ErrorLogger(app.getPath('userData'));
    errorLogger.logSessionHeader({
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      node: process.versions.node,
    });

    app.on('render-process-gone', (_ev, _wc, details) => {
      errorLogger?.log(
        'fatal',
        'renderer',
        `Renderer process gone: ${details.reason} (exitCode=${details.exitCode})`,
      );
    });
    app.on('child-process-gone', (_ev, details) => {
      errorLogger?.log(
        'error',
        'main',
        `Child process gone: ${details.type} / ${details.reason} (exitCode=${details.exitCode})`,
      );
    });

    settingsStore = new SettingsStore(app.getPath('userData'));
    sidecarManager = new PythonSidecarManager({
      isPackaged: app.isPackaged,
      projectRoot: PROJECT_ROOT,
      resourcesPath: process.resourcesPath,
      callbacks: {
        onToken: (tok) => {
          errorLogger?.registerSecret(tok);
        },
        onLog: (line) => {
          const stripped = line.replace(/^\[\d{4}-\d{2}-\d{2}T[^\]]+\]\s*/, '');
          const isErr = SIDECAR_ERROR_RE.test(stripped);
          errorLogger?.log(isErr ? 'error' : 'info', 'sidecar', stripped);
          safeSendToRenderer('sidecar:on-log', line);
        },
        onStatus: (ev) => {
          if (ev.status === 'failed' || ev.status === 'restarting') {
            errorLogger?.log(
              ev.status === 'failed' ? 'error' : 'warn',
              'sidecar',
              `Sidecar status: ${ev.status} (attempt ${ev.attempt}/${ev.maxAttempts}) ${ev.message ?? ''}`.trim(),
            );
          }
          safeSendToRenderer('sidecar:on-status', ev);
        },
      },
    });

    configureUpdater();
    registerIpcHandlers();
    buildApplicationMenu();
    createTray();
    mainWindow = createMainWindow();
    void sidecarManager.start().then((snap) => {
      if (snap.token) errorLogger?.registerSecret(snap.token);
    });
  });

  app.on('before-quit', (event) => {
    if (quitCleanupDone) return;
    event.preventDefault();
    quitRequested = true;
    if (quitCleanupInFlight) return;
    void runQuitCleanup().finally(() => {
      app.quit();
    });
  });

  app.on('window-all-closed', () => {
    if (!settingsStore?.getCachedSettings(normalizeLocale(app.getLocale())).minimizeToTray) {
      app.quit();
    }
  });
}
