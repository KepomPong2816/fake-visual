import { AlertTriangle, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useStudio } from '../state/studioStore';
import { getBridge } from '../services/bridge';

export function DriverStatusBanner() {
  const { t } = useI18n();
  const {
    onnxError,
    clearOnnxError,
    applyVoicePreset,
    disconnectedDevice,
    webcams,
    selectedWebcamId,
    setSelectedWebcamId,
    audioInputs,
    audioOutputs,
    settings,
    updateSettings,
    reconnectDevices,
    drivers,
    devicesProbing,
    sidecarStatus,
    audioOnlyMode,
    telemetry,
    dismissDisconnect,
  } = useStudio();

  const hasDisconnect = disconnectedDevice !== null;
  const hasOnnxFail = onnxError !== null;
  const hasPersistentOnnxMute = !hasOnnxFail && telemetry.onnxFailClosed;
  const showStandby = sidecarStatus === 'running' && !devicesProbing && !drivers.vbCable;
  const showEngineOffline = sidecarStatus === 'stopped';

  if (
    !hasOnnxFail &&
    !hasPersistentOnnxMute &&
    !hasDisconnect &&
    !showStandby &&
    !audioOnlyMode &&
    !showEngineOffline
  ) {
    return null;
  }

  const bridge = getBridge();

  return (
    <div className="flex flex-col gap-1.5 px-3 pt-2">
      {hasOnnxFail && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/60 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              <strong>{t('voice.onnxFailClosed')}</strong> ({onnxError.code}: {onnxError.message})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                applyVoicePreset('bypass');
                clearOnnxError();
              }}
              className="rounded-md bg-rose-500/30 px-2.5 py-1 text-[11px] font-medium hover:bg-rose-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              {t('presets.bypass')}
            </button>
            <button
              type="button"
              onClick={clearOnnxError}
              aria-label={t('common.dismiss')}
              className="rounded p-1 hover:bg-rose-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {hasPersistentOnnxMute && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/60 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-100">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              <strong>{t('voice.onnxFailClosed')}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => applyVoicePreset('bypass')}
            className="rounded-md bg-rose-500/30 px-2.5 py-1 text-[11px] font-medium hover:bg-rose-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {t('presets.bypass')}
          </button>
        </div>
      )}

      {hasDisconnect && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/60 bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{t('devices.disconnectTitle', { name: disconnectedDevice.deviceName })}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {disconnectedDevice.role === 'input' && audioInputs.length > 0 && (
              <label className="flex items-center gap-1.5 text-[11px]">
                <span className="text-amber-200/80">{t('devices.inputMic')}:</span>
                <select
                  aria-label={t('devices.inputMic')}
                  value={settings.audio.inputDeviceName ?? ''}
                  onChange={(e) =>
                    updateSettings((prev) => ({
                      ...prev,
                      audio: { ...prev.audio, inputDeviceName: e.target.value || null },
                    }))
                  }
                  className="rounded border border-amber-500/40 bg-[#0B0E14] px-2 py-0.5 text-[11px] text-slate-100"
                >
                  <option value="">{t('devices.systemDefault')}</option>
                  {audioInputs.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {disconnectedDevice.role === 'output' && audioOutputs.length > 0 && (
              <label className="flex items-center gap-1.5 text-[11px]">
                <span className="text-amber-200/80">{t('devices.outputMic')}:</span>
                <select
                  aria-label={t('devices.outputMic')}
                  value={settings.audio.outputDeviceName ?? ''}
                  onChange={(e) => {
                    updateSettings((prev) => ({
                      ...prev,
                      audio: { ...prev.audio, outputDeviceName: e.target.value || null },
                    }));
                    dismissDisconnect();
                  }}
                  className="rounded border border-amber-500/40 bg-[#0B0E14] px-2 py-0.5 text-[11px] text-slate-100"
                >
                  <option value="">{t('transport.standby')}</option>
                  {audioOutputs.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {disconnectedDevice.role === 'monitor' && audioOutputs.length > 0 && (
              <label className="flex items-center gap-1.5 text-[11px]">
                <span className="text-amber-200/80">{t('voice.monitor')}:</span>
                <select
                  aria-label={t('voice.monitor')}
                  value={settings.audio.monitorOutputName ?? ''}
                  onChange={(e) => {
                    updateSettings((prev) => ({
                      ...prev,
                      audio: { ...prev.audio, monitorOutputName: e.target.value || null },
                    }));
                    dismissDisconnect();
                  }}
                  className="rounded border border-amber-500/40 bg-[#0B0E14] px-2 py-0.5 text-[11px] text-slate-100"
                >
                  <option value="">{t('devices.systemDefault')}</option>
                  {audioOutputs.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {disconnectedDevice.role === 'webcam' && webcams.length > 0 && (
              <label className="flex items-center gap-1.5 text-[11px]">
                <span className="text-amber-200/80">{t('devices.quickSwitch')}:</span>
                <select
                  aria-label={t('devices.webcam')}
                  value={selectedWebcamId ?? ''}
                  onChange={(e) => setSelectedWebcamId(e.target.value || null)}
                  className="rounded border border-amber-500/40 bg-[#0B0E14] px-2 py-0.5 text-[11px] text-slate-100"
                >
                  <option value="">{t('devices.systemDefault')}</option>
                  {webcams.map((cam, idx) => (
                    <option key={cam.deviceId || idx} value={cam.deviceId}>
                      {cam.label || `${t('devices.webcam')} ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              onClick={reconnectDevices}
              className="flex items-center gap-1 rounded-md bg-amber-500/25 px-2.5 py-1 text-[11px] font-medium hover:bg-amber-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <RefreshCw className="h-3 w-3" />
              {t('devices.reconnect')}
            </button>
          </div>
        </div>
      )}

      {showStandby && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>{t('errors.standbyNoVbCable')}</span>
          </div>
          <button
            type="button"
            onClick={() => void bridge.openDriverUrl('vbcable')}
            className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium hover:bg-amber-500/35"
          >
            {t('onboarding.getDriver')}
          </button>
        </div>
      )}

      {(audioOnlyMode || showEngineOffline) && (
        <div className="flex flex-wrap items-center gap-2">
          {audioOnlyMode && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-200">
              <AlertTriangle className="h-3 w-3" />
              {t('errors.noWebcamAudioMode')}
            </span>
          )}
          {showEngineOffline && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2C364C] bg-[#171D2B] px-2.5 py-0.5 text-[11px] text-slate-300">
              {t('errors.sidecarUnavailable')}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
