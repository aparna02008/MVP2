import { clamp, lerpAngle } from './map.ts';
import type { RenderState } from './renderer.ts';
import type { ClientMessage, NetworkSnapshot, ServerMessage } from './types.ts';

export interface CoopCallbacks {
  onMessage: (msg: ServerMessage) => void;
  onConnectionFailed: (reason: string) => void;
  onDisconnect: () => void;
}

const CONNECT_TIMEOUT_MS = 3500;

export class CoopClient {
  private ws: WebSocket | null = null;
  private callbacks: CoopCallbacks;
  private connectTimer: number | null = null;
  private opened = false;
  private closedManually = false;
  private lastDroneSentAt = 0;

  constructor(callbacks: CoopCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(initialMessage: ClientMessage): void {
    this.disconnect();
    this.closedManually = false;
    this.opened = false;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      this.connectTimer = window.setTimeout(() => {
        if (!this.opened && !this.closedManually) {
          this.closedManually = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          this.ws = null;
          this.callbacks.onConnectionFailed('Co-op server did not respond in time.');
        }
      }, CONNECT_TIMEOUT_MS);

      ws.addEventListener('open', () => {
        this.opened = true;
        if (this.connectTimer !== null) {
          window.clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        this.send(initialMessage);
      });

      ws.addEventListener('message', (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const parsed = JSON.parse(event.data) as ServerMessage;
          if (parsed && typeof parsed.type === 'string') {
            this.callbacks.onMessage(parsed);
          }
        } catch {
          // Ignore malformed frame
        }
      });

      ws.addEventListener('error', () => {
        if (!this.opened && !this.closedManually) {
          this.clearTimer();
          this.closedManually = true;
          this.ws = null;
          this.callbacks.onConnectionFailed('Could not reach the co-op server.');
        }
      });

      ws.addEventListener('close', () => {
        this.clearTimer();
        if (this.closedManually) return;
        this.ws = null;
        if (!this.opened) {
          this.callbacks.onConnectionFailed('Co-op server is offline.');
        } else {
          this.callbacks.onDisconnect();
        }
      });
    } catch {
      this.callbacks.onConnectionFailed('WebSocket connection unavailable.');
    }
  }

  public send(msg: ClientMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // ignore transient send error
    }
  }

  public sendDroneMove(x: number, y: number): void {
    const now = performance.now();
    if (now - this.lastDroneSentAt < 40) return;
    this.lastDroneSentAt = now;
    this.send({ type: 'moveDrone', x: Math.round(x), y: Math.round(y) });
  }

  public disconnect(): void {
    this.closedManually = true;
    this.clearTimer();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  private clearTimer(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }
}

export interface TimedSnapshot {
  snapshot: NetworkSnapshot;
  receivedAt: number;
}

/** Smoothly interpolates between two 20Hz authoritative snapshots for 60fps rendering */
export function interpolateSnapshots(
  prev: TimedSnapshot | null,
  curr: TimedSnapshot,
  nowMs: number,
): RenderState {
  const b = curr.snapshot;
  if (!prev || prev.snapshot.tick >= b.tick) {
    return b;
  }
  const a = prev.snapshot;
  const span = Math.max(20, Math.min(180, curr.receivedAt - prev.receivedAt));
  // Slight 1-tick interpolation curve with bounded overshoot cap
  const t = clamp((nowMs - curr.receivedAt) / span, 0, 1);

  return {
    elapsed: a.elapsed + (b.elapsed - a.elapsed) * t,
    phase: b.phase,
    villageAlert: a.villageAlert + (b.villageAlert - a.villageAlert) * t,
    calmHold: a.calmHold + (b.calmHold - a.calmHold) * t,
    responders: b.responders,
    tiger: {
      x: a.tiger.x + (b.tiger.x - a.tiger.x) * t,
      y: a.tiger.y + (b.tiger.y - a.tiger.y) * t,
      heading: lerpAngle(a.tiger.heading, b.tiger.heading, t),
      speed: a.tiger.speed + (b.tiger.speed - a.tiger.speed) * t,
      stress: a.tiger.stress + (b.tiger.stress - a.tiger.stress) * t,
      bolting: b.tiger.bolting,
      inEnclosure: b.tiger.inEnclosure,
      inVillage: b.tiger.inVillage,
      gaitPhase: a.tiger.gaitPhase + (b.tiger.gaitPhase - a.tiger.gaitPhase) * t,
      pushed: b.tiger.pushed,
    },
    drone: {
      ...b.drone,
      x: a.drone.x + (b.drone.x - a.drone.x) * t,
      y: a.drone.y + (b.drone.y - a.drone.y) * t,
    },
    villager: {
      ...b.villager,
      x: a.villager.active ? a.villager.x + (b.villager.x - a.villager.x) * t : b.villager.x,
      y: a.villager.active ? a.villager.y + (b.villager.y - a.villager.y) * t : b.villager.y,
      walkPhase: a.villager.walkPhase + (b.villager.walkPhase - a.villager.walkPhase) * t,
    },
  };
}
