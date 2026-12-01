// Ashenvale — rendering.
//
// Everything on screen is drawn with the canvas 2D API from plain shapes:
// no image assets, no fonts to fetch, nothing over the network. The world
// is drawn in layers — ground, water, structures, nodes, creatures, player,
// particles — then a night overlay with pools of light cut out around
// fires, torches and the player, then the HUD.

import { WORLD_W, WORLD_H, biomeAt, BIOMES } from './world.js';
import { WOLF } from './entities.js';
import { ITEMS } from './craft.js';

const GROUND = {
  meadow: ['#6da24a', '#659947', '#74aa50', '#5f9044'],
  pinewood: ['#4d7a3d', '#477239', '#548441', '#426e36'],
  crags: ['#8a8578', '#817c6f', '#938d7f', '#7a756a'],
  lake: ['#3f7d9e', '#3a7594', '#4488a9', '#37708c'],
  camp: ['#a98d5f', '#a1855a', '#b09468', '#9a8257'],
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camX = 0;
    this.camY = 0;
    this.particles = [];
    this.floaters = []; // floating "+2 Wood" texts
    // Offscreen canvas for the night darkness: holes are punched in this
    // layer alone, so the light never erases the world underneath it.
    this.nightCanvas = document.createElement('canvas');
    this.nightCanvas.width = canvas.width;
    this.nightCanvas.height = canvas.height;
    this.nightCtx = this.nightCanvas.getContext('2d');
  }

  // Centre the camera on the player, clamped to the world edges.
  follow(player) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.camX = Math.max(0, Math.min(WORLD_W - w, player.x - w / 2));
    this.camY = Math.max(0, Math.min(WORLD_H - h, player.y - h / 2));
  }

  burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (speed || 90) * (0.4 + Math.random() * 0.8);
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.5 + Math.random() * 0.4, max: 0.9, color, size: 2 + Math.random() * 3 });
    }
  }

  floater(x, y, text, color) {
    this.floaters.push({ x, y, text, color: color || '#fff', life: 1.2 });
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 160 * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const f of this.floaters) {
      f.y -= 34 * dt;
      f.life -= dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }

  // ---- world ----

  drawGround(world, time) {
    const ctx = this.ctx;
    const tile = 120;
    const x0 = Math.max(0, Math.floor(this.camX / tile) * tile);
    const y0 = Math.max(0, Math.floor(this.camY / tile) * tile);
    const x1 = Math.min(WORLD_W, this.camX + this.canvas.width + tile);
    const y1 = Math.min(WORLD_H, this.camY + this.canvas.height + tile);
    for (let y = y0; y < y1; y += tile) {
      for (let x = x0; x < x1; x += tile) {
        const biome = biomeAt(x + tile / 2, y + tile / 2);
        const shade = world.groundShade(x, y);
        const palette = GROUND[biome];
        const idx = Math.min(palette.length - 1, Math.floor(shade * palette.length));
        ctx.fillStyle = palette[idx];
        ctx.fillRect(x - this.camX, y - this.camY, tile + 1, tile + 1);
        // Speckles: grass tufts on meadow, pebbles on crags.
        if (biome === BIOMES.MEADOW || biome === BIOMES.PINEWOOD) {
          ctx.fillStyle = 'rgba(0,0,0,0.12)';
          const sx = x + ((shade * 977) % 100);
          const sy = y + ((shade * 571) % 100);
          ctx.fillRect(sx - this.camX, sy - this.camY, 3, 8);
          ctx.fillRect(sx + 12 - this.camX, sy + 6 - this.camY, 3, 7);
        }
      }
    }
    // Lake shimmer.
    if (this.camX + this.canvas.width > WORLD_W - 430) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      const lx = WORLD_W - 430 - this.camX;
      for (let i = 0; i < 6; i++) {
        const wy = 360 + ((time * 30 + i * 173) % (WORLD_H - 700));
        ctx.fillRect(lx + 20 + (i % 3) * 90, wy - this.camY, 70, 3);
      }
    }
  }

  drawStructures(world, time) {
    const ctx = this.ctx;
    for (const s of world.structures) {
      const sx = s.x - this.camX;
      const sy = s.y - this.camY;
      if (sx < -80 || sy < -80 || sx > this.canvas.width + 80 || sy > this.canvas.height + 80) continue;
      if (s.kind === 'firepit' || s.kind === 'campfire') {
        this.drawFirePit(sx, sy, s.lit, time);
      } else if (s.kind === 'ruin') {
        ctx.fillStyle = '#7a6a4d';
        ctx.fillRect(sx - 34, sy - 8, 68, 10);
        ctx.fillRect(sx - 34, sy - 8, 8, 34);
        ctx.fillRect(sx + 26, sy - 8, 8, 34);
        ctx.fillStyle = '#5d4f38';
        ctx.font = '11px sans-serif';
        ctx.fillText('old shelter frame', sx - 34, sy + 44);
      } else if (s.kind === 'shelter') {
        ctx.fillStyle = '#8a6b45';
        ctx.beginPath();
        ctx.moveTo(sx - 46, sy + 16);
        ctx.lineTo(sx, sy - 34);
        ctx.lineTo(sx + 46, sy + 16);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#6d5335';
        ctx.fillRect(sx - 46, sy + 16, 92, 8);
        ctx.fillStyle = '#4a3823';
        ctx.fillRect(sx - 10, sy - 2, 20, 18);
      } else if (s.kind === 'bedroll') {
        ctx.fillStyle = '#7a4a3a';
        ctx.beginPath();
        ctx.ellipse(sx, sy, 26, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#c9b18a';
        ctx.beginPath();
        ctx.ellipse(sx - 14, sy - 2, 9, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.kind === 'wall_wood' || s.kind === 'wall_stone') {
        ctx.fillStyle = s.kind === 'wall_wood' ? '#8a6b45' : '#8d8d8d';
        ctx.fillRect(sx - 26, sy - 20, 52, 40);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(sx - 26, sy - 4, 52, 3);
        ctx.fillRect(sx - 26, sy + 12, 52, 3);
      } else if (s.kind === 'trap') {
        ctx.strokeStyle = '#c9a86a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx, sy, 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx - 16, sy);
        ctx.lineTo(sx + 16, sy);
        ctx.moveTo(sx, sy - 16);
        ctx.lineTo(sx, sy + 16);
        ctx.stroke();
        if (s.caught) {
          ctx.font = '18px sans-serif';
          ctx.fillText('🐇', sx - 9, sy + 6);
        }
      } else if (s.kind === 'lantern_post') {
        ctx.fillStyle = '#5d4f38';
        ctx.fillRect(sx - 3, sy - 30, 6, 34);
        ctx.fillStyle = '#ffd977';
        ctx.beginPath();
        ctx.arc(sx, sy - 34, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawFirePit(sx, sy, lit, time) {
    const ctx = this.ctx;
    // Stone ring.
    ctx.fillStyle = '#7d7d7d';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(a) * 22, sy + Math.sin(a) * 14, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#3a2c1c';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 16, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    if (lit) {
      const flick = 1 + Math.sin(time * 9) * 0.12 + Math.sin(time * 23) * 0.06;
      ctx.fillStyle = '#ff9d2e';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 30 * flick);
      ctx.quadraticCurveTo(sx + 13, sy - 8, sx, sy + 2);
      ctx.quadraticCurveTo(sx - 13, sy - 8, sx, sy - 30 * flick);
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 18 * flick);
      ctx.quadraticCurveTo(sx + 7, sy - 4, sx, sy + 2);
      ctx.quadraticCurveTo(sx - 7, sy - 4, sx, sy - 18 * flick);
      ctx.fill();
      // Logs.
      ctx.strokeStyle = '#5d3a1a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx - 12, sy + 4);
      ctx.lineTo(sx + 12, sy - 4);
      ctx.moveTo(sx + 12, sy + 4);
      ctx.lineTo(sx - 12, sy - 4);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#5d3a1a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx - 12, sy + 4);
      ctx.lineTo(sx + 12, sy - 4);
      ctx.moveTo(sx + 12, sy + 4);
      ctx.lineTo(sx - 12, sy - 4);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '11px sans-serif';
      ctx.fillText('unlit fire pit — craft a campfire', sx - 78, sy + 34);
    }
  }

  drawNode(n, time) {
    const ctx = this.ctx;
    const sx = n.x - this.camX;
    const sy = n.y - this.camY;
    if (sx < -90 || sy < -90 || sx > this.canvas.width + 90 || sy > this.canvas.height + 90) return;
    const sway = Math.sin(time * 1.4 + n.sway) * 2;
    const s = n.size;
    const hpFrac = n.hp / n.maxHp;
    if (n.kind === 'pine' || n.kind === 'tree') {
      // Trunk.
      ctx.fillStyle = '#6b4a2b';
      ctx.fillRect(sx - 4 * s, sy - 6, 8 * s, 22);
      // Canopy: stacked triangles for pine, round blobs for oak.
      if (n.kind === 'pine') {
        ctx.fillStyle = '#2f6b2f';
        for (let i = 0; i < 3; i++) {
          const w = (30 - i * 7) * s;
          const yTop = sy - 14 - i * 20 * s;
          ctx.beginPath();
          ctx.moveTo(sx - w / 2, yTop + 20 * s);
          ctx.lineTo(sx, yTop);
          ctx.lineTo(sx + w / 2, yTop + 20 * s);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        ctx.fillStyle = '#3f7d33';
        ctx.beginPath();
        ctx.arc(sx - 12 * s, sy - 22 * s, 14 * s, 0, Math.PI * 2);
        ctx.arc(sx + 12 * s, sy - 22 * s, 14 * s, 0, Math.PI * 2);
        ctx.arc(sx, sy - 34 * s, 16 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#c96a2e';
        ctx.beginPath();
        ctx.arc(sx - 10 * s, sy - 26 * s, 3, 0, Math.PI * 2);
        ctx.arc(sx + 8 * s, sy - 30 * s, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (n.kind === 'rock' || n.kind === 'flint') {
      ctx.fillStyle = n.kind === 'flint' ? '#5a5a66' : '#8d8d8d';
      ctx.beginPath();
      ctx.moveTo(sx - 20 * s, sy + 8);
      ctx.lineTo(sx - 12 * s, sy - 16 * s);
      ctx.lineTo(sx + 8 * s, sy - 20 * s);
      ctx.lineTo(sx + 20 * s, sy + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.moveTo(sx - 12 * s, sy - 16 * s);
      ctx.lineTo(sx + 8 * s, sy - 20 * s);
      ctx.lineTo(sx + 2 * s, sy - 6 * s);
      ctx.closePath();
      ctx.fill();
      if (n.kind === 'flint') {
        ctx.fillStyle = '#d8d8e0';
        ctx.beginPath();
        ctx.moveTo(sx - 4, sy - 12);
        ctx.lineTo(sx + 8, sy - 8);
        ctx.lineTo(sx + 2, sy + 2);
        ctx.closePath();
        ctx.fill();
      }
    } else if (n.kind === 'bush') {
      ctx.fillStyle = '#2e6b2a';
      ctx.beginPath();
      ctx.arc(sx - 10 * s, sy - 4, 11 * s, 0, Math.PI * 2);
      ctx.arc(sx + 10 * s, sy - 4, 11 * s, 0, Math.PI * 2);
      ctx.arc(sx, sy - 12 * s, 12 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5a7fd6';
      for (let i = 0; i < 5; i++) {
        const a = n.sway + i * 1.3;
        ctx.beginPath();
        ctx.arc(sx + Math.cos(a) * 11 * s, sy - 8 + Math.sin(a) * 7 * s, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (n.kind === 'mushroom') {
      ctx.fillStyle = '#e8dcc0';
      ctx.fillRect(sx - 2, sy - 8, 4, 10);
      ctx.fillStyle = '#c94f3d';
      ctx.beginPath();
      ctx.arc(sx, sy - 8, 9 * s, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(sx - 3, sy - 13, 1.8, 0, Math.PI * 2);
      ctx.arc(sx + 4, sy - 11, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (n.kind === 'reed') {
      ctx.strokeStyle = '#7da05a';
      ctx.lineWidth = 3;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(sx + i * 8, sy + 6);
        ctx.quadraticCurveTo(sx + i * 8 + sway, sy - 12, sx + i * 8 + sway * 1.6, sy - 26);
        ctx.stroke();
      }
    } else if (n.kind === 'herb') {
      ctx.fillStyle = '#4d8a4d';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + n.sway;
        ctx.beginPath();
        ctx.ellipse(sx + Math.cos(a) * 8, sy + Math.sin(a) * 5, 6, 2.4, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#b06ab0';
      ctx.beginPath();
      ctx.arc(sx, sy - 4, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Damage cracks / remaining hits.
    if (hpFrac < 1 && n.maxHp > 1) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(sx - 14, sy + 18, 28, 5);
      ctx.fillStyle = '#ffb13e';
      ctx.fillRect(sx - 14, sy + 18, 28 * hpFrac, 5);
    }
  }

  // ---- creatures ----

  drawWolf(w, time) {
    const ctx = this.ctx;
    const sx = w.x - this.camX;
    const sy = w.y - this.camY;
    if (sx < -80 || sy < -80 || sx > this.canvas.width + 80 || sy > this.canvas.height + 80) return;
    const bob = Math.sin(time * 8 + w.x) * 2;
    const grey = w.alpha ? '#3d3d4a' : '#5a5a66';
    const dark = w.alpha ? '#2c2c38' : '#43434e';
    ctx.fillStyle = w.hurtT > 0 ? '#c94f3d' : grey;
    // Body, low and long.
    ctx.beginPath();
    ctx.ellipse(sx, sy + bob * 0.4, 26, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head.
    const hx = sx + w.dir * 24;
    ctx.beginPath();
    ctx.arc(hx, sy - 6 + bob * 0.4, 11, 0, Math.PI * 2);
    ctx.fill();
    // Ears.
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(hx - 6, sy - 14);
    ctx.lineTo(hx - 3, sy - 22);
    ctx.lineTo(hx, sy - 13);
    ctx.moveTo(hx + 4, sy - 14);
    ctx.lineTo(hx + 8, sy - 22);
    ctx.lineTo(hx + 10, sy - 12);
    ctx.fill();
    // Snout + glowing eyes.
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(hx + w.dir * 10, sy - 4 + bob * 0.4, 7, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = w.state === WOLF.CHASE || w.state === WOLF.ATTACK ? '#ff5a3c' : '#ffd23e';
    ctx.beginPath();
    ctx.arc(hx + w.dir * 3, sy - 9 + bob * 0.4, 2.4, 0, Math.PI * 2);
    ctx.arc(hx + w.dir * 8, sy - 9 + bob * 0.4, 2.4, 0, Math.PI * 2);
    ctx.fill();
    // Tail.
    ctx.strokeStyle = dark;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sx - w.dir * 24, sy);
    ctx.quadraticCurveTo(sx - w.dir * 36, sy - 8, sx - w.dir * 40, sy + 2);
    ctx.stroke();
    // Legs.
    ctx.strokeStyle = dark;
    ctx.lineWidth = 4;
    const run = w.state === WOLF.CHASE ? Math.sin(time * 16) * 5 : 0;
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy + 8);
    ctx.lineTo(sx - 12 + run, sy + 18);
    ctx.moveTo(sx + 12, sy + 8);
    ctx.lineTo(sx + 12 - run, sy + 18);
    ctx.stroke();
    // Alpha marker + hp bar.
    if (w.alpha) {
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('DIRE WOLF', sx - 28, sy - 30);
    }
    if (w.hp < w.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(sx - 20, sy - 26, 40, 5);
      ctx.fillStyle = '#e05252';
      ctx.fillRect(sx - 20, sy - 26, 40 * (w.hp / w.maxHp), 5);
    }
    // State label so the AI reads on screen.
    if (w.state === WOLF.STALK) {
      ctx.fillStyle = 'rgba(255,210,62,0.9)';
      ctx.font = '10px sans-serif';
      ctx.fillText('stalking…', sx - 20, sy + 30);
    } else if (w.state === WOLF.CHASE) {
      ctx.fillStyle = 'rgba(255,90,60,0.95)';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('CHASING!', sx - 24, sy + 30);
    }
  }

  drawRabbit(r, time) {
    const ctx = this.ctx;
    const sx = r.x - this.camX;
    const sy = r.y - this.camY;
    if (sx < -60 || sy < -60 || sx > this.canvas.width + 60 || sy > this.canvas.height + 60) return;
    const hop = r.state === 'flee' ? Math.abs(Math.sin(r.hopT * 10)) * 8 : Math.sin(time * 2 + r.x) * 1.5;
    ctx.fillStyle = '#c9b8a3';
    ctx.beginPath();
    ctx.ellipse(sx, sy - hop, 13, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sx + r.dir * 10, sy - 6 - hop, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c9b8a3';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx + r.dir * 8, sy - 12 - hop);
    ctx.lineTo(sx + r.dir * 10, sy - 24 - hop);
    ctx.moveTo(sx + r.dir * 12, sy - 12 - hop);
    ctx.lineTo(sx + r.dir * 14, sy - 24 - hop);
    ctx.stroke();
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath();
    ctx.arc(sx + r.dir * 12, sy - 7 - hop, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPlayer(p, game, time) {
    const ctx = this.ctx;
    const sx = p.x - this.camX;
    const sy = p.y - this.camY;
    const walking = p.moving ? Math.sin(time * 12) * 4 : 0;
    const rolling = p.rollT > 0;
    ctx.save();
    if (rolling) ctx.translate(sx, sy - 6);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 16, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Legs.
    ctx.strokeStyle = '#4a3823';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(sx - 5, sy + 2);
    ctx.lineTo(sx - 5 + walking, sy + 16);
    ctx.moveTo(sx + 5, sy + 2);
    ctx.lineTo(sx + 5 - walking, sy + 16);
    ctx.stroke();
    // Cloak body (ember-red).
    ctx.fillStyle = p.hurtT > 0 ? '#e05252' : '#a03a28';
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy + 4);
    ctx.lineTo(sx - 9, sy - 14);
    ctx.lineTo(sx + 9, sy - 14);
    ctx.lineTo(sx + 12, sy + 4);
    ctx.closePath();
    ctx.fill();
    // Belt + ember pouch.
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(sx - 9, sy - 2, 18, 3);
    // Head + hair.
    ctx.fillStyle = '#e8b98a';
    ctx.beginPath();
    ctx.arc(sx, sy - 22, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5a3a1a';
    ctx.beginPath();
    ctx.arc(sx, sy - 24, 9, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(sx - 9, sy - 26, 4, 10);
    // Eyes.
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath();
    ctx.arc(sx + p.dir * 3, sy - 22, 1.5, 0, Math.PI * 2);
    ctx.fill();
    // Tool in hand + swing arc.
    const tool = p.selectedTool;
    const swing = p.swingT > 0 ? Math.sin((1 - p.swingT / 0.35) * Math.PI) * 50 : 0;
    ctx.save();
    ctx.translate(sx + p.dir * 12, sy - 6);
    ctx.rotate(p.dir * (0.5 + swing * 0.02));
    if (tool === 'axe') {
      ctx.strokeStyle = '#6b4a2b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(p.dir * 6, -20);
      ctx.stroke();
      ctx.fillStyle = '#b8bcc4';
      ctx.beginPath();
      ctx.moveTo(p.dir * 6, -20);
      ctx.lineTo(p.dir * 16, -16);
      ctx.lineTo(p.dir * 6, -10);
      ctx.closePath();
      ctx.fill();
    } else if (tool === 'spear') {
      ctx.strokeStyle = '#8a6b45';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-p.dir * 10, 10);
      ctx.lineTo(p.dir * 22, -18);
      ctx.stroke();
      ctx.fillStyle = '#d8d8e0';
      ctx.beginPath();
      ctx.moveTo(p.dir * 22, -18);
      ctx.lineTo(p.dir * 30, -24);
      ctx.lineTo(p.dir * 24, -12);
      ctx.closePath();
      ctx.fill();
    } else if (tool === 'bow') {
      ctx.strokeStyle = '#6b4a2b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.dir * 8, -8, 14, -1.2, 1.2);
      ctx.stroke();
    } else if (tool === 'rod') {
      ctx.strokeStyle = '#8a6b45';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(p.dir * 20, -24);
      ctx.stroke();
    } else if (tool === 'torch') {
      ctx.strokeStyle = '#6b4a2b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(p.dir * 4, -16);
      ctx.stroke();
      ctx.fillStyle = '#ff9d2e';
      ctx.beginPath();
      ctx.arc(p.dir * 5, -20, 5 + Math.sin(time * 11) * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Swing arc flash.
    if (p.swingT > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sx, sy - 6, 34, p.dir > 0 ? -1.2 : Math.PI - 1.2, p.dir > 0 ? 0.6 : Math.PI + 0.6);
      ctx.stroke();
    }
    ctx.restore();
    // Name tag.
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Rowan', sx, sy - 40);
    ctx.textAlign = 'left';
    // Hurt vignette flash.
    if (p.hurtT > 0) {
      ctx.fillStyle = `rgba(200,40,30,${p.hurtT * 0.35})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  // ---- particles, weather, night ----

  drawParticles() {
    const ctx = this.ctx;
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - this.camX - p.size / 2, p.y - this.camY - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.min(1, f.life);
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x - this.camX, f.y - this.camY);
      ctx.textAlign = 'left';
    }
    ctx.globalAlpha = 1;
  }

  drawWeather(world) {
    if (world.weather === 'clear') return;
    const ctx = this.ctx;
    ctx.strokeStyle = world.weather === 'storm' ? 'rgba(180,200,230,0.55)' : 'rgba(170,190,220,0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const d of world.rainDrops) {
      const x = d.x * this.canvas.width;
      const y = d.y * this.canvas.height;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 14 * d.s);
    }
    ctx.stroke();
    if (world.weather === 'storm') {
      ctx.fillStyle = 'rgba(40,50,80,0.12)';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  // Night darkness with light pools cut around fires, torches, lanterns.
  // The darkness lives on its own layer: holes are punched in the dark
  // only, and the layer is composited over the world, so the player, the
  // fire and the wolves stay fully visible inside their own light.
  drawNight(world, game, time) {
    const light = world.daylight();
    if (light > 0.92) return;
    const ctx = this.ctx;
    const nctx = this.nightCtx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const alpha = (1 - light) * 0.82;
    nctx.clearRect(0, 0, w, h);
    nctx.fillStyle = `rgba(8,12,34,${alpha})`;
    nctx.fillRect(0, 0, w, h);
    const holes = [];
    const px = game.player.x - this.camX;
    const py = game.player.y - this.camY;
    holes.push([px, py, 150 + light * 60]);
    for (const s of world.structures) {
      if ((s.kind === 'campfire' || s.kind === 'firepit') && s.lit) {
        holes.push([s.x - this.camX, s.y - this.camY, 210 + Math.sin(time * 7) * 12]);
      }
      if (s.kind === 'lantern_post') holes.push([s.x - this.camX, s.y - this.camY, 130]);
    }
    if (game.player.selectedTool === 'torch' || game.player.has('torch', 1)) {
      holes.push([px, py, 190]);
    }
    nctx.save();
    nctx.globalCompositeOperation = 'destination-out';
    for (const [hx, hy, hr] of holes) {
      const g = nctx.createRadialGradient(hx, hy, 10, hx, hy, hr);
      g.addColorStop(0, 'rgba(0,0,0,0.95)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      nctx.fillStyle = g;
      nctx.beginPath();
      nctx.arc(hx, hy, hr, 0, Math.PI * 2);
      nctx.fill();
    }
    nctx.restore();
    ctx.drawImage(this.nightCanvas, 0, 0);
    // Warm glow over the holes.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [hx, hy, hr] of holes.slice(1)) {
      const g = ctx.createRadialGradient(hx, hy, 10, hx, hy, hr);
      g.addColorStop(0, 'rgba(255,170,60,0.14)');
      g.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(hx, hy, hr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- HUD ----

  bar(x, y, w, h, frac, fill, label) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, Math.max(0, w * frac), h);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(label, x + 6, y + h - 4);
  }

  drawHUD(game) {
    const ctx = this.ctx;
    const p = game.player;
    const w = this.canvas.width;
    // Top-left stat bars.
    this.bar(14, 14, 220, 16, p.hp / p.maxHp, '#d94f3d', `❤ ${Math.ceil(p.hp)}`);
    this.bar(14, 36, 220, 14, p.hunger / 100, '#e8a13c', `🍗 Hunger ${Math.ceil(p.hunger)}`);
    this.bar(14, 54, 220, 14, p.thirst / 100, '#4f9fd8', `💧 Thirst ${Math.ceil(p.thirst)}`);
    this.bar(14, 72, 220, 14, p.stamina / 100, '#7ec850', `⚡ Stamina ${Math.ceil(p.stamina)}`);
    this.bar(14, 90, 220, 14, p.warmth / 100, '#e06a8a', `🔥 Warmth ${Math.ceil(p.warmth)}`);
    // Day / time dial, top centre.
    const cx = w / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.arc(cx, 34, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, 34, 30, -Math.PI / 2, -Math.PI / 2 + game.world.time * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = game.world.isNight() ? '#9db8e8' : '#ffd23e';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(-Math.PI / 2 + game.world.time * Math.PI * 2) * 30, 34 + Math.sin(-Math.PI / 2 + game.world.time * Math.PI * 2) * 30, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Day ${game.world.day} — ${game.world.timeLabel()}`, cx, 78);
    ctx.fillText(game.world.weather === 'clear' ? '☀ Clear' : game.world.weather === 'rain' ? '🌧 Rain' : '⛈ Storm', cx, 94);
    ctx.textAlign = 'left';
    // Goals progress, top right under the buttons.
    const done = game.goalsDone.size;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(w - 210, 14, 196, 22);
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`✓ Goals ${done}/12   ★ ${game.achievementsDone.size}/12`, w - 200, 30);
    // Hotbar, bottom centre.
    const hb = p.hotbar;
    const bw = 54;
    const bx = w / 2 - (hb.length * (bw + 6)) / 2;
    const by = this.canvas.height - 66;
    hb.forEach((tool, i) => {
      const x = bx + i * (bw + 6);
      ctx.fillStyle = i === p.selected ? 'rgba(255,210,62,0.85)' : 'rgba(0,0,0,0.6)';
      ctx.fillRect(x, by, bw, 48);
      ctx.fillStyle = '#fff';
      ctx.font = '20px sans-serif';
      ctx.textAlign = 'center';
      const glyph = { axe: '🪓', spear: '🔱', bow: '🏹', rod: '🎣', stew: '🍲', roast: '🍖', bandage: '🩹', torch: '🔥', lantern: '🏮', hands: '✋' }[tool] || '❓';
      ctx.fillText(glyph, x + bw / 2, by + 26);
      ctx.font = '10px sans-serif';
      const count = tool === 'stew' || tool === 'roast' || tool === 'bandage' ? (p.inv[tool] || 0) : '';
      ctx.fillText(`${i + 1} ${tool}${count !== '' ? ' ×' + count : ''}`, x + bw / 2, by + 42);
      ctx.textAlign = 'left';
    });
    // Inventory strip, bottom left: counts of gathered resources.
    const res = ['wood', 'stone', 'flint', 'fibre', 'berry', 'mushroom', 'fish', 'meat', 'hide', 'herb'];
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(14, this.canvas.height - 66, 250, 48);
    ctx.font = '13px sans-serif';
    res.forEach((r, i) => {
      const col = i % 5;
      const row = Math.floor(i / 5);
      ctx.fillStyle = '#fff';
      ctx.fillText(`${ITEMS[r].icon} ${p.inv[r] || 0}`, 22 + col * 48, this.canvas.height - 44 + row * 20);
    });
    // Controls hint, bottom right.
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(w - 250, this.canvas.height - 40, 236, 26);
    ctx.fillStyle = '#ddd';
    ctx.font = '11px sans-serif';
    ctx.fillText('WASD move · Click gather/fight · E use · C craft · I bag · P pause', w - 242, this.canvas.height - 22);
    this.drawMinimap(game);
  }

  drawMinimap(game) {
    const ctx = this.ctx;
    const mw = 150;
    const mh = 112;
    const x0 = this.canvas.width - mw - 14;
    const y0 = 110;
    const sx = mw / WORLD_W;
    const sy = mh / WORLD_H;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x0 - 3, y0 - 3, mw + 6, mh + 6);
    // Biomes as flat colours.
    ctx.fillStyle = '#6da24a';
    ctx.fillRect(x0, y0, mw, mh);
    ctx.fillStyle = '#4d7a3d';
    ctx.fillRect(x0, y0, 560 * sx, mh);
    ctx.fillStyle = '#8a8578';
    ctx.fillRect(x0, y0, mw, 330 * sy);
    ctx.fillStyle = '#3f7d9e';
    ctx.fillRect(x0 + (WORLD_W - 430) * sx, y0 + 320 * sy, 430 * sx, (WORLD_H - 640) * sy);
    ctx.fillStyle = '#a98d5f';
    ctx.beginPath();
    ctx.arc(x0 + (WORLD_W / 2) * sx, y0 + (WORLD_H / 2) * sy, 12, 0, Math.PI * 2);
    ctx.fill();
    // Fires.
    for (const s of game.world.structures) {
      if ((s.kind === 'campfire' || s.kind === 'firepit') && s.lit) {
        ctx.fillStyle = '#ff9d2e';
        ctx.beginPath();
        ctx.arc(x0 + s.x * sx, y0 + s.y * sy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Wolves as red dots, player as white.
    for (const w of game.wolves) {
      ctx.fillStyle = '#ff4a3c';
      ctx.beginPath();
      ctx.arc(x0 + w.x * sx, y0 + w.y * sy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x0 + game.player.x * sx, y0 + game.player.y * sy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(x0 + this.camX * sx, y0 + this.camY * sy, this.canvas.width * sx, this.canvas.height * sy);
    ctx.fillStyle = '#fff';
    ctx.font = '10px sans-serif';
    ctx.fillText('MAP — red dots are wolves', x0, y0 + mh + 14);
  }

  // Full frame: ground, structures, nodes (sorted by y), creatures, player,
  // particles, weather, night, HUD.
  draw(game, time) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawGround(game.world, time);
    this.drawStructures(game.world, time);
    const drawables = [];
    for (const n of game.world.nodes) if (n.hp > 0) drawables.push({ y: n.y, f: () => this.drawNode(n, time) });
    for (const r of game.rabbits) drawables.push({ y: r.y, f: () => this.drawRabbit(r, time) });
    for (const w of game.wolves) drawables.push({ y: w.y, f: () => this.drawWolf(w, time) });
    drawables.push({ y: game.player.y, f: () => this.drawPlayer(game.player, game, time) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.f();
    this.drawParticles();
    this.drawWeather(game.world);
    this.drawNight(game.world, game, time);
    if (!game.hideHUD) this.drawHUD(game);
  }
}
