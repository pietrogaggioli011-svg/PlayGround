// Predone: fanteria corpo a corpo. Insegue, gira attorno all'eroe se non è il suo turno,
// colpisce con le lame (anticipazione ben visibile) e salta contro l'eroe in volo basso.
import * as THREE from 'three';
import { ENEMIES } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, rand } from '../../core/MathUtils.js';
import { Enemy } from './Enemy.js';

const tmp = new THREE.Vector3();

const P = {
  wind: { offsetY: -0.12, spine: [0.25, 0.5, 0], chest: [0, 0.3, 0], uArmR: [0.4, 0, -1.6], fArmR: [-1.6, 0, 0], uArmL: [-0.5, 0, 0.5], fArmL: [-1.2, 0, 0], thighL: [-0.5, 0, 0.1], shinL: [0.6, 0, 0], thighR: [0.3, 0, -0.1], shinR: [0.4, 0, 0] },
  strike: { offsetY: -0.18, spine: [0.45, -0.6, 0], chest: [0.1, -0.4, 0], uArmR: [-1.4, 0, 0.6], fArmR: [-0.2, 0, 0], uArmL: [0.3, 0, 0.6], fArmL: [-0.8, 0, 0], thighL: [-0.9, 0, 0.1], shinL: [0.8, 0, 0], thighR: [0.5, 0, -0.1], shinR: [0.3, 0, 0] },
  leapWind: { offsetY: -0.4, spine: [0.7, 0, 0], neck: [-0.5, 0, 0], uArmL: [0.8, 0, 0.6], uArmR: [0.8, 0, -0.6], thighL: [-1.3, 0, 0.2], shinL: [1.8, 0, 0], thighR: [-1.2, 0, -0.2], shinR: [1.7, 0, 0] },
  leap: { spine: [-0.2, 0, 0], neck: [-0.3, 0, 0], uArmL: [-2.8, 0, 0.3], fArmL: [-0.3, 0, 0], uArmR: [-2.8, 0, -0.3], fArmR: [-0.3, 0, 0], thighL: [-0.6, 0, 0.1], shinL: [1.2, 0, 0], thighR: [0.2, 0, -0.1], shinR: [0.6, 0, 0] },
  idle: { offsetY: -0.08, spine: [0.3, 0, 0], chest: [0.1, 0, 0], neck: [-0.35, 0, 0], uArmL: [-0.3, 0, 0.35], fArmL: [-0.9, 0, 0], uArmR: [-0.3, 0, -0.35], fArmR: [-0.9, 0, 0], thighL: [-0.25, 0, 0.12], shinL: [0.45, 0, 0], thighR: [-0.25, 0, -0.12], shinR: [0.45, 0, 0] },
};

export class Grunt extends Enemy {
  constructor(game) { super(game, 'grunt', ENEMIES.grunt); }

  idle(t) {
    const b = Math.sin(t * 2.2) * 0.04;
    return { ...P.idle, chest: [0.1 + b, 0, 0] };
  }

  think(dt, h) {
    const d = this.def;
    const to = this.toHero(tmp);
    const dist = to.length();
    const heroAlt = h.pos.y - this.position.y;
    to.divideScalar(dist || 1);
    this.taunting = false;

    // Eroe in volo: si avvicina e salta se è abbastanza basso, altrimenti lo provoca da sotto.
    if (heroAlt > 2.2) {
      if (heroAlt < 6.5 && dist < 7 && this.cooldown <= 0 && this.grounded) { this.leap(h); return; }
      const want = dist > 5 ? d.speed : 0;
      this.wish.set(to.x * want, 0, to.z * want);
      this.taunting = dist < 8;
      this.steer(dt, 8);
      this.faceHero(dt, 8);
      return;
    }

    const engage = d.range + 0.6;
    if (dist < engage + 0.4 && this.cooldown <= 0 && this.requestToken()) { this.slash(h); return; }

    // Senza turno d'attacco: gira attorno all'eroe a distanza di sicurezza.
    let speed = d.speed;
    const ring = this.hasToken ? 0 : 4.2;
    this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafeT = rand(1.2, 2.8); this.strafeDir *= -1; }
    if (dist > ring + 1.5) {
      this.wish.set(to.x, 0, to.z);
    } else if (dist < ring - 0.8) {
      this.wish.set(-to.x * 0.6, 0, -to.z * 0.6);
      speed *= 0.6;
    } else {
      this.wish.set(-to.z * this.strafeDir, 0, to.x * this.strafeDir).multiplyScalar(0.5);
      speed *= 0.55;
    }
    // se bloccato da un ostacolo prova a scivolare di lato
    if (this.blocked) this.wish.add(tmp.set(-to.z * this.strafeDir, 0, to.x * this.strafeDir));
    this.wish.normalize().multiplyScalar(speed);
    this.steer(dt, 9);
    this.faceHero(dt, 9);
  }

  slash() {
    const d = this.def;
    this.startAttack({
      name: 'slash', windup: d.windup, strike: 0.16, recover: d.recover,
      onWindup(a, dt) { this.faceHero(dt, 7); this.vel.multiplyScalar(Math.exp(-8 * dt)); },
      onStrike() {
        const fx = Math.sin(this.yaw); const fz = Math.cos(this.yaw);
        this.vel.x = fx * 9; this.vel.z = fz * 9;
        this.game.audio?.play('whoosh', this.position, { pitch: 1.6 });
        const hit = this.hitHero(d.range, 1.0, d.damage, 7, 2.5);
        if (hit) this.hitFx();
      },
      onStrikeUpdate(a, dt) { this.vel.multiplyScalar(Math.exp(-10 * dt)); },
    });
  }

  leap(h) {
    const d = this.def;
    this.startAttack({
      name: 'leap', windup: 0.45, strike: 0.6, recover: 0.6,
      onWindup(a, dt) { this.faceHero(dt, 10); this.vel.multiplyScalar(Math.exp(-8 * dt)); },
      onStrike(a) {
        tmp.set(h.pos.x - this.position.x, 0, h.pos.z - this.position.z);
        const dist = tmp.length();
        tmp.normalize();
        const up = clamp(Math.sqrt(2 * 30 * Math.max(1, h.pos.y - this.position.y + 0.5)), 9, 17);
        this.vel.set(tmp.x * Math.min(12, dist * 2.2), up, tmp.z * Math.min(12, dist * 2.2));
        this.grounded = false;
        this.position.y += 0.05;
        a.hit = false;
        this.game.audio?.play('whoosh', this.position, { pitch: 1.2 });
      },
      onStrikeUpdate(a) {
        if (a.hit) return;
        const hh = this.game.hero;
        tmp.subVectors(hh.pos, this.position);
        if (tmp.length() < 2.2) {
          a.hit = true;
          if (hh.takeDamage(d.damage, { knock: tmp.normalize().multiplyScalar(6).setY(-4), from: this.position.clone(), attacker: this, kind: 'melee' })) this.hitFx();
        }
      },
    });
  }

  hitFx() {
    const h = this.game.hero;
    h.chest(tmp);
    this.game.vfx.sparks(tmp, [3, 1.6, 0.6], 12);
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.22 });
  }

  attackPose(a, atk) {
    if (!atk) return;
    if (atk.name === 'slash') {
      if (atk.phase === 'windup') { a.apply(P.wind); a.lambda = 9; } else { a.apply(P.strike); a.lambda = atk.phase === 'strike' ? 30 : 6; }
    } else if (atk.phase === 'windup') { a.apply(P.leapWind); a.lambda = 10; } else { a.apply(P.leap); a.lambda = 12; }
  }
}
