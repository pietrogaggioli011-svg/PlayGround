// Classe base degli eroi: fisica con collisioni, salute, energia, invulnerabilità e mira.
import * as THREE from 'three';
import { WORLD, CAMERA, COMBAT } from '../core/Constants.js';
import { EventBus, Events } from '../core/EventBus.js';
import { GameState } from '../core/GameState.js';
import { clamp } from '../core/MathUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

export class Hero {
  constructor(game, def) {
    this.game = game;
    this.def = def;
    this.id = def.id;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.health = def.maxHealth;
    this.energy = def.maxEnergy;
    this.alive = true;
    this.grounded = true;
    this.groundY = 0;
    this.iframes = 0;
    this.lastDamage = -99;
    this.time = 0;
    this.flinch = 0;
    this.wallNormal = new THREE.Vector3();
    this.cooldowns = {};
    this.abilities = []; // descrittori per l'HUD: { key, label, icon, cooldown, max, cost, ready }
    this.tmpV = new THREE.Vector3();
    this.tmpV2 = new THREE.Vector3();
  }

  get position() { return this.pos; }

  spawn(pos, yaw = Math.PI) {
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.health = this.def.maxHealth;
    this.energy = this.def.maxEnergy;
    this.alive = true;
    this.iframes = 0;
    this.cooldowns = {};
    EventBus.emit(Events.HERO_SPAWN, { hero: this });
  }

  // Integra posizione e velocità contro il mondo di collisione.
  integrate(dt, gravity = true) {
    const p = this.pos;
    const v = this.vel;
    if (gravity && !this.grounded) v.y -= WORLD.GRAVITY * dt;
    p.addScaledVector(v, dt);
    const B = WORLD.BOUNDS;
    if (p.x > B) { p.x = B; v.x = Math.min(0, v.x); }
    if (p.x < -B) { p.x = -B; v.x = Math.max(0, v.x); }
    if (p.z > B) { p.z = B; v.z = Math.min(0, v.z); }
    if (p.z < -B) { p.z = -B; v.z = Math.max(0, v.z); }
    if (p.y > WORLD.CEILING) { p.y = WORLD.CEILING; v.y = Math.min(0, v.y); }
    const col = this.game.collision;
    this.hitWall = col.resolveCircle(p, this.def.radius, this.def.height, this.wallNormal);
    if (this.hitWall) {
      const vn = v.dot(this.wallNormal);
      if (vn < 0) {
        v.addScaledVector(this.wallNormal, -vn);
        this.onWallHit?.(this.wallNormal, -vn);
      }
    }
    const gy = col.groundHeight(p.x, p.z, p.y, this.def.radius * 0.6);
    this.groundY = gy;
    const was = this.grounded;
    if (p.y <= gy + 0.01) {
      const impact = -v.y;
      p.y = gy;
      if (v.y < 0) v.y = 0;
      this.grounded = true;
      if (!was) this.onLand?.(impact);
    } else if (was && gravity && v.y <= 0 && p.y - gy < 0.35) {
      p.y = gy; // aderisce ai piccoli gradini in discesa
      this.grounded = true;
    } else {
      this.grounded = false;
    }
  }

  regen(dt, energyRegen = true) {
    if (energyRegen) this.energy = Math.min(this.def.maxEnergy, this.energy + this.def.energyRegen * dt);
    if (this.time - this.lastDamage > this.def.healthRegenDelay) {
      this.health = Math.min(this.def.maxHealth, this.health + this.def.healthRegen * dt);
    }
  }

  spendEnergy(cost) {
    if (this.energy < cost) return false;
    this.energy -= cost;
    return true;
  }

  cooldownReady(name) { return (this.cooldowns[name] || 0) <= 0; }
  setCooldown(name, t) { this.cooldowns[name] = t; }
  tickCooldowns(dt) { for (const k in this.cooldowns) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt); }

  // Danno ricevuto. Restituisce false se schivato grazie all'invulnerabilità.
  takeDamage(amount, info = {}) {
    if (!this.alive || GameState.mode !== 'playing') return false;
    if (this.iframes > 0) {
      if (this.time - (this.dashTime ?? -99) < COMBAT.PERFECT_DODGE_WINDOW + 0.25) EventBus.emit(Events.HERO_PERFECT_DODGE, { hero: this });
      return false;
    }
    if (this.blockDamage) {
      const r = this.blockDamage(amount, info);
      if (r === false) return false;
      if (typeof r === 'number') amount = r;
    }
    this.health -= amount;
    this.lastDamage = this.time;
    this.flinch = 0.28;
    if (info.knock) this.vel.add(info.knock);
    EventBus.emit(Events.HERO_DAMAGED, { hero: this, amount, from: info.from || null });
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      EventBus.emit(Events.HERO_DIED, { hero: this });
    }
    return true;
  }

  chest(out) { return out.set(this.pos.x, this.pos.y + 1.35, this.pos.z); }

  // Punto mirato: bersaglio agganciato, altrimenti raggio dal centro schermo con assistenza alla mira.
  aimPoint(out, origin, range = 200) {
    const lock = this.game.combat?.lockTarget;
    if (lock && lock.alive) return lock.aimPoint(out);
    const cam = this.game.cameraRig;
    const ro = this.tmpV.copy(cam.camera.position);
    const rd = cam.camera.getWorldDirection(this.tmpV2);
    const assisted = this.game.combat?.assistTarget(ro, rd, origin, range);
    if (assisted) return assisted.aimPoint(out);
    const hit = this.game.collision.raycast(ro.x, ro.y, ro.z, rd.x, rd.y, rd.z, range, {});
    const enemyHit = this.game.combat?.raycastEnemies(ro, rd, range);
    let dist = hit ? hit.dist : range;
    if (enemyHit && enemyHit.dist < dist) dist = enemyHit.dist;
    return out.copy(ro).addScaledVector(rd, dist);
  }

  faceYawToward(target, dt, lambda = 14) {
    const want = Math.atan2(target.x - this.pos.x, target.z - this.pos.z);
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * (1 - Math.exp(-lambda * dt));
  }

  cameraProfile() {
    return { distance: CAMERA.DIST_GROUND, height: CAMERA.PIVOT_HEIGHT, air: false, boost: 0 };
  }

  healthFrac() { return clamp(this.health / this.def.maxHealth, 0, 1); }
  energyFrac() { return clamp(this.energy / this.def.maxEnergy, 0, 1); }

  dispose() {
    this.rig?.root.removeFromParent();
  }
}

export { UP };
