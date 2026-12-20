import { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { autoUpdater } from 'electron-updater';
import { PythonSidecarManager } from './pythonManager';
import { SettingsStore } from './settingsStore';
import {
  ALLOWLISTED_DRIVER_URLS,
  normalizeLocale,
  type StreamStartRequestWithoutKey,
  type StudioSettings,
  type UpdaterEvent,
} from './types';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let settingsStore: SettingsStore;
let sidecarManager: PythonSidecarManager;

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
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('window:on-tray-visibility', { hiddenInTray: false });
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
        mainWindow?.webContents.send('tray:on-soft-mute-toggle');
      },
    },
    { type: 'separator' },
    {
      label: trayLabels.quit,
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray(): void {
  const iconPath = resolveIconPath();
  const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('Fake Visual Studio');
  tray.on('double-click', () => showMainWindow());
  updateTrayMenu();
}

function sendUpdaterEvent(ev: UpdaterEvent): void {
  mainWindow?.webContents.send('updater:on-event', ev);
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
  autoUpdater.on('error', (err) =>
    sendUpdaterEvent({ state: 'error', message: err.message }),
  );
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
    if (current.minimizeToTray && !isQuitting) {
      win.hide();
      win.webContents.send('window:on-tray-visibility', { hiddenInTray: true });
    }
  });

  win.on('close', (event) => {
    const current = settingsStore.getCachedSettings(osLocale);
    if (current.minimizeToTray && !isQuitting) {
      event.preventDefault();
      win.hide();
      win.webContents.send('window:on-tray-visibility', { hiddenInTray: true });
    }
  });

  win.on('show', () => {
    win.webContents.send('window:on-tray-visibility', { hiddenInTray: false });
  });

  // Block untrusted navigation / external window opens
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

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
  ipcMain.handle('sidecar:restart', () => sidecarManager.restart());
  ipcMain.handle('sidecar:get-logs', () => sidecarManager.getLogs());

  // Settings persistence (alwaysMonitorOff enforced inside SettingsStore)
  ipcMain.handle('settings:load', () => settingsStore.loadSettings(osLocale));
  ipcMain.handle('settings:save', (_ev, partial: Partial<StudioSettings>) =>
    settingsStore.saveSettings(partial),
  );
  ipcMain.handle('settings:reset', (_ev, opts?: { deleteCustomVoicePresets?: boolean }) =>
    settingsStore.resetSettings(opts),
  );
  ipcMain.handle('settings:export', async () => {
    const result = await dialog.showSaveDialog({
      title: 'Export Fake Visual Settings',
      defaultPath: 'fake-visual-settings.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    settingsStore.exportSettingsToFile(result.filePath);
    return { canceled: false, filePath: result.filePath };
  });
  ipcMain.handle('settings:import', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Import Fake Visual Settings',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    try {
      const settings = settingsStore.importSettingsFromFile(result.filePaths[0]);
      return { canceled: false, settings };
    } catch (err) {
      return {
        canceled: false,
        error: err instanceof Error ? err.message : 'Invalid settings JSON',
      };
    }
  });

  // DPAPI Stream Key secrets (never returned to Renderer)
  ipcMain.handle('secrets:set-stream-key', (_ev, targetId: string, rawKey: string) => {
    sidecarManager.registerSecret(rawKey);
    return settingsStore.setStreamKey(String(targetId), String(rawKey));
  });
  ipcMain.handle('secrets:has-stream-key', (_ev, targetId: string) => ({
    exists: settingsStore.hasStreamKey(String(targetId)),
  }));
  ipcMain.handle('secrets:clear-stream-key', (_ev, targetId: string) => {
    settingsStore.clearStreamKey(String(targetId));
    return { ok: true };
  });
  ipcMain.handle(
    'stream:start',
    async (_ev, payload: StreamStartRequestWithoutKey & { targetId: string }) => {
      const key = settingsStore.getDecryptedStreamKey(payload.targetId) ?? '';
      return sidecarManager.dispatchControlMessage(
        {
          type: 'stream_config',
          action: 'start',
          platform: payload.platform,
          rtmpUrl: payload.rtmpUrl,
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
    const res = await dialog.showOpenDialog({
      filters: [{ name: 'VRM Avatar', extensions: ['vrm'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const p = res.filePaths[0];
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
    const res = await dialog.showOpenDialog({
      filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const p = res.filePaths[0];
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
    const res = await dialog.showOpenDialog({
      filters: [{ name: 'ONNX Model', extensions: ['onnx'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const modelPath = res.filePaths[0];
    const manifestPath = `${modelPath}.json`;
    const hasManifest = fs.existsSync(manifestPath);
    return {
      path: modelPath,
      manifestPath: hasManifest ? manifestPath : null,
      manifestJson: hasManifest ? fs.readFileSync(manifestPath, 'utf8') : null,
    };
  });
  ipcMain.handle('recording:pick-output-dir', async () => {
    const res = await dialog.showOpenDialog({
      defaultPath: path.join(app.getPath('videos'), 'Fake Visual'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    return res.filePaths[0];
  });

  // Window, Locale, Tray & Driver URL allowlist
  ipcMain.handle('window:set-always-on-top', (_ev, enabled: boolean) => {
    const flag = Boolean(enabled);
    mainWindow?.setAlwaysOnTop(flag);
    settingsStore.saveSettings({ alwaysOnTop: flag });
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
  ipcMain.handle('updater:install', () => {
    if (app.isPackaged) {
      isQuitting = true;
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
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'media' || permission === 'mediaKeySystem');
    });

    settingsStore = new SettingsStore(app.getPath('userData'));
    sidecarManager = new PythonSidecarManager({
      isPackaged: app.isPackaged,
      projectRoot: PROJECT_ROOT,
      resourcesPath: process.resourcesPath,
      callbacks: {
        onLog: (line) => mainWindow?.webContents.send('sidecar:on-log', line),
        onStatus: (ev) => mainWindow?.webContents.send('sidecar:on-status', ev),
      },
    });

    configureUpdater();
    registerIpcHandlers();
    createTray();
    mainWindow = createMainWindow();
    void sidecarManager.start();
  });

  app.on('before-quit', async (event) => {
    if (isQuitting) return;
    event.preventDefault();
    isQuitting = true;
    await sidecarManager?.stop();
    tray?.destroy();
    tray = null;
    app.quit();
  });

  app.on('window-all-closed', () => {
    if (!settingsStore?.getCachedSettings(normalizeLocale(app.getLocale())).minimizeToTray) {
      app.quit();
    }
  });
}
