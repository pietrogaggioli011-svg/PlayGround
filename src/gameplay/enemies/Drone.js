// Drone: vola in cerchio attorno all'eroe (anche in quota), si inclina nelle virate e spara
// colpi di plasma dopo aver caricato l'occhio. Abbattuto, precipita ed esplode.
import * as THREE from 'three';
import { ENEMIES } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, damp, rand } from '../../core/MathUtils.js';
import { Enemy } from './Enemy.js';

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const BOLT = [2.2, 0.9, 3.2];
const BOLT_C = new THREE.Color(1.2, 0.5, 1.8);

export class Drone extends Enemy {
  constructor(game) {
    super(game, 'drone', ENEMIES.drone);
    this.flying = true;
    this.hitHeights = [0.5];
    this.eye = new THREE.Object3D();
    this.eye.position.set(0, 0, 0.7);
    this.model.body.add(this.eye);
  }

  onActivate() {
    this.orbitA = Math.random() * Math.PI * 2;
    this.orbitDir = Math.random() < 0.5 ? -1 : 1;
    this.alt = rand(...this.def.altitude);
    this.fireT = rand(1.5, 3);
    this.tilt = new THREE.Vector2();
  }

  aimPoint(out) { return out.set(this.position.x, this.position.y + 0.45, this.position.z); }

  think(dt, h) {
    const d = this.def;
    this.fireT -= dt;
    this.orbitA += this.orbitDir * dt * (d.speed / d.orbit) * 0.6;
    // quota: sopra il suolo, oppure poco sopra l'eroe se vola
    const baseY = Math.max(this.groundY + this.alt, h.pos.y + (h.grounded ? this.alt * 0.6 : 2.5));
    tmp.set(h.pos.x + Math.cos(this.orbitA) * d.orbit, baseY, h.pos.z + Math.sin(this.orbitA) * d.orbit);
    tmp.sub(this.position);
    const dist = tmp.length();
    const sp = Math.min(d.speed, dist * 1.6);
    this.wish.copy(tmp).multiplyScalar(dist > 0.01 ? sp / dist : 0);
    if (this.blocked) { this.orbitDir *= -1; this.wish.y += 6; }
    this.steer(dt, 3);
    this.faceHero(dt, 6);
    if (this.fireT <= 0) {
      if (this.lineOfSight(h)) this.shoot(h); else this.fireT = 0.5;
    }
  }

  lineOfSight(h) {
    this.eye.getWorldPosition(tmp2);
    h.chest(tmp);
    tmp.sub(tmp2);
    const len = tmp.length();
    tmp.divideScalar(len);
    const hit = this.game.collision.raycast(tmp2.x, tmp2.y, tmp2.z, tmp.x, tmp.y, tmp.z, len - 0.5, {});
    return !hit && len < 70;
  }

  shoot(h) {
    const d = this.def;
    this.startAttack({
      name: 'shoot', windup: d.windup, strike: 0.1, recover: 0.5,
      onWindup(a, dt) {
        this.faceHero(dt, 14);
        this.steer(dt, 2);
        this.eye.getWorldPosition(tmp2);
        this.game.vfx.emit({ pos: tmp2, count: 1, exact: true, life: [0.05, 0.08], size: [0.4 + this.tele, 0.6 + this.tele * 1.2], color: BOLT, drag: 0 });
      },
      onStrike() {
        this.eye.getWorldPosition(tmp2);
        h.chest(tmp);
        const t = tmp2.distanceTo(tmp) / d.projectileSpeed;
        tmp.addScaledVector(h.vel, t * 0.5);
        tmp.x += rand(-0.7, 0.7); tmp.y += rand(-0.4, 0.4); tmp.z += rand(-0.7, 0.7);
        const dir = tmp.sub(tmp2).normalize().clone();
        const g = this.game;
        g.projectiles.fire({
          owner: 'enemy', type: 'plasma', pos: tmp2.clone(), dir, speed: d.projectileSpeed, radius: 0.3, life: 3,
          color: BOLT, size: 0.9, trail: { width: 0.14, life: 0.15, color: BOLT_C, minDist: 0.5 },
          onHit: ({ point, normal, heroHit, box }) => {
            g.vfx.energyImpact(point, BOLT, 0.6, normal);
            if (heroHit) {
              if (g.hero.takeDamage(d.damage, { knock: dir.clone().multiplyScalar(3), from: point.clone(), attacker: this, kind: 'ranged', dir, point })) EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.15 });
            } else if (box?.tag === 'car') g.props.damageBox(box, 6, point);
          },
        });
        g.audio?.play('plasma', tmp2);
        this.vel.addScaledVector(dir, -3);
      },
      onStrikeUpdate(a, dt) { this.steer(dt, 2); },
    });
  }

  updateVisuals(dt) {
    super.updateVisuals(dt);
    const b = this.model.body;
    if (this.state === 'dead') {
      b.rotation.z += dt * 9;
      b.rotation.x = damp(b.rotation.x, 0.9, 3, dt);
      if (Math.random() < 0.7) this.game.vfx.emit({ smoke: true, pos: this.position, count: 1, exact: true, speed: [0.5, 1.5], life: [0.8, 1.4], size: [0.6, 1], sizeEnd: 2.5, color: [0.15, 0.14, 0.14], alpha: 0.6, drag: 1 });
      return;
    }
    // inclinazione in base alla velocità laterale/frontale + leggero ondeggiamento
    const fx = Math.sin(this.yaw); const fz = Math.cos(this.yaw);
    const fwd = this.vel.x * fx + this.vel.z * fz;
    const side = this.vel.x * fz - this.vel.z * fx;
    b.rotation.x = damp(b.rotation.x, clamp(fwd * 0.04, -0.4, 0.4), 5, dt);
    b.rotation.z = damp(b.rotation.z, clamp(-side * 0.05, -0.6, 0.6), 5, dt);
    b.position.y = Math.sin(this.time * 3 + this.id) * 0.12;
    if (this.state === 'stagger') b.rotation.z += Math.sin(this.time * 30) * 0.1;
    // getto sotto il drone
    if (Math.random() < 0.5) {
      tmp.set(this.position.x, this.position.y - 0.35 + b.position.y, this.position.z);
      this.game.vfx.emit({ pos: tmp, count: 1, exact: true, dir: tmp2.set(0, -1, 0), spread: 0.15, speed: [2, 4], life: [0.06, 0.12], size: [0.3, 0.45], color: BOLT, drag: 2 });
    }
  }

  onWallSlam(speed) { if (this.state === 'dead') this.deadT = 99; else super.onWallSlam(speed); }

  updateDead(dt) {
    // precipita e scoppia all'impatto (o dopo 3 s)
    this.deadT += dt;
    this.vel.y -= 4 * dt;
    if (this.position.y <= this.groundY + 0.2 || this.deadT > 3) {
      this.aimPoint(tmp);
      this.game.vfx.explosion(tmp, 0.6, { floor: this.groundY });
      EventBus.emit(Events.EXPLOSION, { pos: tmp.clone(), size: 0.55 });
      this.game.combat.damageRadius(tmp, 3.5, { damage: 25, knockForce: 8, launch: 5, type: 'explosion', source: 'world' });
      this.deactivate();
    }
  }
}
