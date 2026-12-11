// Thor: combo col martello con scie elettriche, lancio del martello che torna in mano colpendo
// all'andata e al ritorno, catena di fulmini, tempesta divina, volo col martello (Spazio in aria)
// e schianto elettrico dall'alto. Mantello animato in base al movimento.
import * as THREE from 'three';
import { HEROES, COMBAT } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, damp, dampAngle, lerp, rand } from '../../core/MathUtils.js';
import { mirror } from '../Rig.js';
import { MeleeHero } from './MeleeHero.js';
import { buildThor } from '../models/HeroModels.js';

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const ELEC = [1.5, 1.9, 3.6];
const ELEC_C = new THREE.Color(0.75, 0.9, 1.6);
const HAMMER_TRAIL = { width: 0.36, life: 0.15, color: new THREE.Color(0.7, 0.85, 1.5), opacity: 0.85, joint: 'hammer' };
const FIST_TRAIL = { width: 0.16, life: 0.1, color: new THREE.Color(0.8, 0.85, 1.2), opacity: 0.5 };

const POSES = {
  stance: { spine: [0.05, 0, 0], uArmR: [0.05, 0, -0.18], fArmR: [-0.35, 0, 0], handR: [0.1, 0, 0] },
  t1w: {
    offsetY: -0.12, spine: [0.15, -0.6, 0], chest: [0, -0.35, 0], uArmR: [-0.7, 0, -1.25], fArmR: [-0.9, 0, 0], handR: [0.2, 0, 0],
    uArmL: [-0.6, 0, 0.4], fArmL: [-1.2, 0, 0], thighL: [-0.4, 0, 0.12], shinL: [0.45, 0, 0], thighR: [0.25, 0, -0.1], shinR: [0.35, 0, 0],
  },
  t1s: {
    offsetY: -0.16, spine: [0.2, 0.6, 0], chest: [0.05, 0.35, 0], uArmR: [-1.45, 0, 0.75], fArmR: [-0.2, 0, 0], handR: [-0.6, 0, 0],
    uArmL: [0.2, 0, 0.6], fArmL: [-0.8, 0, 0], thighL: [-0.55, 0, 0.12], shinL: [0.5, 0, 0], thighR: [0.35, 0, -0.1], shinR: [0.35, 0, 0],
  },
  t2s: {
    offsetY: -0.14, spine: [0.2, -0.65, 0], chest: [0.05, -0.35, 0], uArmR: [-1.25, 0, -1.25], fArmR: [-0.15, 0, 0], handR: [-0.4, 0, 0],
    uArmL: [-0.4, 0, 0.5], fArmL: [-1.3, 0, 0], thighL: [0.3, 0, 0.12], shinL: [0.35, 0, 0], thighR: [-0.5, 0, -0.1], shinR: [0.5, 0, 0],
  },
  t3w: {
    offsetY: -0.38, spine: [0.5, -0.35, 0], chest: [0.15, -0.2, 0], uArmR: [0.55, 0, -0.35], fArmR: [-0.35, 0, 0], handR: [0.4, 0, 0],
    uArmL: [-0.9, 0, 0.5], fArmL: [-1.3, 0, 0], thighL: [-1.0, 0, 0.18], shinL: [1.3, 0, 0], thighR: [-0.25, 0, -0.15], shinR: [1.0, 0, 0],
  },
  t3s: {
    offsetY: 0.05, spine: [-0.32, 0.25, 0], chest: [-0.15, 0.15, 0], neck: [-0.3, 0, 0], uArmR: [-2.85, 0, 0.2], fArmR: [-0.25, 0, 0], handR: [-0.8, 0, 0],
    uArmL: [0.3, 0, 0.7], fArmL: [-0.7, 0, 0], thighL: [-0.2, 0, 0.1], shinL: [0.2, 0, 0], thighR: [0.4, 0, -0.1], shinR: [0.5, 0, 0], footR: [0.6, 0, 0],
  },
  t4w: {
    offsetY: 0.05, spine: [-0.4, 0, 0], chest: [-0.25, 0, 0], neck: [0.15, 0, 0], uArmR: [-2.95, 0, 0.15], fArmR: [-1.35, 0, 0], handR: [-0.3, 0, 0],
    uArmL: [-2.5, 0, -0.25], fArmL: [-0.6, 0, 0], thighL: [-0.25, 0, 0.12], shinL: [0.3, 0, 0], thighR: [0.1, 0, -0.12], shinR: [0.2, 0, 0],
  },
  t4s: {
    offsetY: -0.45, spine: [0.75, 0, 0], chest: [0.3, 0, 0], neck: [-0.45, 0, 0], uArmR: [-1.0, 0, 0.12], fArmR: [-0.08, 0, 0], handR: [-1.0, 0, 0],
    uArmL: [-0.8, 0, -0.1], fArmL: [-0.3, 0, 0], thighL: [-1.2, 0, 0.2], shinL: [1.2, 0, 0], thighR: [0.15, 0, -0.18], shinR: [1.1, 0, 0],
  },
  p1w: { spine: [0.08, 0.3, 0], uArmL: [-0.3, 0, 0.35], fArmL: [-1.9, 0, 0], uArmR: [-0.5, 0, -0.2], fArmR: [-1.8, 0, 0] },
  p1s: { offsetY: -0.08, spine: [0.15, -0.3, 0], uArmL: [-1.55, 0, -0.2], fArmL: [-0.08, 0, 0], uArmR: [-0.6, 0, -0.25], fArmR: [-1.9, 0, 0], thighL: [-0.5, 0, 0.05], shinL: [0.45, 0, 0] },
  throwWind: {
    offsetY: -0.1, spine: [-0.1, -0.55, 0], chest: [-0.1, -0.3, 0], uArmR: [-2.6, 0, -0.5], fArmR: [-1.2, 0, 0], uArmL: [-1.3, 0, 0.3], fArmL: [-0.3, 0, 0],
    thighL: [-0.45, 0, 0.12], shinL: [0.4, 0, 0], thighR: [0.3, 0, -0.1], shinR: [0.3, 0, 0],
  },
  throwRelease: {
    offsetY: -0.15, spine: [0.3, 0.45, 0], chest: [0.1, 0.25, 0], uArmR: [-1.55, 0, 0.3], fArmR: [-0.05, 0, 0], handR: [-0.3, 0, 0], uArmL: [0.3, 0, 0.5], fArmL: [-0.7, 0, 0],
    thighL: [-0.6, 0, 0.12], shinL: [0.5, 0, 0], thighR: [0.4, 0, -0.1], shinR: [0.35, 0, 0],
  },
  catch: { uArmR: [-1.6, 0, -0.2], fArmR: [-0.4, 0, 0], spine: [-0.1, 0, 0] },
  raise: {
    spine: [-0.25, 0, 0], chest: [-0.2, 0, 0], neck: [-0.35, 0, 0], uArmR: [-2.95, 0, -0.05], fArmR: [-0.1, 0, 0], handR: [0, 0, 0],
    uArmL: [-0.2, 0, 0.6], fArmL: [-0.4, 0, 0], thighL: [-0.25, 0, 0.15], shinL: [0.3, 0, 0], thighR: [0.15, 0, -0.15], shinR: [0.2, 0, 0],
  },
  point: {
    spine: [0.05, 0.2, 0], chest: [0, 0.2, 0], uArmR: [-1.6, 0, 0.1], fArmR: [-0.05, 0, 0], handR: [-1.2, 0, 0],
    uArmL: [-1.55, 0, -0.1], fArmL: [-0.05, 0, 0], handL: [-1.3, 0, 0], thighL: [-0.4, 0, 0.12], shinL: [0.4, 0, 0],
  },
  fHover: {
    spine: [0.02, 0, 0], neck: [-0.05, 0, 0], uArmR: [-2.3, 0, -0.15], fArmR: [-0.25, 0, 0], handR: [-0.2, 0, 0], uArmL: [0.1, 0, 0.45], fArmL: [-0.4, 0, 0],
    thighL: [0.05, 0, 0.06], shinL: [0.25, 0, 0], footL: [0.4, 0, 0], thighR: [-0.25, 0, -0.06], shinR: [0.5, 0, 0], footR: [0.4, 0, 0],
  },
  fFly: {
    spine: [0.04, 0, 0], neck: [-0.85, 0, 0], head: [-0.2, 0, 0], uArmR: [-3.05, 0, 0.05], fArmR: [0, 0, 0], handR: [-0.1, 0, 0],
    uArmL: [0.25, 0, 0.15], fArmL: [-0.1, 0, 0], thighL: [0.04, 0, 0.03], shinL: [0.1, 0, 0], footL: [0.7, 0, 0], thighR: [0.1, 0, -0.03], shinR: [0.2, 0, 0], footR: [0.7, 0, 0],
  },
  dodge: {
    offsetY: -0.2, spine: [0.3, 0, 0], neck: [-0.2, 0, 0], uArmR: [0.4, 0, -0.5], fArmR: [-0.6, 0, 0], uArmL: [-0.3, 0, 0.7], fArmL: [-0.6, 0, 0],
    thighL: [-0.7, 0, 0.15], shinL: [0.8, 0, 0], thighR: [0.2, 0, -0.15], shinR: [0.5, 0, 0],
  },
};
POSES.t2w = POSES.t1s;
POSES.p2w = mirror(POSES.p1w);
POSES.p2s = mirror(POSES.p1s);

export class Thor extends MeleeHero {
  constructor(game, skin = 'classic') {
    const model = buildThor(skin);
    super(game, HEROES.thor, model);
    Object.assign(this.POSES, POSES);
    this.COMBO = [
      { wind: 't1w', strike: 't1s', t: [0.12, 0.07, 0.1, 0.15], joint: 'hammer', trail: HAMMER_TRAIL, arc: 1.2 },
      { wind: 't2w', strike: 't2s', t: [0.08, 0.07, 0.1, 0.15], joint: 'hammer', trail: HAMMER_TRAIL, arc: 1.2 },
      { wind: 't3w', strike: 't3s', t: [0.14, 0.07, 0.12, 0.18], joint: 'hammer', trail: HAMMER_TRAIL, arc: 1.0 },
      { wind: 't4w', strike: 't4s', t: [0.2, 0.08, 0.16, 0.26], joint: 'hammer', trail: { ...HAMMER_TRAIL, width: 0.5 }, arc: 1.1, stop: 1.6 },
    ];
    this.FIST_COMBO = [
      { wind: 'p1w', strike: 'p1s', t: [0.08, 0.06, 0.08, 0.12], joint: 'handL', trail: { ...FIST_TRAIL, joint: 'handL' }, damage: 11, knock: 3, launch: 1.5 },
      { wind: 'p2w', strike: 'p2s', t: [0.08, 0.06, 0.08, 0.12], joint: 'handR', trail: { ...FIST_TRAIL, joint: 'handR' }, damage: 12, knock: 3, launch: 1.5 },
      { wind: 't3w', strike: 't3s', t: [0.12, 0.06, 0.1, 0.16], joint: 'handR', trail: { ...FIST_TRAIL, joint: 'handR' }, damage: 20, knock: 6, launch: 8 },
    ];
    this.COUNTER = { wind: 't4w', strike: 't4s', damage: 85, trail: { ...HAMMER_TRAIL, width: 0.55 } };
    this.FINISHER = {
      t: [0.16, 0.24, 0.1, 0.5], poses: ['raise', 't4w', 't4s'],
      onStart() {
        this.hammerTip(v1);
        this.game.vfx.lightning(v1.clone().add(v2.set(rand(-3, 3), 30, rand(-3, 3))), v1, { width: 0.4, life: 0.35 });
        this.game.audio?.play('thunder', this.pos);
        this.chargeGlow = 1;
      },
      onStrike(target, p) {
        const g = this.game;
        g.vfx.lightning(p.clone().add(v2.set(0, 35, 0)), p, { width: 0.55, life: 0.4, branches: 4 });
        this.groundShock(6, 55, 16, 7, [1.5, 2, 3.4]);
        g.vfx.sphere(p, { color: new THREE.Color(0.6, 0.8, 1.8), radius: 7, duration: 0.5 });
        g.audio?.play('thunder', p, { big: true });
      },
    };
    this.hurtSound = 'punch';
    this.hammerState = 'hand';
    this.forwardSpeed = 0;
    this.chargeGlow = 0;
    this.capeT = 0;
    this.hammerLocal = { pos: model.hammer.position.clone(), rot: model.hammer.rotation.clone() };
    this.abilities = [
      { key: 'SX', label: 'Martello', icon: 'hammer' },
      { key: 'DX', label: 'Lancio', icon: 'hammer', cooldown: () => this.cooldowns.throw || 0, max: this.def.hammer.cooldown, available: () => this.hammerState === 'hand' || this.hammerState === 'thrown' },
      { key: 'Q', label: 'Fulmini', icon: 'lightning', cooldown: () => this.cooldowns.chain || 0, max: this.def.chain.cooldown, cost: this.def.chain.energy },
      { key: 'E', label: 'Tempesta', icon: 'storm', cooldown: () => this.cooldowns.storm || 0, max: this.def.storm.cooldown, cost: this.def.storm.energy, available: () => this.hammerState === 'hand' },
      { key: '⇧', label: 'Scatto', icon: 'dash', cooldown: () => this.cooldowns.dodge || 0, max: this.def.dodge.cooldown },
      { key: 'R', label: 'Parata', icon: 'guard' },
      { key: 'F', label: 'Finisher', icon: 'finisher', available: () => !!this.game.combat?.finisherCandidate },
    ];
  }

  onSpawn() {
    this.catchHammer(true);
    this.boosting = false;
    this.chargeGlow = 0;
    this.capeT = 0;
    this.forwardSpeed = 0;
    this.catchT = 0;
    for (const s of this.model.cape) s.rotation.set(0, 0, 0);
  }

  comboList() { return this.hammerState === 'hand' ? this.COMBO : this.FIST_COMBO; }

  weaponJoint(joint) {
    if (joint === 'hammer') return this.hammerState === 'hand' ? this.model.hammerTip : this.rig.j.handR;
    return null;
  }

  hammerTip(out) { return this.model.hammerTip.getWorldPosition(out); }

  locomotionStyle() { return { armSwing: 0.4, lean: 0.06, runLean: 0.22 }; }

  // ---------------------------------------------------------------- volo col martello
  airJump(input, cam) {
    if (this.mode !== 'air' || this.diving) return;
    this.takeoff();
  }

  takeoff() {
    this.mode = 'flight';
    this.grounded = false;
    this.vel.y = Math.max(this.vel.y, 11);
    this.pos.y += 0.05;
    this.dodgeT = 0;
    const g = this.game;
    this.hammerTip(v1);
    g.vfx.ring(v2.copy(this.pos).setY(this.pos.y + 0.5), { color: ELEC_C, radius: 4, duration: 0.4, opacity: 0.7 });
    g.vfx.emit({ pos: v1, count: 16, speed: [4, 12], life: [0.15, 0.35], size: [0.08, 0.16], color: ELEC, drag: 2 });
    g.vfx.lightning(v1, v2.copy(this.pos).setY(this.groundY + 0.1), { width: 0.14, life: 0.15, branches: 1, light: false });
    EventBus.emit(Events.HERO_TAKEOFF, { hero: this, pos: this.pos.clone(), sound: 'whoosh' });
  }

  updateFlight(dt, input, cam) {
    const f = this.def.flight;
    const ix = input.axis('left', 'right');
    const iz = input.axis('back', 'forward');
    const iy = input.axis('down', 'up');
    const look = cam.lookDir;
    const w = this.wish.set(0, 0, 0).addScaledVector(look, iz).addScaledVector(cam.right, ix);
    const moving = w.lengthSq() > 0.01;
    if (moving) w.normalize();
    this.boosting = input.isDown('dash') && moving && this.energy > 1;
    if (this.boosting) this.energy = Math.max(0, this.energy - f.boostDrain * dt);
    let maxSpeed = this.boosting ? f.boost : f.speed;
    if (this.attackSlow) maxSpeed *= 0.4;
    v1.copy(w).multiplyScalar(maxSpeed);
    v1.y += iy * f.vertical;
    let lambda = moving || iy !== 0 ? f.accel : f.hoverAccel;
    if (this.boosting) lambda = f.boostAccel;
    const k = 1 - Math.exp(-lambda * dt);
    this.vel.x += (v1.x - this.vel.x) * k;
    this.vel.y += (v1.y - this.vel.y) * k;
    this.vel.z += (v1.z - this.vel.z) * k;
    this.forwardSpeed = this.vel.dot(this.facing(v2));
  }

  checkFlightGround(input) {
    const alt = this.pos.y - this.groundY;
    if ((alt < 0.6 && this.vel.y < -2) || (input.isDown('down') && alt < 1.5) || (this.grounded && this.vel.y <= 0)) this.land(Math.max(0, -this.vel.y));
  }

  land(impact) {
    this.boosting = false;
    this.grounded = true;
    this.pos.y = this.groundY;
    const hard = impact > this.def.landing.hardSpeed;
    this.vel.y = 0;
    this.vel.x *= hard ? 0.15 : 0.4;
    this.vel.z *= hard ? 0.15 : 0.4;
    this.mode = 'landing';
    this.landHard = hard;
    this.lastDive = false;
    this.landTimer = hard ? this.def.landing.recovery : 0.15;
    if (hard) {
      this.groundShock(this.def.landing.radius, this.def.landing.damage, 14, 8, ELEC);
      this.boltBurst(this.pos, 5, 7);
    } else this.game.vfx.dustPuff(v1.set(this.pos.x, this.groundY + 0.2, this.pos.z), 6);
    EventBus.emit(Events.HERO_LANDED, { hero: this, hard, impact, pos: this.pos.clone() });
  }

  flightAttack() {
    // dal volo: picchiata col martello verso il bersaglio
    this.mode = 'air';
    this.grounded = false;
    this.startDive();
  }

  flightOrientation(dt, cam, hs) {
    const want = hs > 4 ? Math.atan2(this.vel.x, this.vel.z) : Math.atan2(cam.forward.x, cam.forward.z);
    this.yaw = dampAngle(this.yaw, want, hs > 4 ? 6 : 4, dt);
    const f = this.def.flight;
    // in crociera il corpo si stende in avanti (~60°), col boost quasi orizzontale
    let pitch = clamp(this.forwardSpeed / f.speed, -0.3, 1) * 1.05 + clamp((this.forwardSpeed - f.speed) / (f.boost - f.speed), 0, 1) * 0.35;
    pitch -= clamp(this.vel.y / f.vertical, -1, 1) * 0.25 * (1 - clamp(this.forwardSpeed / f.speed, 0, 1));
    this.bodyPitch = damp(this.bodyPitch, pitch, 7, dt);
    this.bodyRoll = damp(this.bodyRoll, clamp(-this.yawRate * 0.22, -0.8, 0.8), 6, dt);
  }

  flightAnimation(a) {
    const f = this.def.flight;
    const fwd = clamp(this.forwardSpeed / f.speed, 0, 1);
    a.apply(this.POSES.fHover);
    a.apply(this.POSES.fFly, fwd);
    a.lambda = 9;
  }

  flightCamera() {
    const f = this.def.flight;
    const boost = clamp((this.vel.length() - f.speed * 0.8) / (f.boost - f.speed * 0.8), 0, 1);
    return { distance: lerp(6.6, 9, boost), height: 1.2, air: true, boost, shoulder: 0.5 };
  }

  // ---------------------------------------------------------------- lancio del martello (DX)
  heavyInput(dt, input, cam, busy) {
    if (!input.wasPressed('heavy') || busy || this.guarding) return;
    if (this.hammerState === 'thrown') { this.recallHammer(); return; }
    if (this.hammerState !== 'hand' || !this.cooldownReady('throw')) return;
    const g = this.game;
    this.computeAim();
    const aim = this.aim.clone();
    this.startAction({
      name: 'throw', slow: true,
      phases: [
        { dur: 0.13, pose: 'throwWind', lambda: 24, update() { this.aimFacing = Math.atan2(aim.x - this.pos.x, aim.z - this.pos.z); } },
        {
          dur: 0.06, pose: 'throwRelease', lambda: 45,
          enter() { this.computeAim(); this.throwHammer(this.aim.clone()); g.audio?.play('swing', this.pos, { heavy: true }); },
        },
        { dur: 0.2, pose: 'throwRelease', lambda: 14 },
      ],
    });
  }

  throwHammer(aim) {
    const H = this.def.hammer;
    const g = this.game;
    const hm = this.model.hammer;
    g.scene.attach(hm);
    this.hammerTip(v1);
    this.hammerState = 'thrown';
    this.hammerPos = v1.clone();
    this.hammerDir = new THREE.Vector3().subVectors(aim, v1).normalize();
    this.hammerDist = 0;
    this.hammerHit = new Set();
    this.hammerSpin = 0;
    this.hammerTrail = g.vfx.trail({ width: 0.4, life: 0.22, color: ELEC_C, minDist: 0.3 });
    this.hammerTrail.head = this.hammerPos;
    this.setCooldown('throw', H.cooldown);
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'throw' });
  }

  recallHammer() {
    if (this.hammerState !== 'thrown') return;
    this.hammerState = 'returning';
    this.hammerHit = new Set();
    this.game.audio?.play('zap', this.hammerPos);
  }

  updateHammer(dt) {
    if (this.hammerState === 'hand') return;
    const H = this.def.hammer;
    const g = this.game;
    const hm = this.model.hammer;
    const prev = v3.copy(this.hammerPos);
    if (this.hammerState === 'thrown') {
      const step = H.speed * dt;
      const hit = g.collision.raycast(prev.x, prev.y, prev.z, this.hammerDir.x, this.hammerDir.y, this.hammerDir.z, step + 0.3, {});
      this.hammerPos.addScaledVector(this.hammerDir, step);
      this.hammerDist += step;
      const hitN = g.combat.damageLine(prev, this.hammerPos, H.radius, { damage: H.damage * this.damageMul, knockForce: 12, launch: 4, type: 'melee', source: 'hero', stagger: true, heavy: true, hitstop: COMBAT.HITSTOP_LIGHT }, this.hammerHit);
      if (hitN) { g.vfx.energyImpact(this.hammerPos, ELEC, 1.1); g.audio?.play('punch', this.hammerPos, { heavy: true }); EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.15 }); }
      if (hit) {
        const p = v2.set(hit.x, hit.y, hit.z);
        g.vfx.energyImpact(p, ELEC, 1.3, new THREE.Vector3(hit.nx, hit.ny, hit.nz));
        if (hit.box?.tag === 'car') g.props.damageBox(hit.box, 60, p);
        else if (hit.ny > 0.5) g.vfx.groundImpact(p, 1.6, { debris: 5 });
        else g.vfx.spawnDebris(p, 5, { floor: g.collision.groundHeight(p.x, p.z, p.y) });
        g.audio?.play('clang', p, { pitch: 0.6 });
        this.hammerPos.copy(p);
        this.recallHammer();
      } else if (this.hammerDist > H.range) this.recallHammer();
    } else {
      // ritorno: insegue la mano dell'eroe
      this.rig.j.handR.getWorldPosition(v2);
      v1.subVectors(v2, this.hammerPos);
      const d = v1.length();
      const step = H.returnSpeed * dt;
      if (d <= step + 0.5) { this.catchHammer(); return; }
      this.hammerPos.addScaledVector(v1.divideScalar(d), step);
      const hitN = g.combat.damageLine(prev, this.hammerPos, H.radius, { damage: H.damage * 0.8 * this.damageMul, knockForce: 6, launch: 3, type: 'melee', source: 'hero', stagger: true, hitstop: COMBAT.HITSTOP_LIGHT }, this.hammerHit);
      if (hitN) { g.vfx.energyImpact(this.hammerPos, ELEC, 1); g.audio?.play('punch', this.hammerPos, { heavy: true }); }
    }
    // rotazione del martello in volo
    this.hammerSpin += dt * 22;
    hm.position.copy(this.hammerPos);
    v1.copy(this.hammerState === 'thrown' ? this.hammerDir : v2.subVectors(this.rig.j.handR.getWorldPosition(v2), this.hammerPos).normalize());
    hm.lookAt(v3.copy(this.hammerPos).add(v1));
    hm.rotateX(-Math.PI / 2);
    hm.rotateY(this.hammerSpin);
    hm.translateY(0.36);
    if (Math.random() < 0.5) g.vfx.emit({ pos: this.hammerPos, count: 1, exact: true, jitter: 0.3, speed: [1, 4], life: [0.1, 0.2], size: [0.08, 0.14], color: ELEC, drag: 2 });
    if (Math.random() < 0.08) g.vfx.lightning(this.hammerPos, v2.copy(this.hammerPos).add(v1.set(rand(-2, 2), rand(-2, 1), rand(-2, 2))), { width: 0.08, life: 0.1, branches: 0, sparks: false, light: false });
  }

  catchHammer(silent = false) {
    const hm = this.model.hammer;
    if (this.hammerTrail) { this.hammerTrail.detach(); this.hammerTrail.head = null; this.hammerTrail = null; }
    if (hm.parent !== this.rig.j.handR) this.rig.j.handR.add(hm);
    hm.position.copy(this.hammerLocal.pos);
    hm.rotation.copy(this.hammerLocal.rot);
    const was = this.hammerState;
    this.hammerState = 'hand';
    if (silent || was === 'hand') return;
    const g = this.game;
    this.hammerTip(v1);
    g.vfx.emit({ pos: v1, count: 14, speed: [3, 9], life: [0.15, 0.3], size: [0.08, 0.15], color: ELEC, drag: 2 });
    g.vfx.flash(v1, 0x9fc0ff, 10, 8, 0.12);
    g.audio?.play('clang', this.pos, { pitch: 0.7 });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.1 });
    this.catchT = 0.25;
  }

  // ---------------------------------------------------------------- catena di fulmini (Q)
  special1() {
    const C = this.def.chain;
    const g = this.game;
    if (!this.cooldownReady('chain') || !this.spendEnergy(C.energy)) { g.audio?.play('ui'); return; }
    this.setCooldown('chain', C.cooldown);
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'chain' });
    const flying = this.mode === 'flight';
    this.startAction({
      name: 'chain', slow: true,
      phases: [
        {
          dur: 0.22, pose: 'raise', lambda: 14,
          enter() { this.chargeGlow = 1; g.audio?.play('charge', this.pos); },
          update() {
            this.boltSource(v1);
            g.vfx.emit({ pos: v1, count: 2, exact: true, jitter: 0.5, speed: [-4, -2], life: [0.1, 0.2], size: [0.06, 0.12], color: ELEC, drag: 0 });
            if (Math.random() < 0.3) g.vfx.lightning(v1, v2.copy(v1).add(v3.set(rand(-1.2, 1.2), rand(-0.5, 1.2), rand(-1.2, 1.2))), { width: 0.06, life: 0.08, branches: 0, sparks: false, light: false });
          },
        },
        {
          dur: 0.4, pose: 'point', lambda: 30,
          enter(a) {
            a.data.chain = this.buildChain();
            a.data.k = 0;
            a.data.t = 0;
            if (!a.data.chain.length) {
              // nessun bersaglio: il fulmine colpisce il suolo davanti
              this.computeAim();
              this.boltSource(v1);
              const end = v2.copy(this.aim);
              if (end.distanceTo(this.pos) > 20) end.sub(this.pos).setLength(20).add(this.pos);
              end.y = g.collision.groundHeight(end.x, end.z, end.y + 2);
              g.vfx.lightning(v1, end, { width: 0.3, life: 0.3 });
              g.vfx.groundImpact(end, 2.5, { energy: ELEC, debris: 6 });
              g.combat.damageRadius(end.clone().setY(end.y + 1), 4, { damage: C.damage * 0.6 * this.damageMul, knockForce: 8, launch: 4, type: 'energy', source: 'hero', stagger: true });
              g.audio?.play('thunder', end);
            }
          },
          update(a, dt) {
            const list = a.data.chain;
            a.data.t -= dt;
            if (a.data.k < list.length && a.data.t <= 0) {
              const t = list[a.data.k];
              const from = a.data.k === 0 ? this.boltSource(v1) : list[a.data.k - 1].aimPoint(v1);
              const to = t.aimPoint(v2);
              this.aimFacing = Math.atan2(list[0].position.x - this.pos.x, list[0].position.z - this.pos.z);
              g.vfx.lightning(from, to, { width: a.data.k === 0 ? 0.3 : 0.22, life: 0.32, branches: 2 });
              g.combat.applyHit(t, { damage: C.damage * this.damageMul, type: 'energy', source: 'hero', point: to.clone(), knock: v3.subVectors(to, from).setY(0).normalize().multiplyScalar(5).setY(3), stagger: true, heavy: true, hitstop: 0.02 });
              g.audio?.play(a.data.k === 0 ? 'thunder' : 'zap', to);
              EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.12 });
              a.data.k++;
              a.data.t = 0.07;
            }
          },
        },
        { dur: 0.18, pose: null, lambda: 10, enter() { this.chargeGlow = 0; } },
      ],
      end() { this.chargeGlow = 0; },
    });
    if (flying) this.vel.multiplyScalar(0.3);
  }

  boltSource(out) {
    if (this.hammerState === 'hand') return this.hammerTip(out);
    return this.rig.j.handR.getWorldPosition(out);
  }

  buildChain() {
    const C = this.def.chain;
    const c = this.game.combat;
    const first = c.lockTarget?.alive && c.lockTarget.position.distanceTo(this.pos) < C.range ? c.lockTarget : this.frontTarget(C.range);
    const list = [];
    if (!first) return list;
    list.push(first);
    let cur = first;
    while (list.length < C.jumps) {
      let best = null; let bd = C.jumpRange;
      for (const t of c.targets) {
        if (!t.alive || list.includes(t)) continue;
        const d = t.position.distanceTo(cur.position);
        if (d < bd) { bd = d; best = t; }
      }
      if (!best) break;
      list.push(best);
      cur = best;
    }
    return list;
  }

  frontTarget(range) {
    const c = this.game.combat;
    const f = this.game.cameraRig.forward;
    let best = null; let bs = Infinity;
    for (const t of c.targets) {
      if (!t.alive) continue;
      v1.subVectors(t.position, this.pos);
      const d = v1.length();
      if (d > range) continue;
      v1.y = 0; v1.normalize();
      const dot = v1.dot(f);
      if (dot < 0.3 && d > 6) continue;
      const s = d * (2 - dot);
      if (s < bs) { bs = s; best = t; }
    }
    return best;
  }

  // ---------------------------------------------------------------- tempesta divina (E)
  special2() {
    const S = this.def.storm;
    const g = this.game;
    if (this.hammerState !== 'hand' || !this.cooldownReady('storm') || !this.spendEnergy(S.energy)) { g.audio?.play('ui'); return; }
    this.setCooldown('storm', S.cooldown);
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'storm' });
    if (this.mode === 'flight') { this.mode = 'air'; this.grounded = false; }
    this.startAction({
      name: 'storm', slow: true, noDodge: true, noLandFx: true, lockMove: true,
      phases: [
        {
          dur: 0.75, pose: 'raise', lambda: 10,
          enter(a) {
            this.chargeGlow = 1;
            this.iframes = 1.4;
            if (this.grounded) this.vel.y = 9;
            EventBus.emit(Events.CAMERA_ZOOM, { amount: -0.25, duration: 1.4 });
            this.model.eye.color.setRGB(2.4, 3, 4);
            a.data.t = 0;
          },
          update(a, dt) {
            this.vel.y = Math.max(this.vel.y, this.pos.y - this.groundY < 3.5 ? 2 : -1);
            this.vel.x *= 0.9; this.vel.z *= 0.9;
            a.data.t -= dt;
            this.hammerTip(v1);
            if (a.data.t <= 0) {
              a.data.t = 0.16;
              g.vfx.lightning(v2.copy(v1).add(v3.set(rand(-6, 6), 40, rand(-6, 6))), v1, { width: 0.32, life: 0.2, branches: 2 });
              g.audio?.play('thunder', v1);
              EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.12 });
            }
            g.vfx.emit({ pos: v1, count: 3, exact: true, jitter: 0.4, speed: [2, 8], life: [0.1, 0.25], size: [0.08, 0.16], color: ELEC, drag: 2 });
          },
        },
        {
          dur: 0.3, pose: 't4w', lambda: 18,
          enter() { this.vel.y = -32; },
        },
        {
          dur: 0.12, pose: 't4s', lambda: 50,
          enter() {
            const p = v1.set(this.pos.x, this.groundY, this.pos.z);
            this.groundShock(S.radius, S.damage, 20, 10, ELEC);
            this.boltBurst(p, S.bolts, S.radius);
            g.vfx.sphere(v2.copy(p).setY(p.y + 1), { color: new THREE.Color(0.5, 0.75, 1.8), radius: S.radius * 1.2, duration: 0.6 });
            g.vfx.flash(v2, 0xb0d0ff, 60, 40, 0.5);
            g.audio?.play('thunder', p, { big: true });
            EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.8 });
            EventBus.emit(Events.TIME_SLOW, { scale: 0.3, duration: 0.35 });
          },
        },
        { dur: 0.4, pose: 't4s', lambda: 10 },
        { dur: 0.2, pose: null, lambda: 9 },
      ],
      end() { this.chargeGlow = 0; this.model.eye.color.setRGB(0.9, 1.1, 1.4); },
    });
  }

  // Fulmini dal cielo sui nemici vicini e a raggiera sul terreno.
  boltBurst(center, n, radius) {
    const g = this.game;
    const near = g.combat.targets.filter((t) => t.alive && t.position.distanceTo(center) < radius * 1.3).slice(0, n);
    for (const t of near) {
      t.aimPoint(v2);
      g.vfx.lightning(v3.copy(v2).add(v1.set(rand(-3, 3), 30, rand(-3, 3))), v2, { width: 0.3, life: 0.35, branches: 2, lightIntensity: 15 });
    }
    for (let i = near.length; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
      const r = rand(0.4, 1) * radius;
      v2.set(center.x + Math.sin(a) * r, 0, center.z + Math.cos(a) * r);
      v2.y = g.collision.groundHeight(v2.x, v2.z, center.y + 2);
      g.vfx.lightning(v3.copy(v2).add(v1.set(rand(-4, 4), 34, rand(-4, 4))), v2, { width: 0.26, life: 0.3, branches: 1, light: i % 3 === 0 });
      g.vfx.decal(v2, 1.6, 10, 0x111111);
    }
  }

  // ---------------------------------------------------------------- impatti
  onComboStrike(step, c, last, hits, p, fwd) {
    if (this.hammerState !== 'hand') return;
    const g = this.game;
    if (hits) g.vfx.emit({ pos: p, count: 10, speed: [4, 12], life: [0.12, 0.3], size: [0.07, 0.14], color: ELEC, drag: 2 });
    if (last) {
      const gp = v1.copy(this.pos).addScaledVector(fwd, 2).setY(this.groundY);
      g.vfx.lightning(v2.copy(gp).add(v3.set(rand(-2, 2), 30, rand(-2, 2))), gp, { width: 0.4, life: 0.3, branches: 3 });
      this.groundShock(4.5, 20, 10, 5, ELEC);
      g.audio?.play('thunder', gp);
    }
  }

  onCounterStrike(target, p) {
    const g = this.game;
    g.vfx.lightning(v2.copy(p).add(v3.set(0, 28, 0)), p, { width: 0.4, life: 0.3, branches: 3 });
    g.audio?.play('thunder', p);
  }

  slamImpact(k) {
    const g = this.game;
    this.groundShock(6 * k + 1, 55 * k, 16, 9, ELEC);
    this.boltBurst(this.pos, 5, 6 * k + 1);
    g.vfx.sphere(v1.set(this.pos.x, this.groundY + 0.6, this.pos.z), { color: new THREE.Color(0.6, 0.85, 1.8), radius: 7 * k, duration: 0.4 });
    g.audio?.play('thunder', this.pos, { big: k > 1 });
    EventBus.emit(Events.TIME_SLOW, { scale: 0.45, duration: 0.15 });
  }

  onParryProjectile(info) {
    // il martello devia il colpo con una scarica
    const g = this.game;
    this.hammerTip(v1);
    g.vfx.lightning(v1, info.point || info.from, { width: 0.15, life: 0.12, branches: 0, light: false });
  }

  onMoveEvent(type, data) {
    const g = this.game;
    if (type === 'dodge') {
      this.chest(v1);
      g.vfx.emit({ pos: v1, count: 14, dir: v2.copy(data.dir).negate(), spread: 0.5, speed: [4, 10], life: [0.12, 0.25], size: [0.06, 0.12], color: ELEC, drag: 2 });
      g.vfx.lightning(v1, v2.copy(v1).addScaledVector(data.dir, -3).add(v3.set(0, rand(-0.5, 0.5), 0)), { width: 0.12, life: 0.12, branches: 0, light: false, sparks: false });
      g.audio?.play('zap', this.pos);
    } else if (type === 'dive') {
      this.chargeGlow = 1;
      g.audio?.play('zap', this.pos);
    } else if (type === 'landHard') {
      this.boltBurst(this.pos, 3, 5);
    }
  }

  // ---------------------------------------------------------------- per frame
  updateHero(dt) {
    this.updateHammer(dt);
    this.catchT = Math.max(0, (this.catchT || 0) - dt);
    if (this.diving) this.chargeGlow = 1;
    else if (!this.action) this.chargeGlow = damp(this.chargeGlow, 0, 4, dt);
  }

  extraPose(a) {
    if (this.hammerState !== 'hand' && !this.action && this.mode !== 'flight') {
      // braccio teso per richiamare il martello
      if (this.hammerState === 'returning') a.apply({ uArmR: [-1.6, 0, -0.1], fArmR: [-0.1, 0, 0], handR: [-1.2, 0, 0] }, 0.9);
    }
    if (this.catchT > 0 && !this.action) a.apply(this.POSES.catch, this.catchT / 0.25);
    if (this.hammerState === 'hand' && !this.action && this.mode !== 'flight' && !this.guarding) a.add({ uArmR: [0, 0, -0.1] });
  }

  updateHeroFx(dt) {
    const g = this.game;
    // bagliore del martello
    const glow = this.chargeGlow + (this.hammerState !== 'hand' ? 0.6 : 0);
    this.model.hammerAura.material.opacity = clamp(glow * (0.35 + Math.random() * 0.25), 0, 0.7);
    if (glow > 0.3 && this.hammerState === 'hand' && Math.random() < 0.15) {
      this.hammerTip(v1);
      g.vfx.lightning(v1, v2.copy(v1).add(v3.set(rand(-0.8, 0.8), rand(-0.8, 0.8), rand(-0.8, 0.8))), { width: 0.05, life: 0.07, branches: 0, sparks: false, light: false });
    }
    if (glow > 0.2) {
      this.hammerState === 'hand' ? this.hammerTip(this.light.position) : this.light.position.copy(this.hammerPos);
      this.light.color.setRGB(0.6, 0.75, 1);
      this.light.intensity = glow * 8;
    } else this.light.intensity = 0;
    // scia elettrica in volo veloce
    if (this.mode === 'flight' && this.boosting && Math.random() < 0.5) {
      this.chest(v1);
      g.vfx.emit({ pos: v1, count: 1, exact: true, jitter: 0.5, speed: [0, 1], vel: v2.copy(this.vel).multiplyScalar(0.2), life: [0.15, 0.3], size: [0.1, 0.2], color: ELEC, drag: 1 });
    }
    this.updateCape(dt);
  }

  // Mantello: ogni segmento insegue un angolo che dipende da velocità e quota.
  updateCape(dt) {
    const cape = this.model.cape;
    this.capeT += dt;
    const fwd = this.vel.dot(this.facing(v1));
    const side = this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw);
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const flying = this.mode === 'flight';
    // in volo il corpo è già inclinato lungo la traiettoria: il mantello resta quasi allineato al busto
    let base = flying
      ? 0.12 + Math.max(0, -this.vel.y) * 0.01
      : clamp(0.12 + Math.max(0, fwd) * 0.045 + Math.max(0, -this.vel.y) * 0.03, 0, 1.25);
    const flutter = Math.min(1, speed / 20) * (flying ? 0.26 : 0.18) + 0.03;
    for (let i = 0; i < cape.length; i++) {
      const s = cape[i];
      const want = (i === 0 ? base : base * 0.18) + Math.sin(this.capeT * (7 + i * 2) + i * 1.3) * flutter * (i + 1) * 0.5;
      s.rotation.x = damp(s.rotation.x, want, 8 - i * 1.5, dt);
      s.rotation.z = damp(s.rotation.z, clamp(-side * 0.02, -0.3, 0.3) * (i === 0 ? 1 : 0.4), 6, dt);
    }
  }

  disposeHero() {
    this.catchHammer(true);
  }
}
