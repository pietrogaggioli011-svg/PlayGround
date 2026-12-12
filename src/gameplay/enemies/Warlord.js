// Kragor, Signore del Vuoto: boss finale in tre fasi.
//  Fase 1 (100-66%)  corpo a corpo: fendente con la lama, schianto a terra, balzo devastante, onda di lama
//  Fase 2 (66-33%)   + sfere del vuoto a ricerca e raggio dal nucleo; all'inizio evoca servitori e
//                    resta protetto da uno scudo finché non vengono sconfitti
//  Fase 3 (<33%)     furia: attacchi più rapidi, pioggia di meteore telegrafate
// Ogni attacco ha anticipazione leggibile (posa + avviso rosso), colpo e recupero. Rompendo la sua
// stabilità (poise) si inginocchia stordito; a vita zero crolla e attende il COLPO FINALE (F).
import * as THREE from 'three';
import { ENEMIES } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { clamp, damp, rand, pick } from '../../core/MathUtils.js';
import { Enemy } from './Enemy.js';

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const RED = new THREE.Color(1.7, 0.16, 0.1);
const VOID = new THREE.Color(1.6, 0.35, 2.4);
const VOID_A = [1.8, 0.5, 2.8];
const RAGE_GLOW = new THREE.Color(3, 0.45, 0.18);

const P = {
  idle: { offsetY: -0.1, spine: [0.22, 0, 0], chest: [0.12, 0, 0], neck: [-0.2, 0, 0], uArmL: [-0.2, 0, 0.4], fArmL: [-0.6, 0, 0], uArmR: [-0.35, 0, -0.35], fArmR: [-0.4, 0, 0], thighL: [-0.15, 0, 0.12], shinL: [0.3, 0, 0], thighR: [-0.1, 0, -0.12], shinR: [0.25, 0, 0] },
  sweepWind: { offsetY: -0.15, spine: [0.15, -0.75, 0], chest: [0, -0.35, 0], neck: [0, 0.5, 0], uArmR: [-0.4, 0, -1.5], fArmR: [-0.5, 0, 0], uArmL: [-0.8, 0, 0.6], fArmL: [-0.9, 0, 0], thighL: [-0.5, 0, 0.2], shinL: [0.6, 0, 0], thighR: [0.2, 0, -0.25], shinR: [0.3, 0, 0] },
  sweep: { offsetY: -0.2, spine: [0.25, 0.9, 0], chest: [0.05, 0.35, 0], neck: [0, -0.5, 0], uArmR: [-1.5, 0.5, -0.15], fArmR: [-0.05, 0, 0], uArmL: [0.2, 0, 0.9], fArmL: [-0.5, 0, 0], thighL: [-0.6, 0, 0.25], shinL: [0.7, 0, 0], thighR: [0.3, 0, -0.25], shinR: [0.3, 0, 0] },
  slamWind: { offsetY: 0.1, spine: [-0.4, 0, 0], chest: [-0.25, 0, 0], neck: [0.25, 0, 0], uArmL: [-2.8, 0, 0.3], fArmL: [-0.5, 0, 0], uArmR: [-2.8, 0, -0.3], fArmR: [-0.5, 0, 0], thighL: [-0.2, 0, 0.15], shinL: [0.3, 0, 0], thighR: [-0.2, 0, -0.15], shinR: [0.3, 0, 0] },
  slam: { offsetY: -0.55, spine: [0.75, 0, 0], chest: [0.3, 0, 0], neck: [-0.45, 0, 0], uArmL: [-1.25, 0, 0.12], fArmL: [-0.1, 0, 0], uArmR: [-1.25, 0, -0.12], fArmR: [-0.1, 0, 0], thighL: [-0.95, 0, 0.2], shinL: [1.05, 0, 0], thighR: [0.25, 0, -0.2], shinR: [0.6, 0, 0] },
  crouch: { offsetY: -0.6, spine: [0.65, 0, 0], chest: [0.2, 0, 0], neck: [-0.5, 0, 0], uArmL: [0.7, 0, 0.35], fArmL: [-0.4, 0, 0], uArmR: [0.7, 0, -0.35], fArmR: [-0.4, 0, 0], thighL: [-1.3, 0, 0.2], shinL: [1.8, 0, 0], thighR: [-1.3, 0, -0.2], shinR: [1.8, 0, 0] },
  airborne: { spine: [-0.3, 0, 0], neck: [0.2, 0, 0], uArmL: [-2.9, 0, 0.4], fArmL: [-0.3, 0, 0], uArmR: [-2.9, 0, -0.4], fArmR: [-0.3, 0, 0], thighL: [-1.1, 0, 0.15], shinL: [1.3, 0, 0], thighR: [-0.6, 0, -0.15], shinR: [1.0, 0, 0] },
  castUp: { spine: [-0.25, 0.3, 0], chest: [-0.2, 0, 0], neck: [-0.35, 0, 0], uArmL: [-2.7, 0, 0.5], fArmL: [-0.2, 0, 0], uArmR: [-0.2, 0, -0.6], fArmR: [-0.6, 0, 0], thighL: [-0.2, 0, 0.15], shinL: [0.3, 0, 0], thighR: [-0.1, 0, -0.15], shinR: [0.2, 0, 0] },
  castThrow: { offsetY: -0.1, spine: [0.3, -0.4, 0], chest: [0.1, -0.2, 0], neck: [-0.1, 0.3, 0], uArmL: [-1.55, 0, 0.15], fArmL: [-0.05, 0, 0], uArmR: [0.3, 0, -0.5], fArmR: [-0.5, 0, 0], thighL: [-0.6, 0, 0.2], shinL: [0.6, 0, 0], thighR: [0.25, 0, -0.2], shinR: [0.3, 0, 0] },
  bladeWind: { offsetY: -0.1, spine: [-0.2, -0.5, 0], chest: [-0.15, -0.2, 0], uArmR: [-2.6, 0, -0.6], fArmR: [-0.4, 0, 0], uArmL: [-0.5, 0, 0.6], fArmL: [-0.8, 0, 0] },
  bladeThrow: { offsetY: -0.25, spine: [0.5, 0.4, 0], chest: [0.2, 0.2, 0], neck: [-0.3, 0, 0], uArmR: [-1.1, 0, -0.2], fArmR: [-0.1, 0, 0], uArmL: [0.2, 0, 0.7], fArmL: [-0.5, 0, 0], thighL: [-0.7, 0, 0.2], shinL: [0.8, 0, 0], thighR: [0.3, 0, -0.2], shinR: [0.3, 0, 0] },
  laser: { offsetY: -0.1, spine: [-0.35, 0, 0], chest: [-0.3, 0, 0], neck: [0.25, 0, 0], uArmL: [0.45, 0, 1.3], fArmL: [-0.5, 0, 0], uArmR: [0.45, 0, -1.3], fArmR: [-0.5, 0, 0], thighL: [-0.4, 0, 0.25], shinL: [0.4, 0, 0], thighR: [-0.4, 0, -0.25], shinR: [0.4, 0, 0] },
  roar: { offsetY: -0.1, spine: [-0.3, 0, 0], chest: [-0.35, 0, 0], neck: [-0.55, 0, 0], uArmL: [-0.3, 0, 1.6], fArmL: [-1.4, 0, 0], uArmR: [-0.3, 0, -1.6], fArmR: [-1.4, 0, 0], thighL: [-0.3, 0, 0.3], shinL: [0.35, 0, 0], thighR: [-0.3, 0, -0.3], shinR: [0.35, 0, 0] },
  kneel: { offsetY: -0.95, spine: [0.55, 0, 0.05], chest: [0.25, 0, 0], neck: [0.35, 0, 0], uArmL: [-0.7, 0, 0.35], fArmL: [-0.5, 0, 0], uArmR: [0.2, 0, -0.55], fArmR: [-0.3, 0, 0], thighL: [-1.55, 0, 0.15], shinL: [1.6, 0, 0], thighR: [0.15, 0, -0.1], shinR: [2.0, 0, 0] },
};

// Shader dello scudo: bordo luminoso (fresnel) con bande che scorrono
const SHIELD_FS = `
uniform vec3 color; uniform float opacity; uniform float time; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);
  float band = 0.5 + 0.5 * sin(vP.y * 7.0 - time * 5.0);
  float hex = step(0.94, fract(vP.x * 2.5 + vP.y * 1.5)) + step(0.94, fract(vP.z * 2.5 - vP.y * 1.5));
  float a = f * 0.7 + band * 0.04 + hex * 0.08;
  a *= smoothstep(1.5, 7.0, distance(vW, cameraPosition));
  gl_FragColor = vec4(color, a * opacity);
}`;

export class Warlord extends Enemy {
  constructor(game) {
    super(game, 'warlord', ENEMIES.warlord);
    this.isBoss = true;
    this.hitHeights = [0.15, 0.4, 0.65];
    // punta della lama: scie e collisione del fendente
    this.bladeTip = new THREE.Object3D();
    this.bladeTip.position.set(0, -2.2, 0.06);
    this.rig.j.handR.add(this.bladeTip);
    this.orbHand = new THREE.Object3D();
    this.orbHand.position.set(0, -0.26, 0.24);
    this.rig.j.handL.add(this.orbHand);
    this.core = new THREE.Object3D();
    this.core.position.set(0, 0.27, 0.4);
    this.rig.j.chest.add(this.core);
    // luce propria (nucleo) e scudo
    this.light = new THREE.PointLight(0xb050ff, 0, 18, 2);
    this.rig.j.chest.add(this.light);
    this.light.position.set(0, 0.3, 1.2);
    this.shieldMat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(1.2, 0.5, 2.4) }, opacity: { value: 0 }, time: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vW; void main(){ vP = position; vW = (modelMatrix * vec4(position,1.0)).xyz; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: SHIELD_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), this.shieldMat);
    this.shieldMesh.visible = false;
    this.shieldMesh.renderOrder = 8;
    game.scene.add(this.shieldMesh);
    this.meteors = [];
    this.orbs = [];
  }

  // ---------------------------------------------------------------- ciclo di vita
  onActivate(opts = {}) {
    this.phaseN = 1;
    this.enraged = false;
    this.shielded = false;
    this.shieldT = 0;
    this.shieldFade = 0;
    this.invuln = true;
    this.lastAttack = '';
    this.highT = 0; // da quanto tempo l'eroe resta in quota
    this.meteorT = 0;
    this.meteors.length = 0;
    this.orbs.length = 0;
    this.kneelT = 0;
    this.rageGlow = 0;
    this.model.glowBase.setRGB(2.4, 0.55, 2.8);
    this.light.intensity = 0;
    this.cooldown = 1.2;
    this.arena = opts.arena || this.position.clone();
    if (opts.intro === false) {
      this.state = 'move';
      this.invuln = false;
      EventBus.emit(Events.BOSS_BAR, { boss: this });
    } else this.startIntro();
  }

  deactivate() {
    super.deactivate();
    this.endSweepTrail();
    this.laserBeam?.stop();
    this.laserBeam = null;
    this.shieldMesh.visible = false;
    for (const m of this.meteors) m.ring?.stop();
    this.meteors.length = 0;
    this.orbs.length = 0;
    this.light.intensity = 0;
  }

  get tempo() { return this.enraged ? this.def.enrage.tempo : 1; }

  finisherReady() { return this.alive && this.state === 'kneel'; }

  aimPoint(out) { return out.set(this.position.x, this.position.y + this.height * 0.55, this.position.z); }

  // ---------------------------------------------------------------- danni
  takeHit(hit) {
    if (!this.alive) return null;
    const g = this.game;
    const point = hit.point || this.aimPoint(tmp2);
    if (this.state === 'kneel') {
      if (hit.finisher) { this.finalBlow(); return { killed: true, damage: this.hp }; }
      g.vfx.sparks(point, [2.4, 1.2, 3], 6);
      return null;
    }
    if (this.invuln || this.state === 'dying') {
      g.vfx.sparks(point, [2.4, 1.2, 3], 6);
      return null;
    }
    if (this.shielded) {
      // lo scudo assorbe il colpo: lampo sulla superficie, nessun danno
      this.shieldFlash = 1;
      tmp.subVectors(point, this.shieldMesh.position).setLength(3.7).add(this.shieldMesh.position);
      g.vfx.energyImpact(tmp, [1.4, 0.6, 2.6], 0.6);
      if ((this.time - (this.shieldMsgT ?? -9)) > 4) {
        this.shieldMsgT = this.time;
        EventBus.emit(Events.UI_TOAST, { title: 'Scudo del Vuoto', subtitle: 'Sconfiggi i servitori per abbatterlo' });
      }
      g.audio?.play('block', this.position);
      return null;
    }
    const mul = this.state === 'stun' ? 1.35 : 1;
    const dmg = (hit.damage || 0) * mul;
    this.hp -= dmg;
    this.flashT = 0.07;
    g.vfx.emit({ pos: point, count: hit.type === 'melee' ? 10 : 6, speed: [3, 10], life: [0.2, 0.45], size: [0.1, 0.22], color: [1.8, 0.6, 2.6], color2: [0.6, 0.1, 1], gravity: 12, drag: 2 });
    if (this.time - this.lastHurtSound > 0.35) { g.audio?.play('alienHurt', this.position, { pitch: 0.55 }); this.lastHurtSound = this.time; }
    if (hit.type === 'melee') g.audio?.play('punch', this.position, { heavy: !!hit.heavy });

    const frac = this.hp / this.maxHpNow;
    const [t2, t3] = this.def.phases;
    if (this.phaseN === 1 && frac <= t2) { this.hp = this.maxHpNow * t2; this.beginTransition(2); return { killed: false, damage: dmg }; }
    if (this.phaseN === 2 && frac <= t3) { this.hp = this.maxHpNow * t3; this.beginTransition(3); return { killed: false, damage: dmg }; }
    if (this.hp <= 0) { this.hp = 0.001; this.startKneel(); return { killed: false, damage: dmg }; }

    if (this.state !== 'stun') {
      this.poiseDmg += dmg * (hit.heavy || hit.finisher ? 1.4 : 1);
      if (this.poiseDmg >= this.def.poise) this.startStun();
      else this.flinchT = Math.max(this.flinchT, hit.heavy ? 0.2 : 0.08);
    }
    return { killed: false, damage: dmg };
  }

  // Parata perfetta di un fendente: il boss viene respinto e si scopre brevemente.
  parried(from) {
    if (!this.alive || this.invuln) return;
    this.interruptAttack();
    this.endSweepTrail();
    this.setState('recoil');
    this.poiseDmg += this.def.poise * 0.35;
    this.flashT = 0.15;
    tmp.subVectors(this.position, from).setY(0).normalize().multiplyScalar(3);
    this.vel.x = tmp.x; this.vel.z = tmp.z;
  }

  // ---------------------------------------------------------------- IA principale
  think(dt, h) {
    switch (this.state) {
      case 'intro': return this.updateIntro(dt, h);
      case 'roar': return this.updateRoar(dt, h);
      case 'stun': return this.updateStun(dt);
      case 'recoil':
        this.frictionGround(dt, 5);
        if (this.stateT > 0.9) this.setState('move');
        return;
      case 'kneel': return this.updateKneel(dt);
      case 'dying': return this.updateDying(dt);
      default: break;
    }
    const d = this.def;
    const to = this.toHero(tmp);
    const dist = Math.hypot(to.x, to.z);
    const alt = h.pos.y - this.position.y;
    this.highT = alt > 4.5 ? this.highT + dt : 0;

    if (this.cooldown <= 0) {
      const choice = this.chooseAttack(dist, alt);
      if (choice) { this.lastAttack = choice; this[choice](); return; }
    }
    // avvicinamento: resta a distanza di fendente, gira attorno se troppo vicino
    const speed = d.speed * (this.enraged ? d.enrage.speed : 1);
    const want = dist > 6.5 ? speed : dist < 3.5 ? -speed * 0.4 : 0;
    to.y = 0; to.normalize();
    this.wish.set(to.x * want, 0, to.z * want);
    if (this.blocked) this.wish.add(tmp2.set(-to.z, 0, to.x).multiplyScalar(speed));
    this.steer(dt, 4);
    this.faceHero(dt, 4);
    this.stepFx(dt);
  }

  chooseAttack(dist, alt) {
    const opts = [];
    const add = (name, w) => { if (w > 0 && name !== this.lastAttack) opts.push([name, w]); };
    const p2 = this.phaseN >= 2;
    if (alt > 4.5) {
      add('bladeWave', this.highT > 1 ? 3 : 1);
      if (p2) { add('voidOrbs', 3); add('coreLaser', 2); }
      add('leap', alt < 9 ? 1 : 0);
    } else if (dist < 8.5) {
      add('sweep', 4);
      add('slam', 3);
      if (p2) add('coreLaser', 1);
    } else if (dist < 24) {
      add('leap', 3);
      add('bladeWave', 2);
      if (p2) { add('voidOrbs', 2); add('coreLaser', 2); }
    } else {
      add('leap', 4);
      add('bladeWave', 1);
      if (p2) add('voidOrbs', 2);
    }
    if (!opts.length) return null;
    let total = 0;
    for (const [, w] of opts) total += w;
    let r = Math.random() * total;
    for (const [name, w] of opts) { r -= w; if (r <= 0) return name; }
    return opts[0][0];
  }

  afterAttack() {
    this.cooldown = (this.phaseN === 1 ? 1.5 : this.phaseN === 2 ? 1.2 : 0.75) * rand(0.8, 1.2);
  }

  stepFx(dt) {
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.stepAcc = (this.stepAcc || 0) + hs * dt;
    if (this.stepAcc > 2.6) {
      this.stepAcc = 0;
      EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.12 * this.game.vfx.proximity(this.position, 35) });
      this.game.audio?.play('footstep', this.position, { kind: 'heavy' });
      this.game.vfx.dustPuff(this.position, 3);
    }
  }

  // ---------------------------------------------------------------- attacchi
  // Fendente orizzontale con la lama (parabile: chi para al momento giusto lo respinge)
  sweep() {
    const d = this.def.sweep;
    const T = this.tempo;
    this.startAttack({
      name: 'sweep', windup: d.windup * T, strike: 0.28, recover: d.recover * T,
      onWindup(a, dt) {
        this.faceHero(dt, 6);
        this.vel.multiplyScalar(Math.exp(-6 * dt));
        if (!a.ring) {
          a.ring = this.game.vfx.ring(tmp.set(this.position.x, this.groundY + 0.08, this.position.z), { color: RED, radius: d.range + 0.6, r0: 1, duration: d.windup * T, opacity: 0.65, grow: true });
          this.game.audio?.play('charge', this.position);
        }
      },
      onStrike(a) {
        const g = this.game;
        const fx = Math.sin(this.yaw); const fz = Math.cos(this.yaw);
        this.vel.x = fx * 8; this.vel.z = fz * 8;
        this.beginSweepTrail();
        g.audio?.play('whoosh', this.position, { pitch: 0.5 });
        EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.2 * g.vfx.proximity(this.position, 30) });
        a.hit = false;
      },
      onStrikeUpdate(a, dt) {
        this.vel.multiplyScalar(Math.exp(-6 * dt));
        if (a.hit || a.t < 0.06) return;
        a.hit = true;
        const hit = this.hitHero(d.range, d.arc, d.damage, 13, 6, { kind: 'melee', vertical: 4.5 });
        if (hit) { this.game.vfx.sparks(this.game.hero.chest(tmp), [3, 1, 2.6], 18); EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.4 }); }
        this.game.props.damageRadius(tmp.copy(this.position).addScaledVector(tmp2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), 4).setY(1), 4, 50);
      },
      onEnd() { this.endSweepTrail(); this.afterAttack(); },
      onCancel(a) { a.ring?.stop(); this.endSweepTrail(); },
    });
  }

  beginSweepTrail() {
    this.endSweepTrail();
    this.sweepTrail = this.game.vfx.trail({ width: 1.1, life: 0.22, color: new THREE.Color(2.2, 0.6, 3), minDist: 0.2, opacity: 0.95 });
    this.bladeTip.getWorldPosition(this.tipPos || (this.tipPos = new THREE.Vector3()));
    this.sweepTrail.head = this.tipPos;
  }

  endSweepTrail() {
    if (!this.sweepTrail) return;
    this.sweepTrail.detach();
    this.sweepTrail.head = null;
    this.sweepTrail = null;
  }

  // Schianto a due mani: onda d'urto ad anello (attacco pesante: rompe la guardia, va saltato o schivato)
  slam() {
    const d = this.def.slam;
    const T = this.tempo;
    this.startAttack({
      name: 'slam', windup: d.windup * T, strike: 0.2, recover: d.recover * T,
      onWindup(a, dt) {
        this.faceHero(dt, 4);
        this.vel.multiplyScalar(Math.exp(-6 * dt));
        if (!a.ring) {
          a.ring = this.game.vfx.ring(tmp.set(this.position.x, this.groundY + 0.08, this.position.z), { color: RED, radius: d.radius, r0: 0.8, duration: d.windup * T, opacity: 0.85, grow: true });
          this.game.audio?.play('charge', this.position);
        }
      },
      onStrike() {
        const g = this.game;
        const fx = Math.sin(this.yaw); const fz = Math.cos(this.yaw);
        const p = tmp.set(this.position.x + fx * 2.6, this.groundY, this.position.z + fz * 2.6);
        g.vfx.groundImpact(p, d.radius * 0.8, { debris: 28, ringColor: new THREE.Color(1.6, 0.4, 1.8), energy: [2.4, 0.7, 3] });
        g.vfx.ring(tmp2.set(p.x, p.y + 0.1, p.z), { color: VOID, radius: d.radius * 1.4, duration: 0.7, opacity: 0.9 });
        g.vfx.flash(p, 0xc060ff, 50, 24, 0.3);
        EventBus.emit(Events.EXPLOSION, { pos: p.clone(), size: 1 });
        EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.75 * g.vfx.proximity(p, 45) });
        this.hitRadius(p, d.radius, d.damage, 13, 9);
        g.props.damageRadius(p, d.radius * 0.7, 60);
        g.city.knockLamp(p.x, p.z, d.radius * 0.7, 0, 0);
      },
      onEnd() { this.afterAttack(); },
      onCancel(a) { a.ring?.stop(); },
    });
  }

  // Danno ad anello all'eroe a terra (attacco pesante)
  hitRadius(p, radius, damage, knock, launch) {
    const h = this.game.hero;
    tmp3.subVectors(h.pos, p);
    const dist = Math.hypot(tmp3.x, tmp3.z);
    if (dist > radius || h.pos.y - p.y > 2.8) return false;
    tmp3.y = 0;
    if (tmp3.lengthSq() < 0.01) tmp3.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    tmp3.normalize().multiplyScalar(knock).setY(launch);
    return h.takeDamage(damage * (dist < radius * 0.5 ? 1 : 0.7), { knock: tmp3.clone(), from: this.position.clone(), attacker: this, kind: 'heavy' });
  }

  // Balzo: si accuccia, salta sull'eroe (cerchio rosso nel punto d'arrivo) e atterra con un impatto enorme
  leap() {
    const d = this.def.leap;
    const T = this.tempo;
    const h = this.game.hero;
    this.startAttack({
      name: 'leap', windup: d.windup * T, strike: 2.2, recover: d.recover * T,
      onWindup(a, dt) {
        this.faceHero(dt, 8);
        this.vel.multiplyScalar(Math.exp(-8 * dt));
        if (Math.random() < 0.4) this.game.vfx.dustPuff(this.position, 1);
      },
      onStrike(a) {
        const g = this.game;
        // punto d'arrivo: l'eroe (proiettato a terra) con un leggero anticipo, entro l'arena
        a.target = new THREE.Vector3(h.pos.x + h.vel.x * 0.35, 0, h.pos.z + h.vel.z * 0.35);
        this.clampToArena(a.target, 2.5);
        a.target.y = g.collision.groundHeight(a.target.x, a.target.z, 0.5);
        const air = 1.05 * (this.enraged ? 0.9 : 1);
        this.vel.set((a.target.x - this.position.x) / air, 0.5 * 30 * air, (a.target.z - this.position.z) / air);
        this.grounded = false;
        this.position.y += 0.1;
        a.ring = g.vfx.ring(tmp.set(a.target.x, a.target.y + 0.08, a.target.z), { color: RED, radius: d.radius, r0: 0.6, duration: air, opacity: 0.9, grow: true });
        g.vfx.groundImpact(tmp.copy(this.position), 3, { debris: 10 });
        g.audio?.play('jump', this.position, { heavy: true });
        EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.25 * g.vfx.proximity(this.position, 35) });
        a.landed = false;
      },
      onStrikeUpdate(a) {
        if (a.landed) return;
        this.yaw = Math.atan2(a.target.x - this.position.x, a.target.z - this.position.z) || this.yaw;
        if (a.t > 0.2 && this.grounded) {
          a.landed = true;
          const g = this.game;
          const p = tmp.copy(this.position);
          p.y = this.groundY;
          g.vfx.groundImpact(p, d.radius * 0.9, { debris: 34, ringColor: new THREE.Color(1.6, 0.4, 1.8), energy: [2.4, 0.7, 3] });
          g.vfx.explosion(tmp2.set(p.x, p.y + 0.6, p.z), 0.8, { floor: p.y });
          g.vfx.ring(tmp2.set(p.x, p.y + 0.1, p.z), { color: VOID, radius: d.radius * 1.5, duration: 0.8, opacity: 0.9 });
          EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.9 * g.vfx.proximity(p, 50) });
          this.hitRadius(p, d.radius, d.damage, 15, 10);
          g.props.damageRadius(p, d.radius * 0.8, 80);
          g.city.knockLamp(p.x, p.z, d.radius * 0.8, 0, 0);
          a.t = this.attack.strike; // passa al recupero
        }
      },
      onEnd() { this.afterAttack(); },
      onCancel(a) { a.ring?.stop(); },
    });
  }

  // Onda di lama: mezzaluna d'energia lanciata verso l'eroe (anche in volo)
  bladeWave() {
    const d = this.def.wave;
    const T = this.tempo;
    const g = this.game;
    this.startAttack({
      name: 'bladeWave', windup: d.windup * T, strike: 0.2, recover: d.recover * T,
      onWindup(a, dt) { this.faceHero(dt, 7); this.vel.multiplyScalar(Math.exp(-6 * dt)); },
      onStrike() {
        const shots = this.enraged ? 3 : 1;
        this.bladeTip.getWorldPosition(tmp);
        const from = tmp.clone();
        for (let i = 0; i < shots; i++) {
          const target = g.hero.chest(tmp2).clone();
          const dir = target.sub(from).normalize();
          dir.applyAxisAngle(tmp3.set(0, 1, 0), (i - (shots - 1) / 2) * 0.22);
          this.fireBolt(from, dir, { damage: d.damage, speed: d.speed, size: 2.6, radius: 0.9, kind: 'ranged', trailWidth: 1.4 });
        }
        g.audio?.play('whoosh', this.position, { pitch: 0.7 });
        g.vfx.flash(from, 0xc060ff, 25, 18, 0.2);
      },
      onEnd() { this.afterAttack(); },
    });
  }

  // Proiettile nemico (parabile; Captain America lo rimanda indietro)
  fireBolt(from, dir, o) {
    const g = this.game;
    const h = g.hero;
    const homing = o.homing ? { get alive() { return h.alive; }, aimPoint: (out) => h.chest(out) } : null;
    return g.projectiles.fire({
      owner: 'enemy', type: 'plasma', pos: from.clone(), dir, speed: o.speed, radius: o.radius ?? 0.5, life: o.life ?? 3,
      color: VOID_A, size: o.size ?? 1.4, target: homing, turn: o.turn || 0, homingDelay: o.homingDelay || 0,
      trail: { width: o.trailWidth ?? 0.5, life: 0.2, color: new THREE.Color(1.8, 0.5, 2.8), minDist: 0.4 },
      onHit: ({ point, normal, heroHit }) => {
        g.vfx.energyImpact(point, VOID_A, 1, normal);
        if (heroHit) h.takeDamage(o.damage, { knock: dir.clone().multiplyScalar(6).setY(2), from: from.clone(), attacker: this, kind: o.kind || 'ranged', dir, point });
      },
    });
  }

  // Sfere del vuoto: evocate sopra la mano, orbitano un istante e poi inseguono l'eroe
  voidOrbs() {
    const d = this.def.orbs;
    const T = this.tempo;
    const g = this.game;
    this.startAttack({
      name: 'voidOrbs', windup: d.windup * T, strike: 0.5, recover: d.recover * T,
      onWindup(a, dt) {
        this.faceHero(dt, 5);
        this.vel.multiplyScalar(Math.exp(-6 * dt));
        this.orbHand.getWorldPosition(tmp);
        g.vfx.emit({ pos: tmp, count: 2, exact: true, jitter: 1.2, speed: [-4, -2], life: [0.2, 0.4], size: [0.15, 0.35], color: VOID_A, drag: 0 });
        if (!a.flashed) { a.flashed = true; g.audio?.play('charge', this.position); }
      },
      onStrike() {
        const n = d.count + (this.enraged ? 2 : 0);
        this.orbHand.getWorldPosition(tmp);
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2;
          const dir = tmp2.set(Math.cos(ang), 0.7, Math.sin(ang)).normalize().clone();
          this.fireBolt(tmp, dir, { damage: d.damage, speed: d.speed, size: 1.5, radius: 0.55, homing: true, turn: 1.6, homingDelay: 0.35 + i * 0.06, life: 4 });
        }
        g.vfx.energyImpact(tmp, VOID_A, 1.4);
        g.audio?.play('portal', this.position);
      },
      onEnd() { this.afterAttack(); },
    });
  }

  // Raggio dal nucleo: carica e poi spazza un arco davanti a sé (salta, vola sopra o schiva)
  coreLaser() {
    const d = this.def.laser;
    const T = this.tempo;
    const g = this.game;
    this.startAttack({
      name: 'coreLaser', windup: d.windup * T, strike: d.duration * (this.enraged ? 0.85 : 1), recover: d.recover * T,
      onWindup(a, dt) {
        this.faceHero(dt, 6);
        this.vel.multiplyScalar(Math.exp(-8 * dt));
        this.core.getWorldPosition(tmp);
        g.vfx.emit({ pos: tmp, count: 3, exact: true, jitter: 2.2, speed: [-7, -4], life: [0.15, 0.3], size: [0.15, 0.3], color: [3, 0.6, 2.4], drag: 0 });
        this.light.intensity = 40 * (a.t / a.windup);
        if (!a.ring) {
          a.ring = g.vfx.ring(tmp.set(this.position.x, this.groundY + 0.08, this.position.z), { color: RED, radius: 12, r0: 2, duration: d.windup * T, opacity: 0.5, grow: true });
          g.audio?.play('charge', this.position);
        }
      },
      onStrike(a) {
        // spazzata da un lato all'altro, centrata sulla direzione dell'eroe
        a.base = this.yaw;
        a.side = Math.random() < 0.5 ? -1 : 1;
        a.tick = 0;
        this.core.getWorldPosition(tmp);
        this.laserBeam = g.vfx.beam(tmp, tmp, { color: new THREE.Color(1.8, 0.3, 1.7), radius: 0.55, manual: true, flicker: 1 });
        g.audio?.play('plasma', this.position);
        g.audio?.play('zap', this.position);
        EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.25 * g.vfx.proximity(this.position, 40) });
      },
      onStrikeUpdate(a, dt) {
        const k = a.t / a.strike;
        this.yaw = a.base + a.side * (k - 0.5) * d.sweep;
        this.vel.multiplyScalar(Math.exp(-8 * dt));
        const from = this.core.getWorldPosition(tmp);
        // il raggio punta verso il basso a 1 m dal suolo a metà distanza e prosegue
        const dir = tmp2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        const groundAt = 14;
        const dropY = (from.y - (this.groundY + 1.0)) / groundAt;
        dir.y = -dropY;
        dir.normalize();
        let len = d.length;
        const hitW = g.collision.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, len, this.rayHit || (this.rayHit = {}));
        if (hitW) len = hitW.dist;
        const to = tmp3.copy(from).addScaledVector(dir, len);
        this.laserBeam?.set(from, to, 0.5 + Math.sin(this.time * 40) * 0.08);
        this.light.intensity = 60;
        if (hitW && Math.random() < 0.7) {
          g.vfx.emit({ pos: to, count: 3, exact: true, speed: [3, 10], life: [0.2, 0.4], size: [0.12, 0.3], color: [3, 0.8, 2.6], gravity: 8, drag: 2 });
          if (Math.random() < 0.08) g.vfx.decal(tmp.set(to.x, this.groundY, to.z), 1.6, 8, 0x220a22);
        }
        // danno a impulsi lungo il raggio
        a.tick -= dt;
        if (a.tick <= 0) {
          const h = g.hero;
          const c = h.chest(tmp);
          tmp.sub(from);
          const proj = clamp(tmp.dot(dir), 0, len);
          const closest = tmp2.copy(from).addScaledVector(dir, proj);
          if (closest.distanceTo(h.chest(tmp)) < 1.3 + (h.def.radius || 0.5) * 0.5) {
            a.tick = d.tick;
            h.takeDamage(d.damage, { knock: dir.clone().setY(0).multiplyScalar(5).setY(2), from: from.clone(), attacker: this, kind: 'beam' });
          }
          g.props.damageRadius(tmp.copy(from).addScaledVector(dir, Math.min(len, 20)), 2.5, 30);
        }
      },
      onEnd() { this.stopLaser(); this.afterAttack(); },
      onCancel(a) { a.ring?.stop(); this.stopLaser(); },
    });
  }

  stopLaser() {
    this.laserBeam?.stop();
    this.laserBeam = null;
    this.light.intensity = 0;
  }

  // ---------------------------------------------------------------- pioggia di meteore (fase 3)
  updateMeteors(dt) {
    const g = this.game;
    const d = this.def.meteor;
    if (this.phaseN >= 3 && this.state !== 'kneel' && this.state !== 'dying' && this.state !== 'roar') {
      this.meteorT -= dt;
      if (this.meteorT <= 0) {
        this.meteorT = d.interval * rand(0.85, 1.15);
        const h = g.hero;
        for (let i = 0; i < d.count; i++) {
          const p = i === 0 ? new THREE.Vector3(h.pos.x, 0, h.pos.z) : new THREE.Vector3(h.pos.x + rand(-14, 14), 0, h.pos.z + rand(-14, 14));
          this.clampToArena(p, 2);
          p.y = g.collision.groundHeight(p.x, p.z, 0.5);
          const delay = i * 0.22;
          this.meteors.push({ pos: p, t: -delay, ring: null, sky: new THREE.Vector3(p.x + rand(-10, 10), p.y + 55, p.z + rand(-10, 10)) });
        }
        EventBus.emit(Events.UI_TOAST, { title: 'Pioggia di meteore!', subtitle: 'Esci dai cerchi rossi' });
      }
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.t += dt;
      if (m.t < 0) continue;
      if (!m.ring) m.ring = g.vfx.ring(tmp.set(m.pos.x, m.pos.y + 0.09, m.pos.z), { color: RED, radius: d.radius, r0: 0.4, duration: d.warn, opacity: 0.95, grow: true });
      const k = m.t / d.warn;
      // il meteorite cade dal cielo seguendo una linea obliqua
      tmp.lerpVectors(m.sky, m.pos, k * k);
      g.vfx.emit({ pos: tmp, count: 2, exact: true, jitter: 0.4, speed: [0, 1], life: [0.1, 0.2], size: [1.2, 2], sizeEnd: 0.4, color: [4, 1.4, 0.5], color2: [1.4, 0.2, 0.6], drag: 0 });
      if (Math.random() < 0.5) g.vfx.emit({ smoke: true, pos: tmp, count: 1, exact: true, speed: [0, 0.5], life: [0.6, 1.2], size: [0.8, 1.4], sizeEnd: 2.5, color: [0.2, 0.15, 0.18], alpha: 0.6, drag: 1 });
      if (k >= 1) {
        g.vfx.explosion(tmp.set(m.pos.x, m.pos.y + 0.8, m.pos.z), 0.75, { floor: m.pos.y });
        EventBus.emit(Events.EXPLOSION, { pos: tmp.clone(), size: 0.8 });
        this.hitRadius(m.pos, d.radius, d.damage, 10, 8);
        g.props.damageRadius(m.pos, d.radius, 80);
        this.meteors.splice(i, 1);
      }
    }
  }

  // Inquadratura cinematica attorno al boss, dal lato dell'eroe: resta nell'arena e non entra nei muri.
  // Prova più angolazioni attorno alla direzione dell'eroe e sceglie la prima con la visuale libera.
  cinematic(away, side, up, duration, look = null) {
    const g = this.game;
    const h = g.hero;
    const base = Math.atan2(h.pos.x - this.position.x, h.pos.z - this.position.z);
    const target = look ? look.clone() : this.aimPoint(new THREE.Vector3());
    const sideAng = Math.atan2(side, away);
    const dist = Math.hypot(away, side);
    const want = new THREE.Vector3();
    const ray = new THREE.Vector3();
    let best = null;
    let bestFree = -1;
    for (const off of [0, 0.6, -0.6, 1.3, -1.3, 2.1, -2.1, Math.PI]) {
      const a = base + sideAng + off;
      want.set(this.position.x + Math.sin(a) * dist, Math.max(this.position.y + up, this.position.y + 2), this.position.z + Math.cos(a) * dist);
      this.clampToArena(want, 3);
      ray.subVectors(want, target);
      const len = ray.length();
      ray.divideScalar(len || 1);
      const hit = g.collision.raycast(target.x, target.y, target.z, ray.x, ray.y, ray.z, len, this.rayHit || (this.rayHit = {}));
      const free = hit ? hit.dist / len : 1;
      if (free > bestFree) { bestFree = free; best = want.clone(); if (hit) best.copy(target).addScaledVector(ray, Math.max(4, hit.dist - 1.2)); }
      if (!hit) break;
    }
    g.cameraRig.startCinematic(best, target, duration);
  }

  // ---------------------------------------------------------------- introduzione cinematografica
  startIntro() {
    const g = this.game;
    this.state = 'intro';
    this.stateT = 0;
    this.invuln = true;
    this.flying = true;
    this.introLanded = false;
    this.dropFrom = this.position.clone();
    this.position.y += 30;
    this.vel.set(0, 0, 0);
    this.model.root.visible = false;
    tmp.copy(this.position).setY(this.position.y + 1);
    g.vfx.portal(tmp, new THREE.Vector3(0, -1, 0), 7, 3.2);
    g.vfx.flash(tmp, 0xb070ff, 80, 60, 1.2);
    g.audio?.play('portal', this.dropFrom);
    EventBus.emit(Events.BOSS_INTRO, { boss: this });
    // inquadratura: dal lato dell'eroe, rivolta verso il punto d'arrivo (poi segue la caduta)
    const ground = this.position.y;
    this.position.y = this.dropFrom.y;
    this.cinematic(22, 6, 6, 5.4, this.dropFrom.clone().setY(this.dropFrom.y + 8));
    this.position.y = ground;
  }

  updateIntro(dt) {
    const g = this.game;
    this.wish.set(0, 0, 0);
    if (g.cameraRig.cinematic) g.cameraRig.cinematic.look.lerp(this.aimPoint(tmp), 1 - Math.exp(-4 * dt));
    if (!this.introLanded && this.stateT > 1.1 && this.flying) {
      this.flying = false; // inizia la caduta
      this.grounded = false;
      this.model.root.visible = true;
      this.vel.set(0, -12, 0);
    }
    if (!this.flying && !this.introLanded && this.stateT > 1.2 && Math.random() < 0.9) {
      g.vfx.emit({ pos: this.aimPoint(tmp), count: 3, exact: true, jitter: 2, speed: [0, 2], life: [0.2, 0.4], size: [0.6, 1.2], color: VOID_A, drag: 1 });
    }
    if (!this.introLanded && !this.flying && this.grounded) {
      this.introLanded = true;
      this.landT = this.stateT;
      const p = tmp.copy(this.position);
      g.vfx.groundImpact(p, 11, { debris: 40, ringColor: new THREE.Color(1.6, 0.4, 1.8), energy: [2.4, 0.7, 3] });
      g.vfx.explosion(tmp2.set(p.x, p.y + 1, p.z), 1.2, { floor: p.y });
      g.vfx.ring(tmp2.set(p.x, p.y + 0.1, p.z), { color: VOID, radius: 22, duration: 1.1, opacity: 0.9 });
      EventBus.emit(Events.CAMERA_SHAKE, { amount: 1 });
      EventBus.emit(Events.EXPLOSION, { pos: p.clone(), size: 1.4 });
      this.pushHero(18, 9);
    }
    if (this.introLanded && this.stateT - this.landT > 0.5 && !this.introRoar) {
      this.introRoar = true;
      this.roarFx();
      EventBus.emit(Events.BOSS_TITLE, { name: this.def.name, title: this.def.title });
    }
    if (this.introLanded && this.stateT - this.landT > 3.0) {
      this.introRoar = false;
      this.invuln = false;
      this.setState('move');
      this.cooldown = 1.0;
      EventBus.emit(Events.BOSS_BAR, { boss: this });
      EventBus.emit(Events.UI_OBJECTIVE, { text: `Sconfiggi ${this.def.name}, ${this.def.title}` });
    }
  }

  roarFx() {
    const g = this.game;
    g.audio?.play('roar', this.position, { big: true, boss: true });
    this.aimPoint(tmp);
    g.vfx.sphere(tmp, { color: new THREE.Color(1.2, 0.4, 2), radius: 14, r0: 2, duration: 0.8, opacity: 0.6 });
    g.vfx.ring(tmp2.set(this.position.x, this.groundY + 0.1, this.position.z), { color: VOID, radius: 18, duration: 0.9, opacity: 0.8 });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.7 });
  }

  // Spinta (senza danni) dell'eroe lontano dal boss
  pushHero(force, up) {
    const h = this.game.hero;
    if (!h || !h.alive) return;
    tmp.subVectors(h.pos, this.position).setY(0);
    const dist = tmp.length();
    if (dist > 20) return;
    if (dist < 0.1) tmp.set(0, 0, 1);
    tmp.normalize().multiplyScalar(force * (1 - dist / 25));
    h.vel.x += tmp.x; h.vel.z += tmp.z;
    if (h.grounded) { h.vel.y = up; h.grounded = false; if (h.mode === 'ground') h.mode = 'air'; }
  }

  // ---------------------------------------------------------------- transizioni di fase
  beginTransition(n) {
    const g = this.game;
    this.interruptAttack();
    this.endSweepTrail();
    this.phaseN = n;
    this.invuln = true;
    this.poiseDmg = 0;
    this.setState('roar');
    this.roarFx();
    this.pushHero(22, 8);
    EventBus.emit(Events.TIME_SLOW, { scale: 0.3, duration: 0.8 });
    EventBus.emit(Events.BOSS_PHASE, { boss: this, phase: n });
    const names = { 2: 'Furia del Vuoto', 3: 'Caos' };
    EventBus.emit(Events.UI_TOAST, { title: `Fase ${n}`, subtitle: names[n] });
    // breve inquadratura sul boss che ruggisce
    this.cinematic(19, 6, 5, 2.2);
  }

  updateRoar(dt) {
    this.wish.set(0, 0, 0);
    this.frictionGround(dt, 6);
    if (this.stateT < 1.2 && Math.random() < 0.6) {
      this.aimPoint(tmp);
      this.game.vfx.emit({ pos: tmp, count: 3, exact: true, jitter: 3, speed: [2, 8], life: [0.3, 0.6], size: [0.2, 0.5], color: this.phaseN >= 3 ? [3, 0.6, 0.2] : VOID_A, drag: 1, up: 2 });
    }
    if (this.phaseN >= 3) this.rageGlow = Math.min(1, this.stateT / 1.2);
    if (this.stateT > 2.0) {
      this.invuln = false;
      this.setState('move');
      this.cooldown = 0.6;
      if (this.phaseN === 2) this.raiseShield();
      if (this.phaseN === 3) {
        this.enraged = true;
        this.meteorT = 2.5;
        EventBus.emit(Events.UI_OBJECTIVE, { text: `${this.def.name} è infuriato: evita le meteore!` });
      }
    }
  }

  raiseShield() {
    const g = this.game;
    this.shielded = true;
    this.shieldT = this.def.shieldMax;
    g.enemies.summon(this.def.minions, this.arena);
    EventBus.emit(Events.UI_OBJECTIVE, { text: 'Sconfiggi i servitori per abbattere lo scudo' });
    g.audio?.play('portal', this.position);
  }

  dropShield() {
    if (!this.shielded) return;
    const g = this.game;
    this.shielded = false;
    this.aimPoint(tmp);
    g.vfx.sphere(tmp, { color: new THREE.Color(1.6, 0.7, 2.6), radius: 7, r0: 4.4, duration: 0.5, opacity: 0.9 });
    g.vfx.emit({ pos: tmp, count: 60, jitter: 3, speed: [6, 16], life: [0.3, 0.8], size: [0.15, 0.35], color: VOID_A, drag: 2 });
    g.audio?.play('explosion', this.position, { size: 0.5 });
    EventBus.emit(Events.UI_TOAST, { title: 'Scudo abbattuto!', subtitle: 'Colpiscilo ora' });
    EventBus.emit(Events.UI_OBJECTIVE, { text: `Sconfiggi ${this.def.name}, ${this.def.title}` });
    this.startStun();
  }

  // ---------------------------------------------------------------- stordimento e sconfitta
  startStun() {
    this.interruptAttack();
    this.endSweepTrail();
    this.poiseDmg = 0;
    this.setState('stun');
    this.game.audio?.play('alienHurt', this.position, { pitch: 0.4 });
    EventBus.emit(Events.UI_TOAST, { title: 'Stordito!', subtitle: 'Danni aumentati' });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.35 });
    this.game.vfx.dustPuff(this.position, 10);
  }

  updateStun(dt) {
    this.wish.set(0, 0, 0);
    this.frictionGround(dt, 6);
    if (Math.random() < 0.3) {
      this.rig.j.head.getWorldPosition(tmp);
      tmp.y += 1.2;
      this.game.vfx.emit({ pos: tmp, count: 1, exact: true, jitter: 1, speed: [0.5, 1.5], life: [0.3, 0.6], size: [0.2, 0.35], color: [2.4, 2.2, 1], drag: 1 });
    }
    if (this.stateT > this.def.stunTime) { this.setState('move'); this.cooldown = 0.4; }
  }

  startKneel() {
    this.interruptAttack();
    this.endSweepTrail();
    this.stopLaser();
    this.setState('kneel');
    this.kneelT = 0;
    for (const m of this.meteors) m.ring?.stop();
    this.meteors.length = 0;
    EventBus.emit(Events.TIME_SLOW, { scale: 0.25, duration: 1.2 });
    EventBus.emit(Events.UI_TOAST, { title: `${this.def.name} crolla!`, subtitle: 'F · Colpo finale' });
    EventBus.emit(Events.UI_OBJECTIVE, { text: 'Avvicinati e premi F per il colpo finale' });
    EventBus.emit(Events.CAMERA_SHAKE, { amount: 0.6 });
    this.game.vfx.groundImpact(tmp.copy(this.position), 5, { debris: 16 });
    this.game.enemies.killMinions?.();
  }

  updateKneel(dt) {
    this.wish.set(0, 0, 0);
    this.frictionGround(dt, 8);
    this.kneelT += dt;
    if (Math.random() < 0.4) {
      this.aimPoint(tmp);
      this.game.vfx.emit({ pos: tmp, count: 1, exact: true, jitter: 1.8, speed: [1, 3], life: [0.3, 0.7], size: [0.2, 0.5], color: VOID_A, drag: 1, up: 2 });
    }
    // se l'eroe non finisce il lavoro, il boss cede da solo
    if (this.kneelT > this.def.kneelTime) this.finalBlow();
  }

  // Colpo finale: rallentatore, esplosioni a catena sul corpo e crollo.
  finalBlow() {
    if (this.state === 'dying') return;
    const g = this.game;
    this.setState('dying');
    this.invuln = true;
    this.dieT = 0;
    EventBus.emit(Events.TIME_SLOW, { scale: 0.35, duration: 1.6 });
    EventBus.emit(Events.BOSS_DEFEATED, { boss: this });
    this.cinematic(20, -9, 5, 3.6);
  }

  updateDying(dt) {
    const g = this.game;
    this.wish.set(0, 0, 0);
    this.frictionGround(dt, 8);
    this.dieT += dt;
    if (Math.random() < 0.35 + this.dieT * 0.2) {
      const j = pick(['chest', 'head', 'uArmL', 'uArmR', 'thighL', 'thighR', 'spine']);
      this.rig.j[j].getWorldPosition(tmp);
      tmp.x += rand(-0.8, 0.8); tmp.y += rand(-0.6, 0.8); tmp.z += rand(-0.8, 0.8);
      g.vfx.energyImpact(tmp, VOID_A, rand(0.7, 1.3));
      if (Math.random() < 0.3) g.audio?.play('explosion', tmp, { size: 0.3 });
    }
    this.model.glowBase.setRGB(2.4 + this.dieT * 2, 0.55 + this.dieT, 2.8 + this.dieT * 2);
    this.light.intensity = 30 + this.dieT * 40;
    if (this.dieT > 2.6) {
      this.aimPoint(tmp);
      g.vfx.explosion(tmp, 2.4, { floor: this.groundY });
      g.vfx.sphere(tmp, { color: new THREE.Color(2, 1.2, 3), radius: 26, r0: 2, duration: 1.2, opacity: 0.8 });
      g.vfx.ring(tmp2.set(this.position.x, this.groundY + 0.1, this.position.z), { color: VOID, radius: 34, duration: 1.4, opacity: 0.9 });
      g.vfx.flash(tmp, 0xe0b0ff, 160, 80, 1);
      EventBus.emit(Events.EXPLOSION, { pos: tmp.clone(), size: 2.5 });
      EventBus.emit(Events.CAMERA_SHAKE, { amount: 1 });
      this.light.intensity = 0;
      this.invuln = false;
      this.die({ damage: 0, finisher: true }, tmp2.set(0, 0, 0));
      EventBus.emit(Events.BOSS_BAR, { boss: null });
    }
  }

  // ---------------------------------------------------------------- aggiornamento comune
  update(dt) {
    if (!this.active) return;
    super.update(dt);
    if (!this.active) return;
    this.updateMeteors(dt);
    if (this.alive) this.clampToArena(this.position, this.radius);
    // scudo: si abbassa quando i servitori sono sconfitti (o allo scadere del tempo)
    if (this.shielded) {
      this.shieldT -= dt;
      if (this.game.enemies.minionsAlive() === 0 || this.shieldT <= 0) this.dropShield();
    }
    this.shieldFade = damp(this.shieldFade, this.shielded ? 1 : 0, 5, dt);
    this.shieldFlash = Math.max(0, (this.shieldFlash || 0) - dt * 4);
    this.shieldMesh.visible = this.shieldFade > 0.01 && this.alive;
    if (this.shieldMesh.visible) {
      this.shieldMesh.position.set(this.position.x, this.position.y + this.height * 0.5, this.position.z);
      this.shieldMat.uniforms.opacity.value = this.shieldFade * (0.75 + this.shieldFlash * 1.2);
      this.shieldMat.uniforms.time.value += dt;
      const pulse = 1 + Math.sin(this.time * 3) * 0.02 + this.shieldFlash * 0.05;
      this.shieldMesh.scale.set(3.6 * pulse, 3.9 * pulse, 3.6 * pulse);
    }
    // bagliore: nucleo pulsante, rosso in furia
    if (this.alive && this.state !== 'dying') {
      const base = this.model.glowBase;
      const k = this.rageGlow;
      base.setRGB(2.4 + (3 - 2.4) * k, 0.55 + (0.45 - 0.55) * k, 2.8 + (0.18 - 2.8) * k);
      if (!this.attack || this.attack.name !== 'coreLaser') this.light.intensity = (8 + Math.sin(this.time * 3) * 4) * (1 + k);
      this.light.color.setRGB(0.7 + 0.3 * k, 0.3 - 0.1 * k, 1 - 0.8 * k);
    }
    if (this.sweepTrail && this.tipPos) this.bladeTip.getWorldPosition(this.tipPos);
  }

  clampToArena(p, margin = 0) {
    const a = this.arena;
    if (!a) return;
    const R = this.game.enemies.arenaRadius - margin;
    const dx = p.x - a.x; const dz = p.z - a.z;
    const d = Math.hypot(dx, dz);
    if (d > R) { p.x = a.x + (dx / d) * R; p.z = a.z + (dz / d) * R; }
  }

  // ---------------------------------------------------------------- animazione
  idle(t) {
    const b = Math.sin(t * 1.2) * 0.05;
    return { ...P.idle, chest: [0.12 + b, 0, 0] };
  }

  animate(dt) {
    const custom = this.customPose();
    if (!custom) { super.animate(dt); return; }
    const a = this.anim;
    a.clear();
    a.lambda = custom[1];
    a.apply(custom[0]);
    if (this.flinchT > 0) a.add({ spine: [-0.15, 0, 0], neck: [0.2, 0, 0] }, this.flinchT / 0.2);
    const body = this.model.body;
    body.rotation.x = damp(body.rotation.x, 0, 7, dt);
    a.update(dt);
  }

  customPose() {
    switch (this.state) {
      case 'intro': return this.introLanded ? [this.stateT - this.landT > 0.4 ? P.roar : P.crouch, 8] : [P.airborne, 6];
      case 'roar': return [this.stateT < 0.3 ? P.crouch : P.roar, 7];
      case 'stun': return [P.kneel, 8];
      case 'kneel': return [P.kneel, 6];
      case 'dying': return [P.roar, 4];
      case 'recoil': return [{ ...P.idle, spine: [-0.4, 0, 0], neck: [0.3, 0, 0], uArmR: [0.4, 0, -1.2] }, 10];
      default: return null;
    }
  }

  attackPose(a, atk) {
    if (!atk) return;
    const wind = atk.phase === 'windup';
    const poses = {
      sweep: [P.sweepWind, P.sweep],
      slam: [P.slamWind, P.slam],
      leap: [P.crouch, P.airborne],
      bladeWave: [P.bladeWind, P.bladeThrow],
      voidOrbs: [P.castUp, P.castThrow],
      coreLaser: [P.laser, P.laser],
    }[atk.name] || [P.idle, P.idle];
    if (atk.name === 'leap' && !wind) {
      a.apply(atk.landed ? P.slam : P.airborne);
      a.lambda = atk.landed ? 16 : 7;
      return;
    }
    a.apply(wind ? poses[0] : poses[1]);
    a.lambda = wind ? 7 : atk.phase === 'strike' ? 22 : 6;
  }

  dispose() {
    super.dispose();
    this.shieldMesh.removeFromParent();
    this.shieldMat.dispose();
  }
}
