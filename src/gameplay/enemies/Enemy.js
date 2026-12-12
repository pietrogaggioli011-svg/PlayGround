// Classe base dei nemici: fisica con collisioni, reazioni fisiche ai colpi (barcollamento,
// lancio in aria, atterramento, rialzata), morte con dissoluzione, lampi di colpo e attacchi
// a fasi (anticipazione con avviso visivo -> colpo -> recupero). Le sottoclassi implementano think().
import * as THREE from 'three';
import { WORLD, COMBAT } from '../../core/Constants.js';
import { Settings } from '../../core/Settings.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, damp, dampAngle, rand } from '../../core/MathUtils.js';
import { Animator, idlePose, locomotionPose } from '../Rig.js';
import { buildAlien, setAlienShadows } from '../models/AlienModels.js';

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const n = new THREE.Vector3();
const GRAVITY = 30;

export const POSES = {
  stagger: { offsetY: -0.08, spine: [-0.45, 0.2, 0], chest: [-0.25, 0, 0], neck: [0.3, 0, 0], uArmL: [-0.6, 0, 0.9], fArmL: [-0.6, 0, 0], uArmR: [-0.3, 0, -1.0], fArmR: [-0.5, 0, 0], thighL: [-0.4, 0, 0.1], shinL: [0.5, 0, 0], thighR: [0.25, 0, -0.1], shinR: [0.3, 0, 0] },
  air: { spine: [-0.5, 0, 0], neck: [0.4, 0, 0], uArmL: [-1.6, 0, 1.2], fArmL: [-0.4, 0, 0], uArmR: [-1.4, 0, -1.3], fArmR: [-0.6, 0, 0], thighL: [-0.9, 0, 0.2], shinL: [1.2, 0, 0], thighR: [-0.3, 0, -0.2], shinR: [0.8, 0, 0] },
  down: { spine: [-0.1, 0, 0], neck: [0.2, 0, 0], uArmL: [-0.3, 0, 1.3], fArmL: [-0.3, 0, 0], uArmR: [-0.2, 0, -1.2], fArmR: [-0.4, 0, 0], thighL: [-0.2, 0, 0.15], shinL: [0.3, 0, 0], thighR: [-0.5, 0, -0.1], shinR: [0.7, 0, 0] },
  getup: { offsetY: -0.45, spine: [0.7, 0, 0], neck: [-0.3, 0, 0], uArmL: [-0.8, 0, 0.3], fArmL: [-0.3, 0, 0], uArmR: [-0.8, 0, -0.3], fArmR: [-0.3, 0, 0], thighL: [-1.4, 0, 0.2], shinL: [1.9, 0, 0], thighR: [-0.4, 0, -0.1], shinR: [1.6, 0, 0] },
  dead: { spine: [-0.2, 0, 0.1], neck: [0.5, 0.4, 0], uArmL: [-0.2, 0, 1.5], fArmL: [-0.2, 0, 0], uArmR: [0.1, 0, -1.4], fArmR: [-0.8, 0, 0], thighL: [-0.1, 0, 0.25], shinL: [0.2, 0, 0], thighR: [-0.4, 0, -0.15], shinR: [0.9, 0, 0] },
  flinch: { spine: [-0.25, 0, 0], neck: [0.25, 0, 0], uArmL: [-0.3, 0, 0.35], uArmR: [-0.3, 0, -0.35] },
  taunt: { spine: [-0.15, 0, 0], chest: [-0.2, 0, 0], neck: [-0.35, 0, 0], uArmL: [-0.5, 0, 1.4], fArmL: [-1.2, 0, 0], uArmR: [-0.5, 0, -1.4], fArmR: [-1.2, 0, 0] },
  spawn: { offsetY: -0.5, spine: [0.8, 0, 0], neck: [-0.4, 0, 0], uArmL: [0.2, 0, 0.5], uArmR: [0.2, 0, -0.5], thighL: [-1.2, 0, 0.2], shinL: [1.8, 0, 0], thighR: [-0.4, 0, -0.1], shinR: [1.6, 0, 0] },
};

let NEXT_ID = 1;

export class Enemy {
  constructor(game, type, def) {
    this.game = game;
    this.type = type;
    this.def = def;
    this.id = NEXT_ID++;
    this.model = buildAlien(type);
    this.rig = this.model.rig;
    this.anim = this.rig ? new Animator(this.rig) : null;
    this.position = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.wish = new THREE.Vector3();
    this.radius = def.radius;
    this.height = def.height;
    this.hitHeights = [0.3, 0.72];
    this.maxHp = def.hp;
    this.flying = false;
    this.active = false;
    this.alive = false;
    this.isBoss = false;
    this.model.root.visible = false;
    game.scene.add(this.model.root);
  }

  // ---------------------------------------------------------------- ciclo di vita
  activate(pos, yaw, opts = {}) {
    this.position.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.hp = this.maxHp * (opts.hpScale || 1);
    this.maxHpNow = this.hp;
    this.alive = true;
    this.active = true;
    this.grounded = !this.flying;
    this.groundY = pos.y;
    this.state = 'spawn';
    this.stateT = 0;
    this.spiked = false;
    this.spawnDur = opts.spawnDur ?? 0.9;
    this.attack = null;
    this.cooldown = rand(0.6, 1.6);
    this.flashT = 0;
    this.tele = 0; // intensità dell'avviso d'attacco (0-1)
    this.poiseDmg = 0;
    this.grabbed = false;
    this.hasToken = false;
    this.phase = Math.random() * 10;
    this.time = 0;
    this.flinchT = 0;
    this.deadT = 0;
    this.lastHurtSound = -9;
    this.animAcc = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = rand(1, 3);
    this.model.root.visible = true;
    this.model.root.scale.setScalar(1);
    this.model.body.rotation.set(0, 0, 0);
    this.model.mats.glow.color.copy(this.model.glowBase);
    this.model.mats.skin.emissive.setRGB(0, 0, 0);
    this.model.mats.armor.emissive.setRGB(0, 0, 0);
    setAlienShadows(this.model, Settings.quality().enemyShadows);
    if (this.anim) {
      this.anim.clear();
      this.anim.apply(POSES.spawn);
      this.anim.snap();
    }
    this.syncModel();
    this.game.combat.register(this);
    this.onActivate?.(opts);
  }

  deactivate() {
    this.active = false;
    this.alive = false;
    this.model.root.visible = false;
    this.releaseToken();
    this.game.combat.unregister(this);
  }

  dispose() {
    this.deactivate();
    this.model.root.removeFromParent();
    for (const k of ['skin', 'armor', 'glow']) this.model.mats[k].dispose();
  }

  // ---------------------------------------------------------------- interfaccia bersaglio
  aimPoint(out) { return out.set(this.position.x, this.position.y + this.height * 0.62, this.position.z); }

  finisherReady(threshold) {
    if (!this.alive || this.state === 'spawn') return false;
    return this.hp / this.maxHpNow < threshold || this.state === 'stagger' || this.state === 'down';
  }

  takeHit(hit) {
    if (!this.alive) return null;
    const g = this.game;
    const dmg = hit.damage || 0;
    this.hp -= dmg;
    this.flashT = 0.09;
    const knock = tmp.copy(hit.knock || n.set(0, 0, 0)).multiplyScalar(1 / this.def.mass);
    const point = hit.point || this.aimPoint(tmp2);
    // "sangue" alieno: scintille di energia viola
    g.vfx.emit({ pos: point, count: hit.type === 'melee' ? 10 : 6, dir: knock.lengthSq() > 0.01 ? n.copy(knock).normalize() : null, spread: 0.8, speed: [3, 10], life: [0.2, 0.45], size: [0.08, 0.18], color: [1.6, 0.6, 2.4], color2: [0.6, 0.1, 1], gravity: 12, drag: 2 });
    if (this.time - this.lastHurtSound > 0.25) { g.audio?.play('alienHurt', this.position); this.lastHurtSound = this.time; }
    if (hit.type === 'melee') g.audio?.play('punch', this.position, { heavy: !!hit.heavy });

    if (this.hp <= 0) {
      this.die(hit, knock);
      return { killed: true, damage: dmg };
    }
    // Reazione in base alla stabilità (poise) e alla forza del colpo
    this.poiseDmg += dmg;
    const launch = knock.y;
    const heavy = hit.heavy || hit.finisher || this.poiseDmg >= this.def.poise;
    if (!this.flying && launch > 5.5 && this.def.mass < 2.5) {
      this.interruptAttack();
      this.setState('air');
      this.vel.copy(knock);
      this.grounded = false;
      this.position.y += 0.05;
      this.poiseDmg = 0;
    } else if (heavy || (hit.stagger && this.def.mass < 1.5)) {
      this.interruptAttack();
      this.setState('stagger');
      this.vel.x += knock.x; this.vel.z += knock.z;
      if (this.flying) this.vel.y += knock.y * 0.5;
      this.poiseDmg = 0;
    } else {
      this.vel.x += knock.x * 0.5; this.vel.z += knock.z * 0.5;
      if (this.flying) this.vel.y += knock.y * 0.3;
      this.flinchT = 0.2;
    }
    return { killed: false, damage: dmg };
  }

  // Attacco respinto da una parata perfetta: lungo stordimento (finisher disponibile).
  parried(from) {
    if (!this.alive) return;
    this.interruptAttack();
    this.releaseToken();
    this.setState('stagger');
    this.stateT = -0.9 * (this.def.mass > 2 ? 0.6 : 1);
    this.poiseDmg = 0;
    this.flashT = 0.15;
    tmp.subVectors(this.position, from).setY(0);
    if (tmp.lengthSq() < 0.01) tmp.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).negate();
    tmp.normalize().multiplyScalar(7 / this.def.mass);
    // sostituisce lo slancio dell'attacco: il nemico viene respinto all'indietro
    this.vel.x = tmp.x; this.vel.z = tmp.z;
  }

  die(hit, knock) {
    this.alive = false;
    this.interruptAttack();
    this.releaseToken();
    this.state = 'dead';
    this.stateT = 0;
    this.deadT = 0;
    this.vel.copy(knock);
    if (!this.flying) this.vel.y = Math.max(this.vel.y, 3);
    this.grounded = false;
    this.position.y += 0.05;
    this.game.audio?.play('alienDeath', this.position);
    EventBus.emit(Events.ENEMY_KILLED, { enemy: this, hit });
  }

  // ---------------------------------------------------------------- utilità per l'IA
  setState(s) { this.state = s; this.stateT = 0; }

  hero() { return this.game.hero; }

  toHero(out) {
    const h = this.hero();
    return out.set(h.pos.x - this.position.x, 0, h.pos.z - this.position.z);
  }

  requestToken() {
    if (this.hasToken) return true;
    this.hasToken = this.game.enemies?.takeToken(this) ?? true;
    return this.hasToken;
  }

  releaseToken() {
    if (this.hasToken) this.game.enemies?.returnToken(this);
    this.hasToken = false;
  }

  // Attacco a fasi: { name, windup, strike, recover, onWindup, onStrike, onStrikeUpdate, onEnd }
  startAttack(a) {
    this.attack = { ...a, t: 0, phase: 'windup' };
    this.setState('attack');
  }

  interruptAttack() {
    if (this.attack) { this.attack.onCancel?.call(this, this.attack); this.attack = null; }
    this.tele = 0;
  }

  updateAttack(dt) {
    const a = this.attack;
    a.t += dt;
    if (a.phase === 'windup') {
      this.tele = clamp(a.t / a.windup, 0, 1);
      a.onWindup?.call(this, a, dt);
      if (a.t >= a.windup) { a.phase = 'strike'; a.t = 0; this.tele = 0; a.onStrike?.call(this, a); }
    } else if (a.phase === 'strike') {
      a.onStrikeUpdate?.call(this, a, dt);
      if (a.t >= a.strike) { a.phase = 'recover'; a.t = 0; }
    } else if (a.t >= a.recover) {
      this.attack = null;
      a.onEnd?.call(this, a);
      this.releaseToken();
      this.cooldown = (this.def.cooldown ?? 1.5) * rand(0.8, 1.25);
      this.setState('move');
    }
  }

  // Colpisce l'eroe se è nel raggio/arco indicato.
  hitHero(range, arc, damage, knockForce, launch = 2, opts = {}) {
    const h = this.hero();
    if (!h || !h.alive) return false;
    tmp.subVectors(h.pos, this.position);
    const dy = tmp.y;
    tmp.y = 0;
    const d = tmp.length();
    if (d > range + h.def.radius || Math.abs(dy) > (opts.vertical ?? 2)) return false;
    if (d > 0.3) {
      tmp.divideScalar(d);
      const fx = Math.sin(this.yaw); const fz = Math.cos(this.yaw);
      if (tmp.x * fx + tmp.z * fz < Math.cos(arc)) return false;
    } else tmp.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    return h.takeDamage(damage, { knock: tmp.clone().multiplyScalar(knockForce).setY(launch), from: this.position.clone(), attacker: this, kind: opts.kind || 'melee' });
  }

  // Sterzata: insegue la velocità desiderata (wish) con un'accelerazione limitata.
  steer(dt, accel = 10) {
    const k = 1 - Math.exp(-accel * dt);
    this.vel.x += (this.wish.x - this.vel.x) * k;
    this.vel.z += (this.wish.z - this.vel.z) * k;
    if (this.flying) this.vel.y += (this.wish.y - this.vel.y) * k;
  }

  faceYaw(want, dt, lambda = 10) { this.yaw = dampAngle(this.yaw, want, lambda, dt); }

  faceHero(dt, lambda = 10) {
    const h = this.hero();
    this.faceYaw(Math.atan2(h.pos.x - this.position.x, h.pos.z - this.position.z), dt, lambda);
  }

  // ---------------------------------------------------------------- aggiornamento
  update(dt) {
    if (!this.active) return;
    this.time += dt;
    this.stateT += dt;
    this.cooldown -= dt;
    this.flashT = Math.max(0, this.flashT - dt);
    this.flinchT = Math.max(0, this.flinchT - dt);
    this.poiseDmg = Math.max(0, this.poiseDmg - dt * this.def.poise * 0.25);
    const h = this.hero();

    if (this.grabbed) {
      this.vel.set(0, 0, 0);
      if (h) this.faceHero(dt, 20);
    } else if (this.state === 'dead') {
      this.updateDead(dt);
    } else if (this.state === 'spawn') {
      if (this.stateT >= this.spawnDur) this.setState('move');
      this.wish.set(0, 0, 0);
      this.steer(dt, 8);
    } else if (this.state === 'stagger') {
      this.wish.set(0, 0, 0);
      this.frictionGround(dt, 5);
      if (this.stateT > COMBAT.STAGGER_TIME * (this.def.mass > 2 ? 1.6 : 1)) this.setState('move');
    } else if (this.state === 'air') {
      if (this.grounded && this.stateT > 0.12) {
        this.setState('down');
        this.game.vfx.dustPuff(this.position, 6);
      }
    } else if (this.state === 'down') {
      this.frictionGround(dt, 8);
      if (this.stateT > COMBAT.KNOCKDOWN_TIME) this.setState('getup');
    } else if (this.state === 'getup') {
      this.frictionGround(dt, 8);
      if (this.stateT > 0.45) this.setState('move');
    } else if (this.state === 'attack') {
      this.updateAttack(dt);
      // una parata durante il colpo può aver già cambiato stato (stordimento): non sovrascriverlo
      if (!this.attack && this.state === 'attack') this.setState('move');
    } else if (h && h.alive) {
      this.think(dt, h);
    } else {
      // eroe sconfitto: esultano
      this.wish.set(0, 0, 0);
      this.steer(dt, 6);
    }
    if (this.state === 'attack' && this.attack?.phase === 'windup') this.onTelegraph?.(dt);

    this.integrate(dt);
    this.updateVisuals(dt);
  }

  frictionGround(dt, k) {
    if (!this.grounded && !this.flying) return;
    const f = Math.exp(-k * dt);
    this.vel.x *= f; this.vel.z *= f;
    if (this.flying) this.vel.y *= f;
  }

  integrate(dt) {
    const p = this.position;
    const v = this.vel;
    const falling = !this.flying || this.state === 'dead';
    if (falling && !this.grounded) v.y -= GRAVITY * dt;
    p.addScaledVector(v, dt);
    const B = WORLD.BOUNDS;
    p.x = clamp(p.x, -B, B);
    p.z = clamp(p.z, -B, B);
    const col = this.game.collision;
    if (col.resolveCircle(p, this.radius, this.height, n)) {
      const vn = v.dot(n);
      if (vn < 0) {
        if (-vn > 14 && (this.state === 'air' || this.state === 'stagger' || this.state === 'dead')) this.onWallSlam(-vn);
        v.addScaledVector(n, -vn * (this.state === 'air' ? 1.4 : 1));
      }
      this.blocked = true;
    } else this.blocked = false;
    const gy = col.groundHeight(p.x, p.z, p.y + 0.5, this.radius * 0.5);
    this.groundY = gy;
    if (this.flying && this.state !== 'dead') return;
    if (p.y <= gy) {
      const impact = -v.y;
      p.y = gy;
      if (v.y < 0) v.y = (this.state === 'air' || this.state === 'dead') && impact > 8 ? impact * 0.25 : 0;
      this.grounded = v.y <= 0.01;
      if (this.spiked && impact > 12) { this.spiked = false; this.onSpikeLand(p); }
      if (impact > 9 && (this.state === 'air' || this.state === 'dead')) {
        this.game.vfx.dustPuff(p, 5);
        EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.05 * this.def.mass * this.game.vfx.proximity(p, 30) });
      }
    } else if (this.grounded && v.y <= 0 && p.y - gy < 0.3) {
      p.y = gy;
    } else {
      this.grounded = false;
    }
  }

  // Schiantato a terra dalla combo aerea: onda d'urto che colpisce i nemici vicini.
  onSpikeLand(p) {
    const g = this.game;
    const at = p.clone();
    g.vfx.groundImpact(at, 3.2, { debris: 8 });
    g.audio?.play('punch', at, { heavy: true });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.35 * g.vfx.proximity(at, 30) });
    g.combat.damageRadius(at, 3.6, { damage: 22, type: 'melee', source: 'hero', knockForce: 10, launch: 7, move: 'spike', stagger: true, breaksLamps: false }, { skip: this });
  }

  onWallSlam(speed) {
    const g = this.game;
    this.aimPoint(tmp);
    g.vfx.dustPuff(tmp, 8, [0.55, 0.52, 0.48]);
    g.vfx.spawnDebris(tmp, 5, { floor: this.groundY, speed: [2, 6], size: [0.1, 0.3] });
    g.audio?.play('punch', this.position, { heavy: true });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.15 * g.vfx.proximity(this.position, 30) });
    if (this.alive) this.game.combat.applyHit(this, { damage: speed * 0.8, type: 'impact', source: 'world', knock: n.set(0, 0, 0) });
  }

  updateDead(dt) {
    this.deadT += dt;
    this.frictionGround(dt, 3);
    const dissolveAt = this.flying ? 0.05 : 1.2;
    if (this.deadT > dissolveAt) {
      const k = clamp((this.deadT - dissolveAt) / 0.55, 0, 1);
      const m = this.model.mats;
      m.glow.color.copy(this.model.glowBase).multiplyScalar(1 + k * 3);
      m.armor.emissive.copy(this.model.glowBase).multiplyScalar(k * 0.5);
      m.skin.emissive.copy(this.model.glowBase).multiplyScalar(k * 0.6);
      this.model.root.scale.set(1 + k * 0.15, Math.max(0.02, 1 - k * 0.95), 1 + k * 0.15);
      if (Math.random() < 0.6) {
        this.aimPoint(tmp);
        const gc = this.model.glowBase;
        this.game.vfx.emit({ pos: tmp, count: 2, exact: true, jitter: this.radius, dir: n.set(0, 1, 0), spread: 0.4, speed: [2, 5], life: [0.4, 0.8], size: [0.12, 0.25], color: [gc.r, gc.g, gc.b], drag: 1 });
      }
      if (k >= 1) {
        this.aimPoint(tmp);
        const gc = this.model.glowBase;
        this.game.vfx.energyImpact(tmp, [gc.r, gc.g, gc.b], this.def.mass > 2 ? 2 : 1);
        if (this.flying) {
          this.game.vfx.explosion(tmp, 0.55, { floor: this.groundY });
          EventBus.emit(Events.EXPLOSION, { pos: tmp.clone(), size: 0.5 });
        }
        this.deactivate();
      }
    }
  }

  // ---------------------------------------------------------------- aspetto
  updateVisuals(dt) {
    const m = this.model.mats;
    if (this.state !== 'dead') {
      const t = this.tele;
      const pulse = t > 0 ? 1 + t * 2.2 + Math.sin(this.time * 40) * t * 0.6 : 1;
      m.glow.color.copy(this.model.glowBase).multiplyScalar(pulse);
      if (this.flashT > 0) { m.skin.emissive.setRGB(1.6, 1.4, 1.8); m.armor.emissive.setRGB(1.2, 1.1, 1.3); }
      else if (t > 0) { m.armor.emissive.copy(this.model.glowBase).multiplyScalar(t * 0.18); m.skin.emissive.setRGB(0, 0, 0); }
      else { m.skin.emissive.setRGB(0, 0, 0); m.armor.emissive.setRGB(0, 0, 0); }
    }
    if (this.state === 'spawn') {
      const k = clamp(this.stateT / this.spawnDur, 0, 1);
      const s = 0.15 + 0.85 * (1 - Math.pow(1 - k, 3));
      this.model.root.scale.setScalar(s);
      m.armor.emissive.copy(this.model.glowBase).multiplyScalar((1 - k) * 0.8);
    } else if (this.state !== 'dead' && this.model.root.scale.x !== 1) this.model.root.scale.setScalar(1);

    // LOD dell'animazione: i nemici lontani si aggiornano a frequenza ridotta
    const cam = this.game.camera.position;
    const far = cam.distanceToSquared(this.position) > 90 * 90;
    this.animAcc += dt;
    if (!far || this.animAcc > 1 / 20) {
      this.animate(this.animAcc);
      this.animAcc = 0;
    }
    this.syncModel();
  }

  animate(dt) {
    const a = this.anim;
    if (!a) return;
    a.clear();
    a.lambda = 12;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const body = this.model.body;
    let bodyX = 0;
    switch (this.state) {
      case 'spawn': a.apply(POSES.spawn); a.lambda = 6; break;
      case 'stagger': a.apply(POSES.stagger); a.lambda = 16; break;
      case 'air': a.apply(POSES.air); a.lambda = 10; bodyX = clamp(-this.vel.y * 0.08, -1.2, 0.6); break;
      case 'down': a.apply(POSES.down); a.lambda = 10; bodyX = -1.45; break;
      case 'getup': a.apply(POSES.getup); a.lambda = 8; bodyX = -1.45 * (1 - clamp(this.stateT / 0.3, 0, 1)); break;
      case 'dead': a.apply(POSES.dead); a.lambda = 7; bodyX = -1.5; break;
      case 'attack': this.attackPose(a, this.attack); break;
      default: {
        this.phase += hs * dt * 1.25;
        const run = clamp((hs - 2) / Math.max(1, this.def.speed - 2), 0, 1);
        a.apply(this.idle ? this.idle(this.time) : idlePose(this.time));
        a.apply(locomotionPose(this.phase, run, { armSwing: 0.4, lean: 0.12, runLean: 0.25 }), clamp(hs / 1.5, 0, 1));
        if (this.taunting) a.apply(POSES.taunt, 0.9);
      }
    }
    if (this.flinchT > 0) a.add(POSES.flinch, this.flinchT / 0.2);
    // inclinazione del corpo per cadute e atterramenti (posizione bacino abbassata da lerp)
    body.rotation.x = damp(body.rotation.x, bodyX, bodyX < -1 ? 9 : 7, dt);
    const lying = clamp(-body.rotation.x / 1.45, 0, 1);
    a.targetOffsetY += -this.rig.dims.hipsY * 0.78 * lying;
    a.update(dt);
  }

  attackPose(a) { a.apply(idlePose(this.time)); }

  syncModel() {
    const r = this.model.root;
    r.position.copy(this.position);
    r.rotation.y = this.yaw;
  }
}
