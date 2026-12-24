import { useState } from 'react';
import { FolderOpen, KeyRound, Trash2, Video } from 'lucide-react';
import { RTMP_DEFAULT_URLS } from '../constants/presets';
import { useI18n } from '../i18n';
import { getBridge } from '../services/bridge';
import { useStudio } from '../state/studioStore';
import type {
  EncoderOption,
  RecordingFormat,
  StreamPlatform,
  VirtualCamResolution,
} from '../types/studio';

const VCAM_RES_OPTIONS: VirtualCamResolution[] = ['480p30', '720p30', '1080p30'];

export function DeviceBar() {
  const { t } = useI18n();
  const {
    settings,
    updateSettings,
    telemetry,
    hasStreamKey,
    streamKeySet,
    streamKeyClear,
    pushToast,
  } = useStudio();
  const [streamKeyInput, setStreamKeyInput] = useState('');

  const bridge = getBridge();

  const isInvalidRtmpUrl =
    Boolean(settings.streaming.rtmpUrl.trim()) &&
    !/^rtmps?:\/\/[^/\s]+/i.test(settings.streaming.rtmpUrl.trim());

  const handleSaveKey = async () => {
    if (!streamKeyInput.trim()) return;
    try {
      await streamKeySet(streamKeyInput.trim());
      setStreamKeyInput('');
      pushToast('success', t('broadcast.streamKeySaved'));
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const formatOptions: RecordingFormat[] =
    settings.recording.mode === 'audio_only' ? ['wav', 'm4a'] : ['mkv', 'mp4'];

  return (
    <div className="space-y-4">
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
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={telemetry.recording}
            onClick={async () => {
              try {
                const dir = await bridge.pickRecordingDir();
                if (dir) {
                  updateSettings((prev) => ({
                    ...prev,
                    recording: { ...prev.recording, outputDir: dir },
                  }));
                }
              } catch (err) {
                pushToast('error', err instanceof Error ? err.message : String(err));
              }
            }}
            className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-[#1E2636] bg-[#121722] px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-indigo-500 disabled:opacity-50"
          >
            <span className="truncate">
              {settings.recording.outputDir || t('broadcast.recDirDefault')}
            </span>
            <FolderOpen className="h-3.5 w-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => {
              void bridge.openRecordingFolder().then((res) => {
                if (res && !res.ok && res.error) pushToast('error', res.error);
              }).catch((err) => {
                pushToast('error', err instanceof Error ? err.message : String(err));
              });
            }}
            title={t('settings.openRecordingFolder')}
            aria-label={t('settings.openRecordingFolder')}
            className="rounded-lg border border-[#2C364C] bg-[#121722] px-2.5 text-[10px] text-slate-300 hover:border-indigo-500 hover:text-white"
          >
            {t('settings.openRecordingFolder')}
          </button>
        </div>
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
          aria-invalid={isInvalidRtmpUrl}
          disabled={telemetry.streaming}
          value={settings.streaming.rtmpUrl}
          onChange={(e) =>
            updateSettings((prev) => ({
              ...prev,
              streaming: { ...prev.streaming, rtmpUrl: e.target.value },
            }))
          }
          placeholder="rtmps://..."
          className={`w-full rounded-lg border bg-[#0B0E14] px-2.5 py-1.5 font-mono text-[11px] text-slate-100 disabled:opacity-50 ${
            isInvalidRtmpUrl ? 'border-rose-500/70' : 'border-[#1E2636]'
          }`}
        />
        {isInvalidRtmpUrl && (
          <p className="text-[10px] text-rose-300">URL must start with rtmp:// or rtmps://</p>
        )}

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
              disabled={telemetry.streaming}
              onClick={() => {
                void streamKeyClear().catch((err) => {
                  pushToast('error', err instanceof Error ? err.message : String(err));
                });
              }}
              aria-label={t('broadcast.streamKeyClear')}
              className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 text-rose-300 hover:bg-rose-500/30 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <p className="text-[10px] text-slate-400">
          {hasStreamKey ? t('broadcast.streamKeySaved') : t('broadcast.streamKeyPrivacy')}
        </p>
      </section>
    </div>
  );
}
