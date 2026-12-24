import { useCallback, useRef } from 'react';
import { Shield, X } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { useI18n } from '../i18n';
import { useStudio } from '../state/studioStore';

const THIRD_PARTY_ITEMS = [
  'Electron (MIT)',
  'React & Three.js (MIT)',
  '@pixiv/three-vrm (MIT)',
  '@mediapipe/tasks-vision (Apache-2.0)',
  'ONNX Runtime DirectML (MIT)',
  'pyvirtualcam (GPL-2.0)',
  'FFmpeg + libx264 (GPL-3.0)',
  'Lucide Icons (ISC)',
];

export function AboutLicensesModal() {
  const { t } = useI18n();
  const { aboutModalOpen, setAboutModalOpen } = useStudio();
  const dialogRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setAboutModalOpen(false), [setAboutModalOpen]);

  useModalA11y(aboutModalOpen, dialogRef, close);

  if (!aboutModalOpen) return null;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('about.title')}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md rounded-2xl border border-[#2C364C] bg-[#171D2B] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <img src="./icon.png" alt="" className="h-8 w-8 rounded-lg object-contain" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">{t('about.title')}</h2>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-indigo-300">
                <Shield className="h-3 w-3" />
                <span>{t('about.license')}</span>
                <span className="text-slate-400">· {t('about.version', { version: '1.0.2' })}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAboutModalOpen(false)}
            aria-label={t('about.close')}
            className="rounded p-1 text-slate-400 hover:bg-[#1E2636] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-300">{t('about.description')}</p>

        <h3 className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {t('about.noticesHeading')}
        </h3>
        <ul className="mt-2 grid grid-cols-1 gap-1.5 rounded-xl border border-[#1E2636] bg-[#121722] p-3 text-xs text-slate-300">
          {THIRD_PARTY_ITEMS.map((item) => (
            <li key={item} className="font-mono text-[11px]">
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-2 font-mono text-[10px] text-slate-400">{t('about.ffmpegSource')}</p>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={() => setAboutModalOpen(false)}
            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            {t('about.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
