interface LevelMeterProps {
  label: string;
  db: number;
  muted?: boolean;
  compact?: boolean;
}

export function LevelMeter({ label, db, muted = false, compact = false }: LevelMeterProps) {
  const effectiveDb = muted ? -72 : db;
  const pct = Math.max(0, Math.min(100, ((effectiveDb + 60) / 60) * 100));
  const displayDb =
    effectiveDb <= -65 ? '-∞' : `${effectiveDb > 0 ? '+' : ''}${effectiveDb.toFixed(0)}`;

  const barColor =
    muted
      ? 'bg-slate-600'
      : effectiveDb > -6
        ? 'bg-rose-500'
        : effectiveDb > -18
          ? 'bg-amber-400'
          : 'bg-emerald-500';

  return (
    <div className={`flex items-center gap-2 ${compact ? 'w-28' : 'w-full'}`}>
      <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 shrink-0">
        {label}
      </span>
      <div
        className="relative h-2 flex-1 overflow-hidden rounded-full bg-[#0B0E14] border border-[#1E2636]"
        role="meter"
        aria-label={label}
        aria-valuemin={-60}
        aria-valuemax={0}
        aria-valuenow={Math.round(effectiveDb)}
      >
        <div
          className={`h-full transition-[width] duration-75 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-10 text-right font-mono text-[11px] tabular-nums text-slate-300 shrink-0">
        {displayDb}
      </span>
    </div>
  );
}
