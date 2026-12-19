import {
  clamp,
  ENCLOSURE_CENTER,
  ENCLOSURE_GATE_X,
  ENCLOSURE_GATE_Y_MAX,
  ENCLOSURE_GATE_Y_MIN,
  ENCLOSURE_RECT,
  FOREST_PATCHES,
  HOUSE_PROPS,
  LAKES,
  ROAD_RECT,
  STREET_LAMPS,
  TREE_PROPS,
  VILLAGER_PATH,
  VILLAGES,
  WALLS,
} from './map.ts';
import { createStatelessRng } from './rng.ts';
import type {
  DroneState,
  PlayerRole,
  Responder,
  ResponderKind,
  SimEvent,
  TimePhase,
  VillagerState,
} from './types.ts';
import {
  CALM_HOLD_REQUIRED,
  CALM_STRESS_THRESHOLD,
  DAY_END,
  DRONE_REVEAL_RADIUS,
  DUSK_END,
  LURE_DURATION,
  LURE_RADIUS,
  PANIC_RADIUS,
  PING_DURATION,
  RECALL_RADIUS,
  REPEL_RADIUS,
  WORLD_H,
  WORLD_W,
} from './types.ts';

export interface RenderState {
  elapsed: number;
  phase: TimePhase;
  villageAlert: number;
  calmHold: number;
  responders: Responder[];
  tiger: {
    x: number;
    y: number;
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
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  age: number;
  life: number;
  scale: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  age: number;
  life: number;
}

interface PawPrint {
  x: number;
  y: number;
  angle: number;
  side: number;
  age: number;
}

interface PulseRing {
  x: number;
  y: number;
  maxR: number;
  color: string;
  age: number;
  life: number;
}

interface Firefly {
  x: number;
  y: number;
  phase: number;
  speed: number;
  drift: number;
}

export class GameRenderer {
  private terrainCanvas: HTMLCanvasElement;
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;

  private floats: FloatingText[] = [];
  private particles: Particle[] = [];
  private paws: PawPrint[] = [];
  private rings: PulseRing[] = [];
  private fireflies: Firefly[] = [];

  private shakeMag = 0;
  private lastPawX = 0;
  private lastPawY = 0;
  private pawSide = 1;
  private animTime = 0;

  constructor() {
    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = WORLD_W;
    this.terrainCanvas.height = WORLD_H;
    const tCtx = this.terrainCanvas.getContext('2d');
    if (tCtx) {
      this.bakeStaticTerrain(tCtx);
    }

    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = WORLD_W;
    this.lightCanvas.height = WORLD_H;
    const lCtx = this.lightCanvas.getContext('2d');
    if (!lCtx) {
      throw new Error('Could not initialize 2D lighting context');
    }
    this.lightCtx = lCtx;

    const rng = createStatelessRng(7711);
    for (let i = 0; i < 36; i++) {
      this.fireflies.push({
        x: 60 + rng() * (WORLD_W - 120),
        y: 60 + rng() * (WORLD_H - 120),
        phase: rng() * Math.PI * 2,
        speed: 0.9 + rng() * 1.4,
        drift: 10 + rng() * 18,
      });
    }
  }

  public resetEffects(): void {
    this.floats = [];
    this.particles = [];
    this.paws = [];
    this.rings = [];
    this.shakeMag = 0;
    this.lastPawX = 0;
    this.lastPawY = 0;
  }

  public handleEvent(ev: SimEvent): void {
    const x = ev.x ?? WORLD_W / 2;
    const y = ev.y ?? WORLD_H / 2;

    switch (ev.type) {
      case 'responderPlaced':
        this.rings.push({ x, y, maxR: 78, color: '#F29F3D', age: 0, life: 0.42 });
        this.spawnBurst(x, y, 8, '#F5EFE4', 42, 0.45, 2.5);
        break;
      case 'responderRecalled':
        this.rings.push({ x, y, maxR: 48, color: '#C2B299', age: 0, life: 0.28 });
        if (ev.text) this.addFloat(x, y - 12, ev.text, '#E4D8C3', 0.9, 0.9);
        break;
      case 'ping':
        this.rings.push({ x, y, maxR: 1380, color: '#F7D27A', age: 0, life: 1.55 });
        break;
      case 'lure':
        this.rings.push({ x, y, maxR: LURE_RADIUS, color: '#7ED9A4', age: 0, life: 1.05 });
        this.addFloat(x, y - 22, 'Sound pulse', '#9AE8BA', 1.25, 0.96);
        break;
      case 'tooClose':
        this.addFloat(x, y, ev.text ?? 'Too close!', '#FF8A5B', 1.2, 1.02);
        this.shakeMag = Math.max(this.shakeMag, 4.5);
        break;
      case 'panic':
        this.addFloat(x, y, ev.text ?? 'PANIC! Give space!', '#FF5C38', 1.9, 1.22);
        this.shakeMag = 14;
        this.rings.push({ x, y, maxR: 120, color: '#FF5C38', age: 0, life: 0.55 });
        this.spawnBurst(x, y, 18, '#E89B54', 115, 0.65, 4);
        break;
      case 'guided':
        this.addFloat(x, y, ev.text ?? 'Guided!', '#F7D27A', 1.2, 1.0);
        this.spawnBurst(x, y, 6, '#F7D27A', 52, 0.45, 2.5);
        break;
      case 'calm':
      case 'calmingHold':
        this.addFloat(x, y, ev.text ?? 'Calm!', '#8CE5A8', 1.25, 1.08);
        this.spawnBurst(x, y, 10, '#8CE5A8', 48, 0.65, 3);
        break;
      case 'gateClear':
        this.addFloat(x, y, ev.text ?? 'Keep enclosure clear', '#F5EFE4', 1.2, 0.95);
        break;
      case 'villagerDanger':
        this.addFloat(x, y, ev.text ?? 'Protect villager!', '#FF7752', 1.45, 1.12);
        this.shakeMag = Math.max(this.shakeMag, 5.5);
        break;
      case 'villagerSafe':
        this.addFloat(x, y, ev.text ?? 'Villager safe!', '#8CE5A8', 2.0, 1.16);
        this.spawnBurst(x, y, 16, '#8CE5A8', 80, 0.85, 3.5);
        break;
      case 'win':
        this.spawnBurst(x, y, 28, '#8CE5A8', 110, 1.2, 4);
        this.spawnBurst(x, y, 18, '#F7D27A', 95, 1.1, 3.5);
        break;
      default:
        break;
    }
  }

  private addFloat(x: number, y: number, text: string, color: string, life: number, scale: number): void {
    this.floats.push({
      x: clamp(x, 80, WORLD_W - 80),
      y: clamp(y, 44, WORLD_H - 36),
      vy: -34,
      text,
      color,
      age: 0,
      life,
      scale,
    });
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    speed: number,
    life: number,
    radius: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const sp = speed * (0.4 + Math.random() * 0.75);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: radius * (0.65 + Math.random() * 0.55),
        color,
        age: 0,
        life: life * (0.7 + Math.random() * 0.45),
      });
    }
  }

  public updateEffects(dt: number, state: RenderState, tigerVisible: boolean): void {
    this.animTime += dt;
    this.shakeMag = Math.max(0, this.shakeMag - dt * 28);

    // Leave subtle paw prints as tiger moves
    const distPaw = Math.hypot(state.tiger.x - this.lastPawX, state.tiger.y - this.lastPawY);
    if (distPaw > (state.tiger.bolting ? 26 : 20)) {
      this.lastPawX = state.tiger.x;
      this.lastPawY = state.tiger.y;
      this.pawSide *= -1;
      const perp = state.tiger.heading + Math.PI / 2;
      this.paws.push({
        x: state.tiger.x + Math.cos(perp) * this.pawSide * 6,
        y: state.tiger.y + Math.sin(perp) * this.pawSide * 6,
        angle: state.tiger.heading,
        side: this.pawSide,
        age: 0,
      });
      if (state.tiger.bolting && tigerVisible) {
        this.particles.push({
          x: state.tiger.x - Math.cos(state.tiger.heading) * 14,
          y: state.tiger.y - Math.sin(state.tiger.heading) * 14,
          vx: -Math.cos(state.tiger.heading) * 32 + (Math.random() - 0.5) * 28,
          vy: -Math.sin(state.tiger.heading) * 32 + (Math.random() - 0.5) * 28,
          r: 4 + Math.random() * 4,
          color: '#D7A36C',
          age: 0,
          life: 0.42,
        });
      }
    }

    for (let i = this.paws.length - 1; i >= 0; i--) {
      this.paws[i].age += dt;
      if (this.paws[i].age > 5.5) this.paws.splice(i, 1);
    }

    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.age += dt;
      f.y += f.vy * dt;
      f.vy *= 0.96;
      if (f.age >= f.life) this.floats.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.93;
      p.vy *= 0.93;
      if (p.age >= p.life) this.particles.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].age += dt;
      if (this.rings[i].age >= this.rings[i].life) this.rings.splice(i, 1);
    }
  }

  private getResponderVisionRadius(kind: ResponderKind): number {
    if (kind === 'light') return 195;
    if (kind === 'vehicle') return 178;
    return 152;
  }

  public isTigerVisible(state: RenderState, role: PlayerRole): boolean {
    if (state.phase === 'day') return true;
    // During dusk, ambient vision shrinks gradually until night
    if (state.phase === 'dusk') {
      const t = (state.elapsed - DAY_END) / (DUSK_END - DAY_END);
      if (t < 0.72) return true;
    }

    // Active map-wide ping reveals the tiger for everyone
    if (state.drone.pingTimer > 0) return true;

    const { x, y } = state.tiger;

    // Inside or right next to the lit sanctuary gate
    if (x < ENCLOSURE_GATE_X + 95 && y > ENCLOSURE_GATE_Y_MIN - 45 && y < ENCLOSURE_GATE_Y_MAX + 45) {
      return true;
    }
    if (state.tiger.inEnclosure) return true;

    // Near any responder light pool
    for (const r of state.responders) {
      if (Math.hypot(x - r.x, y - r.y) <= this.getResponderVisionRadius(r.kind)) {
        return true;
      }
    }

    // Drone local spotlight reveals to Pilot and Solo (Co-op Lead relies on Pilot's Ping at night!)
    if (role === 'pilot' || role === 'solo') {
      if (Math.hypot(x - state.drone.x, y - state.drone.y) <= DRONE_REVEAL_RADIUS) {
        return true;
      }
    }

    // Active calming sound pulse reveals gently
    if (state.drone.lureTimer > 0 && Math.hypot(x - state.drone.lureX, y - state.drone.lureY) <= 155) {
      return true;
    }

    // Very close to crossing villager's lantern
    if (state.villager.active && Math.hypot(x - state.villager.x, y - state.villager.y) <= 95) {
      return true;
    }

    return false;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    role: PlayerRole,
    pointer: { x: number; y: number; inside: boolean },
    canPlaceResponders: boolean,
  ): void {
    const tigerVisible = this.isTigerVisible(state, role);

    ctx.save();
    // Apply screen shake
    if (this.shakeMag > 0.2) {
      const sx = (Math.random() - 0.5) * 2 * this.shakeMag;
      const sy = (Math.random() - 0.5) * 2 * this.shakeMag;
      ctx.translate(sx, sy);
    }

    // 1. Pre-baked terrain (scrubland, forest grass, road, zoo meadow, roofs, walls)
    ctx.drawImage(this.terrainCanvas, 0, 0);

    // 2. Animated monsoon lakes
    this.drawLakes(ctx);

    // 3. Sanctuary gate welcoming chevrons & calm hold floor meter
    this.drawSanctuaryIndicators(ctx, state);

    // 4. Village danger perimeters & alert glow
    this.drawVillagePerimeters(ctx, state);

    // 5. Paw prints (fade in dusk/night unless pinged or inside light)
    this.drawPawPrints(ctx, state, role);

    // 6. Pressure rings (under units and tiger for crisp clarity)
    this.drawPressureRings(ctx, state);

    // 7. Hover placement preview (for Ground Lead / Solo)
    if (pointer.inside && canPlaceResponders) {
      this.drawPlacementPreview(ctx, state, pointer.x, pointer.y);
    }

    // 8. Active calming sound pulse waves
    if (state.drone.lureTimer > 0) {
      this.drawLurePulse(ctx, state.drone);
    }

    // 9. Responder units
    for (const r of state.responders) {
      this.drawResponder(ctx, r);
    }

    // 10. Animated Bengal Tiger
    if (tigerVisible) {
      this.drawTiger(ctx, state);
    }

    // 11. Villager night rescue path & marker
    if (state.villager.active) {
      this.drawVillager(ctx, state.villager);
    }

    // 12. Swaying tree canopies (softly dim if directly over visible tiger)
    this.drawTrees(ctx, state, tigerVisible);

    // 13. World border trim
    ctx.strokeStyle = 'rgba(11, 27, 20, 0.72)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, WORLD_W - 4, WORLD_H - 4);

    // 14. Warm day -> sunset dusk -> deep night lighting & vision mask
    this.drawAtmosphereAndLighting(ctx, state, role, tigerVisible);

    // 15. Re-draw crisp tiger target highlight during ping (so it stays unmistakable at night)
    if (state.drone.pingTimer > 0) {
      this.drawPingEcho(ctx, state);
    }

    // 16. Hovering drone (above darkness mask)
    this.drawDrone(ctx, state.drone, role);

    // 17. Re-draw crisp villager marker above darkness mask
    if (state.villager.active) {
      this.drawVillagerLabel(ctx, state.villager);
    }

    // 18. Expanding event rings, particles & fireflies
    this.drawEffects(ctx, state);

    // 19. Floating callout text
    this.drawFloatingTexts(ctx);

    ctx.restore();
  }

  private bakeStaticTerrain(ctx: CanvasRenderingContext2D): void {
    const rng = createStatelessRng(122026);

    // Warm Chennai olive-sage scrubland base (transitions from lush forest west to sunlit ochre earth east)
    const baseGrad = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
    baseGrad.addColorStop(0, '#3C5B3D');
    baseGrad.addColorStop(0.52, '#5D6C41');
    baseGrad.addColorStop(0.76, '#87764D');
    baseGrad.addColorStop(1, '#A48556');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle organic laterite earth patches
    for (let i = 0; i < 42; i++) {
      const x = rng() * WORLD_W;
      const y = rng() * WORLD_H;
      const rx = 45 + rng() * 120;
      const ry = 28 + rng() * 80;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rng() * Math.PI);
      ctx.fillStyle =
        x > 760
          ? `rgba(176, 118, 68, ${0.09 + rng() * 0.1})`
          : `rgba(148, 102, 58, ${0.05 + rng() * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Lush deep-green forest floor patches
    for (const p of FOREST_PATCHES) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      const g = ctx.createRadialGradient(0, 0, p.ry * 0.1, 0, 0, p.rx);
      g.addColorStop(0, 'rgba(34, 70, 44, 0.56)');
      g.addColorStop(0.7, 'rgba(42, 82, 50, 0.34)');
      g.addColorStop(1, 'rgba(42, 82, 50, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Soft dirt trail connecting the central forest to the zoo east gate
    ctx.save();
    ctx.strokeStyle = 'rgba(182, 134, 82, 0.36)';
    ctx.lineWidth = 42;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(155, 360);
    ctx.bezierCurveTo(320, 355, 420, 320, 560, 358);
    ctx.bezierCurveTo(660, 386, 725, 360, 790, 360);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(198, 152, 98, 0.24)';
    ctx.lineWidth = 22;
    ctx.stroke();
    ctx.restore();

    // Subtle topographic contour rings for editorial map richness
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 239, 228, 0.06)';
    ctx.lineWidth = 1.25;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(380 + i * 95, 290 + (i % 2) * 140, 140 + i * 28, 86 + i * 18, 0.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Fine speckled ground texture
    for (let i = 0; i < 1600; i++) {
      const x = rng() * WORLD_W;
      const y = rng() * WORLD_H;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255, 240, 210, 0.05)' : 'rgba(18, 34, 22, 0.07)';
      ctx.fillRect(x, y, 2, 2);
    }

    // --- Zoo Enclosure (Safe Zone) ---
    const e = ENCLOSURE_RECT;
    const encGrad = ctx.createRadialGradient(
      ENCLOSURE_CENTER.x,
      ENCLOSURE_CENTER.y,
      20,
      ENCLOSURE_CENTER.x,
      ENCLOSURE_CENTER.y,
      210,
    );
    encGrad.addColorStop(0, '#589C66');
    encGrad.addColorStop(0.65, '#3E7B4F');
    encGrad.addColorStop(1, '#2D5F3D');
    ctx.fillStyle = encGrad;
    ctx.fillRect(e.x, e.y, e.w, e.h);

    // Subtle mowed meadow stripes inside sanctuary
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    for (let y = e.y; y < e.y + e.h; y += 28) {
      ctx.fillRect(e.x, y, e.w, 12);
    }

    // Tiny tranquil drinking pond inside the sanctuary (left side)
    ctx.save();
    ctx.fillStyle = '#3C858C';
    ctx.beginPath();
    ctx.ellipse(90, 360, 28, 42, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(216, 198, 152, 0.6)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(170, 232, 230, 0.25)';
    ctx.beginPath();
    ctx.ellipse(84, 348, 12, 18, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Gate threshold pad
    ctx.fillStyle = 'rgba(214, 190, 140, 0.45)';
    ctx.fillRect(ENCLOSURE_GATE_X - 10, ENCLOSURE_GATE_Y_MIN + 2, 26, ENCLOSURE_GATE_Y_MAX - ENCLOSURE_GATE_Y_MIN - 4);

    // Vet team sanctuary label
    ctx.save();
    ctx.fillStyle = 'rgba(245, 239, 228, 0.92)';
    ctx.font = '700 17px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ZOO ENCLOSURE', ENCLOSURE_CENTER.x + 8, e.y + 30);
    ctx.fillStyle = 'rgba(195, 245, 210, 0.85)';
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Safe Zone · Hold 3s', ENCLOSURE_CENTER.x + 8, e.y + 46);
    ctx.restore();

    // Parked Vet Team Van just north of enclosure
    this.drawVetVan(ctx, 134, 130);

    // --- GST Main Road ---
    ctx.fillStyle = '#B89B6E'; // sandy shoulders
    ctx.fillRect(ROAD_RECT.x - 10, 0, ROAD_RECT.w + 20, WORLD_H);

    ctx.fillStyle = '#383A39'; // warm charcoal asphalt
    ctx.fillRect(ROAD_RECT.x, 0, ROAD_RECT.w, WORLD_H);

    // Subtle asphalt wheel wear
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.fillRect(ROAD_RECT.x + 16, 0, 16, WORLD_H);
    ctx.fillRect(ROAD_RECT.x + ROAD_RECT.w - 32, 0, 16, WORLD_H);

    // Edge lines
    ctx.strokeStyle = 'rgba(245, 239, 228, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ROAD_RECT.x + 6, 0);
    ctx.lineTo(ROAD_RECT.x + 6, WORLD_H);
    ctx.moveTo(ROAD_RECT.x + ROAD_RECT.w - 6, 0);
    ctx.lineTo(ROAD_RECT.x + ROAD_RECT.w - 6, WORLD_H);
    ctx.stroke();

    // Center dashed amber-white divider
    ctx.save();
    ctx.strokeStyle = '#E8B85C';
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 16]);
    ctx.beginPath();
    ctx.moveTo(ROAD_RECT.x + ROAD_RECT.w / 2, 0);
    ctx.lineTo(ROAD_RECT.x + ROAD_RECT.w / 2, WORLD_H);
    ctx.stroke();
    ctx.restore();

    // Zebra crossing near center (where villager crosses)
    ctx.fillStyle = 'rgba(245, 239, 228, 0.58)';
    for (let x = ROAD_RECT.x + 12; x < ROAD_RECT.x + ROAD_RECT.w - 14; x += 14) {
      ctx.fillRect(x, 344, 8, 32);
    }

    // Road label
    ctx.save();
    ctx.translate(ROAD_RECT.x + ROAD_RECT.w / 2, 68);
    ctx.fillStyle = 'rgba(245, 239, 228, 0.52)';
    ctx.font = '700 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GST ROAD', 0, 0);
    ctx.restore();

    // Street lamp posts
    for (const lamp of STREET_LAMPS) {
      ctx.fillStyle = '#2A2C2B';
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E8B85C';
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- Residential Areas (Villages) ---
    for (const v of VILLAGES) {
      ctx.fillStyle = 'rgba(196, 154, 108, 0.42)';
      this.roundRect(ctx, v.rect.x, v.rect.y, v.rect.w, v.rect.h, 14);
      ctx.fill();

      // Inner courtyard lanes
      ctx.fillStyle = 'rgba(222, 188, 142, 0.32)';
      ctx.fillRect(v.rect.x + 14, v.rect.y + v.rect.h / 2 - 10, v.rect.w - 28, 20);
      ctx.fillRect(v.rect.x + v.rect.w * 0.34, v.rect.y + 14, 18, v.rect.h - 28);
    }

    // Terracotta-roofed houses
    for (const h of HOUSE_PROPS) {
      ctx.save();
      ctx.translate(h.x + h.w / 2, h.y + h.h / 2);
      ctx.rotate(h.angle);
      // Ground shadow
      ctx.fillStyle = 'rgba(18, 20, 16, 0.34)';
      ctx.fillRect(-h.w / 2 + 5, -h.h / 2 + 6, h.w, h.h);
      // Ochre cream exterior rim
      ctx.fillStyle = '#E6D2B5';
      ctx.fillRect(-h.w / 2, -h.h / 2, h.w, h.h);
      // Terracotta roof
      ctx.fillStyle = h.roof;
      ctx.fillRect(-h.w / 2 + 3, -h.h / 2 + 3, h.w - 6, h.h - 6);
      // Roof ridge highlight
      ctx.strokeStyle = 'rgba(255, 226, 190, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-h.w / 2 + 8, 0);
      ctx.lineTo(h.w / 2 - 8, 0);
      ctx.stroke();
      // Shaded lower roof pitch
      ctx.fillStyle = 'rgba(24, 12, 6, 0.18)';
      ctx.fillRect(-h.w / 2 + 3, 0, h.w - 6, h.h / 2 - 3);
      ctx.restore();
    }

    // Village labels
    for (const v of VILLAGES) {
      ctx.save();
      ctx.fillStyle = 'rgba(28, 20, 14, 0.78)';
      const lx = v.rect.x + v.rect.w / 2;
      const ly = v.id === 'north' ? v.rect.y - 12 : v.rect.y + v.rect.h + 22;
      ctx.font = '700 15px "Barlow Condensed", sans-serif';
      const w = ctx.measureText(v.name.toUpperCase()).width + 20;
      this.roundRect(ctx, lx - w / 2, ly - 14, w, 20, 5);
      ctx.fill();
      ctx.fillStyle = '#F5EFE4';
      ctx.textAlign = 'center';
      ctx.fillText(v.name.toUpperCase(), lx, ly + 1);
      ctx.restore();
    }

    // --- Solid Stone Walls ---
    for (const wall of WALLS) {
      // Shadow
      ctx.fillStyle = 'rgba(12, 20, 14, 0.36)';
      ctx.fillRect(wall.x + 4, wall.y + 5, wall.w, wall.h);
      // Warm sandstone block
      ctx.fillStyle = '#C4B395';
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      // Stone cap bevel
      ctx.fillStyle = '#DDD0B8';
      ctx.fillRect(wall.x + 2, wall.y + 2, wall.w - 4, wall.h - 4);
      ctx.strokeStyle = '#6B5E4A';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);
    }

    // Gate posts (warm wooden/stone pillars)
    const posts = [
      { x: 227, y: ENCLOSURE_GATE_Y_MIN },
      { x: 227, y: ENCLOSURE_GATE_Y_MAX },
    ];
    for (const post of posts) {
      ctx.fillStyle = '#2A593C';
      ctx.beginPath();
      ctx.arc(post.x, post.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F2C063';
      ctx.beginPath();
      ctx.arc(post.x, post.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawVetVan(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(12, 20, 14, 0.32)';
    this.roundRect(ctx, -20, -10, 44, 24, 6);
    ctx.fill();
    ctx.fillStyle = '#F2EFE9';
    this.roundRect(ctx, -22, -13, 44, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#2F6E49';
    ctx.fillRect(10, -11, 8, 18); // windshield
    // Green medical cross (safe veterinary care)
    ctx.fillStyle = '#2E8B57';
    ctx.fillRect(-10, -4, 12, 4);
    ctx.fillRect(-6, -8, 4, 12);
    ctx.fillStyle = 'rgba(245, 239, 228, 0.78)';
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Vet Team', 0, -19);
    ctx.restore();
  }

  private drawLakes(ctx: CanvasRenderingContext2D): void {
    for (const lake of LAKES) {
      ctx.save();
      // Sandy muddy bank
      ctx.fillStyle = 'rgba(184, 152, 102, 0.65)';
      ctx.beginPath();
      ctx.arc(lake.x, lake.y, lake.r + 8, 0, Math.PI * 2);
      ctx.fill();

      // Deep tranquil water
      const grad = ctx.createRadialGradient(
        lake.x - lake.r * 0.25,
        lake.y - lake.r * 0.25,
        8,
        lake.x,
        lake.y,
        lake.r,
      );
      grad.addColorStop(0, '#3D848C');
      grad.addColorStop(0.65, '#275E68');
      grad.addColorStop(1, '#1B444D');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lake.x, lake.y, lake.r, 0, Math.PI * 2);
      ctx.fill();

      // Gentle animated water ripples
      ctx.strokeStyle = 'rgba(210, 240, 238, 0.24)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) {
        const phase = (this.animTime * 0.45 + i * 0.33) % 1;
        const rr = lake.r * (0.22 + phase * 0.62);
        ctx.globalAlpha = (1 - phase) * 0.42;
        ctx.beginPath();
        ctx.arc(lake.x + Math.sin(i * 2) * 8, lake.y + Math.cos(i * 3) * 6, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Lily pads
      ctx.fillStyle = '#3B7D4F';
      ctx.beginPath();
      ctx.arc(lake.x - lake.r * 0.55, lake.y + lake.r * 0.35, 6, 0.2, Math.PI * 1.9);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lake.x + lake.r * 0.48, lake.y - lake.r * 0.42, 5, 0.4, Math.PI * 2.1);
      ctx.fill();

      // Quiet label
      if (lake.label) {
        ctx.fillStyle = 'rgba(232, 246, 244, 0.72)';
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(lake.label, lake.x, lake.y + 4);
      }
      ctx.restore();
    }
  }

  private drawSanctuaryIndicators(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const midY = (ENCLOSURE_GATE_Y_MIN + ENCLOSURE_GATE_Y_MAX) / 2;

    // Animated welcoming chevrons pointing left into the open gate
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const wave = (this.animTime * 1.2 + i * 0.33) % 1;
      const cx = ENCLOSURE_GATE_X + 68 - wave * 84;
      const alpha = Math.sin(wave * Math.PI) * 0.62;
      ctx.strokeStyle = `rgba(148, 242, 178, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + 12, midY - 18);
      ctx.lineTo(cx, midY);
      ctx.lineTo(cx + 12, midY + 18);
      ctx.stroke();
    }

    // Soft dashed safe-zone border
    ctx.strokeStyle = state.tiger.inEnclosure ? 'rgba(140, 240, 172, 0.92)' : 'rgba(140, 229, 168, 0.42)';
    ctx.lineWidth = state.tiger.inEnclosure ? 3 : 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(ENCLOSURE_RECT.x + 6, ENCLOSURE_RECT.y + 6, ENCLOSURE_RECT.w - 12, ENCLOSURE_RECT.h - 12);
    ctx.setLineDash([]);

    // Floor calm-hold progress ring inside sanctuary
    if (state.calmHold > 0.02 || state.tiger.inEnclosure) {
      const pct = clamp(state.calmHold / CALM_HOLD_REQUIRED, 0, 1);
      const r = 64;
      ctx.strokeStyle = 'rgba(20, 48, 30, 0.55)';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(ENCLOSURE_CENTER.x + 22, ENCLOSURE_CENTER.y, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = state.tiger.stress <= CALM_STRESS_THRESHOLD ? '#7EE8A2' : '#F2B84B';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(
        ENCLOSURE_CENTER.x + 22,
        ENCLOSURE_CENTER.y,
        r,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * pct,
      );
      ctx.stroke();

      ctx.fillStyle = '#F5EFE4';
      ctx.font = '700 18px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      const msg =
        state.tiger.stress <= CALM_STRESS_THRESHOLD
          ? `HOLD ${state.calmHold.toFixed(1)}s / 3s`
          : 'CALMING...';
      ctx.fillText(msg, ENCLOSURE_CENTER.x + 22, ENCLOSURE_CENTER.y + 92);
    }

    ctx.restore();
  }

  private drawVillagePerimeters(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 6.5);
    for (const v of VILLAGES) {
      const breached = state.tiger.inVillage === v.id;
      ctx.save();
      if (breached) {
        ctx.fillStyle = `rgba(218, 72, 36, ${0.14 + pulse * 0.14})`;
        this.roundRect(ctx, v.rect.x, v.rect.y, v.rect.w, v.rect.h, 14);
        ctx.fill();
      }
      ctx.strokeStyle = breached
        ? `rgba(255, 104, 62, ${0.7 + pulse * 0.3})`
        : 'rgba(200, 75, 29, 0.52)';
      ctx.lineWidth = breached ? 3.5 : 2;
      ctx.setLineDash([10, 7]);
      this.roundRect(ctx, v.rect.x, v.rect.y, v.rect.w, v.rect.h, 14);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawPawPrints(ctx: CanvasRenderingContext2D, state: RenderState, role: PlayerRole): void {
    const nightFade =
      state.phase === 'day'
        ? 1
        : state.drone.pingTimer > 0
          ? 0.9
          : role === 'lead' && state.phase === 'night'
            ? 0
            : 0.45;
    if (nightFade <= 0.02) return;

    ctx.save();
    for (const p of this.paws) {
      const alpha = (1 - p.age / 5.5) * 0.34 * nightFade;
      if (alpha <= 0.01) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = `rgba(38, 28, 18, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.2, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(3.5, -1.8, 1.1, 0, Math.PI * 2);
      ctx.arc(4.2, 0, 1.1, 0, Math.PI * 2);
      ctx.arc(3.5, 1.8, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawPressureRings(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 8);

    for (const r of state.responders) {
      ctx.save();
      // Soft ambient glow in outer gentle repel ring (135px)
      const grad = ctx.createRadialGradient(r.x, r.y, PANIC_RADIUS * 0.7, r.x, r.y, REPEL_RADIUS);
      if (r.repelActive) {
        grad.addColorStop(0, 'rgba(242, 178, 72, 0.22)');
        grad.addColorStop(0.75, 'rgba(242, 178, 72, 0.14)');
        grad.addColorStop(1, 'rgba(242, 178, 72, 0.02)');
      } else {
        grad.addColorStop(0, 'rgba(242, 194, 102, 0.13)');
        grad.addColorStop(0.8, 'rgba(242, 194, 102, 0.07)');
        grad.addColorStop(1, 'rgba(242, 194, 102, 0.0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(r.x, r.y, REPEL_RADIUS, 0, Math.PI * 2);
      ctx.fill();

      // Animated subtle outward ripple ring (communicates "gentle push")
      const rippleT = (this.animTime * 0.55 + r.id * 0.37) % 1;
      const rippleR = PANIC_RADIUS + rippleT * (REPEL_RADIUS - PANIC_RADIUS);
      ctx.strokeStyle = `rgba(247, 210, 122, ${(1 - rippleT) * (r.repelActive ? 0.55 : 0.28)})`;
      ctx.lineWidth = r.repelActive ? 2.2 : 1.4;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rippleR, 0, Math.PI * 2);
      ctx.stroke();

      // Outer repel boundary
      ctx.strokeStyle = r.repelActive ? 'rgba(247, 206, 108, 0.85)' : 'rgba(242, 186, 84, 0.48)';
      ctx.lineWidth = r.repelActive ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.arc(r.x, r.y, REPEL_RADIUS, 0, Math.PI * 2);
      ctx.stroke();

      // Inner panic ring (55px)
      ctx.fillStyle = r.panicActive
        ? `rgba(232, 74, 39, ${0.24 + pulse * 0.18})`
        : 'rgba(210, 78, 38, 0.1)';
      ctx.beginPath();
      ctx.arc(r.x, r.y, PANIC_RADIUS, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = r.panicActive
        ? `rgba(255, 92, 56, ${0.85 + pulse * 0.15})`
        : 'rgba(232, 96, 52, 0.58)';
      ctx.lineWidth = r.panicActive ? 2.6 : 1.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(r.x, r.y, PANIC_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.restore();
    }
  }

  private drawPlacementPreview(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    px: number,
    py: number,
  ): void {
    const hoverExisting = state.responders.find((r) => Math.hypot(r.x - px, r.y - py) <= RECALL_RADIUS);
    ctx.save();
    if (hoverExisting) {
      ctx.strokeStyle = 'rgba(245, 239, 228, 0.88)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hoverExisting.x, hoverExisting.y, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(11, 27, 20, 0.84)';
      this.roundRect(ctx, hoverExisting.x - 28, hoverExisting.y - 44, 56, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#F5EFE4';
      ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Recall', hoverExisting.x, hoverExisting.y - 31);
      ctx.restore();
      return;
    }

    // Check enclosure keep-clear zone
    const inKeepClear =
      px < ENCLOSURE_RECT.x + ENCLOSURE_RECT.w + 26 &&
      py > ENCLOSURE_RECT.y - 12 &&
      py < ENCLOSURE_RECT.y + ENCLOSURE_RECT.h + 12;

    if (inKeepClear) {
      ctx.strokeStyle = 'rgba(245, 239, 228, 0.45)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(px, py, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.strokeStyle = 'rgba(247, 210, 122, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(px, py, REPEL_RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(232, 96, 52, 0.38)';
    ctx.beginPath();
    ctx.arc(px, py, PANIC_RADIUS, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(247, 210, 122, 0.55)';
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawLurePulse(ctx: CanvasRenderingContext2D, drone: DroneState): void {
    const progress = 1 - drone.lureTimer / LURE_DURATION;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const wave = (progress * 3.2 + i * 0.33) % 1;
      const r = 18 + wave * (LURE_RADIUS - 18);
      const alpha = (1 - wave) * Math.min(1, drone.lureTimer * 1.4) * 0.65;
      ctx.strokeStyle = `rgba(126, 226, 164, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(drone.lureX, drone.lureY, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(126, 226, 164, 0.1)';
    ctx.beginPath();
    ctx.arc(drone.lureX, drone.lureY, LURE_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawResponder(ctx: CanvasRenderingContext2D, r: Responder): void {
    ctx.save();
    ctx.translate(r.x, r.y);

    // Subtle soft ground shadow
    ctx.fillStyle = 'rgba(10, 18, 12, 0.42)';
    ctx.beginPath();
    ctx.ellipse(2, 4, 15, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    const blink = Math.floor(this.animTime * 5 + r.id) % 2 === 0;

    if (r.kind === 'light') {
      // Warm directional beam cone
      ctx.save();
      ctx.rotate(r.facing);
      const beam = ctx.createRadialGradient(0, 0, 6, 0, 0, 115);
      beam.addColorStop(0, 'rgba(255, 228, 148, 0.42)');
      beam.addColorStop(1, 'rgba(255, 228, 148, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 115, -0.45, 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Tripod base & floodlight housing
      ctx.fillStyle = '#23362B';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F2C063';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#FFE394';
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (r.kind === 'barrier') {
      // Striped high-visibility folding guide barrier (perpendicular to tiger)
      ctx.save();
      ctx.rotate(r.facing + Math.PI / 2);
      ctx.fillStyle = '#E86A28';
      this.roundRect(ctx, -18, -6, 36, 12, 3);
      ctx.fill();
      // Reflective cream stripes
      ctx.fillStyle = '#F5EFE4';
      ctx.fillRect(-10, -5, 6, 10);
      ctx.fillRect(4, -5, 6, 10);
      ctx.strokeStyle = '#2B1B12';
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, -18, -6, 36, 12, 3);
      ctx.stroke();
      // End beacons
      ctx.fillStyle = blink ? '#FFE07D' : '#B87624';
      ctx.beginPath();
      ctx.arc(-16, 0, 3, 0, Math.PI * 2);
      ctx.arc(16, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      // Forest Department patrol vehicle (jeep)
      ctx.save();
      ctx.rotate(r.facing);
      // Soft twin headlights
      const hl = ctx.createRadialGradient(14, 0, 2, 14, 0, 82);
      hl.addColorStop(0, 'rgba(255, 236, 178, 0.34)');
      hl.addColorStop(1, 'rgba(255, 236, 178, 0)');
      ctx.fillStyle = hl;
      ctx.beginPath();
      ctx.moveTo(14, -7);
      ctx.lineTo(90, -28);
      ctx.lineTo(90, 28);
      ctx.lineTo(14, 7);
      ctx.closePath();
      ctx.fill();

      // Chassis
      ctx.fillStyle = '#284C37';
      this.roundRect(ctx, -16, -10, 32, 20, 5);
      ctx.fill();
      ctx.strokeStyle = '#E4D8C3';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Roof rack & windshield
      ctx.fillStyle = '#D9CBAF';
      this.roundRect(ctx, -10, -7, 15, 14, 2);
      ctx.fill();
      ctx.fillStyle = '#1C2E24';
      ctx.fillRect(6, -7, 5, 14);
      // Warm alternating amber roof beacons (no aggressive police blue/red neon)
      ctx.fillStyle = blink ? '#FFE07D' : '#E86A28';
      ctx.beginPath();
      ctx.arc(2, -4, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = blink ? '#E86A28' : '#FFE07D';
      ctx.beginPath();
      ctx.arc(2, 4, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawTiger(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const t = state.tiger;
    const moving = clamp(t.speed / 70, 0, 2.2);
    const stride = Math.sin(t.gaitPhase) * (t.bolting ? 9.5 : 5.8 * Math.min(1, moving));
    const stretch = t.bolting ? 1.16 : 1 + Math.sin(t.gaitPhase * 2) * 0.04 * Math.min(1, moving);
    const tailWag = Math.sin(this.animTime * (t.bolting ? 16 : 4.2 + t.stress * 0.06)) * (t.bolting ? 10 : 6.5);

    ctx.save();
    ctx.translate(t.x, t.y);

    // Subtle diegetic stress or calm ring beneath the tiger
    if (t.inEnclosure && t.stress <= CALM_STRESS_THRESHOLD) {
      ctx.strokeStyle = 'rgba(126, 232, 162, 0.78)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 24 + Math.sin(this.animTime * 4) * 2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (t.stress > 28 || t.bolting) {
      const pct = clamp(t.stress / 100, 0, 1);
      ctx.strokeStyle = t.bolting ? 'rgba(255, 92, 56, 0.92)' : 'rgba(242, 159, 61, 0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();
    }

    ctx.rotate(t.heading);
    ctx.scale(stretch, 1 / Math.sqrt(stretch));

    // Ground shadow
    ctx.fillStyle = 'rgba(12, 16, 10, 0.42)';
    ctx.beginPath();
    ctx.ellipse(1, 5, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flowing tail with dark tip
    ctx.strokeStyle = '#E07020';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.quadraticCurveTo(-25, tailWag * 0.65, -34, tailWag);
    ctx.stroke();

    ctx.strokeStyle = '#1D140E';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(-30, tailWag * 0.86);
    ctx.lineTo(-34, tailWag);
    ctx.stroke();

    // Four animated paws (diagonal trot in walk, paired bound in bolt)
    const fl = t.bolting ? stride : stride;
    const fr = t.bolting ? stride * 0.85 : -stride;
    const bl = t.bolting ? -stride : -stride;
    const br = t.bolting ? -stride * 0.85 : stride;

    const drawPaw = (px: number, py: number) => {
      ctx.fillStyle = '#F6DFC2';
      ctx.beginPath();
      ctx.ellipse(px, py, 4.8, 3.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#DC6D1E';
      ctx.beginPath();
      ctx.ellipse(px - 1.5, py, 3.5, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    drawPaw(10 + fl, -8.5);
    drawPaw(10 + fr, 8.5);
    drawPaw(-11 + bl, -8);
    drawPaw(-11 + br, 8);

    // Muscular torso
    const bodyGrad = ctx.createLinearGradient(-18, -10, 18, 10);
    bodyGrad.addColorStop(0, '#D45E18');
    bodyGrad.addColorStop(0.5, '#F08228');
    bodyGrad.addColorStop(1, '#E06E1E');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 19, 9.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pale dorsal & shoulder highlight
    ctx.fillStyle = 'rgba(255, 224, 178, 0.25)';
    ctx.beginPath();
    ctx.ellipse(2, -1.5, 13, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp Bengal tiger stripes along back
    ctx.strokeStyle = '#1E140E';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    const stripeXs = [-12, -7, -2, 3, 8];
    for (const sx of stripeXs) {
      ctx.beginPath();
      ctx.moveTo(sx, -8.4);
      ctx.quadraticCurveTo(sx - 1.6, 0, sx, 8.4);
      ctx.stroke();
    }

    // Head & cream cheek ruff
    ctx.fillStyle = '#F7E3C6';
    ctx.beginPath();
    ctx.ellipse(17, 0, 7.6, 8.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F0842A';
    ctx.beginPath();
    ctx.ellipse(19, 0, 8.2, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Forehead stripes
    ctx.strokeStyle = '#1E140E';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(16, -4.5);
    ctx.lineTo(20, -2.2);
    ctx.moveTo(16, 4.5);
    ctx.lineTo(20, 2.2);
    ctx.moveTo(15, 0);
    ctx.lineTo(19, 0);
    ctx.stroke();

    // Rounded ears (pinned slightly back when stressed)
    const earShift = t.stress > 55 ? -2.2 : 0;
    ctx.fillStyle = '#1E140E';
    ctx.beginPath();
    ctx.arc(14.5 + earShift, -6.2, 2.7, 0, Math.PI * 2);
    ctx.arc(14.5 + earShift, 6.2, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F7E3C6';
    ctx.beginPath();
    ctx.arc(14.1 + earShift, -6.2, 1.2, 0, Math.PI * 2);
    ctx.arc(14.1 + earShift, 6.2, 1.2, 0, Math.PI * 2);
    ctx.fill();

    // Snout & nose
    ctx.fillStyle = '#F9E8D0';
    ctx.beginPath();
    ctx.ellipse(25.2, 0, 3.2, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2B1A16';
    ctx.beginPath();
    ctx.arc(27.2, 0, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawVillager(ctx: CanvasRenderingContext2D, v: VillagerState): void {
    ctx.save();
    // Dotted remaining route to South Village
    ctx.strokeStyle = v.inDanger ? 'rgba(255, 118, 76, 0.8)' : 'rgba(255, 240, 198, 0.62)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(v.x, v.y);
    for (let i = v.waypointIndex; i < VILLAGER_PATH.length; i++) {
      ctx.lineTo(VILLAGER_PATH[i].x, VILLAGER_PATH[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // pulsing rescue beacon ring
    const pulse = (this.animTime * 1.4) % 1;
    ctx.strokeStyle = v.inDanger
      ? `rgba(255, 92, 56, ${(1 - pulse) * 0.95})`
      : `rgba(255, 232, 166, ${(1 - pulse) * 0.85})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(v.x, v.y, 12 + pulse * 26, 0, Math.PI * 2);
    ctx.stroke();

    // Walking figure
    const bob = Math.sin(v.walkPhase) * 2;
    ctx.fillStyle = 'rgba(10, 16, 12, 0.45)';
    ctx.beginPath();
    ctx.ellipse(v.x + 2, v.y + 4, 10, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = v.inDanger ? '#FF6B47' : '#F5EFE4';
    ctx.beginPath();
    ctx.arc(v.x, v.y + bob, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1B2E22';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#3B281E';
    ctx.beginPath();
    ctx.arc(v.x, v.y + bob, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawVillagerLabel(ctx: CanvasRenderingContext2D, v: VillagerState): void {
    ctx.save();
    const text = v.inDanger ? 'PROTECT VILLAGER!' : 'VILLAGER CROSSING';
    ctx.font = '700 13px "Barlow Condensed", sans-serif';
    const w = ctx.measureText(text).width + 16;
    ctx.fillStyle = v.inDanger ? 'rgba(196, 56, 28, 0.94)' : 'rgba(17, 42, 31, 0.92)';
    this.roundRect(ctx, v.x - w / 2, v.y - 38, w, 20, 4);
    ctx.fill();
    ctx.strokeStyle = v.inDanger ? '#FFD0B8' : '#F2C063';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#FFF8EC';
    ctx.textAlign = 'center';
    ctx.fillText(text, v.x, v.y - 24);
    ctx.restore();
  }

  private drawTrees(ctx: CanvasRenderingContext2D, state: RenderState, tigerVisible: boolean): void {
    for (const t of TREE_PROPS) {
      const swayX = Math.sin(this.animTime * 1.1 + t.seed) * 1.4;
      const swayY = Math.cos(this.animTime * 0.9 + t.seed) * 1.0;

      // Softly fade canopy if tiger is walking right underneath
      let alpha = 1;
      if (tigerVisible && Math.hypot(state.tiger.x - t.x, state.tiger.y - t.y) < t.r + 18) {
        alpha = 0.56;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(t.x + swayX, t.y + swayY);

      // Ground shadow
      ctx.fillStyle = 'rgba(12, 24, 14, 0.28)';
      ctx.beginPath();
      ctx.arc(6, 7, t.r * 0.94, 0, Math.PI * 2);
      ctx.fill();

      if (t.kind === 'palm') {
        // Star-like Chennai palmyra palm fronds
        const fronds = 7;
        for (let i = 0; i < fronds; i++) {
          const a = (Math.PI * 2 * i) / fronds + t.seed;
          ctx.save();
          ctx.rotate(a);
          ctx.fillStyle = i % 2 === 0 ? '#2C5C38' : '#3A7245';
          ctx.beginPath();
          ctx.ellipse(t.r * 0.52, 0, t.r * 0.58, t.r * 0.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#4E8A52';
        ctx.beginPath();
        ctx.arc(0, 0, t.r * 0.24, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Tamarind / Banyan layered leafy crown
        const dark = t.kind === 'banyan' ? '#1E462C' : '#265234';
        const mid = t.shade > 0.5 ? '#356B41' : '#3E7342';
        const hi = '#5C8F4E';
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.arc(0, 0, t.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = mid;
        ctx.beginPath();
        ctx.arc(-t.r * 0.22, -t.r * 0.2, t.r * 0.72, 0, Math.PI * 2);
        ctx.arc(t.r * 0.28, -t.r * 0.08, t.r * 0.56, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = hi;
        ctx.beginPath();
        ctx.arc(-t.r * 0.26, -t.r * 0.28, t.r * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawAtmosphereAndLighting(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    role: PlayerRole,
    tigerVisible: boolean,
  ): void {
    const e = state.elapsed;

    // Warm golden sunset wash across dusk (peaks gracefully mid-dusk)
    let sunsetAlpha = 0;
    let darkAlpha = 0;

    if (e < DAY_END) {
      // Gentle bright morning warmth
      sunsetAlpha = 0.06;
      darkAlpha = 0;
    } else if (e < DUSK_END) {
      const t = (e - DAY_END) / (DUSK_END - DAY_END);
      sunsetAlpha = 0.08 + Math.sin(t * Math.PI) * 0.28;
      darkAlpha = t * 0.58;
    } else {
      sunsetAlpha = 0.05;
      darkAlpha = 0.86;
    }

    if (sunsetAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(224, 108, 36, ${sunsetAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      ctx.restore();
    }

    if (darkAlpha <= 0.01) return;

    const lCtx = this.lightCtx;
    lCtx.globalCompositeOperation = 'source-over';
    lCtx.clearRect(0, 0, WORLD_W, WORLD_H);
    lCtx.fillStyle = `rgba(9, 22, 18, ${darkAlpha.toFixed(3)})`;
    lCtx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Cut warm soft light pools through darkness
    lCtx.globalCompositeOperation = 'destination-out';

    const punchLight = (x: number, y: number, r: number, strength = 1) => {
      const g = lCtx.createRadialGradient(x, y, r * 0.14, x, y, r);
      g.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
      g.addColorStop(0.62, `rgba(0, 0, 0, ${strength * 0.72})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lCtx.fillStyle = g;
      lCtx.beginPath();
      lCtx.arc(x, y, r, 0, Math.PI * 2);
      lCtx.fill();
    };

    // Sanctuary gate lanterns & calm interior glow
    punchLight(ENCLOSURE_CENTER.x + 20, ENCLOSURE_CENTER.y, 175, 0.92);
    punchLight(ENCLOSURE_GATE_X + 20, ENCLOSURE_GATE_Y_MIN, 110, 0.85);
    punchLight(ENCLOSURE_GATE_X + 20, ENCLOSURE_GATE_Y_MAX, 110, 0.85);

    // Street lamps along GST Road
    for (const lamp of STREET_LAMPS) {
      punchLight(lamp.x, lamp.y, 74, 0.52);
    }

    // Warm village porch lights (cosy, don't reveal deep forest)
    for (const h of HOUSE_PROPS) {
      if (h.hasLight) {
        punchLight(h.x + h.w / 2, h.y + h.h / 2, 44, 0.36);
      }
    }

    // Responder light pools
    for (const r of state.responders) {
      punchLight(r.x, r.y, this.getResponderVisionRadius(r.kind) + 18, 0.96);
    }

    // Drone spotlight (Pilot & Solo see full reveal; Co-op Lead sees only a tiny nav light until Ping)
    if (role === 'pilot' || role === 'solo') {
      punchLight(state.drone.x, state.drone.y, DRONE_REVEAL_RADIUS + 20, 0.98);
    } else {
      punchLight(state.drone.x, state.drone.y, 56, 0.55);
    }

    // Active calming sound pulse glow
    if (state.drone.lureTimer > 0) {
      punchLight(state.drone.lureX, state.drone.lureY, 165, 0.72 * Math.min(1, state.drone.lureTimer));
    }

    // Active Ping reveals tiger clearly for everyone
    if (state.drone.pingTimer > 0) {
      const fade = Math.min(1, state.drone.pingTimer * 1.1);
      punchLight(state.drone.pingTigerX, state.drone.pingTigerY, 165, 0.98 * fade);
      if (tigerVisible) {
        punchLight(state.tiger.x, state.tiger.y, 165, 0.98 * fade);
      }
    }

    // Villager lantern
    if (state.villager.active) {
      punchLight(state.villager.x, state.villager.y, 96, 0.88);
    }

    ctx.drawImage(this.lightCanvas, 0, 0);

    // Subtle warm golden tint glow on street lamps & responder lights at dusk/night
    ctx.save();
    for (const lamp of STREET_LAMPS) {
      ctx.fillStyle = `rgba(255, 204, 108, ${0.14 * darkAlpha})`;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPingEcho(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const fade = clamp(state.drone.pingTimer / 1.2, 0, 1);
    const wave = (this.animTime * 2.1) % 1;
    const x = state.tiger.x;
    const y = state.tiger.y;

    ctx.save();
    ctx.strokeStyle = `rgba(250, 214, 118, ${((1 - wave) * 0.95 * fade).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 22 + wave * 58, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 236, 178, ${(0.85 * fade).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(x, y, 32, this.animTime * 1.4, this.animTime * 1.4 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const label = `PING · ${(state.drone.pingTimer).toFixed(1)}s`;
    ctx.font = '700 12px "Barlow Condensed", sans-serif';
    const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = `rgba(11, 27, 20, ${(0.86 * fade).toFixed(3)})`;
    this.roundRect(ctx, x - w / 2, y - 52, w, 17, 3);
    ctx.fill();
    ctx.fillStyle = `rgba(250, 214, 118, ${fade.toFixed(3)})`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y - 39);

    // Also render sweep shimmer from drone origin during initial 1.2s of ping
    const elapsedPing = PING_DURATION - state.drone.pingTimer;
    if (elapsedPing < 1.2) {
      const sp = elapsedPing / 1.2;
      ctx.strokeStyle = `rgba(250, 214, 118, ${((1 - sp) * 0.45).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(state.drone.pingOriginX, state.drone.pingOriginY, 24 + sp * 1180, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawDrone(ctx: CanvasRenderingContext2D, drone: DroneState, role: PlayerRole): void {
    const hover = Math.sin(this.animTime * 5.2) * 2.4;

    ctx.save();
    // Soft ground shadow offset below drone
    ctx.fillStyle = 'rgba(8, 16, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(drone.x + 18, drone.y + 26, 16, 10, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Subtle reveal circle rim for Pilot (so they know their exact thermal radius)
    if (role === 'pilot') {
      ctx.strokeStyle = 'rgba(245, 224, 166, 0.28)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(drone.x, drone.y, DRONE_REVEAL_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.translate(drone.x, drone.y + hover);

    // Arms
    ctx.strokeStyle = '#1E2D24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, -10);
    ctx.lineTo(12, 10);
    ctx.moveTo(12, -10);
    ctx.lineTo(-12, 10);
    ctx.stroke();

    // Spinning rotor blur discs
    const rotors = [
      [-12, -10],
      [12, -10],
      [-12, 10],
      [12, 10],
    ];
    for (let i = 0; i < rotors.length; i++) {
      const [rx, ry] = rotors[i];
      ctx.fillStyle = 'rgba(245, 239, 228, 0.28)';
      ctx.beginPath();
      ctx.arc(rx, ry, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 239, 228, 0.65)';
      ctx.lineWidth = 1.2;
      const a = this.animTime * 28 + i * 1.4;
      ctx.beginPath();
      ctx.moveTo(rx - Math.cos(a) * 6, ry - Math.sin(a) * 6);
      ctx.lineTo(rx + Math.cos(a) * 6, ry + Math.sin(a) * 6);
      ctx.stroke();
    }

    // Center quadcopter body (high-contrast cream + sunset orange stripe)
    ctx.fillStyle = '#F5EFE4';
    this.roundRect(ctx, -6, -6, 12, 12, 3);
    ctx.fill();
    ctx.fillStyle = '#E86A28';
    ctx.fillRect(-3.5, -2.5, 7, 5);

    // Tiny status LED (green for auto-pilot or ready, amber when ping active)
    ctx.fillStyle = drone.autoPilot ? '#7EE8A2' : '#FFE07D';
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();

    if (drone.autoPilot) {
      ctx.fillStyle = 'rgba(11, 27, 20, 0.85)';
      this.roundRect(ctx, -30, 14, 60, 15, 3);
      ctx.fill();
      ctx.fillStyle = '#8CE5A8';
      ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Auto-pilot', 0, 24);
    }

    ctx.restore();
  }

  private drawEffects(ctx: CanvasRenderingContext2D, state: RenderState): void {
    // Expanding event pulse rings
    ctx.save();
    for (const r of this.rings) {
      const t = r.age / r.life;
      const rad = 10 + (1 - (1 - t) * (1 - t)) * (r.maxR - 10);
      ctx.globalAlpha = (1 - t) * 0.72;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1.2, (1 - t) * 3.5);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Burst particles
    for (const p of this.particles) {
      const t = p.age / p.life;
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 - t * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm floating forest fireflies at dusk & night
    if (state.phase !== 'day') {
      const mult = state.phase === 'night' ? 0.78 : 0.36;
      for (const f of this.fireflies) {
        const fx = f.x + Math.sin(this.animTime * f.speed + f.phase) * f.drift;
        const fy = f.y + Math.cos(this.animTime * f.speed * 0.8 + f.phase) * (f.drift * 0.65);
        const glow = (0.35 + 0.65 * Math.sin(this.animTime * 2.6 + f.phase)) * mult;
        ctx.globalAlpha = glow;
        ctx.fillStyle = '#FCE28B';
        ctx.beginPath();
        ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    for (const f of this.floats) {
      const t = f.age / f.life;
      const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.translate(f.x, f.y);
      ctx.scale(f.scale, f.scale);
      ctx.font = '700 17px "Barlow Condensed", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10, 22, 16, 0.88)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}
