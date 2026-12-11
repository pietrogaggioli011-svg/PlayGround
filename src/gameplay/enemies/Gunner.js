// Tiratore: mantiene la distanza, si sposta lateralmente e spara colpi di plasma.
// Prima di sparare punta il cannone con un mirino laser (avviso leggibile per schivare).
import * as THREE from 'three';
import { ENEMIES } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, rand } from '../../core/MathUtils.js';
import { Enemy } from './Enemy.js';

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const LASER = new THREE.Color(1.6, 0.25, 0.2);
const BOLT = [0.6, 3.2, 1.5];
const BOLT_C = new THREE.Color(0.35, 1.6, 0.8);

const P = {
  aim: { spine: [0.05, 0.15, 0], chest: [0, 0.15, 0], neck: [0, -0.3, 0], uArmR: [-1.5, -0.3, 0.1], fArmR: [-0.05, 0, 0], uArmL: [-0.9, 0, -0.2], fArmL: [-1.1, 0, 0], thighL: [-0.4, 0, 0.12], shinL: [0.5, 0, 0], thighR: [0.2, 0, -0.12], shinR: [0.3, 0, 0], offsetY: -0.08 },
  recoil: { spine: [-0.15, 0.15, 0], chest: [-0.1, 0.15, 0], uArmR: [-1.9, -0.3, 0.1], fArmR: [-0.4, 0, 0], uArmL: [-0.9, 0, -0.2], fArmL: [-1.1, 0, 0] },
};

export class Gunner extends Enemy {
  constructor(game) {
    super(game, 'gunner', ENEMIES.gunner);
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, -0.75, 0);
    this.rig.j.fArmR.add(this.muzzle);
  }

  onActivate() { this.fireT = rand(1.2, 2.6); this.laser = null; }

  think(dt, h) {
    const d = this.def;
    const to = this.toHero(tmp);
    const dist = to.length();
    to.divideScalar(dist || 1);
    this.fireT -= dt;
    this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafeT = rand(1.4, 3); this.strafeDir *= -1; }

    let speed = d.speed;
    if (dist > d.rangeMax) this.wish.set(to.x, 0, to.z);
    else if (dist < d.rangeMin) this.wish.set(-to.x, 0, -to.z);
    else { this.wish.set(-to.z * this.strafeDir, 0, to.x * this.strafeDir); speed *= 0.6; }
    if (this.blocked) { this.strafeDir *= -1; this.strafeT = rand(1, 2); }
    this.wish.normalize().multiplyScalar(speed);
    this.steer(dt, 7);
    this.faceHero(dt, 8);

    if (this.fireT <= 0 && dist < d.rangeMax + 18 && this.lineOfSight(h)) this.shoot(h);
    else if (this.fireT <= 0) this.fireT = 0.4;
  }

  lineOfSight(h) {
    this.aimPoint(tmp2);
    h.chest(tmp);
    tmp.sub(tmp2);
    const len = tmp.length();
    tmp.divideScalar(len);
    const hit = this.game.collision.raycast(tmp2.x, tmp2.y, tmp2.z, tmp.x, tmp.y, tmp.z, len - 0.5, {});
    return !hit || hit.box === 'ground';
  }

  aimAt(h, out, lead) {
    h.chest(out);
    out.y -= 0.1;
    if (lead) out.addScaledVector(h.vel, lead);
    return out;
  }

  shoot(h) {
    const d = this.def;
    this.startAttack({
      name: 'shoot', windup: d.windup, strike: 0.12, recover: 0.4,
      onWindup(a, dt) {
        this.faceHero(dt, 12);
        this.vel.multiplyScalar(Math.exp(-6 * dt));
        this.muzzle.getWorldPosition(tmp2);
        const target = this.aimAt(h, tmp, 0);
        if (!a.laser) a.laser = this.game.vfx.beam(tmp2, target, { manual: true, radius: 0.025, color: LASER, flicker: 0.3 });
        a.laser.set(tmp2, target, 0.02 + a.t / a.windup * 0.04);
        if (Math.random() < 0.5) this.game.vfx.emit({ pos: tmp2, count: 1, exact: true, life: [0.05, 0.08], size: [0.3, 0.6], color: BOLT, drag: 0 });
      },
      onStrike(a) {
        a.laser?.stop();
        this.muzzle.getWorldPosition(tmp2);
        const dist = tmp2.distanceTo(h.pos);
        const target = this.aimAt(h, tmp, (dist / d.projectileSpeed) * 0.6);
        // piccola imprecisione
        target.x += rand(-0.6, 0.6); target.y += rand(-0.3, 0.5); target.z += rand(-0.6, 0.6);
        this.fireBolt(tmp2, target, d.damage, d.projectileSpeed);
      },
      onCancel(a) { a.laser?.stop(); },
    });
  }

  fireBolt(from, target, damage, speed) {
    const g = this.game;
    const dir = tmp.subVectors(target, from).normalize().clone();
    g.projectiles.fire({
      owner: 'enemy', type: 'plasma', pos: from.clone(), dir, speed, radius: 0.32, life: 3,
      color: BOLT, size: 1.0, trail: { width: 0.16, life: 0.16, color: BOLT_C, minDist: 0.5 },
      onHit: ({ point, normal, heroHit, box }) => {
        g.vfx.energyImpact(point, BOLT, 0.7, normal);
        if (heroHit) {
          if (g.hero.takeDamage(damage, { knock: dir.clone().multiplyScalar(4).setY(1), from: from.clone(), attacker: this, kind: 'ranged', dir, point })) EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.18 });
        } else if (box?.tag === 'car') g.props.damageBox(box, 8, point);
        else if (box === 'ground') g.vfx.decal(point, 0.9, 6, 0x111111);
      },
    });
    g.vfx.flash(from, 0x66ffaa, 6, 8, 0.08);
    g.audio?.play('plasma', from);
  }

  attackPose(a, atk) {
    if (!atk) return;
    if (atk.phase === 'recover' && atk.t < 0.15) { a.apply(P.recoil); a.lambda = 25; } else { a.apply(P.aim); a.lambda = 12; }
    // il cannone segue l'altezza dell'eroe
    const h = this.game.hero;
    const dy = h.pos.y + 1.2 - (this.position.y + 1.4);
    const dx = Math.hypot(h.pos.x - this.position.x, h.pos.z - this.position.z);
    a.target.uArmR[0] -= clamp(Math.atan2(dy, dx), -0.8, 1.2);
  }
}

export { BOLT, BOLT_C };
