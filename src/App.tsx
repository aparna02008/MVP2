import { useCallback, useEffect, useRef, useState } from 'react';
import { Radio } from 'lucide-react';
import { DemoPanel } from './components/DemoPanel.tsx';
import { EndScreen } from './components/EndScreen.tsx';
import { Hud, type HudSnapshot } from './components/Hud.tsx';
import { LobbyModal } from './components/LobbyModal.tsx';
import { StartScreen } from './components/StartScreen.tsx';
import { TutorialOverlay } from './components/TutorialOverlay.tsx';
import { GameAudio } from './game/audio.ts';
import { CoopClient, interpolateSnapshots, type TimedSnapshot } from './game/coopClient.ts';
import { GameRenderer } from './game/renderer.ts';
import { parseSeedString } from './game/rng.ts';
import {
  createMatchState,
  demoTriggerPanic,
  demoTriggerTimeout,
  demoTriggerVillageLoss,
  demoTriggerWin,
  getStarRating,
  placeOrRecallResponder,
  setDroneTarget,
  skipToNight,
  stepMatch,
  triggerLure,
  triggerPing,
} from './game/simulation.ts';
import type {
  LoseReason,
  MatchState,
  MatchStats,
  NetworkSnapshot,
  PlayerRole,
  ResponderKind,
  SimEvent,
} from './game/types.ts';
import { WORLD_H, WORLD_W } from './game/types.ts';

type ScreenMode = 'title' | 'lobby' | 'playing';

const INITIAL_HUD: HudSnapshot = {
  elapsed: 0,
  phase: 'day',
  villageAlert: 0,
  stress: 8,
  bolting: false,
  calmHold: 0,
  inEnclosure: false,
  responderCount: 0,
  pingCooldown: 0,
  pingActive: false,
  lureCooldown: 0,
  lureActive: false,
  villagerActive: false,
  villagerDanger: false,
  combo: 0,
  score: 0,
};

interface EndSummary {
  won: boolean;
  loseReason: LoseReason;
  elapsed: number;
  villageAlert: number;
  stars: number;
  stats: MatchStats;
}

const OPENING_RADIO =
  'Day 1 · Forest Control: Sanctuary gate is wide open. Guide the tiger west — keep it calm.';

export default function App() {
  const urlSeedRef = useRef<number | null>(null);
  const urlDemoModeRef = useRef<boolean | null>(null);
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (urlSeedRef.current === null) {
      urlSeedRef.current = parseSeedString(params.get('seed'));
    }
    if (urlDemoModeRef.current === null) {
      urlDemoModeRef.current = params.get('demo') === '1';
    }
  }
  const [demoMode, setDemoMode] = useState<boolean>(() => urlDemoModeRef.current === true);
  const [activeSeed, setActiveSeed] = useState<number | null>(() => urlSeedRef.current);
  const demoModeRef = useRef(demoMode);
  const activeSeedRef = useRef<number | null>(activeSeed);
  const [demoPanelVisible, setDemoPanelVisible] = useState(true);

  const [screen, setScreen] = useState<ScreenMode>('title');
  const [role, setRole] = useState<PlayerRole>('solo');
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [partnerConnected, setPartnerConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [titleNotice, setTitleNotice] = useState<string | null>(null);
  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const [leadDisconnected, setLeadDisconnected] = useState(false);

  const [showTutorial, setShowTutorial] = useState(false);
  const tutorialSeenRef = useRef(false);
  const showTutorialRef = useRef(false);

  const [selectedKind, setSelectedKind] = useState<ResponderKind | null>(null);
  const selectedKindRef = useRef<ResponderKind | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [radioMsg, setRadioMsg] = useState<{ id: number; text: string }>({
    id: 0,
    text: OPENING_RADIO,
  });
  const radioCounterRef = useRef(1);
  const [endSummary, setEndSummary] = useState<EndSummary | null>(null);

  // Persistent engine instances
  const audioRef = useRef<GameAudio | null>(null);
  if (!audioRef.current && typeof window !== 'undefined') {
    audioRef.current = new GameAudio();
  }
  const [muted, setMuted] = useState<boolean>(() => audioRef.current?.isMuted() ?? false);

  const rendererRef = useRef<GameRenderer | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const coopRef = useRef<CoopClient | null>(null);

  // Mutable simulation refs (60fps loop without React re-render churn)
  const soloStateRef = useRef<MatchState | null>(null);
  const prevSnapRef = useRef<TimedSnapshot | null>(null);
  const currSnapRef = useRef<TimedSnapshot | null>(null);
  const roleRef = useRef<PlayerRole>('solo');
  const leadDiscRef = useRef(false);
  const pointerRef = useRef({ x: WORLD_W / 2, y: WORLD_H / 2, inside: false, lastTouchAt: 0 });

  useEffect(() => {
    showTutorialRef.current = showTutorial;
  }, [showTutorial]);

  useEffect(() => {
    selectedKindRef.current = selectedKind;
  }, [selectedKind]);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  useEffect(() => {
    leadDiscRef.current = leadDisconnected;
  }, [leadDisconnected]);

  useEffect(() => {
    demoModeRef.current = demoMode;
  }, [demoMode]);

  useEffect(() => {
    activeSeedRef.current = activeSeed;
  }, [activeSeed]);

  const unlockAudio = useCallback(() => {
    audioRef.current?.unlock();
  }, []);

  const handleToggleMute = useCallback(() => {
    unlockAudio();
    const next = audioRef.current?.toggleMute() ?? false;
    setMuted(next);
  }, [unlockAudio]);

  const pushRadio = useCallback((text: string) => {
    radioCounterRef.current += 1;
    setRadioMsg({ id: radioCounterRef.current, text });
  }, []);

  const processEvents = useCallback(
    (events: SimEvent[]) => {
      for (const ev of events) {
        rendererRef.current?.handleEvent(ev);
        audioRef.current?.handleEvent(ev);
        if (ev.type === 'radio' && ev.text) {
          pushRadio(ev.text);
        }
      }
    },
    [pushRadio],
  );

  const syncHudFromState = useCallback((s: MatchState | NetworkSnapshot) => {
    setHud({
      elapsed: s.elapsed,
      phase: s.phase,
      villageAlert: s.villageAlert,
      stress: s.tiger.stress,
      bolting: s.tiger.bolting,
      calmHold: s.calmHold,
      inEnclosure: s.tiger.inEnclosure,
      responderCount: s.responders.length,
      pingCooldown: s.drone.pingCooldown,
      pingActive: s.drone.pingTimer > 0,
      lureCooldown: s.drone.lureCooldown,
      lureActive: s.drone.lureTimer > 0,
      villagerActive: s.villager.active,
      villagerDanger: s.villager.inDanger,
      combo: s.stats.combo,
      score: s.stats.score,
    });
  }, []);

  const startSolo = useCallback(
    (fallbackNotice?: string, opts?: { demo?: boolean; seed?: number | null }) => {
      unlockAudio();
      coopRef.current?.disconnect();
      coopRef.current = null;
      prevSnapRef.current = null;
      currSnapRef.current = null;

      const nextDemo = opts?.demo !== undefined ? opts.demo : urlDemoModeRef.current === true;
      const nextSeed = opts?.seed !== undefined ? opts.seed : urlSeedRef.current;

      demoModeRef.current = nextDemo;
      activeSeedRef.current = nextSeed;
      setDemoMode(nextDemo);
      setActiveSeed(nextSeed);
      if (nextDemo) {
        setDemoPanelVisible(true);
      }

      const fresh = createMatchState(nextSeed ?? undefined);
      soloStateRef.current = fresh;
      rendererRef.current?.resetEffects();
      audioRef.current?.reset();

      setRole('solo');
      setRoomCode(null);
      setPartnerConnected(false);
      setConnecting(false);
      setLeadDisconnected(false);
      setSelectedKind(null);
      setTitleNotice(null);
      setHudNotice(fallbackNotice ?? null);
      setEndSummary(null);
      pushRadio(OPENING_RADIO);
      syncHudFromState(fresh);
      setScreen('playing');
      audioRef.current?.setPlaying(true);

      if (!tutorialSeenRef.current) {
        setShowTutorial(true);
      }
    },
    [pushRadio, syncHudFromState, unlockAudio],
  );

  const handleStartDemo = useCallback(() => {
    startSolo(undefined, { demo: true, seed: 1 });
  }, [startSolo]);

  const exitToTitle = useCallback(() => {
    coopRef.current?.disconnect();
    coopRef.current = null;
    soloStateRef.current = null;
    prevSnapRef.current = null;
    currSnapRef.current = null;
    const baseDemo = urlDemoModeRef.current === true;
    const baseSeed = urlSeedRef.current;
    demoModeRef.current = baseDemo;
    activeSeedRef.current = baseSeed;
    setDemoMode(baseDemo);
    setActiveSeed(baseSeed);
    setDemoPanelVisible(true);
    setConnecting(false);
    setRoomCode(null);
    setPartnerConnected(false);
    setLeadDisconnected(false);
    setHudNotice(null);
    setEndSummary(null);
    setShowTutorial(false);
    setScreen('title');
    audioRef.current?.reset();
    audioRef.current?.setPlaying(false);
  }, []);

  const applyServerSnapshot = useCallback(
    (snapshot: NetworkSnapshot, reset: boolean) => {
      const now = performance.now();
      if (reset) {
        prevSnapRef.current = null;
        currSnapRef.current = { snapshot, receivedAt: now };
        rendererRef.current?.resetEffects();
        setEndSummary(null);
        setHudNotice(null);
        setLeadDisconnected(snapshot.leadDisconnected);
        pushRadio(OPENING_RADIO);
      } else {
        prevSnapRef.current = currSnapRef.current;
        currSnapRef.current = { snapshot, receivedAt: now };
        setLeadDisconnected(snapshot.leadDisconnected);
      }

      if (snapshot.events.length > 0) {
        processEvents(snapshot.events);
      }
      syncHudFromState(snapshot);

      if ((snapshot.status === 'won' || snapshot.status === 'lost') && !reset) {
        setEndSummary((prev) => {
          if (prev) return prev;
          return {
            won: snapshot.status === 'won',
            loseReason: snapshot.loseReason,
            elapsed: snapshot.elapsed,
            villageAlert: snapshot.villageAlert,
            stars: getStarRating(snapshot),
            stats: { ...snapshot.stats },
          };
        });
      }
    },
    [processEvents, pushRadio, syncHudFromState],
  );

  const connectCoop = useCallback(
    (initialMsg: { type: 'createRoom'; seed?: number } | { type: 'joinRoom'; code: string }) => {
      unlockAudio();
      setConnecting(true);
      setTitleNotice(null);

      const client = new CoopClient({
        onMessage: (msg) => {
          switch (msg.type) {
            case 'roomCreated':
              setConnecting(false);
              setRoomCode(msg.code);
              setRole(msg.role);
              setPartnerConnected(false);
              setScreen('lobby');
              break;
            case 'roomJoined':
              setConnecting(false);
              setRoomCode(msg.code);
              setRole(msg.role);
              setPartnerConnected(msg.partnerConnected);
              setScreen('lobby');
              break;
            case 'partnerJoined':
              setPartnerConnected(true);
              break;
            case 'partnerLeft':
              setPartnerConnected(false);
              setHudNotice(msg.notice);
              pushRadio(`Dispatch: ${msg.notice}`);
              if (msg.role === 'lead') {
                setLeadDisconnected(true);
              }
              break;
            case 'matchStarted':
              soloStateRef.current = null;
              applyServerSnapshot(msg.snapshot, true);
              setScreen('playing');
              audioRef.current?.setPlaying(true);
              if (!tutorialSeenRef.current) {
                setShowTutorial(true);
              }
              break;
            case 'state':
              applyServerSnapshot(msg.snapshot, false);
              break;
            case 'error':
              setConnecting(false);
              setTitleNotice(msg.message);
              client.disconnect();
              coopRef.current = null;
              break;
            default:
              break;
          }
        },
        onConnectionFailed: () => {
          // Automatic graceful fallback to Solo mode as required
          startSolo('Co-op server unavailable — switched automatically to Solo mode.');
        },
        onDisconnect: () => {
          setHudNotice((prev) => prev ?? 'Connection lost — continuing in Solo mode.');
          // If a live match was running, seamlessly continue offline in Solo
          const latest = currSnapRef.current?.snapshot;
          if (latest && latest.status === 'playing') {
            const migrated = createMatchState(urlSeedRef.current ?? undefined);
            migrated.elapsed = latest.elapsed;
            migrated.phase = latest.phase;
            migrated.villageAlert = latest.villageAlert;
            migrated.calmHold = latest.calmHold;
            migrated.responders = latest.responders.map((r) => ({ ...r }));
            migrated.tiger.x = latest.tiger.x;
            migrated.tiger.y = latest.tiger.y;
            migrated.tiger.vx = latest.tiger.vx;
            migrated.tiger.vy = latest.tiger.vy;
            migrated.tiger.heading = latest.tiger.heading;
            migrated.tiger.speed = latest.tiger.speed;
            migrated.tiger.stress = latest.tiger.stress;
            migrated.tiger.bolting = latest.tiger.bolting;
            migrated.drone = { ...latest.drone, autoPilot: false };
            migrated.villager = { ...latest.villager };
            migrated.stats = { ...latest.stats };
            soloStateRef.current = migrated;
            currSnapRef.current = null;
            prevSnapRef.current = null;
            coopRef.current = null;
            setRole('solo');
            setRoomCode(null);
            setLeadDisconnected(false);
          } else {
            startSolo('Connection lost — switched to Solo mode.');
          }
        },
      });

      coopRef.current = client;
      client.connect(initialMsg);
    },
    [applyServerSnapshot, pushRadio, startSolo, unlockAudio],
  );

  const handleCreateRoom = useCallback(() => {
    const baseDemo = urlDemoModeRef.current === true;
    demoModeRef.current = baseDemo;
    setDemoMode(baseDemo);
    setActiveSeed(urlSeedRef.current);
    connectCoop({ type: 'createRoom', seed: urlSeedRef.current ?? undefined });
  }, [connectCoop]);

  const handleJoinRoom = useCallback(
    (code: string) => {
      const baseDemo = urlDemoModeRef.current === true;
      demoModeRef.current = baseDemo;
      setDemoMode(baseDemo);
      setActiveSeed(urlSeedRef.current);
      connectCoop({ type: 'joinRoom', code });
    },
    [connectCoop],
  );

  const handleStartCoopMatch = useCallback(() => {
    unlockAudio();
    coopRef.current?.send({ type: 'startMatch' });
  }, [unlockAudio]);

  const handlePlayAgain = useCallback(() => {
    unlockAudio();
    if (roleRef.current === 'solo' || !coopRef.current) {
      startSolo(undefined, { demo: demoModeRef.current, seed: activeSeedRef.current });
    } else {
      coopRef.current.send({ type: 'rematch', seed: urlSeedRef.current ?? undefined });
    }
  }, [startSolo, unlockAudio]);

  const handleDismissTutorial = useCallback(() => {
    unlockAudio();
    tutorialSeenRef.current = true;
    setShowTutorial(false);
  }, [unlockAudio]);

  const handlePing = useCallback(() => {
    unlockAudio();
    const r = roleRef.current;
    if (r === 'lead') return;
    if (r === 'solo') {
      const s = soloStateRef.current;
      if (!s || s.status !== 'playing') return;
      const evs = triggerPing(s);
      processEvents(evs);
      syncHudFromState(s);
    } else {
      coopRef.current?.send({ type: 'ping' });
    }
  }, [processEvents, syncHudFromState, unlockAudio]);

  const handleLure = useCallback(
    (x?: number, y?: number) => {
      unlockAudio();
      const r = roleRef.current;
      if (r === 'lead') return;
      if (r === 'solo') {
        const s = soloStateRef.current;
        if (!s || s.status !== 'playing') return;
        const evs = triggerLure(s, x, y);
        processEvents(evs);
        syncHudFromState(s);
      } else {
        coopRef.current?.send({
          type: 'lure',
          x: typeof x === 'number' ? Math.round(x) : undefined,
          y: typeof y === 'number' ? Math.round(y) : undefined,
        });
      }
    },
    [processEvents, syncHudFromState, unlockAudio],
  );

  const handleSkipNight = useCallback(() => {
    unlockAudio();
    if (roleRef.current === 'solo') {
      const s = soloStateRef.current;
      if (!s || s.status !== 'playing') return;
      const evs = skipToNight(s);
      processEvents(evs);
      syncHudFromState(s);
    } else {
      coopRef.current?.send({ type: 'skipNight' });
    }
  }, [processEvents, syncHudFromState, unlockAudio]);

  const handleDemoWin = useCallback(() => {
    if (!demoMode || roleRef.current !== 'solo') return;
    unlockAudio();
    const s = soloStateRef.current;
    if (!s || s.status !== 'playing') return;
    if (showTutorialRef.current) {
      tutorialSeenRef.current = true;
      setShowTutorial(false);
    }
    const evs = demoTriggerWin(s);
    processEvents(evs);
    syncHudFromState(s);
  }, [demoMode, processEvents, syncHudFromState, unlockAudio]);

  const handleDemoVillageLoss = useCallback(() => {
    if (!demoMode || roleRef.current !== 'solo') return;
    unlockAudio();
    const s = soloStateRef.current;
    if (!s || s.status !== 'playing') return;
    if (showTutorialRef.current) {
      tutorialSeenRef.current = true;
      setShowTutorial(false);
    }
    const evs = demoTriggerVillageLoss(s);
    processEvents(evs);
    syncHudFromState(s);
  }, [demoMode, processEvents, syncHudFromState, unlockAudio]);

  const handleDemoTimeout = useCallback(() => {
    if (!demoMode || roleRef.current !== 'solo') return;
    unlockAudio();
    const s = soloStateRef.current;
    if (!s || s.status !== 'playing') return;
    if (showTutorialRef.current) {
      tutorialSeenRef.current = true;
      setShowTutorial(false);
    }
    const evs = demoTriggerTimeout(s);
    processEvents(evs);
    syncHudFromState(s);
  }, [demoMode, processEvents, syncHudFromState, unlockAudio]);

  const handleDemoPanic = useCallback(() => {
    if (!demoMode || roleRef.current !== 'solo') return;
    unlockAudio();
    const s = soloStateRef.current;
    if (!s || s.status !== 'playing') return;
    if (showTutorialRef.current) {
      tutorialSeenRef.current = true;
      setShowTutorial(false);
    }
    const evs = demoTriggerPanic(s);
    processEvents(evs);
    syncHudFromState(s);
  }, [demoMode, processEvents, syncHudFromState, unlockAudio]);

  const handleDemoNight = useCallback(() => {
    if (!demoModeRef.current) return;
    if (showTutorialRef.current) {
      tutorialSeenRef.current = true;
      setShowTutorial(false);
    }
    handleSkipNight();
  }, [handleSkipNight]);

  const handleDemoRestart = useCallback(() => {
    if (!demoModeRef.current || roleRef.current !== 'solo') return;
    startSolo(undefined, { demo: true, seed: activeSeedRef.current ?? 1 });
  }, [startSolo]);

  const handleToggleDemoPanel = useCallback(() => {
    if (!demoMode) return;
    setDemoPanelVisible((v) => !v);
  }, [demoMode]);

  // Keyboard shortcuts during active play
  useEffect(() => {
    if (screen !== 'playing') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const key = e.key.toLowerCase();

      // Demo-only shortcuts (never registered when ?demo=1 is absent)
      if (demoMode) {
        if (key === 'h') {
          e.preventDefault();
          handleToggleDemoPanel();
          return;
        }
        if (key === 'r' && roleRef.current === 'solo') {
          e.preventDefault();
          handleDemoRestart();
          return;
        }
        if (roleRef.current === 'solo' && (key === 'w' || key === 'l' || key === 't' || key === 'p')) {
          e.preventDefault();
          if (key === 'w') handleDemoWin();
          else if (key === 'l') handleDemoVillageLoss();
          else if (key === 't') handleDemoTimeout();
          else if (key === 'p') handleDemoPanic();
          return;
        }
      }

      if (showTutorialRef.current) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handlePing();
      } else if (key === 'e') {
        e.preventDefault();
        handleLure();
      } else if (key === 'n') {
        e.preventDefault();
        handleSkipNight();
      } else if (key === 'm') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.key === '1') {
        setSelectedKind((k) => (k === 'light' ? null : 'light'));
      } else if (e.key === '2') {
        setSelectedKind((k) => (k === 'barrier' ? null : 'barrier'));
      } else if (e.key === '3') {
        setSelectedKind((k) => (k === 'vehicle' ? null : 'vehicle'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    demoMode,
    handleDemoPanic,
    handleDemoRestart,
    handleDemoTimeout,
    handleDemoVillageLoss,
    handleDemoWin,
    handleLure,
    handlePing,
    handleSkipNight,
    handleToggleDemoPanel,
    handleToggleMute,
    screen,
  ]);

  // Responsive crisp DPR canvas sizing inside 16:9 stage
  useEffect(() => {
    if (screen !== 'playing') return;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const aspect = WORLD_W / WORLD_H;
      let drawW = rect.width;
      let drawH = rect.width / aspect;
      if (drawH > rect.height) {
        drawH = rect.height;
        drawW = drawH * aspect;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${Math.floor(drawW)}px`;
      canvas.style.height = `${Math.floor(drawH)}px`;
      canvas.width = Math.round(WORLD_W * dpr);
      canvas.height = Math.round(WORLD_H * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    window.addEventListener('resize', resize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [screen]);

  // Main 60fps simulation & render loop
  useEffect(() => {
    if (screen !== 'playing') return;
    if (!rendererRef.current) {
      rendererRef.current = new GameRenderer();
    }
    const renderer = rendererRef.current;
    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const currentRole = roleRef.current;
      const canPlace = currentRole === 'solo' || currentRole === 'lead' || (currentRole === 'pilot' && leadDiscRef.current);

      if (currentRole === 'solo') {
        const s = soloStateRef.current;
        if (s) {
          if (s.status === 'playing' && !showTutorialRef.current) {
            // In solo on desktop, drone gently tracks cursor; if untouched on touch for >2.5s, sweeps softly
            if (pointerRef.current.inside && now - pointerRef.current.lastTouchAt > 600) {
              setDroneTarget(s, pointerRef.current.x, pointerRef.current.y);
            }
            const evs = stepMatch(s, dt);
            if (evs.length > 0) {
              processEvents(evs);
            }
            const nextStatus = (s as MatchState).status;
            if (nextStatus === 'won' || nextStatus === 'lost') {
              syncHudFromState(s);
              setEndSummary({
                won: nextStatus === 'won',
                loseReason: s.loseReason,
                elapsed: s.elapsed,
                villageAlert: s.villageAlert,
                stars: getStarRating(s),
                stats: { ...s.stats },
              });
            }
          }

          const tigerVis = renderer.isTigerVisible(s, currentRole);
          renderer.updateEffects(dt, s, tigerVis);
          audioRef.current?.update(dt, s.tiger.stress, s.phase, s.status === 'playing' && !showTutorialRef.current);

          if (ctx) {
            renderer.render(ctx, s, currentRole, pointerRef.current, canPlace && s.status === 'playing');
          }

          if (now - lastHudSync > 85) {
            lastHudSync = now;
            syncHudFromState(s);
          }
        }
      } else {
        const curr = currSnapRef.current;
        if (curr) {
          const interp = interpolateSnapshots(prevSnapRef.current, curr, now);
          const tigerVis = renderer.isTigerVisible(interp, currentRole);
          renderer.updateEffects(dt, interp, tigerVis);
          audioRef.current?.update(
            dt,
            interp.tiger.stress,
            interp.phase,
            curr.snapshot.status === 'playing',
          );
          if (ctx) {
            renderer.render(
              ctx,
              interp,
              currentRole,
              pointerRef.current,
              canPlace && curr.snapshot.status === 'playing',
            );
          }
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [processEvents, screen, syncHudFromState]);

  // Cleanup audio & socket on unmount
  useEffect(() => {
    return () => {
      coopRef.current?.disconnect();
      audioRef.current?.dispose();
    };
  }, []);

  const toWorldCoords = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: WORLD_W / 2, y: WORLD_H / 2 };
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * WORLD_W;
    const y = ((e.clientY - rect.top) / rect.height) * WORLD_H;
    return { x, y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = toWorldCoords(e);
    pointerRef.current.x = x;
    pointerRef.current.y = y;
    pointerRef.current.inside = e.pointerType !== 'touch';
    if (roleRef.current === 'pilot' && coopRef.current) {
      coopRef.current.sendDroneMove(x, y);
    }
  };

  const handlePointerLeave = () => {
    pointerRef.current.inside = false;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    unlockAudio();
    if (showTutorialRef.current) return;

    const { x, y } = toWorldCoords(e);
    pointerRef.current.x = x;
    pointerRef.current.y = y;
    if (e.pointerType === 'touch') {
      pointerRef.current.lastTouchAt = performance.now();
      pointerRef.current.inside = false;
    }

    const r = roleRef.current;

    // Right-click triggers calming sound pulse when player controls the drone
    if (e.button === 2) {
      if (r === 'solo' || r === 'pilot') {
        handleLure(x, y);
      }
      return;
    }

    if (r === 'solo') {
      const s = soloStateRef.current;
      if (!s || s.status !== 'playing') return;
      const evs = placeOrRecallResponder(s, x, y, selectedKindRef.current ?? undefined);
      if (e.pointerType === 'touch') {
        setDroneTarget(s, x, y);
      }
      processEvents(evs);
      syncHudFromState(s);
    } else if (r === 'lead') {
      coopRef.current?.send({
        type: 'placeResponder',
        x: Math.round(x),
        y: Math.round(y),
        kind: selectedKindRef.current ?? undefined,
      });
    } else if (r === 'pilot') {
      if (leadDiscRef.current) {
        // Partner disconnected: Pilot also places responder units
        coopRef.current?.send({
          type: 'placeResponder',
          x: Math.round(x),
          y: Math.round(y),
          kind: selectedKindRef.current ?? undefined,
        });
      } else {
        coopRef.current?.sendDroneMove(x, y);
        handleLure(x, y);
      }
    }
  };

  const canPlace = role === 'solo' || role === 'lead' || (role === 'pilot' && leadDisconnected);
  const canUseDrone = role === 'solo' || role === 'pilot';

  if (screen === 'title') {
    return (
      <StartScreen
        muted={muted}
        onToggleMute={handleToggleMute}
        onStartSolo={() => startSolo(undefined, { demo: urlDemoModeRef.current === true, seed: urlSeedRef.current })}
        onStartDemo={handleStartDemo}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        connecting={connecting}
        notice={titleNotice}
        seedActive={urlSeedRef.current}
        demoMode={urlDemoModeRef.current === true}
      />
    );
  }

  if (screen === 'lobby' && roomCode && (role === 'lead' || role === 'pilot')) {
    return (
      <LobbyModal
        code={roomCode}
        role={role}
        partnerConnected={partnerConnected}
        onStartMatch={handleStartCoopMatch}
        onCancel={exitToTitle}
      />
    );
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#091510]">
      <Hud
        hud={hud}
        role={role}
        canPlace={canPlace}
        canUseDrone={canUseDrone}
        roomCode={roomCode}
        selectedKind={selectedKind}
        onSelectKind={setSelectedKind}
        onPing={handlePing}
        onLure={() => handleLure()}
        muted={muted}
        onToggleMute={handleToggleMute}
        onExit={exitToTitle}
        notice={hudNotice}
      />

      {/* Responsive full-bleed 16:9 game canvas stage */}
      <main
        ref={stageRef}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#091510] p-1 sm:p-2"
      >
        <canvas
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onPointerDown={handlePointerDown}
          onContextMenu={(e) => e.preventDefault()}
          className={`block touch-none select-none rounded-sm shadow-2xl ${
            canPlace ? 'cursor-crosshair' : 'cursor-none sm:cursor-pointer'
          }`}
          aria-label="Tiger Rush interactive Chennai reserve map"
        />

        {demoMode && role === 'solo' && (
          <DemoPanel
            visible={demoPanelVisible}
            onWin={handleDemoWin}
            onVillageLoss={handleDemoVillageLoss}
            onTimeout={handleDemoTimeout}
            onPanic={handleDemoPanic}
            onNight={handleDemoNight}
            onRestart={handleDemoRestart}
            onToggleVisible={handleToggleDemoPanel}
          />
        )}

        {showTutorial && <TutorialOverlay role={role} onDismiss={handleDismissTutorial} />}

        {endSummary && (
          <EndScreen
            won={endSummary.won}
            loseReason={endSummary.loseReason}
            elapsed={endSummary.elapsed}
            villageAlert={endSummary.villageAlert}
            stars={endSummary.stars}
            stats={endSummary.stats}
            onPlayAgain={handlePlayAgain}
            onTitle={exitToTitle}
          />
        )}
      </main>

      {/* Bottom radio-chatter ticker */}
      <footer className="z-20 shrink-0 border-t border-[#F5EFE4]/14 bg-[#0D2118] px-3 py-1.5 sm:px-5">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-4 text-xs">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
            <Radio className="h-3.5 w-3.5 shrink-0 text-[#F29F3D]" aria-hidden="true" />
            <span className="shrink-0 font-display text-sm font-bold tracking-wide text-[#F29F3D]">
              RADIO
            </span>
            <p
              key={radioMsg.id}
              className="animate-ticker-enter truncate text-[#E4D8C3]"
              aria-live="polite"
            >
              {radioMsg.text}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] text-[#C2B299] tabular-nums whitespace-nowrap">
            {hud.combo > 0 && <span className="font-semibold text-[#F7D27A]">Streak ×{hud.combo}</span>}
            <span>Score {hud.score.toLocaleString()}</span>
            {activeSeed !== null && (
              <span className="hidden text-[#C2B299]/75 sm:inline">Seed {activeSeed}</span>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
