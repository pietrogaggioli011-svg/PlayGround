// Captain America: combattimento acrobatico. Combo pugno-scudo-calcio-calcio volante, capriole,
// doppio salto con salto mortale, lancio dello scudo che rimbalza tra i nemici e torna in mano,
// carica con lo scudo, schianto dello scudo e parata che respinge i proiettili al mittente.
import * as THREE from 'three';
import { HEROES, COMBAT } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, damp, rand } from '../../core/MathUtils.js';
import { MeleeHero } from './MeleeHero.js';
import { buildCaptain } from '../models/HeroModels.js';

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const XAXIS = new THREE.Vector3(1, 0, 0);
const SHIELD_C = new THREE.Color(0.85, 0.9, 1.3);
const SPARK = [3, 2.8, 2.2];
const KICK_TRAIL = { width: 0.2, life: 0.12, color: new THREE.Color(0.85, 0.9, 1.2), opacity: 0.55 };

const POSES = {
  stance: { uArmL: [-0.35, 0, 0.25], fArmL: [-1.1, 0, 0], uArmR: [-0.1, 0, -0.2], fArmR: [-0.7, 0, 0] },
  c1w: { spine: [0.05, -0.3, 0], chest: [0, -0.2, 0], uArmR: [-0.3, 0, -0.35], fArmR: [-1.9, 0, 0], uArmL: [-0.9, 0, 0.1], fArmL: [-1.4, 0, 0] },
  c1s: {
    offsetY: -0.06, spine: [0.12, 0.32, 0], chest: [0, 0.25, 0], uArmR: [-1.55, 0, 0.18], fArmR: [-0.06, 0, 0], uArmL: [-0.6, 0, 0.3], fArmL: [-1.6, 0, 0],
    thighR: [-0.45, 0, -0.05], shinR: [0.4, 0, 0], thighL: [0.25, 0, 0.05], shinL: [0.3, 0, 0],
  },
  c2w: { spine: [0.05, -0.55, 0], chest: [0, -0.3, 0], uArmL: [-1.25, 0, -0.65], fArmL: [-1.7, 0, 0], uArmR: [-0.4, 0, -0.4], fArmR: [-1.6, 0, 0] },
  c2s: {
    offsetY: -0.1, spine: [0.15, 0.55, 0], chest: [0.05, 0.3, 0], uArmL: [-1.5, 0, 0.75], fArmL: [-0.35, 0, 0], uArmR: [0.2, 0, -0.5], fArmR: [-1.2, 0, 0],
    thighL: [-0.5, 0, 0.1], shinL: [0.45, 0, 0], thighR: [0.3, 0, -0.1], shinR: [0.35, 0, 0],
  },
  c3w: {
    spine: [-0.1, 0.35, 0], chest: [0, 0.2, 0], uArmL: [-0.9, 0, 0.5], fArmL: [-1.5, 0, 0], uArmR: [-0.5, 0, -0.5], fArmR: [-1.6, 0, 0],
    thighR: [-0.75, 0, -0.35], shinR: [1.7, 0, 0], footR: [0.3, 0, 0], thighL: [-0.15, 0, 0.1], shinL: [0.3, 0, 0],
  },
  c3s: {
    spine: [-0.4, -0.65, 0.2], chest: [-0.1, -0.3, 0], neck: [0.25, 0.4, 0], uArmL: [-0.4, 0, 0.9], fArmL: [-1.3, 0, 0], uArmR: [0.3, 0, -0.9], fArmR: [-0.8, 0, 0],
    thighR: [-1.45, 0, -0.4], shinR: [0.05, 0, 0], footR: [0.5, 0, 0], thighL: [0.05, 0, 0.1], shinL: [0.25, 0, 0],
  },
  c4w: {
    offsetY: -0.38, spine: [0.45, 0, 0], neck: [-0.35, 0, 0], uArmL: [0.4, 0, 0.4], fArmL: [-1.2, 0, 0], uArmR: [0.5, 0, -0.4], fArmR: [-0.9, 0, 0],
    thighL: [-1.2, 0, 0.12], shinL: [1.5, 0, 0], thighR: [-1.2, 0, -0.12], shinR: [1.5, 0, 0],
  },
  c4s: {
    offsetY: 0.1, spine: [-0.35, 0, 0], chest: [-0.15, 0, 0], neck: [0.2, 0, 0], uArmL: [-0.6, 0, 1.0], fArmL: [-0.6, 0, 0], uArmR: [-0.3, 0, -1.1], fArmR: [-0.5, 0, 0],
    thighR: [-1.65, 0, -0.05], shinR: [0.0, 0, 0], footR: [0.4, 0, 0], thighL: [0.35, 0, 0.05], shinL: [1.7, 0, 0],
  },
  dodge: {
    offsetY: -0.42, spine: [1.05, 0, 0], chest: [0.4, 0, 0], neck: [0.5, 0, 0],
    uArmL: [-1.2, 0, 0.2], fArmL: [-1.9, 0, 0], uArmR: [-1.2, 0, -0.2], fArmR: [-1.9, 0, 0],
    thighL: [-1.9, 0, 0.1], shinL: [2.3, 0, 0], thighR: [-1.9, 0, -0.1], shinR: [2.3, 0, 0],
  },
  flip: {
    spine: [0.8, 0, 0], neck: [0.3, 0, 0], uArmL: [-1.0, 0, 0.4], fArmL: [-1.6, 0, 0], uArmR: [-1.0, 0, -0.4], fArmR: [-1.6, 0, 0],
    thighL: [-1.8, 0, 0.1], shinL: [2.2, 0, 0], thighR: [-1.8, 0, -0.1], shinR: [2.2, 0, 0],
  },
  guard: {
    offsetY: -0.16, spine: [0.15, 0.2, 0], chest: [0.05, 0.15, 0], neck: [0.05, -0.2, 0],
    uArmL: [-1.4, 0, -0.35], fArmL: [-1.25, 0, 0], uArmR: [-0.4, 0, -0.35], fArmR: [-1.8, 0, 0],
    thighL: [-0.45, 0, 0.15], shinL: [0.5, 0, 0], thighR: [0.25, 0, -0.15], shinR: [0.4, 0, 0],
  },
  throwWind: {
    offsetY: -0.12, spine: [0.1, -0.7, 0], chest: [0.05, -0.4, 0], uArmL: [-1.3, 0, -0.95], fArmL: [-1.9, 0, 0], uArmR: [-0.3, 0, -0.5], fArmR: [-1.3, 0, 0],
    thighL: [-0.4, 0, 0.12], shinL: [0.45, 0, 0], thighR: [0.2, 0, -0.1], shinR: [0.3, 0, 0],
  },
  throwRelease: {
    offsetY: -0.14, spine: [0.15, 0.6, 0], chest: [0.05, 0.35, 0], uArmL: [-1.5, 0, 1.0], fArmL: [-0.1, 0, 0], uArmR: [0.1, 0, -0.6], fArmR: [-1.1, 0, 0],
    thighL: [-0.55, 0, 0.12], shinL: [0.5, 0, 0], thighR: [0.35, 0, -0.1], shinR: [0.35, 0, 0],
  },
  catch: { uArmL: [-1.5, 0, 0.2], fArmL: [-0.6, 0, 0], spine: [-0.1, 0.2, 0] },
  chargeWind: { offsetY: -0.25, spine: [0.4, 0.2, 0], uArmL: [-1.35, 0, -0.3], fArmL: [-1.3, 0, 0], uArmR: [-0.2, 0, -0.4], fArmR: [-1.6, 0, 0], thighL: [-0.8, 0, 0.12], shinL: [0.9, 0, 0], thighR: [0.4, 0, -0.1], shinR: [0.6, 0, 0] },
  charge: {
    offsetY: -0.2, spine: [0.5, 0.25, 0], chest: [0.15, 0.1, 0], neck: [-0.45, -0.2, 0], uArmL: [-1.4, 0, -0.3], fArmL: [-1.2, 0, 0], uArmR: [0.3, 0, -0.4], fArmR: [-1.4, 0, 0],
    thighL: [-1.0, 0, 0.1], shinL: [0.8, 0, 0], thighR: [0.5, 0, -0.1], shinR: [0.9, 0, 0],
  },
  slamRise: {
    spine: [-0.3, 0, 0], chest: [-0.2, 0, 0], neck: [-0.3, 0, 0], uArmL: [-2.9, 0, -0.2], fArmL: [-0.5, 0, 0], uArmR: [-2.9, 0, 0.2], fArmR: [-0.5, 0, 0],
    thighL: [-1.2, 0, 0.1], shinL: [1.6, 0, 0], thighR: [-0.4, 0, -0.1], shinR: [1.2, 0, 0],
  },
  slamDown: {
    offsetY: -0.5, spine: [0.85, 0, 0], chest: [0.3, 0, 0], neck: [-0.5, 0, 0], uArmL: [-1.1, 0, -0.15], fArmL: [-0.4, 0, 0], uArmR: [-1.1, 0, 0.15], fArmR: [-0.4, 0, 0],
    thighL: [-1.5, 0, 0.25], shinL: [1.7, 0, 0], thighR: [0.2, 0, -0.2], shinR: [1.5, 0, 0], footR: [0.6, 0, 0],
  },
  dive: {
    spine: [0.35, 0, 0], neck: [-0.3, 0, 0], uArmL: [-1.4, 0, -0.2], fArmL: [-1.2, 0, 0], uArmR: [0.3, 0, -0.8], fArmR: [-0.6, 0, 0],
    thighR: [-1.25, 0, -0.05], shinR: [0.05, 0, 0], footR: [0.5, 0, 0], thighL: [0.3, 0, 0.05], shinL: [1.8, 0, 0],
  },
  slam: {
    offsetY: -0.45, spine: [0.6, 0, 0], neck: [-0.4, 0, 0], uArmL: [-1.4, 0, -0.2], fArmL: [-0.8, 0, 0], uArmR: [0.4, 0, -0.9], fArmR: [-0.6, 0, 0],
    thighL: [-1.4, 0, 0.2], shinL: [1.6, 0, 0], thighR: [0.4, 0, -0.2], shinR: [1.3, 0, 0],
  },
};

export class Captain extends MeleeHero {
  constructor(game, skin = 'classic') {
    const model = buildCaptain(skin);
    super(game, HEROES.captain, model);
    Object.assign(this.POSES, POSES);
    const shieldTrail = { width: 0.42, life: 0.14, color: SHIELD_C, opacity: 0.7, joint: 'shield' };
    this.COMBO = [
      { wind: 'c1w', strike: 'c1s', t: [0.07, 0.05, 0.08, 0.12], joint: 'handR', trail: { ...KICK_TRAIL, joint: 'handR', width: 0.14 } },
      { wind: 'c2w', strike: 'c2s', t: [0.09, 0.06, 0.08, 0.13], joint: 'shield', trail: shieldTrail, arc: 1.3, shield: true },
      { wind: 'c3w', strike: 'c3s', t: [0.1, 0.07, 0.1, 0.15], joint: 'footR', trail: { ...KICK_TRAIL, joint: 'footR' }, arc: 1.4, range: 3.3 },
      { wind: 'c4w', strike: 'c4s', t: [0.14, 0.08, 0.16, 0.22], joint: 'footR', trail: { ...KICK_TRAIL, joint: 'footR', width: 0.28 }, arc: 1.0, stop: 1.5, hop: 7 },
    ];
    this.COUNTER = { wind: 'c2w', strike: 'c2s', damage: 75, trail: { ...shieldTrail, width: 0.55 }, shield: true };
    this.FINISHER = {
      t: [0.16, 0.22, 0.1, 0.5], poses: ['c4w', 'slamRise', 'slamDown'],
      onStart() { this.game.audio?.play('swing', this.pos, { heavy: true }); },
      onCharge(target, a, dt) { this.shieldShine = 1; },
      onStrike(target, p) {
        const g = this.game;
        this.groundShock(4.5, 40, 12, 5);
        g.vfx.sparks(p, SPARK, 30, null, 16);
        g.vfx.sphere(p, { color: new THREE.Color(1, 1.05, 1.3), radius: 6, duration: 0.45 });
        g.vfx.flash(p, 0xe8f0ff, 20, 14, 0.2);
        g.audio?.play('clang', p, { pitch: 0.8 });
      },
    };
    this.hurtSound = 'punch';
    this.hasShield = true;
    this.dodgeFaces = true;
    this.shieldState = 'arm';
    this.shieldFront = 0;
    this.shieldShine = 0;
    this.restQ = model.shieldMount.quaternion.clone();
    this.abilities = [
      { key: 'SX', label: 'Combo', icon: 'punch' },
      { key: 'DX', label: 'Lancio', icon: 'shield', cooldown: () => this.cooldowns.throw || 0, max: this.def.shield.cooldown, available: () => this.shieldState !== 'returning' },
      { key: 'Q', label: 'Carica', icon: 'shieldCharge', cooldown: () => this.cooldowns.charge || 0, max: this.def.charge.cooldown, cost: this.def.charge.energy, available: () => this.shieldState === 'arm' },
      { key: 'E', label: 'Schianto', icon: 'shieldSlam', cooldown: () => this.cooldowns.slam || 0, max: this.def.slam.cooldown, cost: this.def.slam.energy, available: () => this.shieldState === 'arm' },
      { key: '⇧', label: 'Capriola', icon: 'dash', cooldown: () => this.cooldowns.dodge || 0, max: this.def.dodge.cooldown },
      { key: 'R', label: 'Scudo', icon: 'guard', available: () => this.shieldState === 'arm' },
      { key: 'F', label: 'Finisher', icon: 'finisher', available: () => !!this.game.combat?.finisherCandidate },
    ];
  }

  onSpawn() {
    this.catchShield(true);
    this.shieldFront = 0;
    this.shieldShine = 0;
    this.catchT = 0;
  }

  locomotionStyle() { return { armSwing: 0.5, lean: 0.08, runLean: 0.3 }; }

  canGuard() { return this.shieldState === 'arm'; }

  weaponJoint(joint) {
    if (joint === 'shield') return this.shieldState === 'arm' ? this.model.shield : this.rig.j.handL;
    return null;
  }

  // ---------------------------------------------------------------- acrobazie
  airJump() {
    if (this.jumps >= 2 || this.diving || this.mode !== 'air') return;
    this.jumps = 2;
    this.vel.y = this.def.jump.double;
    this.spinX = Math.PI * 2;
    this.spinSpeed = 12.5;
    this.spinDir = 1;
    this.game.audio?.play('whoosh', this.pos, { pitch: 1.3 });
    this.game.vfx.emit({ pos: v1.copy(this.pos).setY(this.pos.y + 0.3), count: 8, flat: true, speed: [2, 5], life: [0.2, 0.4], size: [0.15, 0.3], color: [1.4, 1.5, 1.8], drag: 3 });
  }

  onMoveEvent(type, data) {
    const g = this.game;
    if (type === 'dodge') {
      // capriola in avanti nella direzione della schivata
      this.spinX = Math.PI * 2;
      this.spinSpeed = (Math.PI * 2) / (this.def.dodge.dur * 0.95);
      this.spinDir = 1;
      if (this.grounded) g.vfx.dustPuff(v1.set(this.pos.x, this.groundY + 0.2, this.pos.z), 4);
    } else if (type === 'land' && data.impact > 9) {
      g.vfx.dustPuff(v1.set(this.pos.x, this.groundY + 0.2, this.pos.z), 4);
    }
  }

  onDodgeEnd() { this.spinX = 0; }

  // ---------------------------------------------------------------- combo
  onComboStrike(step, c, last, hits, p, fwd) {
    const g = this.game;
    if (c.hop) { this.vel.y = c.hop; this.grounded = false; }
    if (c.shield) {
      if (hits) { g.vfx.sparks(p, SPARK, 14, fwd, 12); g.audio?.play('clang', p, { pitch: 1.1 }); }
      this.shieldShine = 0.8;
    }
  }

  onCounterStrike(target, p, fwd) {
    this.game.vfx.sparks(p, SPARK, 20, fwd, 14);
    this.game.audio?.play('clang', p, { pitch: 0.9 });
    this.shieldShine = 1;
  }

  slamImpact(k) {
    // calcio in picchiata: impatto più contenuto ma rapido
    const g = this.game;
    this.groundShock(3.5 * k + 1, 34 * k, 12, 7);
    g.vfx.sparks(v1.set(this.pos.x, this.groundY + 0.4, this.pos.z), SPARK, 12, UP, 10);
    g.audio?.play('punch', this.pos, { heavy: true });
  }

  onBlock() { this.shieldShine = Math.max(this.shieldShine, 0.6); }

  // Parata perfetta contro un proiettile: lo scudo lo rimanda al mittente.
  onParryProjectile(info) {
    const g = this.game;
    const from = this.model.shield.getWorldPosition(new THREE.Vector3());
    const t = info.attacker?.alive ? info.attacker : g.combat.nearest(this.pos, 40);
    const to = t ? t.aimPoint(new THREE.Vector3()) : (info.from ? info.from.clone() : from.clone().addScaledVector(this.facing(v1), 20));
    const dir = to.sub(from).normalize();
    g.projectiles.fire({
      owner: 'hero', type: 'reflect', pos: from, dir, speed: 70, radius: 0.5, life: 1.5, color: [2.2, 2.4, 3.2], size: 1.2,
      target: t || null, turn: 12, homingDelay: 0,
      trail: { width: 0.2, life: 0.15, color: SHIELD_C, minDist: 0.5 },
      onHit: ({ point, target }) => {
        g.vfx.energyImpact(point, [2.2, 2.4, 3.2], 1.2);
        if (target) g.combat.applyHit(target, { damage: 40 * this.damageMul, type: 'energy', source: 'hero', point, knock: dir.clone().multiplyScalar(10).setY(4), stagger: true, heavy: true });
      },
    });
    this.shieldShine = 1;
    EventBus.emit(Events.UI_TOAST, { title: 'Colpo respinto!', subtitle: '' });
  }

  onParry() { this.shieldShine = 1; }

  // ---------------------------------------------------------------- lancio dello scudo (DX)
  heavyInput(dt, input, cam, busy) {
    if (!input.wasPressed('heavy') || busy || this.guarding) return;
    if (this.shieldState === 'out') { this.shieldState = 'returning'; return; }
    if (this.shieldState !== 'arm' || !this.cooldownReady('throw')) return;
    const g = this.game;
    this.computeAim();
    const aim = this.aim.clone();
    const first = this.shieldFirstTarget();
    this.startAction({
      name: 'shieldThrow', slow: true,
      phases: [
        {
          dur: 0.12, pose: 'throwWind', lambda: 26,
          update() { const p = first?.alive ? first.position : aim; this.aimFacing = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); },
        },
        {
          dur: 0.06, pose: 'throwRelease', lambda: 45,
          enter() { this.throwShield(first?.alive ? first : null, aim); g.audio?.play('swing', this.pos); },
        },
        { dur: 0.18, pose: 'throwRelease', lambda: 14 },
      ],
    });
  }

  shieldFirstTarget() {
    const c = this.game.combat;
    if (c.lockTarget?.alive && c.lockTarget.position.distanceTo(this.pos) < this.def.shield.range) return c.lockTarget;
    const cam = this.game.cameraRig;
    this.chest(v3);
    return c.assistTarget(cam.camera.position, cam.lookDir, v3, this.def.shield.range) || null;
  }

  throwShield(target, aim) {
    const S = this.def.shield;
    const g = this.game;
    const sh = this.model.shield;
    sh.getWorldPosition(v1);
    g.scene.attach(sh);
    this.shieldState = 'out';
    this.shieldPos = v1.clone();
    this.shieldTarget = target;
    this.shieldAim = aim.clone();
    this.shieldDir = new THREE.Vector3().subVectors(target ? target.aimPoint(v2) : aim, v1).normalize();
    this.shieldHit = new Set();
    this.shieldBounces = 0;
    this.shieldDist = 0;
    this.shieldSpin = 0;
    this.shieldTrail = g.vfx.trail({ width: 0.34, life: 0.2, color: SHIELD_C, minDist: 0.3, opacity: 0.8 });
    this.shieldTrail.head = this.shieldPos;
    this.setCooldown('throw', S.cooldown);
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'shieldThrow' });
  }

  updateShield(dt) {
    if (this.shieldState === 'arm') return;
    const S = this.def.shield;
    const g = this.game;
    const prev = v3.copy(this.shieldPos);
    const step = (this.shieldState === 'returning' ? S.speed * 1.15 : S.speed) * dt;
    if (this.shieldState === 'out') {
      const t = this.shieldTarget;
      if (t && t.alive) this.shieldDir.subVectors(t.aimPoint(v2), this.shieldPos).normalize();
      const hit = g.collision.raycast(prev.x, prev.y, prev.z, this.shieldDir.x, this.shieldDir.y, this.shieldDir.z, step + 0.3, {});
      this.shieldPos.addScaledVector(this.shieldDir, step);
      this.shieldDist += step;
      // colpisce chi incontra lungo il tragitto
      const n = g.combat.damageLine(prev, this.shieldPos, S.radius, { damage: S.damage * this.damageMul, knockForce: 9, launch: 3, type: 'melee', source: 'hero', stagger: true, heavy: true, hitstop: COMBAT.HITSTOP_LIGHT }, this.shieldHit);
      if (n) this.shieldImpact(this.shieldPos);
      if (t && (!t.alive || this.shieldHit.has(t))) this.nextBounce();
      else if (hit) {
        const p = v2.set(hit.x, hit.y, hit.z);
        this.shieldImpact(p);
        if (hit.box?.tag === 'car') g.props.damageBox(hit.box, 40, p);
        this.shieldPos.copy(p);
        this.nextBounce();
      } else if (!t && this.shieldDist > S.range) this.shieldState = 'returning';
    } else {
      this.rig.j.handL.getWorldPosition(v2);
      v1.subVectors(v2, this.shieldPos);
      const d = v1.length();
      if (d <= step + 0.6) { this.catchShield(); return; }
      this.shieldPos.addScaledVector(v1.divideScalar(d), step);
      this.shieldDir.copy(v1);
      const n = g.combat.damageLine(prev, this.shieldPos, S.radius, { damage: S.damage * 0.6 * this.damageMul, knockForce: 6, launch: 2, type: 'melee', source: 'hero', stagger: true }, this.shieldHit);
      if (n) this.shieldImpact(this.shieldPos);
    }
    // disco orizzontale che ruota sul proprio asse
    const sh = this.model.shield;
    this.shieldSpin += dt * 26;
    sh.position.copy(this.shieldPos);
    sh.quaternion.setFromAxisAngle(XAXIS, -Math.PI / 2);
    q1.setFromAxisAngle(UP, Math.atan2(this.shieldDir.x, this.shieldDir.z));
    sh.quaternion.premultiply(q1);
    sh.rotateZ(this.shieldSpin);
    sh.rotateX(0.15);
  }

  // Rimbalzo verso il nemico più vicino non ancora colpito; altrimenti ritorno.
  nextBounce() {
    const S = this.def.shield;
    this.shieldBounces++;
    if (this.shieldBounces > S.bounces) { this.shieldState = 'returning'; this.shieldHit = new Set(); return; }
    let best = null; let bd = S.bounceRange;
    for (const t of this.game.combat.targets) {
      if (!t.alive || this.shieldHit.has(t)) continue;
      const d = t.position.distanceTo(this.shieldPos);
      if (d < bd) { bd = d; best = t; }
    }
    if (best) {
      this.shieldTarget = best;
      this.game.audio?.play('clang', this.shieldPos, { pitch: 1.2 });
    } else {
      this.shieldState = 'returning';
      this.shieldHit = new Set();
    }
  }

  shieldImpact(p) {
    const g = this.game;
    g.vfx.sparks(p, SPARK, 16, null, 12);
    g.vfx.energyImpact(p, [2.4, 2.5, 3], 0.8);
    g.audio?.play('clang', p, { pitch: rand(0.9, 1.2) });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.12 });
  }

  catchShield(silent = false) {
    const sh = this.model.shield;
    const mount = this.model.shieldMount;
    if (this.shieldTrail) { this.shieldTrail.detach(); this.shieldTrail.head = null; this.shieldTrail = null; }
    if (sh.parent !== mount) mount.add(sh);
    sh.position.set(0, 0, 0);
    sh.rotation.set(0, 0, 0);
    const was = this.shieldState;
    this.shieldState = 'arm';
    if (silent || was === 'arm') return;
    this.catchT = 0.25;
    this.shieldShine = 0.7;
    this.game.audio?.play('clang', this.pos, { pitch: 0.75 });
    this.game.vfx.sparks(sh.getWorldPosition(v1), SPARK, 8, null, 6);
  }

  // ---------------------------------------------------------------- carica con lo scudo (Q)
  special1() {
    const C = this.def.charge;
    const g = this.game;
    if (this.shieldState !== 'arm' || !this.cooldownReady('charge') || !this.spendEnergy(C.energy)) { g.audio?.play('ui'); return; }
    this.setCooldown('charge', C.cooldown);
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'charge' });
    const lock = g.combat.lockTarget;
    const dir = new THREE.Vector3();
    const hitSet = new Set();
    this.startAction({
      name: 'shieldCharge', slow: false, noDodge: true,
      phases: [
        {
          dur: 0.12, pose: 'chargeWind', lambda: 24,
          enter() {
            if (lock?.alive) dir.subVectors(lock.position, this.pos).setY(0).normalize();
            else dir.copy(g.cameraRig.forward);
            this.yaw = Math.atan2(dir.x, dir.z);
            this.vel.set(0, this.vel.y, 0);
          },
        },
        {
          dur: C.distance / C.speed, pose: 'charge', lambda: 20,
          enter() { this.iframes = C.distance / C.speed + 0.1; g.audio?.play('whoosh', this.pos, { pitch: 0.8 }); },
          update(a, dt) {
            this.aimFacing = this.yaw;
            this.vel.x = dir.x * C.speed; this.vel.z = dir.z * C.speed;
            // travolge i nemici davanti
            const shieldP = this.model.shield.getWorldPosition(v1);
            for (const t of g.combat.targets) {
              if (!t.alive || hitSet.has(t)) continue;
              v2.subVectors(t.position, this.pos);
              const dy = v2.y; v2.y = 0;
              if (v2.length() - t.radius > 1.9 || Math.abs(dy) > 2.2 || v2.normalize().dot(dir) < 0.1) continue;
              hitSet.add(t);
              const side = v2.addScaledVector(dir, -v2.dot(dir)).multiplyScalar(6);
              g.combat.applyHit(t, { damage: C.damage * this.damageMul, type: 'melee', source: 'hero', point: shieldP.clone(), knock: dir.clone().multiplyScalar(C.knock).add(side).setY(6), heavy: true, stagger: true, hitstop: COMBAT.HITSTOP_LIGHT });
              g.vfx.sparks(shieldP, SPARK, 14, dir, 12);
              g.audio?.play('clang', shieldP);
              EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.22 });
            }
            g.props?.damageRadius(v2.copy(this.pos).addScaledVector(dir, 1.2).setY(this.pos.y + 1), 1.6, 30, 'hero');
            if (Math.random() < 0.5) g.vfx.dustPuff(v2.set(this.pos.x, this.groundY + 0.2, this.pos.z), 1);
            this.shieldShine = 0.5;
            // si ferma contro un muro
            if (this.hitWall && this.wallNormal.dot(dir) < -0.6) {
              this.shieldImpact(shieldP);
              this.vel.x = -dir.x * 4; this.vel.z = -dir.z * 4;
              a.t = 999;
            }
          },
        },
        { dur: 0.22, pose: 'charge', lambda: 10, enter() { this.vel.x *= 0.25; this.vel.z *= 0.25; } },
      ],
    });
  }

  // ---------------------------------------------------------------- schianto dello scudo (E)
  special2() {
    const S = this.def.slam;
    const g = this.game;
    if (this.shieldState !== 'arm' || !this.cooldownReady('slam') || !this.spendEnergy(S.energy)) { g.audio?.play('ui'); return; }
    this.setCooldown('slam', S.cooldown);
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'slam' });
    const target = g.combat.lockTarget?.alive ? g.combat.lockTarget : this.meleeTarget(8);
    const impact = (a) => {
      if (a.data.done) return;
      a.data.done = true;
      const p = v1.set(this.pos.x, this.groundY, this.pos.z);
      this.groundShock(S.radius, S.damage, 18, 9);
      g.vfx.ring(v2.copy(p).setY(p.y + 0.1), { color: new THREE.Color(1.6, 1.7, 2.2), radius: S.radius * 1.3, duration: 0.4, opacity: 1 });
      g.vfx.sphere(v2.copy(p).setY(p.y + 0.6), { color: new THREE.Color(1, 1.1, 1.5), radius: S.radius, duration: 0.45 });
      g.vfx.sparks(v2, SPARK, 34, UP, 16);
      g.vfx.flash(v2, 0xe8f0ff, 30, 20, 0.25);
      g.audio?.play('clang', p, { pitch: 0.55 });
      g.audio?.play('landing', p, { hard: true });
      EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.6 });
      EventBus.emit(Events.TIME_SLOW, { scale: 0.4, duration: 0.2 });
      this.shieldShine = 1;
    };
    this.startAction({
      name: 'shieldSlam', slow: true, noDodge: true, noLandFx: true,
      phases: [
        {
          dur: 0.4, pose: 'slamRise', lambda: 14,
          enter() {
            this.vel.y = 11; this.grounded = false; this.pos.y += 0.05;
            if (target) {
              v2.subVectors(target.position, this.pos).setY(0);
              const d = Math.min(v2.length(), 9);
              v2.normalize().multiplyScalar(d / 0.9);
              this.vel.x = v2.x; this.vel.z = v2.z;
              this.yaw = Math.atan2(v2.x, v2.z);
            } else { this.vel.x *= 0.3; this.vel.z *= 0.3; }
            this.iframes = 1;
            g.audio?.play('jump', this.pos);
          },
          update() { this.aimFacing = this.yaw; },
        },
        {
          dur: 0.7, pose: 'slamDown', lambda: 22,
          enter(a) { this.vel.y = -28; a.data.done = false; },
          update(a) {
            this.aimFacing = this.yaw;
            if (!a.data.done && this.grounded) { impact(a); a.t = Math.max(a.t, 0.7 - 0.35); this.vel.x = 0; this.vel.z = 0; }
          },
        },
      ],
      end(a) { if (!a.data.done && this.alive) impact(a); },
    });
  }

  // ---------------------------------------------------------------- per frame
  updateHero(dt) {
    this.updateShield(dt);
    this.catchT = Math.max(0, this.catchT - dt);
    this.shieldShine = Math.max(0, this.shieldShine - dt * 2.5);
  }

  extraPose(a) {
    if (this.dodgeT <= 0 && this.spinX > 0 && !this.grounded && !this.action) a.apply(this.POSES.flip, 0.9);
    if (this.catchT > 0 && !this.action) a.apply(this.POSES.catch, this.catchT / 0.25);
  }

  updateHeroFx(dt) {
    const mount = this.model.shieldMount;
    // In guardia, in carica e nei colpi di scudo lo scudo si orienta verso il nemico.
    const act = this.action?.def.name;
    const ph = this.action ? this.action.def.phases[this.action.i].pose : null;
    const front = this.guarding || act === 'shieldCharge' || (act === 'counter' && ph === 'c2s') || ph === 'c2s' || ph === 'charge' || ph === 'chargeWind';
    const up = act === 'shieldSlam' || ph === 'slamRise' || ph === 'slamDown';
    this.shieldFront = damp(this.shieldFront, front || up ? 1 : 0, 18, dt);
    if (this.shieldFront > 0.01 && this.shieldState === 'arm') {
      q2.setFromAxisAngle(UP, this.yaw);
      if (up) q1.setFromAxisAngle(XAXIS, ph === 'slamDown' ? Math.PI / 2 : -Math.PI / 2), q2.multiply(q1);
      mount.parent.getWorldQuaternion(q1);
      q1.invert().multiply(q2);
      mount.quaternion.copy(this.restQ).slerp(q1, this.shieldFront);
    } else mount.quaternion.copy(this.restQ);
    this.model.shieldShine.material.opacity = clamp(this.shieldShine * 0.5, 0, 0.6);
    if (this.guarding) {
      this.light.color.setRGB(0.8, 0.85, 1);
      this.model.shield.getWorldPosition(this.light.position);
      this.light.intensity = 1.5 + this.shieldShine * 6;
    } else this.light.intensity = this.shieldShine * 5;
  }

  disposeHero() { this.catchShield(true); }
}
