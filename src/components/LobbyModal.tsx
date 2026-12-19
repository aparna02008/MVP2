import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface LobbyModalProps {
  code: string;
  role: 'lead' | 'pilot';
  partnerConnected: boolean;
  onStartMatch: () => void;
  onCancel: () => void;
}

export function LobbyModal({
  code,
  role,
  partnerConnected,
  onStartMatch,
  onCancel,
}: LobbyModalProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted iframe
    }
  };

  return (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0B1B14] via-[#132C20] to-[#0B1B14] p-4">
      <div className="w-full max-w-md rounded-lg border border-[#F5EFE4]/18 bg-[#112A1F] p-6 shadow-2xl sm:p-8">
        <p className="text-xs font-medium text-[#F29F3D]">Two-player co-op room</p>
        <h2 className="mt-1 font-display text-4xl font-bold tracking-tight text-[#F5EFE4]">
          Share room code
        </h2>

        <div className="mt-5 flex items-center justify-between gap-3 rounded-md border border-[#F5EFE4]/16 bg-[#0B1B14] px-4 py-3.5">
          <span className="font-mono text-4xl font-semibold tracking-[0.28em] text-[#F5EFE4] tabular-nums">
            {code}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-[#F5EFE4]/20 bg-[#183829] px-3 text-xs font-semibold text-[#F5EFE4] transition-colors hover:border-[#F29F3D]/60 whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#8CE5A8]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="mt-5 space-y-2.5 border-t border-[#F5EFE4]/12 pt-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-[#C2B299]">Player 1 · Ground Team Lead</span>
            <span className="font-semibold text-[#8CE5A8]">
              {role === 'lead' ? 'You' : partnerConnected ? 'Ready' : 'Waiting'}
            </span>
          </div>
          <p className="text-xs text-[#C2B299]/80">Places up to 4 lights, barriers, and vehicles to steer.</p>

          <div className="mt-3 flex items-center justify-between">
            <span className="text-[#C2B299]">Player 2 · Drone Pilot</span>
            <span className={`font-semibold ${role === 'pilot' || partnerConnected ? 'text-[#8CE5A8]' : 'text-[#F29F3D]'}`}>
              {role === 'pilot' ? 'You' : partnerConnected ? 'Ready' : 'Waiting...'}
            </span>
          </div>
          <p className="text-xs text-[#C2B299]/80">Spots at night, fires map-wide ping, sends calming sound pulse.</p>
        </div>

        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-md border border-[#F5EFE4]/20 px-4 text-sm font-semibold text-[#E4D8C3] transition-colors hover:border-[#F5EFE4]/50 whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onStartMatch}
            disabled={!partnerConnected}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-md bg-[#E86A28] px-5 text-sm font-semibold text-[#0B1B14] transition-colors hover:bg-[#F2823D] disabled:opacity-45 whitespace-nowrap"
          >
            {partnerConnected ? 'Start Match' : 'Waiting for partner...'}
          </button>
        </div>
      </div>
    </div>
  );
}
