// Ashenvale — creatures.
//
// The player (Rowan, the ember-keeper), the wolves that hunt at night, and
// the rabbits that feed the player. Wolf behaviour is a small state
// machine — ROAM, STALK, CHASE, ATTACK, FLEE — so the threat reads on
// screen: a wolf that has seen you turns, lowers its head and runs.

import { randFloat, pick, clamp } from './rng.js';

// Wolf AI states.
export const WOLF = {
  ROAM: 'roam',
  STALK: 'stalk',
  CHASE: 'chase',
  ATTACK: 'attack',
  FLEE: 'flee',
};

export class Player {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.name = 'Rowan';
    this.title = 'the ember-keeper';
    this.hp = 100;
    this.maxHp = 100;
    this.hunger = 100;
    this.thirst = 100;
    this.stamina = 100;
    this.warmth = 100;
    this.dir = 1; // facing: 1 right, -1 left
    this.moving = false;
    this.sprinting = false;
    this.rollT = 0; // dodge roll timer
    this.rollDx = 0;
    this.rollDy = 0;
    this.swingT = 0; // attack swing timer
    this.swingKind = '';
    this.hurtT = 0;
    this.healT = 0;
    this.speed = 165;
    this.tool = 'axe'; // axe | spear | bow | rod | hands
    this.inv = {
      wood: 0, stone: 0, flint: 0, fibre: 0, berry: 0, mushroom: 0,
      fish: 0, meat: 0, hide: 0, herb: 0, stew: 0, roast: 0,
      bandage: 0, torch: 0, arrow: 0, waterskin: 0,
    };
    this.hotbar = ['axe', 'spear', 'stew', 'bandage', 'torch'];
    this.selected = 0;
  }

  get selectedTool() {
    return this.hotbar[this.selected];
  }

  add(item, n) {
    this.inv[item] = (this.inv[item] || 0) + n;
  }

  has(item, n) {
    return (this.inv[item] || 0) >= n;
  }

  take(item, n) {
    if (!this.has(item, n)) return false;
    this.inv[item] -= n;
    return true;
  }

  // Eat something: restores hunger (and a little health for cooked food).
  eat(item) {
    const food = { berry: 12, mushroom: 8, fish: 16, stew: 45, roast: 38, meat: 6 };
    if (!food[item] || !this.has(item, 1)) return false;
    if (item === 'meat') return false; // raw meat must be cooked first
    this.take(item, 1);
    this.hunger = clamp(this.hunger + food[item], 0, 100);
    if (item === 'stew' || item === 'roast') this.hp = clamp(this.hp + 8, 0, this.maxHp);
    return true;
  }

  drink() {
    if (!this.has('waterskin', 1)) return false;
    this.thirst = clamp(this.thirst + 40, 0, 100);
    return true;
  }

  useBandage() {
    if (!this.has('bandage', 1)) return false;
    this.take('bandage', 1);
    this.hp = clamp(this.hp + 30, 0, this.maxHp);
    this.healT = 0.6;
    return true;
  }
}

export class Wolf {
  constructor(x, y, alpha) {
    this.kind = 'wolf';
    this.x = x;
    this.y = y;
    this.alpha = !!alpha;
    this.hp = alpha ? 60 : 35;
    this.maxHp = this.hp;
    this.state = WOLF.ROAM;
    this.stateT = 0;
    this.dir = 1;
    this.speed = alpha ? 150 : 135;
    this.targetX = x;
    this.targetY = y;
    this.attackCd = 0;
    this.hurtT = 0;
    this.howlT = 0;
    this.name = alpha ? 'Dire Wolf' : 'Grey Wolf';
  }

  // One AI step. `game` gives access to the player, the world and the rng.
  step(dt, game) {
    const p = game.player;
    const d = Math.hypot(p.x - this.x, p.y - this.y);
    this.stateT += dt;
    if (this.attackCd > 0) this.attackCd -= dt;
    if (this.hurtT > 0) this.hurtT -= dt;

    const nearFire = game.nearestLitFire(this.x, this.y, 130);
    const dawn = game.world.isDawn();

    switch (this.state) {
      case WOLF.ROAM: {
        if (dawn || this.hp < this.maxHp * 0.3) { this.setState(WOLF.FLEE); break; }
        if (d < 340 && !nearFire) { this.setState(WOLF.STALK); break; }
        if (this.stateT > 3 || Math.hypot(this.targetX - this.x, this.targetY - this.y) < 20) {
          this.targetX = this.x + randFloat(game.rng, -220, 220);
          this.targetY = this.y + randFloat(game.rng, -220, 220);
          this.stateT = 0;
        }
        this.walkToward(this.targetX, this.targetY, this.speed * 0.35, dt, game);
        break;
      }
      case WOLF.STALK: {
        if (dawn || this.hp < this.maxHp * 0.3) { this.setState(WOLF.FLEE); break; }
        if (d > 420 || nearFire) { this.setState(WOLF.ROAM); break; }
        // Circle at a distance, head low, closing in slowly.
        const want = 170;
        const ang = Math.atan2(this.y - p.y, this.x - p.x) + dt * 0.5;
        const tx = p.x + Math.cos(ang) * want;
        const ty = p.y + Math.sin(ang) * want;
        this.walkToward(tx, ty, this.speed * 0.55, dt, game);
        if (d < 210 || this.stateT > 4) this.setState(WOLF.CHASE);
        break;
      }
      case WOLF.CHASE: {
        if (dawn || this.hp < this.maxHp * 0.3) { this.setState(WOLF.FLEE); break; }
        if (d > 520) { this.setState(WOLF.ROAM); break; }
        if (nearFire && d > 150) { this.setState(WOLF.STALK); break; }
        this.walkToward(p.x, p.y, this.speed, dt, game);
        if (d < 44) this.setState(WOLF.ATTACK);
        break;
      }
      case WOLF.ATTACK: {
        this.face(p.x, p.y);
        if (this.attackCd <= 0 && d < 56) {
          this.attackCd = 1.1;
          game.hurtPlayer(this.alpha ? 14 : 9, this);
        }
        if (d > 90) this.setState(WOLF.CHASE);
        if (dawn || this.hp < this.maxHp * 0.3) this.setState(WOLF.FLEE);
        break;
      }
      case WOLF.FLEE: {
        // Run away from the player, toward the map edge. Once the wolf is
        // far enough off it despawns (dead = ran off, not slain: no loot).
        const ang = Math.atan2(this.y - p.y, this.x - p.x);
        this.walkToward(this.x + Math.cos(ang) * 300, this.y + Math.sin(ang) * 300, this.speed * 1.25, dt, game);
        if (this.stateT > 5 || d > 700) this.dead = true; // ran off
        break;
      }
    }
    this.x = clamp(this.x, 30, game.worldW - 30);
    this.y = clamp(this.y, 30, game.worldH - 30);
  }

  setState(s) {
    if (this.state !== s) {
      this.state = s;
      this.stateT = 0;
    }
  }

  face(tx, ty) {
    this.dir = tx >= this.x ? 1 : -1;
  }

  walkToward(tx, ty, speed, dt, game) {
    const d = Math.hypot(tx - this.x, ty - this.y);
    if (d < 1) return;
    const vx = ((tx - this.x) / d) * speed * dt;
    const vy = ((ty - this.y) / d) * speed * dt;
    const nx = this.x + vx;
    const ny = this.y + vy;
    if (!game.world.blocked(nx, this.y)) this.x = nx;
    if (!game.world.blocked(this.x, ny)) this.y = ny;
    this.face(tx, ty);
  }

  damage(amount, game) {
    this.hp -= amount;
    this.hurtT = 0.25;
    if (this.hp <= 0) {
      this.dead = true;
      game.onWolfSlain(this);
    } else if (this.hp < this.maxHp * 0.35) {
      this.setState(WOLF.FLEE);
    } else {
      this.setState(WOLF.CHASE);
    }
  }
}

export class Rabbit {
  constructor(x, y) {
    this.kind = 'rabbit';
    this.x = x;
    this.y = y;
    this.hp = 6;
    this.state = 'graze';
    this.stateT = 0;
    this.dir = 1;
    this.targetX = x;
    this.targetY = y;
    this.hopT = 0;
  }

  step(dt, game) {
    const p = game.player;
    const d = Math.hypot(p.x - this.x, p.y - this.y);
    this.stateT += dt;
    this.hopT += dt;
    if (d < 130) this.state = 'flee';
    else if (this.state === 'flee' && d > 260) this.state = 'graze';

    if (this.state === 'flee') {
      const ang = Math.atan2(this.y - p.y, this.x - p.x);
      const sp = 190;
      this.x += Math.cos(ang) * sp * dt;
      this.y += Math.sin(ang) * sp * dt;
      this.dir = Math.cos(ang) >= 0 ? 1 : -1;
    } else {
      if (this.stateT > 2.5) {
        this.stateT = 0;
        this.targetX = this.x + randFloat(game.rng, -90, 90);
        this.targetY = this.y + randFloat(game.rng, -90, 90);
      }
      const dd = Math.hypot(this.targetX - this.x, this.targetY - this.y);
      if (dd > 8) {
        this.x += ((this.targetX - this.x) / dd) * 26 * dt;
        this.y += ((this.targetY - this.y) / dd) * 26 * dt;
        this.dir = this.targetX >= this.x ? 1 : -1;
      }
    }
    this.x = clamp(this.x, 30, game.worldW - 30);
    this.y = clamp(this.y, 30, game.worldH - 30);
  }

  damage(amount, game) {
    this.hp -= amount;
    if (this.hp <= 0) {
      this.dead = true;
      game.onRabbitSlain(this);
    } else {
      this.state = 'flee';
      this.stateT = 0;
    }
  }
}
