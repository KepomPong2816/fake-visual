import { useMemo, useState } from 'react';
import { Mic, Sliders, Sparkles, X } from 'lucide-react';
import { AboutLicensesModal } from './components/AboutLicensesModal';
import { AudioControlDock } from './components/AudioControlDock';
import { AvatarSceneInspector } from './components/AvatarSceneInspector';
import { AvatarViewport } from './components/AvatarViewport';
import { ConfirmResetModal } from './components/ConfirmResetModal';
import { DeviceBar } from './components/DeviceBar';
import { DiagnosticsDrawer } from './components/DiagnosticsDrawer';
import { DriverStatusBanner } from './components/DriverStatusBanner';
import { OnboardingChecklistModal } from './components/OnboardingChecklistModal';
import { SceneStrip } from './components/SceneStrip';
import { TransportBar } from './components/TransportBar';
import { useStudioHotkeys } from './hooks/useHotkeys';
import { I18nProvider, useI18n } from './i18n';
import { StudioProvider, useStudio } from './state/studioStore';

type InspectorTab = 'voice' | 'avatar' | 'devices';

function StudioShell() {
  const { t } = useI18n();
  const {
    toggleSoftMute,
    toggleChromaKey,
    calibrateAndReset,
    togglePip,
    toggleEmotion,
    toasts,
    dismissToast,
  } = useStudio();
  const [activeTab, setActiveTab] = useState<InspectorTab>('voice');

  const hotkeyHandlers = useMemo(
    () => ({
      onToggleMute: toggleSoftMute,
      onToggleChromaKey: toggleChromaKey,
      onCalibrateAndReset: calibrateAndReset,
      onTogglePip: togglePip,
      onToggleEmotion: toggleEmotion,
    }),
    [toggleSoftMute, toggleChromaKey, calibrateAndReset, togglePip, toggleEmotion],
  );
  useStudioHotkeys(hotkeyHandlers);

  const tabs: Array<{ id: InspectorTab; labelKey: string; icon: typeof Mic }> = [
    { id: 'voice', labelKey: 'tabs.voice', icon: Mic },
    { id: 'avatar', labelKey: 'tabs.avatarScene', icon: Sparkles },
    { id: 'devices', labelKey: 'tabs.broadcastDevices', icon: Sliders },
  ];

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0B0E14] text-slate-100">
      <SceneStrip />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Main Broadcast Stage */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <DriverStatusBanner />
          <AvatarViewport />
        </main>

        {/* 3-Tab Right Inspector */}
        <aside className="flex w-80 shrink-0 flex-col border-l border-[#1E2636] bg-[#121722] xl:w-[360px]">
          <div
            role="tablist"
            className="grid shrink-0 grid-cols-3 border-b border-[#1E2636] bg-[#121722] p-1.5 gap-1"
          >
            {tabs.map(({ id, labelKey, icon: Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    selected
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:bg-[#171D2B] hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t(labelKey)}</span>
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {activeTab === 'voice' && <AudioControlDock />}
            {activeTab === 'avatar' && <AvatarSceneInspector />}
            {activeTab === 'devices' && <DeviceBar />}
          </div>
        </aside>
      </div>

      <DiagnosticsDrawer />
      <TransportBar />

      {/* Modals */}
      <OnboardingChecklistModal />
      <ConfirmResetModal />
      <AboutLicensesModal />

      {/* Toasts */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-16 left-4 z-50 flex flex-col gap-1.5">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-3 py-2 text-xs shadow-xl backdrop-blur ${
                toast.kind === 'error'
                  ? 'border-rose-500/60 bg-rose-950/90 text-rose-100'
                  : toast.kind === 'warning'
                    ? 'border-amber-500/60 bg-amber-950/90 text-amber-100'
                    : toast.kind === 'success'
                      ? 'border-emerald-500/60 bg-emerald-950/90 text-emerald-100'
                      : 'border-indigo-500/60 bg-[#171D2B]/95 text-slate-100'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                aria-label={t('common.dismiss')}
                onClick={() => dismissToast(toast.id)}
                className="rounded p-0.5 hover:bg-white/10"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LocalizedStudio() {
  const { settings, setLanguage } = useStudio();
  return (
    <I18nProvider locale={settings.language} setLocale={setLanguage}>
      <StudioShell />
    </I18nProvider>
  );
}

export default function App() {
  return (
    <StudioProvider>
      <LocalizedStudio />
    </StudioProvider>
  );
}
