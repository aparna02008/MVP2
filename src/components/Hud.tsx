import { LogOut, Radio, Volume2, VolumeX } from 'lucide-react';
import type { PlayerRole, ResponderKind, TimePhase } from '../game/types.ts';
import {
  CALM_HOLD_REQUIRED,
  LURE_COOLDOWN,
  MATCH_DURATION,
  MAX_RESPONDERS,
  PING_COOLDOWN,
} from '../game/types.ts';

export interface HudSnapshot {
  elapsed: number;
  phase: TimePhase;
  villageAlert: number;
  stress: number;
  bolting: boolean;
  calmHold: number;
  inEnclosure: boolean;
  responderCount: number;
  pingCooldown: number;
  pingActive: boolean;
  lureCooldown: number;
  lureActive: boolean;
  villagerActive: boolean;
  villagerDanger: boolean;
  combo: number;
  score: number;
}

interface HudProps {
  hud: HudSnapshot;
  role: PlayerRole;
  canPlace: boolean;
  canUseDrone: boolean;
  roomCode: string | null;
  selectedKind: ResponderKind | null;
  onSelectKind: (kind: ResponderKind | null) => void;
  onPing: () => void;
  onLure: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onExit: () => void;
  notice: string | null;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function Hud({
  hud,
  role,
  canPlace,
  canUseDrone,
  roomCode,
  selectedKind,
  onSelectKind,
  onPing,
  onLure,
  muted,
  onToggleMute,
  onExit,
  notice,
}: HudProps) {
  const timeLeft = Math.max(0, MATCH_DURATION - hud.elapsed);
  const timePct = (timeLeft / MATCH_DURATION) * 100;
  const calmPct = Math.min(100, (hud.calmHold / CALM_HOLD_REQUIRED) * 100);
  const alertPct = Math.min(100, hud.villageAlert);
  const stressPct = Math.min(100, hud.stress);

  const phaseLabel = hud.phase === 'day' ? 'Daylight' : hud.phase === 'dusk' ? 'Dusk' : 'Night';

  const pingReady = hud.pingCooldown <= 0.05;
  const pingProgress = pingReady ? 1 : 1 - hud.pingCooldown / PING_COOLDOWN;
  const ringR = 17;
  const ringC = 2 * Math.PI * ringR;

  const lureReady = hud.lureCooldown <= 0.05;
  const lureProgress = lureReady ? 1 : 1 - hud.lureCooldown / LURE_COOLDOWN;

  // Dynamic single-line objective always visible
  let objective = 'Guide the tiger into the zoo enclosure on the left — keep it calm and away from the villages.';
  if (hud.inEnclosure) {
    objective =
      hud.stress <= 36
        ? 'Tiger is inside the enclosure — keep it calm for 3 continuous seconds.'
        : 'Tiger is inside the enclosure — keep units back while it calms down.';
  } else if (hud.bolting) {
    objective = 'Tiger panicked and is bolting — give it space until stress drops.';
  } else if (hud.villagerDanger) {
    objective = 'Protect the crossing villager on GST Road — gently steer the tiger west.';
  } else if (hud.villagerActive) {
    objective = 'Nightfall — ping to spot the tiger, protect the crossing villager, and guide it into the zoo.';
  } else if (hud.phase === 'night') {
    objective = 'Nightfall — watch your lights, use drone ping, and guide the tiger into the zoo.';
  } else if (role === 'pilot') {
    objective = 'Move the drone to spot the tiger, press Space to ping for your partner, and click to lure.';
  }

  const unitButtons: Array<{ kind: ResponderKind; label: string }> = [
    { kind: 'light', label: 'Light' },
    { kind: 'barrier', label: 'Barrier' },
    { kind: 'vehicle', label: 'Vehicle' },
  ];

  return (
    <div className="z-20 shrink-0 border-b border-[#F5EFE4]/14 bg-[#0D2118]">
      {/* Main HUD strip: 4 bars + Ping ring + Lure + Unit selector + Utility buttons */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 sm:px-5">
        {/* Four primary meter bars */}
        <div className="grid min-w-[260px] flex-1 grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
          {/* 1. Time */}
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between text-[11px] sm:text-xs">
              <span className="font-semibold text-[#E4D8C3]">
                Time <span className="font-normal text-[#C2B299]">· {phaseLabel}</span>
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  timeLeft <= 30 ? 'text-[#FF8A5B]' : 'text-[#F5EFE4]'
                }`}
              >
                {formatTime(timeLeft)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-sm bg-[#1A3527]">
              <div
                className={`h-full transition-[width] duration-100 ${
                  hud.phase === 'day'
                    ? 'bg-[#F2B84B]'
                    : hud.phase === 'dusk'
                      ? 'bg-[#E86A28]'
                      : 'bg-[#D64B2A]'
                }`}
                style={{ width: `${timePct}%` }}
              />
            </div>
          </div>

          {/* 2. Village Alert */}
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between text-[11px] sm:text-xs">
              <span className="font-semibold text-[#E4D8C3]">Village Alert</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  alertPct >= 65 ? 'text-[#FF704D]' : 'text-[#F5EFE4]'
                }`}
              >
                {Math.round(alertPct)}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-sm bg-[#1A3527]">
              <div
                className={`h-full transition-[width] duration-100 ${
                  alertPct >= 65 ? 'bg-[#E64A2E]' : alertPct >= 25 ? 'bg-[#E87A30]' : 'bg-[#C98E42]'
                }`}
                style={{ width: `${alertPct}%` }}
              />
            </div>
          </div>

          {/* 3. Tiger Stress */}
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between text-[11px] sm:text-xs">
              <span className="font-semibold text-[#E4D8C3]">
                Tiger Stress
                {hud.bolting && <span className="ml-1 font-semibold text-[#FF704D]">Bolting</span>}
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  hud.bolting || stressPct >= 75 ? 'text-[#FF704D]' : 'text-[#F5EFE4]'
                }`}
              >
                {Math.round(stressPct)}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-sm bg-[#1A3527]">
              <div
                className={`h-full transition-[width] duration-100 ${
                  hud.bolting || stressPct >= 75
                    ? 'bg-[#E8452A]'
                    : stressPct >= 40
                      ? 'bg-[#F29F3D]'
                      : 'bg-[#6FBF85]'
                }`}
                style={{ width: `${stressPct}%` }}
              />
            </div>
          </div>

          {/* 4. Calm Hold */}
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between text-[11px] sm:text-xs">
              <span className="font-semibold text-[#E4D8C3]">Calm Hold</span>
              <span className="font-mono font-semibold text-[#8CE5A8] tabular-nums">
                {hud.calmHold.toFixed(1)}/{CALM_HOLD_REQUIRED}s
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-sm bg-[#1A3527]">
              <div
                className="h-full bg-[#68D38E] transition-[width] duration-100"
                style={{ width: `${calmPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Action controls: Ping ring, Lure ring, Units, Mute, Exit */}
        <div className="flex shrink-0 items-center gap-2.5">
          {canPlace && (
            <div className="hidden items-center gap-2 border-r border-[#F5EFE4]/12 pr-3 lg:flex">
              <span className="font-mono text-xs text-[#E4D8C3] tabular-nums">
                Units {hud.responderCount}/{MAX_RESPONDERS}
              </span>
              <div className="flex items-center rounded-md bg-[#091811] p-0.5">
                {unitButtons.map((u) => {
                  const active = selectedKind === u.kind;
                  return (
                    <button
                      key={u.kind}
                      type="button"
                      onClick={() => onSelectKind(active ? null : u.kind)}
                      className={`h-7 rounded px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#E86A28] text-[#0B1B14]'
                          : 'text-[#C2B299] hover:text-[#F5EFE4]'
                      }`}
                    >
                      {u.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Drone Ping Cooldown Ring */}
          <button
            type="button"
            onClick={onPing}
            disabled={!canUseDrone || !pingReady}
            title={canUseDrone ? 'Drone Ping (Space)' : 'Controlled by Drone Pilot'}
            className={`group relative flex h-11 items-center gap-2 rounded-md border px-2.5 transition-colors whitespace-nowrap ${
              !canUseDrone
                ? 'cursor-default border-[#F5EFE4]/10 bg-[#0A1A13] opacity-65'
                : pingReady
                  ? 'border-[#F2B84B]/75 bg-[#1B3A29] hover:bg-[#234B35]'
                  : 'border-[#F5EFE4]/12 bg-[#0B1C14]'
            }`}
          >
            <svg className="h-9 w-9 -rotate-90" viewBox="0 0 42 42" aria-hidden="true">
              <circle cx="21" cy="21" r={ringR} fill="none" stroke="rgba(245,239,228,0.14)" strokeWidth="3.5" />
              <circle
                cx="21"
                cy="21"
                r={ringR}
                fill="none"
                stroke={hud.pingActive ? '#8CE5A8' : pingReady ? '#F2B84B' : '#E86A28'}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringC * (1 - pingProgress)}
              />
            </svg>
            <div className="flex flex-col items-start leading-tight">
              <span className="text-[11px] font-semibold text-[#F5EFE4]">Ping</span>
              <span className="font-mono text-[10px] text-[#C2B299] tabular-nums">
                {hud.pingActive ? 'Live' : pingReady ? 'Space' : `${Math.ceil(hud.pingCooldown)}s`}
              </span>
            </div>
          </button>

          {/* Calming Sound Pulse (Lure) */}
          {canUseDrone && (
            <button
              type="button"
              onClick={onLure}
              disabled={!lureReady}
              title="Calming Sound Pulse (E or right-click)"
              className={`relative flex h-11 items-center gap-2 rounded-md border px-2.5 transition-colors whitespace-nowrap ${
                lureReady
                  ? 'border-[#68D38E]/60 bg-[#153525] hover:bg-[#1D4732]'
                  : 'border-[#F5EFE4]/12 bg-[#0B1C14]'
              }`}
            >
              <svg className="h-9 w-9 -rotate-90" viewBox="0 0 42 42" aria-hidden="true">
                <circle cx="21" cy="21" r={ringR} fill="none" stroke="rgba(245,239,228,0.14)" strokeWidth="3.5" />
                <circle
                  cx="21"
                  cy="21"
                  r={ringR}
                  fill="none"
                  stroke={lureReady || hud.lureActive ? '#68D38E' : '#4E8C66'}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  strokeDashoffset={ringC * (1 - lureProgress)}
                />
              </svg>
              <div className="hidden flex-col items-start leading-tight sm:flex">
                <span className="text-[11px] font-semibold text-[#F5EFE4]">Lure</span>
                <span className="font-mono text-[10px] text-[#C2B299] tabular-nums">
                  {hud.lureActive ? 'Active' : lureReady ? (role === 'pilot' ? 'Click' : 'Key E') : `${Math.ceil(hud.lureCooldown)}s`}
                </span>
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#F5EFE4] sm:hidden tabular-nums">
                {lureReady ? 'Lure' : `${Math.ceil(hud.lureCooldown)}s`}
              </span>
            </button>
          )}

          {/* Mute */}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#F5EFE4]/16 bg-[#0A1A13] text-[#E4D8C3] transition-colors hover:border-[#F29F3D]/60 hover:text-[#F5EFE4]"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {/* Leave */}
          <button
            type="button"
            onClick={onExit}
            aria-label="Return to title screen"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#F5EFE4]/16 bg-[#0A1A13] text-[#E4D8C3] transition-colors hover:border-[#E86A28]/60 hover:text-[#F5EFE4]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Always-visible one-line objective strip */}
      <div className="border-t border-[#F5EFE4]/8 bg-[#091811] px-3 py-1 sm:px-5">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-4 text-xs">
          <p className="truncate font-medium text-[#E4D8C3]">
            <span className="mr-2 font-semibold text-[#F29F3D]">Objective</span>
            {objective}
          </p>
          <p className="hidden shrink-0 items-center gap-2 text-[#C2B299] md:flex whitespace-nowrap">
            {canPlace && (
              <span className="font-mono tabular-nums lg:hidden">
                Units {hud.responderCount}/{MAX_RESPONDERS}
              </span>
            )}
            {roomCode ? (
              <>
                <Radio className="h-3.5 w-3.5 text-[#68D38E]" aria-hidden="true" />
                <span>{role === 'lead' ? 'Ground Team Lead' : 'Drone Pilot'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#F5EFE4] tabular-nums">Room {roomCode}</span>
              </>
            ) : (
              <span>Solo · Space ping · E lure</span>
            )}
          </p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="border-t border-[#F29F3D]/35 bg-[#332210] px-4 py-1.5 text-center text-xs font-medium text-[#FCE2A8]"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
