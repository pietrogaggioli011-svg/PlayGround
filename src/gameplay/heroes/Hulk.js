// Hulk: forza bruta. Super salto caricato (tieni Spazio), atterraggi che spaccano l'asfalto,
// carica furiosa che travolge nemici e auto, combo di pugni con schianto finale, pugno devastante
// caricato, battito di mani (onda d'urto conica) e Rabbia (più danni, meno danni subiti).
import * as THREE from 'three';
import { HEROES, COMBAT } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, lerp, rand } from '../../core/MathUtils.js';
import { mirror } from '../Rig.js';
import { MeleeHero } from './MeleeHero.js';
import { buildHulk } from '../models/HeroModels.js';

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const DUST = [0.48, 0.44, 0.38];
const GREEN = [1.0, 2.2, 0.8];
const RAGE_C = new THREE.Color(1.6, 0.35, 0.2);

const POSES = {
  stance: {
    offsetY: -0.08, spine: [0.22, 0, 0], chest: [0.1, 0, 0], neck: [-0.28, 0, 0],
    uArmL: [0.05, 0, 0.42], fArmL: [-0.55, 0, 0], uArmR: [0.05, 0, -0.42], fArmR: [-0.55, 0, 0],
    thighL: [-0.18, 0, 0.12], shinL: [0.32, 0, 0], thighR: [-0.18, 0, -0.12], shinR: [0.32, 0, 0],
  },
  h1w: {
    offsetY: -0.15, spine: [0.3, 0.5, 0], chest: [0.1, 0.3, 0], uArmL: [-0.25, 0, 0.95], fArmL: [-1.7, 0, 0], uArmR: [-0.7, 0, -0.35], fArmR: [-1.6, 0, 0],
    thighL: [-0.3, 0, 0.14], shinL: [0.4, 0, 0], thighR: [0.2, 0, -0.12], shinR: [0.4, 0, 0],
  },
  h1s: {
    offsetY: -0.18, spine: [0.32, -0.55, 0], chest: [0.12, -0.35, 0], uArmL: [-1.5, 0, -0.32], fArmL: [-0.25, 0, 0], uArmR: [-0.4, 0, -0.5], fArmR: [-1.8, 0, 0],
    thighL: [-0.55, 0, 0.16], shinL: [0.55, 0, 0], thighR: [0.38, 0, -0.12], shinR: [0.35, 0, 0],
  },
  h3w: {
    offsetY: 0.04, spine: [-0.38, 0, 0], chest: [-0.22, 0, 0], neck: [0.1, 0, 0],
    uArmL: [-2.85, 0, -0.32], fArmL: [-0.7, 0, 0], uArmR: [-2.85, 0, 0.32], fArmR: [-0.7, 0, 0],
    thighL: [-0.15, 0, 0.12], shinL: [0.2, 0, 0], thighR: [-0.15, 0, -0.12], shinR: [0.2, 0, 0],
  },
  h3s: {
    offsetY: -0.42, spine: [0.75, 0, 0], chest: [0.32, 0, 0], neck: [-0.45, 0, 0],
    uArmL: [-0.95, 0, -0.28], fArmL: [-0.2, 0, 0], uArmR: [-0.95, 0, 0.28], fArmR: [-0.2, 0, 0],
    thighL: [-1.1, 0, 0.2], shinL: [1.2, 0, 0], thighR: [-0.2, 0, -0.18], shinR: [1.0, 0, 0],
  },
  h4w: {
    offsetY: -0.42, spine: [0.5, 0.45, 0], chest: [0.15, 0.25, 0], uArmR: [0.6, 0, -0.45], fArmR: [-1.25, 0, 0], uArmL: [-0.8, 0, 0.55], fArmL: [-1.4, 0, 0],
    thighL: [-1.0, 0, 0.18], shinL: [1.3, 0, 0], thighR: [-0.3, 0, -0.15], shinR: [1.1, 0, 0],
  },
  h4s: {
    offsetY: 0.08, spine: [-0.28, -0.45, 0], chest: [-0.12, -0.25, 0], neck: [-0.35, 0, 0], uArmR: [-2.8, 0, 0.18], fArmR: [-0.35, 0, 0], uArmL: [0.4, 0, 0.65], fArmL: [-0.9, 0, 0],
    thighL: [-0.25, 0, 0.1], shinL: [0.2, 0, 0], thighR: [0.45, 0, -0.1], shinR: [0.5, 0, 0], footR: [0.6, 0, 0],
  },
  heavyCharge: {
    offsetY: -0.28, spine: [0.22, 0.7, 0], chest: [0.02, 0.4, 0], uArmR: [0.85, 0, -0.55], fArmR: [-1.95, 0, 0], uArmL: [-1.25, 0, 0.45], fArmL: [-0.85, 0, 0],
    thighL: [-0.75, 0, 0.16], shinL: [0.85, 0, 0], thighR: [0.5, 0, -0.12], shinR: [0.6, 0, 0],
  },
  heavyStrike: {
    offsetY: -0.24, spine: [0.38, -0.72, 0], chest: [0.12, -0.42, 0], uArmR: [-1.55, 0, 0.18], fArmR: [-0.02, 0, 0], uArmL: [0.5, 0, 0.75], fArmL: [-1.2, 0, 0],
    thighL: [-1.05, 0, 0.16], shinL: [0.85, 0, 0], thighR: [0.62, 0, -0.12], shinR: [0.3, 0, 0],
  },
  clapWind: {
    offsetY: -0.05, spine: [-0.25, 0, 0], chest: [-0.25, 0, 0], neck: [-0.1, 0, 0],
    uArmL: [-0.25, 0, 1.45], fArmL: [-0.35, 0, 0], uArmR: [-0.25, 0, -1.45], fArmR: [-0.35, 0, 0],
  },
  clapStrike: {
    offsetY: -0.2, spine: [0.32, 0, 0], chest: [0.15, 0, 0], neck: [-0.3, 0, 0],
    uArmL: [-1.5, 0, -0.22], fArmL: [-0.1, 0, 0], uArmR: [-1.5, 0, 0.22], fArmR: [-0.1, 0, 0],
    thighL: [-0.55, 0, 0.16], shinL: [0.6, 0, 0], thighR: [0.25, 0, -0.14], shinR: [0.45, 0, 0],
  },
  roar: {
    offsetY: -0.2, spine: [-0.3, 0, 0], chest: [-0.35, 0, 0], neck: [-0.55, 0, 0],
    uArmL: [0.15, 0, 0.95], fArmL: [-1.7, 0, 0], uArmR: [0.15, 0, -0.95], fArmR: [-1.7, 0, 0],
    thighL: [-0.45, 0, 0.25], shinL: [0.6, 0, 0], thighR: [-0.45, 0, -0.25], shinR: [0.6, 0, 0],
  },
  superCrouch: {
    offsetY: -0.5, spine: [0.65, 0, 0], chest: [0.2, 0, 0], neck: [-0.55, 0, 0],
    uArmL: [0.85, 0, 0.35], fArmL: [-0.3, 0, 0], uArmR: [0.85, 0, -0.35], fArmR: [-0.3, 0, 0],
    thighL: [-1.45, 0, 0.18], shinL: [1.75, 0, 0], footL: [0.2, 0, 0], thighR: [-1.45, 0, -0.18], shinR: [1.75, 0, 0], footR: [0.2, 0, 0],
  },
  leap: {
    spine: [0.15, 0, 0], neck: [-0.2, 0, 0], uArmL: [-2.6, 0, 0.4], fArmL: [-0.3, 0, 0], uArmR: [-2.6, 0, -0.4], fArmR: [-0.3, 0, 0],
    thighL: [0.25, 0, 0.1], shinL: [0.35, 0, 0], footL: [0.7, 0, 0], thighR: [0.4, 0, -0.1], shinR: [0.6, 0, 0], footR: [0.7, 0, 0],
  },
  rampage: {
    offsetY: -0.12, spine: [0.55, 0, 0], chest: [0.2, 0, 0], neck: [-0.5, 0, 0],
    uArmL: [-0.45, 0, 0.35], fArmL: [-1.3, 0, 0], uArmR: [-0.45, 0, -0.35], fArmR: [-1.3, 0, 0],
  },
  grabSlam: {
    offsetY: -0.1, spine: [0.2, 0, 0], uArmL: [-1.4, 0, -0.2], fArmL: [-0.6, 0, 0], uArmR: [-1.4, 0, 0.2], fArmR: [-0.6, 0, 0],
  },
};
POSES.h2w = mirror(POSES.h1w);
POSES.h2s = mirror(POSES.h1s);

const FIST_TRAIL = { width: 0.42, life: 0.13, color: new THREE.Color(0.75, 0.95, 0.65), opacity: 0.55 };

export class Hulk extends MeleeHero {
  constructor(game, skin = 'classic') {
    const model = buildHulk(skin);
    super(game, HEROES.hulk, model);
    Object.assign(this.POSES, POSES);
    this.COMBO = [
      { wind: 'h1w', strike: 'h1s', t: [0.13, 0.07, 0.1, 0.16], joint: 'handL', trail: { ...FIST_TRAIL, joint: 'handL' }, arc: 1.1 },
      { wind: 'h2w', strike: 'h2s', t: [0.12, 0.07, 0.1, 0.16], joint: 'handR', trail: { ...FIST_TRAIL, joint: 'handR' }, arc: 1.1 },
      { wind: 'h3w', strike: 'h3s', t: [0.2, 0.08, 0.14, 0.2], joint: 'handR', trail: { ...FIST_TRAIL, joint: 'handR' }, arc: 1.2, heavy: true },
      { wind: 'h4w', strike: 'h4s', t: [0.2, 0.08, 0.18, 0.28], joint: 'handR', trail: { ...FIST_TRAIL, joint: 'handR', width: 0.55 }, arc: 1.0, stop: 1.6 },
    ];
    this.COUNTER = { wind: 'heavyCharge', strike: 'heavyStrike', damage: 95, trail: { ...FIST_TRAIL, joint: 'handR', width: 0.6 } };
    this.FINISHER = {
      t: [0.16, 0.22, 0.1, 0.5], poses: ['grabSlam', 'h3w', 'h3s'],
      onStart() { this.game.audio?.play('roar', this.pos); },
      onStrike(target, p) {
        this.groundShock(6.5, 60, 16, 6);
        this.game.vfx.explosion(p, 0.5, { floor: this.groundY });
        this.game.vfx.sphere(p, { color: new THREE.Color(0.8, 1.2, 0.6), radius: 7, duration: 0.5 });
        this.game.audio?.play('landing', this.pos, { hard: true });
      },
    };
    this.dodgeFaces = true;
    this.hurtSound = 'punch';
    this.rageT = 0;
    this.abilities = [
      { key: 'SX', label: 'Pugni', icon: 'punch' },
      { key: 'DX', label: 'Devastante', icon: 'smash' },
      { key: 'Q', label: 'Battito', icon: 'clap', cooldown: () => this.cooldowns.clap || 0, max: this.def.clap.cooldown, cost: this.def.clap.energy },
      { key: 'E', label: 'Rabbia', icon: 'rage', cooldown: () => this.cooldowns.rage || 0, max: this.def.rage.cooldown, cost: this.def.rage.energy, available: () => this.rageT <= 0 },
      { key: '⇧', label: 'Schivata', icon: 'dash', cooldown: () => this.cooldowns.dodge || 0, max: this.def.dodge.cooldown },
      { key: 'R', label: 'Parata', icon: 'guard' },
      { key: 'F', label: 'Finisher', icon: 'finisher', available: () => !!this.game.combat?.finisherCandidate },
    ];
  }

  onSpawn() {
    this.rageT = 0;
    this.chargeT = 0;
    this.chargingHeavy = false;
    this.chargingJump = false;
    this.jumpCharge = 0;
    this.rampageHit = new Set();
    this.rampageT = 0;
    this.setRage(false);
  }

  locomotionStyle() { return { armSwing: 0.55, lean: 0.12, runLean: 0.35 }; }

  // ---------------------------------------------------------------- super salto
  jump() {
    if (this.chargingJump) return;
    this.chargingJump = true;
    this.jumpCharge = 0;
  }

  onJumpRelease(input, cam) { if (this.chargingJump) this.launchJump(cam); }

  launchJump(cam) {
    const J = this.def.jump;
    this.chargingJump = false;
    const k = clamp((this.jumpCharge - J.superMin) / (J.superMax - J.superMin), 0, 1);
    if (this.jumpCharge < J.superMin) { super.jump(); return; }
    const f = cam.forward;
    const fwd = lerp(J.superForward[0], J.superForward[1], k);
    this.vel.set(f.x * fwd, lerp(J.superUp[0], J.superUp[1], k), f.z * fwd);
    this.yaw = Math.atan2(f.x, f.z);
    this.grounded = false;
    this.mode = 'air';
    this.jumps = 1;
    this.pos.y += 0.1;
    this.superLeap = true;
    const g = this.game;
    const p = v1.set(this.pos.x, this.groundY, this.pos.z);
    g.vfx.groundImpact(p, 3 + k * 3, { debris: 8 + Math.round(k * 10) });
    g.vfx.ring(v2.copy(p).setY(p.y + 0.06), { color: new THREE.Color(1, 0.95, 0.85), radius: 6 + k * 5, duration: 0.45, opacity: 0.7 });
    g.audio?.play('jump', this.pos, { heavy: true });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.25 + k * 0.25 });
    EventBus.emit(Events.HERO_TAKEOFF, { hero: this, pos: this.pos.clone(), sound: false });
    if (k > 0.6) EventBus.emit(Events.CAMERA_ZOOM, { amount: -0.2, duration: 0.6 });
  }

  // ---------------------------------------------------------------- aggiornamento specifico
  updateHero(dt, input, cam) {
    const g = this.game;
    if (this.chargingJump) {
      this.jumpCharge += dt;
      this.attackSlow = true;
      if (!this.grounded || this.action || this.dodgeT > 0) this.chargingJump = false;
      else {
        if (this.jumpCharge > this.def.jump.superMin) {
          const k = clamp((this.jumpCharge - this.def.jump.superMin) / (this.def.jump.superMax - this.def.jump.superMin), 0, 1);
          if (Math.random() < 0.3 + k * 0.5) g.vfx.dustPuff(v1.set(this.pos.x + rand(-1, 1), this.groundY + 0.3, this.pos.z + rand(-1, 1)), 1, DUST);
          if (k > 0.98 && Math.random() < 0.2) EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.05 });
        }
        if (this.jumpCharge > this.def.jump.superMax + 0.6) this.launchJump(cam);
      }
    }
    // Rabbia
    if (this.rageT > 0) {
      this.rageT -= dt;
      if (this.rageT <= 0) this.setRage(false);
    }
    // Carica furiosa: travolge tutto ciò che incontra
    if (this.sprinting) {
      this.rampageT -= dt;
      if (this.rampageT <= 0) {
        this.rampageT = 0.08;
        const R = this.def.rampage;
        const fwd = this.facing(v2);
        for (const t of g.combat.targets) {
          if (!t.alive || this.rampageHit.has(t)) continue;
          v1.subVectors(t.position, this.pos);
          const dy = v1.y; v1.y = 0;
          if (v1.length() - t.radius > 2.4 || Math.abs(dy) > 2.5 || v1.normalize().dot(fwd) < 0.2) continue;
          this.rampageHit.add(t);
          g.combat.applyHit(t, { damage: R.damage * this.damageMul, type: 'melee', source: 'hero', knock: fwd.clone().multiplyScalar(R.knock).add(v1.multiplyScalar(6)).setY(7), heavy: true, stagger: true, hitstop: COMBAT.HITSTOP_LIGHT });
          g.audio?.play('punch', this.pos, { heavy: true });
          EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.2 });
        }
        g.props?.damageRadius(v1.copy(this.pos).addScaledVector(fwd, 1.6).setY(this.pos.y + 1), 2.2, 40, 'hero');
        const lamp = g.city.knockLamp(this.pos.x + fwd.x * 1.5, this.pos.z + fwd.z * 1.5, 1.8, 0, 0);
        if (lamp) EventBus.emit('world:lampDown', { x: lamp.x, z: lamp.z });
      }
    } else if (this.rampageHit.size) this.rampageHit.clear();
  }

  setRage(on) {
    this.rageT = on ? this.def.rage.duration : 0;
    const R = this.def.rage;
    this.damageMul = on ? R.damageMul : 1;
    this.defenseMul = on ? R.defenseMul : 1;
    this.speedMul = on ? R.speedMul : 1;
    const m = this.model.materials;
    m.skin.emissive.copy(on ? RAGE_C : new THREE.Color(0, 0, 0)).multiplyScalar(on ? 0.12 : 0);
    m.eye.color.setRGB(...(on ? [3, 0.8, 0.4] : [0.6, 1.8, 0.5]));
  }

  // ---------------------------------------------------------------- pugno devastante (DX)
  heavyInput(dt, input, cam, busy) {
    const H = this.def.heavy;
    if (input.wasPressed('heavy') && !busy && !this.guarding && this.mode !== 'flight') {
      if (!this.grounded && this.pos.y - this.groundY > 2.2) { this.startDive(); return; }
      this.chargingHeavy = true;
      this.chargeT = 0;
      this.game.audio?.play('charge', this.pos);
    }
    if (!this.chargingHeavy) return;
    if (this.dodgeT > 0 || this.stunT > 0 || this.action) { this.chargingHeavy = false; return; }
    this.chargeT += dt;
    this.attackSlow = true;
    const lock = this.game.combat.lockTarget;
    const t = lock?.alive ? lock : this.meleeTarget(4);
    if (t) this.aimFacing = Math.atan2(t.position.x - this.pos.x, t.position.z - this.pos.z);
    else { const f = cam.forward; this.aimFacing = Math.atan2(f.x, f.z); }
    const k = clamp((this.chargeT - H.min) / (H.max - H.min), 0, 1);
    this.rig.j.handR.getWorldPosition(v1);
    if (k > 0) this.game.vfx.emit({ pos: v1, count: 1, exact: true, jitter: 0.3 + k * 0.4, speed: [-3, -1], life: [0.1, 0.2], size: [0.2, 0.4 + k * 0.5], color: this.rageT > 0 ? [2, 0.6, 0.3] : GREEN, drag: 0 });
    if (k > 0.5 && Math.random() < k * 0.4) this.game.vfx.dustPuff(v2.set(this.pos.x + rand(-1, 1), this.groundY + 0.3, this.pos.z + rand(-1, 1)), 1, DUST);
    if (!input.isDown('heavy') || this.chargeT > H.max + 1.2) {
      this.chargingHeavy = false;
      this.startHeavy(t, k);
    }
  }

  extraPose(a) {
    if (this.chargingHeavy) {
      const k = clamp(this.chargeT / 0.25, 0, 1);
      a.apply(this.POSES.heavyCharge, k);
      a.setLambda(['spine', 'chest', 'uArmL', 'fArmL', 'uArmR', 'fArmR', 'thighL', 'shinL', 'thighR', 'shinR'], 14);
    }
    if (this.chargingJump) {
      const k = clamp(this.jumpCharge / this.def.jump.superMin, 0, 1);
      a.apply(this.POSES.superCrouch, k);
      a.lambda = 14;
    }
    if (this.superLeap && !this.grounded && this.mode === 'air' && !this.diving && this.dodgeT <= 0) {
      a.apply(this.POSES.leap, clamp(this.vel.y / 10, 0, 1));
    }
    if (this.grounded) this.superLeap = false;
    if (this.sprinting && !this.action) {
      a.apply(this.POSES.rampage, 0.75);
      a.setLambda(['uArmL', 'fArmL', 'uArmR', 'fArmR'], 10);
    }
  }

  startHeavy(target, k) {
    const H = this.def.heavy;
    const g = this.game;
    this.startAction({
      name: 'heavy', melee: true, slow: true,
      phases: [
        { dur: 0.06, pose: 'heavyCharge', lambda: 30, enter() { this.lungeTarget = target; }, update(a, dt) { this.lunge(dt, 1.8, 26); } },
        {
          dur: 0.09, pose: 'heavyStrike', lambda: 50,
          enter() {
            this.beginSwing({ trail: { ...FIST_TRAIL, joint: 'handR', width: 0.7 } });
            const fwd = this.facing(new THREE.Vector3());
            const dmg = lerp(H.damage[0], H.damage[1], k) * this.damageMul;
            const radius = lerp(H.radius[0], H.radius[1], k);
            const n = g.combat.meleeArc(this.pos, fwd, this.def.melee.range + 0.6 + k * 2, 0.8, {
              damage: dmg, knockForce: 18 + k * 16, launch: 5 + k * 6, type: 'melee', source: 'hero', stagger: true, heavy: true, hitstop: COMBAT.HITSTOP_HEAVY * (1 + k),
            });
            const p = v1.copy(this.pos).addScaledVector(fwd, 2.4 + k * 1.5);
            p.y = this.groundY;
            // onda d'urto in avanti
            g.combat.damageRadius(v2.copy(p).setY(p.y + 1), radius, { damage: dmg * 0.5, knockForce: 14 + k * 12, launch: 4 + k * 5, type: 'explosion', source: 'hero', stagger: true });
            g.vfx.groundImpact(p, radius * 0.75, { debris: 8 + Math.round(k * 16) });
            this.rig.j.handR.getWorldPosition(v2);
            g.vfx.energyImpact(v2, this.rageT > 0 ? [3, 1, 0.5] : [2.2, 2.6, 1.8], 1 + k * 1.6, fwd);
            g.vfx.sphere(v2, { color: new THREE.Color(0.9, 1.1, 0.8), radius: 3 + k * 5, duration: 0.35 });
            for (let i = 0; i < 3; i++) g.vfx.ring(v2.copy(this.pos).addScaledVector(fwd, 1.5 + i * 2.2).setY(this.pos.y + 1.3), { color: new THREE.Color(0.9, 0.95, 0.85), radius: 1.5 + i * 0.8 + k * 1.5, r0: 0.3, duration: 0.3 + i * 0.08, opacity: 0.6 - i * 0.12, normal: fwd });
            g.audio?.play('punch', this.pos, { heavy: true });
            g.audio?.play('explosion', p, { size: 0.5 + k * 0.6 });
            EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.35 + k * 0.35 });
            if (k > 0.7) EventBus.emit(Events.CAMERA_ZOOM, { amount: 0.25, duration: 0.4 });
            if (n === 0) g.audio?.play('swing', this.pos, { heavy: true });
          },
        },
        { dur: 0.2, pose: 'heavyStrike', lambda: 16 },
        { dur: 0.3, pose: null, lambda: 9, enter() { this.endSwing(); } },
      ],
      end() { this.endSwing(); },
    });
  }

  // ---------------------------------------------------------------- battito di mani (Q)
  special1() {
    const C = this.def.clap;
    const g = this.game;
    if (!this.grounded || !this.cooldownReady('clap') || !this.spendEnergy(C.energy)) { g.audio?.play('ui'); return; }
    this.setCooldown('clap', C.cooldown);
    const lock = g.combat.lockTarget;
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'clap' });
    this.startAction({
      name: 'clap', slow: true,
      phases: [
        {
          dur: 0.32, pose: 'clapWind', lambda: 12,
          update() {
            const f = lock?.alive ? v1.subVectors(lock.position, this.pos) : g.cameraRig.forward;
            this.aimFacing = Math.atan2(f.x, f.z);
          },
        },
        {
          dur: 0.1, pose: 'clapStrike', lambda: 55,
          enter() {
            const fwd = this.facing(new THREE.Vector3());
            this.chest(v1).addScaledVector(fwd, 0.9);
            const origin = v1.clone();
            g.combat.meleeArc(this.pos, fwd, C.range, C.arc, { damage: C.damage * this.damageMul, knockForce: C.knock, launch: 5, type: 'explosion', source: 'hero', stagger: true, heavy: true, hitstop: COMBAT.HITSTOP_HEAVY });
            g.props?.damageRadius(v2.copy(this.pos).addScaledVector(fwd, 8).setY(this.pos.y + 1), 7, 60, 'hero');
            for (let i = 0; i < 5; i++) {
              g.vfx.ring(v2.copy(origin).addScaledVector(fwd, i * 2.8), { color: new THREE.Color(1, 1, 0.95), radius: 2 + i * 1.6, r0: 0.4, duration: 0.25 + i * 0.07, opacity: 0.85 - i * 0.12, normal: fwd });
            }
            g.vfx.sphere(origin, { color: new THREE.Color(1, 1.1, 0.9), radius: 4, duration: 0.3 });
            g.vfx.emit({ pos: origin, count: 40, dir: fwd, spread: 0.45, speed: [14, 34], life: [0.25, 0.5], size: [0.1, 0.22], color: [2.4, 2.4, 2], drag: 3 });
            // polvere sollevata lungo il cono
            for (let i = 1; i < 6; i++) {
              const p = v2.copy(this.pos).addScaledVector(fwd, i * 3);
              g.vfx.emit({ smoke: true, pos: p.setY(this.groundY + 0.9), count: 4, flat: true, jitter: i * 0.6, speed: [3, 7], vel: v1.copy(fwd).multiplyScalar(8), life: [0.6, 1.2], size: [1.2, 2.2], sizeEnd: 2, color: DUST, alpha: 0.45, drag: 2, up: 0.8 });
            }
            g.vfx.flash(origin, 0xfff2d0, 18, 16, 0.15);
            g.audio?.play('explosion', origin, { size: 0.6 });
            g.audio?.play('punch', origin, { heavy: true });
            EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.5 });
            EventBus.emit(Events.CAMERA_ZOOM, { amount: 0.2, duration: 0.35 });
          },
        },
        { dur: 0.22, pose: 'clapStrike', lambda: 16 },
        { dur: 0.25, pose: null, lambda: 9 },
      ],
    });
  }

  // ---------------------------------------------------------------- Rabbia (E)
  special2() {
    const R = this.def.rage;
    const g = this.game;
    if (this.rageT > 0 || !this.cooldownReady('rage') || !this.spendEnergy(R.energy)) { g.audio?.play('ui'); return; }
    this.setCooldown('rage', R.cooldown);
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'rage' });
    this.startAction({
      name: 'rage', slow: true,
      phases: [
        { dur: 0.25, pose: 'stance', lambda: 10, enter() { EventBus.emit(Events.CAMERA_ZOOM, { amount: 0.35, duration: 1.2 }); } },
        {
          dur: 0.9, pose: 'roar', lambda: 12,
          enter() {
            this.setRage(true);
            this.iframes = Math.max(this.iframes, 0.9);
            g.audio?.play('roar', this.pos, { big: true });
            this.groundShock(6, 25, 16, 5);
            this.chest(v1);
            g.vfx.sphere(v1, { color: new THREE.Color(1.6, 0.5, 0.25), radius: 8, duration: 0.6 });
            g.vfx.flash(v1, 0xff6040, 25, 18, 0.5);
            EventBus.emit(Events.UI_TOAST, { title: 'Rabbia!', subtitle: 'Più forza, meno danni subiti' });
          },
          update(a) {
            if (Math.random() < 0.6) EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.08 });
            this.chest(v1);
            g.vfx.emit({ pos: v1, count: 2, jitter: 0.8, speed: [2, 6], life: [0.3, 0.6], size: [0.2, 0.45], color: [2.4, 0.7, 0.3], color2: [0.8, 0.1, 0.05], drag: 1, up: 2 });
          },
        },
        { dur: 0.2, pose: null, lambda: 9 },
      ],
    });
  }

  // ---------------------------------------------------------------- impatti
  onComboStrike(step, c, last, hits, p, fwd) {
    const g = this.game;
    if (step === 2) {
      // doppio pugno a martello: crepa e piccola onda davanti
      const gp = v1.copy(this.pos).addScaledVector(fwd, 2.2).setY(this.groundY);
      g.vfx.groundImpact(gp, 2.6, { debris: 8 });
      g.combat.damageRadius(v2.copy(gp).setY(gp.y + 0.8), 3.5, { damage: 12 * this.damageMul, knockForce: 8, launch: 4, type: 'explosion', source: 'hero', stagger: true }, {});
      EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.3 });
      g.audio?.play('landing', gp, { hard: false });
    }
    if (last && hits) g.vfx.ring(p, { color: new THREE.Color(1, 1, 0.9), radius: 4, r0: 0.5, duration: 0.3, normal: v2.set(0, 1, 0) });
  }

  slamImpact(k) {
    const g = this.game;
    this.groundShock(7 * k + 1, 62 * k, 16, 9);
    g.vfx.sphere(v1.set(this.pos.x, this.groundY + 0.6, this.pos.z), { color: new THREE.Color(1, 1.05, 0.9), radius: 8 * k, duration: 0.45, opacity: 0.6 });
    g.audio?.play('landing', this.pos, { hard: true });
    g.audio?.play('explosion', this.pos, { size: 0.5 });
    EventBus.emit(Events.TIME_SLOW, { scale: 0.45, duration: 0.15 });
  }

  onMoveEvent(type, data) {
    const g = this.game;
    if (type === 'landHard') {
      g.vfx.sphere(v1.set(this.pos.x, this.groundY + 0.6, this.pos.z), { color: new THREE.Color(1, 1, 0.9), radius: 9, duration: 0.45, opacity: 0.55 });
      EventBus.emit(Events.TIME_SLOW, { scale: 0.45, duration: 0.18 });
      g.audio?.play('explosion', this.pos, { size: 0.6 });
    } else if (type === 'land') {
      g.vfx.dustPuff(v1.set(this.pos.x, this.groundY + 0.2, this.pos.z), 8, DUST);
      EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.15 });
    } else if (type === 'dodge') {
      g.vfx.dustPuff(v1.set(this.pos.x, this.groundY + 0.2, this.pos.z), 6, DUST);
    } else if (type === 'dive') {
      g.audio?.play('roar', this.pos);
    }
  }

  onFootstep() {
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > 6) {
      EventBus.emit(Events.CAMERA_SHAKE, { amount: this.sprinting ? 0.09 : 0.04 });
      this.game.vfx.dustPuff(v1.set(this.pos.x, this.groundY + 0.2, this.pos.z), this.sprinting ? 3 : 1, DUST);
    }
  }

  onParry(info) {
    this.game.vfx.groundImpact(v1.set(this.pos.x, this.groundY, this.pos.z), 2, { debris: 4 });
  }

  updateHeroFx() {
    const g = this.game;
    if (this.rageT > 0) {
      this.chest(v1);
      if (Math.random() < 0.7) g.vfx.emit({ pos: v1, count: 1, exact: true, jitter: 0.9, speed: [0.5, 2], life: [0.3, 0.6], size: [0.25, 0.5], color: [1.8, 0.45, 0.2], color2: [0.5, 0.05, 0.02], drag: 1, up: 2.5 });
      this.light.color.setRGB(1, 0.35, 0.2);
      this.light.intensity = 6 + Math.sin(this.time * 12) * 2;
      this.light.position.copy(v1);
    } else this.light.intensity = 0;
  }
}
