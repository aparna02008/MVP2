import { createStatelessRng } from './rng.ts';
import type { Circle, Rect, Vec2 } from './types.ts';
import { WORLD_H, WORLD_W } from './types.ts';

/** Zoo sanctuary enclosure (safe zone) on the left */
export const ENCLOSURE_RECT: Rect = {
  x: 34,
  y: 176,
  w: 188,
  h: 368,
};

export const ENCLOSURE_CENTER: Vec2 = { x: 128, y: 360 };
export const ENCLOSURE_GATE_Y_MIN = 260;
export const ENCLOSURE_GATE_Y_MAX = 460;
export const ENCLOSURE_GATE_X = 228;

/** Main arterial road (GST Road style) */
export const ROAD_RECT: Rect = {
  x: 784,
  y: 0,
  w: 96,
  h: WORLD_H,
};

/** Residential danger zones on the right */
export const NORTH_VILLAGE: Rect = {
  x: 938,
  y: 66,
  w: 306,
  h: 244,
};

export const SOUTH_VILLAGE: Rect = {
  x: 938,
  y: 410,
  w: 306,
  h: 244,
};

export const VILLAGES: Array<{ id: 'north' | 'south'; name: string; rect: Rect }> = [
  { id: 'north', name: 'Perungalathur Colony', rect: NORTH_VILLAGE },
  { id: 'south', name: 'Nedunkundram Nagar', rect: SOUTH_VILLAGE },
];

/** Monsoon lakes (tiger steers around & cannot enter) */
export const LAKES: Circle[] = [
  { id: 'lake_north', label: 'Otteri Lake', x: 486, y: 188, r: 58 },
  { id: 'lake_south', label: 'Vandalur Tank', x: 584, y: 548, r: 62 },
];

/** Solid stone walls (enclosure perimeter + tactical compound walls) */
export const WALLS: Rect[] = [
  // Zoo enclosure perimeter (wide 200px open eastern gate: y 260..460)
  { x: 20, y: 162, w: 214, h: 14 }, // north wall
  { x: 20, y: 544, w: 214, h: 14 }, // south wall
  { x: 20, y: 162, w: 14, h: 396 }, // west wall
  { x: 220, y: 162, w: 14, h: 98 }, // east-north pillar wall
  { x: 220, y: 460, w: 14, h: 98 }, // east-south pillar wall

  // Tactical roadside compound walls with generous crossing gaps
  { x: 734, y: 202, w: 14, h: 96 },
  { x: 734, y: 432, w: 14, h: 96 },

  // Small forest ridge wall near lower sanctuary approach
  { x: 356, y: 468, w: 14, h: 66 },
];

/** Villager crossing waypoints for the night rescue event */
export const VILLAGER_PATH: Vec2[] = [
  { x: 964, y: 222 },
  { x: 896, y: 268 },
  { x: 832, y: 360 },
  { x: 896, y: 462 },
  { x: 964, y: 516 },
];

export interface TreeProp {
  x: number;
  y: number;
  r: number;
  kind: 'tamarind' | 'palm' | 'banyan';
  shade: number;
  seed: number;
}

export interface HouseProp {
  x: number;
  y: number;
  w: number;
  h: number;
  roof: string;
  angle: number;
  hasLight: boolean;
}

export interface ForestPatch {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
}

export const FOREST_PATCHES: ForestPatch[] = [
  { x: 330, y: 105, rx: 108, ry: 68, rot: -0.15 },
  { x: 315, y: 632, rx: 118, ry: 62, rot: 0.12 },
  { x: 642, y: 112, rx: 92, ry: 64, rot: 0.2 },
  { x: 424, y: 342, rx: 86, ry: 58, rot: -0.25 },
  { x: 622, y: 356, rx: 82, ry: 54, rot: 0.18 },
  { x: 452, y: 618, rx: 78, ry: 52, rot: -0.1 },
  { x: 118, y: 84, rx: 96, ry: 52, rot: 0.08 },
  { x: 132, y: 636, rx: 104, ry: 54, rot: -0.06 },
  { x: 1088, y: 360, rx: 96, ry: 34, rot: 0.02 },
];

export const STREET_LAMPS: Vec2[] = [
  { x: 774, y: 92 },
  { x: 890, y: 196 },
  { x: 774, y: 312 },
  { x: 890, y: 426 },
  { x: 774, y: 542 },
  { x: 890, y: 642 },
];

export const HOUSE_PROPS: HouseProp[] = (() => {
  const roofs = ['#B7512E', '#C9653B', '#9D4428', '#C67A44', '#A84E32', '#D18B54'];
  const houses: HouseProp[] = [];
  const layouts: Array<{ base: Rect; cols: number; rows: number }> = [
    { base: NORTH_VILLAGE, cols: 3, rows: 2 },
    { base: SOUTH_VILLAGE, cols: 3, rows: 2 },
  ];
  const rng = createStatelessRng(202612);

  for (const layout of layouts) {
    const padX = 28;
    const padY = 30;
    const cellW = (layout.base.w - padX * 2) / layout.cols;
    const cellH = (layout.base.h - padY * 2) / layout.rows;
    for (let r = 0; r < layout.rows; r++) {
      for (let c = 0; c < layout.cols; c++) {
        // Leave inner courtyard space near the road entry for readability
        if (c === 0 && r === 1 && layout.base === NORTH_VILLAGE) continue;
        if (c === 0 && r === 0 && layout.base === SOUTH_VILLAGE) continue;
        const w = 52 + rng() * 18;
        const h = 42 + rng() * 18;
        const cx = layout.base.x + padX + c * cellW + cellW * 0.5 + (rng() - 0.5) * 8;
        const cy = layout.base.y + padY + r * cellH + cellH * 0.5 + (rng() - 0.5) * 8;
        houses.push({
          x: cx - w / 2,
          y: cy - h / 2,
          w,
          h,
          roof: roofs[Math.floor(rng() * roofs.length)],
          angle: (rng() - 0.5) * 0.06,
          hasLight: rng() > 0.25,
        });
      }
    }
  }
  return houses;
})();

export const TREE_PROPS: TreeProp[] = (() => {
  const rng = createStatelessRng(90421);
  const trees: TreeProp[] = [];
  const kinds: TreeProp['kind'][] = ['tamarind', 'tamarind', 'palm', 'banyan'];

  const isClearForTree = (x: number, y: number, r: number): boolean => {
    if (x < 34 || x > WORLD_W - 34 || y < 34 || y > WORLD_H - 34) return false;
    // Keep road clear
    if (x > ROAD_RECT.x - r - 18 && x < ROAD_RECT.x + ROAD_RECT.w + r + 18) return false;
    // Keep zoo gate runway clear
    if (x > 205 && x < 340 && y > 235 && y < 485) return false;
    // Keep enclosure center clear (allow a couple near corners)
    if (x > 58 && x < 218 && y > 208 && y < 512) return false;
    // Keep villages clear except very outer edges
    for (const v of VILLAGES) {
      if (
        x > v.rect.x - r * 0.5 &&
        x < v.rect.x + v.rect.w + r * 0.5 &&
        y > v.rect.y - r * 0.5 &&
        y < v.rect.y + v.rect.h + r * 0.5
      ) {
        return false;
      }
    }
    // Keep lakes clear
    for (const lake of LAKES) {
      const dx = x - lake.x;
      const dy = y - lake.y;
      if (dx * dx + dy * dy < (lake.r + r + 14) ** 2) return false;
    }
    // Keep walls clear
    for (const wall of WALLS) {
      if (circleIntersectsRect(x, y, r + 10, wall)) return false;
    }
    // Keep starting corridor readable
    if (Math.hypot(x - 620, y - 360) < 58 || Math.hypot(x - 612, y - 268) < 56) return false;
    // Avoid overlapping existing trees too closely
    for (const t of trees) {
      if (Math.hypot(x - t.x, y - t.y) < (t.r + r) * 0.72) return false;
    }
    return true;
  };

  for (let i = 0; i < 340 && trees.length < 74; i++) {
    const x = 36 + rng() * (WORLD_W - 72);
    const y = 36 + rng() * (WORLD_H - 72);
    // Higher density in forest zone (left/center)
    if (x > 890 && rng() < 0.72) continue;
    const kind = kinds[Math.floor(rng() * kinds.length)];
    const r = kind === 'banyan' ? 24 + rng() * 10 : kind === 'palm' ? 16 + rng() * 6 : 18 + rng() * 9;
    if (isClearForTree(x, y, r)) {
      trees.push({ x, y, r, kind, shade: rng(), seed: rng() * Math.PI * 2 });
    }
  }

  // Add a few welcoming sanctuary trees inside enclosure corners
  trees.push(
    { x: 64, y: 206, r: 21, kind: 'banyan', shade: 0.7, seed: 1.1 },
    { x: 62, y: 508, r: 19, kind: 'tamarind', shade: 0.4, seed: 2.3 },
    { x: 184, y: 204, r: 16, kind: 'palm', shade: 0.6, seed: 3.4 },
    { x: 186, y: 512, r: 16, kind: 'palm', shade: 0.5, seed: 4.5 },
  );

  return trees;
})();

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function distanceToRect(x: number, y: number, r: Rect): number {
  const cx = clamp(x, r.x, r.x + r.w);
  const cy = clamp(y, r.y, r.y + r.h);
  return Math.hypot(x - cx, y - cy);
}

export function circleIntersectsRect(cx: number, cy: number, cr: number, r: Rect): boolean {
  const nx = clamp(cx, r.x, r.x + r.w);
  const ny = clamp(cy, r.y, r.y + r.h);
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < cr * cr;
}

export function resolveCircleRect(
  pos: Vec2,
  radius: number,
  rect: Rect,
): { hit: boolean; nx: number; ny: number } {
  const closestX = clamp(pos.x, rect.x, rect.x + rect.w);
  const closestY = clamp(pos.y, rect.y, rect.y + rect.h);
  const dx = pos.x - closestX;
  const dy = pos.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { hit: false, nx: 0, ny: 0 };
  }

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    pos.x = closestX + nx * radius;
    pos.y = closestY + ny * radius;
    return { hit: true, nx, ny };
  }

  // Center is inside rect: push out along shallowest axis
  const left = pos.x - rect.x;
  const right = rect.x + rect.w - pos.x;
  const top = pos.y - rect.y;
  const bottom = rect.y + rect.h - pos.y;
  const m = Math.min(left, right, top, bottom);
  if (m === left) {
    pos.x = rect.x - radius;
    return { hit: true, nx: -1, ny: 0 };
  }
  if (m === right) {
    pos.x = rect.x + rect.w + radius;
    return { hit: true, nx: 1, ny: 0 };
  }
  if (m === top) {
    pos.y = rect.y - radius;
    return { hit: true, nx: 0, ny: -1 };
  }
  pos.y = rect.y + rect.h + radius;
  return { hit: true, nx: 0, ny: 1 };
}

export function resolveCircleLake(
  pos: Vec2,
  radius: number,
  lake: Circle,
): { hit: boolean; nx: number; ny: number } {
  const dx = pos.x - lake.x;
  const dy = pos.y - lake.y;
  const minDist = lake.r + radius;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) return { hit: false, nx: 0, ny: 0 };
  const dist = Math.sqrt(distSq) || 0.001;
  const nx = dx / dist;
  const ny = dy / dist;
  pos.x = lake.x + nx * minDist;
  pos.y = lake.y + ny * minDist;
  return { hit: true, nx, ny };
}

export function isPointBlocked(x: number, y: number, pad = 6): boolean {
  if (x < 24 + pad || x > WORLD_W - 24 - pad || y < 24 + pad || y > WORLD_H - 24 - pad) {
    return true;
  }
  for (const lake of LAKES) {
    if (Math.hypot(x - lake.x, y - lake.y) < lake.r + pad) return true;
  }
  for (const wall of WALLS) {
    if (circleIntersectsRect(x, y, pad, wall)) return true;
  }
  return false;
}

export function isInsideEnclosure(x: number, y: number): boolean {
  return (
    x >= ENCLOSURE_RECT.x + 8 &&
    x <= ENCLOSURE_RECT.x + ENCLOSURE_RECT.w - 6 &&
    y >= ENCLOSURE_RECT.y + 8 &&
    y <= ENCLOSURE_RECT.y + ENCLOSURE_RECT.h - 8
  );
}

export function whichVillage(x: number, y: number): 'north' | 'south' | null {
  if (pointInRect(x, y, NORTH_VILLAGE)) return 'north';
  if (pointInRect(x, y, SOUTH_VILLAGE)) return 'south';
  return null;
}

export function closestVillageDistancePx(x: number, y: number): number {
  return Math.min(distanceToRect(x, y, NORTH_VILLAGE), distanceToRect(x, y, SOUTH_VILLAGE));
}

export function getSectorName(x: number, y: number): string {
  if (isInsideEnclosure(x, y)) return 'the zoo sanctuary';
  if (pointInRect(x, y, NORTH_VILLAGE)) return 'Perungalathur Colony';
  if (pointInRect(x, y, SOUTH_VILLAGE)) return 'Nedunkundram Nagar';
  if (x >= ROAD_RECT.x - 16 && x <= ROAD_RECT.x + ROAD_RECT.w + 16) return 'GST Main Road';
  if (Math.hypot(x - LAKES[0].x, y - LAKES[0].y) < LAKES[0].r + 75) return 'Otteri Lake';
  if (Math.hypot(x - LAKES[1].x, y - LAKES[1].y) < LAKES[1].r + 75) return 'Vandalur Tank';
  if (x < 350 && y > 220 && y < 500) return 'the zoo east gate';
  if (x > 890) return 'the village avenue';
  if (y < 240) return 'the northern scrubland';
  if (y > 490) return 'the southern ridge';
  return 'the central forest';
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(a: number, b: number, t: number): number {
  return a + normalizeAngle(b - a) * clamp(t, 0, 1);
}
