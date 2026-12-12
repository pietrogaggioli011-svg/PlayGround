// Base degli eroi da mischia (Hulk, Thor, Captain America): corsa e scatto, salto, schivata con
// invulnerabilità, parata con parata perfetta e contrattacco, combo da tabella con avvicinamento
// magnetico, schianto aereo, atterraggio pesante e finisher cinematografica.
// Le sottoclassi forniscono modello, pose, combo e abilità speciali.
import * as THREE from 'three';
import { CAMERA, COMBAT } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { GameState } from '../../core/GameState.js';
import { clamp, damp, dampAngle, angleDiff } from '../../core/MathUtils.js';
import { Hero } from '../Hero.js';
import { Animator, locomotionPose, idlePose } from '../Rig.js';
import { installActions } from './actions.js';

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();

// Pose comuni (le sottoclassi possono sostituirle in this.POSES).
export const BASE_POSES = {
  jump: {
    spine: [0.1, 0, 0], neck: [-0.1, 0, 0], uArmL: [-0.9, 0, 0.5], fArmL: [-0.8, 0, 0], uArmR: [-0.5, 0, -0.5], fArmR: [-0.9, 0, 0],
    thighL: [-1.1, 0, 0.08], shinL: [1.4, 0, 0], footL: [0.3, 0, 0], thighR: [-0.3, 0, -0.08], shinR: [0.9, 0, 0], footR: [0.4, 0, 0],
  },
  fall: {
    spine: [-0.05, 0, 0], uArmL: [-0.5, 0, 0.9], fArmL: [-0.5, 0, 0], uArmR: [-0.5, 0, -0.9], fArmR: [-0.5, 0, 0],
    thighL: [-0.6, 0, 0.08], shinL: [0.9, 0, 0], thighR: [-0.2, 0, -0.08], shinR: [0.6, 0, 0],
  },
  landHard: {
    offsetY: -0.48, spine: [0.45, 0, 0], chest: [0.25, 0, 0], neck: [-0.15, 0, 0],
    thighL: [-1.45, 0, 0.2], shinL: [1.55, 0, 0], footL: [0.1, 0, 0], thighR: [0.4, 0, -0.12], shinR: [1.2, 0, 0], footR: [0.5, 0, 0],
    uArmR: [-0.4, 0, -0.35], fArmR: [-0.2, 0, 0], uArmL: [0.4, 0, 0.9], fArmL: [-0.5, 0, 0],
  },
  landSoft: { offsetY: -0.16, spine: [0.15, 0, 0], thighL: [-0.4, 0, 0.05], shinL: [0.75, 0, 0], thighR: [-0.3, 0, -0.05], shinR: [0.6, 0, 0] },
  dodge: {
    offsetY: -0.3, spine: [0.5, 0, 0], chest: [0.2, 0, 0], neck: [-0.3, 0, 0],
    uArmL: [0.4, 0, 0.5], fArmL: [-0.8, 0, 0], uArmR: [0.4, 0, -0.5], fArmR: [-0.8, 0, 0],
    thighL: [-0.9, 0, 0.1], shinL: [1.1, 0, 0], thighR: [0.3, 0, -0.1], shinR: [0.6, 0, 0],
  },
  guard: {
    offsetY: -0.12, spine: [0.12, 0, 0], neck: [0.1, 0, 0],
    uArmL: [-1.35, 0, -0.35], fArmL: [-1.7, 0, 0], uArmR: [-1.35, 0, 0.35], fArmR: [-1.7, 0, 0],
    thighL: [-0.35, 0, 0.12], shinL: [0.45, 0, 0], thighR: [0.15, 0, -0.12], shinR: [0.35, 0, 0],
  },
  guardHit: { spine: [-0.15, 0, 0], neck: [0.15, 0, 0], offsetY: -0.18 },
  flinch: { spine: [-0.25, 0, 0], neck: [0.2, 0, 0], uArmL: [-0.4, 0, 0.5], uArmR: [-0.4, 0, -0.5] },
  stunned: { offsetY: -0.2, spine: [-0.35, 0, 0.1], neck: [0.35, 0, 0], uArmL: [-0.2, 0, 0.8], fArmL: [-0.5, 0, 0], uArmR: [-0.2, 0, -0.8], fArmR: [-0.5, 0, 0], thighL: [-0.3, 0, 0.1], shinL: [0.5, 0, 0] },
  dive: {
    spine: [0.5, 0, 0], chest: [0.2, 0, 0], neck: [-0.4, 0, 0], uArmL: [-2.6, 0, 0.3], fArmL: [-0.3, 0, 0], uArmR: [-2.6, 0, -0.3], fArmR: [-0.3, 0, 0],
    thighL: [-0.4, 0, 0.1], shinL: [0.9, 0, 0], thighR: [-0.2, 0, -0.1], shinR: [0.7, 0, 0],
  },
  slam: {
    offsetY: -0.5, spine: [0.75, 0, 0], chest: [0.3, 0, 0], neck: [-0.4, 0, 0], uArmL: [-1.2, 0, 0.2], fArmL: [-0.1, 0, 0], uArmR: [-1.2, 0, -0.2], fArmR: [-0.1, 0, 0],
    thighL: [-1.5, 0, 0.25], shinL: [1.6, 0, 0], thighR: [0.2, 0, -0.2], shinR: [1.4, 0, 0], footR: [0.6, 0, 0],
  },
  dead: { offsetY: -0.55, spine: [0.6, 0, 0], neck: [0.5, 0, 0], thighL: [-1.4, 0, 0.1], shinL: [1.8, 0, 0], thighR: [-1.2, 0, -0.1], shinR: [2, 0, 0], uArmL: [-0.3, 0, 0.3], uArmR: [-0.3, 0, -0.3] },
};

export class MeleeHero extends Hero {
  constructor(game, def, model) {
    super(game, def);
    this.model = model;
    this.rig = model.rig;
    this.rig.root.scale.setScalar(def.scale || 1);
    this.anim = new Animator(this.rig);
    game.scene.add(this.rig.root);
    this.POSES = { ...BASE_POSES };
    this.COMBO = [];
    this.mode = 'ground'; // ground | air | landing | flight (Thor)
    this.wish = new THREE.Vector3();
    this.aim = new THREE.Vector3();
    this.phase = 0;
    this.footstepPhase = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.spinX = 0; // capriole (rotazione completa del corpo)
    this.spinDir = 1;
    this.prevYaw = 0;
    this.yawRate = 0;
    this.damageMul = 1;
    this.defenseMul = 1;
    this.speedMul = 1;
    this.swing = null;
    this.swingPos = new THREE.Vector3();
    this.light = new THREE.PointLight(0xffffff, 0, 10, 2);
    game.scene.add(this.light);
    this.resetState();
  }

  resetState() {
    this.mode = 'ground';
    this.action = null;
    this.aimFacing = null;
    this.attackSlow = false;
    this.inCombo = false;
    this.comboStep = 0;
    this.comboReset = 0;
    this.dodgeT = 0;
    this.dashTime = -99;
    this.sprinting = false;
    this.guarding = false;
    this.guardT = 0; // tempo passato in guardia
    this.parryT = 0;
    this.counterT = 0;
    this.counterTarget = null;
    this.stunT = 0;
    this.guardHitT = 0;
    this.landTimer = 0;
    this.landHard = false;
    this.airTime = 0;
    this.jumps = 0;
    this.diving = false;
    this.lastDive = false;
    this.spinX = 0;
    this.spinSpeed = 14;
    this.chargingHeavy = false;
  }

  spawn(pos, yaw) {
    super.spawn(pos, yaw);
    this.endSwing();
    this.resetState();
    this.onSpawn?.();
    this.anim.clear();
    this.anim.apply(idlePose(0));
    this.anim.snap();
    this.syncRig();
  }

  // ================================================================ ciclo principale
  update(dt, input, cam) {
    this.time += dt;
    this.tickCooldowns(dt);
    this.iframes = Math.max(0, this.iframes - dt);
    this.flinch = Math.max(0, this.flinch - dt);
    this.parryT = Math.max(0, this.parryT - dt);
    this.counterT = Math.max(0, this.counterT - dt);
    this.stunT = Math.max(0, this.stunT - dt);
    this.guardHitT = Math.max(0, this.guardHitT - dt);
    this.comboReset -= dt;
    if (this.comboReset <= 0) this.comboStep = 0;
    this.attackSlow = false;
    this.aimFacing = null;
    this.inCombo = false;
    if (!this.alive) {
      this.cancelAction();
      this.guarding = false;
      this.vel.x *= Math.exp(-3 * dt); this.vel.z *= Math.exp(-3 * dt);
      this.integrate(dt, true);
      this.updateAnimation(dt);
      this.updateHeroFx?.(dt);
      return;
    }
    if (this.action) this.updateAction(dt, input);
    if (this.mode === 'flight') this.updateFlight?.(dt, input, cam);
    else if (this.mode === 'landing') this.updateLanding(dt, input);
    else this.updateMove(dt, input, cam);
    if (this.stunT <= 0) {
      this.updateGuard(dt, input);
      this.updateCombatInput(dt, input, cam);
    }
    this.updateHero?.(dt, input, cam);
    const wasGround = this.grounded;
    this.integrate(dt, this.mode !== 'flight' && !this.action?.def.float);
    if (this.mode === 'flight') this.checkFlightGround?.(input);
    else if (!this.grounded && wasGround && this.mode === 'ground') this.mode = 'air';
    this.regen(dt, !this.boosting && !this.guarding);
    this.updateOrientation(dt, cam);
    this.updateAnimation(dt);
    this.updateSwing();
    this.updateHeroFx?.(dt);
  }

  // ================================================================ movimento
  moveWish(input, cam) {
    const ix = input.axis('left', 'right');
    const iz = input.axis('back', 'forward');
    const w = this.wish.set(0, 0, 0).addScaledVector(cam.forward, iz).addScaledVector(cam.right, ix);
    if (w.lengthSq() > 0) w.normalize();
    return w;
  }

  updateMove(dt, input, cam) {
    const g = this.def.ground;
    const w = this.moveWish(input, cam);
    const moving = w.lengthSq() > 0;
    if (!this.grounded) this.airTime += dt; else this.airTime = 0;

    if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      const k = Math.exp(-(this.grounded ? 3.5 : 1.5) * dt);
      this.vel.x *= k; this.vel.z *= k;
      if (this.dodgeT <= 0) this.onDodgeEnd?.();
    } else if (this.diving) {
      // schianto aereo: nessun controllo, si cade verso il bersaglio
    } else {
      this.sprinting = this.grounded && moving && input.isDown('dash') && this.time - this.dashTime > 0.3 && !this.action && !this.guarding;
      let speed = (this.sprinting ? g.sprint : g.speed) * this.speedMul;
      if (this.guarding) speed *= 0.35;
      if (this.attackSlow) speed *= 0.25;
      if (this.chargingHeavy) speed *= 0.3;
      const accel = this.grounded ? g.accel : g.airControl;
      const k = 1 - Math.exp(-accel * dt);
      if ((this.grounded || moving) && !this.action?.def.float) {
        this.vel.x += (w.x * speed - this.vel.x) * k;
        this.vel.z += (w.z * speed - this.vel.z) * k;
      }
    }

    if (this.stunT > 0 || this.action?.def.lockMove) return;
    // salto e salti in aria
    if (input.wasPressed('up')) {
      if (this.grounded && this.mode !== 'air') this.jump(input);
      else this.airJump?.(input, cam);
    }
    if (input.wasReleased('up')) this.onJumpRelease?.(input, cam);
    // schivata
    if (input.wasPressed('dash') && !this.diving) this.dodge(moving ? w : this.facing(v1).negate(), input);
  }

  jump() {
    this.vel.y = this.def.jump.speed;
    this.grounded = false;
    this.mode = 'air';
    this.jumps = 1;
    this.pos.y += 0.05;
    this.game.audio?.play('jump', this.pos, { heavy: this.def.scale > 1.2 });
    this.onMoveEvent?.('jump');
  }

  dodge(dir) {
    const d = this.def.dodge;
    if (!this.cooldownReady('dodge') || this.action?.def.noDodge) return;
    if (this.action) this.cancelAction();
    this.chargingHeavy = false;
    this.guarding = false;
    this.setCooldown('dodge', d.cooldown);
    this.iframes = d.iframes;
    this.dashTime = this.time;
    this.dodgeT = d.dur;
    v2.copy(dir).setY(0);
    if (v2.lengthSq() < 0.01) this.facing(v2).negate();
    v2.normalize();
    this.dodgeDir = v2.clone();
    this.vel.x = v2.x * d.impulse;
    this.vel.z = v2.z * d.impulse;
    if (!this.grounded) this.vel.y = Math.max(this.vel.y, 2);
    this.onMoveEvent?.('dodge', { dir: v2 });
    EventBus.emit(Events.HERO_DASH, { hero: this, dir: v2.clone(), air: !this.grounded });
  }

  onLand(impact) {
    if (this.mode === 'flight') { this.land?.(impact); return; }
    const L = this.def.landing;
    this.jumps = 0;
    const diving = this.diving;
    this.diving = false;
    this.lastDive = diving;
    this.spinX = 0;
    if (diving) { this.onDiveLand(impact); return; }
    if (this.action?.def.noLandFx) {
      this.mode = 'ground';
      this.vel.x *= 0.2; this.vel.z *= 0.2;
      return;
    }
    if (impact > L.hardSpeed) {
      this.mode = 'landing';
      this.landHard = true;
      this.landTimer = L.recovery;
      this.vel.x *= 0.2; this.vel.z *= 0.2;
      this.onMoveEvent?.('landHard', { impact });
      EventBus.emit(Events.HERO_LANDED, { hero: this, hard: true, impact, pos: this.pos.clone() });
      if (L.damage > 0) this.groundShock(L.radius, L.damage, 14, 8);
    } else {
      this.mode = 'ground';
      if (impact > 6) {
        this.mode = 'landing';
        this.landHard = false;
        this.landTimer = 0.12;
        this.onMoveEvent?.('land', { impact });
        if (impact > 9) EventBus.emit(Events.HERO_LANDED, { hero: this, hard: false, impact, pos: this.pos.clone() });
      }
    }
  }

  updateLanding(dt, input) {
    this.landTimer -= dt;
    const k = Math.exp(-8 * dt);
    this.vel.x *= k; this.vel.z *= k;
    if (input.wasPressed('dash') && this.landTimer < 0.25) { this.mode = 'ground'; this.dodge(this.facing(v1)); return; }
    if (this.landTimer <= 0) this.mode = 'ground';
  }

  // Onda d'urto al suolo: danno ad area, polvere, crepe, scossa.
  groundShock(radius, damage, knock = 14, launch = 8, color = null) {
    const g = this.game;
    const p = v3.set(this.pos.x, this.groundY, this.pos.z);
    g.vfx.groundImpact(p, radius * 0.85, { energy: color || undefined, debris: Math.round(radius * 2.2) });
    g.vfx.ring(v1.copy(p).setY(p.y + 0.08), { color: new THREE.Color(1, 0.9, 0.75), radius: radius * 1.1, duration: 0.45, opacity: 0.7 });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: clamp(0.25 + radius * 0.04, 0.3, 0.75) });
    g.combat.damageRadius(p.clone().setY(p.y + 0.8), radius, { damage: damage * this.damageMul, knockForce: knock, launch, type: 'explosion', source: 'hero', stagger: true });
  }

  // ================================================================ parata e contrattacco
  updateGuard(dt, input) {
    const busy = this.action || this.dodgeT > 0 || this.diving || this.mode === 'flight' || !this.canGuard();
    if (input.wasPressed('guard') && !busy) {
      this.parryT = this.def.guard.parryWindow;
      this.guardT = 0;
    }
    const want = input.isDown('guard') && !busy && this.energy > 1;
    if (want && !this.guarding) this.onMoveEvent?.('guardUp');
    this.guarding = want;
    if (this.guarding) {
      this.guardT += dt;
      this.attackSlow = true;
      const lock = this.game.combat.lockTarget;
      if (lock?.alive) this.aimFacing = Math.atan2(lock.position.x - this.pos.x, lock.position.z - this.pos.z);
    }
  }

  canGuard() { return true; }

  // Gancio chiamato da Hero.takeDamage prima di applicare il danno.
  blockDamage(amount, info) {
    amount *= this.defenseMul;
    const from = info.from || info.attacker?.position;
    let frontal = true;
    if (from) {
      v1.subVectors(from, this.pos).setY(0).normalize();
      frontal = v1.dot(this.facing(v2)) > -0.1;
    }
    const heavy = info.kind === 'heavy';
    // i raggi continui non si parano: la guardia li riduce soltanto
    if (this.parryT > 0 && frontal && !heavy && info.kind !== 'beam') {
      this.perfectParry(info);
      return false;
    }
    if (this.guarding && frontal) {
      if (heavy) {
        // gli attacchi pesanti (avviso rosso) rompono la guardia: vanno schivati
        this.guarding = false;
        this.stunT = 0.7;
        this.energy = Math.max(0, this.energy - 30);
        EventBus.emit(Events.UI_TOAST, { title: 'Guardia rotta', subtitle: 'Schiva gli attacchi rossi' });
        return amount * 0.6;
      }
      const reduced = amount * (1 - this.def.guard.reduction);
      this.energy -= amount * this.def.guard.energyPerDmg * 3;
      this.guardHitT = 0.18;
      this.onBlock?.(info);
      const p = this.chest(v3).addScaledVector(this.facing(v2), 0.6);
      this.game.vfx.sparks(p, [3, 2.6, 1.8], 12, v2, 10);
      EventBus.emit(Events.HERO_BLOCK, { hero: this, shield: !!this.hasShield });
      if (info.knock) info.knock.multiplyScalar(0.25);
      if (this.energy <= 0) {
        this.energy = 0;
        this.guarding = false;
        this.stunT = 0.6;
        EventBus.emit(Events.UI_TOAST, { title: 'Guardia rotta', subtitle: '' });
      }
      if (reduced < 1) {
        if (info.knock) this.vel.add(info.knock);
        return false;
      }
      return reduced;
    }
    return amount;
  }

  perfectParry(info) {
    const g = this.game;
    this.parryT = 0;
    this.iframes = Math.max(this.iframes, 0.35);
    this.counterT = this.def.guard.counterWindow;
    this.counterTarget = info.attacker && info.attacker.alive ? info.attacker : null;
    if (info.kind === 'ranged') this.onParryProjectile?.(info);
    else info.attacker?.parried?.(this.pos);
    const p = this.chest(v3).addScaledVector(this.facing(v2), 0.7);
    g.vfx.sphere(p, { color: new THREE.Color(1.4, 1.2, 0.6), radius: 3.2, duration: 0.35, opacity: 0.9 });
    g.vfx.sparks(p, [3.5, 3, 2], 24, v2, 16);
    g.vfx.flash(p, 0xffe2a0, 20, 12, 0.2);
    EventBus.emit(Events.HERO_PARRY, { hero: this, attacker: info.attacker || null, kind: info.kind });
    EventBus.emit(Events.TIME_SLOW, { scale: 0.3, duration: 0.45 });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.25 });
    EventBus.emit(Events.UI_TOAST, { title: 'Parata perfetta', subtitle: 'Click sinistro: contrattacco' });
    GameState.parries = (GameState.parries || 0) + 1;
    this.onParry?.(info);
  }

  // ================================================================ input di combattimento
  updateCombatInput(dt, input, cam) {
    const g = this.game;
    const busy = !!this.action && !this.action.def.cancelable;
    const melee = this.action?.def.melee;
    if (input.wasPressed('finisher') && g.combat.finisherCandidate && !busy && this.mode !== 'flight') {
      this.startFinisher(g.combat.finisherCandidate);
      return;
    }
    if (input.wasPressed('special1') && !busy && !this.guarding) this.special1?.(input, cam);
    if (input.wasPressed('special2') && !busy && !this.guarding) this.special2?.(input, cam);

    if (input.wasPressed('light') && !this.guarding) {
      if (this.counterT > 0 && this.counterTarget?.alive && !busy) {
        const t = this.counterTarget;
        this.counterT = 0;
        this.counterTarget = null;
        this.startCounter(t);
      } else if (melee && this.action.def.combo) {
        this.action.queued = true;
      } else if (!busy && this.dodgeT <= 0) {
        const alt = this.pos.y - this.groundY;
        const airTarget = this.mode === 'flight' ? null : this.airComboTarget();
        if (this.mode === 'flight') this.flightAttack?.();
        else if (airTarget) this.startAirCombo(airTarget, 0);
        else if (!this.grounded && alt > 2.2 && !this.diving) this.startDive();
        else this.startCombo(0);
      }
    }
    this.heavyInput?.(dt, input, cam, busy);
  }

  computeAim() {
    this.chest(v3);
    this.aimPoint(this.aim, v3, 200);
    return this.aim;
  }

  meleeTarget(extra = 3) {
    const c = this.game.combat;
    const r = this.def.melee.range + extra;
    return c.nearest(this.pos, r, (t) => Math.abs(t.position.y + t.height * 0.5 - (this.pos.y + this.def.height * 0.5)) < 3.2);
  }

  // ================================================================ combo da tabella
  startCombo(step) {
    const list = this.comboList();
    const s = step || (this.comboStep % list.length);
    const c = list[s];
    this.comboStep = s + 1;
    this.comboReset = 0.95;
    const target = this.game.combat.lockTarget?.alive && this.game.combat.lockTarget.position.distanceTo(this.pos) < this.def.melee.range + 5
      ? this.game.combat.lockTarget : this.meleeTarget();
    const last = s === list.length - 1;
    const [tw, ts, th, tr] = c.t;
    this.startAction({
      name: c.name || `combo${s + 1}`, melee: true, combo: true, slow: true, cancelFrom: c.cancelFrom ?? 3,
      phases: [
        {
          dur: tw, pose: c.wind, lambda: c.windLambda || 20,
          enter() { this.lungeTarget = target; if (!target) this.faceCamera(); },
          update(a, dt) { this.lunge(dt, c.stop ?? 1.3, c.lungeSpeed ?? 20); },
        },
        {
          dur: ts, pose: c.strike, lambda: c.strikeLambda || 42,
          enter() { this.beginSwing(c); this.comboStrike(s, c, last); },
          update(a, dt) { this.lunge(dt, c.stop ?? 1.3, c.lungeSpeed ?? 20); },
        },
        { dur: th, pose: c.strike, lambda: 18 },
        { dur: tr, pose: null, lambda: 10, enter() { this.endSwing(); } },
      ],
      end() { this.endSwing(); },
      next() { this.startCombo(this.comboStep % this.comboList().length); },
    });
  }

  comboList() { return this.COMBO; }

  faceCamera() {
    const f = this.game.cameraRig.forward;
    this.yaw = Math.atan2(f.x, f.z);
  }

  comboStrike(step, c, last) {
    const g = this.game;
    const fwd = this.facing(new THREE.Vector3());
    const m = this.def.melee;
    const dmg = (c.damage ?? m.damage[step]) * this.damageMul;
    const hits = g.combat.meleeArc(this.pos, fwd, c.range ?? m.range, c.arc ?? 1.0, {
      damage: dmg, knockForce: c.knock ?? m.knock[step], launch: c.launch ?? m.launch[step], type: 'melee', source: 'hero',
      stagger: true, heavy: !!c.heavy || last, hitstop: last || c.heavy ? COMBAT.HITSTOP_HEAVY : COMBAT.HITSTOP_LIGHT,
    });
    this.strikePoint(c.joint || 'handR', v1, fwd);
    if (hits > 0) {
      g.vfx.energyImpact(v1, c.impactColor || [2.6, 2.2, 1.8], last ? 1.3 : 0.6, fwd);
      if (last || c.heavy) g.vfx.sphere(v1, { color: new THREE.Color(0.9, 0.85, 0.75), radius: last ? 3.2 : 1.8, duration: 0.25, opacity: 0.6 });
      g.audio?.play('punch', this.pos, { heavy: last || !!c.heavy });
      EventBus.emit(Events.CAMERA_SHAKE, { amount: last ? 0.32 : 0.12 });
    } else g.audio?.play('swing', this.pos, { heavy: last || this.def.scale > 1.2 });
    this.onComboStrike?.(step, c, last, hits, v1.clone(), fwd);
    return hits;
  }

  // Punto d'impatto: articolazione indicata spinta in avanti.
  strikePoint(joint, out, fwd) {
    const j = this.weaponJoint?.(joint) || this.rig.j[joint] || this.rig.j.handR;
    j.getWorldPosition(out);
    return out.addScaledVector(fwd, 0.25);
  }

  // ================================================================ scie dei colpi
  beginSwing(c) {
    this.endSwing();
    if (!c.trail) return;
    const t = this.game.vfx.trail({ width: c.trail.width ?? 0.3, life: c.trail.life ?? 0.14, color: c.trail.color, minDist: 0.08, opacity: c.trail.opacity ?? 0.85 });
    this.swing = { trail: t, joint: c.trail.joint || c.joint || 'handR' };
    this.updateSwing();
    t.head = this.swingPos;
  }

  updateSwing() {
    if (!this.swing) return;
    const j = this.weaponJoint?.(this.swing.joint, true) || this.rig.j[this.swing.joint];
    j.getWorldPosition(this.swingPos);
  }

  endSwing() {
    if (!this.swing) return;
    this.swing.trail.detach();
    this.swing.trail.head = null;
    this.swing = null;
  }

  // ================================================================ combo aerea
  // In aria accanto a un nemico lanciato: tre colpi sospesi (niente gravità), l'ultimo lo
  // schianta a terra con un'onda d'urto che colpisce chi sta vicino.
  airComboTarget() {
    if (this.grounded || this.mode === 'flight' || this.diving) return null;
    const cy = this.pos.y + this.def.height * 0.55;
    let best = null;
    let bd = 4.5;
    for (const t of this.game.combat.targets) {
      if (!t.alive || t.state !== 'air' || t.flying) continue;
      t.aimPoint(v2);
      const d = Math.hypot(v2.x - this.pos.x, (v2.y - cy) * 1.3, v2.z - this.pos.z) - t.radius;
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  startAirCombo(target, step = 0) {
    const list = this.comboList();
    const last = step >= 2;
    const c = last ? list[list.length - 1] : list[step % Math.max(1, list.length - 1)];
    this.comboReset = 0.95;
    // l'eroe resta sospeso accanto al bersaglio, all'altezza del suo petto
    const follow = () => {
      if (!target.alive) { this.vel.multiplyScalar(0.85); return; }
      v1.subVectors(target.position, this.pos);
      const dy = target.position.y + target.height * 0.5 - (this.pos.y + this.def.height * 0.55);
      v1.y = 0;
      const d = v1.length();
      if (d > 0.01) this.yaw = Math.atan2(v1.x, v1.z);
      this.aimFacing = this.yaw;
      const stop = target.radius + this.def.radius + 0.5;
      const sp = clamp((d - stop) * 12, -6, 22);
      if (d > 0.01) v1.divideScalar(d);
      this.vel.x = v1.x * sp;
      this.vel.z = v1.z * sp;
      this.vel.y = clamp(dy * 10, -12, 14);
    };
    const hover = () => { this.vel.x *= 0.8; this.vel.z *= 0.8; this.vel.y *= 0.7; };
    this.startAction({
      name: `air${step + 1}`, melee: true, combo: true, float: true, cancelFrom: 2,
      phases: [
        { dur: 0.08, pose: c.wind, lambda: 26, update: follow },
        { dur: 0.06, pose: c.strike, lambda: 46, enter() { this.beginSwing(c); this.airStrike(target, step, c, last); }, update: last ? hover : follow },
        { dur: last ? 0.14 : 0.1, pose: c.strike, lambda: 18, update: hover },
        { dur: last ? 0.16 : 0.12, pose: null, lambda: 10, enter() { this.endSwing(); }, update: hover },
      ],
      end() { this.endSwing(); },
      next() {
        if (this.grounded) return;
        if (!last && target.alive && target.state === 'air') { this.startAirCombo(target, step + 1); return; }
        const t = this.airComboTarget();
        if (t) this.startAirCombo(t, 0);
      },
    });
  }

  airStrike(target, step, c, last) {
    const g = this.game;
    const fwd = this.facing(new THREE.Vector3());
    const sp = this.strikePoint(c.joint || 'handR', new THREE.Vector3(), fwd);
    if (!target.alive) { g.audio?.play('swing', this.pos); return; }
    const m = this.def.melee;
    const mass = target.def.mass || 1;
    const dmg = (last ? m.damage[m.damage.length - 1] * 1.25 : m.damage[step % m.damage.length]) * this.damageMul;
    // i primi colpi tengono il nemico sospeso, l'ultimo lo scaglia verso il basso
    const knock = last ? fwd.clone().multiplyScalar(6 * mass).setY(-30 * mass) : fwd.clone().multiplyScalar(1.5 * mass).setY(8 * mass);
    const res = g.combat.applyHit(target, {
      damage: dmg, type: 'melee', source: 'hero', point: target.aimPoint(new THREE.Vector3()), knock, heavy: last, air: true,
      move: `air${step + 1}`, hitstop: last ? COMBAT.HITSTOP_HEAVY : COMBAT.HITSTOP_LIGHT,
    });
    if (!res) return;
    if (last) {
      if (target.alive && !target.flying) {
        target.setState('air');
        target.vel.set(fwd.x * 5, -34, fwd.z * 5);
      }
      target.spiked = true;
      g.vfx.sphere(sp, { color: new THREE.Color(0.9, 0.85, 0.75), radius: 2.6, duration: 0.25, opacity: 0.6 });
      EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.3 });
    }
    g.vfx.energyImpact(sp, c.impactColor || [2.6, 2.2, 1.8], last ? 1.2 : 0.6, fwd);
    g.audio?.play('punch', this.pos, { heavy: last });
  }

  // ================================================================ schianto aereo
  startDive() {
    const c = this.game.combat;
    const alt = this.pos.y - this.groundY;
    const target = c.lockTarget?.alive && c.lockTarget.position.distanceTo(this.pos) < 14 + alt * 1.5 ? c.lockTarget
      : c.nearest(this.pos, 10 + alt * 1.2, (t) => !t.flying);
    this.diving = true;
    this.dodgeT = 0;
    if (target) {
      v1.subVectors(target.position, this.pos).setY(0);
      const d = v1.length();
      this.yaw = Math.atan2(v1.x, v1.z);
      const t = Math.max(0.25, alt / 30);
      v1.normalize().multiplyScalar(Math.min(26, d / t));
      this.vel.x = v1.x; this.vel.z = v1.z;
    } else {
      this.vel.x *= 0.4; this.vel.z *= 0.4;
    }
    this.vel.y = Math.min(this.vel.y, -30);
    this.game.audio?.play('swing', this.pos, { heavy: true });
    this.onMoveEvent?.('dive');
  }

  onDiveLand(impact) {
    this.mode = 'landing';
    this.landHard = true;
    this.landTimer = 0.42;
    this.vel.set(0, 0, 0);
    const k = clamp(impact / 30, 0.6, 1.3);
    this.slamImpact?.(k);
    EventBus.emit(Events.HERO_LANDED, { hero: this, hard: true, impact, pos: this.pos.clone() });
  }

  // ================================================================ contrattacco
  startCounter(target) {
    const g = this.game;
    const c = this.COUNTER || { wind: 'guard', strike: this.COMBO[this.COMBO.length - 1].strike };
    EventBus.emit(Events.TIME_SLOW, { scale: 0.35, duration: 0.35 });
    this.iframes = 0.6;
    this.startAction({
      name: 'counter', melee: true, slow: true,
      phases: [
        { dur: 0.1, pose: c.wind, lambda: 30, enter() { this.lungeTarget = target; }, update(a, dt) { this.lunge(dt, 1.2, 30); } },
        {
          dur: 0.08, pose: c.strike, lambda: 45,
          enter() {
            this.beginSwing(c);
            const fwd = this.facing(new THREE.Vector3());
            target.aimPoint(v1);
            g.combat.applyHit(target, { damage: (c.damage || 70) * this.damageMul, type: 'melee', source: 'hero', point: v1.clone(), knock: fwd.clone().multiplyScalar(18).setY(8), heavy: true, stagger: true, hitstop: 0.1 });
            g.vfx.energyImpact(v1, c.impactColor || [3, 2.6, 1.6], 1.8, fwd);
            g.vfx.sphere(v1, { color: new THREE.Color(1.2, 1, 0.6), radius: 4, duration: 0.3 });
            g.audio?.play('punch', this.pos, { heavy: true });
            EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.4 });
            EventBus.emit(Events.UI_TOAST, { title: 'Contrattacco!', subtitle: '+150' });
            g.combat.addScore(150);
            this.onCounterStrike?.(target, v1.clone(), fwd);
          },
        },
        { dur: 0.16, pose: c.strike, lambda: 18 },
        { dur: 0.22, pose: null, lambda: 10, enter() { this.endSwing(); } },
      ],
      end() { this.endSwing(); },
    });
  }

  // ================================================================ finisher
  startFinisher(target) {
    const g = this.game;
    const F = this.FINISHER;
    const total = F.t.reduce((a, b) => a + b, 0);
    this.iframes = total + 0.3;
    this.guarding = false;
    EventBus.emit(Events.TIME_SLOW, { scale: 0.3, duration: 0.75 });
    const side = new THREE.Vector3();
    this.startAction({
      name: 'finisher', melee: true, noDodge: true, lockMove: true,
      phases: [
        {
          dur: F.t[0], pose: F.poses[0], lambda: 22,
          enter() {
            this.lungeTarget = target;
            target.grabbed = true;
            v1.subVectors(target.position, this.pos).setY(0).normalize();
            side.set(v1.z, 0, -v1.x);
            // la distanza cresce con la taglia del bersaglio (il boss è alto quasi 6 m)
            const big = (target.radius || 0.5) > 1.5;
            const d = 3.6 * (this.def.scale || 1) + (big ? target.radius * 3.5 : 0);
            const camPos = target.position.clone().addScaledVector(side, d).addScaledVector(v1, big ? -4 : -1.2);
            camPos.y = Math.max(target.position.y, this.pos.y) + 1.7 * (this.def.scale || 1) + (big ? target.height * 0.25 : 0);
            const look = target.position.clone().lerp(this.pos, 0.5);
            look.y += big ? target.height * 0.4 : 1.2;
            g.cameraRig.startCinematic(camPos, look, total + 0.45);
            F.onStart?.call(this, target);
          },
          update(a, dt) { this.lunge(dt, 1.1); },
        },
        { dur: F.t[1], pose: F.poses[1], lambda: 14, update(a, dt) { this.lunge(dt, 1.1); F.onCharge?.call(this, target, a, dt); } },
        {
          dur: F.t[2], pose: F.poses[2], lambda: 45,
          enter() {
            target.grabbed = false;
            const fwd = this.facing(new THREE.Vector3());
            target.aimPoint(v1);
            g.combat.applyHit(target, { damage: this.def.finisher.damage, type: 'melee', source: 'hero', point: v1.clone(), knock: fwd.clone().multiplyScalar(24).setY(10), finisher: true, hitstop: 0.12 });
            F.onStrike.call(this, target, v1.clone(), fwd);
            EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.6 });
            EventBus.emit(Events.UI_TOAST, { title: 'Finisher!', subtitle: '+300' });
            g.combat.addScore(300);
          },
        },
        { dur: F.t[3], pose: F.poses[2], lambda: 10 },
      ],
      end() { target.grabbed = false; },
    });
  }

  // ================================================================ orientamento e animazione
  facing(out) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  chest(out) { return out.set(this.pos.x, this.pos.y + this.def.height * 0.68, this.pos.z); }

  updateOrientation(dt, cam) {
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.aimFacing !== null && this.aimFacing !== undefined) {
      this.yaw = dampAngle(this.yaw, this.aimFacing, 18, dt);
    } else if (this.guarding) {
      this.yaw = dampAngle(this.yaw, Math.atan2(cam.forward.x, cam.forward.z), 12, dt);
    } else if (this.dodgeT > 0 && this.dodgeDir && this.dodgeFaces) {
      this.yaw = dampAngle(this.yaw, Math.atan2(this.dodgeDir.x, this.dodgeDir.z), 20, dt);
    } else if (this.mode === 'flight') {
      this.flightOrientation?.(dt, cam, hs);
    } else if (!this.action && hs > 0.8 && this.dodgeT <= 0) {
      this.yaw = dampAngle(this.yaw, Math.atan2(this.vel.x, this.vel.z), this.def.ground.turn * (this.grounded ? 1 : 0.4), dt);
    }
    const dy = angleDiff(this.prevYaw, this.yaw);
    this.prevYaw = this.yaw;
    this.yawRate = damp(this.yawRate, dt > 0 ? dy / dt : 0, 6, dt);
    if (this.mode !== 'flight') {
      this.bodyPitch = damp(this.bodyPitch, 0, 8, dt);
      const lean = this.grounded && hs > 4 ? clamp(-this.yawRate * 0.06, -0.2, 0.2) : 0;
      this.bodyRoll = damp(this.bodyRoll, lean, 8, dt);
    }
    if (this.spinX > 0) this.spinX = Math.max(0, this.spinX - dt * this.spinSpeed);
    this.syncRig();
  }

  syncRig() {
    const r = this.rig;
    r.root.position.copy(this.pos);
    r.root.rotation.y = this.yaw;
    r.body.rotation.order = 'YXZ';
    const spin = this.spinX > 0 ? this.spinDir * (Math.PI * 2 - this.spinX) : 0;
    r.body.rotation.x = this.bodyPitch + spin;
    r.body.rotation.z = this.bodyRoll;
  }

  locomotionStyle() { return { armSwing: 0.4, lean: 0.06, runLean: 0.2 }; }

  updateAnimation(dt) {
    const a = this.anim;
    const P = this.POSES;
    a.clear();
    a.lambda = 12;
    if (!this.alive) {
      a.apply(P.dead);
      a.lambda = 5;
      a.update(dt);
      this.syncRig();
      return;
    }
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.mode === 'flight') {
      this.flightAnimation?.(a, dt);
    } else if (this.mode === 'landing') {
      if (this.landHard) {
        const k = this.landTimer / Math.max(0.2, this.def.landing.recovery);
        a.apply(idlePose(this.time));
        a.apply(this.lastDive ? P.slam : P.landHard, clamp(k * 1.6, 0, 1));
        a.lambda = k > 0.75 ? 30 : 8;
      } else { a.apply(P.landSoft); a.lambda = 18; }
    } else if (this.dodgeT > 0) {
      a.apply(P.dodge);
      a.lambda = 22;
    } else if (this.diving) {
      a.apply(P.dive);
      a.lambda = 16;
    } else if (!this.grounded && this.airTime > 0.05) {
      a.apply(this.vel.y > 2 ? P.jump : P.fall);
      a.lambda = 9;
    } else {
      const g = this.def.ground;
      const run = clamp((hs - 2) / (g.sprint - 2), 0, 1);
      this.phase += hs * dt * (1.25 / (this.def.scale || 1));
      const moveW = clamp(hs / 2, 0, 1);
      a.apply(idlePose(this.time, { wide: 0.16 }));
      if (P.stance) a.apply(P.stance, 1 - moveW * 0.6);
      a.apply(locomotionPose(this.phase, run, this.locomotionStyle()), moveW);
      const step = Math.floor(this.phase / Math.PI);
      if (step !== this.footstepPhase && hs > 1 && this.grounded) {
        EventBus.emit('hero:footstep', { hero: this, kind: this.def.scale > 1.2 ? 'heavy' : 'light' });
        this.onFootstep?.();
      }
      this.footstepPhase = step;
    }
    if (this.guarding) {
      a.apply(P.guard);
      a.setLambda(['spine', 'chest', 'uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR'], 26);
      if (this.guardHitT > 0) a.add(P.guardHit, this.guardHitT / 0.18);
    }
    if (this.stunT > 0) a.apply(P.stunned, 0.85);
    if (this.flinch > 0) a.apply(P.flinch, this.flinch / 0.28 * 0.7);
    const act = this.action;
    if (act) {
      const ph = act.def.phases[act.i];
      if (ph.pose && P[ph.pose]) {
        a.apply(P[ph.pose]);
        a.setLambda(['hips', 'spine', 'chest', 'neck', 'uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR', 'thighL', 'shinL', 'thighR', 'shinR'], ph.lambda);
      } else a.setLambda(['spine', 'chest', 'uArmL', 'fArmL', 'uArmR', 'fArmR'], ph.lambda || 10);
    }
    this.extraPose?.(a, dt);
    a.update(dt);
  }

  cameraProfile() {
    const c = this.def.camera || {};
    if (this.mode === 'flight' && this.flightCamera) return this.flightCamera();
    const sprint = this.sprinting ? 0.35 : 0;
    const dist = this.inCombo || this.guarding ? (c.combo ?? CAMERA.DIST_COMBO) : (c.dist ?? CAMERA.DIST_GROUND) + sprint * 1.2;
    return { distance: dist, height: c.height ?? CAMERA.PIVOT_HEIGHT, air: !this.grounded, boost: sprint * 0.6 };
  }

  dispose() {
    this.cancelAction();
    this.endSwing();
    this.light.removeFromParent();
    this.disposeHero?.();
    super.dispose();
  }
}

installActions(MeleeHero);
