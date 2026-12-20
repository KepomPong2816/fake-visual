import type { RefObject } from 'react';
import { CameraOff, X } from 'lucide-react';
import { useI18n } from '../i18n';

interface WebcamPipProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  visible: boolean;
  audioOnlyMode: boolean;
  mirror: boolean;
  onClose: () => void;
}

export function WebcamPip({
  videoRef,
  visible,
  audioOnlyMode,
  mirror,
  onClose,
}: WebcamPipProps) {
  const { t } = useI18n();

  return (
    <div
      className={`pointer-events-auto absolute bottom-3 right-3 z-20 w-44 overflow-hidden rounded-xl border border-[#2C364C] bg-[#0B0E14]/90 shadow-xl backdrop-blur transition-opacity ${
        visible ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-hidden={!visible}
    >
      <div className="flex items-center justify-between border-b border-[#1E2636] bg-[#121722]/90 px-2 py-1">
        <span className="text-[10px] font-medium uppercase tracking-wider text-slate-300">
          {t('avatar.webcamPip')}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="rounded p-0.5 text-slate-400 hover:bg-[#1E2636] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
      <div className="relative aspect-video w-full bg-[#0B0E14]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover ${mirror ? '-scale-x-100' : ''} ${
            audioOnlyMode ? 'opacity-0' : 'opacity-100'
          }`}
        />
        {audioOnlyMode && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center text-[10px] text-slate-400">
            <CameraOff className="h-4 w-4 text-amber-400" />
            <span>{t('avatar.webcamOffline')}</span>
          </div>
        )}
      </div>
    </div>
  );
}
