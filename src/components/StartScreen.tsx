import { useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

interface StartScreenProps {
  muted: boolean;
  onToggleMute: () => void;
  onStartSolo: () => void;
  onStartDemo: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  connecting: boolean;
  notice: string | null;
  seedActive: number | null;
  demoMode?: boolean;
}

const HERO_IMG = '/src/assets/images/hero_chennai_dusk_1797521277446.jpg';

export function StartScreen({
  muted,
  onToggleMute,
  onStartSolo,
  onStartDemo,
  onCreateRoom,
  onJoinRoom,
  connecting,
  notice,
  seedActive,
  demoMode = false,
}: StartScreenProps) {
  const [showJoin, setShowJoin] = useState(false);
  const [code, setCode] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z]/g, '');
    if (cleaned.length === 4) {
      onJoinRoom(cleaned);
    }
  };

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-y-auto overflow-x-hidden bg-gradient-to-br from-[#0B1B14] via-[#1A3525] to-[#5B2E14]">
      {/* Bespoke painted golden-hour Chennai backdrop */}
      {!imgFailed && (
        <img
          src={HERO_IMG}
          alt="A Bengal tiger standing at dusk on the edge of the Chennai forest reserve as ranger vehicles and a drone watch from afar"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[72%_center] select-none"
        />
      )}

      {/* Measured contrast scrim preserving the tiger on the right third */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B1B14]/94 via-[#0B1B14]/76 to-[#0B1B14]/24"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1B14]/90 via-transparent to-[#0B1B14]/45"
      />

      {/* Quiet top bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-6 px-6 pt-6 sm:px-10 sm:pt-8">
        <p className="text-xs font-medium tracking-wide text-[#E4D8C3]/85 sm:text-sm">
          Chennai Desk <span aria-hidden="true" className="mx-1.5 text-[#E86A28]">·</span> December 2026
          <span aria-hidden="true" className="mx-1.5 text-[#E86A28]">·</span> Special Dispatch
          {seedActive !== null && (
            <>
              <span aria-hidden="true" className="mx-1.5 text-[#E86A28]">·</span>
              <span className="font-mono text-[#F29F3D] tabular-nums">Seed {seedActive}</span>
            </>
          )}
        </p>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#F5EFE4]/20 bg-[#0B1B14]/70 text-[#F5EFE4] transition-colors hover:border-[#F29F3D]/60 hover:text-[#F29F3D]"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </header>

      {/* Editorial headline & actions */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-8 sm:px-10">
        <div className="max-w-xl">
          <div className="mb-3 h-px w-20 bg-[#E86A28]" aria-hidden="true" />

          <h1 className="font-display text-6xl font-extrabold leading-[0.9] tracking-tight text-[#F5EFE4] sm:text-8xl">
            TIGER RUSH
          </h1>

          <p className="mt-5 text-balance text-xl font-semibold leading-snug text-[#F5EFE4] sm:text-2xl">
            “Bengal tiger wanders into Vandalur scrubland as rangers, vets, drone pilots and residents launch
            peaceful eight-day rescue.”
          </p>

          <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#E4D8C3]/90 sm:text-base">
            No traps. No harm. Position calm pressure rings and drone sweeps to guide the tiger safely back
            into the zoo enclosure in 150 seconds.
          </p>

          {notice && (
            <p
              role="status"
              className="mt-4 rounded-md border border-[#F29F3D]/40 bg-[#1B3122]/90 px-3.5 py-2.5 text-sm text-[#FCE2A8]"
            >
              {notice}
            </p>
          )}

          {/* Primary & secondary CTAs */}
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onStartSolo}
              disabled={connecting}
              className="inline-flex h-12 shrink-0 items-center justify-center rounded-md bg-[#E86A28] px-7 text-sm font-semibold text-[#0B1B14] transition-colors hover:bg-[#F2823D] active:bg-[#D4591B] disabled:opacity-60 whitespace-nowrap"
            >
              Play Solo
            </button>

            <button
              type="button"
              onClick={onCreateRoom}
              disabled={connecting}
              className="inline-flex h-12 shrink-0 items-center justify-center rounded-md border border-[#F5EFE4]/30 bg-[#112A1F]/80 px-5 text-sm font-semibold text-[#F5EFE4] transition-colors hover:border-[#F29F3D]/70 hover:bg-[#1A3B2C] disabled:opacity-60 whitespace-nowrap"
            >
              {connecting ? 'Connecting...' : 'Create Room'}
            </button>

            <button
              type="button"
              onClick={() => setShowJoin((v) => !v)}
              disabled={connecting}
              className="inline-flex h-12 shrink-0 items-center justify-center rounded-md border border-[#F5EFE4]/20 bg-[#0B1B14]/60 px-5 text-sm font-semibold text-[#E4D8C3] transition-colors hover:border-[#F5EFE4]/50 hover:text-[#F5EFE4] disabled:opacity-60 whitespace-nowrap"
            >
              Join Room
            </button>

            <button
              type="button"
              onClick={onStartDemo}
              disabled={connecting}
              className="inline-flex h-12 shrink-0 touch-manipulation items-center justify-center rounded-md border border-[#F29F3D]/55 bg-[#2B1F10]/78 px-5 text-sm font-semibold text-[#FCE2A8] transition-colors hover:border-[#F29F3D] hover:bg-[#3A2812] disabled:opacity-60 whitespace-nowrap"
            >
              Demo Mode
            </button>
          </div>

          {showJoin && (
            <form onSubmit={handleJoinSubmit} className="mt-4 flex max-w-xs items-center gap-2">
              <label htmlFor="room-code-input" className="sr-only">
                4-letter room code
              </label>
              <input
                id="room-code-input"
                type="text"
                inputMode="text"
                maxLength={4}
                autoComplete="off"
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
                placeholder="ABCD"
                className="h-11 w-32 rounded-md border border-[#F5EFE4]/30 bg-[#0B1B14]/90 px-3 text-center font-mono text-lg font-semibold tracking-[0.28em] text-[#F5EFE4] placeholder:text-[#C2B299]/40 tabular-nums"
              />
              <button
                type="submit"
                disabled={connecting || code.length !== 4}
                className="inline-flex h-11 shrink-0 items-center justify-center rounded-md bg-[#F29F3D] px-5 text-sm font-semibold text-[#0B1B14] transition-colors hover:bg-[#F7B55E] disabled:opacity-45 whitespace-nowrap"
              >
                Join
              </button>
            </form>
          )}

          {demoMode && (
            <p className="mt-4 font-mono text-[11px] text-[#F29F3D]/90">
              Demo: W win · L village loss · T timeout · P panic · N night · R restart
            </p>
          )}
        </div>
      </main>

      {/* Compact 3-icon rule footer */}
      <footer className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-6 sm:px-10 sm:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#F5EFE4]/15 pt-4 text-sm text-[#E4D8C3]">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true">🔦</span>
              <strong className="font-semibold text-[#F5EFE4]">Place</strong>
              <span className="text-[#C2B299]">Up to 4 units</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true">➡️</span>
              <strong className="font-semibold text-[#F5EFE4]">Push</strong>
              <span className="text-[#C2B299]">Outer ring steers</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true">🏘️</span>
              <strong className="font-semibold text-[#F5EFE4]">Protect</strong>
              <span className="text-[#C2B299]">Keep villages calm</span>
            </span>
          </div>

          <p className="text-xs text-[#C2B299]">Solo works offline · Co-op pairs 2 players</p>
        </div>
      </footer>
    </div>
  );
}
