import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { useI18n } from '../i18n';
import { useStudio } from '../state/studioStore';

export function ConfirmResetModal() {
  const { t } = useI18n();
  const { resetModalOpen, setResetModalOpen, performResetSettings } = useStudio();
  const [deleteCustom, setDeleteCustom] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setResetModalOpen(false), [setResetModalOpen]);

  useEffect(() => {
    if (resetModalOpen) setDeleteCustom(false);
  }, [resetModalOpen]);

  useModalA11y(resetModalOpen, dialogRef, close);

  if (!resetModalOpen) return null;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('devices.resetTitle')}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md rounded-2xl border border-[#2C364C] bg-[#171D2B] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2 text-rose-300">
            <RotateCcw className="h-4 w-4" />
            <h2 className="text-base font-semibold text-slate-100">{t('devices.resetTitle')}</h2>
          </div>
          <button
            type="button"
            onClick={() => setResetModalOpen(false)}
            aria-label={t('common.close')}
            className="rounded p-1 text-slate-400 hover:bg-[#1E2636] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-300">
          {t('devices.resetDescription')}
        </p>

        <label className="mt-4 flex cursor-pointer items-center gap-2 rounded-lg border border-[#1E2636] bg-[#121722] px-3 py-2 text-xs text-slate-200">
          <input
            type="checkbox"
            checked={deleteCustom}
            onChange={(e) => setDeleteCustom(e.target.checked)}
            className="h-4 w-4 rounded accent-rose-500"
          />
          {t('devices.deleteCustomPresetsOpt')}
        </label>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setResetModalOpen(false)}
            className="rounded-lg border border-[#2C364C] bg-[#121722] px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E2636]"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void performResetSettings(deleteCustom)}
            className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
          >
            {t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
