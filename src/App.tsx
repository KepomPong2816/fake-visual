import { useEffect, useMemo, useState } from 'react';
import { Mic, Radio, Settings, Sparkles, X } from 'lucide-react';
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
import { SettingsPanel } from './components/SettingsPanel';
import { ShortcutsModal } from './components/ShortcutsModal';
import { TransportBar } from './components/TransportBar';
import { useStudioHotkeys } from './hooks/useHotkeys';
import { I18nProvider, useI18n } from './i18n';
import { getBridge } from './services/bridge';
import { StudioProvider, useStudio } from './state/studioStore';

type InspectorTab = 'voice' | 'avatar' | 'broadcast' | 'settings';

function StudioShell() {
  const { t } = useI18n();
  const {
    settings,
    updateSettings,
    toggleSoftMute,
    toggleChromaKey,
    calibrateAndReset,
    clearCalibration,
    togglePip,
    toggleEmotion,
    clearEmotionOverride,
    setStudioModeEnabled,
    toggleVcam,
    toggleRecord,
    toggleStream,
    reconnectDevices,
    toggleAlwaysOnTop,
    diagnosticsOpen,
    setDiagnosticsOpen,
    onboardingOpen,
    setOnboardingOpen,
    resetModalOpen,
    setResetModalOpen,
    aboutModalOpen,
    setAboutModalOpen,
    shortcutsModalOpen,
    setShortcutsModalOpen,
    loadVrmAsset,
    setBackdropImage,
    updateSceneBackdrop,
    checkForUpdates,
    toasts,
    pushToast,
    dismissToast,
  } = useStudio();
  const [activeTab, setActiveTab] = useState<InspectorTab>('voice');
  const anyModalOpen = onboardingOpen || resetModalOpen || aboutModalOpen || shortcutsModalOpen;

  const openExclusiveModal = (target: 'onboarding' | 'reset' | 'about' | 'shortcuts') => {
    setOnboardingOpen(target === 'onboarding');
    setResetModalOpen(target === 'reset');
    setAboutModalOpen(target === 'about');
    setShortcutsModalOpen(target === 'shortcuts');
  };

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
  useStudioHotkeys(hotkeyHandlers, anyModalOpen);

  // Dispatch custom native application menu actions from Electron Main
  useEffect(() => {
    const bridge = getBridge();
    return bridge.onMenuAction(async (action) => {
      switch (action) {
        case 'file:load-vrm': {
          try {
            const loaded = await bridge.pickAndSaveVrm();
            if (loaded) {
              loadVrmAsset(loaded.bytes, loaded.fileName);
              pushToast('success', t('avatar.vrmLoaded', { name: loaded.fileName }));
            }
          } catch (err) {
            pushToast(
              'error',
              t('avatar.vrmError', { reason: err instanceof Error ? err.message : String(err) }),
            );
          }
          break;
        }
        case 'file:load-backdrop': {
          try {
            const loaded = await bridge.pickAndSaveBackdropImage();
            if (loaded) {
              setBackdropImage({
                bytes: loaded.bytes,
                mimeType: loaded.mimeType,
                fileName: loaded.fileName,
              });
              updateSceneBackdrop((prev) => ({ ...prev, mode: 'custom_image' }));
              pushToast('success', t('backdrop.imageLoaded', { name: loaded.fileName }));
            }
          } catch (err) {
            pushToast(
              'error',
              t('backdrop.imageError', { reason: err instanceof Error ? err.message : String(err) }),
            );
          }
          break;
        }
        case 'file:load-onnx': {
          const picked = await bridge.pickOnnxModel();
          if (picked) {
            updateSettings((prev) => ({
              ...prev,
              audio: { ...prev.audio, activePresetId: 'onnx_custom', onnxModelPath: picked.path },
            }));
            setActiveTab('voice');
            pushToast('info', picked.path);
          }
          break;
        }
        case 'file:export-settings': {
          const res = await bridge.exportSettings();
          if (!res.canceled) pushToast('success', t('devices.exportedToast'));
          break;
        }
        case 'file:import-settings': {
          const res = await bridge.importSettings();
          if (!res.canceled && res.settings) {
            updateSettings(() => ({
              ...res.settings!,
              audio: { ...res.settings!.audio, monitorEnabled: false },
            }));
            pushToast('success', t('devices.importedToast'));
          } else if (res.error) {
            pushToast('error', res.error);
          }
          break;
        }
        case 'studio:soft-mute':
          toggleSoftMute();
          break;
        case 'studio:calibrate':
          calibrateAndReset();
          break;
        case 'studio:clear-calibration':
          clearCalibration();
          break;
        case 'studio:chroma-key':
          toggleChromaKey();
          break;
        case 'studio:toggle-pip':
          togglePip();
          break;
        case 'studio:toggle-studio-mode':
          setStudioModeEnabled(!settings.studioMode.enabled);
          break;
        case 'studio:avatar-3d':
          updateSettings((prev) => ({ ...prev, avatarMode: '3d' }));
          setActiveTab('avatar');
          break;
        case 'studio:avatar-25d':
          updateSettings((prev) => ({ ...prev, avatarMode: '2.5d' }));
          setActiveTab('avatar');
          break;
        case 'studio:avatar-2d':
          updateSettings((prev) => ({ ...prev, avatarMode: '2d' }));
          setActiveTab('avatar');
          break;
        case 'studio:expr-happy':
          toggleEmotion('happy');
          break;
        case 'studio:expr-angry':
          toggleEmotion('angry');
          break;
        case 'studio:expr-sad':
          toggleEmotion('sad');
          break;
        case 'studio:expr-surprised':
          toggleEmotion('surprised');
          break;
        case 'studio:expr-clear':
          clearEmotionOverride();
          break;
        case 'broadcast:toggle-vcam':
          toggleVcam();
          break;
        case 'broadcast:toggle-record':
          toggleRecord();
          break;
        case 'broadcast:toggle-stream':
          void toggleStream();
          break;
        case 'broadcast:refresh-devices':
          reconnectDevices();
          break;
        case 'broadcast:restart-engine':
          await bridge.restartSidecar();
          break;
        case 'broadcast:reset-settings':
          openExclusiveModal('reset');
          break;
        case 'view:toggle-always-on-top':
          void toggleAlwaysOnTop();
          break;
        case 'view:toggle-diagnostics':
          setDiagnosticsOpen(!diagnosticsOpen);
          break;
        case 'view:perf-60':
          updateSettings((prev) => ({ ...prev, performanceMode: 'smooth_60' }));
          break;
        case 'view:perf-30':
          updateSettings((prev) => ({ ...prev, performanceMode: 'performance_30' }));
          break;
        case 'help:setup-checklist':
          openExclusiveModal('onboarding');
          break;
        case 'help:shortcuts':
          openExclusiveModal('shortcuts');
          break;
        case 'help:check-updates':
          setActiveTab('settings');
          pushToast('info', t('devices.updateChecking'));
          void checkForUpdates();
          break;
        case 'help:about':
          openExclusiveModal('about');
          break;
        default:
          break;
      }
    });
  }, [
    settings.studioMode.enabled,
    diagnosticsOpen,
    updateSettings,
    toggleSoftMute,
    calibrateAndReset,
    clearCalibration,
    toggleChromaKey,
    togglePip,
    setStudioModeEnabled,
    toggleEmotion,
    clearEmotionOverride,
    toggleVcam,
    toggleRecord,
    toggleStream,
    reconnectDevices,
    toggleAlwaysOnTop,
    setDiagnosticsOpen,
    setOnboardingOpen,
    setResetModalOpen,
    setAboutModalOpen,
    setShortcutsModalOpen,
    loadVrmAsset,
    setBackdropImage,
    updateSceneBackdrop,
    checkForUpdates,
    pushToast,
    t,
  ]);

  const tabs: Array<{ id: InspectorTab; labelKey: string; icon: typeof Mic }> = [
    { id: 'voice', labelKey: 'tabs.voice', icon: Mic },
    { id: 'avatar', labelKey: 'tabs.avatarScene', icon: Sparkles },
    { id: 'broadcast', labelKey: 'tabs.broadcast', icon: Radio },
    { id: 'settings', labelKey: 'tabs.settings', icon: Settings },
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

        {/* 4-Tab Right Inspector */}
        <aside className="flex w-80 shrink-0 flex-col border-l border-[#1E2636] bg-[#121722] xl:w-[372px]">
          <div
            role="tablist"
            className="grid shrink-0 grid-cols-4 border-b border-[#1E2636] bg-[#121722] p-1.5 gap-1"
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
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[10px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    selected
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:bg-[#171D2B] hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-full truncate">{t(labelKey)}</span>
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {activeTab === 'voice' && <AudioControlDock />}
            {activeTab === 'avatar' && <AvatarSceneInspector />}
            {activeTab === 'broadcast' && <DeviceBar />}
            {activeTab === 'settings' && <SettingsPanel />}
          </div>
        </aside>
      </div>

      <DiagnosticsDrawer />
      <TransportBar />

      {/* Modals */}
      <OnboardingChecklistModal />
      <ConfirmResetModal />
      <AboutLicensesModal />
      <ShortcutsModal />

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
