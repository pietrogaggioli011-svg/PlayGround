// Combattimento, effetti visivi e sonori di Iron Man (si innesta sulla classe IronMan).
// Ogni attacco ha anticipazione (windup), impatto (strike) e recupero.
import * as THREE from 'three';
import { COMBAT } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, rand } from '../../core/MathUtils.js';
import { mirror } from '../Rig.js';

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const REP = [1.4, 2.6, 4.2];
const REP_BIG = [2.6, 4.4, 6.5];
const REP_C = new THREE.Color(0.55, 0.85, 1.6);

const POSE = {
  jabWind: { spine: [0.08, 0.25, 0], chest: [0, 0.3, 0], uArmL: [-0.35, 0, 0.35], fArmL: [-1.9, 0, 0], uArmR: [-0.5, 0, -0.2], fArmR: [-1.8, 0, 0] },
  jabStrike: {
    spine: [0.15, -0.25, 0], chest: [0, -0.3, 0], uArmL: [-1.55, 0, -0.18], fArmL: [-0.08, 0, 0], handL: [0, 0, 0],
    uArmR: [-0.6, 0, -0.25], fArmR: [-1.9, 0, 0], thighL: [-0.5, 0, 0.05], shinL: [0.45, 0, 0], thighR: [0.3, 0, -0.05], shinR: [0.35, 0, 0], offsetY: -0.08,
  },
  upperWind: {
    offsetY: -0.28, spine: [0.35, 0.35, 0], chest: [0.1, 0.2, 0], uArmR: [0.55, 0, -0.35], fArmR: [-1.7, 0, 0], uArmL: [-0.7, 0, 0.3], fArmL: [-1.6, 0, 0],
    thighL: [-0.7, 0, 0.1], shinL: [1.0, 0, 0], thighR: [0.1, 0, -0.1], shinR: [0.9, 0, 0],
  },
  upperStrike: {
    offsetY: 0.06, spine: [-0.2, -0.3, 0], chest: [-0.1, -0.2, 0], neck: [-0.3, 0, 0], uArmR: [-2.75, 0, 0.12], fArmR: [-0.35, 0, 0], handR: [-1.2, 0, 0],
    uArmL: [0.4, 0, 0.5], fArmL: [-0.8, 0, 0], thighL: [-0.3, 0, 0.05], shinL: [0.2, 0, 0], thighR: [0.4, 0, -0.05], shinR: [0.5, 0, 0], footR: [0.6, 0, 0],
  },
  heavyWind: {
    offsetY: -0.2, spine: [0.15, 0.6, 0], chest: [0, 0.35, 0], uArmR: [0.9, 0, -0.6], fArmR: [-1.5, 0, 0], uArmL: [-1.0, 0, 0.2], fArmL: [-0.6, 0, 0],
    thighL: [-0.6, 0, 0.12], shinL: [0.7, 0, 0], thighR: [0.4, 0, -0.1], shinR: [0.5, 0, 0],
  },
  heavyStrike: {
    offsetY: -0.15, spine: [0.3, -0.5, 0], chest: [0.1, -0.35, 0], uArmR: [-1.6, 0, 0.15], fArmR: [-0.05, 0, 0], handR: [-1.3, 0, 0],
    uArmL: [0.3, 0, 0.5], fArmL: [-1.2, 0, 0], thighL: [-0.85, 0, 0.12], shinL: [0.7, 0, 0], thighR: [0.55, 0, -0.1], shinR: [0.3, 0, 0],
  },
  uniWind: {
    spine: [0.2, 0, 0], chest: [0.25, 0, 0], neck: [0.2, 0, 0], uArmL: [-0.6, 0, -0.5], fArmL: [-1.9, 0, 0], uArmR: [-0.6, 0, 0.5], fArmR: [-1.9, 0, 0],
    thighL: [-0.3, 0, 0.1], shinL: [0.5, 0, 0], thighR: [-0.2, 0, -0.1], shinR: [0.4, 0, 0], offsetY: -0.12,
  },
  uniFire: {
    spine: [-0.28, 0, 0], chest: [-0.22, 0, 0], neck: [0.25, 0, 0], uArmL: [0.75, 0, 1.0], fArmL: [-0.35, 0, 0], handL: [-1.2, 0, 0],
    uArmR: [0.75, 0, -1.0], fArmR: [-0.35, 0, 0], handR: [-1.2, 0, 0], thighL: [-0.35, 0, 0.18], shinL: [0.45, 0, 0], thighR: [0.35, 0, -0.18], shinR: [0.35, 0, 0], offsetY: -0.1,
  },
  missiles: { spine: [0.1, 0, 0], chest: [0.12, 0, 0], uArmL: [-0.3, 0, 0.75], fArmL: [-0.7, 0, 0], uArmR: [-0.3, 0, -0.75], fArmR: [-0.7, 0, 0] },
  grab: { spine: [0.15, 0, 0], uArmL: [-1.45, 0, -0.25], fArmL: [-0.4, 0, 0], handL: [0, 0, 0], uArmR: [-0.2, 0, -0.5], fArmR: [-1.9, 0, 0], handR: [-1.2, 0, 0] },
  pointBlank: { spine: [-0.1, -0.2, 0], uArmL: [0.2, 0, 0.6], fArmL: [-0.6, 0, 0], uArmR: [-1.55, 0, 0.05], fArmR: [0, 0, 0], handR: [-1.4, 0, 0], thighL: [-0.4, 0, 0.1], shinL: [0.4, 0, 0] },
};
POSE.crossWind = mirror(POSE.jabWind);
POSE.crossStrike = mirror(POSE.jabStrike);

const methods = {
  initCombat() {
    const d = this.def;
    this.action = null;
    this.aimFacing = null;
    this.nextHand = 'R';
    this.repTimer = 0;
    this.repChain = 0;
    this.recoil = { L: 0, R: 0 };
    this.aimPitch = 0;
    this.charging = false;
    this.chargeT = 0;
    this.comboStep = 0;
    this.comboReset = 0;
    this.missileQueue = [];
    this.missileTimer = 0;
    this.podsT = 0;
    this.aim = new THREE.Vector3();
    this.inCombo = false;
    this.abilities = [
      { key: 'SX', label: 'Repulsori', icon: 'repulsor' },
      { key: 'DX', label: 'Raggio', icon: 'charge', cost: d.charge.energy },
      { key: 'Q', label: 'Missili', icon: 'missiles', cooldown: () => this.cooldowns.missiles || 0, max: d.missiles.cooldown, cost: d.missiles.energy },
      { key: 'E', label: 'Unibeam', icon: 'unibeam', cooldown: () => this.cooldowns.unibeam || 0, max: d.unibeam.cooldown, cost: d.unibeam.energy },
      { key: '⇧', label: 'Dash', icon: 'dash', cooldown: () => this.cooldowns.dash || 0, max: d.dash.cooldown, cost: d.dash.cost },
      { key: 'F', label: 'Finisher', icon: 'finisher', available: () => !!this.game.combat?.finisherCandidate },
    ];
  },

  initEffects() {
    this.light = new THREE.PointLight(0x9fd8ff, 0, 9, 2);
    this.game.scene.add(this.light);
    this.emitPts = { hands: [new THREE.Vector3(), new THREE.Vector3()], feet: [new THREE.Vector3(), new THREE.Vector3()] };
    this.trails = null;
  },

  // ---------------------------------------------------------------- input combattimento
  updateCombat(dt, input) {
    const d = this.def;
    this.repTimer -= dt;
    this.recoil.L = Math.max(0, this.recoil.L - dt);
    this.recoil.R = Math.max(0, this.recoil.R - dt);
    this.comboReset -= dt;
    if (this.comboReset <= 0) this.comboStep = 0;
    this.podsT = Math.max(0, this.podsT - dt);
    this.attackSlow = false;
    this.aimFacing = null;
    this.inCombo = false;
    if (!this.alive) return;

    if (this.action) this.updateAction(dt, input);
    this.updateMissiles(dt);

    const busy = !!this.action && !this.action.def.cancelable;
    const g = this.game;

    // Finisher
    if (input.wasPressed('finisher') && g.combat?.finisherCandidate && !busy) { this.startFinisher(g.combat.finisherCandidate); return; }
    // Abilità speciali
    if (input.wasPressed('special1') && !busy) this.fireMissiles();
    if (input.wasPressed('special2') && !busy) this.startUnibeam();

    // Attacco leggero: repulsori a distanza oppure combo corpo a corpo da vicino
    if (input.wasPressed('light')) {
      const close = this.meleeTarget();
      if (close && (!this.action || this.action.def.melee)) {
        if (this.action?.def.melee) this.action.queued = true;
        else this.startMelee(close);
      }
    }
    if (input.isDown('light') && !busy && !this.action?.def.melee && !this.charging) {
      this.computeAim();
      this.aimFacing = Math.atan2(this.aim.x - this.pos.x, this.aim.z - this.pos.z);
      if (this.repTimer <= 0) {
        this.repChain++;
        const big = this.repChain % d.repulsor.comboEvery === 0;
        this.fireRepulsor(big);
        this.repTimer = big ? d.repulsor.interval * 2.2 : d.repulsor.interval;
      }
    } else if (!input.isDown('light')) {
      this.repChain = 0;
    }

    // Attacco pesante: pugno caricato da vicino, raggio caricato a distanza
    if (input.wasPressed('heavy') && !busy) {
      const close = this.meleeTarget();
      if (close) this.startHeavy(close);
      else { this.charging = true; this.chargeT = 0; }
    }
    if (this.charging) {
      this.chargeT += dt;
      this.attackSlow = true;
      this.computeAim();
      this.aimFacing = Math.atan2(this.aim.x - this.pos.x, this.aim.z - this.pos.z);
      const k = clamp((this.chargeT - d.charge.min) / (d.charge.max - d.charge.min), 0, 1);
      g.audio?.setCharge(this.chargeT > d.charge.min ? 0.2 + k * 0.8 : 0, this.pos);
      // bagliore crescente nel palmo
      this.rig.j.handR.getWorldPosition(v1);
      g.vfx.emit({ pos: v1, count: 1, exact: true, life: [0.05, 0.08], size: [0.5 + k * 1.6, 0.6 + k * 1.8], sizeEnd: 1, color: REP_BIG, drag: 0 });
      if (k > 0.2) g.vfx.emit({ pos: v1, count: 1, exact: true, jitter: 0.9, speed: [-3, -2], life: [0.15, 0.25], size: [0.08, 0.14], color: REP, drag: 0 });
      if (!input.isDown('heavy')) {
        this.charging = false;
        g.audio?.setCharge(0, this.pos);
        this.fireCharged(this.chargeT < d.charge.min ? 0 : k);
      }
    }
  },

  computeAim() {
    this.chest(v3);
    this.aimPoint(this.aim, v3, 220);
    return this.aim;
  },

  meleeTarget() {
    const c = this.game.combat;
    if (!c) return null;
    const r = this.def.melee.range + (this.mode === 'flight' ? 4 : 1.6);
    return c.nearest(this.pos, r, (t) => Math.abs(t.position.y + t.height * 0.5 - (this.pos.y + 1)) < 2.8);
  },

  // ---------------------------------------------------------------- azioni a fasi
  startAction(def) {
    this.action = { def, t: 0, i: 0, queued: false, data: {} };
    def.phases[0].enter?.call(this, this.action);
  },

  updateAction(dt, input) {
    const a = this.action;
    // Cancellazione nel recupero: l'input successivo parte subito (combo fluide).
    if (a.queued && a.def.next && a.def.cancelFrom !== undefined && a.i >= a.def.cancelFrom) {
      this.action = null;
      a.def.end?.call(this, a);
      a.def.next.call(this);
      return;
    }
    const ph = a.def.phases[a.i];
    a.t += dt;
    ph.update?.call(this, a, dt, input);
    if (a.def.slow) this.attackSlow = true;
    if (a.def.melee) this.inCombo = true;
    if (a.t >= ph.dur) {
      a.t = 0;
      a.i++;
      if (a.i >= a.def.phases.length) {
        this.action = null;
        a.def.end?.call(this, a);
        if (a.queued && a.def.next) a.def.next.call(this);
        return;
      }
      a.def.phases[a.i].enter?.call(this, a);
    }
  },

  // ---------------------------------------------------------------- repulsori
  muzzle(side, out) {
    const j = this.rig.j[`uArm${side}`];
    j.getWorldPosition(out);
    v2.subVectors(this.aim, out).normalize();
    return out.addScaledVector(v2, 0.72);
  },

  fireRepulsor(big) {
    const d = this.def.repulsor;
    const g = this.game;
    const sides = big ? ['L', 'R'] : [this.nextHand];
    this.nextHand = this.nextHand === 'R' ? 'L' : 'R';
    for (const side of sides) {
      const from = this.muzzle(side, new THREE.Vector3());
      const dir = new THREE.Vector3().subVectors(this.aim, from).normalize();
      g.projectiles.fire({
        owner: 'hero', type: 'repulsor', pos: from, dir, speed: d.speed, radius: big ? 0.55 : 0.32, life: 1.5,
        color: big ? REP_BIG : REP, size: big ? 1.5 : 0.9,
        trail: { width: big ? 0.32 : 0.15, life: 0.12, color: REP_C, minDist: 0.6 },
        onHit: (h) => this.repulsorHit(h, big, dir),
      });
      g.vfx.emit({ pos: from, count: 3, exact: true, life: [0.05, 0.09], size: [big ? 1.6 : 0.9, big ? 2.2 : 1.3], sizeEnd: 1.4, color: big ? REP_BIG : REP, drag: 0 });
      g.vfx.emit({ pos: from, count: 5, dir, spread: 0.4, speed: [6, 14], life: [0.08, 0.16], size: [0.06, 0.12], color: REP, drag: 4 });
      g.vfx.flash(from, 0x8fdcff, big ? 14 : 6, 8, 0.07);
      this.recoil[side] = 0.13;
    }
    g.audio?.play('repulsor', this.pos, { big });
    if (big) EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.12 });
  },

  repulsorHit({ point, normal, target, box }, big, dir) {
    const d = this.def.repulsor;
    const g = this.game;
    const dmg = big ? d.bigDamage : d.damage;
    if (target) {
      g.combat.applyHit(target, {
        damage: dmg, type: 'energy', source: 'hero', point,
        knock: dir.clone().multiplyScalar(big ? d.bigKnock : d.knock).setY(big ? 3 : 0.5),
        stagger: big, hitstop: big ? COMBAT.HITSTOP_LIGHT : 0,
      });
    } else if (box?.tag === 'car') {
      g.props.damageBox(box, dmg, point);
    } else if (box && box !== 'ground') {
      g.vfx.dustPuff(point, 2, [0.55, 0.52, 0.48]);
      if (big) g.vfx.spawnDebris(point, 3, { floor: g.collision.groundHeight(point.x, point.z, point.y), speed: [2, 6], size: [0.08, 0.2] });
    }
    g.vfx.energyImpact(point, big ? REP_BIG : REP, big ? 1.5 : 0.7, normal);
    if (big) g.combat.damageRadius(point, 2.6, { damage: 10, knockForce: 7, launch: 2, source: 'hero', type: 'energy', breaksLamps: false }, { skip: target });
  },

  // ---------------------------------------------------------------- raggio caricato
  fireCharged(k) {
    const d = this.def.charge;
    const g = this.game;
    const strong = k > 0 && this.spendEnergy(d.energy);
    if (!strong) k = 0.12;
    this.computeAim();
    const from = this.muzzle('R', new THREE.Vector3());
    const dir = new THREE.Vector3().subVectors(this.aim, from).normalize();
    const hit = g.collision.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, 170, {});
    const end = hit ? new THREE.Vector3(hit.x, hit.y, hit.z) : from.clone().addScaledVector(dir, 170);
    const radius = d.radius * (0.5 + k);
    const damage = d.damage[0] + (d.damage[1] - d.damage[0]) * k;
    g.vfx.beam(from, end, { radius: 0.2 + k * 0.38, color: REP_C, duration: 0.2 + k * 0.22 });
    g.combat.damageLine(from, end, radius, { damage, knockForce: 6 + k * 14, launch: 2 + k * 6, type: 'energy', source: 'hero', stagger: true, hitstop: k > 0.5 ? COMBAT.HITSTOP_HEAVY : COMBAT.HITSTOP_LIGHT });
    const blast = d.blast[0] + (d.blast[1] - d.blast[0]) * k;
    g.vfx.energyImpact(end, REP_BIG, 1 + k * 2.2, hit ? new THREE.Vector3(hit.nx, hit.ny, hit.nz) : null);
    g.vfx.sphere(end, { color: new THREE.Color(0.4, 0.8, 1.6), radius: blast, duration: 0.4 });
    if (hit && hit.ny > 0.5) g.vfx.groundImpact(end, blast * 0.7, { energy: REP, debris: Math.round(6 + k * 10) });
    else g.vfx.spawnDebris(end, Math.round(4 + k * 8), { floor: g.collision.groundHeight(end.x, end.z, end.y) });
    if (hit?.box?.tag === 'car') g.props.damageBox(hit.box, damage, end);
    g.combat.damageRadius(end, blast, { damage: damage * 0.45, knockForce: 8 + k * 10, launch: 3 + k * 6, type: 'energy', source: 'hero' });
    g.vfx.flash(from, 0x8fdcff, 8 + k * 14, 10, 0.12);
    g.audio?.play('repulsor', this.pos, { big: true });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.18 + k * 0.4 });
    if (k > 0.6) EventBus.emit(Events.CAMERA_ZOOM, { amount: 0.25, duration: 0.45 });
    this.recoil.R = 0.3;
    if (this.mode === 'flight') this.vel.addScaledVector(dir, -(3 + k * 9));
  },

  // ---------------------------------------------------------------- corpo a corpo
  startMelee(target) {
    const m = this.def.melee;
    const step = this.comboStep % 3;
    this.comboStep = step + 1;
    this.comboReset = 0.9;
    const wind = ['jabWind', 'crossWind', 'upperWind'][step];
    const strike = ['jabStrike', 'crossStrike', 'upperStrike'][step];
    const last = step === 2;
    this.startAction({
      name: `punch${step + 1}`, melee: true, slow: true, cancelFrom: last ? 4 : 3,
      phases: [
        { dur: last ? 0.16 : 0.09, pose: wind, lambda: 22, enter() { this.lungeTarget = target; }, update(a, dt) { this.lunge(dt, 1.5); } },
        { dur: 0.07, pose: strike, lambda: 40, enter() { this.meleeStrike(step, m); }, update(a, dt) { this.lunge(dt, 1.4); } },
        { dur: last ? 0.16 : 0.09, pose: strike, lambda: 20 },
        { dur: last ? 0.22 : 0.13, pose: null, lambda: 10 },
      ],
      next() {
        const t = this.meleeTarget();
        if (t) this.startMelee(t);
      },
    });
  },

  // Avvicinamento "magnetico" al bersaglio durante l'anticipazione.
  lunge(dt, stop) {
    const t = this.lungeTarget;
    if (!t || !t.alive) return;
    v1.subVectors(t.position, this.pos);
    const dy = v1.y + t.height * 0.4 - 1;
    v1.y = 0;
    const dist = v1.length() - t.radius;
    this.yaw = Math.atan2(v1.x, v1.z);
    this.aimFacing = this.yaw;
    if (dist > stop) {
      v1.normalize();
      const sp = Math.min(22, (dist - stop) * 14);
      this.vel.x = v1.x * sp;
      this.vel.z = v1.z * sp;
      if (this.mode === 'flight') this.vel.y = clamp(dy * 8, -15, 15);
    } else {
      this.vel.x *= 0.5; this.vel.z *= 0.5;
      if (this.mode === 'flight') this.vel.y *= 0.5;
    }
  },

  meleeStrike(step, m) {
    const g = this.game;
    const fwd = this.facing(new THREE.Vector3());
    const last = step === 2;
    const n = g.combat.meleeArc(this.pos, fwd, m.range, 1.0, {
      damage: m.damage[step], knockForce: m.knock[step], launch: last ? 10 : 1.5, type: 'melee', source: 'hero',
      stagger: true, hitstop: last ? COMBAT.HITSTOP_HEAVY : COMBAT.HITSTOP_LIGHT, heavy: last,
    });
    const hand = this.rig.j[step === 0 ? 'handL' : 'handR'];
    hand.getWorldPosition(v1);
    v1.addScaledVector(fwd, 0.3);
    if (n > 0) {
      g.vfx.energyImpact(v1, last ? REP_BIG : [2.5, 2.2, 1.8], last ? 1.4 : 0.6, fwd);
      g.vfx.sphere(v1, { color: new THREE.Color(0.8, 0.9, 1.2), radius: last ? 3 : 1.4, duration: 0.25 });
      EventBus.emit(Events.CAMERA_SHAKE, { amount: last ? 0.35 : 0.14 });
      if (last) g.audio?.play('repulsor', this.pos, { big: true });
    } else g.audio?.play('whoosh', this.pos, { pitch: 1.4 });
  },

  startHeavy(target) {
    this.startAction({
      name: 'heavy', melee: true, slow: true,
      phases: [
        { dur: 0.24, pose: 'heavyWind', lambda: 14, enter() { this.lungeTarget = target; }, update(a, dt) { this.lunge(dt, 1.6); } },
        {
          dur: 0.08, pose: 'heavyStrike', lambda: 45,
          enter() {
            const g = this.game;
            const fwd = this.facing(new THREE.Vector3());
            const n = g.combat.meleeArc(this.pos, fwd, this.def.melee.range + 0.4, 1.1, {
              damage: 42, knockForce: 22, launch: 6, type: 'melee', source: 'hero', stagger: true, heavy: true, hitstop: COMBAT.HITSTOP_HEAVY * 1.3,
            });
            this.rig.j.handR.getWorldPosition(v1);
            g.vfx.energyImpact(v1, REP_BIG, n ? 2 : 1, fwd);
            g.vfx.sphere(v1, { color: new THREE.Color(0.6, 0.85, 1.4), radius: 4, duration: 0.3 });
            g.audio?.play('repulsor', this.pos, { big: true });
            EventBus.emit(Events.CAMERA_SHAKE, { amount: n ? 0.5 : 0.2 });
          },
        },
        { dur: 0.16, pose: 'heavyStrike', lambda: 20 },
        { dur: 0.28, pose: null, lambda: 9 },
      ],
    });
  },

  // ---------------------------------------------------------------- micro-missili
  fireMissiles() {
    const d = this.def.missiles;
    const g = this.game;
    if (!this.cooldownReady('missiles') || !this.spendEnergy(d.energy)) { g.audio?.play('ui'); return; }
    this.setCooldown('missiles', d.cooldown);
    this.computeAim();
    const c = g.combat;
    let list = c.targets.filter((t) => t.alive && t.position.distanceTo(this.pos) < 95);
    list.sort((a, b) => a.position.distanceToSquared(this.pos) - b.position.distanceToSquared(this.pos));
    if (c.lockTarget) list = [c.lockTarget, ...list.filter((t) => t !== c.lockTarget)];
    this.missileQueue = [];
    for (let i = 0; i < d.count; i++) this.missileQueue.push(list.length ? list[i % list.length] : null);
    this.missileTimer = 0.12;
    this.podsT = 1.3;
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'missiles' });
  },

  updateMissiles(dt) {
    const pods = this.model.pods;
    const s = this.podsT > 0 ? 1 : 0.001;
    for (const p of pods) p.scale.setScalar(p.scale.x + (s - p.scale.x) * Math.min(1, dt * 14));
    if (!this.missileQueue.length) return;
    this.aimFacing = this.aimFacing ?? Math.atan2(this.aim.x - this.pos.x, this.aim.z - this.pos.z);
    this.missileTimer -= dt;
    if (this.missileTimer > 0) return;
    this.missileTimer = 0.07;
    const d = this.def.missiles;
    const g = this.game;
    const target = this.missileQueue.shift();
    const pod = pods[this.missileQueue.length % 2];
    pod.getWorldPosition(v1);
    const fwd = this.facing(new THREE.Vector3());
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x).multiplyScalar(rand(-0.7, 0.7));
    let dir;
    if (target) dir = new THREE.Vector3(0, 1, 0).add(fwd.multiplyScalar(0.5)).add(side);
    else { this.computeAim(); dir = new THREE.Vector3().subVectors(this.aim, v1).normalize().add(side.multiplyScalar(0.2)); dir.y += 0.15; }
    g.projectiles.fire({
      owner: 'hero', type: 'missile', pos: v1.clone(), dir, speed: 24, maxSpeed: 62, accel: 80, radius: 0.45, life: 3.2,
      color: [3.5, 2.4, 1.2], size: 0.55, target, turn: 6.5, homingDelay: 0.16, wobble: 30,
      trail: { width: 0.2, life: 0.8, color: new THREE.Color(0.62, 0.62, 0.64), additive: false, opacity: 0.5, minDist: 0.5 },
      onHit: ({ point, box }) => {
        g.vfx.explosion(point, 0.62, { floor: g.collision.groundHeight(point.x, point.z, point.y + 0.5) });
        EventBus.emit(Events.EXPLOSION, { pos: point, size: 0.6 });
        if (box?.tag === 'car') g.props.damageBox(box, d.damage, point);
        g.combat.damageRadius(point, d.radius, { damage: d.damage, knockForce: 10, launch: 7, type: 'explosion', source: 'hero', stagger: true });
      },
    });
    g.vfx.emit({ pos: v1, count: 4, exact: true, speed: [1, 4], life: [0.1, 0.2], size: [0.6, 1], color: [4, 2.5, 1], drag: 3 });
    g.audio?.play('missile', v1);
  },

  // ---------------------------------------------------------------- unibeam
  startUnibeam() {
    const d = this.def.unibeam;
    const g = this.game;
    if (!this.cooldownReady('unibeam') || !this.spendEnergy(d.energy)) { g.audio?.play('ui'); return; }
    this.setCooldown('unibeam', d.cooldown);
    EventBus.emit(Events.HERO_ABILITY, { hero: this, ability: 'unibeam' });
    this.startAction({
      name: 'unibeam', slow: true,
      phases: [
        {
          dur: 0.42, pose: 'uniWind', lambda: 9,
          enter() { EventBus.emit(Events.CAMERA_ZOOM, { amount: 0.4, duration: 3.0 }); g.audio?.play('charge', this.pos); },
          update() {
            this.computeAim();
            this.aimFacing = Math.atan2(this.aim.x - this.pos.x, this.aim.z - this.pos.z);
            this.model.reactor.getWorldPosition(v1);
            g.vfx.emit({ pos: v1, count: 1, exact: true, life: [0.05, 0.08], size: [1.2, 2], sizeEnd: 1, color: REP_BIG, drag: 0 });
            g.vfx.emit({ pos: v1, count: 2, exact: true, jitter: 1.4, speed: [-6, -4], life: [0.12, 0.2], size: [0.06, 0.12], color: REP, drag: 0 });
          },
        },
        {
          dur: d.duration, pose: 'uniFire', lambda: 14,
          enter(a) {
            a.data.beam = g.vfx.beam(this.pos, this.pos, { manual: true, radius: 0.85, color: REP_C, flicker: 1 });
            a.data.tick = 0; a.data.fx = 0;
            g.audio?.setBeam(true, this.pos);
            EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.3 });
          },
          update(a, dt) {
            this.computeAim();
            this.aimFacing = Math.atan2(this.aim.x - this.pos.x, this.aim.z - this.pos.z);
            this.model.reactor.getWorldPosition(v1);
            v2.subVectors(this.aim, v1).normalize();
            const hit = g.collision.raycast(v1.x, v1.y, v1.z, v2.x, v2.y, v2.z, d.range, {});
            const end = hit ? v3.set(hit.x, hit.y, hit.z) : v3.copy(v1).addScaledVector(v2, d.range);
            a.data.beam.set(v1, end, 0.75 + Math.sin(a.t * 40) * 0.12);
            g.audio?.setBeam(true, this.pos);
            a.data.tick -= dt;
            a.data.fx -= dt;
            g.vfx.emit({ pos: end, count: 3, exact: true, life: [0.06, 0.1], size: [2, 3.2], sizeEnd: 1.2, color: REP_BIG, drag: 0 });
            g.vfx.emit({ pos: end, count: 3, dir: hit ? new THREE.Vector3(hit.nx, hit.ny, hit.nz) : null, spread: 1, speed: [6, 18], life: [0.2, 0.5], size: [0.08, 0.16], color: [3, 3, 2.5], color2: [1, 0.5, 0.2], gravity: 14 });
            g.vfx.emit({ pos: v1, count: 1, exact: true, life: [0.04, 0.06], size: [1.6, 2], color: REP_BIG, drag: 0 });
            if (a.data.tick <= 0) {
              a.data.tick = 0.1;
              // spinta leggera: i bersagli restano nel raggio e si "sciolgono"
              g.combat.damageLine(v1, end, d.radius, { damage: d.dps * 0.1, knockForce: 2.2, launch: 0.3, type: 'energy', source: 'hero', stagger: true });
              g.combat.damageRadius(end, 3.2, { damage: d.dps * 0.04, knockForce: 2.5, launch: 0.6, type: 'energy', source: 'hero' });
              if (hit?.box?.tag === 'car') g.props.damageBox(hit.box, 12, end);
              EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.07 });
              g.vfx.flash(end, 0x8fdcff, 30, 16, 0.12);
            }
            if (a.data.fx <= 0) {
              a.data.fx = 0.18;
              if (hit) {
                g.vfx.emit({ smoke: true, pos: end, count: 2, speed: [1, 3], life: [0.8, 1.6], size: [1.2, 2.2], sizeEnd: 2.5, color: [0.2, 0.2, 0.22], alpha: 0.6, up: 2 });
                if (hit.ny > 0.5) g.vfx.decal(end, 2.4, 10, 0x111111);
                g.vfx.spawnDebris(end, 2, { floor: g.collision.groundHeight(end.x, end.z, end.y + 0.5), speed: [4, 9], size: [0.1, 0.25] });
              }
            }
            if (this.mode === 'flight') this.vel.addScaledVector(v2, -4 * dt);
          },
        },
        {
          dur: 0.35, pose: 'uniWind', lambda: 8,
          enter(a) {
            a.data.beam?.stop();
            g.audio?.setBeam(false);
            // scarica finale: onda d'urto nel punto d'impatto
            const p = a.data.beam ? a.data.beam.to.clone() : this.aim.clone();
            g.vfx.sphere(p, { color: new THREE.Color(0.5, 0.85, 1.6), radius: 6, duration: 0.45 });
            g.vfx.energyImpact(p, REP_BIG, 2);
            g.combat.damageRadius(p, 5, { damage: 40, knockForce: 16, launch: 7, type: 'energy', source: 'hero', stagger: true });
            EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.35 });
          },
        },
      ],
      end(a) { a.data.beam?.stop(); g.audio?.setBeam(false); },
    });
  },

  // ---------------------------------------------------------------- finisher
  startFinisher(target) {
    const g = this.game;
    const total = 0.14 + 0.18 + 0.12 + 0.4;
    this.iframes = total + 0.3;
    EventBus.emit(Events.TIME_SLOW, { scale: 0.3, duration: 0.75 });
    const side = new THREE.Vector3();
    this.startAction({
      name: 'finisher', melee: true,
      phases: [
        {
          dur: 0.14, pose: 'grab', lambda: 22,
          enter() {
            this.lungeTarget = target;
            target.grabbed = true;
            v1.subVectors(target.position, this.pos).setY(0).normalize();
            side.set(v1.z, 0, -v1.x);
            const camPos = target.position.clone().addScaledVector(side, 3.6).addScaledVector(v1, -1.2);
            camPos.y = Math.max(target.position.y, this.pos.y) + 1.7;
            const look = target.position.clone().lerp(this.pos, 0.5);
            look.y += 1.2;
            g.cameraRig.startCinematic(camPos, look, 1.3);
          },
          update(a, dt) { this.lunge(dt, 1.2); },
        },
        { dur: 0.18, pose: 'grab', lambda: 16, update(a, dt) { this.lunge(dt, 1.2); this.rig.j.handR.getWorldPosition(v1); g.vfx.emit({ pos: v1, count: 2, exact: true, life: [0.05, 0.08], size: [1, 2], color: REP_BIG, drag: 0 }); } },
        {
          dur: 0.12, pose: 'pointBlank', lambda: 45,
          enter() {
            target.grabbed = false;
            const fwd = this.facing(new THREE.Vector3());
            target.aimPoint(v1);
            g.combat.applyHit(target, { damage: this.def.finisher.damage, type: 'energy', source: 'hero', point: v1.clone(), knock: fwd.multiplyScalar(26).setY(9), finisher: true, hitstop: 0.12 });
            g.vfx.energyImpact(v1, REP_BIG, 3);
            g.vfx.explosion(v1, 0.7, { floor: this.groundY });
            g.vfx.sphere(v1, { color: new THREE.Color(0.5, 0.9, 1.8), radius: 7, duration: 0.5 });
            g.audio?.play('repulsor', this.pos, { big: true });
            EventBus.emit(Events.EXPLOSION, { pos: v1.clone(), size: 0.7 });
            EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.6 });
            EventBus.emit(Events.UI_TOAST, { title: 'Finisher!', subtitle: '+300' });
            g.combat.addScore(300);
          },
        },
        { dur: 0.4, pose: 'pointBlank', lambda: 10 },
      ],
      end() { target.grabbed = false; },
    });
  },

  // ---------------------------------------------------------------- pose di combattimento
  applyCombatPose(a) {
    const act = this.action;
    if (act) {
      const ph = act.def.phases[act.i];
      if (ph.pose) {
        a.apply(POSE[ph.pose]);
        a.setLambda(['spine', 'chest', 'uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR'], ph.lambda);
      } else {
        a.setLambda(['spine', 'chest', 'uArmL', 'fArmL', 'uArmR', 'fArmR'], ph.lambda);
      }
      return;
    }
    // Braccio che mira (repulsori, carica): punta verso il bersaglio con rinculo.
    const aiming = this.aimFacing !== null;
    if (!aiming && !this.missileQueue.length) return;
    if (this.missileQueue.length || this.podsT > 0.9) a.apply(POSE.missiles, 0.8);
    if (!aiming) return;
    this.rig.j.uArmR.getWorldPosition(v1);
    const dx = Math.hypot(this.aim.x - v1.x, this.aim.z - v1.z);
    this.aimPitch = Math.atan2(this.aim.y - v1.y, dx);
    const base = -Math.PI / 2 - this.aimPitch - this.bodyPitch;
    const sides = this.charging ? ['R'] : ['L', 'R'];
    for (const s of sides) {
      const firing = this.recoil[s] > 0 || this.charging || this.repChain > 0;
      if (!firing) continue;
      const r = this.recoil[s] / 0.13;
      const sign = s === 'L' ? -1 : 1;
      a.target[`uArm${s}`] = [base + r * 0.35, 0, sign * 0.12];
      a.target[`fArm${s}`] = [-0.05 - r * 0.5, 0, 0];
      a.target[`hand${s}`] = [-1.3, 0, 0];
    }
    if (this.charging) {
      a.target.uArmL = [base + 0.25, 0, -0.55];
      a.target.fArmL = [-1.1, 0, 0];
    }
    a.setLambda(['uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR'], 24);
  },

  // ---------------------------------------------------------------- effetti continui
  updateEffects(dt) {
    const g = this.game;
    const vfx = g.vfx;
    if (!vfx) return;
    const pts = this.emitPts;
    this.thrusterPoints(pts.hands, pts.feet);
    const flying = this.mode === 'flight';

    // Scie dei propulsori in volo
    if (flying && !this.trails) {
      const c = new THREE.Color(0.45, 0.8, 1.6);
      this.trails = {
        feet: pts.feet.map((p) => { const t = vfx.trail({ width: 0.1, life: 0.32, color: c, minDist: 0.35 }); t.head = p; return t; }),
        hands: pts.hands.map((p) => { const t = vfx.trail({ width: 0.07, life: 0.22, color: c, minDist: 0.35, opacity: 0.7 }); t.head = p; return t; }),
      };
    } else if (!flying && this.trails) {
      for (const t of [...this.trails.feet, ...this.trails.hands]) { t.detach(); t.head = null; }
      this.trails = null;
    }
    if (this.trails) {
      const boost = this.boosting ? 1 : 0;
      for (const t of this.trails.feet) t.life = 0.3 + boost * 0.45;
      for (const t of this.trails.hands) t.life = 0.18 + boost * 0.35;
    }

    // Particelle di scarico
    const th = this.thrust;
    const emitFrom = (p, obj, local, level) => {
      if (level < 0.05) return;
      obj.getWorldQuaternion(q1);
      v1.copy(local).applyQuaternion(q1);
      vfx.emit({ pos: p, count: 1 + level * 1.6, dir: v1, spread: 0.12, speed: [8 * level, 18 * level], vel: this.vel, life: [0.05, 0.12], size: [0.35 + level * 0.25, 0.55 + level * 0.35], sizeEnd: 0.25, color: [1.4, 2.4, 3.6], color2: [0.3, 0.5, 1.6], drag: 2 });
      if (this.boosting && Math.random() < 0.5) vfx.emit({ pos: p, count: 1, exact: true, dir: v1, spread: 0.2, speed: [6, 12], vel: this.vel, life: [0.06, 0.12], size: [0.3, 0.45], color: [3, 1.8, 0.8], color2: [1, 0.3, 0.1], drag: 2 });
    };
    const j = this.rig.j;
    emitFrom(pts.hands[0], j.handL, v2.set(0, 0, -1), th.hands);
    emitFrom(pts.hands[1], j.handR, v2.set(0, 0, -1), th.hands);
    emitFrom(pts.feet[0], j.footL, v2.set(0, -1, 0), th.feet);
    emitFrom(pts.feet[1], j.footR, v2.set(0, -1, 0), th.feet);

    // Luce dei propulsori
    this.light.position.copy(this.pos).y += 0.6;
    this.light.intensity = (th.feet + th.hands) * 2.2;

    // Volo rasoterra: scia di polvere sul terreno
    if (flying && this.skimming) {
      vfx.emit({ smoke: true, pos: v1.set(this.pos.x, this.groundY + 0.75, this.pos.z), count: 2, flat: true, jitter: 0.6, speed: [3, 7], vel: v2.copy(this.vel).multiplyScalar(0.3), life: [0.4, 0.8], size: [0.8, 1.3], sizeEnd: 2, color: [0.45, 0.42, 0.38], alpha: 0.4, drag: 3, up: 1.2 });
    }
    // Reattore e bagliore più intensi durante l'Unibeam
    g.audio?.setThruster(Math.min(1, (th.feet + th.hands) * 0.6), this.boosting ? 1 : 0, this.pos);
  },

  // ---------------------------------------------------------------- eventi di movimento
  onMoveEvent(type, data) {
    const g = this.game;
    const vfx = g.vfx;
    if (!vfx) return;
    if (type === 'takeoff') {
      vfx.ring(v1.set(this.pos.x, this.groundY + 0.06, this.pos.z), { color: new THREE.Color(0.6, 0.8, 1.2), radius: 5, duration: 0.5, opacity: 0.6 });
      vfx.dustPuff(v1.set(this.pos.x, this.groundY + 0.2, this.pos.z), 14);
      this.thrust.feet = 1.6; this.thrust.hands = 1.2;
    } else if (type === 'dash') {
      const d = data.dir;
      for (const p of [...this.emitPts.feet, ...this.emitPts.hands]) {
        vfx.emit({ pos: p, count: 5, dir: v1.copy(d).negate(), spread: 0.3, speed: [10, 20], life: [0.1, 0.2], size: [0.4, 0.7], color: [1.6, 2.6, 3.6], color2: [0.3, 0.5, 1.6], drag: 3 });
      }
      vfx.sphere(v1.copy(this.pos).y += 1, { color: new THREE.Color(0.3, 0.6, 1.2), radius: 2.5, duration: 0.25, opacity: 0.6 });
      if (!data.air) vfx.dustPuff(v1.set(this.pos.x, this.groundY + 0.2, this.pos.z), 6);
    } else if (type === 'land') {
      const p = v3.set(this.pos.x, this.groundY, this.pos.z);
      if (data.hard) {
        vfx.groundImpact(p, 6.5, { energy: REP, debris: 18 });
        vfx.sphere(v1.copy(p).y += 0.5, { color: new THREE.Color(0.4, 0.7, 1.3), radius: 7, duration: 0.4, opacity: 0.6 });
        vfx.flash(v1, 0x9fd8ff, 25, 18, 0.25);
        EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.55 });
        EventBus.emit(Events.TIME_SLOW, { scale: 0.45, duration: 0.18 });
        g.combat?.damageRadius(p.clone().setY(p.y + 0.8), this.def.landing.radius, { damage: this.def.landing.damage, knockForce: 14, launch: 9, type: 'explosion', source: 'hero', stagger: true });
      } else {
        vfx.dustPuff(v1.set(p.x, p.y + 0.15, p.z), 8);
        EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.1 });
      }
    }
  },

  disposeEffects() {
    this.light?.removeFromParent();
    if (this.trails) for (const t of [...this.trails.feet, ...this.trails.hands]) { t.detach(); t.head = null; }
    this.action?.def.end?.call(this, this.action);
    this.game.audio?.setBeam(false);
    this.game.audio?.setCharge(0);
  },
};

export function installIronManCombat(Cls) {
  Object.assign(Cls.prototype, methods);
}

