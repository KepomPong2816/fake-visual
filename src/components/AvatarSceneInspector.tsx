import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FlipHorizontal,
  FolderOpen,
  Image as ImageIcon,
  Lock,
  RotateCcw,
  Sun,
  Unlock,
} from 'lucide-react';
import { BUILTIN_VOICE_PRESETS } from '../constants/presets';
import { useI18n } from '../i18n';
import { getBridge } from '../services/bridge';
import { useStudio } from '../state/studioStore';
import type {
  AvatarRenderMode,
  BackdropMode,
  EmotionOverrideId,
  FramingPreset,
  LightingPresetId,
  LipSyncMode,
  StudioPreviewQuality,
} from '../types/studio';

const LIGHT_PRESETS: Array<{ id: LightingPresetId; labelKey: string }> = [
  { id: 'broadcast_neutral', labelKey: 'lighting.broadcastNeutral' },
  { id: 'warm_studio', labelKey: 'lighting.warmStudio' },
  { id: 'cyber_neon_rim', labelKey: 'lighting.cyberNeonRim' },
];

const FRAMING_PRESETS: Array<{ id: FramingPreset; labelKey: string }> = [
  { id: 'closeup', labelKey: 'avatar.framingCloseup' },
  { id: 'bust', labelKey: 'avatar.framingBust' },
  { id: 'half_body', labelKey: 'avatar.framingHalf' },
];

const LIP_SYNC_MODES: Array<{ id: LipSyncMode; labelKey: string }> = [
  { id: 'hybrid', labelKey: 'avatar.hybrid' },
  { id: 'vision', labelKey: 'avatar.vision' },
  { id: 'audio', labelKey: 'avatar.audio' },
];

const EMOTIONS: Array<{ id: EmotionOverrideId; labelKey: string }> = [
  { id: 'happy', labelKey: 'avatar.exprHappy' },
  { id: 'angry', labelKey: 'avatar.exprAngry' },
  { id: 'sad', labelKey: 'avatar.exprSad' },
  { id: 'surprised', labelKey: 'avatar.exprSurprised' },
];

const BACKDROP_MODES: Array<{ id: BackdropMode; labelKey: string }> = [
  { id: 'studio_dark', labelKey: 'backdrop.studioDark' },
  { id: 'chroma_green', labelKey: 'backdrop.chromaGreen' },
  { id: 'chroma_blue', labelKey: 'backdrop.chromaBlue' },
  { id: 'custom_hex', labelKey: 'backdrop.customHex' },
  { id: 'custom_image', labelKey: 'backdrop.customImage' },
];

export function AvatarSceneInspector() {
  const { t } = useI18n();
  const {
    settings,
    updateSettings,
    previewScene,
    activeScene,
    updateSceneFraming,
    updateSceneLighting,
    setLightingPreset,
    updateSceneBackdrop,
    loadVrmAsset,
    vrmName,
    setBackdropImage,
    backdropImage,
    emotionOverride,
    toggleEmotion,
    calibrateAndReset,
    clearCalibration,
    sprites2d,
    setSprite2d,
    clearSprites2d,
    pushToast,
  } = useStudio();

  const handleUploadSprite = (slot: 'idle' | 'talk' | 'blink') => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.png,.webp,image/png,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) {
        pushToast(
          'error',
          t('backdrop.imageError', { reason: 'Image must be 20 MB or smaller.' }),
        );
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => {
        pushToast('error', t('backdrop.imageError', { reason: 'Failed to read image file.' }));
      };
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const dataUrl = reader.result;
        const probe = new Image();
        probe.onload = () => {
          if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
            setSprite2d(slot, dataUrl);
          } else {
            pushToast('error', t('backdrop.imageError', { reason: 'Invalid image dimensions.' }));
          }
        };
        probe.onerror = () => {
          pushToast('error', t('backdrop.imageError', { reason: 'Corrupt or unreadable image.' }));
        };
        probe.src = dataUrl;
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const [advLightOpen, setAdvLightOpen] = useState(false);
  const editedScene = settings.studioMode.enabled ? previewScene : activeScene;

  const handlePickVrm = async () => {
    try {
      const loaded = await getBridge().pickAndSaveVrm();
      if (!loaded) return;
      loadVrmAsset(loaded.bytes, loaded.fileName);
      pushToast('success', t('avatar.vrmLoaded', { name: loaded.fileName }));
    } catch (err) {
      pushToast(
        'error',
        t('avatar.vrmError', { reason: err instanceof Error ? err.message : String(err) }),
      );
    }
  };

  const handlePickBackdrop = async () => {
    try {
      const loaded = await getBridge().pickAndSaveBackdropImage();
      if (!loaded) return;
      setBackdropImage({
        bytes: loaded.bytes,
        mimeType: loaded.mimeType,
        fileName: loaded.fileName,
      });
      updateSceneBackdrop((prev) => ({ ...prev, mode: 'custom_image' }));
      pushToast('success', t('backdrop.imageLoaded', { name: loaded.fileName }));
    } catch (err) {
      pushToast(
        'error',
        t('backdrop.imageError', { reason: err instanceof Error ? err.message : String(err) }),
      );
    }
  };

  const lightChannels = [
    { key: 'key' as const, label: t('lighting.key') },
    { key: 'fill' as const, label: t('lighting.fill') },
    { key: 'rim' as const, label: t('lighting.rim') },
  ];

  return (
    <div className="space-y-4">
      {/* Avatar Render Mode: 3D VRM / 2.5D Toon / 2D PNGTuber */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('avatar.renderMode')}
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: '3d', labelKey: 'avatar.mode3d' },
              { id: '2.5d', labelKey: 'avatar.mode25d' },
              { id: '2d', labelKey: 'avatar.mode2d' },
            ] as Array<{ id: AvatarRenderMode; labelKey: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => updateSettings((prev) => ({ ...prev, avatarMode: m.id }))}
              className={`rounded-lg border px-2 py-1.5 text-[10px] font-medium transition ${
                settings.avatarMode === m.id
                  ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                  : 'border-[#1E2636] bg-[#121722] text-slate-300 hover:text-white'
              }`}
            >
              {t(m.labelKey)}
            </button>
          ))}
        </div>

        {settings.avatarMode === '2d' && (
          <div className="space-y-1.5 pt-1">
            <div className="grid grid-cols-3 gap-1">
              {(['idle', 'talk', 'blink'] as const).map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => handleUploadSprite(slot)}
                  className={`rounded border px-1.5 py-1 text-[10px] ${
                    sprites2d[slot]
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-[#2C364C] bg-[#121722] text-slate-300 hover:border-indigo-500'
                  }`}
                >
                  {slot === 'idle'
                    ? t('avatar.spriteIdle')
                    : slot === 'talk'
                      ? t('avatar.spriteTalk')
                      : t('avatar.spriteBlink')}
                </button>
              ))}
            </div>
            {(sprites2d.idle || sprites2d.talk || sprites2d.blink) && (
              <button
                type="button"
                onClick={clearSprites2d}
                className="w-full rounded border border-[#2C364C] bg-[#121722] py-1 text-[10px] text-slate-400 hover:text-white"
              >
                {t('avatar.clearSprites')}
              </button>
            )}
          </div>
        )}

        <div className="pt-1">
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {t('scenes.previewQuality')}
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'auto', labelKey: 'scenes.previewAuto' },
                { id: 'live', labelKey: 'scenes.previewLive' },
                { id: 'lightweight', labelKey: 'scenes.previewLightweight' },
              ] as Array<{ id: StudioPreviewQuality; labelKey: string }>
            ).map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() =>
                  updateSettings((prev) => ({
                    ...prev,
                    studioMode: { ...prev.studioMode, previewQuality: q.id },
                  }))
                }
                className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium ${
                  settings.studioMode.previewQuality === q.id
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                    : 'border-[#1E2636] bg-[#121722] text-slate-300'
                }`}
              >
                {t(q.labelKey)}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* VRM Avatar */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-medium text-slate-200">{vrmName}</span>
          <button
            type="button"
            onClick={() => void handlePickVrm()}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {t('avatar.loadVrm')}
          </button>
        </div>

        {/* Lip-sync mode */}
        <div className="pt-1">
          <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t('avatar.lipSync')}
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {LIP_SYNC_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => updateSettings((prev) => ({ ...prev, lipSyncMode: m.id }))}
                className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  settings.lipSyncMode === m.id
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                    : 'border-[#1E2636] bg-[#121722] text-slate-300 hover:text-white'
                }`}
              >
                {t(m.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {/* Gaze & Mirror Tracking */}
        <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#1E2636] bg-[#121722] px-2.5 py-1.5">
            <span className="text-[11px] text-slate-200">{t('avatar.lookAtCamera')}</span>
            <input
              type="checkbox"
              checked={settings.lookAtCamera}
              onChange={(e) =>
                updateSettings((prev) => ({ ...prev, lookAtCamera: e.target.checked }))
              }
              className="h-3.5 w-3.5 accent-indigo-500"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#1E2636] bg-[#121722] px-2.5 py-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-200">
              <FlipHorizontal className="h-3 w-3" />
              {t('avatar.mirrorTracking')}
            </span>
            <input
              type="checkbox"
              checked={settings.mirrorTracking}
              onChange={(e) =>
                updateSettings((prev) => ({ ...prev, mirrorTracking: e.target.checked }))
              }
              className="h-3.5 w-3.5 accent-indigo-500"
            />
          </label>
        </div>

        {/* Calibration */}
        <div className="flex gap-1.5 pt-1">
          <button
            type="button"
            onClick={calibrateAndReset}
            className="flex-1 rounded-lg border border-[#2C364C] bg-[#121722] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-500"
          >
            {t('avatar.calibrate')}
          </button>
          <button
            type="button"
            onClick={clearCalibration}
            disabled={!settings.calibration.active}
            className="rounded-lg border border-[#2C364C] bg-[#121722] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white disabled:opacity-40"
          >
            {t('avatar.clearCalibration')}
          </button>
        </div>
        {settings.calibration.active && (
          <p className="text-[10px] text-emerald-400">{t('avatar.calibrationActive')}</p>
        )}
      </section>

      {/* Framing & Camera Lock */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t('avatar.framing')}
          </span>
          <button
            type="button"
            onClick={() => updateSceneFraming((f) => ({ ...f, locked: !f.locked }))}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
              editedScene.framing.locked
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                : 'border-[#2C364C] bg-[#121722] text-slate-300'
            }`}
          >
            {editedScene.framing.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            {t('avatar.cameraLock')}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {FRAMING_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => updateSceneFraming((f) => ({ ...f, preset: p.id }))}
              className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                editedScene.framing.preset === p.id
                  ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                  : 'border-[#1E2636] bg-[#121722] text-slate-300 hover:text-white'
              }`}
            >
              {t(p.labelKey)}
            </button>
          ))}
        </div>
      </section>

      {/* Expression overrides (1-4) */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('avatar.expressions')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {EMOTIONS.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => toggleEmotion(e.id)}
              className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium ${
                emotionOverride === e.id
                  ? 'border-indigo-500 bg-indigo-500/25 text-indigo-100'
                  : 'border-[#1E2636] bg-[#121722] text-slate-300 hover:text-white'
              }`}
            >
              {t(e.labelKey)}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-slate-400">{t('avatar.exprAutoHint')}</p>
      </section>

      {/* Lighting Presets + Advanced Lighting */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <Sun className="h-3.5 w-3.5" />
          <span>{t('lighting.title')}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {LIGHT_PRESETS.map((lp) => (
            <button
              key={lp.id}
              type="button"
              onClick={() => setLightingPreset(lp.id)}
              className={`rounded-lg border px-1.5 py-1.5 text-[10px] font-medium ${
                editedScene.lighting.preset === lp.id
                  ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                  : 'border-[#1E2636] bg-[#121722] text-slate-300 hover:text-white'
              }`}
            >
              <span className="block truncate">{t(lp.labelKey)}</span>
            </button>
          ))}
        </div>

        <div className="space-y-1 pt-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-slate-300">{t('lighting.exposure')}</span>
            <span className="font-mono tabular-nums text-indigo-300">
              {editedScene.lighting.exposure.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={editedScene.lighting.exposure}
            onChange={(e) =>
              updateSceneLighting((l) => ({
                ...l,
                customized: true,
                exposure: Number(e.target.value),
              }))
            }
            className="studio-slider w-full"
          />
        </div>

        <button
          type="button"
          onClick={() => setAdvLightOpen((v) => !v)}
          className="flex w-full items-center justify-between rounded-lg border border-[#1E2636] bg-[#121722] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
        >
          <span>{t('lighting.advanced')}</span>
          {advLightOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>

        {advLightOpen && (
          <div className="space-y-2.5 rounded-lg border border-[#1E2636] bg-[#121722] p-2.5">
            {lightChannels.map(({ key, label }) => (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-200">{label}</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`${label} ${t('lighting.color')}`}
                      value={editedScene.lighting[key].color}
                      onChange={(e) =>
                        updateSceneLighting((l) => ({
                          ...l,
                          customized: true,
                          [key]: { ...l[key], color: e.target.value },
                        }))
                      }
                      className="h-5 w-7 cursor-pointer rounded border border-[#2C364C] bg-transparent"
                    />
                    <span className="w-8 text-right font-mono text-[10px] tabular-nums text-slate-300">
                      {editedScene.lighting[key].intensity.toFixed(2)}
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.05}
                  value={editedScene.lighting[key].intensity}
                  onChange={(e) =>
                    updateSceneLighting((l) => ({
                      ...l,
                      customized: true,
                      [key]: { ...l[key], intensity: Number(e.target.value) },
                    }))
                  }
                  className="studio-slider w-full"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() => setLightingPreset(editedScene.lighting.preset)}
              className="flex w-full items-center justify-center gap-1 rounded-lg border border-[#2C364C] bg-[#171D2B] py-1 text-[11px] text-slate-300 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              {t('lighting.resetPreset')}
            </button>
          </div>
        )}
      </section>

      {/* Backdrops */}
      <section className="space-y-2 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <ImageIcon className="h-3.5 w-3.5" />
            {t('backdrop.title')}
          </span>
          <span className="text-[10px] text-slate-500">{t('backdrop.hotkeyHint')}</span>
        </div>

        <select
          aria-label={t('backdrop.title')}
          value={editedScene.backdrop.mode}
          onChange={(e) => {
            const mode = e.target.value as BackdropMode;
            updateSceneBackdrop((b) => ({
              ...b,
              mode,
              lastChromaMode:
                mode === 'chroma_green' || mode === 'chroma_blue' || mode === 'custom_hex'
                  ? mode
                  : b.lastChromaMode,
            }));
          }}
          className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100"
        >
          {BACKDROP_MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {t(m.labelKey)}
            </option>
          ))}
        </select>

        {editedScene.backdrop.mode === 'custom_hex' && (
          <div className="flex items-center justify-between rounded-lg border border-[#1E2636] bg-[#121722] px-2.5 py-1.5">
            <span className="text-xs text-slate-300">{t('backdrop.customHex')}</span>
            <input
              type="color"
              value={editedScene.backdrop.customHex}
              onChange={(e) =>
                updateSceneBackdrop((b) => ({ ...b, customHex: e.target.value }))
              }
              className="h-6 w-10 cursor-pointer rounded border border-[#2C364C] bg-transparent"
            />
          </div>
        )}

        {editedScene.backdrop.mode === 'custom_image' && (
          <div className="space-y-2 rounded-lg border border-[#1E2636] bg-[#121722] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] text-slate-300">
                {backdropImage?.fileName ?? t('common.none')}
              </span>
              <button
                type="button"
                onClick={() => void handlePickBackdrop()}
                className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
              >
                {t('backdrop.uploadImage')}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['cover', 'contain'] as const).map((fit) => (
                <button
                  key={fit}
                  type="button"
                  onClick={() => updateSceneBackdrop((b) => ({ ...b, imageFit: fit }))}
                  className={`rounded-lg border py-1 text-[11px] font-medium ${
                    editedScene.backdrop.imageFit === fit
                      ? 'border-indigo-500 bg-indigo-500/20 text-indigo-100'
                      : 'border-[#1E2636] bg-[#171D2B] text-slate-300'
                  }`}
                >
                  {fit === 'cover' ? t('backdrop.fitCover') : t('backdrop.fitContain')}
                </button>
              ))}
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-300">{t('backdrop.blur')}</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {editedScene.backdrop.imageBlurPx}px
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={editedScene.backdrop.imageBlurPx}
                onChange={(e) =>
                  updateSceneBackdrop((b) => ({
                    ...b,
                    imageBlurPx: Number(e.target.value),
                  }))
                }
                className="studio-slider w-full"
              />
            </div>
          </div>
        )}
      </section>

      {/* Scene Linked Voice Preset */}
      <section className="space-y-1.5 rounded-xl border border-[#1E2636] bg-[#171D2B] p-3">
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('scenes.linkedVoicePreset')}
        </label>
        <select
          aria-label={t('scenes.linkedVoicePreset')}
          value={editedScene.linkedVoicePresetId ?? ''}
          onChange={(e) => {
            const val = e.target.value || null;
            updateSettings((prev) => ({
              ...prev,
              scenes: prev.scenes.map((s) =>
                s.id === editedScene.id ? { ...s, linkedVoicePresetId: val } : s,
              ),
            }));
          }}
          className="w-full rounded-lg border border-[#1E2636] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-100"
        >
          <option value="">{t('common.none')}</option>
          {BUILTIN_VOICE_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {t(`presets.${p.id}`)}
            </option>
          ))}
          {settings.customVoicePresets.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </section>
    </div>
  );
}
