interface DemoPanelProps {
  visible: boolean;
  onWin: () => void;
  onVillageLoss: () => void;
  onTimeout: () => void;
  onPanic: () => void;
  onNight: () => void;
  onRestart: () => void;
  onToggleVisible: () => void;
}

export function DemoPanel({
  visible,
  onWin,
  onVillageLoss,
  onTimeout,
  onPanic,
  onNight,
  onRestart,
  onToggleVisible,
}: DemoPanelProps) {
  if (!visible) return null;

  const actions: Array<{ key: string; label: string; onClick: () => void }> = [
    { key: 'W', label: 'Win', onClick: onWin },
    { key: 'L', label: 'Alert Loss', onClick: onVillageLoss },
    { key: 'T', label: 'Timeout', onClick: onTimeout },
    { key: 'P', label: 'Panic', onClick: onPanic },
    { key: 'N', label: 'Night', onClick: onNight },
    { key: 'R', label: 'Restart', onClick: onRestart },
  ];

  return (
    <aside
      aria-label="Demo controls"
      className="absolute bottom-3 left-3 z-20 flex flex-col gap-1.5 rounded-md border border-[#F5EFE4]/20 bg-[#0B1B14]/80 p-2 backdrop-blur-[2px] shadow-lg"
    >
      <div className="flex items-center justify-between gap-3 px-0.5">
        <span className="font-mono text-[10px] font-semibold tracking-wider text-[#F29F3D] uppercase">
          Demo
        </span>
        <button
          type="button"
          onClick={onToggleVisible}
          title="Hide demo panel (H)"
          className="rounded px-1.5 py-0.5 font-mono text-[10px] text-[#C2B299] transition-colors hover:bg-[#1A3B2C] hover:text-[#F5EFE4]"
        >
          H Hide
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            onClick={a.onClick}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-[#F5EFE4]/15 bg-[#112A1F]/85 px-2 text-[11px] font-medium text-[#F5EFE4] transition-colors hover:border-[#F29F3D]/70 hover:bg-[#1A3B2C] whitespace-nowrap"
          >
            <span className="font-mono text-[10px] font-semibold text-[#F29F3D]">{a.key}</span>
            <span>{a.label}</span>
          </button>
        ))}
      </div>
    </aside>
  );
}
