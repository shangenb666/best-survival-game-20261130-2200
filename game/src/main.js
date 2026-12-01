// Ashenvale — game state and loop.
//
// The Game owns the world, the player, the creatures and the clock, and
// turns input into gathering, crafting, building and fighting. The DOM
// panels (crafting, bag, pause, title, game over) live in index.html; this
// file wires them up and keeps them in sync with the state.
//
// Survival math, in one place: hunger falls ~0.45/s, thirst ~0.55/s,
// warmth falls at night and in rain unless you stand by a fire or under a
// roof. Empty hunger, thirst or warmth drains health. Eating, drinking,
// fire and shelter put it all back.

import { World, WORLD_W, WORLD_H } from './world.js';
import { Player, Wolf, Rabbit } from './entities.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { makeRng, randFloat, randInt, pick, chance, clamp } from './rng.js';
import { RECIPES, GOALS, ACHIEVEMENTS, ITEMS, canCraft, checkUnlocks, freshStats } from './craft.js';
import { stageShot } from './shots.js';

export const DAY_LENGTH = 180;

export class Game {
  constructor(canvas, seed) {
    this.canvas = canvas;
    this.seed = seed || 1;
    this.rng = makeRng(this.seed * 1013 + 7);
    this.world = new World(this.seed);
    this.worldW = WORLD_W;
    this.worldH = WORLD_H;
    this.player = new Player(this.world.camp.x, this.world.camp.y + 120);
    this.wolves = [];
    this.rabbits = [];
    this.arrows = [];
    this.stats = freshStats();
    this.goalsDone = new Set();
    this.achievementsDone = new Set();
    this.renderer = new Renderer(canvas);
    this.input = new Input(canvas);
    this.sound = new SoundBank();
    this.screen = 'title'; // title | play | pause | over | win
    this.hideHUD = false;
    this.time = 0;
    this.message = '';
    this.messageT = 0;
    this.buildMode = null; // recipe id being placed, or null
    this.spawnedTonight = 0;
    this.nightPack = 0;
    this.log = [];
    this.fishT = 0;
    this.spawnRabbits(8);
    this.checkUnlocks();
  }

  // ---- helpers the creatures call back into ----

  nearestLitFire(x, y, reach) {
    for (const s of this.world.structures) {
      if ((s.kind === 'campfire' || s.kind === 'firepit') && s.lit) {
        if (Math.hypot(s.x - x, s.y - y) < reach) return s;
      }
    }
    return null;
  }

  nearShelter(x, y) {
    for (const s of this.world.structures) {
      if (s.kind === 'shelter' && Math.hypot(s.x - x, s.y - y) < 90) return true;
    }
    return false;
  }

  hurtPlayer(amount, from) {
    const p = this.player;
    if (p.rollT > 0) return; // dodging avoids the hit
    p.hp -= amount;
    p.hurtT = 0.5;
    this.sound.hurt();
    this.renderer.burst(p.x, p.y - 10, '#d94f3d', 10, 110);
    this.say(`A ${from ? from.name : 'wolf'} bit you for ${amount}!`);
    if (p.hp <= 0) this.gameOver(from ? `Slain by a ${from.name}` : 'You did not survive');
  }

  onWolfSlain(w) {
    this.stats.wolves += 1;
    this.renderer.burst(w.x, w.y, '#8a8a99', 16, 130);
    this.renderer.floater(w.x, w.y - 30, '+1 wolf driven off', '#ffd23e');
    this.player.add('meat', 1);
    this.player.add('hide', 1);
    this.say(`${w.name} driven off! +1 meat, +1 hide.`);
    this.sound.craft();
    this.checkUnlocks();
  }

  onRabbitSlain(r) {
    this.stats.rabbits += 1;
    this.renderer.burst(r.x, r.y, '#c9b8a3', 10, 100);
    this.player.add('meat', 1);
    this.player.add('hide', 1);
    this.renderer.floater(r.x, r.y - 20, '+1 meat, +1 hide', '#fff');
    this.checkUnlocks();
  }

  say(text) {
    this.message = text;
    this.messageT = 4;
    this.log.push(text);
    const el = document.getElementById('banner');
    if (el) {
      el.textContent = text;
      el.style.opacity = '1';
      clearTimeout(this._bannerT);
      this._bannerT = setTimeout(() => { el.style.opacity = '0'; }, 3800);
    }
  }

  toast(kind, text) {
    const el = document.getElementById('toasts');
    if (!el) return;
    const div = document.createElement('div');
    div.className = 'toast ' + kind;
    div.textContent = (kind === 'achievement' ? '★ Achievement: ' : '✓ Goal: ') + text;
    el.appendChild(div);
    setTimeout(() => div.classList.add('show'), 30);
    setTimeout(() => { div.classList.remove('show'); setTimeout(() => div.remove(), 400); }, 4200);
    this.sound.achievement();
  }

  checkUnlocks() {
    for (const u of checkUnlocks(this)) {
      this.toast(u.kind, u.text);
    }
    // Homestead: shelter + bedroll + a lit fire all at once.
    const hasShelter = this.world.structures.some((s) => s.kind === 'shelter');
    const hasBed = this.world.structures.some((s) => s.kind === 'bedroll');
    const hasFire = this.world.structures.some((s) => (s.kind === 'campfire' || s.kind === 'firepit') && s.lit);
    if (hasShelter && hasBed && hasFire && this.stats.homestead === 0) {
      this.stats.homestead = 1;
      for (const u of checkUnlocks(this)) this.toast(u.kind, u.text);
    }
  }

  // ---- spawning ----

  spawnRabbits(n) {
    for (let i = 0; i < n; i++) {
      const x = randFloat(this.rng, 500, WORLD_W - 500);
      const y = randFloat(this.rng, 400, WORLD_H - 100);
      this.rabbits.push(new Rabbit(x, y));
    }
  }

  spawnWolfPack(n, alpha) {
    const p = this.player;
    for (let i = 0; i < n; i++) {
      const ang = this.rng() * Math.PI * 2;
      const d = randFloat(this.rng, 420, 560);
      const x = clamp(p.x + Math.cos(ang) * d, 60, WORLD_W - 60);
      const y = clamp(p.y + Math.sin(ang) * d, 60, WORLD_H - 60);
      this.wolves.push(new Wolf(x, y, alpha && i === 0));
    }
    this.sound.howl();
    this.say(alpha ? 'A howl — a Dire Wolf leads the pack tonight!' : 'Howls in the dark. Wolves are coming!');
  }

  // ---- actions ----

  // Mouse click: gather, fight, fish or place, depending on context.
  clickAction() {
    const p = this.player;
    const mx = this.input.mouseWorldX;
    const my = this.input.mouseWorldY;
    if (this.buildMode) {
      this.placeStructure(this.buildMode, mx, my);
      return;
    }
    const tool = p.selectedTool;
    // Bow: fire an arrow toward the click.
    if (tool === 'bow') {
      if (!p.has('arrow', 1)) { this.say('No arrows — craft some with wood and flint.'); return; }
      p.take('arrow', 1);
      const ang = Math.atan2(my - p.y, mx - p.x);
      this.arrows.push({ x: p.x, y: p.y - 10, vx: Math.cos(ang) * 520, vy: Math.sin(ang) * 520, life: 1.2 });
      p.swingT = 0.25;
      p.swingKind = 'bow';
      this.sound.blip(900, 300, 0.12, 'square', 0.15);
      return;
    }
    // Fishing at the shore with the rod.
    if (tool === 'rod' && this.world.nearShore(p.x, p.y)) {
      this.fishT = 1.6;
      this.say('Line cast… wait for a bite.');
      return;
    }
    // Attack the nearest creature in range of the click.
    let target = null;
    let bestD = 110;
    for (const w of this.wolves) {
      const d = Math.hypot(w.x - mx, w.y - my);
      if (d < bestD) { bestD = d; target = w; }
    }
    for (const r of this.rabbits) {
      const d = Math.hypot(r.x - mx, r.y - my);
      if (d < bestD) { bestD = d; target = r; }
    }
    const reach = tool === 'spear' ? 95 : tool === 'axe' ? 80 : 60;
    const pd = Math.hypot(mx - p.x, my - p.y);
    if (target && Math.hypot(target.x - p.x, target.y - p.y) < reach + 30) {
      this.swing(tool, target);
      return;
    }
    // Gather the nearest node near the click (or near the player).
    const node = this.world.nearestNode(mx, my, 70) || this.world.nearestNode(p.x, p.y, 80);
    if (node) {
      this.swing(tool, node);
      return;
    }
    if (pd > 30) {
      // Clicked empty ground: face that way.
      p.dir = mx >= p.x ? 1 : -1;
    }
  }

  swing(tool, target) {
    const p = this.player;
    if (p.swingT > 0 || p.stamina < 8) return;
    p.swingT = 0.35;
    p.swingKind = tool;
    p.stamina -= 8;
    const dmg = tool === 'axe' ? 12 : tool === 'spear' ? 14 : 6;
    this.sound.chop();
    if (target.kind === 'wolf' || target.kind === 'rabbit') {
      target.damage(dmg, this);
      this.renderer.burst(target.x, target.y - 10, '#ffd23e', 8, 100);
    } else {
      // A resource node.
      const before = target.hp;
      const chopPower = tool === 'axe' ? 2 : 1;
      target.hp -= chopPower;
      this.renderer.burst(target.x, target.y - 10, '#c9a86a', 8, 90);
      if (target.hp <= 0) {
        this.harvest(target);
      } else if (before === target.maxHp) {
        this.say(`Chopping… ${target.hp} more hit${target.hp > 1 ? 's' : ''}.`);
      }
    }
  }

  harvest(node) {
    const p = this.player;
    const yields = {
      tree: [['wood', 3]], pine: [['wood', 3], ['fibre', 1]], rock: [['stone', 3]],
      flint: [['flint', 2], ['stone', 1]], bush: [['berry', 4]], mushroom: [['mushroom', 3]],
      reed: [['fibre', 3]], herb: [['herb', 2]],
    };
    const got = yields[node.kind] || [['wood', 1]];
    for (const [item, n] of got) {
      p.add(item, n);
      if (item === 'wood') this.stats.wood += n;
      if (item === 'stone') this.stats.stone += n;
      this.renderer.floater(node.x, node.y - 30, `+${n} ${ITEMS[item].name}`, '#fff');
    }
    this.sound.pickup();
    this.checkUnlocks();
  }

  // E: context interaction — light a fire, drink, collect a trap, sleep.
  interact() {
    const p = this.player;
    // Light the camp fire pit.
    const pit = this.world.nearestStructure(p.x, p.y, 90);
    if (pit && pit.kind === 'firepit' && !pit.lit) {
      if (!p.has('wood', 1)) { this.say('Need 1 wood to light the fire pit.'); return; }
      p.take('wood', 1);
      pit.lit = true;
      pit.kind = 'campfire';
      this.stats.campfires += 1;
      this.sound.craft();
      this.renderer.burst(pit.x, pit.y, '#ff9d2e', 20, 120);
      this.say('The campfire catches! Warmth and light — and a place to cook.');
      this.checkUnlocks();
      return;
    }
    if (pit && pit.kind === 'campfire' && pit.lit) {
      this.say('The campfire burns warm. Cook stews and roasts here (C).');
      return;
    }
    // Trap with a catch.
    const trap = this.world.structures.find((s) => s.kind === 'trap' && s.caught && Math.hypot(s.x - p.x, s.y - p.y) < 80);
    if (trap) {
      trap.caught = false;
      p.add('meat', 1);
      p.add('hide', 1);
      this.stats.rabbits += 1;
      this.say('The snare caught a rabbit! +1 meat, +1 hide.');
      this.checkUnlocks();
      return;
    }
    // Bedroll: sleep through the night.
    const bed = this.world.structures.find((s) => s.kind === 'bedroll' && Math.hypot(s.x - p.x, s.y - p.y) < 80);
    if (bed) {
      this.sleep();
      return;
    }
    // Lake: drink or fill the waterskin.
    if (this.world.inLake(p.x, p.y) || this.world.nearShore(p.x, p.y)) {
      if (p.has('waterskin', 1)) {
        p.thirst = clamp(p.thirst + 30, 0, 100);
        this.sound.drink();
        this.say('You drink from the lake. Thirst +30.');
      } else {
        p.thirst = clamp(p.thirst + 15, 0, 100);
        this.sound.drink();
        this.say('You cup lake water in your hands. Thirst +15. A waterskin would hold more.');
      }
      return;
    }
    this.say('Nothing to use here. Chop, gather, or build (C).');
  }

  sleep() {
    const w = this.world;
    if (!w.isNight()) { this.say('It is not night yet. Rest when the wolves are out.'); return; }
    w.time = 0.0;
    w.day += 1;
    this.player.hp = clamp(this.player.hp + 30, 0, this.player.maxHp);
    this.player.stamina = 100;
    this.wolves.forEach((wolf) => { wolf.setState('flee'); });
    this.stats.nights += 1;
    this.sound.daySting();
    this.say(`You sleep by the fire and wake to Day ${w.day}, rested. +30 health.`);
    this.checkUnlocks();
    this.checkDayMilestones();
  }

  craft(recipeId) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;
    const nearFire = !!this.nearestLitFire(this.player.x, this.player.y, 160);
    const check = canCraft(this.player, recipe, nearFire);
    if (!check.ok) { this.say(check.why); return; }
    for (const [item, n] of Object.entries(recipe.cost)) this.player.take(item, n);
    this.stats.crafted += 1;
    const p = this.player;
    if (recipe.gives === 'place') {
      this.buildMode = recipe.id;
      this.say(`Placing ${recipe.name} — click open ground, right-click or Esc to cancel.`);
      this.sound.build();
      this.closePanels();
      return;
    }
    if (recipe.gives === 'tool') {
      const tool = { axe: 'axe', spear: 'spear', bow: 'bow', rod: 'rod' }[recipe.id];
      if (tool && !p.hotbar.includes(tool)) {
        p.hotbar[0] = tool; // first slot holds the newest tool
        p.selected = 0;
      }
      if (recipe.id === 'axe') this.stats.axes += 1;
      this.say(`${recipe.name} crafted! It is on your hotbar (slot 1).`);
    } else if (recipe.gives === 'arrow') {
      p.add('arrow', 5);
      this.say('Crafted 5 arrows.');
    } else if (recipe.gives === 'torch') {
      p.add('torch', 1);
      this.say('Torch crafted. Select it (hotbar) to carry light.');
    } else if (recipe.gives === 'lantern') {
      p.add('lantern', 1);
      p.hotbar[4] = 'lantern';
      this.say('Lantern crafted — steady light on hotbar slot 5.');
    } else if (recipe.gives === 'pot') {
      this.stats.pot = 1;
      this.say('Cooking pot crafted. Stews and roasts are now on the menu.');
    } else {
      p.add(recipe.gives, 1);
      if (recipe.gives === 'stew' || recipe.gives === 'roast') this.stats.cooked += 1;
      this.say(`${recipe.name} ready.`);
    }
    this.sound.craft();
    this.checkUnlocks();
    this.refreshPanels();
  }

  placeStructure(recipeId, x, y) {
    const p = this.player;
    if (this.world.blocked(x, y) || this.world.inLake(x, y)) {
      this.say('Cannot build there — pick open ground.');
      return;
    }
    if (Math.hypot(x - p.x, y - p.y) > 160) {
      this.say('Too far away — build closer to Rowan.');
      return;
    }
    const kind = recipeId;
    const built = { kind, x, y, lit: kind === 'campfire', built: true, caught: false };
    this.world.structures.push(built);
    this.buildMode = null;
    this.stats.built += 1;
    if (kind === 'campfire') this.stats.campfires += 1;
    if (kind === 'shelter') this.stats.shelters += 1;
    if (kind === 'wall_wood' || kind === 'wall_stone') this.stats.walls += 1;
    this.sound.build();
    this.renderer.burst(x, y, '#c9a86a', 14, 110);
    this.say(`${RECIPES.find((r) => r.id === recipeId).name} built!`);
    this.checkUnlocks();
    this.refreshPanels();
  }

  // ---- update ----

  update(dt) {
    const p = this.player;
    const w = this.world;
    this.time += dt;
    // Clock and weather.
    const event = w.tick(dt, this.rng);
    if (event === 'dusk') {
      this.sound.nightSting();
      this.nightPack = 2 + Math.min(3, w.day - 1);
      this.spawnedTonight = 0;
      this.say(`Dusk on Day ${w.day}. The wolves will come — light a fire!`);
    }
    if (event === 'night') {
      this.spawnWolfPack(this.nightPack, w.day >= 2);
      this.spawnedTonight = this.nightPack;
    }
    if (event === 'dawn') {
      this.stats.nights += 1;
      this.say(`Dawn of Day ${w.day}. You survived the night!`);
      this.sound.daySting();
      // Traps may have caught something overnight.
      for (const s of w.structures) {
        if (s.kind === 'trap' && !s.caught && chance(this.rng, 0.6)) {
          s.caught = true;
          this.say('Your snare caught something! Check the trap (E).');
        }
      }
      this.checkDayMilestones();
      this.checkUnlocks();
    }
    // Night reinforcements: one more wolf every 40s of night, up to a cap.
    if (w.isNight() && this.wolves.length < 2 + w.day && Math.random() < dt / 40) {
      this.spawnWolfPack(1, false);
    }
    // Survival drains.
    const night = w.isNight();
    const raining = w.weather !== 'clear';
    p.hunger = clamp(p.hunger - dt * 0.42, 0, 100);
    p.thirst = clamp(p.thirst - dt * 0.5, 0, 100);
    const nearFire = this.nearestLitFire(p.x, p.y, 150);
    const sheltered = this.nearShelter(p.x, p.y);
    let warmthDrain = 0;
    if (night) warmthDrain += 1.1;
    if (raining && !sheltered) warmthDrain += 1.4;
    if (w.time < 0.06) warmthDrain += 0.4;
    if (nearFire) warmthDrain = -6;
    else if (sheltered && !night) warmthDrain = -3;
    p.warmth = clamp(p.warmth - warmthDrain * dt, 0, 100);
    if (p.hunger <= 0 || p.thirst <= 0 || p.warmth <= 0) {
      p.hp -= dt * 2.2;
      if (p.hp <= 0) { this.gameOver('Hunger, thirst or cold took you'); return; }
    } else if (p.hunger > 60 && p.thirst > 60 && p.warmth > 60) {
      p.hp = clamp(p.hp + dt * 0.8, 0, p.maxHp);
    }
    // Stamina: sprint drains, rest restores.
    if (p.sprinting && p.moving) p.stamina = clamp(p.stamina - dt * 14, 0, 100);
    else p.stamina = clamp(p.stamina + dt * 9, 0, 100);
    // Fishing.
    if (this.fishT > 0) {
      this.fishT -= dt;
      if (this.fishT <= 0) {
        if (chance(this.rng, 0.75)) {
          p.add('fish', 1);
          this.stats.fish += 1;
          this.renderer.floater(p.x, p.y - 30, '+1 Fish', '#7ec8e8');
          this.say('Caught a fish!');
          this.sound.pickup();
        } else {
          this.say('The fish got away. Cast again.');
        }
        this.checkUnlocks();
      }
    }
    // Movement.
    const mv = this.input.moveVector();
    p.moving = mv.x !== 0 || mv.y !== 0;
    p.sprinting = (this.input.down('ShiftLeft') || this.input.down('ShiftRight')) && p.stamina > 5;
    if (p.rollT > 0) {
      p.rollT -= dt;
      const nx = p.x + p.rollDx * 420 * dt;
      const ny = p.y + p.rollDy * 420 * dt;
      if (!w.blocked(nx, p.y)) p.x = nx;
      if (!w.blocked(p.x, ny)) p.y = ny;
    } else if (p.moving) {
      const sp = p.speed * (p.sprinting ? 1.55 : 1);
      const nx = p.x + mv.x * sp * dt;
      const ny = p.y + mv.y * sp * dt;
      if (!w.blocked(nx, p.y)) p.x = nx;
      if (!w.blocked(p.x, ny)) p.y = ny;
      if (mv.x !== 0) p.dir = mv.x > 0 ? 1 : -1;
    }
    p.x = clamp(p.x, 24, WORLD_W - 24);
    p.y = clamp(p.y, 24, WORLD_H - 24);
    if (p.swingT > 0) p.swingT -= dt;
    if (p.hurtT > 0) p.hurtT -= dt;
    if (p.healT > 0) p.healT -= dt;
    if (this.messageT > 0) this.messageT -= dt;
    // Arrows in flight.
    for (const a of this.arrows) {
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.life -= dt;
      for (const wolf of this.wolves) {
        if (Math.hypot(wolf.x - a.x, wolf.y - a.y) < 26) {
          wolf.damage(22, this);
          a.life = 0;
          this.renderer.burst(a.x, a.y, '#ffd23e', 8, 100);
          break;
        }
      }
      for (const r of this.rabbits) {
        if (a.life > 0 && Math.hypot(r.x - a.x, r.y - a.y) < 20) {
          r.damage(22, this);
          a.life = 0;
          break;
        }
      }
    }
    this.arrows = this.arrows.filter((a) => a.life > 0 && a.x > 0 && a.x < WORLD_W && a.y > 0 && a.y < WORLD_H);
    // Creatures.
    for (const wolf of this.wolves) wolf.step(dt, this);
    this.wolves = this.wolves.filter((wolf) => !wolf.dead);
    for (const r of this.rabbits) r.step(dt, this);
    this.rabbits = this.rabbits.filter((r) => !r.dead);
    if (this.rabbits.length < 6 && chance(this.rng, dt / 8)) this.spawnRabbits(1);
    // Fire crackle ambience.
    this.sound.maybeCrackle(dt, !!nearFire);
    // Camera + particles.
    this.renderer.follow(p);
    this.renderer.updateParticles(dt);
  }

  checkDayMilestones() {
    if (this.world.day >= 3 && this.stats.day3 === 0) {
      this.stats.day3 = 1;
      this.checkUnlocks();
    }
    if (this.world.day >= 5) {
      this.stats.day5 = 1;
      this.checkUnlocks();
      if (this.screen === 'play') this.win();
    }
  }

  gameOver(reason) {
    this.screen = 'over';
    document.getElementById('over-title').textContent = 'Rowan did not survive';
    document.getElementById('over-text').textContent = `${reason} — Day ${this.world.day}, ${this.stats.nights} night${this.stats.nights === 1 ? '' : 's'} survived.`;
    this.fillEndStats();
    document.getElementById('over-panel').classList.remove('hidden');
    this.sound.nightSting();
  }

  win() {
    this.screen = 'win';
    document.getElementById('over-title').textContent = '🏆 You survived Ashenvale!';
    document.getElementById('over-text').textContent = `Five dawns, ${this.stats.wolves} wolves driven off, ${this.stats.crafted} things crafted. Rowan keeps the ember alive — keep playing as long as you like.`;
    this.fillEndStats();
    document.getElementById('over-panel').classList.remove('hidden');
    this.sound.achievement();
  }

  fillEndStats() {
    const el = document.getElementById('over-stats');
    if (!el) return;
    const s = this.stats;
    el.innerHTML = `Days survived: <b>${this.world.day}</b> · Nights: <b>${s.nights}</b> · Wood: <b>${s.wood}</b> · Stone: <b>${s.stone}</b> · Crafted: <b>${s.crafted}</b> · Wolves: <b>${s.wolves}</b> · Rabbits: <b>${s.rabbits}</b> · Fish: <b>${s.fish}</b><br>Goals: <b>${this.goalsDone.size}/12</b> · Achievements: <b>${this.achievementsDone.size}/12</b>`;
  }

  // ---- panels ----

  closePanels() {
    for (const id of ['craft-panel', 'bag-panel', 'pause-panel', 'help-panel']) {
      document.getElementById(id).classList.add('hidden');
    }
  }

  refreshPanels() {
    this.buildCraftPanel();
    this.buildBagPanel();
  }

  buildCraftPanel() {
    const list = document.getElementById('craft-list');
    if (!list) return;
    const nearFire = !!this.nearestLitFire(this.player.x, this.player.y, 160);
    list.innerHTML = '';
    for (const r of RECIPES) {
      const check = canCraft(this.player, r, nearFire);
      const row = document.createElement('div');
      row.className = 'recipe' + (check.ok ? '' : ' locked');
      const cost = Object.entries(r.cost).map(([k, n]) => `${n} ${ITEMS[k].name}`).join(' + ');
      row.innerHTML = `<b>${r.name}</b><span class="cost">${cost}</span><span class="blurb">${r.blurb}</span>${check.ok ? '' : `<span class="why">${check.why}</span>`}`;
      row.addEventListener('click', () => this.craft(r.id));
      list.appendChild(row);
    }
    document.getElementById('craft-count').textContent = `Crafted ${this.stats.crafted} · ${RECIPES.length} recipes`;
  }

  buildBagPanel() {
    const inv = document.getElementById('bag-inv');
    if (!inv) return;
    inv.innerHTML = '';
    for (const [id, def] of Object.entries(ITEMS)) {
      const n = this.player.inv[id] || 0;
      if (n <= 0 && !['berry', 'mushroom', 'fish', 'stew', 'roast', 'bandage'].includes(id)) {
        // Show zero-count gatherables too, so the bag reads as a full list.
      }
      const row = document.createElement('div');
      row.className = 'inv-row';
      row.innerHTML = `<span>${def.icon} ${def.name}</span><span>× ${n}</span><span class="blurb">${def.blurb}</span>`;
      if (['berry', 'mushroom', 'fish', 'stew', 'roast'].includes(id) && n > 0) {
        row.style.cursor = 'pointer';
        row.title = 'Click to eat';
        row.addEventListener('click', () => {
          if (this.player.eat(id)) {
            this.stats.eaten += 1;
            this.sound.eat();
            this.say(`Ate ${def.name}. Hunger +${id === 'stew' ? 45 : id === 'roast' ? 38 : id === 'fish' ? 16 : id === 'berry' ? 12 : 8}.`);
            this.checkUnlocks();
            this.refreshPanels();
          }
        });
      }
      if (id === 'bandage' && n > 0) {
        row.style.cursor = 'pointer';
        row.title = 'Click to use';
        row.addEventListener('click', () => {
          if (this.player.useBandage()) { this.sound.eat(); this.refreshPanels(); }
        });
      }
      inv.appendChild(row);
    }
    const goals = document.getElementById('bag-goals');
    goals.innerHTML = '';
    for (const g of GOALS) {
      const have = Math.min(this.stats[g.stat] || 0, g.target);
      const done = this.goalsDone.has(g.id);
      const row = document.createElement('div');
      row.className = 'goal-row' + (done ? ' done' : '');
      row.innerHTML = `<span>${done ? '✓' : '○'} ${g.text}</span><span>${have}/${g.target}</span>`;
      goals.appendChild(row);
    }
    const ach = document.getElementById('bag-ach');
    ach.innerHTML = '';
    for (const a of ACHIEVEMENTS) {
      const have = Math.min(this.stats[a.stat] || 0, a.target);
      const done = this.achievementsDone.has(a.id);
      const row = document.createElement('div');
      row.className = 'goal-row' + (done ? ' done' : '');
      row.innerHTML = `<span>${done ? '★' : '☆'} ${a.name} — ${a.blurb}</span><span>${have}/${a.target}</span>`;
      ach.appendChild(row);
    }
  }

  // ---- input handling, once per frame ----

  handleInput() {
    const inp = this.input;
    if (this.screen !== 'play') return;
    // Hotbar selection.
    for (let i = 0; i < 5; i++) {
      if (inp.hit('Digit' + (i + 1))) {
        const tool = this.player.hotbar[i];
        if (tool === 'stew' || tool === 'roast') {
          if (this.player.eat(tool)) { this.stats.eaten += 1; this.sound.eat(); this.checkUnlocks(); }
          else this.say(`No ${ITEMS[tool].name} left.`);
        } else if (tool === 'bandage') {
          if (this.player.useBandage()) this.sound.eat();
          else this.say('No bandages left.');
        } else {
          this.player.selected = i;
          this.sound.click();
        }
      }
    }
    if (inp.hit('KeyQ')) {
      if (this.player.drink()) { this.sound.drink(); this.say('Drank from the waterskin. Thirst +40.'); }
      else this.say('No waterskin — craft one from hide and fibre, then fill it at the lake (E).');
    }
    if (inp.hit('Space')) {
      const p = this.player;
      if (p.rollT <= 0 && p.stamina >= 20) {
        const mv = inp.moveVector();
        const dx = mv.x !== 0 || mv.y !== 0 ? mv.x : p.dir;
        const dy = mv.y;
        const len = Math.hypot(dx, dy) || 1;
        p.rollDx = dx / len;
        p.rollDy = dy / len;
        p.rollT = 0.28;
        p.stamina -= 20;
        this.sound.blip(300, 500, 0.12, 'sine', 0.12);
      }
    }
    if (inp.hit('KeyE')) this.interact();
    if (inp.hit('KeyC')) {
      this.closePanels();
      const panel = document.getElementById('craft-panel');
      panel.classList.toggle('hidden');
      if (!panel.classList.contains('hidden')) this.buildCraftPanel();
      this.sound.click();
    }
    if (inp.hit('KeyI') || inp.hit('Tab')) {
      this.closePanels();
      const panel = document.getElementById('bag-panel');
      panel.classList.toggle('hidden');
      if (!panel.classList.contains('hidden')) this.buildBagPanel();
      this.sound.click();
    }
    if (inp.hit('KeyB')) {
      this.closePanels();
      const panel = document.getElementById('craft-panel');
      panel.classList.remove('hidden');
      this.buildCraftPanel();
      this.say('Pick something to build, then click open ground to place it.');
    }
    if (inp.hit('KeyH')) {
      this.closePanels();
      document.getElementById('help-panel').classList.toggle('hidden');
    }
    if (inp.hit('KeyM')) {
      this.sound.setMuted(!this.sound.muted);
      this.say(this.sound.muted ? 'Sound off (M to turn back on).' : 'Sound on.');
    }
    if (inp.hit('KeyP') || inp.hit('Escape')) {
      if (this.buildMode) {
        this.buildMode = null;
        this.say('Placement cancelled.');
      } else {
        this.screen = 'pause';
        document.getElementById('pause-panel').classList.remove('hidden');
      }
    }
    // Mouse click on the canvas.
    if (inp.mouseClicked) {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = this.canvas.width / rect.width;
      const scaleY = this.canvas.height / rect.height;
      this.input.mouseWorldX = this.renderer.camX + inp.mouseX * scaleX;
      this.input.mouseWorldY = this.renderer.camY + inp.mouseY * scaleY;
      this.sound.unlock();
      this.clickAction();
    }
    // Mouse wheel cycles the hotbar.
    if (inp.wheelDelta !== 0) {
      const dir = inp.wheelDelta > 0 ? 1 : -1;
      this.player.selected = (this.player.selected + dir + 5) % 5;
    }
  }

  // ---- main loop ----

  loop(now) {
    const dt = Math.min(0.05, (now - (this._last || now)) / 1000 || 0.016);
    this._last = now;
    if (this.screen === 'play') {
      this.handleInput();
      this.update(dt);
    }
    this.renderer.draw(this, this.time);
    this.input.endTick();
    if (!this._stopped) requestAnimationFrame((t) => this.loop(t));
  }

  start() {
    this.screen = 'play';
    document.getElementById('title-screen').classList.add('hidden');
    this.sound.unlock();
    this.say('Day 1 — gather wood and stone, light a fire before dark.');
    requestAnimationFrame((t) => this.loop(t));
  }

  resume() {
    this.screen = 'play';
    this.closePanels();
    requestAnimationFrame((t) => this.loop(t));
  }
}

// ---- boot ----

function boot() {
  const canvas = document.getElementById('game-canvas');
  const params = new URLSearchParams(window.location.search);
  const seed = parseInt(params.get('seed') || '1', 10) || 1;
  const shot = params.get('shot');
  const selftest = params.get('selftest') === '1';

  // Capture page errors into the DOM so headless runs can report them.
  window.__errors = [];
  window.addEventListener('error', (e) => {
    window.__errors.push(String(e.message));
    const log = document.getElementById('testlog');
    if (log) log.textContent += '\nERROR: ' + e.message;
  });

  if (shot) {
    // Deterministic staged screenshot: one frozen frame, no loop.
    // Hide the title screen so the staged scene itself is what shows.
    document.getElementById('title-screen').classList.add('hidden');
    const game = stageShot(shot, seed, canvas);
    game.renderer.draw(game, game.time);
    document.title = 'shot-ready';
    return;
  }

  const game = new Game(canvas, seed);
  window.__game = game;

  document.getElementById('start-btn').addEventListener('click', () => game.start());
  document.getElementById('resume-btn').addEventListener('click', () => game.resume());
  document.getElementById('restart-btn').addEventListener('click', () => window.location.reload());
  document.getElementById('help-btn').addEventListener('click', () => {
    document.getElementById('help-panel').classList.toggle('hidden');
  });
  document.getElementById('craft-close').addEventListener('click', () => game.closePanels());
  document.getElementById('bag-close').addEventListener('click', () => game.closePanels());
  document.getElementById('help-close').addEventListener('click', () => game.closePanels());
  document.getElementById('mute-btn').addEventListener('click', () => {
    game.sound.unlock();
    game.sound.setMuted(!game.sound.muted);
    document.getElementById('mute-btn').textContent = game.sound.muted ? '🔇' : '🔊';
  });
  // Title screen also starts on Enter.
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Enter' && game.screen === 'title') game.start();
  });

  if (selftest) {
    runSelfTest(game);
    return;
  }
  // Idle title backdrop: render the world behind the title screen.
  game.renderer.follow(game.player);
  game.renderer.draw(game, game.time);
}

// A scripted smoke test that exercises the same code paths a player uses,
// then writes PASS/FAIL lines into #testlog for headless verification.
function runSelfTest(game) {
  const lines = [];
  const ok = (name, cond) => lines.push(`${cond ? 'PASS' : 'FAIL'} ${name}`);
  try {
    ok('world has nodes', game.world.nodes.length > 100);
    ok('four biomes exist', new Set(game.world.nodes.map((n) => n.kind)).size >= 6);
    ok('camp fire pit placed', game.world.structures.some((s) => s.kind === 'firepit'));
    // Gather: chop a tree to pieces.
    const tree = game.world.nodes.find((n) => n.kind === 'tree');
    game.player.x = tree.x - 40;
    game.player.y = tree.y;
    game.swing('axe', tree);
    game.player.swingT = 0;
    game.swing('axe', tree);
    ok('tree harvested gives wood', game.player.inv.wood >= 3);
    ok('wood stat counted', game.stats.wood >= 3);
    // Craft an axe (give the materials first).
    game.player.add('stone', 5);
    game.player.add('fibre', 5);
    game.player.add('wood', 5);
    game.craft('axe');
    ok('axe crafted', game.stats.axes === 1);
    // Light the fire pit.
    game.player.x = game.world.camp.x;
    game.player.y = game.world.camp.y + 100;
    game.interact();
    ok('fire pit lit', game.world.structures.some((s) => s.kind === 'campfire' && s.lit));
    ok('campfire goal counted', game.stats.campfires === 1);
    // Cook a stew at the fire.
    game.player.add('berry', 5);
    game.player.add('herb', 3);
    game.craft('stew');
    ok('stew cooked', game.player.inv.stew === 1);
    // Wolf AI: spawn, step, damage, flee.
    game.spawnWolfPack(1, false);
    ok('wolf spawned', game.wolves.length === 1);
    const wolf = game.wolves[0];
    wolf.step(1, game);
    ok('wolf AI steps', wolf.state !== undefined);
    const hpBefore = wolf.hp;
    wolf.damage(10, game);
    ok('wolf takes damage', wolf.hp === hpBefore - 10);
    wolf.damage(100, game);
    ok('wolf slain counts', game.stats.wolves === 1);
    // Clock: advance a full day.
    const dayBefore = game.world.day;
    for (let i = 0; i < 200; i++) game.update(1);
    ok('day advances', game.world.day > dayBefore);
    ok('no NaN in player stats', [game.player.hp, game.player.hunger, game.player.thirst, game.player.warmth].every((v) => Number.isFinite(v)));
    // Rabbit hunt.
    const rabbit = game.rabbits[0];
    rabbit.damage(10, game);
    ok('rabbit hunted', game.stats.rabbits >= 1);
    // Build a wall.
    game.player.add('wood', 10);
    game.craft('wall_wood');
    game.placeStructure('wall_wood', game.player.x + 60, game.player.y);
    ok('wall built', game.stats.walls === 1);
    // Render a frame without throwing.
    game.renderer.draw(game, game.time);
    ok('frame renders', true);
    ok('no page errors', window.__errors.length === 0);
  } catch (e) {
    lines.push('FAIL exception: ' + e.message);
  }
  const log = document.getElementById('testlog');
  if (log) log.textContent = lines.join('\n');
  document.title = lines.every((l) => l.startsWith('PASS')) ? 'selftest-pass' : 'selftest-fail';
}

document.addEventListener('DOMContentLoaded', boot);
