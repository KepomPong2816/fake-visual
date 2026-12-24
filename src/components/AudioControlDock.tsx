import { useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  FolderOpen,
  Headphones,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { BUILTIN_VOICE_PRESETS, SAMPLE_ONNX_MANIFEST_JSON } from '../constants/presets';
import { useI18n } from '../i18n';
import { getBridge } from '../services/bridge';
import { useStudio } from '../state/studioStore';
import type { AudioBufferSize } from '../types/studio';
import { LevelMeter } from './LevelMeter';

const BUFFER_OPTIONS: AudioBufferSize[] = [256, 512, 1024];

export function AudioControlDock() {
  const { t } = useI18n();
  const {
    settings,
    updateSettings,
    applyVoicePreset,
    saveCustomVoicePreset,
    renameCustomVoicePreset,
    deleteCustomVoicePreset,
    telemetry,
    sidecarStatus,
    softMuted,
    onnxStatus,
    onnxError,
    pushToast,
  } = useStudio();

  const [newPresetName, setNewPresetName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [copiedManifest, setCopiedManifest] = useState(false);

  const handleSaveCustom = () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    saveCustomVoicePreset(trimmed);
    setNewPresetName('');
  };

  const handleCopySampleManifest = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_ONNX_MANIFEST_JSON);
      setCopiedManifest(true);
      window.setTimeout(() => setCopiedManifest(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePickOnnx = async () => {
    const picked = await getBridge().pickOnnxModel();
    if (!picked) return;
    updateSettings((prev) => ({
      ...prev,
      audio: {
        ...prev.audio,
        activePresetId: 'onnx_custom',
        onnxModelPath: picked.path,
      },
    }));
    pushToast('info', picked.path);
  };

  return (
    <div className="space-y-4">
      {/* Live VU meters */}
      <div className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <LevelMeter label={t('transport.inputLabel')} db={telemetry.inputDb} />
        <LevelMeter
          label={t('transport.outputLabel')}
          db={telemetry.outputDb}
          muted={softMuted || telemetry.onnxFailClosed}
        />
        {softMuted && (
          <p className="text-[11px] text-amber-300">{t('voice.softMuteActive')}</p>
        )}
      </div>

      {/* 9 Built-in Presets */}
      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('voice.builtinPresets')}
        </h3>
        <div className="grid grid-cols-3 gap-1.5">
          {BUILTIN_VOICE_PRESETS.map((preset) => {
            const active = settings.audio.activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyVoicePreset(preset.id)}
                className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  active
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                    : 'border-[#1E2636] bg-[#171D2B] text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                <span className="block truncate">{t(`presets.${preset.id}`)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Custom Voice Presets CRUD */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('voice.customPresets')}
        </h3>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={newPresetName}
            onChange={(e) => setNewPresetName(e.target.value)}
            placeholder={t('voice.customNamePlaceholder')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveCustom();
            }}
            className="min-w-0 flex-1 rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1 text-xs text-slate-100 outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={handleSaveCustom}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-3 w-3" />
            {t('common.save')}
          </button>
        </div>

        {settings.customVoicePresets.length === 0 ? (
          <p className="text-[11px] text-slate-500">{t('voice.customEmpty')}</p>
        ) : (
          <ul className="space-y-1">
            {settings.customVoicePresets.map((preset) => {
              const active = settings.audio.activePresetId === preset.id;
              return (
                <li
                  key={preset.id}
                  className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1 text-xs ${
                    active
                      ? 'border-indigo-500 bg-indigo-500/15 text-indigo-100'
                      : 'border-[#1E2636] bg-[#121722] text-slate-300'
                  }`}
                >
                  {renamingId === preset.id ? (
                    <form
                      className="flex flex-1 gap-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        renameCustomVoicePreset(preset.id, renameText);
                        setRenamingId(null);
                      }}
                    >
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        autoFocus
                        className="min-w-0 flex-1 rounded border border-indigo-500 bg-[#0B0E14] px-1.5 py-0.5 text-xs text-white"
                      />
                      <button type="submit" className="text-emerald-400">
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => applyVoicePreset(preset.id)}
                      className="min-w-0 flex-1 truncate text-left"
                    >
                      {preset.name}
                    </button>
                  )}
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      aria-label={t('common.rename')}
                      onClick={() => {
                        setRenamingId(preset.id);
                        setRenameText(preset.name);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-[#1E2636] hover:text-white"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={t('common.delete')}
                      onClick={() => deleteCustomVoicePreset(preset.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* DSP Sliders & Voice Cleanup */}
      <section className="space-y-3 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <label className="flex cursor-pointer items-center justify-between gap-2">
          <div>
            <span className="block text-xs font-medium text-slate-200">
              {t('voice.cleanup')}
            </span>
            <span className="block text-[10px] text-slate-400">{t('voice.cleanupHint')}</span>
          </div>
          <input
            type="checkbox"
            checked={settings.audio.voiceCleanup}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                audio: { ...prev.audio, voiceCleanup: e.target.checked },
              }))
            }
            className="h-4 w-4 rounded accent-indigo-500"
          />
        </label>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-300">{t('voice.pitch')}</span>
            <span className="font-mono tabular-nums text-indigo-300">
              {settings.audio.pitchSemitones > 0 ? '+' : ''}
              {settings.audio.pitchSemitones.toFixed(1)} st
            </span>
          </div>
          <input
            type="range"
            min={-12}
            max={12}
            step={0.1}
            value={settings.audio.pitchSemitones}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                audio: { ...prev.audio, pitchSemitones: Number(e.target.value) },
              }))
            }
            className="studio-slider w-full"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-300">{t('voice.formant')}</span>
            <span className="font-mono tabular-nums text-indigo-300">
              {settings.audio.formantShift > 0 ? '+' : ''}
              {settings.audio.formantShift.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={-0.5}
            max={0.5}
            step={0.01}
            value={settings.audio.formantShift}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                audio: { ...prev.audio, formantShift: Number(e.target.value) },
              }))
            }
            className="studio-slider w-full"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-300">{t('voice.noiseGate')}</span>
            <span className="font-mono tabular-nums text-slate-300">
              {settings.audio.noiseGateDb} dBFS
            </span>
          </div>
          <input
            type="range"
            min={-70}
            max={-15}
            step={1}
            value={settings.audio.noiseGateDb}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                audio: { ...prev.audio, noiseGateDb: Number(e.target.value) },
              }))
            }
            className="studio-slider w-full"
          />
        </div>
      </section>

      {/* Audio Buffer Selector */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('voice.bufferSize')}
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {BUFFER_OPTIONS.map((size) => {
            const active = settings.audio.bufferSize === size;
            return (
              <button
                key={size}
                type="button"
                onClick={() =>
                  updateSettings((prev) => ({
                    ...prev,
                    audio: { ...prev.audio, bufferSize: size },
                  }))
                }
                className={`rounded-lg border px-1.5 py-1.5 text-[10px] font-medium transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                    : 'border-[#1E2636] bg-[#121722] text-slate-300 hover:text-white'
                }`}
              >
                {t(`voice.buffer${size}`)}
              </button>
            );
          })}
        </div>
      </section>

      {/* ONNX Custom Panel */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            <span>{t('voice.onnxTitle')}</span>
          </div>
          {onnxError && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-medium text-rose-300">
              <ShieldAlert className="h-3 w-3" />
              {t('voice.onnxFailClosedBadge')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => void handlePickOnnx()}
            className="flex items-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-500"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {t('voice.onnxPick')}
          </button>
          <button
            type="button"
            onClick={() => void handleCopySampleManifest()}
            className="flex items-center gap-1.5 rounded-lg border border-[#2C364C] bg-[#121722] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-500"
          >
            {copiedManifest ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedManifest ? t('common.copied') : t('voice.onnxCopySample')}
          </button>
        </div>

        <div className="rounded-lg border border-[#1E2636] bg-[#0B0E14] p-2 text-[11px] text-slate-400">
          {onnxStatus?.loaded ? (
            <div className="space-y-1 font-mono text-[10px]">
              <div className="text-emerald-400">
                {onnxStatus.manifestFound
                  ? t('voice.onnxManifestFound')
                  : t('voice.onnxManifestMissing')}
              </div>
              <div>
                {t('voice.onnxProvider')}: {onnxStatus.provider ?? '-'}
              </div>
              <div>
                {t('voice.onnxSampleRate')}: {onnxStatus.sampleRate ?? 48000} Hz
              </div>
              <div>
                {t('voice.onnxBlockSize')}: {onnxStatus.blockSize ?? 1024}
              </div>
            </div>
          ) : (
            <span>{settings.audio.onnxModelPath ?? t('voice.onnxNoModel')}</span>
          )}
        </div>
      </section>

      {/* Monitor Safety Section (ALWAYS OFF on launch) */}
      <section className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
        <label className="flex cursor-pointer items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Headphones className="h-4 w-4 text-amber-400" />
            <span className="text-xs font-medium text-amber-100">
              {t('voice.monitorWarning')}
            </span>
          </div>
          <input
            type="checkbox"
            checked={settings.audio.monitorEnabled}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                audio: { ...prev.audio, monitorEnabled: e.target.checked },
              }))
            }
            className="h-4 w-4 rounded accent-amber-500"
          />
        </label>
        <p className="text-[10px] text-amber-200/80">{t('voice.monitorCaution')}</p>
      </section>

      {sidecarStatus !== 'running' && (
        <p className="text-[10px] text-slate-500">{t('voice.sidecarOfflineHint')}</p>
      )}
    </div>
  );
}
