import {
  Camera,
  Circle,
  Columns2,
  Compass,
  Globe,
  Mic,
  MicOff,
  Pin,
  Radio,
  Terminal,
  Video,
} from 'lucide-react';
import { LOCALE_DISPLAY_NAMES, SUPPORTED_LOCALES, useI18n } from '../i18n';
import { useStudio } from '../state/studioStore';
import type { SupportedLocale } from '../types/studio';
import { LevelMeter } from './LevelMeter';

export function TransportBar() {
  const { t } = useI18n();
  const {
    settings,
    setLanguage,
    telemetry,
    sidecarStatus,
    softMuted,
    toggleSoftMute,
    calibrateAndReset,
    toggleAlwaysOnTop,
    togglePip,
    setStudioModeEnabled,
    diagnosticsOpen,
    setDiagnosticsOpen,
    toggleVcam,
    toggleRecord,
    toggleStream,
  } = useStudio();

  const engineOnline = sidecarStatus === 'running';

  const formatDuration = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const hh = String(Math.floor(s / 3600)).padStart(2, '0');
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  };

  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#1E2636] bg-[#121722] px-3 py-2">
      {/* Primary broadcast pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => void toggleStream()}
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            telemetry.streaming
              ? 'border-rose-500 bg-rose-600 text-white'
              : engineOnline
                ? 'border-[#2C364C] bg-[#171D2B] text-slate-200 hover:border-rose-500'
                : 'border-[#1E2636] bg-[#171D2B]/60 text-slate-400'
          }`}
        >
          <Radio className="h-3.5 w-3.5" />
          <span>
            {telemetry.streaming
              ? `${t('transport.stopStream')} ${Math.round(telemetry.streamBitrateKbps)}k`
              : t('transport.stream')}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleRecord}
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            telemetry.recording
              ? 'border-rose-500 bg-rose-600 text-white'
              : engineOnline
                ? 'border-[#2C364C] bg-[#171D2B] text-slate-200 hover:border-rose-500'
                : 'border-[#1E2636] bg-[#171D2B]/60 text-slate-400'
          }`}
        >
          <Circle className="h-3.5 w-3.5" />
          <span>
            {telemetry.recording
              ? `${t('transport.stopRecord')} ${formatDuration(telemetry.recordingDurationSec)}`
              : t('transport.record')}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleVcam}
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            telemetry.vcamActive
              ? 'border-emerald-500 bg-emerald-600 text-white'
              : engineOnline
                ? 'border-[#2C364C] bg-[#171D2B] text-slate-200 hover:border-emerald-500'
                : 'border-[#1E2636] bg-[#171D2B]/60 text-slate-400'
          }`}
        >
          <Video className="h-3.5 w-3.5" />
          <span>{telemetry.vcamActive ? t('transport.stopVcam') : t('transport.vcam')}</span>
        </button>

        <button
          type="button"
          onClick={() => setStudioModeEnabled(!settings.studioMode.enabled)}
          className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            settings.studioMode.enabled
              ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
              : 'border-[#2C364C] bg-[#171D2B] text-slate-300 hover:text-white'
          }`}
        >
          <Columns2 className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">{t('scenes.studioMode')}</span>
        </button>

        <button
          type="button"
          onClick={toggleSoftMute}
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            softMuted
              ? 'border-amber-500 bg-amber-500/25 text-amber-100'
              : 'border-[#2C364C] bg-[#171D2B] text-slate-200 hover:border-amber-500/60'
          }`}
        >
          {softMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          <span>{softMuted ? t('transport.unmute') : t('transport.softMute')}</span>
        </button>

        <button
          type="button"
          onClick={calibrateAndReset}
          className="flex items-center gap-1.5 rounded-full border border-[#2C364C] bg-[#171D2B] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <Compass className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">{t('transport.calibrate')}</span>
        </button>

        <button
          type="button"
          onClick={togglePip}
          aria-label={t('transport.pip')}
          title={t('transport.pip')}
          className={`flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            settings.pipVisible
              ? 'border-indigo-500/70 bg-indigo-500/15 text-indigo-100'
              : 'border-[#2C364C] bg-[#171D2B] text-slate-400'
          }`}
        >
          <Camera className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => void toggleAlwaysOnTop()}
          aria-label={t('transport.alwaysOnTop')}
          title={t('transport.alwaysOnTop')}
          className={`flex items-center rounded-full border p-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            settings.alwaysOnTop
              ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
              : 'border-[#2C364C] bg-[#171D2B] text-slate-400 hover:text-white'
          }`}
        >
          <Pin className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Live telemetry + Logs + Locale */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="hidden items-center gap-2.5 md:flex">
          <LevelMeter label={t('transport.inputLabel')} db={telemetry.inputDb} compact />
          <LevelMeter
            label={t('transport.outputLabel')}
            db={telemetry.outputDb}
            muted={softMuted || telemetry.onnxFailClosed}
            compact
          />
        </div>

        <span className="hidden font-mono text-[11px] tabular-nums text-slate-400 xl:inline">
          {t('transport.vcamTelemetry', {
            fps: telemetry.vcamFps,
            drops: telemetry.vcamDroppedFrames,
          })}
        </span>

        {!engineOnline && (
          <span className="rounded-full border border-[#2C364C] bg-[#171D2B] px-2 py-0.5 text-[10px] text-slate-400">
            {t('transport.engineOffline')}
          </span>
        )}

        <button
          type="button"
          onClick={() => setDiagnosticsOpen(!diagnosticsOpen)}
          aria-label={t('diagnostics.title')}
          title={t('diagnostics.title')}
          className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
            diagnosticsOpen
              ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
              : 'border-[#2C364C] bg-[#171D2B] text-slate-300 hover:text-white'
          }`}
        >
          <Terminal className="h-3 w-3" />
          <span className="hidden sm:inline">{t('diagnostics.title')}</span>
        </button>

        <label className="flex items-center gap-1 text-slate-400">
          <Globe className="h-3.5 w-3.5" />
          <select
            aria-label={t('common.language')}
            value={settings.language}
            onChange={(e) => setLanguage(e.target.value as SupportedLocale)}
            className="rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2 py-1 text-[11px] text-slate-200"
          >
            {SUPPORTED_LOCALES.map((loc) => (
              <option key={loc} value={loc}>
                {loc.toUpperCase()} — {LOCALE_DISPLAY_NAMES[loc]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </footer>
  );
}
