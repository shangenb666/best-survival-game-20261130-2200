// Ashenvale — the world.
//
// One fixed-size valley, 2400 by 1800 pixels, split into four biomes plus a
// central camp clearing. Everything in it — trees, rocks, bushes, the lake,
// the reeds — is placed once from a seed, so the same seed always grows the
// same valley. Nodes carry hit points: chop a tree three times and it falls.

import { makeRng, randInt, randFloat, valueNoise } from './rng.js';

export const WORLD_W = 2400;
export const WORLD_H = 1800;

// Biome ids, used by the renderer for ground colour and by spawns.
export const BIOMES = {
  MEADOW: 'meadow',
  PINEWOOD: 'pinewood',
  CRAGS: 'crags',
  LAKE: 'lake',
  CAMP: 'camp',
};

// Which biome a point belongs to. The camp clearing sits in the middle;
// the lake hugs the east edge; crags cap the north; pinewood fills the
// west; the rest is open meadow.
export function biomeAt(x, y) {
  const dx = x - WORLD_W / 2;
  const dy = y - WORLD_H / 2;
  if (Math.sqrt(dx * dx + dy * dy) < 190) return BIOMES.CAMP;
  if (x > WORLD_W - 430 && y > 320 && y < WORLD_H - 320) return BIOMES.LAKE;
  if (y < 330) return BIOMES.CRAGS;
  if (x < 560) return BIOMES.PINEWOOD;
  return BIOMES.MEADOW;
}

export class World {
  constructor(seed) {
    this.seed = seed;
    this.rng = makeRng(seed);
    this.nodes = [];
    this.structures = [];
    this.time = 0.12; // day fraction: 0 = dawn, 0.5 = noon, 0.75 = dusk
    this.day = 1;
    this.weather = 'clear'; // clear | rain | storm
    this.weatherT = 0;
    this.weatherDur = 60;
    this.rainDrops = [];
    this.buildNodes();
    this.placeCamp();
  }

  // Scatter resource nodes per biome, keeping the camp clearing clear.
  buildNodes() {
    const rng = this.rng;
    const add = (kind, x, y) => {
      if (biomeAt(x, y) === BIOMES.CAMP) return;
      const hp = { tree: 3, pine: 3, rock: 3, bush: 1, mushroom: 1, reed: 1, flint: 2, herb: 1 }[kind] || 1;
      this.nodes.push({ id: this.nodes.length, kind, x, y, hp, maxHp: hp, sway: rng() * Math.PI * 2, size: randFloat(rng, 0.85, 1.25) });
    };
    // Pinewood: dense pines.
    for (let i = 0; i < 64; i++) add('pine', randFloat(rng, 60, 560), randFloat(rng, 60, WORLD_H - 60));
    for (let i = 0; i < 26; i++) add('tree', randFloat(rng, 60, WORLD_W - 60), randFloat(rng, 60, WORLD_H - 60));
    // Crags: rocks and flint.
    for (let i = 0; i < 40; i++) add('rock', randFloat(rng, 80, WORLD_W - 80), randFloat(rng, 60, 340));
    for (let i = 0; i < 16; i++) add('flint', randFloat(rng, 80, WORLD_W - 80), randFloat(rng, 60, 360));
    for (let i = 0; i < 10; i++) add('rock', randFloat(rng, 80, WORLD_W - 80), randFloat(rng, 400, WORLD_H - 80));
    // Meadow: berry bushes and mushrooms.
    for (let i = 0; i < 30; i++) add('bush', randFloat(rng, 600, WORLD_W - 480), randFloat(rng, 420, WORLD_H - 80));
    for (let i = 0; i < 22; i++) add('mushroom', randFloat(rng, 80, 560), randFloat(rng, 380, WORLD_H - 80));
    for (let i = 0; i < 12; i++) add('mushroom', randFloat(rng, 600, WORLD_W - 480), randFloat(rng, 420, WORLD_H - 80));
    // Lakeshore reeds.
    for (let i = 0; i < 26; i++) add('reed', randFloat(rng, WORLD_W - 470, WORLD_W - 60), randFloat(rng, 340, WORLD_H - 340));
    // A few herbs everywhere.
    for (let i = 0; i < 14; i++) add('herb', randFloat(rng, 80, WORLD_W - 480), randFloat(rng, 380, WORLD_H - 80));
  }

  // The camp the player starts at: an unlit fire pit and a ruined shelter
  // frame the player can rebuild around.
  placeCamp() {
    const cx = WORLD_W / 2;
    const cy = WORLD_H / 2;
    this.camp = { x: cx, y: cy };
    this.structures.push({ kind: 'firepit', x: cx, y: cy + 40, lit: false, built: true });
    this.structures.push({ kind: 'ruin', x: cx - 120, y: cy - 60, built: true });
  }

  // Nearest live node of any kind within reach of (x, y).
  nearestNode(x, y, reach) {
    let best = null;
    let bestD = reach;
    for (const n of this.nodes) {
      if (n.hp <= 0) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  // Nearest structure within reach.
  nearestStructure(x, y, reach) {
    let best = null;
    let bestD = reach;
    for (const s of this.structures) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  // Is (x, y) inside the lake water?
  inLake(x, y) {
    return x > WORLD_W - 430 && y > 320 && y < WORLD_H - 320 && x < WORLD_W - 40;
  }

  // Is (x, y) close enough to the shore to fish from?
  nearShore(x, y) {
    return x > WORLD_W - 520 && x < WORLD_W - 380 && y > 300 && y < WORLD_H - 300;
  }

  // Is the point blocked by a solid node or structure? Trees and rocks
  // block movement; bushes and mushrooms do not.
  blocked(x, y) {
    for (const n of this.nodes) {
      if (n.hp <= 0) continue;
      if (n.kind === 'tree' || n.kind === 'pine' || n.kind === 'rock' || n.kind === 'flint') {
        if (Math.hypot(n.x - x, n.y - y) < 26 * n.size) return true;
      }
    }
    for (const s of this.structures) {
      if (s.kind === 'wall_wood' || s.kind === 'wall_stone' || s.kind === 'shelter') {
        if (Math.hypot(s.x - x, s.y - y) < 30) return true;
      }
    }
    return false;
  }

  // Day fraction helpers. A full day lasts DAY_LENGTH seconds of play.
  isNight() {
    return this.time >= 0.68 && this.time < 0.97;
  }

  isDusk() {
    return this.time >= 0.58 && this.time < 0.68;
  }

  isDawn() {
    return this.time >= 0.97 || this.time < 0.06;
  }

  // 0 = pitch dark, 1 = full daylight.
  daylight() {
    const t = this.time;
    if (t < 0.06) return 0.25 + (t / 0.06) * 0.75;
    if (t < 0.55) return 1;
    if (t < 0.68) return 1 - ((t - 0.55) / 0.13) * 0.85;
    if (t < 0.97) return 0.15;
    return 0.15 + ((t - 0.97) / 0.03) * 0.1;
  }

  timeLabel() {
    const t = this.time;
    if (t < 0.06) return 'Dawn';
    if (t < 0.55) return 'Day';
    if (t < 0.68) return 'Dusk';
    if (t < 0.97) return 'Night';
    return 'Dawn';
  }

  // Advance the clock and weather. Returns an event the game should react
  // to: 'dusk', 'night' or 'dawn' (each fired once per day). The divisor
  // 180 is the day length in seconds; keep it in step with DAY_LENGTH in
  // main.js.
  tick(dt, rng) {
    const prev = this.time;
    this.time += dt / 180; // DAY_LENGTH = 180 seconds
    let event = null;
    if (this.time >= 1) {
      this.time -= 1;
      this.day += 1;
      event = 'dawn';
    }
    if (prev < 0.58 && this.time >= 0.58) event = 'dusk';
    if (prev < 0.68 && this.time >= 0.68) event = 'night';
    if (prev < 0.97 && this.time >= 0.97) event = 'dawn';

    this.weatherT += dt;
    if (this.weatherT > this.weatherDur) {
      this.weatherT = 0;
      this.weatherDur = randInt(rng, 45, 120);
      const roll = rng();
      this.weather = roll < 0.62 ? 'clear' : roll < 0.88 ? 'rain' : 'storm';
      if (this.weather !== 'clear') {
        this.rainDrops = [];
        for (let i = 0; i < 90; i++) {
          this.rainDrops.push({ x: rng(), y: rng(), s: 0.6 + rng() * 0.8 });
        }
      }
    }
    if (this.weather !== 'clear') {
      for (const d of this.rainDrops) {
        d.y += dt * d.s * 1.4;
        d.x -= dt * 0.08;
        if (d.y > 1) { d.y = -0.05; d.x = rng(); }
      }
    }
    return event;
  }

  // Ground colour variation for a tile, so the ground is not flat.
  groundShade(x, y) {
    return valueNoise(x / 220, y / 220, this.seed);
  }
}
