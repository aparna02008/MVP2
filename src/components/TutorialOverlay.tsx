import { useEffect, useState } from 'react';
import type { PlayerRole } from '../game/types.ts';

interface TutorialOverlayProps {
  role: PlayerRole;
  onDismiss: () => void;
}

const STEPS = [
  {
    icon: '🔦',
    title: 'Place',
    body: 'Tap or click the map to deploy lights, barriers, or vehicles (up to 4). Tap a unit again to recall it.',
  },
  {
    icon: '➡️',
    title: 'Push',
    body: 'The wide amber ring gently steers the tiger. Stay clear of the tight red ring so it does not panic.',
  },
  {
    icon: '🏘️',
    title: 'Protect',
    body: 'Guide the tiger into the zoo enclosure on the left and hold calm for 3 seconds. Keep it out of the villages.',
  },
];

export function TutorialOverlay({ role, onDismiss }: TutorialOverlayProps) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setActive((prev) => (prev + 1) % STEPS.length);
    }, 1700);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDismiss]);

  const roleHint =
    role === 'lead'
      ? 'Your role: Ground Team Lead — place units to steer. Ask your Drone Pilot to ping at night.'
      : role === 'pilot'
        ? 'Your role: Drone Pilot — move the drone to spot, press Space to ping for both players, click or press E to send a calming sound pulse.'
        : 'Controls: Click to place or recall units · Space for drone ping · E or right-click for calming sound pulse.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-heading"
      className="absolute inset-0 z-30 flex items-center justify-center bg-[#091510]/82 p-4 backdrop-blur-[2px]"
      onClick={onDismiss}
    >
      <div
        className="w-full max-w-2xl rounded-lg border border-[#F5EFE4]/18 bg-[#112A1F] p-6 shadow-2xl sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#F5EFE4]/12 pb-4">
          <h2
            id="tutorial-heading"
            className="font-display text-3xl font-bold tracking-tight text-[#F5EFE4] sm:text-4xl"
          >
            How the rescue works
          </h2>
          <span className="text-xs text-[#C2B299]">Safe capture · 150 seconds max</span>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {STEPS.map((step, idx) => {
            const isCurrent = idx === active;
            return (
              <button
                key={step.title}
                type="button"
                onClick={() => setActive(idx)}
                className={`relative flex flex-col items-start rounded-md border p-4 text-left transition-colors ${
                  isCurrent
                    ? 'border-[#F29F3D]/80 bg-[#1A3B2C]'
                    : 'border-[#F5EFE4]/10 bg-[#0E231A] hover:border-[#F5EFE4]/25'
                }`}
              >
                <div className="relative flex h-12 w-12 items-center justify-center">
                  {isCurrent && (
                    <span
                      aria-hidden="true"
                      className="animate-ring-expand absolute inset-0 rounded-full border-2 border-[#F29F3D]/70"
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={`relative text-2xl ${isCurrent ? 'animate-step-float' : ''}`}
                  >
                    {step.icon}
                  </span>
                </div>
                <p className="mt-3 font-display text-2xl font-bold text-[#F5EFE4]">
                  {idx + 1}. {step.title}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#E4D8C3]/90">{step.body}</p>
              </button>
            );
          })}
        </div>

        <p className="mt-5 text-xs leading-relaxed text-[#E4D8C3]/85 sm:text-sm">{roleHint}</p>

        <div className="mt-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2" aria-hidden="true">
            {STEPS.map((s, idx) => (
              <span
                key={s.title}
                className={`h-1.5 rounded-sm transition-all ${
                  idx === active ? 'w-7 bg-[#E86A28]' : 'w-2.5 bg-[#F5EFE4]/25'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-md bg-[#E86A28] px-6 text-sm font-semibold text-[#0B1B14] transition-colors hover:bg-[#F2823D] whitespace-nowrap"
          >
            Start Rescue
          </button>
        </div>
      </div>
    </div>
  );
}
