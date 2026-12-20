import {
  clamp,
  closestVillageDistancePx,
  ENCLOSURE_CENTER,
  ENCLOSURE_GATE_X,
  ENCLOSURE_GATE_Y_MAX,
  ENCLOSURE_GATE_Y_MIN,
  ENCLOSURE_RECT,
  getSectorName,
  isInsideEnclosure,
  isPointBlocked,
  LAKES,
  normalizeAngle,
  resolveCircleLake,
  resolveCircleRect,
  VILLAGER_PATH,
  WALLS,
  whichVillage,
} from './map.ts';
import { nextRand, randRange } from './rng.ts';
import type {
  MatchState,
  NetworkSnapshot,
  ResponderKind,
  SimEvent,
  TimePhase,
} from './types.ts';
import {
  BOLT_DURATION,
  CALM_HOLD_REQUIRED,
  CALM_STRESS_THRESHOLD,
  DAY_END,
  DRONE_SPEED,
  DUSK_END,
  LURE_COOLDOWN,
  LURE_DURATION,
  LURE_RADIUS,
  MATCH_DURATION,
  MAX_RESPONDERS,
  PANIC_RADIUS,
  PING_COOLDOWN,
  PING_DURATION,
  RECALL_RADIUS,
  REPEL_RADIUS,
  TIGER_RADIUS,
  WORLD_H,
  WORLD_W,
} from './types.ts';

const RESPONDER_CYCLE: ResponderKind[] = ['light', 'barrier', 'vehicle'];

const STORY_RADIO_LINES: string[] = [
  'Day 1 · Forest Control: Sanctuary gate is wide open. Guide it gently — no crowding.',
  'Day 2 · Vet Team: Keep responders in the outer amber ring to steer without panic.',
  'Day 3 · Drone 2: Thermal sweep steady across Vandalur scrubland.',
  'Day 4 · Police Desk: Traffic paused along GST Road so the tiger can cross calmly.',
  'Day 5 · Perungalathur Residents: Porches cleared and gates closed. Standing with the team.',
  'Day 6 · Ranger Unit 4: Fresh pugmarks spotted by the palm grove. Moving slowly.',
  'Day 7 · Vet Team: Tranquil sanctuary meadow is quiet and ready for a safe return.',
  'Day 8 · Base Control: All teams coordinated — bring our tiger home before shift end.',
];

export function getTimePhase(elapsed: number): TimePhase {
  if (elapsed < DAY_END) return 'day';
  if (elapsed < DUSK_END) return 'dusk';
  return 'night';
}

export function getStarRating(state: Pick<MatchState, 'status' | 'elapsed' | 'villageAlert' | 'stats'>): number {
  if (state.status !== 'won') return 0;
  let stars = 3;
  if (state.stats.panicCount >= 2 || state.elapsed > 105 || state.villageAlert >= 35) {
    stars -= 1;
  }
  if (state.stats.panicCount >= 4 || state.elapsed > 130 || state.villageAlert >= 70) {
    stars -= 1;
  }
  return Math.max(1, stars);
}

export function createMatchState(seedInput?: number): MatchState {
  const seed = seedInput && Number.isFinite(seedInput) ? (Math.floor(Math.abs(seedInput)) || 1) : Math.floor(Math.random() * 999999) + 1;
  const rngBox = { rngState: seed };

  // Seed 1 uses a repeatable demo start between Otteri Lake and GST Road
  const startX = seed === 1 ? 612 : randRange(rngBox, 560, 650);
  const startY = seed === 1 ? 268 : randRange(rngBox, 240, 480);
  const startHeading = seed === 1 ? 0.52 : randRange(rngBox, -0.75, 0.75);

  const initialDistM = Math.round(closestVillageDistancePx(startX, startY) / 4);

  return {
    seed,
    rngState: rngBox.rngState,
    status: 'playing',
    loseReason: null,
    elapsed: 0,
    phase: 'day',
    villageAlert: 0,
    calmHold: 0,
    nextResponderId: 1,
    nextKindIndex: 0,
    responders: [],
    tiger: {
      x: startX,
      y: startY,
      vx: Math.cos(startHeading) * 68,
      vy: Math.sin(startHeading) * 68,
      heading: startHeading,
      speed: 68,
      stress: 8,
      bolting: false,
      boltTimer: 0,
      boltHeading: startHeading,
      inEnclosure: false,
      inVillage: null,
      gaitPhase: 0,
      wanderAngle: startHeading,
      wanderTimer: 0.8,
      pushed: false,
    },
    drone: {
      x: 520,
      y: 290,
      targetX: 520,
      targetY: 290,
      pingCooldown: 0,
      pingTimer: 0,
      pingOriginX: 520,
      pingOriginY: 290,
      pingTigerX: startX,
      pingTigerY: startY,
      lureCooldown: 0,
      lureTimer: 0,
      lureX: 520,
      lureY: 290,
      autoPilot: false,
    },
    villager: {
      active: false,
      rescued: false,
      x: VILLAGER_PATH[0].x,
      y: VILLAGER_PATH[0].y,
      waypointIndex: 1,
      inDanger: false,
      walkPhase: 0,
    },
    stats: {
      panicCount: 0,
      closestVillageDistM: initialDistM,
      villageBreachSec: 0,
      combo: 0,
      maxCombo: 0,
      score: 0,
      pingsUsed: 0,
      luresUsed: 0,
      respondersPlaced: 0,
      villagerRescued: false,
    },
    tooCloseCooldown: 0,
    calmToastCooldown: 0,
    pushAccum: 0,
    comboDecayTimer: 0,
    wasStressed: false,
    lastRadioAt: -10,
    radioIndex: 1,
    lastSector: getSectorName(startX, startY),
    villagerDangerCooldown: 0,
    autoPilotTimer: 1.5,
    lastCalmSecond: 0,
    tick: 0,
    demoAlertMultiplier: 1,
  };
}

export function setDroneTarget(state: MatchState, x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  state.drone.targetX = clamp(x, 28, WORLD_W - 28);
  state.drone.targetY = clamp(y, 28, WORLD_H - 28);
}

export function placeOrRecallResponder(
  state: MatchState,
  rawX: number,
  rawY: number,
  preferredKind?: ResponderKind,
): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'playing') return events;
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return events;

  const x = clamp(rawX, 34, WORLD_W - 34);
  const y = clamp(rawY, 34, WORLD_H - 34);

  // Recall if clicking directly on an existing unit
  const existingIdx = state.responders.findIndex((r) => Math.hypot(r.x - x, r.y - y) <= RECALL_RADIUS);
  if (existingIdx !== -1) {
    const removed = state.responders.splice(existingIdx, 1)[0];
    events.push({ type: 'responderRecalled', x: removed.x, y: removed.y, text: 'Recalled' });
    return events;
  }

  // Keep the sanctuary enclosure interior & immediate doorway free so players never trap the tiger outside
  if (
    x < ENCLOSURE_RECT.x + ENCLOSURE_RECT.w + 26 &&
    y > ENCLOSURE_RECT.y - 12 &&
    y < ENCLOSURE_RECT.y + ENCLOSURE_RECT.h + 12
  ) {
    events.push({ type: 'gateClear', x: ENCLOSURE_GATE_X + 36, y: clamp(y, 250, 470), text: 'Keep enclosure clear' });
    return events;
  }

  // Snap smoothly outside lakes/walls if user clicked directly on one
  const pos = { x, y };
  for (let iter = 0; iter < 3; iter++) {
    for (const lake of LAKES) {
      resolveCircleLake(pos, 18, lake);
    }
    for (const wall of WALLS) {
      resolveCircleRect(pos, 18, wall);
    }
    pos.x = clamp(pos.x, 36, WORLD_W - 36);
    pos.y = clamp(pos.y, 36, WORLD_H - 36);
  }

  // Remove oldest if at cap (FIFO repositioning)
  if (state.responders.length >= MAX_RESPONDERS) {
    const oldest = state.responders.shift();
    if (oldest) {
      events.push({ type: 'responderRecalled', x: oldest.x, y: oldest.y });
    }
  }

  const kind: ResponderKind =
    preferredKind && RESPONDER_CYCLE.includes(preferredKind)
      ? preferredKind
      : RESPONDER_CYCLE[state.nextKindIndex % RESPONDER_CYCLE.length];
  state.nextKindIndex += 1;

  const facing = Math.atan2(state.tiger.y - pos.y, state.tiger.x - pos.x);
  state.responders.push({
    id: state.nextResponderId++,
    kind,
    x: pos.x,
    y: pos.y,
    placedAt: state.elapsed,
    facing,
    panicActive: false,
    repelActive: false,
  });
  state.stats.respondersPlaced += 1;

  events.push({ type: 'responderPlaced', x: pos.x, y: pos.y });

  // Immediate startle if dropped right inside the tiger's panic ring
  const distToTiger = Math.hypot(state.tiger.x - pos.x, state.tiger.y - pos.y);
  if (distToTiger < PANIC_RADIUS && !state.tiger.bolting) {
    state.tiger.stress = clamp(state.tiger.stress + 20, 0, 100);
    events.push({ type: 'tooClose', x: state.tiger.x, y: state.tiger.y - 22, text: 'Too close!' });
    state.tooCloseCooldown = 1.2;
  }

  return events;
}

export function triggerPing(state: MatchState): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'playing') return events;
  if (state.drone.pingCooldown > 0.01) return events;

  state.drone.pingCooldown = PING_COOLDOWN;
  state.drone.pingTimer = PING_DURATION;
  state.drone.pingOriginX = state.drone.x;
  state.drone.pingOriginY = state.drone.y;
  state.drone.pingTigerX = state.tiger.x;
  state.drone.pingTigerY = state.tiger.y;
  state.stats.pingsUsed += 1;

  const sector = getSectorName(state.tiger.x, state.tiger.y);
  events.push({ type: 'ping', x: state.drone.x, y: state.drone.y });
  events.push({ type: 'radio', text: `Drone 1: Ping locked — tiger near ${sector}.` });
  state.lastRadioAt = state.elapsed;
  return events;
}

export function triggerLure(state: MatchState, x?: number, y?: number): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'playing') return events;
  if (state.drone.lureCooldown > 0.01) return events;

  const lx = typeof x === 'number' && Number.isFinite(x) ? clamp(x, 40, WORLD_W - 40) : state.drone.x;
  const ly = typeof y === 'number' && Number.isFinite(y) ? clamp(y, 40, WORLD_H - 40) : state.drone.y;

  state.drone.lureCooldown = LURE_COOLDOWN;
  state.drone.lureTimer = LURE_DURATION;
  state.drone.lureX = lx;
  state.drone.lureY = ly;
  state.drone.targetX = lx;
  state.drone.targetY = ly;
  state.stats.luresUsed += 1;

  events.push({ type: 'lure', x: lx, y: ly, text: 'Sound pulse' });
  return events;
}

export function skipToNight(state: MatchState): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'playing') return events;
  if (state.elapsed >= DUSK_END) return events;

  state.elapsed = DUSK_END;
  state.phase = 'night';
  state.radioIndex = Math.max(state.radioIndex, 6);
  // Make ping immediately ready for crisp night demoing if desired
  state.drone.pingCooldown = 0;

  events.push({ type: 'phaseChange', phase: 'night', text: 'Nightfall' });
  events.push({
    type: 'radio',
    text: 'Day 7 · Nightfall: Visibility low. Use drone ping and protect the crossing villager!',
  });
  state.lastRadioAt = state.elapsed;

  if (!state.villager.active && !state.villager.rescued) {
    state.villager.active = true;
    state.villager.x = VILLAGER_PATH[0].x;
    state.villager.y = VILLAGER_PATH[0].y;
    state.villager.waypointIndex = 1;
    events.push({ type: 'villagerSpawn', x: state.villager.x, y: state.villager.y });
  }
  return events;
}

function initiatePanicBolt(state: MatchState, events: SimEvent[]): void {
  const { tiger } = state;
  tiger.stress = 100;
  tiger.bolting = true;
  tiger.boltTimer = BOLT_DURATION;
  state.stats.panicCount += 1;
  state.stats.combo = 0;
  state.pushAccum = 0;
  state.calmHold = 0;
  state.lastCalmSecond = 0;

  let bestHeading = nextRand(state) * Math.PI * 2;
  for (let attempt = 0; attempt < 8; attempt++) {
    const cand = nextRand(state) * Math.PI * 2;
    const probeX = tiger.x + Math.cos(cand) * 65;
    const probeY = tiger.y + Math.sin(cand) * 65;
    if (!isPointBlocked(probeX, probeY, TIGER_RADIUS + 4)) {
      bestHeading = cand;
      break;
    }
  }
  tiger.boltHeading = bestHeading;
  tiger.heading = bestHeading;
  events.push({ type: 'panic', x: tiger.x, y: tiger.y - 24, text: 'PANIC! Give space!' });
  events.push({
    type: 'radio',
    text: `Vet Team: Tiger startled near ${getSectorName(tiger.x, tiger.y)} — pull units back!`,
  });
  state.lastRadioAt = state.elapsed;
}

/** Demo W: position tiger calmly near the enclosure gate so real gameplay wins in ~5-8s. */
export function demoTriggerWin(state: MatchState): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'playing') return events;

  state.demoAlertMultiplier = 1;
  // Clear any nearby responder that could push the tiger away from the gate
  state.responders = state.responders.filter((r) => !(r.x < 480 && r.y > 160 && r.y < 560));

  const { tiger } = state;
  tiger.x = 345;
  tiger.y = ENCLOSURE_CENTER.y;
  tiger.heading = Math.PI;
  tiger.wanderAngle = Math.PI;
  tiger.wanderTimer = 5.0;
  tiger.stress = 8;
  tiger.bolting = false;
  tiger.boltTimer = 0;
  tiger.speed = 60;
  tiger.vx = -60;
  tiger.vy = 0;
  tiger.inEnclosure = false;
  tiger.inVillage = null;
  state.calmHold = 0;
  state.lastCalmSecond = 0;
  state.wasStressed = false;

  // Keep drone spotlight overhead so the approach is clearly visible even at night
  state.drone.targetX = ENCLOSURE_GATE_X + 20;
  state.drone.targetY = ENCLOSURE_CENTER.y;
  state.drone.lureCooldown = 0;
  events.push(...triggerLure(state, ENCLOSURE_CENTER.x, ENCLOSURE_CENTER.y));

  events.push({
    type: 'radio',
    text: 'Vet Team: Tiger approaching the open sanctuary gate calmly — stand clear!',
  });
  state.lastRadioAt = state.elapsed;
  return events;
}

/** Demo L: move tiger into village with 6x demo-only alert fill multiplier. */
export function demoTriggerVillageLoss(state: MatchState): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'playing') return events;

  // Remove responders near the village so the breach progresses reliably
  state.responders = state.responders.filter((r) => r.x < 860);
  state.demoAlertMultiplier = 6;

  const { tiger } = state;
  tiger.x = 1090;
  tiger.y = 188;
  tiger.heading = 0;
  tiger.wanderAngle = 0;
  tiger.wanderTimer = 6.0;
  tiger.stress = 48;
  tiger.bolting = false;
  tiger.boltTimer = 0;
  tiger.speed = 42;
  tiger.vx = 42;
  tiger.vy = 0;
  tiger.inEnclosure = false;
  tiger.inVillage = 'north';
  state.calmHold = 0;
  state.lastCalmSecond = 0;
  state.drone.lureTimer = 0;
  state.drone.targetX = tiger.x;
  state.drone.targetY = tiger.y;

  events.push({
    type: 'radio',
    text: 'Alert · Perungalathur Colony: Tiger entered residential area! Village alert rising fast.',
  });
  state.lastRadioAt = state.elapsed;
  return events;
}

/** Demo T: jump clock to 142s in night phase so the real 150s timer expires in ~8s. */
export function demoTriggerTimeout(state: MatchState): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'playing') return events;

  state.demoAlertMultiplier = 1;
  state.elapsed = 142;
  state.phase = 'night';
  state.radioIndex = Math.max(state.radioIndex, 6);
  state.drone.pingCooldown = 0;

  // If the tiger is inside the enclosure or a village, place it in mid-forest so the 8s timeout fires cleanly
  if (
    state.tiger.inEnclosure ||
    isInsideEnclosure(state.tiger.x, state.tiger.y) ||
    state.tiger.inVillage !== null
  ) {
    state.tiger.x = 380;
    state.tiger.y = 320;
    state.tiger.heading = Math.PI / 2;
    state.tiger.wanderAngle = Math.PI / 2;
    state.tiger.wanderTimer = 6.0;
    state.tiger.stress = 12;
    state.tiger.bolting = false;
    state.tiger.boltTimer = 0;
    state.tiger.inEnclosure = false;
    state.tiger.inVillage = null;
    state.calmHold = 0;
    state.lastCalmSecond = 0;
    state.drone.lureTimer = 0;
  }

  if (!state.villager.active && !state.villager.rescued) {
    state.villager.active = true;
    state.villager.x = VILLAGER_PATH[0].x;
    state.villager.y = VILLAGER_PATH[0].y;
    state.villager.waypointIndex = 1;
    events.push({ type: 'villagerSpawn', x: state.villager.x, y: state.villager.y });
  }

  events.push({ type: 'phaseChange', phase: 'night', text: 'Nightfall' });
  events.push({
    type: 'radio',
    text: 'Base Control: 8 seconds left on shift — wrap up the search before time runs out!',
  });
  state.lastRadioAt = state.elapsed;
  return events;
}

/** Demo P: force immediate tiger panic through the real panic/bolt/stress flow. */
export function demoTriggerPanic(state: MatchState): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'playing') return events;

  // Always fire fresh even if already bolting
  state.tiger.bolting = false;
  state.tiger.boltTimer = 0;
  state.tooCloseCooldown = 0;
  state.drone.targetX = state.tiger.x;
  state.drone.targetY = state.tiger.y;
  events.push({ type: 'tooClose', x: state.tiger.x, y: state.tiger.y - 24, text: 'Too close!' });
  initiatePanicBolt(state, events);
  return events;
}

function updateDroneAutoPilot(state: MatchState, dt: number, events: SimEvent[]): void {
  const { drone, tiger } = state;
  // Gently patrol offset west of the tiger (to illuminate & lure toward safety)
  const orbitAngle = state.elapsed * 0.7;
  const desiredX = clamp(tiger.x - 45 + Math.cos(orbitAngle) * 58, 120, WORLD_W - 80);
  const desiredY = clamp(tiger.y + Math.sin(orbitAngle * 1.15) * 48, 80, WORLD_H - 80);
  drone.targetX = desiredX;
  drone.targetY = desiredY;

  state.autoPilotTimer -= dt;
  if (state.autoPilotTimer <= 0) {
    state.autoPilotTimer = 1.6;
    if (drone.pingCooldown <= 0 && (state.phase === 'night' || (state.phase === 'dusk' && state.elapsed > 70))) {
      events.push(...triggerPing(state));
    } else if (
      drone.lureCooldown <= 0 &&
      !tiger.bolting &&
      !tiger.inEnclosure &&
      tiger.x > 200 &&
      Math.hypot(drone.x - tiger.x, drone.y - tiger.y) < LURE_RADIUS * 0.9
    ) {
      // Lure slightly toward the zoo gate
      const lureX = clamp(tiger.x - 95, ENCLOSURE_CENTER.x, WORLD_W - 80);
      const lureY = clamp(tiger.y + (ENCLOSURE_CENTER.y - tiger.y) * 0.35, 90, WORLD_H - 90);
      events.push(...triggerLure(state, lureX, lureY));
    }
  }
}

export function stepMatch(state: MatchState, rawDt: number): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'playing') return events;

  const dt = clamp(rawDt, 0, 0.1);
  if (dt <= 0) return events;

  state.tick += 1;
  state.elapsed = Math.min(MATCH_DURATION, state.elapsed + dt);

  // Cooldowns
  state.tooCloseCooldown = Math.max(0, state.tooCloseCooldown - dt);
  state.calmToastCooldown = Math.max(0, state.calmToastCooldown - dt);
  state.villagerDangerCooldown = Math.max(0, state.villagerDangerCooldown - dt);
  state.drone.pingCooldown = Math.max(0, state.drone.pingCooldown - dt);
  state.drone.pingTimer = Math.max(0, state.drone.pingTimer - dt);
  state.drone.lureCooldown = Math.max(0, state.drone.lureCooldown - dt);
  state.drone.lureTimer = Math.max(0, state.drone.lureTimer - dt);

  // Phase progression
  const prevPhase = state.phase;
  state.phase = getTimePhase(state.elapsed);
  if (state.phase !== prevPhase) {
    events.push({ type: 'phaseChange', phase: state.phase });
    if (state.phase === 'dusk') {
      events.push({
        type: 'radio',
        text: 'Day 3 · Dusk approaching: Light is fading and the tiger is picking up pace.',
      });
      state.lastRadioAt = state.elapsed;
    } else if (state.phase === 'night') {
      events.push({
        type: 'radio',
        text: 'Day 7 · Nightfall: Only lights and drone pings reveal the tiger. Villager crossing ahead!',
      });
      state.lastRadioAt = state.elapsed;
      if (!state.villager.active && !state.villager.rescued) {
        state.villager.active = true;
        state.villager.x = VILLAGER_PATH[0].x;
        state.villager.y = VILLAGER_PATH[0].y;
        state.villager.waypointIndex = 1;
        events.push({ type: 'villagerSpawn', x: state.villager.x, y: state.villager.y });
      }
    }
  }

  // Auto-pilot drone if co-op partner disconnected
  if (state.drone.autoPilot) {
    updateDroneAutoPilot(state, dt, events);
  }

  // Move drone smoothly toward target
  const ddx = state.drone.targetX - state.drone.x;
  const ddy = state.drone.targetY - state.drone.y;
  const dDist = Math.hypot(ddx, ddy);
  if (dDist > 1) {
    const step = Math.min(dDist, DRONE_SPEED * dt);
    state.drone.x += (ddx / dDist) * step;
    state.drone.y += (ddy / dDist) * step;
  }

  // Update ping tiger echo while active
  if (state.drone.pingTimer > 0) {
    state.drone.pingTigerX = state.tiger.x;
    state.drone.pingTigerY = state.tiger.y;
  }

  // Update villager crossing event during night
  const { villager, tiger } = state;
  villager.inDanger = false;
  if (villager.active && !villager.rescued) {
    const wp = VILLAGER_PATH[villager.waypointIndex];
    if (wp) {
      const vdx = wp.x - villager.x;
      const vdy = wp.y - villager.y;
      const vDist = Math.hypot(vdx, vdy);
      const vSpeed = 30;
      if (vDist <= vSpeed * dt + 2) {
        villager.x = wp.x;
        villager.y = wp.y;
        villager.waypointIndex += 1;
        if (villager.waypointIndex >= VILLAGER_PATH.length) {
          villager.active = false;
          villager.rescued = true;
          state.stats.villagerRescued = true;
          state.villageAlert = Math.max(0, state.villageAlert - 10);
          state.stats.score += 250;
          events.push({ type: 'villagerSafe', x: villager.x, y: villager.y - 16, text: 'Villager safe! +250' });
          events.push({
            type: 'radio',
            text: 'Police Escort: Crossing resident reached Nedunkundram Nagar safely!',
          });
          state.lastRadioAt = state.elapsed;
        }
      } else {
        villager.x += (vdx / vDist) * vSpeed * dt;
        villager.y += (vdy / vDist) * vSpeed * dt;
        villager.walkPhase += dt * 7.5;
      }
    }

    // Check tiger proximity to villager
    if (villager.active) {
      const distTV = Math.hypot(tiger.x - villager.x, tiger.y - villager.y);
      if (distTV < 86) {
        villager.inDanger = true;
        state.villageAlert = clamp(state.villageAlert + 24 * dt, 0, 100);
        if (state.villagerDangerCooldown <= 0) {
          state.villagerDangerCooldown = 1.6;
          events.push({ type: 'villagerDanger', x: villager.x, y: villager.y - 22, text: 'Protect villager!' });
          events.push({
            type: 'radio',
            text: 'Alert · GST Road: Tiger close to crossing resident — give them room!',
          });
          state.lastRadioAt = state.elapsed;
        }
      }
    }
  }

  // --- Tiger AI & Pressure Ring physics ---
  let baseSpeed = 58;
  if (state.phase === 'dusk') {
    const t = (state.elapsed - DAY_END) / (DUSK_END - DAY_END);
    baseSpeed = 62 + t * 28;
  } else if (state.phase === 'night') {
    baseSpeed = 94;
  }

  // Reset responder active highlights
  for (const r of state.responders) {
    r.repelActive = false;
    r.panicActive = false;
  }

  let steerX = 0;
  let steerY = 0;
  let inAnyRepel = false;
  let inAnyPanic = false;

  // Responder pressure rings
  for (const r of state.responders) {
    const dx = tiger.x - r.x;
    const dy = tiger.y - r.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    // Gently orient responder light beam toward tiger if nearby
    if (dist < 260) {
      const targetAngle = Math.atan2(dy, dx);
      r.facing += normalizeAngle(targetAngle - r.facing) * clamp(dt * 4, 0, 1);
    }

    if (dist < REPEL_RADIUS) {
      inAnyRepel = true;
      r.repelActive = true;
      const nx = dx / dist;
      const ny = dy / dist;
      const falloff = clamp((REPEL_RADIUS - dist) / (REPEL_RADIUS - PANIC_RADIUS), 0.18, 1.35);
      steerX += nx * falloff * 2.75;
      steerY += ny * falloff * 2.75;

      if (dist < PANIC_RADIUS) {
        inAnyPanic = true;
        r.panicActive = true;
        if (!tiger.bolting) {
          const stressRate = 38 + (1 - dist / PANIC_RADIUS) * 48;
          tiger.stress = clamp(tiger.stress + stressRate * dt, 0, 100);
          if (state.tooCloseCooldown <= 0) {
            state.tooCloseCooldown = 1.3;
            events.push({ type: 'tooClose', x: tiger.x, y: tiger.y - 24, text: 'Too close!' });
          }
        }
      }
    }
  }

  // Calming sound pulse (gentle lure + stress reduction)
  if (state.drone.lureTimer > 0 && !tiger.bolting) {
    const ldx = state.drone.lureX - tiger.x;
    const ldy = state.drone.lureY - tiger.y;
    const lDist = Math.hypot(ldx, ldy) || 0.001;
    if (lDist < LURE_RADIUS) {
      const pull = clamp(1 - lDist / LURE_RADIUS, 0.25, 1) * 1.85;
      steerX += (ldx / lDist) * pull;
      steerY += (ldy / lDist) * pull;
      tiger.stress = clamp(tiger.stress - 16 * dt, 0, 100);
    }
  }

  // Trigger panic bolt at 100% stress
  if (tiger.stress >= 100 && !tiger.bolting) {
    initiatePanicBolt(state, events);
  }

  // Natural stress recovery when outside panic rings
  const currentlyInEnclosure = isInsideEnclosure(tiger.x, tiger.y);
  tiger.inEnclosure = currentlyInEnclosure;

  if (tiger.stress > 55) state.wasStressed = true;

  if (!inAnyPanic && !tiger.bolting) {
    const recovery = currentlyInEnclosure ? 30 : inAnyRepel ? 3.5 : 8.5;
    const prevStress = tiger.stress;
    tiger.stress = clamp(tiger.stress - recovery * dt, 0, 100);
    if (state.wasStressed && prevStress > 26 && tiger.stress <= 26 && state.calmToastCooldown <= 0) {
      state.wasStressed = false;
      state.calmToastCooldown = 3.0;
      events.push({ type: 'calm', x: tiger.x, y: tiger.y - 22, text: 'Calm!' });
    }
  }

  // Clean herding combo tracking
  tiger.pushed = inAnyRepel && !inAnyPanic && !tiger.bolting;
  if (tiger.pushed && !currentlyInEnclosure) {
    state.pushAccum += dt;
    state.comboDecayTimer = 5.2;
    if (state.pushAccum >= 1.25) {
      state.pushAccum -= 1.25;
      state.stats.combo += 1;
      state.stats.maxCombo = Math.max(state.stats.maxCombo, state.stats.combo);
      const pts = 100 * state.stats.combo;
      state.stats.score += pts;
      events.push({
        type: 'guided',
        x: tiger.x,
        y: tiger.y - 26,
        text: state.stats.combo > 1 ? `Guided! ×${state.stats.combo}` : 'Guided!',
        value: state.stats.combo,
      });
    }
  } else if (state.stats.combo > 0) {
    state.comboDecayTimer -= dt;
    if (state.comboDecayTimer <= 0) {
      state.stats.combo = 0;
    }
  }

  // Obstacle lookahead feelers (lakes, walls, world border)
  let avoidX = 0;
  let avoidY = 0;
  const feelerAngles = [0, -0.52, 0.52, -1.05, 1.05];
  const feelerLen = tiger.bolting ? 46 : 54;
  for (let i = 0; i < feelerAngles.length; i++) {
    const ang = tiger.heading + feelerAngles[i];
    const px = tiger.x + Math.cos(ang) * feelerLen;
    const py = tiger.y + Math.sin(ang) * feelerLen;
    if (isPointBlocked(px, py, TIGER_RADIUS + 4)) {
      const weight = i === 0 ? 1.8 : i < 3 ? 1.3 : 0.85;
      avoidX -= Math.cos(ang) * weight;
      avoidY -= Math.sin(ang) * weight;
    }
  }

  // Gentle soft avoidance from lake centers so paths arc gracefully
  for (const lake of LAKES) {
    const ldx = tiger.x - lake.x;
    const ldy = tiger.y - lake.y;
    const d = Math.hypot(ldx, ldy) || 1;
    const margin = lake.r + TIGER_RADIUS + 34;
    if (d < margin) {
      const f = ((margin - d) / 34) * 2.1;
      avoidX += (ldx / d) * f;
      avoidY += (ldy / d) * f;
    }
  }

  // Soft wall margin repulsion
  if (tiger.x < 72) avoidX += ((72 - tiger.x) / 48) * 1.4;
  if (tiger.x > WORLD_W - 72) avoidX -= ((tiger.x - (WORLD_W - 72)) / 48) * 1.4;
  if (tiger.y < 68) avoidY += ((68 - tiger.y) / 44) * 1.4;
  if (tiger.y > WORLD_H - 68) avoidY -= ((tiger.y - (WORLD_H - 68)) / 44) * 1.4;

  // Update heading & speed
  let targetSpeed = baseSpeed * (1 + (tiger.stress / 100) * 0.48);

  if (tiger.bolting) {
    tiger.boltTimer -= dt;
    targetSpeed = 208;
    const bx = Math.cos(tiger.boltHeading) * 2.2 + avoidX * 1.25;
    const by = Math.sin(tiger.boltHeading) * 2.2 + avoidY * 1.25;
    const desiredHeading = Math.atan2(by, bx);
    tiger.heading += normalizeAngle(desiredHeading - tiger.heading) * clamp(dt * 7.5, 0, 1);
    if (tiger.boltTimer <= 0) {
      tiger.bolting = false;
      tiger.stress = 42;
      events.push({ type: 'boltEnd', x: tiger.x, y: tiger.y });
    }
  } else if (currentlyInEnclosure) {
    // Inside sanctuary: slow down, settle toward lush meadow center
    targetSpeed = baseSpeed * 0.36;
    const cdx = ENCLOSURE_CENTER.x - tiger.x;
    const cdy = ENCLOSURE_CENTER.y - tiger.y;
    const cDist = Math.hypot(cdx, cdy) || 1;
    const settleX = cDist > 26 ? (cdx / cDist) * 1.2 : Math.cos(state.elapsed * 0.6) * 0.3;
    const settleY = cDist > 26 ? (cdy / cDist) * 1.2 : Math.sin(state.elapsed * 0.5) * 0.3;
    const desired = Math.atan2(settleY + avoidY + steerY * 0.5, settleX + avoidX + steerX * 0.5);
    tiger.heading += normalizeAngle(desired - tiger.heading) * clamp(dt * 3.8, 0, 1);
    if (cDist < 22 && tiger.stress <= CALM_STRESS_THRESHOLD) {
      targetSpeed *= 0.25;
    }
  } else {
    // Smooth wander with mild eastern curiosity toward villages so urgency is real
    tiger.wanderTimer -= dt;
    if (tiger.wanderTimer <= 0) {
      tiger.wanderTimer = randRange(state, 1.1, 2.3);
      tiger.wanderAngle += randRange(state, -0.85, 0.85);
    }

    let wanderX = Math.cos(tiger.wanderAngle) * 0.9;
    let wanderY = Math.sin(tiger.wanderAngle) * 0.9;

    // Subtle curiosity drift toward nearest village (creating real pressure if ignored)
    const targetVillageY = tiger.y < WORLD_H / 2 ? 190 : 530;
    const vdx = 1080 - tiger.x;
    const vdy = targetVillageY - tiger.y;
    const vLen = Math.hypot(vdx, vdy) || 1;
    const curiosity = tiger.inVillage ? 0.18 : inAnyRepel ? 0.1 : 0.28;
    wanderX += (vdx / vLen) * curiosity;
    wanderY += (vdy / vLen) * curiosity;

    // Welcoming sanctuary draw when guided/lured toward the open gate calmly
    const beingGuided = inAnyRepel || state.drone.lureTimer > 0;
    const atThreshold = tiger.x < ENCLOSURE_GATE_X + 24 && Math.cos(tiger.heading) < -0.35;
    if (
      (beingGuided || atThreshold) &&
      tiger.x > ENCLOSURE_GATE_X - 18 &&
      tiger.x < ENCLOSURE_GATE_X + 100 &&
      tiger.y > ENCLOSURE_GATE_Y_MIN - 8 &&
      tiger.y < ENCLOSURE_GATE_Y_MAX + 8 &&
      tiger.stress < 72
    ) {
      const gdx = ENCLOSURE_CENTER.x - tiger.x;
      const gdy = ENCLOSURE_CENTER.y - tiger.y;
      const gLen = Math.hypot(gdx, gdy) || 1;
      wanderX += (gdx / gLen) * 1.15;
      wanderY += (gdy / gLen) * 1.15;
    }

    const totalX = wanderX + steerX + avoidX * 1.4;
    const totalY = wanderY + steerY + avoidY * 1.4;
    if (Math.hypot(totalX, totalY) > 0.05) {
      const desired = Math.atan2(totalY, totalX);
      const turnRate = inAnyRepel ? 5.6 : 2.9;
      tiger.heading += normalizeAngle(desired - tiger.heading) * clamp(dt * turnRate, 0, 1);
    }
  }

  tiger.speed += (targetSpeed - tiger.speed) * clamp(dt * 6, 0, 1);
  tiger.vx = Math.cos(tiger.heading) * tiger.speed;
  tiger.vy = Math.sin(tiger.heading) * tiger.speed;

  const nextPos = { x: tiger.x + tiger.vx * dt, y: tiger.y + tiger.vy * dt };

  // Hard collision resolution against lakes, walls, and world borders
  let bounced = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const lake of LAKES) {
      const res = resolveCircleLake(nextPos, TIGER_RADIUS, lake);
      if (res.hit) {
        const dot = tiger.vx * res.nx + tiger.vy * res.ny;
        if (dot < 0) {
          tiger.vx -= 1.25 * dot * res.nx;
          tiger.vy -= 1.25 * dot * res.ny;
          bounced = true;
        }
      }
    }
    for (const wall of WALLS) {
      const res = resolveCircleRect(nextPos, TIGER_RADIUS, wall);
      if (res.hit) {
        const dot = tiger.vx * res.nx + tiger.vy * res.ny;
        if (dot < 0) {
          tiger.vx -= 1.25 * dot * res.nx;
          tiger.vy -= 1.25 * dot * res.ny;
          bounced = true;
        }
      }
    }
  }

  if (nextPos.x < 24 + TIGER_RADIUS) {
    nextPos.x = 24 + TIGER_RADIUS;
    tiger.vx = Math.abs(tiger.vx);
    bounced = true;
  } else if (nextPos.x > WORLD_W - 24 - TIGER_RADIUS) {
    nextPos.x = WORLD_W - 24 - TIGER_RADIUS;
    tiger.vx = -Math.abs(tiger.vx);
    bounced = true;
  }
  if (nextPos.y < 24 + TIGER_RADIUS) {
    nextPos.y = 24 + TIGER_RADIUS;
    tiger.vy = Math.abs(tiger.vy);
    bounced = true;
  } else if (nextPos.y > WORLD_H - 24 - TIGER_RADIUS) {
    nextPos.y = WORLD_H - 24 - TIGER_RADIUS;
    tiger.vy = -Math.abs(tiger.vy);
    bounced = true;
  }

  if (bounced && Math.hypot(tiger.vx, tiger.vy) > 1) {
    tiger.heading = Math.atan2(tiger.vy, tiger.vx);
    if (tiger.bolting) tiger.boltHeading = tiger.heading;
    tiger.wanderAngle = tiger.heading;
  }

  tiger.x = nextPos.x;
  tiger.y = nextPos.y;
  tiger.gaitPhase += (tiger.speed / 16) * dt * (tiger.bolting ? 1.35 : 1.0);

  // Village breach & alert tracking
  const prevVillage = tiger.inVillage;
  tiger.inVillage = whichVillage(tiger.x, tiger.y);
  const distVillagePx = closestVillageDistancePx(tiger.x, tiger.y);
  const distVillageM = Math.round(distVillagePx / 4);
  if (distVillageM < state.stats.closestVillageDistM) {
    state.stats.closestVillageDistM = distVillageM;
  }

  if (tiger.inVillage) {
    state.stats.villageBreachSec += dt;
    state.villageAlert = clamp(state.villageAlert + 7.8 * state.demoAlertMultiplier * dt, 0, 100);
    if (!prevVillage) {
      const name = tiger.inVillage === 'north' ? 'Perungalathur Colony' : 'Nedunkundram Nagar';
      events.push({
        type: 'radio',
        text: `Alert · ${name}: Tiger entered residential area! Guide it back west.`,
      });
      state.lastRadioAt = state.elapsed;
    }
  }

  // Calm Hold win check
  tiger.inEnclosure = isInsideEnclosure(tiger.x, tiger.y);
  if (tiger.inEnclosure && tiger.stress <= CALM_STRESS_THRESHOLD && !tiger.bolting) {
    state.calmHold = Math.min(CALM_HOLD_REQUIRED, state.calmHold + dt);
    const whole = Math.floor(state.calmHold);
    if (whole > state.lastCalmSecond && whole < 3) {
      state.lastCalmSecond = whole;
      events.push({
        type: 'calmingHold',
        x: tiger.x,
        y: tiger.y - 26,
        text: `Calm... ${3 - whole}`,
      });
    }
    if (state.calmHold >= CALM_HOLD_REQUIRED) {
      state.status = 'won';
      const timeBonus = Math.round((MATCH_DURATION - state.elapsed) * 10);
      const calmBonus = Math.max(0, 300 - state.stats.panicCount * 100);
      state.stats.score += 500 + timeBonus + calmBonus;
      events.push({ type: 'win', x: tiger.x, y: tiger.y, text: 'Safe Rescue!' });
      events.push({
        type: 'radio',
        text: 'Vet Team: Gate gently closed! The tiger is calm and safely home.',
      });
      return events;
    }
  } else if (!tiger.inEnclosure) {
    state.calmHold = Math.max(0, state.calmHold - 0.85 * dt);
    state.lastCalmSecond = 0;
  }

  // Lose checks
  if (state.villageAlert >= 100) {
    state.status = 'lost';
    state.loseReason = 'alert';
    events.push({ type: 'lose', reason: 'alert', text: 'Village Alert Full' });
    events.push({
      type: 'radio',
      text: 'Control Room: Residents safely indoors. Pausing drive to reset the perimeter.',
    });
    return events;
  }

  if (state.elapsed >= MATCH_DURATION) {
    state.status = 'lost';
    state.loseReason = 'time';
    events.push({ type: 'lose', reason: 'time', text: 'Time Up' });
    events.push({
      type: 'radio',
      text: 'Control Room: Shift ended — the tiger slipped into deep brush. Teams rotating.',
    });
    return events;
  }

  // Ambient story radio chatter & sector updates
  const sector = getSectorName(tiger.x, tiger.y);
  if (sector !== state.lastSector) {
    state.lastSector = sector;
    if (state.elapsed - state.lastRadioAt > 7.5 && (state.phase === 'day' || state.drone.pingTimer > 0)) {
      if (sector === 'the zoo sanctuary') {
        events.push({
          type: 'radio',
          text: 'Vet Team: Tiger stepped into the enclosure! Keep still and hold calm for 3s.',
        });
      } else {
        events.push({ type: 'radio', text: `Drone 2: Tiger spotted near ${sector}.` });
      }
      state.lastRadioAt = state.elapsed;
    }
  } else if (state.elapsed - state.lastRadioAt > 17 && state.radioIndex < STORY_RADIO_LINES.length) {
    events.push({ type: 'radio', text: STORY_RADIO_LINES[state.radioIndex] });
    state.radioIndex += 1;
    state.lastRadioAt = state.elapsed;
  }

  return events;
}

export function buildSnapshot(
  state: MatchState,
  events: SimEvent[],
  leadDisconnected = false,
  pilotDisconnected = false,
): NetworkSnapshot {
  return {
    tick: state.tick,
    status: state.status,
    loseReason: state.loseReason,
    elapsed: Number(state.elapsed.toFixed(3)),
    phase: state.phase,
    villageAlert: Number(state.villageAlert.toFixed(2)),
    calmHold: Number(state.calmHold.toFixed(3)),
    responders: state.responders.map((r) => ({ ...r })),
    tiger: {
      x: Number(state.tiger.x.toFixed(2)),
      y: Number(state.tiger.y.toFixed(2)),
      vx: Number(state.tiger.vx.toFixed(2)),
      vy: Number(state.tiger.vy.toFixed(2)),
      heading: Number(state.tiger.heading.toFixed(4)),
      speed: Number(state.tiger.speed.toFixed(2)),
      stress: Number(state.tiger.stress.toFixed(2)),
      bolting: state.tiger.bolting,
      inEnclosure: state.tiger.inEnclosure,
      inVillage: state.tiger.inVillage,
      gaitPhase: Number(state.tiger.gaitPhase.toFixed(3)),
      pushed: state.tiger.pushed,
    },
    drone: { ...state.drone },
    villager: { ...state.villager },
    stats: { ...state.stats },
    leadDisconnected,
    pilotDisconnected,
    events,
  };
}
