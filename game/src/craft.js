// Ashenvale — crafting, building, goals and achievements.
//
// Recipes turn gathered resources into tools, food and shelter. Goals are
// the quest list the player works through; achievements are the permanent
// record, each with a counter so progress is always visible. Both lists are
// data, not code paths: the game checks them by id.

// item -> display name, icon glyph (drawn as text), blurb.
export const ITEMS = {
  wood: { name: 'Wood', icon: '🪵', blurb: 'Cut from pines and oaks.' },
  stone: { name: 'Stone', icon: '🪨', blurb: 'Knocked from crag rock.' },
  flint: { name: 'Flint', icon: '🔶', blurb: 'Sharp grey stone from the crags.' },
  fibre: { name: 'Fibre', icon: '🌾', blurb: 'Twisted reed and grass fibre.' },
  berry: { name: 'Berries', icon: '🫐', blurb: 'Sweet meadow berries. Eat raw.' },
  mushroom: { name: 'Mushroom', icon: '🍄', blurb: 'Pinewood mushrooms. Eat raw.' },
  fish: { name: 'Fish', icon: '🐟', blurb: 'Caught at the lakeshore.' },
  meat: { name: 'Raw Meat', icon: '🥩', blurb: 'Cook it at a campfire first.' },
  hide: { name: 'Hide', icon: '🦌', blurb: 'Rabbit hide. Warm and tough.' },
  herb: { name: 'Herbs', icon: '🌿', blurb: 'Healing herbs from the meadow.' },
  stew: { name: 'Berry Stew', icon: '🍲', blurb: 'Cooked berries and herbs. +45 hunger.' },
  roast: { name: 'Roast Meat', icon: '🍖', blurb: 'Cooked over fire. +38 hunger, +8 health.' },
  bandage: { name: 'Bandage', icon: '🩹', blurb: 'Fibre and herbs. +30 health.' },
  torch: { name: 'Torch', icon: '🔥', blurb: 'Light for the long night.' },
  arrow: { name: 'Arrows ×5', icon: '🏹', blurb: 'Flint-tipped arrows for the bow.' },
  waterskin: { name: 'Waterskin', icon: '💧', blurb: 'Carry lake water. Drink with Q.' },
};

// Every craftable: id, name, cost, what it gives, where it goes.
export const RECIPES = [
  { id: 'campfire', name: 'Campfire', cost: { wood: 5, stone: 3 }, gives: 'place', blurb: 'Light, warmth and a place to cook. Needs open ground.' },
  { id: 'axe', name: 'Stone Axe', cost: { stone: 2, wood: 1, fibre: 1 }, gives: 'tool', blurb: 'Chops trees in one swing instead of three.' },
  { id: 'spear', name: 'Wooden Spear', cost: { wood: 2, flint: 1 }, gives: 'tool', blurb: 'Long reach. Hunts rabbits and keeps wolves back.' },
  { id: 'bow', name: 'Bow', cost: { wood: 3, fibre: 2 }, gives: 'tool', blurb: 'Shoot arrows with a mouse click.' },
  { id: 'arrows', name: 'Arrows ×5', cost: { wood: 1, flint: 1 }, gives: 'arrow', blurb: 'Five flint-tipped arrows.' },
  { id: 'rod', name: 'Fishing Rod', cost: { wood: 2, fibre: 2 }, gives: 'tool', blurb: 'Fish at the lakeshore with a click.' },
  { id: 'torch', name: 'Torch', cost: { wood: 1, fibre: 1 }, gives: 'torch', blurb: 'A handheld flame. Wolves hate it.' },
  { id: 'lantern', name: 'Lantern', cost: { flint: 2, fibre: 1, wood: 1 }, gives: 'lantern', blurb: 'Steady light that never burns out.' },
  { id: 'shelter', name: 'Shelter', cost: { wood: 8, fibre: 4 }, gives: 'place', blurb: 'A roof against rain and cold. Restores warmth.' },
  { id: 'bedroll', name: 'Bedroll', cost: { fibre: 4, hide: 2 }, gives: 'place', blurb: 'Sleep to skip the night — and heal.' },
  { id: 'wall_wood', name: 'Wooden Wall', cost: { wood: 4 }, gives: 'place', blurb: 'Blocks wolves. Build a ring around camp.' },
  { id: 'wall_stone', name: 'Stone Wall', cost: { stone: 4 }, gives: 'place', blurb: 'Tougher than wood. Wolves cannot pass.' },
  { id: 'trap', name: 'Snare Trap', cost: { fibre: 2, wood: 1 }, gives: 'place', blurb: 'Catches a rabbit overnight. Check it at dawn.' },
  { id: 'pot', name: 'Cooking Pot', cost: { stone: 3, flint: 1 }, gives: 'pot', blurb: 'Lets you cook stew at any campfire.' },
  { id: 'stew', name: 'Berry Stew', cost: { berry: 3, herb: 1 }, gives: 'stew', needs: 'fire', blurb: 'Needs a lit campfire nearby.' },
  { id: 'roast', name: 'Roast Meat', cost: { meat: 1 }, gives: 'roast', needs: 'fire', blurb: 'Needs a lit campfire nearby.' },
  { id: 'bandage', name: 'Bandage', cost: { fibre: 2, herb: 1 }, gives: 'bandage', blurb: 'Press 4 to use. +30 health.' },
  { id: 'waterskin', name: 'Waterskin', cost: { hide: 1, fibre: 1 }, gives: 'waterskin', blurb: 'Fill it at the lake, drink with Q.' },
];

// Can the player afford this recipe right now?
export function canCraft(player, recipe, nearFire) {
  if (recipe.needs === 'fire' && !nearFire) return { ok: false, why: 'Needs a lit campfire nearby' };
  for (const [item, n] of Object.entries(recipe.cost)) {
    if (!player.has(item, n)) return { ok: false, why: `Needs ${n} ${ITEMS[item].name}` };
  }
  return { ok: true };
}

// The 12 quests: id, text, target count, and which stat counts toward it.
// Quests are checked after every action that bumps a stat, so progress is
// always live; the bag panel shows each counter as have/target.
export const GOALS = [
  { id: 'wood10', text: 'Gather 10 wood', target: 10, stat: 'wood' },
  { id: 'fire', text: 'Build a campfire', target: 1, stat: 'campfires' },
  { id: 'axe', text: 'Craft a stone axe', target: 1, stat: 'axes' },
  { id: 'eat3', text: 'Eat 3 berries or mushrooms', target: 3, stat: 'eaten' },
  { id: 'fish2', text: 'Catch 2 fish', target: 2, stat: 'fish' },
  { id: 'shelter', text: 'Build a shelter', target: 1, stat: 'shelters' },
  { id: 'night1', text: 'Survive the first night', target: 1, stat: 'nights' },
  { id: 'craft5', text: 'Craft 5 items', target: 5, stat: 'crafted' },
  { id: 'wolves3', text: 'Drive off 3 wolves', target: 3, stat: 'wolves' },
  { id: 'walls3', text: 'Build 3 walls', target: 3, stat: 'walls' },
  { id: 'cook', text: 'Cook a stew or roast', target: 1, stat: 'cooked' },
  { id: 'day3', text: 'Survive to Day 3', target: 1, stat: 'day3' },
];

// The 12 achievements: id, name, target, stat, blurb.
export const ACHIEVEMENTS = [
  { id: 'first_fire', name: 'First Fire', target: 1, stat: 'campfires', blurb: 'Light a campfire.' },
  { id: 'lumberjack', name: 'Lumberjack', target: 50, stat: 'wood', blurb: 'Gather 50 wood.' },
  { id: 'stone_age', name: 'Stone Age', target: 30, stat: 'stone', blurb: 'Gather 30 stone.' },
  { id: 'well_fed', name: 'Well Fed', target: 10, stat: 'eaten', blurb: 'Eat 10 times.' },
  { id: 'angler', name: 'Angler', target: 5, stat: 'fish', blurb: 'Catch 5 fish.' },
  { id: 'hunter', name: 'Hunter', target: 5, stat: 'rabbits', blurb: 'Hunt 5 rabbits.' },
  { id: 'wolf_slayer', name: 'Wolf Slayer', target: 5, stat: 'wolves', blurb: 'Drive off 5 wolves.' },
  { id: 'builder', name: 'Builder', target: 5, stat: 'built', blurb: 'Build 5 structures.' },
  { id: 'night_owl', name: 'Night Owl', target: 3, stat: 'nights', blurb: 'Survive 3 nights.' },
  { id: 'master_crafter', name: 'Master Crafter', target: 10, stat: 'crafted', blurb: 'Craft 10 items.' },
  { id: 'home', name: 'Home Sweet Home', target: 1, stat: 'homestead', blurb: 'Shelter, bedroll and a lit fire.' },
  { id: 'veteran', name: 'Ashenvale Veteran', target: 1, stat: 'day5', blurb: 'Survive to Day 5.' },
];

// Fresh stats object: every counter goals and achievements read.
export function freshStats() {
  return {
    wood: 0, stone: 0, campfires: 0, axes: 0, eaten: 0, fish: 0,
    shelters: 0, nights: 0, crafted: 0, wolves: 0, walls: 0, cooked: 0,
    rabbits: 0, built: 0, homestead: 0, day3: 0, day5: 0,
  };
}

// Check goals and achievements against stats; returns newly unlocked ids.
export function checkUnlocks(game) {
  const unlocked = [];
  for (const g of GOALS) {
    if (!game.goalsDone.has(g.id) && (game.stats[g.stat] || 0) >= g.target) {
      game.goalsDone.add(g.id);
      unlocked.push({ kind: 'goal', id: g.id, text: g.text });
    }
  }
  for (const a of ACHIEVEMENTS) {
    if (!game.achievementsDone.has(a.id) && (game.stats[a.stat] || 0) >= a.target) {
      game.achievementsDone.add(a.id);
      unlocked.push({ kind: 'achievement', id: a.id, text: a.name });
    }
  }
  return unlocked;
}
