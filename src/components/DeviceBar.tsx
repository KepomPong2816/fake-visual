import { useState } from 'react';
import {
  Download,
  FolderOpen,
  Globe,
  KeyRound,
  RotateCcw,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { RTMP_DEFAULT_URLS } from '../constants/presets';
import { LOCALE_DISPLAY_NAMES, SUPPORTED_LOCALES, useI18n } from '../i18n';
import { getBridge } from '../services/bridge';
import { useStudio } from '../state/studioStore';
import type {
  EncoderOption,
  RecordingFormat,
  StreamPlatform,
  SupportedLocale,
  VirtualCamResolution,
} from '../types/studio';

const VCAM_RES_OPTIONS: VirtualCamResolution[] = ['480p30', '720p30', '1080p30'];

export function DeviceBar() {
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
    telemetry,
    setResetModalOpen,
    hasStreamKey,
    streamKeySet,
    streamKeyClear,
    updaterEvent,
    checkForUpdates,
    downloadUpdate,
    quitAndInstall,
    pushToast,
  } = useStudio();
  const [streamKeyInput, setStreamKeyInput] = useState('');

  const bridge = getBridge();

  const handleSaveKey = async () => {
    if (!streamKeyInput.trim()) return;
    await streamKeySet(streamKeyInput.trim());
    setStreamKeyInput('');
    pushToast('success', t('broadcast.streamKeySaved'));
  };

  const handleExport = async () => {
    const res = await bridge.exportSettings();
    if (!res.canceled) pushToast('success', t('devices.exportedToast'));
  };

  const handleImport = async () => {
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
  };

  const formatOptions: RecordingFormat[] =
    settings.recording.mode === 'audio_only' ? ['wav', 'm4a'] : ['mkv', 'mp4'];

  return (
    <div className="space-y-4">
      {/* Devices */}
      <section className="space-y-2.5 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('devices.section')}
        </h3>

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

      {/* Virtual Camera */}
      <section className="space-y-2.5 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <Video className="h-3.5 w-3.5" />
            {t('broadcast.vcamSection')}
          </span>
          <span className="font-mono text-[10px] tabular-nums text-slate-400">
            {t('transport.vcamTelemetry', {
              fps: telemetry.vcamFps,
              drops: telemetry.vcamDroppedFrames,
            })}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {VCAM_RES_OPTIONS.map((res) => {
            const active = settings.virtualCam.resolution === res;
            return (
              <button
                key={res}
                type="button"
                onClick={() =>
                  updateSettings((prev) => ({
                    ...prev,
                    virtualCam: { ...prev.virtualCam, resolution: res },
                  }))
                }
                className={`flex flex-col items-center rounded-lg border py-1.5 text-[11px] font-medium ${
                  active
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                    : 'border-[#1E2636] bg-[#121722] text-slate-300 hover:text-white'
                }`}
              >
                <span>{res}</span>
                {res === '1080p30' && (
                  <span className="text-[9px] font-semibold text-amber-400">
                    {t('broadcast.highGpuBadge')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center justify-between text-xs text-slate-200">
          <span>{t('broadcast.mirrorOutput')}</span>
          <input
            type="checkbox"
            checked={settings.virtualCam.mirrorOutput}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                virtualCam: { ...prev.virtualCam, mirrorOutput: e.target.checked },
              }))
            }
            className="h-4 w-4 accent-indigo-500"
          />
        </label>
      </section>

      {/* WebGL Performance Mode */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('broadcast.perfSection')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(['smooth_60', 'performance_30'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => updateSettings((prev) => ({ ...prev, performanceMode: mode }))}
              className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                settings.performanceMode === mode
                  ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                  : 'border-[#1E2636] bg-[#121722] text-slate-300'
              }`}
            >
              {mode === 'smooth_60' ? t('broadcast.smooth60') : t('broadcast.perfMode')}
            </button>
          ))}
        </div>
      </section>

      {/* Recording */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('broadcast.recSection')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(['video_audio', 'audio_only'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              disabled={telemetry.recording}
              onClick={() =>
                updateSettings((prev) => ({
                  ...prev,
                  recording: {
                    ...prev.recording,
                    mode,
                    format: mode === 'audio_only' ? 'wav' : 'mkv',
                  },
                }))
              }
              className={`rounded-lg border py-1.5 text-[11px] font-medium disabled:opacity-50 ${
                settings.recording.mode === mode
                  ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                  : 'border-[#1E2636] bg-[#121722] text-slate-300'
              }`}
            >
              {mode === 'video_audio'
                ? t('broadcast.recModeVideo')
                : t('broadcast.recModeAudio')}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-[11px]">
            <span className="text-slate-400">{t('broadcast.recFormat')}</span>
            <select
              disabled={telemetry.recording}
              value={settings.recording.format}
              onChange={(e) =>
                updateSettings((prev) => ({
                  ...prev,
                  recording: {
                    ...prev.recording,
                    format: e.target.value as RecordingFormat,
                  },
                }))
              }
              className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2 py-1 text-xs text-slate-100 disabled:opacity-50"
            >
              {formatOptions.map((fmt) => (
                <option key={fmt} value={fmt}>
                  .{fmt}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-[11px]">
            <span className="text-slate-400">{t('broadcast.encoder')}</span>
            <select
              disabled={telemetry.recording}
              value={settings.recording.encoder}
              onChange={(e) =>
                updateSettings((prev) => ({
                  ...prev,
                  recording: {
                    ...prev.recording,
                    encoder: e.target.value as EncoderOption,
                  },
                }))
              }
              className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2 py-1 text-xs text-slate-100 disabled:opacity-50"
            >
              <option value="auto">{t('broadcast.encoderAuto')}</option>
              <option value="nvenc">NVENC</option>
              <option value="amf">AMF</option>
              <option value="qsv">QSV</option>
              <option value="libx264">libx264</option>
            </select>
          </label>
        </div>
        <button
          type="button"
          disabled={telemetry.recording}
          onClick={async () => {
            const dir = await bridge.pickRecordingDir();
            if (dir) {
              updateSettings((prev) => ({
                ...prev,
                recording: { ...prev.recording, outputDir: dir },
              }));
            }
          }}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#1E2636] bg-[#121722] px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-indigo-500"
        >
          <span className="truncate">
            {settings.recording.outputDir || t('broadcast.recDirDefault')}
          </span>
          <FolderOpen className="h-3.5 w-3.5 shrink-0" />
        </button>
      </section>

      {/* RTMP Streaming */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('broadcast.streamSection')}
        </span>
        <select
          aria-label={t('broadcast.platform')}
          disabled={telemetry.streaming}
          value={settings.streaming.platform}
          onChange={(e) => {
            const platform = e.target.value as StreamPlatform;
            updateSettings((prev) => ({
              ...prev,
              streaming: {
                ...prev.streaming,
                platform,
                rtmpUrl: RTMP_DEFAULT_URLS[platform],
              },
            }));
          }}
          className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-50"
        >
          <option value="youtube">{t('broadcast.platformYoutube')}</option>
          <option value="twitch">{t('broadcast.platformTwitch')}</option>
          <option value="custom">{t('broadcast.platformCustom')}</option>
        </select>

        <input
          type="text"
          aria-label={t('broadcast.rtmpUrl')}
          disabled={telemetry.streaming}
          value={settings.streaming.rtmpUrl}
          onChange={(e) =>
            updateSettings((prev) => ({
              ...prev,
              streaming: { ...prev.streaming, rtmpUrl: e.target.value },
            }))
          }
          placeholder="rtmps://..."
          className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 font-mono text-[11px] text-slate-100 disabled:opacity-50"
        />

        <div className="flex gap-1.5">
          <input
            type="password"
            aria-label={t('broadcast.streamKey')}
            disabled={telemetry.streaming}
            value={streamKeyInput}
            onChange={(e) => setStreamKeyInput(e.target.value)}
            placeholder={t('broadcast.streamKeyPlaceholder')}
            className="min-w-0 flex-1 rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100 disabled:opacity-50"
          />
          <button
            type="button"
            disabled={telemetry.streaming}
            onClick={() => void handleSaveKey()}
            className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5" />
          </button>
          {hasStreamKey && (
            <button
              type="button"
              onClick={() => void streamKeyClear()}
              aria-label={t('broadcast.streamKeyClear')}
              className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 text-rose-300 hover:bg-rose-500/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <p className="text-[10px] text-slate-400">
          {hasStreamKey ? t('broadcast.streamKeySaved') : t('broadcast.streamKeyPrivacy')}
        </p>
      </section>

      {/* Language & System */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => void checkForUpdates()}
            disabled={updaterEvent.state === 'checking' || updaterEvent.state === 'downloading'}
            className="rounded-lg border border-[#2C364C] bg-[#121722] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-indigo-500 disabled:opacity-50"
          >
            {t('devices.checkUpdatesNow')}
          </button>
          {updaterEvent.state === 'checking' && (
            <span className="text-[10px] text-slate-400">{t('devices.updateChecking')}</span>
          )}
          {updaterEvent.state === 'not-available' && (
            <span className="text-[10px] text-emerald-400">{t('devices.updateUpToDate')}</span>
          )}
          {updaterEvent.state === 'available' && (
            <button
              type="button"
              onClick={() => void downloadUpdate()}
              className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-medium text-white hover:bg-indigo-500"
            >
              {t('devices.updateDownload')} ({updaterEvent.version})
            </button>
          )}
          {updaterEvent.state === 'downloading' && (
            <span className="text-[10px] text-indigo-300">
              {t('devices.updateDownloading', { percent: updaterEvent.percent ?? 0 })}
            </span>
          )}
          {updaterEvent.state === 'downloaded' && (
            <button
              type="button"
              onClick={quitAndInstall}
              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-medium text-white hover:bg-emerald-500"
            >
              {t('devices.updateRestart')}
            </button>
          )}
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
