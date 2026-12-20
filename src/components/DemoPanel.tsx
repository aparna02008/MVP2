interface DemoPanelProps {
  visible: boolean;
  onPanic: () => void;
  onNight: () => void;
  onWin: () => void;
  onVillageLoss: () => void;
  onTimeout: () => void;
  onRestart: () => void;
  onToggleVisible: () => void;
}

export function DemoPanel({
  visible,
  onPanic,
  onNight,
  onWin,
  onVillageLoss,
  onTimeout,
  onRestart,
  onToggleVisible,
}: DemoPanelProps) {
  if (!visible) {
    return (
      <button
        type="button"
        onClick={onToggleVisible}
        aria-label="Show demo controls"
        className="absolute bottom-3 left-3 z-20 inline-flex h-9 shrink-0 touch-manipulation items-center gap-1.5 rounded-md border border-[#F5EFE4]/20 bg-[#0B1B14]/80 px-3 font-mono text-xs font-semibold text-[#F29F3D] backdrop-blur-[2px] shadow-lg transition-colors hover:border-[#F29F3D]/70 hover:bg-[#1A3B2C] whitespace-nowrap"
      >
        Demo (H)
      </button>
    );
  }

  const actions: Array<{ key: string; label: string; onClick: () => void }> = [
    { key: 'P', label: 'Panic', onClick: onPanic },
    { key: 'N', label: 'Night', onClick: onNight },
    { key: 'W', label: 'Win', onClick: onWin },
    { key: 'L', label: 'Village Loss', onClick: onVillageLoss },
    { key: 'T', label: 'Timeout', onClick: onTimeout },
    { key: 'R', label: 'Restart', onClick: onRestart },
  ];

  return (
    <aside
      aria-label="Demo controls"
      className="absolute bottom-3 left-3 z-20 flex max-w-[calc(100%-1.5rem)] flex-col gap-1.5 rounded-md border border-[#F5EFE4]/20 bg-[#0B1B14]/84 p-2 backdrop-blur-[2px] shadow-lg"
    >
      <div className="flex items-center justify-between gap-3 px-0.5">
        <span className="font-mono text-[10px] font-semibold tracking-wider text-[#F29F3D] uppercase">
          Demo Mode
        </span>
        <button
          type="button"
          onClick={onToggleVisible}
          title="Hide demo panel (H)"
          className="inline-flex h-7 touch-manipulation items-center rounded border border-[#F5EFE4]/12 bg-[#112A1F]/70 px-2 font-mono text-[10px] font-medium text-[#E4D8C3] transition-colors hover:border-[#F29F3D]/60 hover:bg-[#1A3B2C] hover:text-[#F5EFE4] whitespace-nowrap"
        >
          Hide (H)
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            onClick={a.onClick}
            className="inline-flex h-9 shrink-0 touch-manipulation items-center gap-1 rounded border border-[#F5EFE4]/16 bg-[#112A1F]/90 px-2.5 text-xs font-medium text-[#F5EFE4] transition-colors hover:border-[#F29F3D]/70 hover:bg-[#1A3B2C] active:bg-[#24503B] sm:h-8 whitespace-nowrap"
          >
            <span>{a.label}</span>
            <span className="font-mono text-[10px] font-semibold text-[#F29F3D]">({a.key})</span>
          </button>
        ))}
      </div>
    </aside>
  );
}
