import { useState } from 'react';
import { Star } from 'lucide-react';
import type { LoseReason, MatchStats } from '../game/types.ts';

interface EndScreenProps {
  won: boolean;
  loseReason: LoseReason;
  elapsed: number;
  villageAlert: number;
  stars: number;
  stats: MatchStats;
  onPlayAgain: () => void;
  onTitle: () => void;
}

const WIN_IMG = '/src/assets/images/sanctuary_calm_tiger_1797521279316.jpg';

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, '0');
  return m > 0 ? `${m}m ${s}s` : `${sec.toFixed(1)}s`;
}

export function EndScreen({
  won,
  loseReason,
  elapsed,
  villageAlert,
  stars,
  stats,
  onPlayAgain,
  onTitle,
}: EndScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const headline = won
    ? 'Safe rescue complete'
    : loseReason === 'alert'
      ? 'Village alert reached 100%'
      : 'Shift ended — time up';

  const summary = won
    ? 'The tiger walked calmly back into the Vandalur sanctuary and the veterinary team closed the gate safely.'
    : loseReason === 'alert'
      ? 'Residents stayed safely indoors while forest teams paused the operation to regroup and clear the lane.'
      : 'The 150-second window closed before the tiger settled inside the enclosure. A fresh team is ready to continue.';

  const breachLabel =
    stats.villageBreachSec > 0.05
      ? `0 m (${stats.villageBreachSec.toFixed(1)}s inside)`
      : `${stats.closestVillageDistM} m away`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-heading"
      className="absolute inset-0 z-30 flex items-center justify-center bg-[#091510]/84 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-lg border border-[#F5EFE4]/18 bg-[#112A1F] shadow-2xl">
        {/* Top banner illustration on win, atmospheric gradient on loss */}
        {won && !imgFailed ? (
          <div className="relative h-44 w-full overflow-hidden bg-[#183828]">
            <img
              src={WIN_IMG}
              alt="Bengal tiger resting calmly beside a tranquil waterhole in the Chennai zoo sanctuary"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full scale-108 object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#112A1F] via-transparent to-transparent"
            />
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="h-20 w-full bg-gradient-to-r from-[#4A2012] via-[#7A3519] to-[#1A3527]"
          />
        )}

        <div className="p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={`text-xs font-semibold ${won ? 'text-[#8CE5A8]' : 'text-[#FF8A5B]'}`}>
              {won ? 'Victory · Vet team confirmed safe' : 'Operation paused · Try again'}
            </p>

            {/* 1 to 3 Star Rating */}
            <div className="flex items-center gap-1" aria-label={`${stars} out of 3 stars`}>
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  className={`h-5 w-5 ${
                    n <= stars ? 'fill-[#F2B84B] text-[#F2B84B]' : 'text-[#F5EFE4]/22'
                  }`}
                />
              ))}
            </div>
          </div>

          <h2
            id="end-heading"
            className="mt-1.5 font-display text-4xl font-extrabold tracking-tight text-[#F5EFE4] sm:text-5xl"
          >
            {headline}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#E4D8C3]/90">{summary}</p>

          {/* Stats grid */}
          <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-[#F5EFE4]/12 pt-4 sm:grid-cols-4">
            <div>
              <dt className="text-[11px] text-[#C2B299]">Time</dt>
              <dd className="mt-0.5 font-mono text-base font-semibold text-[#F5EFE4] tabular-nums">
                {formatElapsed(elapsed)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#C2B299]">Panics</dt>
              <dd className="mt-0.5 font-mono text-base font-semibold text-[#F5EFE4] tabular-nums">
                {stats.panicCount}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#C2B299]">Closest breach</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-[#F5EFE4] tabular-nums">
                {breachLabel}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#C2B299]">Alert peak</dt>
              <dd className="mt-0.5 font-mono text-base font-semibold text-[#F5EFE4] tabular-nums">
                {Math.round(villageAlert)}%
              </dd>
            </div>
          </dl>

          <p className="mt-3 text-xs text-[#C2B299] tabular-nums">
            Score {stats.score.toLocaleString()} <span aria-hidden="true">·</span> Best streak ×
            {stats.maxCombo}
            {stats.villagerRescued && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-[#8CE5A8]">Villager escorted safely</span>
              </>
            )}
          </p>

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={onPlayAgain}
              className="inline-flex h-11 flex-1 items-center justify-center rounded-md bg-[#E86A28] px-6 text-sm font-semibold text-[#0B1B14] transition-colors hover:bg-[#F2823D] whitespace-nowrap"
            >
              Play Again
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-md border border-[#F5EFE4]/20 px-5 text-sm font-semibold text-[#E4D8C3] transition-colors hover:border-[#F5EFE4]/50 whitespace-nowrap"
            >
              Title
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
