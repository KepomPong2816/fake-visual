import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, AlertCircle, Loader2, X } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { useI18n } from '../i18n';
import { useStudio } from '../state/studioStore';
import { getBridge } from '../services/bridge';

export function OnboardingChecklistModal() {
  const { t } = useI18n();
  const {
    onboardingOpen,
    setOnboardingOpen,
    webcams,
    audioOnlyMode,
    audioInputs,
    drivers,
    webcamsProbing,
    devicesProbing,
    settings,
    updateSettings,
    deviceProfile,
    applyRecommendedProfile,
  } = useStudio();
  const [dontShow, setDontShow] = useState(settings.firstRunCompleted);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (onboardingOpen) {
      setDontShow(settings.firstRunCompleted);
    }
  }, [onboardingOpen, settings.firstRunCompleted]);

  const close = useCallback(() => {
    updateSettings((prev) =>
      prev.firstRunCompleted === dontShow ? prev : { ...prev, firstRunCompleted: dontShow },
    );
    setOnboardingOpen(false);
  }, [dontShow, updateSettings, setOnboardingOpen]);

  useModalA11y(onboardingOpen, dialogRef, close);

  if (!onboardingOpen) return null;

  const bridge = getBridge();

  const rows = [
    {
      label: t('onboarding.webcamLabel'),
      checking: webcamsProbing,
      ok: webcams.length > 0 && !audioOnlyMode,
      driver: null as null | 'vbcable' | 'obs',
    },
    {
      label: t('onboarding.micLabel'),
      checking: devicesProbing,
      ok: audioInputs.length > 0,
      driver: null,
    },
    {
      label: t('onboarding.vbCableLabel'),
      checking: devicesProbing,
      ok: drivers.vbCable,
      driver: 'vbcable' as const,
    },
    {
      label: t('onboarding.vcamLabel'),
      checking: devicesProbing,
      ok: drivers.obsVirtualCam || drivers.unityCapture || drivers.virtualCam,
      driver: 'obs' as const,
    },
  ];

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('onboarding.title')}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md rounded-2xl border border-[#2C364C] bg-[#171D2B] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-100">{t('onboarding.title')}</h2>
            <p className="mt-1 text-xs text-slate-400">{t('onboarding.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t('common.close')}
            className="rounded-lg p-1 text-slate-400 hover:bg-[#1E2636] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Auto-Detected Device Profile & 2D / 2.5D / 3D Mode Selector */}
        <div className="mt-4 rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-indigo-100">
                {t('onboarding.deviceProfileTitle')}
              </div>
              <div className="text-[11px] text-slate-300">
                {t('onboarding.deviceProfileSummary', {
                  tier: deviceProfile.tier.toUpperCase(),
                  cores: deviceProfile.cores,
                })}{' '}
                — <span className="text-slate-400">{deviceProfile.rendererName}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={applyRecommendedProfile}
              className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-medium text-white hover:bg-indigo-500"
            >
              {t('onboarding.applyRecommended')}
            </button>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            {(['3d', '2.5d', '2d'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => updateSettings((prev) => ({ ...prev, avatarMode: mode }))}
                className={`rounded-lg border py-1 text-[11px] font-medium ${
                  settings.avatarMode === mode
                    ? 'border-indigo-400 bg-indigo-500/30 text-white'
                    : 'border-[#2C364C] bg-[#121722] text-slate-300 hover:text-white'
                }`}
              >
                {mode === '3d'
                  ? t('avatar.mode3d')
                  : mode === '2.5d'
                    ? t('avatar.mode25d')
                    : t('avatar.mode2d')}
              </button>
            ))}
          </div>
        </div>

        <ul className="mt-3 space-y-2">
          {rows.map((row) => (
            <li
              key={row.label}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#1E2636] bg-[#121722] px-3 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2.5">
                {row.checking ? (
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                ) : row.ok ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-amber-400" />
                )}
                <span className="text-slate-200">{row.label}</span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-medium ${
                    row.checking
                      ? 'text-indigo-300'
                      : row.ok
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                  }`}
                >
                  {row.checking
                    ? t('common.checking')
                    : row.ok
                      ? t('common.ready')
                      : t('common.missing')}
                </span>
                {!row.checking && !row.ok && row.driver && (
                  <button
                    type="button"
                    onClick={() => void bridge.openDriverUrl(row.driver!)}
                    className="inline-flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-200 hover:bg-indigo-500/30"
                  >
                    {t('onboarding.getDriver')}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={dontShow}
              onChange={(e) => setDontShow(e.target.checked)}
              className="h-4 w-4 rounded border-[#2C364C] bg-[#0B0E14] accent-indigo-500"
            />
            {t('onboarding.dontShowAgain')}
          </label>
          <button
            type="button"
            onClick={close}
            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            {t('onboarding.startStudio')}
          </button>
        </div>
      </div>
    </div>
  );
}
