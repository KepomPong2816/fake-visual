import {
  Bug,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  Info,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { LOCALE_DISPLAY_NAMES, SUPPORTED_LOCALES, useI18n } from '../i18n';
import { getBridge } from '../services/bridge';
import { useStudio } from '../state/studioStore';
import type { SupportedLocale } from '../types/studio';

export function SettingsPanel() {
  const { t } = useI18n();
  const {
    settings,
    updateSettings,
    setLanguage,
    webcams,
    selectedWebcamId,
    setSelectedWebcamId,
    audioInputs,
    audioOutputs,
    setResetModalOpen,
    setOnboardingOpen,
    setShortcutsModalOpen,
    setAboutModalOpen,
    toggleAlwaysOnTop,
    reconnectDevices,
    updaterEvent,
    checkForUpdates,
    downloadUpdate,
    quitAndInstall,
    pushToast,
  } = useStudio();

  const bridge = getBridge();

  const handleExport = async () => {
    try {
      const res = await bridge.exportSettings();
      if (res.error) {
        pushToast('error', res.error);
      } else if (!res.canceled) {
        pushToast('success', t('devices.exportedToast'));
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleImport = async () => {
    try {
      const res = await bridge.importSettings();
      if (res.canceled) return;
      if (res.settings) {
        updateSettings(() => ({
          ...res.settings!,
          audio: { ...res.settings!.audio, monitorEnabled: false },
        }));
        pushToast('success', t('devices.importedToast'));
      } else if (res.error) {
        pushToast('error', res.error);
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-4">
      {/* Devices */}
      <section className="space-y-2.5 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t('devices.section')}
          </h3>
          <button
            type="button"
            onClick={reconnectDevices}
            title={t('settings.refreshDevices')}
            aria-label={t('settings.refreshDevices')}
            className="flex items-center gap-1 rounded border border-[#2C364C] bg-[#121722] px-2 py-0.5 text-[10px] text-slate-300 hover:border-indigo-500 hover:text-white"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{t('settings.refreshDevices')}</span>
          </button>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-300">{t('devices.webcam')}</span>
          <select
            value={selectedWebcamId ?? ''}
            onChange={(e) => setSelectedWebcamId(e.target.value || null)}
            className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="">{t('devices.systemDefault')}</option>
            {webcams.map((cam, i) => (
              <option key={cam.deviceId || i} value={cam.deviceId}>
                {cam.label || `${t('devices.webcam')} ${i + 1}`}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-300">{t('devices.inputMic')}</span>
          <select
            value={settings.audio.inputDeviceName ?? ''}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                audio: { ...prev.audio, inputDeviceName: e.target.value || null },
              }))
            }
            className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="">{t('devices.systemDefault')}</option>
            {audioInputs.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-300">{t('devices.outputMic')}</span>
          <select
            value={settings.audio.outputDeviceName ?? ''}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                audio: { ...prev.audio, outputDeviceName: e.target.value || null },
              }))
            }
            className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="">{t('transport.standby')}</option>
            {audioOutputs.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-300">{t('devices.monitorOut')}</span>
          <select
            value={settings.audio.monitorOutputName ?? ''}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                audio: { ...prev.audio, monitorOutputName: e.target.value || null },
              }))
            }
            className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="">{t('devices.systemDefault')}</option>
            {audioOutputs.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      {/* Language & Window */}
      <section className="space-y-2.5 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <label className="block space-y-1 text-xs">
          <span className="flex items-center gap-1.5 text-slate-300">
            <Globe className="h-3.5 w-3.5 text-indigo-400" />
            {t('common.language')}
          </span>
          <select
            aria-label={t('common.language')}
            value={settings.language}
            onChange={(e) => setLanguage(e.target.value as SupportedLocale)}
            className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100"
          >
            {SUPPORTED_LOCALES.map((loc) => (
              <option key={loc} value={loc}>
                {LOCALE_DISPLAY_NAMES[loc]} ({loc})
              </option>
            ))}
          </select>
        </label>

        <label className="flex cursor-pointer items-center justify-between text-xs text-slate-200">
          <span>{t('transport.alwaysOnTop')}</span>
          <input
            type="checkbox"
            checked={settings.alwaysOnTop}
            onChange={() => void toggleAlwaysOnTop()}
            className="h-4 w-4 accent-indigo-500"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between text-xs text-slate-200">
          <span>{t('devices.minimizeToTray')}</span>
          <input
            type="checkbox"
            checked={settings.minimizeToTray}
            onChange={(e) =>
              updateSettings((prev) => ({ ...prev, minimizeToTray: e.target.checked }))
            }
            className="h-4 w-4 accent-indigo-500"
          />
        </label>
      </section>

      {/* Updates */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('settings.updatesSection')}
        </span>

        <label className="flex cursor-pointer items-center justify-between text-xs text-slate-200">
          <span>{t('devices.autoUpdateCheck')}</span>
          <input
            type="checkbox"
            checked={settings.autoUpdateCheck}
            onChange={(e) =>
              updateSettings((prev) => ({ ...prev, autoUpdateCheck: e.target.checked }))
            }
            className="h-4 w-4 accent-indigo-500"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => void checkForUpdates()}
            disabled={updaterEvent.state === 'checking' || updaterEvent.state === 'downloading'}
            className="rounded-lg border border-[#2C364C] bg-[#121722] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-indigo-500 disabled:opacity-50"
          >
            {t('devices.checkUpdatesNow')}
          </button>
          <button
            type="button"
            onClick={() => void bridge.openDriverUrl('releases')}
            className="flex items-center gap-1 rounded-lg border border-[#2C364C] bg-[#121722] px-2 py-1 text-[10px] text-slate-300 hover:border-indigo-500 hover:text-white"
          >
            <span>{t('settings.openReleases')}</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>

        {updaterEvent.state === 'checking' && (
          <p className="text-[10px] text-slate-400">{t('devices.updateChecking')}</p>
        )}
        {updaterEvent.state === 'not-available' && (
          <p className="text-[10px] text-emerald-400">{t('devices.updateUpToDate')}</p>
        )}
        {updaterEvent.state === 'available' && (
          <button
            type="button"
            onClick={() => void downloadUpdate()}
            className="w-full rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500"
          >
            {t('devices.updateDownload')} ({updaterEvent.version})
          </button>
        )}
        {updaterEvent.state === 'downloading' && (
          <p className="text-[10px] text-indigo-300">
            {t('devices.updateDownloading', { percent: updaterEvent.percent ?? 0 })}
          </p>
        )}
        {updaterEvent.state === 'downloaded' && (
          <button
            type="button"
            onClick={quitAndInstall}
            className="w-full rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500"
          >
            {t('devices.updateRestart')}
          </button>
        )}
        {updaterEvent.state === 'error' && updaterEvent.message && (
          <p className="text-[10px] text-rose-300">{updaterEvent.message}</p>
        )}
      </section>

      {/* Help & Troubleshooting */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('settings.helpSection')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setOnboardingOpen(true)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] px-2 py-1.5 text-[11px] text-slate-200 hover:border-indigo-500"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="truncate">{t('settings.setupGuide')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShortcutsModalOpen(true)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] px-2 py-1.5 text-[11px] text-slate-200 hover:border-indigo-500"
          >
            <Keyboard className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
            <span className="truncate">{t('settings.shortcuts')}</span>
          </button>
          <button
            type="button"
            onClick={() => void bridge.openLogsFolder()}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] px-2 py-1.5 text-[11px] text-slate-200 hover:border-indigo-500"
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="truncate">{t('diagnostics.openLogsFolder')}</span>
          </button>
          <button
            type="button"
            onClick={() => void bridge.exportErrorLog()}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] px-2 py-1.5 text-[11px] text-slate-200 hover:border-indigo-500"
          >
            <Download className="h-3.5 w-3.5 shrink-0 text-sky-300" />
            <span className="truncate">{t('diagnostics.exportErrorLog')}</span>
          </button>
          <button
            type="button"
            onClick={() => void bridge.openDriverUrl('bugReport')}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] px-2 py-1.5 text-[11px] text-slate-200 hover:border-rose-500"
          >
            <Bug className="h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span className="truncate">{t('settings.reportBug')}</span>
          </button>
          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] px-2 py-1.5 text-[11px] text-slate-200 hover:border-indigo-500"
          >
            <Info className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
            <span className="truncate">{t('settings.aboutLicenses')}</span>
          </button>
        </div>
      </section>

      {/* Export / Import / Reset */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('devices.settingsBackup')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void handleExport()}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-500"
          >
            <Download className="h-3.5 w-3.5" />
            {t('devices.exportSettings')}
          </button>
          <button
            type="button"
            onClick={() => void handleImport()}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-500"
          >
            <Upload className="h-3.5 w-3.5" />
            {t('devices.importSettings')}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setResetModalOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 py-1.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/25"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t('devices.resetDefaults')}
        </button>
      </section>
    </div>
  );
}
