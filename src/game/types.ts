export const WORLD_W = 1280;
export const WORLD_H = 720;

export const MATCH_DURATION = 150; // seconds (hard cap)
export const DAY_END = 30;
export const DUSK_END = 120;

export const MAX_RESPONDERS = 4;
export const REPEL_RADIUS = 135;
export const PANIC_RADIUS = 55;
export const RECALL_RADIUS = 26;

export const TIGER_RADIUS = 17;
export const CALM_HOLD_REQUIRED = 3.0; // continuous seconds inside enclosure
export const CALM_STRESS_THRESHOLD = 36;
export const BOLT_DURATION = 2.05;

export const PING_COOLDOWN = 12.0;
export const PING_DURATION = 4.6;

export const LURE_COOLDOWN = 8.0;
export const LURE_DURATION = 3.6;
export const LURE_RADIUS = 235;

export const DRONE_SPEED = 460;
export const DRONE_REVEAL_RADIUS = 215;

export const SERVER_TICK_HZ = 20;

export type TimePhase = 'day' | 'dusk' | 'night';
export type ResponderKind = 'light' | 'barrier' | 'vehicle';
export type PlayerRole = 'solo' | 'lead' | 'pilot';
export type MatchStatus = 'waiting' | 'playing' | 'won' | 'lost';
export type LoseReason = 'alert' | 'time' | null;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Circle {
  id: string;
  label?: string;
  x: number;
  y: number;
  r: number;
}

export interface Responder {
  id: number;
  kind: ResponderKind;
  x: number;
  y: number;
  placedAt: number;
  facing: number;
  panicActive: boolean;
  repelActive: boolean;
}

export interface TigerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number;
  speed: number;
  stress: number; // 0..100
  bolting: boolean;
  boltTimer: number;
  boltHeading: number;
  inEnclosure: boolean;
  inVillage: 'north' | 'south' | null;
  gaitPhase: number;
  wanderAngle: number;
  wanderTimer: number;
  pushed: boolean;
}

export interface DroneState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  pingCooldown: number;
  pingTimer: number;
  pingOriginX: number;
  pingOriginY: number;
  pingTigerX: number;
  pingTigerY: number;
  lureCooldown: number;
  lureTimer: number;
  lureX: number;
  lureY: number;
  autoPilot: boolean;
}

export interface VillagerState {
  active: boolean;
  rescued: boolean;
  x: number;
  y: number;
  waypointIndex: number;
  inDanger: boolean;
  walkPhase: number;
}

export interface MatchStats {
  panicCount: number;
  closestVillageDistM: number;
  villageBreachSec: number;
  combo: number;
  maxCombo: number;
  score: number;
  pingsUsed: number;
  luresUsed: number;
  respondersPlaced: number;
  villagerRescued: boolean;
}

export interface SimEvent {
  type:
    | 'ping'
    | 'lure'
    | 'panic'
    | 'boltEnd'
    | 'tooClose'
    | 'guided'
    | 'calm'
    | 'gateClear'
    | 'responderPlaced'
    | 'responderRecalled'
    | 'phaseChange'
    | 'villagerSpawn'
    | 'villagerDanger'
    | 'villagerSafe'
    | 'calmingHold'
    | 'radio'
    | 'win'
    | 'lose';
  x?: number;
  y?: number;
  text?: string;
  value?: number;
  phase?: TimePhase;
  reason?: LoseReason;
}

export interface MatchState {
  seed: number;
  rngState: number;
  status: MatchStatus;
  loseReason: LoseReason;
  elapsed: number; // 0..150
  phase: TimePhase;
  villageAlert: number; // 0..100
  calmHold: number; // 0..3.0
  nextResponderId: number;
  nextKindIndex: number;
  responders: Responder[];
  tiger: TigerState;
  drone: DroneState;
  villager: VillagerState;
  stats: MatchStats;
  // Internal pacing timers
  tooCloseCooldown: number;
  calmToastCooldown: number;
  pushAccum: number;
  comboDecayTimer: number;
  wasStressed: boolean;
  lastRadioAt: number;
  radioIndex: number;
  lastSector: string;
  villagerDangerCooldown: number;
  autoPilotTimer: number;
  lastCalmSecond: number;
  tick: number;
  demoAlertMultiplier: number;
}

/** Compact authoritative snapshot broadcast at 20Hz over WebSocket */
export interface NetworkSnapshot {
  tick: number;
  status: MatchStatus;
  loseReason: LoseReason;
  elapsed: number;
  phase: TimePhase;
  villageAlert: number;
  calmHold: number;
  responders: Responder[];
  tiger: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    heading: number;
    speed: number;
    stress: number;
    bolting: boolean;
    inEnclosure: boolean;
    inVillage: 'north' | 'south' | null;
    gaitPhase: number;
    pushed: boolean;
  };
  drone: DroneState;
  villager: VillagerState;
  stats: MatchStats;
  leadDisconnected: boolean;
  pilotDisconnected: boolean;
  events: SimEvent[];
}

export type ClientMessage =
  | { type: 'createRoom'; seed?: number }
  | { type: 'joinRoom'; code: string }
  | { type: 'startMatch' }
  | { type: 'placeResponder'; x: number; y: number; kind?: ResponderKind }
  | { type: 'moveDrone'; x: number; y: number }
  | { type: 'ping' }
  | { type: 'lure'; x?: number; y?: number }
  | { type: 'skipNight' }
  | { type: 'rematch'; seed?: number };

export type ServerMessage =
  | {
      type: 'roomCreated';
      code: string;
      role: 'lead' | 'pilot';
      seed: number;
    }
  | {
      type: 'roomJoined';
      code: string;
      role: 'lead' | 'pilot';
      seed: number;
      partnerConnected: boolean;
    }
  | {
      type: 'partnerJoined';
      role: 'lead' | 'pilot';
    }
  | {
      type: 'partnerLeft';
      role: 'lead' | 'pilot';
      notice: string;
    }
  | {
      type: 'matchStarted';
      snapshot: NetworkSnapshot;
    }
  | {
      type: 'state';
      snapshot: NetworkSnapshot;
    }
  | {
      type: 'error';
      message: string;
    };
