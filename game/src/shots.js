// Ashenvale — staged screenshots.
//
// The four screenshots are real renders of the game's own code: the URL
// query ?shot=<name>&seed=<n> puts the game into a fixed scene and draws
// exactly one deterministic frame. Each scene stages a different part of
// the survival loop and leaves it frozen at its most readable instant.
//
// Shot list (also in shots.json):
//   day    — midday gathering in the Pinewood: Rowan chopping, HUD full
//   night  — night wolf attack at the lit campfire, torches and red eyes
//   build  — camp built up (shelter, walls, bedroll) with the craft menu open
//   bag    — inventory, goals and achievements open over a stocked camp

import { Game } from './main.js';
import { Wolf, Rabbit } from './entities.js';
import { WOLF } from './entities.js';
import { GOALS, ACHIEVEMENTS } from './craft.js';

// Mark the goals and achievements the staged stats already earn, without
// popping toast notifications (a screenshot has no room for five toasts).
function syncGoals(game) {
  for (const g of GOALS) {
    if ((game.stats[g.stat] || 0) >= g.target) game.goalsDone.add(g.id);
  }
  for (const a of ACHIEVEMENTS) {
    if ((game.stats[a.stat] || 0) >= a.target) game.achievementsDone.add(a.id);
  }
}

// Stock the player with the resources a mid-game survivor would carry.
function stockPlayer(game, inv) {
  for (const [item, n] of Object.entries(inv)) game.player.add(item, n);
}

// Put Rowan somewhere readable: near the camp, camera centred on them.
function placeRowan(game, x, y) {
  game.player.x = x;
  game.player.y = y;
  game.player.dir = 1;
  game.renderer.follow(game.player);
}

function showBanner(game, text) {
  const el = document.getElementById('banner');
  if (el) {
    el.textContent = text;
    el.style.opacity = '1';
  }
}

// Day gathering: noon in the Pinewood, axe mid-swing on a pine, a rabbit
// grazing nearby, berries in the bag.
function stageDay(seed, canvas) {
  const game = new Game(canvas, seed);
  game.screen = 'play';
  game.world.time = 0.28;
  game.world.weather = 'clear';
  placeRowan(game, 420, 700);
  game.player.selected = 0;
  game.player.swingT = 0.22;
  game.player.swingKind = 'axe';
  stockPlayer(game, { wood: 12, stone: 6, fibre: 5, berry: 4, mushroom: 2, flint: 1 });
  game.stats.wood = 12;
  game.stats.stone = 6;
  syncGoals(game);
  // A pine right in front of Rowan, already half chopped.
  const pine = game.world.nodes.find((n) => n.kind === 'pine' && Math.hypot(n.x - 470, n.y - 700) < 200);
  if (pine) {
    pine.x = 470;
    pine.y = 690;
    pine.hp = 1;
  }
  // A rabbit grazing in the meadow edge.
  const rabbit = new Rabbit(560, 780);
  rabbit.state = 'graze';
  game.rabbits = [rabbit];
  game.renderer.burst(470, 660, '#c9a86a', 10, 90);
  showBanner(game, 'ASHENVALE — Day 1, noon: chop pines, gather berries, light a fire before dark.');
  game.time = 12.4;
  return game;
}

// Night attack: deep night, the campfire lit, three wolves closing in —
// one stalking, one chasing, one at the fire's edge — Rowan with a torch.
function stageNight(seed, canvas) {
  const game = new Game(canvas, seed);
  game.screen = 'play';
  game.world.time = 0.82;
  game.world.weather = 'clear';
  const cx = game.world.camp.x;
  const cy = game.world.camp.y;
  placeRowan(game, cx + 40, cy + 130);
  game.player.hp = 72;
  game.player.hunger = 58;
  game.player.warmth = 64;
  game.player.selected = 4; // torch
  stockPlayer(game, { wood: 9, stone: 8, fibre: 4, berry: 6, stew: 1, bandage: 2, torch: 1, meat: 2 });
  game.stats.wood = 9;
  game.stats.campfires = 1;
  syncGoals(game);
  const pit = game.world.structures.find((s) => s.kind === 'firepit');
  if (pit) { pit.lit = true; pit.kind = 'campfire'; }
  const w1 = new Wolf(cx - 150, cy + 60, false);
  w1.state = WOLF.STALK;
  w1.stateT = 2;
  const w2 = new Wolf(cx + 220, cy + 190, false);
  w2.state = WOLF.CHASE;
  w2.stateT = 1;
  const w3 = new Wolf(cx + 280, cy + 60, true);
  w3.state = WOLF.STALK;
  w3.stateT = 3;
  game.wolves = [w1, w2, w3];
  game.rabbits = [];
  game.time = 47.2;
  showBanner(game, 'ASHENVALE — Night 1: wolves hunt in packs. Stay by the fire — torches keep them back.');
  return game;
}

// Building: a camp grown over two days — shelter, bedroll, stone and wood
// walls, a lit campfire, a snare — with the crafting menu open.
function stageBuild(seed, canvas) {
  const game = new Game(canvas, seed);
  game.screen = 'play';
  game.world.time = 0.32;
  game.world.day = 2;
  game.world.weather = 'clear';
  const cx = game.world.camp.x;
  const cy = game.world.camp.y;
  placeRowan(game, cx + 90, cy + 150);
  game.player.selected = 0;
  stockPlayer(game, { wood: 24, stone: 18, fibre: 12, flint: 4, hide: 3, berry: 8, herb: 2 });
  game.stats.wood = 24;
  game.stats.stone = 18;
  game.stats.crafted = 7;
  game.stats.campfires = 1;
  game.stats.shelters = 1;
  game.stats.walls = 3;
  game.stats.built = 6;
  syncGoals(game);
  const pit = game.world.structures.find((s) => s.kind === 'firepit');
  if (pit) { pit.lit = true; pit.kind = 'campfire'; }
  game.world.structures.push(
    { kind: 'shelter', x: cx - 130, y: cy - 40, built: true },
    { kind: 'bedroll', x: cx - 90, y: cy + 10, built: true },
    { kind: 'wall_wood', x: cx + 180, y: cy - 60, built: true },
    { kind: 'wall_stone', x: cx + 180, y: cy + 40, built: true },
    { kind: 'wall_wood', x: cx - 200, y: cy + 80, built: true },
    { kind: 'trap', x: cx + 120, y: cy + 220, built: true, caught: false },
  );
  game.rabbits = [new Rabbit(cx + 260, cy + 240)];
  game.buildCraftPanel();
  const panel = document.getElementById('craft-panel');
  panel.classList.remove('hidden');
  // Dock the panel on the left so the built camp stays visible on the
  // right: shift the camera so Rowan and the camp sit in the right third.
  panel.style.left = '24px';
  panel.style.transform = 'translate(0, -50%)';
  panel.style.width = '520px';
  game.renderer.camX = Math.max(0, game.renderer.camX - 260);
  game.time = 21.7;
  return game;
}

// Inventory: the bag open over a stocked camp — resources, 12 goals with
// counters, 12 achievements, and a well-fed survivor at dusk.
function stageBag(seed, canvas) {
  const game = new Game(canvas, seed);
  game.screen = 'play';
  game.world.time = 0.5;
  game.world.day = 3;
  game.world.weather = 'clear';
  const cx = game.world.camp.x;
  const cy = game.world.camp.y;
  placeRowan(game, cx + 60, cy + 140);
  game.player.hp = 96;
  game.player.hunger = 82;
  game.player.thirst = 77;
  game.player.stamina = 88;
  game.player.warmth = 91;
  stockPlayer(game, {
    wood: 31, stone: 22, flint: 6, fibre: 14, berry: 9, mushroom: 5,
    fish: 4, meat: 3, hide: 4, herb: 3, stew: 2, roast: 1, bandage: 3, torch: 2, arrow: 5, waterskin: 1,
  });
  game.stats.wood = 31;
  game.stats.stone = 22;
  game.stats.campfires = 2;
  game.stats.axes = 1;
  game.stats.eaten = 6;
  game.stats.fish = 4;
  game.stats.shelters = 1;
  game.stats.nights = 2;
  game.stats.crafted = 9;
  game.stats.wolves = 3;
  game.stats.walls = 3;
  game.stats.cooked = 2;
  game.stats.rabbits = 4;
  game.stats.built = 6;
  game.stats.day3 = 1;
  game.goalsDone = new Set(['wood10', 'fire', 'axe', 'eat3', 'fish2', 'shelter', 'night1', 'craft5', 'wolves3', 'walls3', 'cook', 'day3']);
  game.achievementsDone = new Set(['first_fire', 'lumberjack', 'well_fed', 'angler', 'hunter', 'wolf_slayer', 'builder', 'night_owl', 'master_crafter']);
  const pit = game.world.structures.find((s) => s.kind === 'firepit');
  if (pit) { pit.lit = true; pit.kind = 'campfire'; }
  game.world.structures.push(
    { kind: 'shelter', x: cx - 130, y: cy - 40, built: true },
    { kind: 'bedroll', x: cx - 90, y: cy + 10, built: true },
  );
  game.buildBagPanel();
  const panel = document.getElementById('bag-panel');
  panel.classList.remove('hidden');
  // Dock the panel on the left so the stocked camp and Rowan stay visible
  // on the right: shift the camera so the camp sits in the right third.
  panel.style.left = '24px';
  panel.style.transform = 'translate(0, -50%)';
  panel.style.width = '520px';
  game.renderer.camX = Math.max(0, game.renderer.camX - 260);
  game.time = 33.9;
  return game;
}

export function stageShot(name, seed, canvas) {
  if (name === 'night') return stageNight(seed, canvas);
  if (name === 'build') return stageBuild(seed, canvas);
  if (name === 'bag') return stageBag(seed, canvas);
  return stageDay(seed, canvas);
}
