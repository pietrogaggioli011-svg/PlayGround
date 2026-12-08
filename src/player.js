import * as THREE from 'three';
import { WORLD_R } from './world.js';

export const FEET = 1.02;      // distanza bacino -> pianta dei piedi
const RADIUS = 0.8;
const HOVER_SPEED = 26;
const BOOST_SPEED = 125;
const WALK_SPEED = 6.5;
const RUN_SPEED = 13;

const JOINTS = ['Torso', 'Head', 'Backpack', 'Arm_L', 'Arm_R', 'Forearm_L', 'Forearm_R', 'Hand_L', 'Hand_R',
  'Thigh_L', 'Thigh_R', 'Shin_L', 'Shin_R', 'Boot_L', 'Boot_R'];
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

function angLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function makeFlame() {
  const g = new THREE.Group();
  const outer = new THREE.ConeGeometry(0.075, 1, 12, 1, true).rotateX(Math.PI).translate(0, -0.5, 0);
  const inner = new THREE.ConeGeometry(0.04, 0.6, 10, 1, true).rotateX(Math.PI).translate(0, -0.3, 0);
  const mo = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.85, 1.5), transparent: true, opacity: 0.7,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const mi = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.45, 1.6), transparent: true, opacity: 0.8,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const a = new THREE.Mesh(outer, mo), b = new THREE.Mesh(inner, mi);
  a.renderOrder = b.renderOrder = 4;
  g.add(a, b);
  g.userData.mats = [mo, mi];
  g.visible = false;
  return g;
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
    suit.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material.name === 'Glow') o.material.emissiveIntensity = 3.5;
        else o.material.envMapIntensity = 1.4;
      }
    });
    this.j = {};
    for (const n of JOINTS) this.j[n] = suit.getObjectByName(n);
    this.rest = {};
    for (const n of JOINTS) this.rest[n] = this.j[n].quaternion.clone();
    this.fx = {};
    for (const n of ['FX_Boot_L', 'FX_Boot_R', 'FX_Palm_L', 'FX_Palm_R', 'FX_Back_L', 'FX_Back_R', 'FX_Chest']) {
      this.fx[n] = suit.getObjectByName(n);
    }
    this.flames = {};
    for (const n of ['FX_Boot_L', 'FX_Boot_R', 'FX_Palm_L', 'FX_Palm_R', 'FX_Back_L', 'FX_Back_R']) {
      const f = makeFlame();
      if (n.startsWith('FX_Back')) f.scale.setScalar(1.5);
      this.fx[n].add(f);
      this.flames[n] = f;
    }
    this.thrustLight = new THREE.PointLight(0x66e8ff, 0, 7, 2);
    this.thrustLight.position.set(0, -1.0, 0);
    this.root.add(this.thrustLight);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.reset(world.spawn);
  }

  reset(spawn) {
    this.pos.copy(spawn).add(_v.set(0, FEET, 0));
    this.vel.set(0, 0, 0);
    this.mode = 'ground';
    this.boosting = false;
    this.armor = 100;
    this.energy = 100;
    this.missiles = 8;
    this.missileRegen = 0;
    this.yaw = 0;           // guarda verso nord (fuori dalla piattaforma)
    this.pitch = 0;
    this.roll = 0;
    this.walkPhase = 0;
    this.fallTime = 0;
    this.lastHurt = 99;
    this.lastSpend = 99;
    this.aimTimer = 0;
    this.aimHand = 'R';
    this.beam = false;
    this.landTimer = 0;
    this.time = 0;
    this.dead = false;
    this.supersonic = false;
    this.thrust = { boot: 0, palm: 0, back: 0 };
    this.onPad = false;
    this.root.visible = true;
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

    this.boosting = false;
    if (this.mode === 'ground') {
      const wish = new THREE.Vector3().addScaledVector(fwdH, f).addScaledVector(rightH, r);
      if (wish.lengthSq() > 1) wish.normalize();
      const sp = wantBoost ? RUN_SPEED : WALK_SPEED;
      const a = 1 - Math.exp(-10 * dt);
      vel.x += (wish.x * sp - vel.x) * a;
      vel.z += (wish.z * sp - vel.z) * a;
      vel.y -= 30 * dt;
      if (input.hit('Space') && this.landTimer < 0.25) {
        this.mode = 'air';
        vel.y = 13;
        this.particles.dust(_n.copy(this.pos).setY(this.pos.y - FEET + 0.2), 30, 9);
        game.message('PROPULSORI ATTIVI');
      }
    } else {
      const canBoost = wantBoost && this.energy > 2;
      if (canBoost) {
        this.boosting = true;
        this.energy = Math.max(0, this.energy - 9 * dt);
        this.lastSpend = 0;
        const dir = new THREE.Vector3().copy(look).addScaledVector(rightH, r * 0.25);
        if (f < 0) dir.multiplyScalar(0.25);
        dir.normalize();
        const a = 1 - Math.exp(-1.25 * dt);
        vel.x += (dir.x * BOOST_SPEED - vel.x) * a;
        vel.y += (dir.y * BOOST_SPEED + u * 20 - vel.y) * a;
        vel.z += (dir.z * BOOST_SPEED - vel.z) * a;
      } else {
        const wish = new THREE.Vector3().addScaledVector(fwdH, f).addScaledVector(rightH, r).addScaledVector(UP, u);
        if (wish.lengthSq() > 1) wish.normalize();
        const rate = this.speed > 35 ? 0.9 : 2.4;
        const a = 1 - Math.exp(-rate * dt);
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
      rig.shake = Math.min(1, rig.shake + impact / 90);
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
      } else if (hs < 20 && (u < 0 || down > 2 || this.speed < 6)) {
        this.mode = 'ground';
        this.fallTime = 0;
        if (down > 16) {
          this.landTimer = 0.9;
          rig.shake = Math.min(1, rig.shake + 0.5);
          this.particles.dust(_n.copy(this.pos).setY(floor + 0.2), 60, 16);
          this.sfx.boom();
        } else {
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
      rig.shake = Math.min(1, rig.shake + 0.3);
    } else if (sp < 90) this.supersonic = false;

    // energia e armatura
    if (this.lastSpend > 0.6) this.energy = Math.min(100, this.energy + 14 * dt);
    if (this.lastHurt > 5 && !this.dead) this.armor = Math.min(100, this.armor + 2.5 * dt);
    this.missileRegen += dt;
    if (this.missiles < 8 && this.missileRegen > 2.5) { this.missiles++; this.missileRegen = 0; }
    if (this.missiles >= 8) this.missileRegen = 0;

    this._orient(dt, rig);
    this._animate(dt, rig, f, r, u);
    this._thrusters(dt, f, u);
  }

  _orient(dt, rig) {
    const v = this.vel;
    const sp = this.speed;
    let tYaw = this.yaw, tPitch = 0, tRoll = 0;
    const aiming = this.aimTimer > 0 || this.beam;
    if (this.mode === 'ground') {
      const hs = Math.hypot(v.x, v.z);
      if (aiming) tYaw = rig.yaw;
      else if (hs > 0.6) tYaw = Math.atan2(-v.x, -v.z);
    } else if (this.boosting && sp > 30) {
      tYaw = Math.atan2(-v.x, -v.z);
      const elev = Math.asin(THREE.MathUtils.clamp(v.y / sp, -1, 1));
      tPitch = -Math.PI / 2 + elev * 0.92;
      const yawRate = angLerp(0, tYaw - this.yaw, 1) / Math.max(dt, 1e-3);
      tRoll = THREE.MathUtils.clamp(-yawRate * 0.25, -1.1, 1.1);
      if (aiming) tPitch = Math.max(tPitch, -0.9);
    } else {
      tYaw = rig.yaw;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const lf = v.x * fx + v.z * fz;
      const lr = v.x * -fz + v.z * fx;
      tPitch = THREE.MathUtils.clamp(-lf * 0.02, -0.55, 0.4);
      tRoll = THREE.MathUtils.clamp(-lr * 0.025, -0.5, 0.5);
    }
    const rate = this.boosting ? 4 : 7;
    this.yaw = angLerp(this.yaw, tYaw, 1 - Math.exp(-rate * dt));
    this.pitch += (tPitch - this.pitch) * (1 - Math.exp(-4.5 * dt));
    this.roll += (tRoll - this.roll) * (1 - Math.exp(-4 * dt));
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
  }

  _animate(dt, rig, f, r, u) {
    const P = {};
    const set = (n, x = 0, y = 0, z = 0) => { P[n] = [x, y, z]; };
    for (const n of JOINTS) set(n);
    const t = this.time;
    let bob = 0;
    const hs = Math.hypot(this.vel.x, this.vel.z);

    if (this.mode === 'ground') {
      if (this.landTimer > 0) {
        // atterraggio da supereroe
        set('Torso', -0.45); set('Head', 0.35);
        set('Thigh_R', 1.5, 0, 0.1); set('Shin_R', -1.6); set('Boot_R', 0.1);
        set('Thigh_L', -0.1, 0, -0.15); set('Shin_L', -1.9); set('Boot_L', 0.5);
        set('Arm_R', -0.5, 0, 0.6); set('Forearm_R', 0.4);
        set('Arm_L', 0.7, 0, -0.25); set('Forearm_L', 0.2); set('Hand_L', 0.3);
        bob = -0.5 * Math.min(1, this.landTimer / 0.3);
      } else if (hs > 0.5) {
        const amp = Math.min(1, hs / WALK_SPEED) * (hs > WALK_SPEED + 1 ? 1.25 : 1);
        this.walkPhase += dt * hs * 1.25;
        const ph = this.walkPhase;
        const s = Math.sin(ph), c = Math.cos(ph);
        set('Thigh_R', 0.55 * amp * s); set('Thigh_L', -0.55 * amp * s);
        set('Shin_R', -0.95 * amp * Math.max(0, c)); set('Shin_L', -0.95 * amp * Math.max(0, -c));
        set('Arm_R', -0.45 * amp * s, 0, 0.1); set('Arm_L', 0.45 * amp * s, 0, -0.1);
        set('Forearm_R', 0.35 + 0.2 * amp); set('Forearm_L', 0.35 + 0.2 * amp);
        set('Torso', hs > WALK_SPEED + 1 ? -0.18 : -0.04, -0.1 * amp * s);
        bob = Math.abs(s) * 0.05 * amp;
      } else {
        const br = Math.sin(t * 1.8);
        set('Torso', 0.02 * br); set('Head', 0.03 * br);
        set('Arm_R', 0.02, 0, 0.1 + 0.01 * br); set('Arm_L', 0.02, 0, -0.1 - 0.01 * br);
        set('Forearm_R', 0.15); set('Forearm_L', 0.15);
      }
    } else if (this.boosting && this.speed > 30) {
      set('Torso', 0.12); set('Head', 1.0);
      set('Arm_R', -0.08, 0, 0.14); set('Arm_L', -0.08, 0, -0.14);
      set('Hand_R', 0.25); set('Hand_L', 0.25);
      set('Thigh_R', -0.04, 0, 0.03); set('Thigh_L', -0.04, 0, -0.03);
      set('Shin_R', -0.06); set('Shin_L', -0.06);
      set('Boot_R', -0.65); set('Boot_L', -0.65);
    } else {
      const lean = this.pitch;
      set('Torso', -0.05); set('Head', 0.1 - lean * 0.6);
      set('Arm_R', -0.15 + f * -0.15, 0, 0.34 + r * 0.08); set('Arm_L', -0.15 + f * -0.15, 0, -0.34 + r * 0.08);
      set('Forearm_R', 0.15); set('Forearm_L', 0.15);
      set('Hand_R', 1.35); set('Hand_L', 1.35);
      set('Thigh_R', 0.14 + Math.sin(t * 1.7) * 0.05, 0, 0.05); set('Thigh_L', 0.08 + Math.sin(t * 1.7 + 1) * 0.05, 0, -0.05);
      set('Shin_R', -0.3); set('Shin_L', -0.22);
      set('Boot_R', -0.4); set('Boot_L', -0.45);
      bob = Math.sin(t * 2.2) * 0.07;
    }

    if (this.beam) {
      set('Arm_R', -0.45, 0, 0.65); set('Arm_L', -0.45, 0, -0.65);
      set('Forearm_R', 0.4); set('Forearm_L', 0.4);
      set('Hand_R', 0.6); set('Hand_L', 0.6);
      set('Torso', (P.Torso[0]) - 0.12);
    }

    const a = 1 - Math.exp(-14 * dt);
    for (const n of JOINTS) {
      const p = P[n];
      _q.setFromEuler(_e.set(p[0], p[1], p[2]));
      _q.premultiply(this.rest[n]);
      this.j[n].quaternion.slerp(_q, a);
    }

    // braccio che mira: punta il palmo verso il bersaglio
    if (this.aimTimer > 0 && !this.beam && rig.aimPoint) {
      const side = this.aimHand;
      const arm = this.j['Arm_' + side];
      arm.parent.updateWorldMatrix(true, false);
      const shoulder = arm.getWorldPosition(new THREE.Vector3());
      const dir = rig.aimPoint.clone().sub(shoulder).normalize();
      const pq = arm.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      dir.applyQuaternion(pq);
      const target = new THREE.Quaternion().setFromUnitVectors(DOWN, dir);
      const w = 1 - Math.exp(-28 * dt);
      arm.quaternion.slerp(target, w);
      this.j['Forearm_' + side].quaternion.slerp(this.rest['Forearm_' + side], w);
      _q.setFromEuler(_e.set(1.5, 0, 0)).premultiply(this.rest['Hand_' + side]);
      this.j['Hand_' + side].quaternion.slerp(_q, w);
    }
    this.model.position.y = bob;
  }

  _thrusters(dt, f, u) {
    let boot = 0, palm = 0, back = 0;
    if (this.mode === 'air') {
      if (this.boosting) { boot = 1; palm = 0.55; back = 1; }
      else { boot = 0.5 + Math.max(0, u) * 0.4 + Math.min(0.3, this.speed / 60); palm = 0.4; back = 0.12 + Math.max(0, f) * 0.35; }
    }
    const th = this.thrust;
    const a = 1 - Math.exp(-10 * dt);
    th.boot += (boot - th.boot) * a;
    th.palm += (palm - th.palm) * a;
    th.back += (back - th.back) * a;
    const flick = () => 0.85 + Math.random() * 0.3;
    const setF = (name, v) => {
      const fl = this.flames[name];
      fl.visible = v > 0.03;
      if (!fl.visible) return;
      const L = (0.2 + v * 1.15) * flick();
      fl.scale.set(0.6 + 0.5 * v, L, 0.6 + 0.5 * v);
      if (name.startsWith('FX_Back')) fl.scale.multiplyScalar(1.5);
      fl.userData.mats[0].opacity = 0.25 + 0.45 * v;
      fl.userData.mats[1].opacity = 0.3 + 0.5 * v;
    };
    setF('FX_Boot_L', th.boot); setF('FX_Boot_R', th.boot);
    const aimingL = this.aimTimer > 0 && this.aimHand === 'L';
    const aimingR = this.aimTimer > 0 && this.aimHand === 'R';
    setF('FX_Palm_L', this.beam || aimingL ? 0 : th.palm);
    setF('FX_Palm_R', this.beam || aimingR ? 0 : th.palm);
    setF('FX_Back_L', th.back); setF('FX_Back_R', th.back);
    this.thrustLight.intensity = 1 + th.boot * 4;
    this.thrustLight.visible = th.boot > 0.03;

    if (this.boosting && this.speed > 55) {
      for (const n of ['FX_Boot_L', 'FX_Boot_R']) {
        this.fx[n].getWorldPosition(_v);
        _v2.copy(this.vel).multiplyScalar(0.1);
        this.particles.trail(_v, _v2, [0.45, 1.3, 2.0], 0.55, 0.45);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Camera in terza persona sopra la spalla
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
    this.forward = new THREE.Vector3(0, 0, -1);
    this.right = new THREE.Vector3(1, 0, 0);
    this.aimPoint = new THREE.Vector3();
    this.sens = 0.0022;
    this._hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), kind: null };
  }

  update(dt, player, input) {
    const m = input.mouse;
    this.yaw -= m.dx * this.sens;
    this.pitch -= m.dy * this.sens;
    const kx = (input.down('ArrowLeft') ? 1 : 0) - (input.down('ArrowRight') ? 1 : 0);
    const ky = (input.down('ArrowUp') ? 1 : 0) - (input.down('ArrowDown') ? 1 : 0);
    this.yaw += kx * 2.0 * dt;
    this.pitch += ky * 1.4 * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.4, 1.35);
    if (m.wheel) this.targetDist = THREE.MathUtils.clamp(this.targetDist + m.wheel * 0.8, 3.5, 18);

    const cp = Math.cos(this.pitch);
    this.forward.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const wantDist = this.targetDist * (player.boosting ? 1.3 : 1) + Math.min(4, player.speed / 40);
    this.dist += (wantDist - this.dist) * (1 - Math.exp(-3 * dt));

    const pivot = _v.copy(player.pos).add(_n.set(0, 0.95, 0)).addScaledVector(this.right, 0.8);
    const back = _v2.copy(this.forward).negate();
    const hit = this.world.raycast(pivot, back, this.dist + 0.5, null);
    const d = Math.min(this.dist, hit - 0.5);
    const cam = this.camera;
    cam.position.copy(pivot).addScaledVector(back, Math.max(0.6, d));
    const floor = this.world.floorAt(cam.position.x, cam.position.y, cam.position.z);
    if (cam.position.y < floor + 0.4) cam.position.y = floor + 0.4;

    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.6;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 1.6);
    }
    cam.quaternion.setFromEuler(_e.set(this.pitch, this.yaw, 0, 'YXZ'));
    const fov = 70 + (player.boosting ? 14 : 0) + Math.min(8, player.speed / 18);
    cam.fov += (fov - cam.fov) * (1 - Math.exp(-4 * dt));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
