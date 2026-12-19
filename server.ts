import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildSnapshot,
  createMatchState,
  placeOrRecallResponder,
  setDroneTarget,
  skipToNight,
  stepMatch,
  triggerLure,
  triggerPing,
} from './src/game/simulation.ts';
import type {
  ClientMessage,
  MatchState,
  ResponderKind,
  ServerMessage,
  SimEvent,
} from './src/game/types.ts';
import { SERVER_TICK_HZ } from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOMS = 200;
const MAX_PAYLOAD_BYTES = 4096;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const VALID_KINDS = new Set<ResponderKind>(['light', 'barrier', 'vehicle']);

interface Room {
  code: string;
  seed: number;
  status: 'waiting' | 'playing';
  lead: WebSocket | null;
  pilot: WebSocket | null;
  leadDisconnected: boolean;
  pilotDisconnected: boolean;
  state: MatchState;
  pendingEvents: SimEvent[];
  interval: ReturnType<typeof setInterval> | null;
  lastTickMs: number;
}

const rooms = new Map<string, Room>();
const socketMeta = new WeakMap<WebSocket, { code: string; role: 'lead' | 'pilot' }>();

function sendJson(ws: WebSocket | null, msg: ServerMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // Ignore transient send error
  }
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 500; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `T${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

function stopRoomLoop(room: Room): void {
  if (room.interval) {
    clearInterval(room.interval);
    room.interval = null;
  }
}

function destroyRoom(code: string): void {
  const room = rooms.get(code);
  if (!room) return;
  stopRoomLoop(room);
  rooms.delete(code);
}

function startRoomMatch(room: Room, seedOverride?: number): void {
  stopRoomLoop(room);
  const seed = seedOverride ?? room.seed;
  room.seed = seed;
  room.status = 'playing';
  room.state = createMatchState(seed);
  room.pendingEvents = [];
  room.state.drone.autoPilot = room.pilotDisconnected || !room.pilot;
  room.lastTickMs = Date.now();

  const initialSnap = buildSnapshot(room.state, [], room.leadDisconnected, room.pilotDisconnected);
  sendJson(room.lead, { type: 'matchStarted', snapshot: initialSnap });
  sendJson(room.pilot, { type: 'matchStarted', snapshot: initialSnap });

  const tickMs = Math.round(1000 / SERVER_TICK_HZ);
  room.interval = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.1, (now - room.lastTickMs) / 1000);
    room.lastTickMs = now;

    if (room.state.status === 'playing') {
      const evs = stepMatch(room.state, dt);
      if (evs.length > 0) {
        room.pendingEvents.push(...evs);
      }
    }

    const snap = buildSnapshot(
      room.state,
      room.pendingEvents.splice(0, room.pendingEvents.length),
      room.leadDisconnected,
      room.pilotDisconnected,
    );
    sendJson(room.lead, { type: 'state', snapshot: snap });
    sendJson(room.pilot, { type: 'state', snapshot: snap });

    if (room.state.status === 'won' || room.state.status === 'lost') {
      stopRoomLoop(room);
    }
  }, tickMs);
}

function handleDisconnect(ws: WebSocket): void {
  const meta = socketMeta.get(ws);
  if (!meta) return;
  socketMeta.delete(ws);

  const room = rooms.get(meta.code);
  if (!room) return;

  if (meta.role === 'lead' && room.lead === ws) {
    room.lead = null;
    if (room.status === 'playing') {
      room.leadDisconnected = true;
      sendJson(room.pilot, {
        type: 'partnerLeft',
        role: 'lead',
        notice: 'Ground Team Lead disconnected — You can now place responder units too.',
      });
    } else if (room.pilot) {
      // Promote waiting pilot or close lobby cleanly
      sendJson(room.pilot, {
        type: 'error',
        message: 'Host left the room before the match started.',
      });
      room.pilot.close();
      room.pilot = null;
    }
  } else if (meta.role === 'pilot' && room.pilot === ws) {
    room.pilot = null;
    if (room.status === 'playing') {
      room.pilotDisconnected = true;
      room.state.drone.autoPilot = true;
      sendJson(room.lead, {
        type: 'partnerLeft',
        role: 'pilot',
        notice: 'Drone Pilot disconnected — Drone switched to auto-pilot.',
      });
    } else if (room.lead) {
      sendJson(room.lead, {
        type: 'partnerLeft',
        role: 'pilot',
        notice: 'Drone Pilot left the lobby. Waiting for a partner...',
      });
    }
  }

  if (!room.lead && !room.pilot) {
    destroyRoom(meta.code);
  }
}

function sanitizeSeed(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.floor(raw) % 0x7fffffff || 1;
  }
  return Math.floor(Math.random() * 999999) + 1;
}

function handleMessage(ws: WebSocket, rawData: string): void {
  let msg: ClientMessage;
  try {
    msg = JSON.parse(rawData) as ClientMessage;
  } catch {
    sendJson(ws, { type: 'error', message: 'Invalid message format.' });
    return;
  }
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'createRoom') {
    handleDisconnect(ws);
    if (rooms.size >= MAX_ROOMS) {
      sendJson(ws, { type: 'error', message: 'Server rooms are full. Try Solo mode.' });
      return;
    }
    const code = generateRoomCode();
    const seed = sanitizeSeed(msg.seed);
    const room: Room = {
      code,
      seed,
      status: 'waiting',
      lead: ws,
      pilot: null,
      leadDisconnected: false,
      pilotDisconnected: false,
      state: createMatchState(seed),
      pendingEvents: [],
      interval: null,
      lastTickMs: Date.now(),
    };
    rooms.set(code, room);
    socketMeta.set(ws, { code, role: 'lead' });
    sendJson(ws, { type: 'roomCreated', code, role: 'lead', seed });
    return;
  }

  if (msg.type === 'joinRoom') {
    handleDisconnect(ws);
    const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase().replace(/[^A-Z]/g, '') : '';
    const room = rooms.get(code);
    if (!room) {
      sendJson(ws, { type: 'error', message: `Room ${code || '????'} was not found.` });
      return;
    }
    if (room.status !== 'waiting') {
      sendJson(ws, { type: 'error', message: `Room ${code} is already in a match.` });
      return;
    }
    if (room.pilot) {
      sendJson(ws, { type: 'error', message: `Room ${code} is already full.` });
      return;
    }
    room.pilot = ws;
    room.pilotDisconnected = false;
    socketMeta.set(ws, { code, role: 'pilot' });
    sendJson(ws, {
      type: 'roomJoined',
      code,
      role: 'pilot',
      seed: room.seed,
      partnerConnected: Boolean(room.lead),
    });
    sendJson(room.lead, { type: 'partnerJoined', role: 'pilot' });
    return;
  }

  const meta = socketMeta.get(ws);
  if (!meta) return;
  const room = rooms.get(meta.code);
  if (!room) return;

  switch (msg.type) {
    case 'startMatch': {
      if (room.status === 'waiting' && room.lead && room.pilot) {
        startRoomMatch(room);
      }
      break;
    }
    case 'rematch': {
      const nextSeed = msg.seed ? sanitizeSeed(msg.seed) : room.seed === 1 ? 1 : sanitizeSeed(undefined);
      startRoomMatch(room, nextSeed);
      break;
    }
    case 'placeResponder': {
      const allowed = meta.role === 'lead' || (meta.role === 'pilot' && room.leadDisconnected);
      if (!allowed || room.state.status !== 'playing') return;
      if (typeof msg.x !== 'number' || typeof msg.y !== 'number') return;
      const kind = msg.kind && VALID_KINDS.has(msg.kind) ? msg.kind : undefined;
      const evs = placeOrRecallResponder(room.state, msg.x, msg.y, kind);
      if (evs.length > 0) room.pendingEvents.push(...evs);
      break;
    }
    case 'moveDrone': {
      if (meta.role !== 'pilot' || room.state.status !== 'playing') return;
      if (typeof msg.x !== 'number' || typeof msg.y !== 'number') return;
      setDroneTarget(room.state, msg.x, msg.y);
      break;
    }
    case 'ping': {
      if (meta.role !== 'pilot' || room.state.status !== 'playing') return;
      const evs = triggerPing(room.state);
      if (evs.length > 0) room.pendingEvents.push(...evs);
      break;
    }
    case 'lure': {
      if (meta.role !== 'pilot' || room.state.status !== 'playing') return;
      const x = typeof msg.x === 'number' ? msg.x : undefined;
      const y = typeof msg.y === 'number' ? msg.y : undefined;
      const evs = triggerLure(room.state, x, y);
      if (evs.length > 0) room.pendingEvents.push(...evs);
      break;
    }
    case 'skipNight': {
      if (room.state.status !== 'playing') return;
      const evs = skipToNight(room.state);
      if (evs.length > 0) room.pendingEvents.push(...evs);
      break;
    }
    default:
      break;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const isDev = process.env.NODE_ENV === 'development' || (!fs.existsSync(distIndex) && process.env.NODE_ENV !== 'production');

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(distIndex);
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  wss.on('connection', (ws) => {
    ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : data.toString('utf8');
      handleMessage(ws, text);
    });
    ws.on('close', () => handleDisconnect(ws));
    ws.on('error', () => handleDisconnect(ws));
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TIGER RUSH server listening on http://0.0.0.0:${PORT} (${isDev ? 'dev' : 'prod'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
