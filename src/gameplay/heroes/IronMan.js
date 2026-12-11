// Iron Man: corsa pesante a terra, decollo verticale, volo libero con accelerazione progressiva,
// frenata aerea, dash propulsivo (avvitamento laterale), volo rasoterra e atterraggio cinematografico.
import * as THREE from 'three';
import { HEROES, CAMERA } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, damp, dampAngle, lerp, angleDiff } from '../../core/MathUtils.js';
import { Hero } from '../Hero.js';
import { Animator, locomotionPose, idlePose, mirror } from '../Rig.js';
import { buildIronMan } from '../models/IronManModel.js';
import { installIronManCombat } from './IronManCombat.js';

const P = {
  hover: {
    spine: [0.02, 0, 0], chest: [0.04, 0, 0], neck: [-0.06, 0, 0],
    uArmL: [0.12, 0, 0.42], fArmL: [-0.14, 0, 0], handL: [-1.35, 0, 0.1],
    uArmR: [0.12, 0, -0.42], fArmR: [-0.14, 0, 0], handR: [-1.35, 0, -0.1],
    thighL: [0.05, 0, 0.06], shinL: [0.22, 0, 0], footL: [0.4, 0, 0],
    thighR: [-0.14, 0, -0.05], shinR: [0.42, 0, 0], footR: [0.4, 0, 0],
  },
  fly: {
    spine: [0.04, 0, 0], chest: [0.05, 0, 0], neck: [-0.85, 0, 0], head: [-0.25, 0, 0],
    uArmL: [0.28, 0, 0.2], fArmL: [-0.06, 0, 0], handL: [-1.45, 0, 0],
    uArmR: [0.28, 0, -0.2], fArmR: [-0.06, 0, 0], handR: [-1.45, 0, 0],
    thighL: [0.04, 0, 0.03], shinL: [0.1, 0, 0], footL: [0.7, 0, 0],
    thighR: [0.12, 0, -0.03], shinR: [0.26, 0, 0], footR: [0.7, 0, 0],
  },
  boost: {
    spine: [0.02, 0, 0], neck: [-1.0, 0, 0], head: [-0.3, 0, 0],
    uArmL: [0.4, 0, 0.08], fArmL: [0, 0, 0], handL: [-1.5, 0, 0],
    uArmR: [0.4, 0, -0.08], fArmR: [0, 0, 0], handR: [-1.5, 0, 0],
    thighL: [0.02, 0, 0.01], shinL: [0.04, 0, 0], footL: [0.85, 0, 0],
    thighR: [0.06, 0, -0.01], shinR: [0.08, 0, 0], footR: [0.85, 0, 0],
  },
  brake: {
    spine: [-0.12, 0, 0], neck: [0.12, 0, 0],
    uArmL: [-1.3, 0, 0.38], fArmL: [-0.2, 0, 0], handL: [-1.25, 0, 0],
    uArmR: [-1.3, 0, -0.38], fArmR: [-0.2, 0, 0], handR: [-1.25, 0, 0],
    thighL: [-0.6, 0, 0.06], shinL: [0.95, 0, 0], footL: [0.2, 0, 0],
    thighR: [-0.28, 0, -0.06], shinR: [0.7, 0, 0], footR: [0.2, 0, 0],
  },
  ascend: {
    neck: [-0.3, 0, 0], uArmL: [0.05, 0, 0.2], handL: [-1.5, 0, 0], uArmR: [0.05, 0, -0.2], handR: [-1.5, 0, 0],
    thighL: [0, 0, 0.02], shinL: [0.05, 0, 0], footL: [0.6, 0, 0], thighR: [0, 0, -0.02], shinR: [0.1, 0, 0], footR: [0.6, 0, 0],
  },
  descend: {
    neck: [0.15, 0, 0], uArmL: [-0.2, 0, 0.95], fArmL: [-0.3, 0, 0], handL: [-1.2, 0, 0],
    uArmR: [-0.2, 0, -0.95], fArmR: [-0.3, 0, 0], handR: [-1.2, 0, 0],
    thighL: [-0.35, 0, 0.08], shinL: [0.6, 0, 0], thighR: [-0.1, 0, -0.08], shinR: [0.4, 0, 0],
  },
  fall: {
    uArmL: [-0.4, 0, 0.8], fArmL: [-0.5, 0, 0], uArmR: [-0.4, 0, -0.8], fArmR: [-0.5, 0, 0],
    thighL: [-0.5, 0, 0.05], shinL: [0.8, 0, 0], thighR: [-0.15, 0, -0.05], shinR: [0.5, 0, 0],
  },
  landHard: {
    offsetY: -0.5,
    spine: [0.38, 0, 0], chest: [0.28, 0, 0], neck: [0.05, 0, 0], head: [0.25, 0, 0],
    thighL: [-1.45, 0, 0.14], shinL: [1.5, 0, 0], footL: [0.05, 0, 0],
    thighR: [0.45, 0, -0.08], shinR: [1.15, 0, 0], footR: [0.5, 0, 0],
    uArmR: [-0.95, 0, -0.12], fArmR: [-0.15, 0, 0], handR: [0.2, 0, 0],
    uArmL: [0.55, 0, 1.05], fArmL: [-0.45, 0, 0], handL: [-0.6, 0, 0],
  },
  landSoft: {
    offsetY: -0.18, spine: [0.15, 0, 0], thighL: [-0.4, 0, 0.05], shinL: [0.75, 0, 0], thighR: [-0.3, 0, -0.05], shinR: [0.6, 0, 0],
    uArmL: [-0.2, 0, 0.5], uArmR: [-0.2, 0, -0.5],
  },
  groundDash: {
    offsetY: -0.22, spine: [0.45, 0, 0], neck: [-0.4, 0, 0],
    uArmL: [0.9, 0, 0.25], handL: [-1.4, 0, 0], uArmR: [0.9, 0, -0.25], handR: [-1.4, 0, 0],
    thighL: [-0.7, 0, 0.05], shinL: [0.9, 0, 0], thighR: [0.4, 0, -0.05], shinR: [0.5, 0, 0],
  },
  flinch: { spine: [-0.25, 0, 0], neck: [0.2, 0, 0], uArmL: [-0.4, 0, 0.5], uArmR: [-0.4, 0, -0.5] },
};

export class IronMan extends Hero {
  constructor(game, skin = 'classic') {
    super(game, HEROES.ironman);
    const model = buildIronMan(skin);
    this.model = model;
    this.rig = model.rig;
    this.anim = new Animator(this.rig);
    game.scene.add(this.rig.root);

    this.mode = 'ground'; // ground | flight | landing
    this.throttle = 0;
    this.boosting = false;
    this.braking = false;
    this.skimming = false;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.rollSpin = 0;
    this.rollSpinDir = 0;
    this.phase = 0;
    this.landTimer = 0;
    this.landHard = false;
    this.groundDash = 0;
    this.prevYaw = 0;
    this.yawRate = 0;
    this.hoverW = 0;
    this.dashTime = -99;
    this.thrust = { hands: 0, feet: 0 };
    this.wish = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.forwardSpeed = 0;
    this.airTime = 0;
    this.initCombat();
    this.initEffects();
  }

  spawn(pos, yaw) {
    super.spawn(pos, yaw);
    this.mode = 'ground';
    this.throttle = 0;
    this.action = null;
    this.charging = false;
    this.missileQueue.length = 0;
    this.anim.clear();
    this.anim.apply(idlePose(0));
    this.anim.snap();
    this.syncRig();
  }

  update(dt, input, cam) {
    this.time += dt;
    this.tickCooldowns(dt);
    this.iframes = Math.max(0, this.iframes - dt);
    this.flinch = Math.max(0, this.flinch - dt);
    if (!this.alive) {
      this.vel.multiplyScalar(Math.exp(-3 * dt));
      this.integrate(dt, true);
      this.updateAnimation(dt);
      return;
    }
    if (this.mode === 'ground') this.updateGround(dt, input, cam);
    else if (this.mode === 'flight') this.updateFlight(dt, input, cam);
    else this.updateLanding(dt, input, cam);

    this.updateCombat?.(dt, input, cam);
    this.integrate(dt, this.mode !== 'flight');
    if (this.mode === 'flight') this.checkFlightGround(input);
    this.regen(dt, !this.boosting);
    this.updateOrientation(dt, cam);
    this.updateAnimation(dt);
    this.updateEffects?.(dt);
  }

  // ---------- A terra ----------
  updateGround(dt, input, cam) {
    const g = this.def.ground;
    const ix = input.axis('left', 'right');
    const iz = input.axis('back', 'forward');
    const w = this.wish.set(0, 0, 0).addScaledVector(cam.forward, iz).addScaledVector(cam.right, ix);
    if (w.lengthSq() > 0) w.normalize();
    const speed = this.attackSlow ? g.speed * 0.35 : g.speed;
    const k = 1 - Math.exp(-(this.grounded ? 12 : 3) * dt);
    if (this.groundDash <= 0) {
      this.vel.x += (w.x * speed - this.vel.x) * k;
      this.vel.z += (w.z * speed - this.vel.z) * k;
    } else {
      this.groundDash -= dt;
      this.vel.x *= Math.exp(-2.5 * dt);
      this.vel.z *= Math.exp(-2.5 * dt);
    }
    if (!this.grounded) this.airTime += dt; else this.airTime = 0;
    if (input.wasPressed('up')) this.takeoff();
    else if (input.wasPressed('dash')) this.dash(w.lengthSq() > 0 ? w : this.facing(this.tmpV));
    this.thrust.hands = damp(this.thrust.hands, this.groundDash > 0 ? 0.8 : 0, 10, dt);
    this.thrust.feet = damp(this.thrust.feet, this.groundDash > 0 ? 0.6 : 0, 10, dt);
  }

  takeoff() {
    this.mode = 'flight';
    this.grounded = false;
    this.vel.y = this.def.takeoffImpulse;
    this.throttle = 0;
    this.pos.y += 0.05;
    this.onMoveEvent('takeoff');
    EventBus.emit(Events.HERO_TAKEOFF, { hero: this, pos: this.pos.clone() });
  }

  // ---------- In volo ----------
  updateFlight(dt, input, cam) {
    const f = this.def.flight;
    const ix = input.axis('left', 'right');
    const iz = input.axis('back', 'forward');
    const iy = input.axis('down', 'up');
    const look = cam.lookDir;
    const w = this.wish.set(0, 0, 0).addScaledVector(look, iz).addScaledVector(cam.right, ix);
    const moving = w.lengthSq() > 0.01;
    if (moving) w.normalize();

    // Accelerazione progressiva: la spinta cresce tenendo avanti.
    if (iz > 0) this.throttle = Math.min(1, this.throttle + dt / f.throttleRamp);
    else this.throttle = Math.max(0, this.throttle - dt * 1.5);

    const fwdSpeed = this.vel.dot(look);
    this.braking = iz < 0 && fwdSpeed > 9;
    this.boosting = input.isDown('dash') && moving && this.energy > 1 && this.time - this.dashTime > 0.16;
    if (this.boosting) this.energy = Math.max(0, this.energy - f.boostDrain * dt);

    let maxSpeed = lerp(f.speed * 0.55, f.speed, this.throttle);
    if (this.boosting) maxSpeed = f.boost;
    if (this.attackSlow) maxSpeed *= 0.45;
    const t = this.target.copy(w).multiplyScalar(maxSpeed);
    t.y += iy * f.vertical;

    let lambda = moving || iy !== 0 ? f.accel : f.hoverAccel;
    if (this.boosting) lambda = f.boostAccel;
    if (this.braking) { t.copy(look).multiplyScalar(-3); t.y += iy * f.vertical; lambda = f.brakeAccel; }
    const k = 1 - Math.exp(-lambda * dt);
    this.vel.x += (t.x - this.vel.x) * k;
    this.vel.y += (t.y - this.vel.y) * k;
    this.vel.z += (t.z - this.vel.z) * k;

    // Volo rasoterra: sopra una certa velocità si "pattina" sul terreno invece di atterrare.
    const alt = this.pos.y - this.groundY;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.skimming = alt < 3.2 && hs > f.skimMinSpeed && this.vel.y > -9;
    if (this.skimming && alt < f.skimAltitude) {
      this.pos.y = damp(this.pos.y, this.groundY + f.skimAltitude, 10, dt);
      if (this.vel.y < 0) this.vel.y *= 0.5;
    }

    if (input.wasPressed('dash')) this.dash(moving ? w : this.facing(this.tmpV), ix);

    // Intensità propulsori per effetti e suono
    const speedK = clamp(this.vel.length() / f.boost, 0, 1);
    this.thrust.hands = damp(this.thrust.hands, 0.35 + speedK * 0.55 + (this.boosting ? 0.3 : 0) + (this.braking ? 0.6 : 0), 8, dt);
    this.thrust.feet = damp(this.thrust.feet, 0.45 + speedK * 0.6 + (this.boosting ? 0.35 : 0) + Math.max(0, iy) * 0.3, 8, dt);
  }

  checkFlightGround(input) {
    const alt = this.pos.y - this.groundY;
    if (this.skimming) return;
    if ((alt < 0.7 && this.vel.y < -2.5) || (input.isDown('down') && alt < 1.6) || (this.grounded && this.vel.y <= 0)) {
      this.land(Math.max(-this.vel.y, this.diveSpeed()));
    }
  }

  diveSpeed() { return this.vel.y < 0 ? Math.hypot(this.vel.x, this.vel.y, this.vel.z) * (-this.vel.y / (this.vel.length() + 0.001)) : 0; }

  onLand(impact) {
    if (this.mode === 'flight') this.land(impact);
    else if (this.mode === 'ground' && impact > this.def.landing.hardSpeed + 4) this.land(impact);
  }

  land(impact) {
    const L = this.def.landing;
    this.mode = 'landing';
    this.pos.y = this.groundY;
    this.grounded = true;
    this.landHard = impact > L.hardSpeed;
    this.landTimer = this.landHard ? L.recovery : 0.2;
    this.vel.y = 0;
    this.vel.x *= this.landHard ? 0.1 : 0.4;
    this.vel.z *= this.landHard ? 0.1 : 0.4;
    this.throttle = 0;
    this.boosting = false;
    this.onMoveEvent('land', { hard: this.landHard, impact });
    EventBus.emit(Events.HERO_LANDED, { hero: this, hard: this.landHard, impact, pos: this.pos.clone(), radius: L.radius, damage: L.damage });
  }

  updateLanding(dt, input) {
    this.landTimer -= dt;
    this.vel.x *= Math.exp(-8 * dt);
    this.vel.z *= Math.exp(-8 * dt);
    this.thrust.hands = damp(this.thrust.hands, 0, 8, dt);
    this.thrust.feet = damp(this.thrust.feet, 0, 8, dt);
    // Si può ridecollare subito dopo l'impatto per non perdere il controllo.
    if (input.wasPressed('up') && this.landTimer < (this.landHard ? 0.3 : 0.15)) { this.takeoff(); return; }
    if (this.landTimer <= 0) this.mode = 'ground';
  }

  dash(dir, lateral = 0) {
    const d = this.def.dash;
    if (!this.cooldownReady('dash') || !this.spendEnergy(d.cost)) return;
    this.setCooldown('dash', d.cooldown);
    this.iframes = d.iframes;
    this.dashTime = this.time;
    const v = this.tmpV2.copy(dir);
    if (this.mode !== 'flight') { v.y = 0; v.normalize(); this.groundDash = 0.28; }
    this.vel.addScaledVector(v, d.impulse);
    if (this.mode === 'flight' && Math.abs(lateral) > 0) { this.rollSpin = Math.PI * 2; this.rollSpinDir = -Math.sign(lateral); }
    this.onMoveEvent('dash', { dir: v, air: this.mode === 'flight' });
    EventBus.emit(Events.HERO_DASH, { hero: this, dir: v.clone(), air: this.mode === 'flight' });
  }

  facing(out) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  dispose() {
    this.disposeEffects();
    super.dispose();
  }

  // ---------- Orientamento ----------
  updateOrientation(dt, cam) {
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const aiming = this.aimFacing; // impostato dal combattimento
    if (aiming) {
      this.yaw = dampAngle(this.yaw, aiming, 18, dt);
    } else if (this.mode === 'flight') {
      const want = hs > 4 ? Math.atan2(this.vel.x, this.vel.z) : Math.atan2(cam.forward.x, cam.forward.z);
      this.yaw = dampAngle(this.yaw, want, hs > 4 ? 6 : 4, dt);
    } else if (this.mode === 'ground' && hs > 0.6) {
      this.yaw = dampAngle(this.yaw, Math.atan2(this.vel.x, this.vel.z), this.def.ground.turn, dt);
    }
    const dy = angleDiff(this.prevYaw, this.yaw);
    this.prevYaw = this.yaw;
    this.yawRate = damp(this.yawRate, dt > 0 ? dy / dt : 0, 6, dt);

    let pitch = 0;
    let roll = 0;
    if (this.mode === 'flight') {
      const fx = Math.sin(this.yaw);
      const fz = Math.cos(this.yaw);
      this.forwardSpeed = this.vel.x * fx + this.vel.z * fz;
      const f = this.def.flight;
      pitch = clamp(this.forwardSpeed / f.boost, -0.3, 1) * 1.38;
      pitch -= clamp(this.vel.y / f.vertical, -1, 1) * 0.25 * (1 - clamp(this.forwardSpeed / f.speed, 0, 1));
      if (this.braking) pitch = -0.45;
      if (aiming) pitch = Math.min(pitch, 0.25);
      roll = clamp(-this.yawRate * 0.22, -0.8, 0.8);
      const side = this.vel.x * fz - this.vel.z * fx;
      roll += clamp(side / f.speed, -1, 1) * 0.35;
    }
    if (this.rollSpin > 0) {
      const step = Math.min(this.rollSpin, dt * 17);
      this.rollSpin -= step;
    }
    this.bodyPitch = damp(this.bodyPitch, pitch, 7, dt);
    this.bodyRoll = damp(this.bodyRoll, roll, 6, dt);
    this.syncRig();
  }

  syncRig() {
    const r = this.rig;
    r.root.position.copy(this.pos);
    if (this.mode === 'flight') r.root.position.y += Math.sin(this.time * 2.4) * 0.07 * this.hoverW;
    r.root.rotation.y = this.yaw;
    r.body.rotation.order = 'YXZ';
    r.body.rotation.x = this.bodyPitch;
    r.body.rotation.z = this.bodyRoll + (this.rollSpin > 0 ? this.rollSpinDir * (Math.PI * 2 - this.rollSpin) : 0);
  }

  // ---------- Animazione procedurale ----------
  updateAnimation(dt) {
    const a = this.anim;
    a.clear();
    a.lambda = 12;
    if (!this.alive) {
      a.apply({ offsetY: -0.55, spine: [0.6, 0, 0], neck: [0.5, 0, 0], thighL: [-1.4, 0, 0.1], shinL: [1.8, 0, 0], thighR: [-1.2, 0, -0.1], shinR: [2, 0, 0], uArmL: [-0.3, 0, 0.3], uArmR: [-0.3, 0, -0.3] });
      a.lambda = 5;
      a.update(dt);
      this.syncRig();
      return;
    }
    if (this.mode === 'ground') {
      const hs = Math.hypot(this.vel.x, this.vel.z);
      if (!this.grounded && this.airTime > 0.15) {
        a.apply(P.fall);
      } else if (this.groundDash > 0) {
        a.apply(P.groundDash);
        a.lambda = 20;
      } else {
        const run = clamp((hs - 2) / (this.def.ground.speed - 2), 0, 1);
        this.phase += hs * dt * 1.2;
        const moveW = clamp(hs / 2, 0, 1);
        a.apply(idlePose(this.time));
        a.apply(locomotionPose(this.phase, run, { armSwing: 0.35, lean: 0.05, runLean: 0.15 }), moveW);
        if (this.footstepPhase !== undefined) {
          const step = Math.floor(this.phase / Math.PI);
          if (step !== this.footstepPhase && hs > 1) EventBus.emit('hero:footstep', { hero: this, heavy: true });
          this.footstepPhase = step;
        } else this.footstepPhase = 0;
      }
      this.hoverW = 0;
    } else if (this.mode === 'flight') {
      const f = this.def.flight;
      const fwd = clamp(this.forwardSpeed / f.speed, 0, 1);
      const boostW = clamp((this.forwardSpeed - f.speed) / (f.boost - f.speed), 0, 1);
      this.hoverW = 1 - fwd;
      if (this.braking) {
        a.apply(P.brake);
      } else {
        a.apply(P.hover);
        const vy = clamp(this.vel.y / f.vertical, -1, 1);
        if (vy > 0) a.apply(P.ascend, vy * (1 - fwd));
        else a.apply(P.descend, -vy * (1 - fwd) * 0.8);
        a.apply(P.fly, fwd);
        a.apply(P.boost, boostW);
      }
      a.lambda = 9;
    } else {
      // atterraggio
      const L = this.def.landing;
      if (this.landHard) {
        const k = this.landTimer / L.recovery;
        a.apply(idlePose(this.time));
        a.apply(P.landHard, clamp(k * 1.6, 0, 1));
        a.lambda = k > 0.75 ? 30 : 7;
      } else {
        a.apply(P.landSoft);
        a.lambda = 18;
      }
    }
    if (this.flinch > 0) a.apply(P.flinch, this.flinch / 0.28 * 0.7);
    this.applyCombatPose?.(a, dt);
    a.update(dt);
  }

  cameraProfile() {
    if (this.mode === 'flight') {
      const f = this.def.flight;
      const sp = this.vel.length();
      const boost = clamp((sp - f.speed * 0.8) / (f.boost - f.speed * 0.8), 0, 1);
      return { distance: lerp(CAMERA.DIST_AIR, CAMERA.DIST_BOOST, boost), height: 1.25, air: true, boost, shoulder: CAMERA.SHOULDER * 0.8 };
    }
    const combo = this.inCombo ? 1 : 0;
    return { distance: combo ? CAMERA.DIST_COMBO : CAMERA.DIST_GROUND, height: CAMERA.PIVOT_HEIGHT, air: false, boost: 0 };
  }

  // Punti di emissione dei propulsori (mondo) per VFX.
  thrusterPoints(outHands, outFeet) {
    this.rig.j.handL.getWorldPosition(outHands[0]);
    this.rig.j.handR.getWorldPosition(outHands[1]);
    this.rig.j.footL.getWorldPosition(outFeet[0]);
    this.rig.j.footR.getWorldPosition(outFeet[1]);
  }
}

installIronManCombat(IronMan);

export { P as IRONMAN_POSES, mirror };
