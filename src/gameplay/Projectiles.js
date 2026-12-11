// Proiettili in pool (repulsori, missili, plasma alieno). Collisioni a segmento contro
// bersagli, eroe, edifici, auto e suolo; effetti visivi generati dal sistema VFX.
import * as THREE from 'three';
import { clamp } from '../core/MathUtils.js';

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const segDir = new THREE.Vector3();

export class ProjectileSystem {
  constructor(game) {
    this.game = game;
    this.pool = Array.from({ length: 180 }, () => ({
      active: false, pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), hitInfo: {},
    }));
  }

  fire(o) {
    const p = this.pool.find((x) => !x.active);
    if (!p) return null;
    p.active = true;
    p.owner = o.owner || 'hero';
    p.type = o.type || 'bolt';
    p.pos.copy(o.pos);
    p.prev.copy(o.pos);
    p.vel.copy(o.dir).normalize().multiplyScalar(o.speed);
    p.speed = o.speed;
    p.maxSpeed = o.maxSpeed || o.speed;
    p.accel = o.accel || 0;
    p.radius = o.radius ?? 0.25;
    p.life = o.life ?? 2;
    p.age = 0;
    p.color = o.color || [1, 1, 1];
    p.size = o.size ?? 0.8;
    p.target = o.target || null;
    p.turn = o.turn || 0;
    p.homingDelay = o.homingDelay || 0;
    p.wobble = o.wobble || 0;
    p.wobblePhase = Math.random() * 10;
    p.onHit = o.onHit || null;
    p.smokeTrail = !!o.smokeTrail;
    p.skip = o.skip || null;
    p.trail = null;
    if (o.trail) {
      p.trail = this.game.vfx.trail(o.trail);
      p.trail.head = p.pos;
    }
    return p;
  }

  kill(p) {
    p.active = false;
    if (p.trail) { p.trail.detach(); p.trail.head = null; p.trail = null; }
  }

  update(dt) {
    const g = this.game;
    const vfx = g.vfx;
    for (const p of this.pool) {
      if (!p.active) continue;
      p.age += dt;
      p.life -= dt;
      if (p.life <= 0) { this.explodeAtEnd(p); continue; }
      // Guida verso il bersaglio (missili)
      if (p.target && p.age > p.homingDelay) {
        if (p.target.alive) {
          p.target.aimPoint(tmp);
          tmp.sub(p.pos);
          const dist = tmp.length();
          tmp.divideScalar(dist || 1).multiplyScalar(p.speed);
          // la virata si stringe con il tempo e vicino al bersaglio (niente orbite attorno al nemico)
          const turn = p.turn * (1 + (p.age - p.homingDelay) * 3) * (dist < 12 ? 2.5 : 1);
          p.vel.lerp(tmp, clamp(turn * dt, 0, 1));
        }
      }
      if (p.accel) p.speed = Math.min(p.maxSpeed, p.speed + p.accel * dt);
      if (p.wobble && p.age < 0.5) {
        p.vel.x += Math.sin(p.age * 18 + p.wobblePhase) * p.wobble * dt;
        p.vel.y += Math.cos(p.age * 15 + p.wobblePhase) * p.wobble * dt;
      }
      p.vel.setLength(p.speed);
      p.prev.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);

      // Effetti di volo
      const c = p.color;
      vfx.emit({ pos: p.pos, count: 1, exact: true, life: [0.05, 0.07], size: [p.size, p.size], sizeEnd: 0.6, color: c, drag: 0 });
      if (p.type === 'missile') {
        vfx.emit({ pos: p.pos, count: 1, exact: true, dir: tmp2.copy(p.vel).normalize().negate(), spread: 0.2, speed: [3, 6], life: [0.08, 0.16], size: [0.5, 0.8], color: [4, 2.2, 0.8], color2: [1, 0.3, 0.05], drag: 3 });
        vfx.emit({ smoke: true, pos: p.pos, count: 1, exact: true, speed: [0.2, 0.8], life: [0.8, 1.5], size: [0.5, 0.8], sizeEnd: 3, color: [0.55, 0.55, 0.56], alpha: 0.5, drag: 1 });
      }

      // Collisioni
      segDir.subVectors(p.pos, p.prev);
      const len = segDir.length();
      if (len < 1e-6) continue;
      segDir.divideScalar(len);
      const world = g.collision.raycast(p.prev.x, p.prev.y, p.prev.z, segDir.x, segDir.y, segDir.z, len, p.hitInfo);
      let worldD = world ? world.dist : Infinity;
      if (p.owner === 'hero') {
        const th = g.combat.segmentHit(p.prev, p.pos, p.radius, p.skip);
        if (th && th.dist < worldD) { this.resolve(p, th.point, segDir.clone().negate(), th.target, null); continue; }
      } else {
        const h = g.hero;
        if (h && h.alive) {
          for (const hy of [0.6, 1.35]) {
            tmp.set(h.pos.x, h.pos.y + hy, h.pos.z).sub(p.prev);
            const proj = clamp(tmp.dot(segDir), 0, len);
            tmp2.copy(p.prev).addScaledVector(segDir, proj);
            const r = 0.6 + p.radius;
            if (tmp2.distanceToSquared(tmp.add(p.prev)) < r * r && proj < worldD) { worldD = -1; this.resolve(p, tmp2.clone(), segDir.clone().negate(), null, null, true); break; }
          }
          if (!p.active) continue;
        }
      }
      if (world) {
        const normal = new THREE.Vector3(world.nx, world.ny, world.nz);
        this.resolve(p, new THREE.Vector3(world.x, world.y, world.z), normal, null, world.box);
      }
    }
  }

  resolve(p, point, normal, target, box, heroHit = false) {
    p.pos.copy(point);
    if (p.onHit) p.onHit({ point, normal, target, box, heroHit, projectile: p });
    this.kill(p);
  }

  // Missili e plasma che esauriscono la vita esplodono/svaniscono.
  explodeAtEnd(p) {
    if (p.type === 'missile' && p.onHit) p.onHit({ point: p.pos.clone(), normal: new THREE.Vector3(0, 1, 0), target: null, box: null, expired: true, projectile: p });
    this.kill(p);
  }

  reset() { for (const p of this.pool) if (p.active) this.kill(p); }
}
