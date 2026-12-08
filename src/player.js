import * as THREE from 'three';
import { WORLD_R } from './world.js';
import { mergeNodes, makeUberMaterial } from './merge.js';
import { Ribbon } from './trails.js';

export const FEET = 1.02;      // distanza bacino -> pianta dei piedi
const RADIUS = 0.8;
const HOVER_SPEED = 26;
const BOOST_SPEED = 125;
const WALK_SPEED = 6.5;
const RUN_SPEED = 13;

const JOINTS = ['Pelvis', 'Torso', 'Head', 'Backpack', 'Arm_L', 'Arm_R', 'Forearm_L', 'Forearm_R', 'Hand_L', 'Hand_R',
  'Thigh_L', 'Thigh_R', 'Shin_L', 'Shin_R', 'Boot_L', 'Boot_R', 'Wing_L', 'Wing_R'];
// pulsazione propria di ogni articolazione (rad/s): arti pesanti più lenti, estremità più rapide
const OMEGA = {
  Pelvis: 12, Torso: 11, Head: 13, Backpack: 10, Arm_L: 12, Arm_R: 12, Forearm_L: 14, Forearm_R: 14,
  Hand_L: 17, Hand_R: 17, Thigh_L: 11.5, Thigh_R: 11.5, Shin_L: 13, Shin_R: 13, Boot_L: 15, Boot_R: 15,
  Wing_L: 7, Wing_R: 7,
};
const ZETA = 0.72;              // leggero rimbalzo: movimenti vivi ma controllati
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _wish = new THREE.Vector3();

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

function angDiff(a, b) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// molla smorzata (semi-implicita) su uno scalare
function spring(s, target, omega, zeta, dt) {
  const a = omega * omega * (target - s.x) - 2 * zeta * omega * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
  return s.x;
}

// ---------------------------------------------------------------------------
// Fiamma dei propulsori: cono con shader (nucleo bianco, bordo ciano, tremolio)
// ---------------------------------------------------------------------------

const FLAME_TIME = { value: 0 };
const FLAME_GEO = new THREE.ConeGeometry(0.075, 1, 16, 1, true).rotateX(Math.PI).translate(0, -0.5, 0);
const FLAME_VS = `
varying vec2 vUv;
varying float vFres;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  vFres = abs(dot(n, normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`;
const FLAME_FS = `
uniform float uTime;
uniform float uPower;
uniform float uBoost;
uniform float uSeed;
varying vec2 vUv;
varying float vFres;
void main() {
  float v = vUv.y;
  float body = pow(1.0 - v, 1.5);
  float flick = 0.8 + 0.2 * sin(v * 31.0 - uTime * 43.0 + uSeed + vUv.x * 6.2832);
  float diamonds = 1.0 + uBoost * 0.7 * pow(max(0.0, sin(v * 24.0 - uTime * 3.0)), 8.0);
  float a = body * flick * diamonds * pow(vFres, 1.3) * uPower;
  vec3 core = vec3(1.25, 1.45, 1.6);
  vec3 edge = vec3(0.16, 0.62, 1.35);
  vec3 col = mix(core, edge, smoothstep(0.0, 0.5, v + (1.0 - vFres) * 0.5));
  gl_FragColor = vec4(col * a, 1.0);
}`;

function makeFlame(seed) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: FLAME_VS, fragmentShader: FLAME_FS,
    uniforms: { uTime: FLAME_TIME, uPower: { value: 0 }, uBoost: { value: 0 }, uSeed: { value: seed } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(FLAME_GEO, mat);
  m.renderOrder = 4;
  m.visible = false;
  m.frustumCulled = false;
  return m;
}

export class Player {
  constructor(scene, suit, world, particles, sfx) {
    this.world = world;
    this.particles = particles;
    this.sfx = sfx;
    this.root = new THREE.Group();
    this.model = suit;
    this.root.add(suit);
    scene.add(this.root);

    // una mesh (un draw call) per articolazione, materiale unico con vernice lucida
    this.mat = makeUberMaterial({ clearcoat: true });
    mergeNodes(suit, JOINTS, this.mat, { emissive: { Glow: 1.7 } });

    this.j = {};
    this.rest = {};
    this.sp = {};
    for (const n of JOINTS) {
      this.j[n] = suit.getObjectByName(n);
      this.rest[n] = this.j[n].quaternion.clone();
      this.sp[n] = [{ x: 0, v: 0 }, { x: 0, v: 0 }, { x: 0, v: 0 }];
    }
    this.fx = {};
    for (const n of ['FX_Boot_L', 'FX_Boot_R', 'FX_Palm_L', 'FX_Palm_R', 'FX_Back_L', 'FX_Back_R', 'FX_Chest']) {
      this.fx[n] = suit.getObjectByName(n);
    }
    this.flames = {};
    let seed = 0;
    for (const n of ['FX_Boot_L', 'FX_Boot_R', 'FX_Palm_L', 'FX_Palm_R', 'FX_Back_L', 'FX_Back_R']) {
      const f = makeFlame(seed++ * 1.7);
      this.fx[n].add(f);
      this.flames[n] = f;
    }
    // punte delle ali (vapore) e scie d'energia dagli stivali
    this.tips = ['L', 'R'].map((s) => {
      const o = new THREE.Object3D();
      o.position.set(s === 'R' ? 0.03 : -0.03, -0.42, 0);
      this.j['Wing_' + s].add(o);
      return o;
    });
    this.vapor = [0, 1].map(() => new Ribbon(scene, { count: 44, width: 0.07, color: 0xeef6ff, opacity: 0.55, life: 0.55 }));
    this.energy_trails = [0, 1].map(() => new Ribbon(scene, { count: 30, width: 0.16, color: 0x3fc8ff, opacity: 0.55, life: 0.35, additive: true }));

    this.thrustLight = new THREE.PointLight(0x66e8ff, 0, 7, 2);
    this.thrustLight.position.set(0, -1.0, 0);
    this.root.add(this.thrustLight);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this._prevVel = new THREE.Vector3();
    this.reset(world.spawn);
  }

  reset(spawn) {
    this.pos.copy(spawn).add(_v.set(0, FEET, 0));
    this.vel.set(0, 0, 0);
    this._prevVel.set(0, 0, 0);
    this.mode = 'ground';
    this.boosting = false;
    this.armor = 100;
    this.energy = 100;
    this.missiles = 8;
    this.missileRegen = 0;
    this.yaw = 0;           // guarda verso nord (fuori dalla piattaforma)
    this.pitch = 0;
    this.roll = 0;
    this.bank = 0;
    this.spPitch = { x: 0, v: 0 };
    this.spRoll = { x: 0, v: 0 };
    this.spBank = { x: 0, v: 0 };
    this.spWing = { x: 0, v: 0 };
    this.spBob = { x: 0, v: 0 };
    this.headingRate = 0;
    this.accF = 0; this.accR = 0; this.accU = 0;
    this.walkPhase = 0;
    this.fallTime = 0;
    this.lastHurt = 99;
    this.lastSpend = 99;
    this.aimTimer = 0;
    this.aimW = 0;
    this.aimHand = 'R';
    this.beam = false;
    this.landTimer = 0;
    this.landHard = false;
    this.crouch = 0;        // carica prima del decollo
    this.launch = 0;        // posa di slancio dopo il decollo
    this.dodge = 0;         // avvitamento laterale
    this.dodgeDir = 1;
    this.lastTap = { KeyA: -9, KeyD: -9 };
    this.boostTime = 0;
    this.time = 0;
    this.dead = false;
    this.supersonic = false;
    this.thrust = { boot: 0, palm: 0, back: 0 };
    this.onPad = false;
    this.root.visible = true;
    for (const n in this.sp || {}) for (const s of this.sp[n]) { s.x = 0; s.v = 0; }
    for (const r of [...(this.vapor || []), ...(this.energy_trails || [])]) r.reset();
  }

  get speed() { return this.vel.length(); }
  get airborne() { return this.mode === 'air'; }

  damage(amount, from) {
    if (this.dead) return;
    this.armor -= amount;
    this.lastHurt = 0;
    this.hurtFrom = from ? from.clone() : null;
    if (this.armor <= 0) { this.armor = 0; this.dead = true; }
  }

  spend(amount) {
    if (this.energy < amount) return false;
    this.energy -= amount;
    this.lastSpend = 0;
    return true;
  }

  palmWorld(side, out) { return this.fx['FX_Palm_' + side].getWorldPosition(out); }
  chestWorld(out) { return this.fx.FX_Chest.getWorldPosition(out); }

  update(dt, input, rig, game) {
    this.time += dt;
    this.lastHurt += dt;
    this.lastSpend += dt;
    this.aimTimer = Math.max(0, this.aimTimer - dt);
    this.landTimer = Math.max(0, this.landTimer - dt);
    this.launch = Math.max(0, this.launch - dt);
    this.dodge = Math.max(0, this.dodge - dt);
    const k = (c) => input.down(c);
    const f = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
    const r = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
    const u = (k('Space') ? 1 : 0) - (k('KeyC') || k('ControlLeft') || k('ControlRight') ? 1 : 0);
    const wantBoost = k('ShiftLeft') || k('ShiftRight');

    const cy = rig.yaw;
    const fwdH = _v.set(-Math.sin(cy), 0, -Math.cos(cy));
    const rightH = _v2.set(Math.cos(cy), 0, -Math.sin(cy));
    const look = rig.forward;
    const vel = this.vel;
    this._prevVel.copy(vel);

    const wasBoosting = this.boosting;
    this.boosting = false;
    if (this.mode === 'ground') {
      const wish = _wish.set(0, 0, 0).addScaledVector(fwdH, f).addScaledVector(rightH, r);
      if (wish.lengthSq() > 1) wish.normalize();
      const sp = (wantBoost ? RUN_SPEED : WALK_SPEED) * (this.crouch > 0 || this.landTimer > 0.3 ? 0.1 : 1);
      const a = damp(10, dt);
      vel.x += (wish.x * sp - vel.x) * a;
      vel.z += (wish.z * sp - vel.z) * a;
      vel.y -= 30 * dt;
      if (this.crouch > 0) {
        // carica sulle gambe, poi spinta verso l'alto
        this.crouch -= dt;
        if (this.crouch <= 0) {
          this.crouch = 0;
          this.mode = 'air';
          this.launch = 0.55;
          vel.y = 17;
          this.particles.dust(_n.copy(this.pos).setY(this.pos.y - FEET + 0.2), 40, 11);
          this.particles.ring(_n.copy(this.pos).setY(this.pos.y - FEET + 0.15), UP, [0.9, 1.8, 2.4], 40, 9);
          game.rig && (game.rig.shake = Math.min(1, game.rig.shake + 0.15));
          game.message('PROPULSORI ATTIVI');
        }
      } else if (input.hit('Space') && this.landTimer < 0.25) {
        this.crouch = 0.17;
      }
    } else {
      // doppio tocco A/D: schivata con avvitamento
      for (const key of ['KeyA', 'KeyD']) {
        if (input.hit(key)) {
          if (this.time - this.lastTap[key] < 0.28 && this.dodge <= 0 && this.energy >= 10) {
            this.spend(10);
            this.dodge = 0.55;
            this.dodgeDir = key === 'KeyD' ? 1 : -1;
            vel.addScaledVector(rightH, this.dodgeDir * 30);
            this.sfx.missile?.();
            this.lastTap[key] = -9;
          } else this.lastTap[key] = this.time;
        }
      }
      const canBoost = wantBoost && this.energy > 2;
      if (canBoost) {
        this.boosting = true;
        this.energy = Math.max(0, this.energy - 9 * dt);
        this.lastSpend = 0;
        const dir = _n.copy(look).addScaledVector(rightH, r * 0.25);
        if (f < 0) dir.multiplyScalar(0.25);
        dir.normalize();
        // partenza a strappo nei primi istanti del boost
        const kick = this.boostTime < 0.35 ? 2.6 : 1.25;
        const a = damp(kick, dt);
        vel.x += (dir.x * BOOST_SPEED - vel.x) * a;
        vel.y += (dir.y * BOOST_SPEED + u * 20 - vel.y) * a;
        vel.z += (dir.z * BOOST_SPEED - vel.z) * a;
        if (!wasBoosting) {
          this.boostTime = 0;
          this.particles.ring(this.pos, _v3.copy(dir), [0.8, 1.9, 2.6], 48, 14);
          if (game.rig) game.rig.kick = 1;
        }
        this.boostTime += dt;
      } else {
        this.boostTime = 0;
        const wish = _wish.set(0, 0, 0).addScaledVector(fwdH, f).addScaledVector(rightH, r).addScaledVector(UP, u);
        if (wish.lengthSq() > 1) wish.normalize();
        const rate = this.speed > 35 ? 0.9 : 2.4;
        const a = damp(rate, dt);
        vel.addScaledVector(_n.copy(wish).multiplyScalar(HOVER_SPEED).sub(vel), a);
      }
    }

    // integrazione con sotto-passi e collisioni
    const travel = vel.length() * dt;
    const steps = Math.min(8, Math.max(1, Math.ceil(travel / 0.6)));
    const sdt = dt / steps;
    let impact = 0;
    for (let s = 0; s < steps; s++) {
      this.pos.addScaledVector(vel, sdt);
      if (this.world.collideSphere(this.pos, RADIUS, _n)) {
        const vn = vel.dot(_n);
        if (vn < 0) {
          impact = Math.max(impact, -vn);
          vel.addScaledVector(_n, -vn * 1.15);
        }
      }
    }
    if (impact > 38) {
      const dmg = (impact - 38) * 0.5;
      this.damage(dmg);
      if (game.rig) game.rig.shake = Math.min(1, game.rig.shake + impact / 90);
      this.particles.sparks(this.pos, _n, [3, 2.5, 1.5], 30, 18);
      this.sfx.hurt();
      game.message('IMPATTO!', `-${Math.round(dmg)} armatura`);
    }

    // pavimento: terreno, mare, tetti
    const floor = this.world.floorAt(this.pos.x, this.pos.y - FEET, this.pos.z);
    const onWater = this.world.lastFloorWater;
    const feetY = this.pos.y - FEET;
    if (this.mode === 'ground') {
      if (feetY > floor + 0.35) {
        this.fallTime += dt;
        if (this.fallTime > 0.65) {
          this.mode = 'air';
          game.message('STABILIZZATORI AUTOMATICI');
        }
      } else {
        this.fallTime = 0;
      }
      if (feetY <= floor) { this.pos.y = floor + FEET; if (vel.y < 0) vel.y = 0; }
    } else if (feetY <= floor) {
      this.pos.y = floor + FEET;
      const hs = Math.hypot(vel.x, vel.z);
      const down = -vel.y;
      if (onWater) {
        if (vel.y < 0) vel.y = 0;
        if (hs > 8 && Math.random() < 0.6) this.particles.smokePuff(_n.copy(this.pos).setY(floor + 0.3), 1.2, 0.9, 0.95);
      } else if (hs < 20 && this.launch <= 0 && (u < 0 || down > 2 || this.speed < 6)) {
        this.mode = 'ground';
        this.fallTime = 0;
        if (down > 16) {
          this.landTimer = 0.95;
          this.landHard = true;
          if (game.rig) { game.rig.shake = Math.min(1, game.rig.shake + 0.5); game.rig.dip = 1; }
          this.particles.dust(_n.copy(this.pos).setY(floor + 0.2), 70, 17);
          this.particles.ring(_n.copy(this.pos).setY(floor + 0.15), UP, [1.2, 1.4, 1.5], 56, 16);
          this.sfx.boom();
        } else {
          this.landTimer = 0.4;
          this.landHard = false;
          if (game.rig) game.rig.dip = 0.35;
          this.particles.dust(_n.copy(this.pos).setY(floor + 0.2), 20, 6);
        }
        vel.y = 0;
      } else {
        if (vel.y < 0) vel.y = 0;
        if (hs > 25 && Math.random() < 0.5) this.particles.dust(_n.copy(this.pos).setY(floor + 0.2), 3, 6);
      }
    }

    // limiti del mondo
    const rr = Math.hypot(this.pos.x, this.pos.z);
    if (rr > WORLD_R) {
      this.pos.x *= WORLD_R / rr;
      this.pos.z *= WORLD_R / rr;
      vel.x *= 0.5; vel.z *= 0.5;
      game.message('LIMITE OPERATIVO', 'rientra verso la città');
    }
    if (this.pos.y > 2400) { this.pos.y = 2400; vel.y = Math.min(vel.y, 0); }

    // bang sonico
    const sp = this.speed;
    if (!this.supersonic && sp > 105) {
      this.supersonic = true;
      this.particles.ring(this.pos, _n.copy(vel).normalize(), [1.5, 2.2, 2.6], 64, 30);
      this.sfx.boom();
      if (game.rig) game.rig.shake = Math.min(1, game.rig.shake + 0.3);
    } else if (sp < 90) this.supersonic = false;

    // energia e armatura
    if (this.lastSpend > 0.6) this.energy = Math.min(100, this.energy + 14 * dt);
    if (this.lastHurt > 5 && !this.dead) this.armor = Math.min(100, this.armor + 2.5 * dt);
    this.missileRegen += dt;
    if (this.missiles < 8 && this.missileRegen > 2.5) { this.missiles++; this.missileRegen = 0; }
    if (this.missiles >= 8) this.missileRegen = 0;

    // accelerazione nel riferimento del corpo (per inclinazioni e moto secondario)
    if (dt > 0) {
      const ax = (vel.x - this._prevVel.x) / dt, ay = (vel.y - this._prevVel.y) / dt, az = (vel.z - this._prevVel.z) / dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const a = damp(8, dt);
      this.accF += (clamp(ax * fx + az * fz, -80, 80) - this.accF) * a;
      this.accR += (clamp(ax * -fz + az * fx, -80, 80) - this.accR) * a;
      this.accU += (clamp(ay, -80, 80) - this.accU) * a;
    }

    this._orient(dt, rig);
    this._animate(dt, rig, f, r, u);
    this._thrusters(dt, f, u, rig);
  }

  _orient(dt, rig) {
    const v = this.vel;
    const sp = this.speed;
    let tYaw = this.yaw, tPitch = 0, tRoll = 0, tBank = 0;
    const aiming = this.aimTimer > 0 || this.beam;
    const flying = this.boosting && sp > 30;
    if (this.mode === 'ground') {
      const hs = Math.hypot(v.x, v.z);
      if (aiming) tYaw = rig.yaw;
      else if (hs > 0.6) tYaw = Math.atan2(-v.x, -v.z);
      tPitch = clamp(-this.accF * 0.004, -0.12, 0.12);
    } else if (flying) {
      tYaw = Math.atan2(-v.x, -v.z);
      const elev = Math.asin(clamp(v.y / sp, -1, 1));
      tPitch = -Math.PI / 2 + elev * 0.92;
      // virata: inclinazione sull'asse di volo proporzionale alla velocità di virata
      const hr = angDiff(this.yaw, tYaw) / Math.max(dt, 1e-3);
      this.headingRate += (clamp(hr, -4, 4) - this.headingRate) * damp(6, dt);
      tBank = clamp(-this.headingRate * 0.55, -1.25, 1.25);
      if (aiming) tPitch = Math.max(tPitch, -0.9);
    } else {
      tYaw = rig.yaw;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const lf = v.x * fx + v.z * fz;
      const lr = v.x * -fz + v.z * fx;
      tPitch = clamp(-lf * 0.018 - this.accF * 0.01, -0.6, 0.42);
      tRoll = clamp(-lr * 0.022 - this.accR * 0.012, -0.6, 0.6);
      this.headingRate *= 1 - damp(4, dt);
    }
    // schivata: avvitamento completo in volo veloce, scarto inclinato in hover
    if (this.dodge > 0) {
      const p = 1 - this.dodge / 0.55;
      const e = p * p * (3 - 2 * p);
      if (flying) tBank += this.dodgeDir * e * Math.PI * 2;
      else tRoll += -this.dodgeDir * Math.sin(p * Math.PI) * 0.95;
    }
    const rate = flying ? 4 : 7;
    this.yaw += angDiff(this.yaw, tYaw) * damp(rate, dt);
    this.pitch = spring(this.spPitch, tPitch, flying ? 6.5 : 7.5, 0.9, dt);
    this.roll = spring(this.spRoll, tRoll, 7, 0.75, dt);
    this.bank = this.dodge > 0 ? (this.spBank.v = 0, this.spBank.x = tBank) : spring(this.spBank, tBank, 6, 0.8, dt);
    if (this.dodge <= 0 && Math.abs(this.bank) > Math.PI) {
      // dopo un avvitamento riporta l'angolo nell'intervallo
      this.spBank.x -= Math.sign(this.bank) * Math.PI * 2;
      this.bank = this.spBank.x;
    }
    this.root.position.copy(this.pos);
    _q.setFromAxisAngle(AX_Y, this.yaw);
    _q2.setFromAxisAngle(AX_X, this.pitch); _q.multiply(_q2);
    _q2.setFromAxisAngle(AX_Y, this.bank); _q.multiply(_q2);
    _q2.setFromAxisAngle(AX_Z, this.roll); _q.multiply(_q2);
    this.root.quaternion.copy(_q);
  }

  _animate(dt, rig, f, r, u) {
    const P = this._P || (this._P = Object.fromEntries(JOINTS.map((n) => [n, [0, 0, 0]])));
    for (const n of JOINTS) { const p = P[n]; p[0] = p[1] = p[2] = 0; }
    const set = (n, x = 0, y = 0, z = 0) => { const p = P[n]; p[0] = x; p[1] = y; p[2] = z; };
    const add = (n, x = 0, y = 0, z = 0) => { const p = P[n]; p[0] += x; p[1] += y; p[2] += z; };
    const t = this.time;
    let bob = 0, sway = 0, wing = 0;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const sp = this.speed;
    const flying = this.boosting && sp > 30;

    // sguardo: la testa segue la camera (entro limiti naturali)
    const lookYaw = clamp(angDiff(this.yaw, rig.yaw), -0.75, 0.75);
    const lookPitch = clamp((rig.pitch ?? 0) * 0.55, -0.45, 0.4);

    if (this.mode === 'ground') {
      if (this.crouch > 0) {
        // carica prima del salto
        set('Pelvis', 0, 0, 0);
        set('Torso', -0.42); set('Head', 0.38);
        set('Thigh_R', 1.05, 0, 0.08); set('Thigh_L', 1.0, 0, -0.08);
        set('Shin_R', -1.75); set('Shin_L', -1.7);
        set('Boot_R', 0.72); set('Boot_L', 0.7);
        set('Arm_R', -0.55, 0, 0.3); set('Arm_L', -0.55, 0, -0.3);
        set('Forearm_R', 0.35); set('Forearm_L', 0.35); set('Hand_R', 1.0); set('Hand_L', 1.0);
        bob = -0.38;
      } else if (this.landTimer > 0 && this.landHard && this.landTimer > 0.3) {
        // atterraggio da supereroe: un ginocchio a terra, pugno sul suolo
        set('Torso', -0.5, 0.15); set('Head', 0.45, -0.1);
        set('Thigh_R', 1.55, 0, 0.12); set('Shin_R', -1.65); set('Boot_R', 0.15);
        set('Thigh_L', -0.12, 0, -0.18); set('Shin_L', -2.0); set('Boot_L', 0.55);
        set('Arm_R', 0.9, 0, 0.25); set('Forearm_R', 0.15); set('Hand_R', -0.3);
        set('Arm_L', -0.45, 0, -0.75); set('Forearm_L', 0.5); set('Hand_L', 0.3);
        bob = -0.52;
      } else if (this.landTimer > 0 && !this.landHard) {
        // atterraggio morbido: ammortizza sulle ginocchia
        const w = Math.sin((this.landTimer / 0.4) * Math.PI);
        set('Torso', -0.25 * w); set('Head', 0.15 * w);
        set('Thigh_R', 0.55 * w, 0, 0.05); set('Thigh_L', 0.5 * w, 0, -0.05);
        set('Shin_R', -1.0 * w); set('Shin_L', -0.95 * w); set('Boot_R', 0.45 * w); set('Boot_L', 0.45 * w);
        set('Arm_R', 0.1, 0, 0.35 * w + 0.1); set('Arm_L', 0.1, 0, -0.35 * w - 0.1);
        set('Forearm_R', 0.3); set('Forearm_L', 0.3);
        bob = -0.16 * w;
      } else if (hs > 0.5) {
        // camminata / corsa con controrotazione di bacino e spalle
        const run = smooth(WALK_SPEED, RUN_SPEED * 0.9, hs);
        const amp = Math.min(1, hs / WALK_SPEED);
        this.walkPhase += dt * hs * (1.25 - 0.3 * run);
        const ph = this.walkPhase;
        const s = Math.sin(ph), c = Math.cos(ph);
        const stride = (0.5 + 0.32 * run) * amp;
        set('Pelvis', 0, 0.12 * amp * s, 0.04 * amp * c);
        set('Thigh_R', stride * s, 0, 0.03); set('Thigh_L', -stride * s, 0, -0.03);
        set('Shin_R', -amp * (0.12 + (0.85 + 0.75 * run) * Math.max(0, c)));
        set('Shin_L', -amp * (0.12 + (0.85 + 0.75 * run) * Math.max(0, -c)));
        set('Boot_R', amp * (s > 0 ? 0.22 * s : 0.42 * s)); set('Boot_L', amp * (-s > 0 ? -0.22 * s : -0.42 * s));
        const swing = (0.42 + 0.48 * run) * amp;
        set('Arm_R', -swing * s, 0, 0.1 + 0.06 * run); set('Arm_L', swing * s, 0, -0.1 - 0.06 * run);
        set('Forearm_R', 0.28 + 1.0 * run * amp + 0.18 * amp * Math.max(0, -s));
        set('Forearm_L', 0.28 + 1.0 * run * amp + 0.18 * amp * Math.max(0, s));
        set('Hand_R', 0.1); set('Hand_L', 0.1);
        set('Torso', -(0.05 + 0.24 * run), -0.22 * amp * s, -0.035 * amp * c);
        set('Head', 0.05 + 0.2 * run + lookPitch * 0.5, 0.1 * amp * s + lookYaw * 0.5);
        bob = (0.03 + 0.05 * run) * amp * (Math.abs(c) - 0.6);
      } else {
        // riposo: respiro, peso che si sposta da una gamba all'altra, sguardo libero
        const br = Math.sin(t * 1.6);
        const ws = Math.sin(t * 0.42);
        set('Pelvis', 0, 0.04 * ws, 0.035 * ws);
        set('Torso', 0.025 * br, -0.03 * ws, -0.04 * ws);
        set('Head', 0.03 * br + lookPitch, lookYaw);
        set('Arm_R', 0.04, 0, 0.13 + 0.015 * br); set('Arm_L', 0.04, 0, -0.13 - 0.015 * br);
        set('Forearm_R', 0.2); set('Forearm_L', 0.2);
        set('Hand_R', 0.12, 0.2); set('Hand_L', 0.12, -0.2);
        set('Thigh_R', 0.03, 0, 0.05 - 0.035 * ws); set('Thigh_L', 0.03, 0, -0.05 - 0.035 * ws);
        set('Shin_R', -0.05 - 0.06 * Math.max(0, ws)); set('Shin_L', -0.05 - 0.06 * Math.max(0, -ws));
        set('Boot_R', 0.03); set('Boot_L', 0.03);
        bob = 0.008 * br - 0.012 * Math.abs(ws);
        sway = 0.025 * ws;
      }
    } else if (flying) {
      // volo da supereroe: corpo orizzontale, braccia lungo i fianchi, piedi a punta
      const fast = smooth(95, 120, sp);
      const flutter = Math.sin(t * 23) * 0.025 * smooth(60, 120, sp);
      set('Torso', 0.12); set('Head', 1.05 - lookPitch * 0.4, lookYaw * 0.5 + this.headingRate * 0.12);
      set('Arm_R', -0.1, 0, 0.17); set('Arm_L', -0.1, 0, -0.17);
      set('Forearm_R', 0.06); set('Forearm_L', 0.06);
      set('Hand_R', 0.3, 0, 0.1); set('Hand_L', 0.3, 0, -0.1);
      // oltre la velocità del suono: pugno destro in avanti
      add('Arm_R', 3.05 * fast, 0, -0.1 * fast); add('Forearm_R', -0.06 * fast); add('Hand_R', -0.3 * fast);
      const bankLeg = clamp(this.bank, -1, 1) * 0.08;
      set('Thigh_R', -0.04 + flutter, 0, 0.035 + bankLeg); set('Thigh_L', -0.04 - flutter, 0, -0.035 + bankLeg);
      set('Shin_R', -0.08); set('Shin_L', -0.12);
      set('Boot_R', -0.72); set('Boot_L', -0.72);
      // accelerazione: le gambe vengono "trascinate" indietro
      add('Thigh_R', clamp(-this.accF * 0.004, -0.2, 0.2)); add('Thigh_L', clamp(-this.accF * 0.004, -0.2, 0.2));
      wing = 1;
    } else {
      // hover: palmi verso il basso, gambe sciolte, piccole correzioni continue
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const lf = (this.vel.x * fx + this.vel.z * fz) / HOVER_SPEED;
      const lr = (this.vel.x * -fz + this.vel.z * fx) / HOVER_SPEED;
      const vy = clamp(this.vel.y / 12, -1, 1);
      const n1 = Math.sin(t * 1.3) * 0.5 + Math.sin(t * 2.1 + 1) * 0.5;
      const n2 = Math.sin(t * 1.7 + 2) * 0.5 + Math.sin(t * 0.9) * 0.5;
      set('Torso', -0.04 - lf * 0.06, 0, -lr * 0.05);
      set('Head', 0.08 + lookPitch - this.pitch * 0.5, lookYaw * 0.8);
      const armOut = 0.34 - 0.08 * vy + 0.04 * n1;
      set('Arm_R', -0.14 - lf * 0.45, 0, armOut + lr * 0.1); set('Arm_L', -0.14 - lf * 0.45, 0, -armOut + lr * 0.1);
      set('Forearm_R', 0.16 + 0.05 * n2); set('Forearm_L', 0.16 - 0.05 * n2);
      set('Hand_R', 1.35 - lf * 0.7, 0, 0.1); set('Hand_L', 1.35 - lf * 0.7, 0, -0.1);
      const trail = clamp(lf, -0.6, 1) * 0.45 + clamp(this.accF * 0.006, -0.25, 0.25);
      set('Thigh_R', 0.16 - trail + n1 * 0.05 - vy * 0.08, 0, 0.06 + lr * 0.05);
      set('Thigh_L', 0.07 - trail + n2 * 0.05 - vy * 0.08, 0, -0.06 + lr * 0.05);
      set('Shin_R', -0.42 + trail * 0.4 + vy * 0.15); set('Shin_L', -0.24 + trail * 0.3 + vy * 0.12);
      set('Boot_R', -0.42); set('Boot_L', -0.48);
      if (this.launch > 0) {
        // slancio del decollo: corpo dritto, braccia tese verso il basso
        const w = this.launch / 0.55;
        set('Torso', 0.05 * w); set('Head', 0.25 * w);
        set('Arm_R', -0.08, 0, 0.16); set('Arm_L', -0.08, 0, -0.16);
        set('Hand_R', 1.45); set('Hand_L', 1.45);
        set('Thigh_R', -0.06, 0, 0.02); set('Thigh_L', -0.06, 0, -0.02);
        set('Shin_R', -0.05); set('Shin_L', -0.05); set('Boot_R', -0.75); set('Boot_L', -0.75);
      }
      if (this.dodge > 0) {
        add('Arm_R', -0.3, 0, -0.2); add('Arm_L', -0.3, 0, 0.2);
        add('Thigh_R', -0.1); add('Thigh_L', -0.1);
      }
      bob = Math.sin(t * 2.2) * 0.06;
      wing = 0.35 + clamp(lf, 0, 1) * 0.3;
    }

    if (this.beam) {
      set('Arm_R', -0.45, 0, 0.65); set('Arm_L', -0.45, 0, -0.65);
      set('Forearm_R', 0.4); set('Forearm_L', 0.4);
      set('Hand_R', 0.6); set('Hand_L', 0.6);
      add('Torso', -0.12);
    }
    // ali: chiuse a terra, socchiuse in hover, spiegate in volo veloce
    const w = spring(this.spWing, wing, 6, 0.6, dt);
    set('Wing_R', 0.25 * w, 0, 1.05 * w); set('Wing_L', 0.25 * w, 0, -1.05 * w);

    // molle per articolazione: le pose si fondono con inerzia e un piccolo rimbalzo
    const step = Math.min(dt, 1 / 30);
    for (const n of JOINTS) {
      const p = P[n], s = this.sp[n], om = OMEGA[n];
      let tLeft = dt;
      while (tLeft > 1e-6) {
        const h = Math.min(step, tLeft);
        spring(s[0], p[0], om, ZETA, h); spring(s[1], p[1], om, ZETA, h); spring(s[2], p[2], om, ZETA, h);
        tLeft -= h;
      }
      _q.setFromEuler(_e.set(s[0].x, s[1].x, s[2].x));
      _q.premultiply(this.rest[n]);
      this.j[n].quaternion.copy(_q);
    }

    // braccio che mira: punta il palmo verso il bersaglio (fusione morbida)
    const aiming = this.aimTimer > 0 && !this.beam && rig.aimPoint;
    this.aimW += ((aiming ? 1 : 0) - this.aimW) * damp(aiming ? 26 : 7, dt);
    if (this.aimW > 0.01 && rig.aimPoint) {
      const side = this.aimHand;
      const arm = this.j['Arm_' + side];
      arm.parent.updateWorldMatrix(true, false);
      const shoulder = arm.getWorldPosition(_v3);
      const dir = _n.copy(rig.aimPoint).sub(shoulder).normalize();
      arm.parent.getWorldQuaternion(_q2).invert();
      dir.applyQuaternion(_q2);
      _q.setFromUnitVectors(DOWN, dir);
      arm.quaternion.slerp(_q, this.aimW);
      this.j['Forearm_' + side].quaternion.slerp(this.rest['Forearm_' + side], this.aimW);
      _q.setFromEuler(_e.set(1.5, 0, 0)).premultiply(this.rest['Hand_' + side]);
      this.j['Hand_' + side].quaternion.slerp(_q, this.aimW);
    }
    this.model.position.y = spring(this.spBob, bob, 14, 0.8, dt);
    this.model.position.x = sway;
  }

  _thrusters(dt, f, u, rig) {
    FLAME_TIME.value = this.time;
    let boot = 0, palm = 0, back = 0;
    if (this.mode === 'air') {
      if (this.boosting) { boot = 1; palm = 0.45; back = 1; }
      else { boot = 0.5 + Math.max(0, u) * 0.4 + Math.min(0.3, this.speed / 60); palm = 0.4; back = 0.12 + Math.max(0, f) * 0.35; }
      if (this.launch > 0) { boot = 1.15; palm = 0.8; }
      if (this.dodge > 0) { back = 1; palm = 0.9; }
    } else if (this.crouch > 0) {
      boot = 0.35 * (1 - this.crouch / 0.17);
    }
    const th = this.thrust;
    const a = damp(10, dt);
    th.boot += (boot - th.boot) * a;
    th.palm += (palm - th.palm) * a;
    th.back += (back - th.back) * a;
    const boostK = this.boosting ? smooth(40, 110, this.speed) : 0;
    const setF = (name, v, scale) => {
      const fl = this.flames[name];
      fl.visible = v > 0.03;
      if (!fl.visible) return;
      const L = (0.22 + v * 1.2 + boostK * 0.6) * (0.92 + Math.sin(this.time * 37 + scale) * 0.08);
      const W = (0.55 + 0.55 * v) * scale;
      fl.scale.set(W, L * scale, W);
      fl.material.uniforms.uPower.value = 0.45 + 0.75 * v;
      fl.material.uniforms.uBoost.value = boostK;
    };
    setF('FX_Boot_L', th.boot, 1); setF('FX_Boot_R', th.boot, 1);
    const aimingL = this.aimW > 0.3 && this.aimHand === 'L';
    const aimingR = this.aimW > 0.3 && this.aimHand === 'R';
    setF('FX_Palm_L', this.beam || aimingL ? 0 : th.palm, 0.85);
    setF('FX_Palm_R', this.beam || aimingR ? 0 : th.palm, 0.85);
    setF('FX_Back_L', th.back, 1.45); setF('FX_Back_R', th.back, 1.45);
    this.thrustLight.intensity = 1 + th.boot * 4;
    this.thrustLight.visible = th.boot > 0.03;
    // le linee luminose dell'armatura pulsano con l'energia e si accendono in boost
    this.mat.userData.glow.value = (0.75 + 0.25 * this.energy / 100) * (1 + 0.35 * boostK) *
      (this.lastHurt < 0.15 ? 0.3 : 1) * (0.94 + 0.06 * Math.sin(this.time * 3.1));

    // scie: vapore dalle ali e nastri d'energia dagli stivali
    const cam = rig.camPos || rig.camera?.position;
    if (cam) {
      const fast = this.boosting && this.speed > 45;
      const vapor = smooth(45, 115, this.speed) * (fast ? 1 : 0);
      for (let i = 0; i < 2; i++) {
        this.tips[i].getWorldPosition(_v3);
        this.vapor[i].update(dt, _v3, fast, cam, vapor);
        this.fx[i ? 'FX_Boot_R' : 'FX_Boot_L'].getWorldPosition(_v3);
        this.energy_trails[i].update(dt, _v3, this.mode === 'air' && (this.boosting || this.launch > 0) && this.root.visible, cam, 0.5 + 0.5 * boostK);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Camera in terza persona sopra la spalla: inseguimento morbido, rollio in virata,
// colpo di FOV all'avvio del boost, tremolio fluido (non casuale per frame).
// ---------------------------------------------------------------------------

export class CameraRig {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.yaw = 0;
    this.pitch = -0.12;
    this.dist = 6.5;
    this.targetDist = 6.5;
    this.shake = 0;
    this.kick = 0;
    this.dip = 0;
    this.camRoll = 0;
    this.forward = new THREE.Vector3(0, 0, -1);
    this.right = new THREE.Vector3(1, 0, 0);
    this.aimPoint = new THREE.Vector3();
    this.camPos = camera.position;
    this.pivot = new THREE.Vector3();
    this.pivotInit = false;
    this.lift = 0.95;
    this.sens = 0.0022;
    this.invertY = false;
    this.baseFov = 70;
    this.t = 0;
  }

  // 1) rotazione dalla visuale (prima dell'aggiornamento del giocatore)
  look(dt, input) {
    const m = input.mouse;
    this.yaw -= m.dx * this.sens;
    this.pitch -= m.dy * this.sens * (this.invertY ? -1 : 1);
    const kx = (input.down('ArrowLeft') ? 1 : 0) - (input.down('ArrowRight') ? 1 : 0);
    const ky = (input.down('ArrowUp') ? 1 : 0) - (input.down('ArrowDown') ? 1 : 0);
    this.yaw += kx * 2.0 * dt;
    this.pitch += ky * 1.4 * dt;
    this.pitch = clamp(this.pitch, -1.4, 1.35);
    if (m.wheel) this.targetDist = clamp(this.targetDist + m.wheel * 0.8, 3.5, 18);
    const cp = Math.cos(this.pitch);
    this.forward.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  // 2) posizione della camera (dopo l'aggiornamento del giocatore: niente scatti)
  follow(dt, player) {
    this.t += dt;
    const wantDist = this.targetDist * (player.boosting ? 1.12 : 1) + Math.min(2.5, player.speed / 50);
    this.dist += (wantDist - this.dist) * damp(3, dt);

    // perno che insegue il giocatore: segue la velocità e assorbe le accelerazioni
    // in volo veloce il perno sale: l'armatura scende nel terzo inferiore e non copre il mirino
    const fast = player.mode === 'air' ? clamp(player.speed / 60, 0, 1) : 0;
    this.lift += (0.95 + 0.85 * fast - this.lift) * damp(2.5, dt);
    const target = _v.copy(player.pos).add(_n.set(0, this.lift, 0)).addScaledVector(this.right, 0.8);
    if (!this.pivotInit || this.pivot.distanceToSquared(target) > 400) { this.pivot.copy(target); this.pivotInit = true; }
    this.pivot.addScaledVector(player.vel, dt);
    this.pivot.lerp(target, damp(player.boosting ? 7 : 11, dt));
    this.dip = Math.max(0, this.dip - dt * 2.2);
    const pivot = _v2.copy(this.pivot);
    pivot.y -= Math.sin(Math.min(1, this.dip) * Math.PI) * 0.35;

    const back = _v3.copy(this.forward).negate();
    const hit = this.world.raycast(pivot, back, this.dist + 0.5, null);
    const d = Math.min(this.dist, hit - 0.5);
    const cam = this.camera;
    cam.position.copy(pivot).addScaledVector(back, Math.max(0.6, d));
    const floor = this.world.floorAt(cam.position.x, cam.position.y, cam.position.z);
    if (cam.position.y < floor + 0.4) cam.position.y = floor + 0.4;

    // tremolio: somma di sinusoidi (fluido) + vibrazione supersonica
    const rumble = player.supersonic ? 0.05 : player.boosting ? 0.02 : 0;
    const s = this.shake * this.shake * 0.5 + rumble;
    if (s > 0) {
      const t = this.t;
      cam.position.x += (Math.sin(t * 37.1) + Math.sin(t * 23.7 + 1.3)) * 0.5 * s;
      cam.position.y += (Math.sin(t * 41.3 + 2.1) + Math.sin(t * 19.9)) * 0.5 * s;
      cam.position.z += (Math.sin(t * 29.3 + 0.7) + Math.sin(t * 33.1 + 2.9)) * 0.5 * s;
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);

    const tRoll = player.boosting ? -clamp(player.bank, -1.2, 1.2) * 0.16 : -player.roll * 0.08;
    this.camRoll += (tRoll - this.camRoll) * damp(3, dt);
    cam.quaternion.setFromEuler(_e.set(this.pitch, this.yaw, this.camRoll, 'YXZ'));
    this.kick = Math.max(0, this.kick - dt * 1.8);
    const fov = this.baseFov + (player.boosting ? 8 : 0) + Math.min(6, player.speed / 25) + Math.sin(Math.min(1, this.kick) * Math.PI) * 8;
    cam.fov += (fov - cam.fov) * damp(4, dt);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  update(dt, player, input) {
    this.look(dt, input);
    this.follow(dt, player);
  }
}
