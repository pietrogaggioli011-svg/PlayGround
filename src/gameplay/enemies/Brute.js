// Bruto: lento e corazzato (solo i colpi pesanti lo fanno barcollare). Due attacchi telegrafati:
// SCHIANTO a terra (anello rosso che si allarga) e CARICA in linea retta (sbatte contro i muri
// e resta stordito: è il momento per colpirlo).
import * as THREE from 'three';
import { ENEMIES } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { rand } from '../../core/MathUtils.js';
import { Enemy } from './Enemy.js';

const tmp = new THREE.Vector3();
const RED = new THREE.Color(1.6, 0.18, 0.1);

const P = {
  slamWind: { offsetY: 0.08, spine: [-0.35, 0, 0], chest: [-0.2, 0, 0], neck: [0.2, 0, 0], uArmL: [-2.7, 0, 0.35], fArmL: [-0.6, 0, 0], uArmR: [-2.7, 0, -0.35], fArmR: [-0.6, 0, 0], thighL: [-0.2, 0, 0.15], shinL: [0.3, 0, 0], thighR: [-0.2, 0, -0.15], shinR: [0.3, 0, 0] },
  slam: { offsetY: -0.45, spine: [0.7, 0, 0], chest: [0.3, 0, 0], neck: [-0.4, 0, 0], uArmL: [-1.2, 0, 0.15], fArmL: [-0.1, 0, 0], uArmR: [-1.2, 0, -0.15], fArmR: [-0.1, 0, 0], thighL: [-0.9, 0, 0.2], shinL: [1.0, 0, 0], thighR: [0.2, 0, -0.2], shinR: [0.6, 0, 0] },
  chargeWind: { offsetY: -0.25, spine: [0.55, 0, 0], chest: [0.2, 0, 0], neck: [-0.5, 0, 0], uArmL: [0.5, 0, 0.5], fArmL: [-1, 0, 0], uArmR: [0.5, 0, -0.5], fArmR: [-1, 0, 0], thighL: [-0.8, 0, 0.1], shinL: [0.9, 0, 0], thighR: [0.4, 0, -0.1], shinR: [0.6, 0, 0] },
  idle: { offsetY: -0.12, spine: [0.3, 0, 0], chest: [0.15, 0, 0], neck: [-0.3, 0, 0], uArmL: [-0.15, 0, 0.35], fArmL: [-0.5, 0, 0], uArmR: [-0.15, 0, -0.35], fArmR: [-0.5, 0, 0], thighL: [-0.15, 0, 0.12], shinL: [0.3, 0, 0], thighR: [-0.15, 0, -0.12], shinR: [0.3, 0, 0] },
};

export class Brute extends Enemy {
  constructor(game) {
    super(game, 'brute', ENEMIES.brute);
    this.hitHeights = [0.3, 0.65, 0.88];
  }

  onActivate() { this.chargeCd = rand(3, 6); this.stepAcc = 0; }

  idle(t) {
    const b = Math.sin(t * 1.4) * 0.05;
    return { ...P.idle, chest: [0.15 + b, 0, 0] };
  }

  think(dt, h) {
    const d = this.def;
    this.chargeCd -= dt;
    const to = this.toHero(tmp);
    const dist = to.length();
    to.divideScalar(dist || 1);
    const heroAlt = h.pos.y - this.position.y;

    if (dist < d.range + 1.4 && this.cooldown <= 0 && heroAlt < 3.5) { this.slam(); return; }
    if (dist > 10 && dist < 30 && this.chargeCd <= 0 && heroAlt < 3) { this.charge(); return; }

    const want = dist > d.range ? d.speed : 0;
    this.wish.set(to.x * want, 0, to.z * want);
    if (this.blocked) this.wish.add(tmp.set(-to.z, 0, to.x).multiplyScalar(d.speed));
    this.steer(dt, 5);
    this.faceHero(dt, 4);
    // passi pesanti
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.stepAcc += hs * dt;
    if (this.stepAcc > 2.2) {
      this.stepAcc = 0;
      EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.06 * this.game.vfx.proximity(this.position, 25) });
      this.game.audio?.play('footstep', this.position, { kind: 'heavy' });
    }
  }

  slam() {
    const d = this.def;
    this.startAttack({
      name: 'slam', windup: d.windup, strike: 0.15, recover: d.recover,
      onWindup(a, dt) {
        this.faceHero(dt, 5);
        this.vel.multiplyScalar(Math.exp(-6 * dt));
        if (!a.ring) {
          a.ring = this.game.vfx.ring(tmp.set(this.position.x, this.groundY + 0.07, this.position.z), { color: RED, radius: d.slamRadius, r0: 0.5, duration: d.windup, opacity: 0.8, grow: true });
          this.game.audio?.play('charge', this.position);
        }
      },
      onStrike() {
        const g = this.game;
        const fx = Math.sin(this.yaw); const fz = Math.cos(this.yaw);
        const p = tmp.set(this.position.x + fx * 1.4, this.groundY, this.position.z + fz * 1.4);
        g.vfx.groundImpact(p, d.slamRadius * 0.8, { debris: 22, ringColor: new THREE.Color(1.3, 0.4, 0.25) });
        g.vfx.flash(p, 0xff5530, 30, 16, 0.25);
        EventBus.emit(Events.EXPLOSION, { pos: p.clone(), size: 0.8 });
        EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.6 * g.vfx.proximity(p, 35) });
        const h = g.hero;
        tmp.subVectors(h.pos, this.position);
        const dist = Math.hypot(tmp.x, tmp.z);
        if (dist < d.slamRadius && h.pos.y - this.groundY < 2.6) {
          tmp.y = 0;
          tmp.normalize().multiplyScalar(12).setY(8);
          h.takeDamage(d.damage * (dist < d.slamRadius * 0.5 ? 1 : 0.65), { knock: tmp.clone(), from: this.position.clone(), attacker: this, kind: 'heavy' });
        }
        g.props.damageRadius(p, d.slamRadius * 0.6, 30);
        g.city.knockLamp(p.x, p.z, d.slamRadius * 0.7, 0, 0);
      },
      onCancel(a) { a.ring?.stop(); },
    });
  }

  charge() {
    const d = this.def;
    this.startAttack({
      name: 'charge', windup: 0.85, strike: 1.5, recover: 0.6,
      onWindup(a, dt) {
        this.faceHero(dt, 8);
        this.vel.multiplyScalar(Math.exp(-8 * dt));
        if (Math.random() < 0.3) this.game.vfx.dustPuff(this.position, 1);
      },
      onStrike(a) {
        a.dir = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        a.hit = false;
        this.game.audio?.play('whoosh', this.position, { pitch: 0.6 });
        EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.15 * this.game.vfx.proximity(this.position, 30) });
      },
      onStrikeUpdate(a, dt) {
        const g = this.game;
        this.vel.x = a.dir.x * d.chargeSpeed;
        this.vel.z = a.dir.z * d.chargeSpeed;
        if (Math.random() < 0.6) g.vfx.dustPuff(this.position, 1);
        const h = g.hero;
        if (!a.hit && h.pos.distanceTo(this.position) < this.radius + 1.4 && h.pos.y - this.position.y < 2.5) {
          a.hit = true;
          if (h.takeDamage(d.damage * 0.8, { knock: a.dir.clone().multiplyScalar(18).setY(7), from: this.position.clone(), attacker: this, kind: 'heavy' })) {
            EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.5 });
            g.audio?.play('punch', h.pos, { heavy: true });
          }
        }
        // auto travolte
        g.props.damageRadius(tmp.copy(this.position).setY(1), 2.2, 60);
        // contro un muro: si stordisce
        if (this.blocked && a.t > 0.15) {
          this.interruptAttack();
          this.chargeCd = rand(6, 9);
          this.cooldown = 1.5;
          this.vel.set(-a.dir.x * 4, 0, -a.dir.z * 4);
          this.setState('stagger');
          this.stateT = -1.4; // stordimento prolungato
          g.vfx.groundImpact(tmp.copy(this.position), 3, { debris: 12 });
          g.audio?.play('explosion', this.position, { size: 0.6 });
          EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.45 * g.vfx.proximity(this.position, 30) });
        }
      },
      onEnd() { this.chargeCd = rand(7, 11); },
    });
  }

  onTelegraph() {
    if (this.attack?.name === 'charge' && Math.random() < 0.4) {
      this.aimPoint(tmp);
      this.game.vfx.emit({ pos: tmp, count: 1, exact: true, jitter: 0.8, life: [0.15, 0.3], size: [0.2, 0.4], color: [2.6, 0.4, 0.2], drag: 2, up: 2 });
    }
  }

  attackPose(a, atk) {
    if (!atk) return;
    if (atk.name === 'slam') {
      if (atk.phase === 'windup') { a.apply(P.slamWind); a.lambda = 5; } else { a.apply(P.slam); a.lambda = atk.phase === 'strike' ? 28 : 4; }
    } else if (atk.phase === 'windup') {
      a.apply(P.chargeWind); a.lambda = 8;
    } else {
      // corsa a testa bassa
      this.phase += 14 * (1 / 60);
      const s = Math.sin(this.phase * 1.6);
      a.apply(P.chargeWind);
      a.target.thighL[0] = -0.9 * s - 0.3; a.target.thighR[0] = 0.9 * s - 0.3;
      a.target.shinL[0] = 0.6 + Math.max(0, s) * 0.8; a.target.shinR[0] = 0.6 + Math.max(0, -s) * 0.8;
      a.lambda = 16;
    }
  }
}
