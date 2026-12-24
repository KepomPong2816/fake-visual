import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, FolderOpen, RefreshCw, Terminal, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useStudio } from '../state/studioStore';
import { getBridge } from '../services/bridge';

export function DiagnosticsDrawer() {
  const { t } = useI18n();
  const { diagnosticsOpen, setDiagnosticsOpen, sidecarLogs, sidecarStatus, pushToast } =
    useStudio();
  const [copied, setCopied] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const logBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!diagnosticsOpen) return;
    const el = logBoxRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
    if (nearBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [sidecarLogs, diagnosticsOpen]);

  if (!diagnosticsOpen) return null;

  const isBusyRestarting = restarting || sidecarStatus === 'restarting';
  const statusDisplay = sidecarStatus.charAt(0).toUpperCase() + sidecarStatus.slice(1);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(sidecarLogs.join('\n') || t('diagnostics.empty'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to copy logs');
    }
  };

  const handleOpenLogs = async () => {
    try {
      const res = await getBridge().openLogsFolder();
      if (res && !res.ok && res.error) pushToast('error', res.error);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportLogs = async () => {
    try {
      const res = await getBridge().exportErrorLog();
      if (res && res.error) pushToast('error', res.error);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleRestart = async () => {
    if (isBusyRestarting) return;
    setRestarting(true);
    try {
      await getBridge().restartSidecar();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setRestarting(false);
    }
  };

  return (
    <section className="flex h-44 shrink-0 flex-col border-t border-[#1E2636] bg-[#0B0E14]">
      <div className="flex items-center justify-between border-b border-[#1E2636] bg-[#121722] px-3 py-1.5">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
          <Terminal className="h-3.5 w-3.5 text-indigo-400" />
          <span>{t('diagnostics.title')}</span>
          <span className="rounded-full bg-[#171D2B] px-2 py-0.5 font-mono text-[10px] text-slate-400">
            {t('diagnostics.statusLabel')}: {statusDisplay}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleOpenLogs()}
            className="flex items-center gap-1 rounded border border-[#1E2636] bg-[#171D2B] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <FolderOpen className="h-3 w-3" />
            {t('diagnostics.openLogsFolder')}
          </button>
          <button
            type="button"
            onClick={() => void handleExportLogs()}
            className="flex items-center gap-1 rounded border border-[#1E2636] bg-[#171D2B] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <Download className="h-3 w-3" />
            {t('diagnostics.exportErrorLog')}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex items-center gap-1 rounded border border-[#1E2636] bg-[#171D2B] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copied ? t('common.copied') : t('diagnostics.copyLogs')}
          </button>
          <button
            type="button"
            disabled={isBusyRestarting}
            onClick={() => void handleRestart()}
            className="flex items-center gap-1 rounded border border-[#1E2636] bg-[#171D2B] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <RefreshCw className={`h-3 w-3 ${isBusyRestarting ? 'animate-spin' : ''}`} />
            {t('diagnostics.restartSidecar')}
          </button>
          <button
            type="button"
            onClick={() => setDiagnosticsOpen(false)}
            aria-label={t('common.close')}
            className="rounded p-1 text-slate-400 hover:bg-[#1E2636] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div
        ref={logBoxRef}
        className="flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-slate-300"
      >
        {sidecarLogs.length === 0 ? (
          <p className="text-slate-500">{t('diagnostics.empty')}</p>
        ) : (
          sidecarLogs.map((line, i) => (
            <div key={i} className="whitespace-pre-wrap break-all">
              {line}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
