import { useCallback, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { useI18n } from '../i18n';
import { useStudio } from '../state/studioStore';

export function ShortcutsModal() {
  const { t } = useI18n();
  const { shortcutsModalOpen, setShortcutsModalOpen } = useStudio();
  const dialogRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setShortcutsModalOpen(false), [setShortcutsModalOpen]);

  useModalA11y(shortcutsModalOpen, dialogRef, close);

  if (!shortcutsModalOpen) return null;

  const rows: Array<{ keys: string; desc: string }> = [
    { keys: 'M', desc: t('shortcuts.mute') },
    { keys: 'G', desc: t('shortcuts.chroma') },
    { keys: 'R', desc: t('shortcuts.calibrate') },
    { keys: 'P', desc: t('shortcuts.pip') },
    { keys: '1 – 4', desc: t('shortcuts.emotions') },
    { keys: 'Ctrl + O', desc: t('shortcuts.loadVrm') },
    { keys: 'F11', desc: t('shortcuts.fullscreen') },
    { keys: 'Drag / Scroll', desc: t('shortcuts.panZoom') },
  ];

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('shortcuts.title')}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md rounded-2xl border border-[#2C364C] bg-[#171D2B] p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300">
              <Keyboard className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-100">{t('shortcuts.title')}</h2>
              <p className="text-[11px] text-slate-400">{t('shortcuts.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShortcutsModalOpen(false)}
            aria-label={t('common.close')}
            className="rounded p-1 text-slate-400 hover:bg-[#1E2636] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-[#1E2636] rounded-xl border border-[#1E2636] bg-[#121722]">
          {rows.map((row) => (
            <div key={row.keys} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
              <span className="text-slate-300">{row.desc}</span>
              <kbd className="shrink-0 rounded-md border border-[#2C364C] bg-[#0B0E14] px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-200">
                {row.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
