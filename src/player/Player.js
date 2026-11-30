// Fisica di volo dell'armatura: decollo verticale, hover stabilizzato, accelerazione progressiva,
// volo libero 3D, boost con temperatura, frenata aerea, virate con rollio, collisioni con la città,
// atterraggi ed energia/integrità. Il passo fisico è fisso (120 Hz) per stabilità.
import * as THREE from 'three';
import { ArmorModel } from '../armor/ArmorModel.js';
import { save } from '../core/Save.js';
import { audio } from '../core/Audio.js';
import { bus } from '../core/Events.js';
import { clamp, damp, dampAngle, dampFactor, lerp, wrapAngle } from '../core/MathUtil.js';

const GRAVITY = 18;
const STEP = 1 / 120;

export class Player {
  constructor(scene, city, effects) {
    this.city = city;
    this.fx = effects;
    this.armor = new ArmorModel(save.data.scheme, { minimalLights: true });
    this.root = this.armor.root;
    scene.add(this.root);
    this.armor.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

    this.pos = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();
    this.renderPos = new THREE.Vector3();   // posizione interpolata tra due passi fisici
    this.vel = new THREE.Vector3();
    this.radius = 0.9;
    this.state = 'ground'; // ground | air
    this.yaw = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.prevYaw = 0;
    this.thrustVis = 0;
    this.boosting = false;
    this.braking = false;
    this.heat = 0;
    this.overheated = false;
    this.landTimer = 0;
    this.lastDamage = 99;
    this.acc = 0;
    this.supersonic = false;
    this.alive = true;
    this.invuln = 0;
    this.collision = { hit: false };
    this.firingSide = null;
    this.applyStats();
  }

  applyStats() {
    this.stats = save.stats;
    this.maxHp = this.stats.maxHp;
    this.maxEnergy = this.stats.maxEnergy;
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
  }

  spawn(pos, yaw = 0) {
    this.pos.copy(pos);
    this.prevPos.copy(pos);
    this.renderPos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.state = 'ground';
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
    this.heat = 0;
    this.overheated = false;
    this.alive = true;
    this.bodyPitch = 0; this.bodyRoll = 0;
    this.armor.setPose('idle', 100);
    this.armor.setFaceplate(false);
    this._sync();
  }

  get speed() { return this.vel.length(); }
  get altitude() { return this.pos.y - 1.12; }

  damage(amount, fromPos = null) {
    if (!this.alive || this.invuln > 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.lastDamage = 0;
    bus.emit('playerHit', { amount, fromPos });
    if (this.hp <= 0) {
      this.alive = false;
      bus.emit('playerDown', {});
      this.fx.explosion(this.pos, 1.2, { debris: true });
    }
  }

  update(dt, a, rig) {
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < 8) { this.prevPos.copy(this.pos); this._physics(STEP, a, rig); this.acc -= STEP; steps++; }
    if (steps === 8) this.acc = 0;
    // Interpolazione: niente scatti quando il refresh dello schermo non è multiplo di 120 Hz.
    this.renderPos.lerpVectors(this.prevPos, this.pos, this.acc / STEP);
    if (this.prevPos.distanceToSquared(this.pos) > 400) this.renderPos.copy(this.pos);
    this._systems(dt, a);
    this._visuals(dt, a, rig);
  }

  _physics(dt, a, rig) {
    if (!this.alive) {
      this.vel.y -= GRAVITY * dt;
      this.vel.multiplyScalar(Math.exp(-0.5 * dt));
      this.pos.addScaledVector(this.vel, dt);
      if (this.pos.y < 1.12) { this.pos.y = 1.12; this.vel.set(0, 0, 0); }
      this.city.collideSphere(this.pos, this.radius);
      return;
    }
    const aim = rig.aimDir(this._aim || (this._aim = new THREE.Vector3()));
    const flatF = this._flatF || (this._flatF = new THREE.Vector3());
    flatF.set(aim.x, 0, aim.z).normalize();
    const right = this._right || (this._right = new THREE.Vector3());
    right.set(-flatF.z, 0, flatF.x);
    const speed = this.vel.length();
    const canBoost = !this.overheated && this.energy > 1;
    this.boosting = a.boost && canBoost && this.state === 'air' && (a.forward > 0.1 || speed > 20);
    this.braking = this.state === 'air' && (a.brake || (a.forward < -0.5 && speed > 35));

    if (this.state === 'ground') {
      // A terra: si decolla con Spazio (impulso verticale) o con qualsiasi spinta.
      this.vel.set(0, 0, 0);
      if (a.up > 0.5 || a.takeoff) {
        this.state = 'air';
        this.vel.y = 13;
        audio.play('takeoff');
        this.fx.dust(this.pos.clone().setY(this.pos.y - 1.1), 1.2);
        bus.emit('takeoff', {});
        rig.addTrauma(0.35);
      } else if (Math.abs(a.forward) > 0.1 || Math.abs(a.right) > 0.1) {
        this.state = 'air';
        this.vel.y = 4;
      }
      return;
    }

    const fast = speed > 28 || this.boosting;
    const acc = this._accV || (this._accV = new THREE.Vector3());
    acc.set(0, 0, 0);
    if (fast) {
      // Volo: la spinta segue la direzione di mira in 3D.
      const thrust = this.boosting ? 125 : 42;
      if (a.forward > 0) acc.addScaledVector(aim, a.forward * thrust);
      if (a.forward < 0 && !this.braking) acc.addScaledVector(aim, a.forward * 20);
      acc.addScaledVector(right, a.right * 24);
      acc.y += a.up * 26;
      // Allineamento aerodinamico: la velocità ruota verso la direzione di mira (virate dinamiche).
      if (a.forward > 0.1 && speed > 10) {
        const turn = this.boosting ? 1.8 : 2.6;
        const sp = speed;
        const desired = this._tmp || (this._tmp = new THREE.Vector3());
        desired.copy(aim).multiplyScalar(sp);
        this.vel.lerp(desired, dampFactor(turn, dt));
        this.vel.setLength(sp);
      }
      // Resistenza quadratica: velocità massima ~95 m/s, ~200 m/s in boost.
      const drag = 0.0032 * speed;
      acc.addScaledVector(this.vel, -drag);
    } else {
      // Hover: controllo preciso in stile elicottero, orientato sulla camera.
      acc.addScaledVector(flatF, a.forward * 24);
      acc.addScaledVector(right, a.right * 22);
      acc.y += a.up * 24;
      const idle = Math.abs(a.forward) + Math.abs(a.right) + Math.abs(a.up) < 0.1;
      const k = idle ? 1.6 : 0.6;
      acc.addScaledVector(this.vel, -k);
    }
    // Stabilizzazione automatica: i propulsori compensano la gravità.
    if (this.braking) {
      const s = this.vel.length();
      if (s > 0.1) acc.addScaledVector(this.vel, -Math.min(140, s * 4) / s);
    }
    acc.y -= GRAVITY;
    acc.y += GRAVITY * (this.energy > 0 ? 1 : 0.55);

    this.vel.addScaledVector(acc, dt);
    const maxV = this.boosting ? 230 : 140;
    if (this.vel.length() > maxV) this.vel.setLength(maxV);
    this.pos.addScaledVector(this.vel, dt);

    // Collisioni con edifici.
    const c = this.city.collideSphere(this.pos, this.radius, this.collision);
    if (c.hit) {
      const n = this._n || (this._n = new THREE.Vector3());
      n.set(c.nx, c.ny, c.nz);
      const vn = this.vel.dot(n);
      if (vn < 0) {
        const impact = -vn;
        this.vel.addScaledVector(n, -vn * 1.25);
        this.vel.multiplyScalar(0.92);
        if (impact > 30 && this.invuln <= 0) {
          this.damage((impact - 30) * 0.5);
          rig.addTrauma(clamp(impact / 120, 0.3, 0.9));
          this.fx.impact(this.pos.clone().addScaledVector(n, -this.radius), n, undefined, true);
          audio.play('impact', this.pos);
          bus.emit('wallHit', { impact });
        }
      }
      // Atterraggio sui tetti.
      if (c.ny > 0.7 && this.vel.y <= 2 && a.up <= 0 && speed < 22) this._land(rig, -vn);
    }
    // Suolo.
    const ground = 1.12;
    if (this.pos.y < ground) {
      const impact = -this.vel.y;
      this.pos.y = ground;
      if (this.vel.y < 0) this.vel.y = 0;
      if (a.up <= 0 && speed < 22) this._land(rig, impact);
      else if (impact > 30) { this.damage((impact - 30) * 0.4); rig.addTrauma(0.5); }
    }
    // Limiti del mondo.
    const lim = 4200;
    if (Math.abs(this.pos.x) > lim) { this.pos.x = Math.sign(this.pos.x) * lim; this.vel.x *= -0.3; }
    if (Math.abs(this.pos.z) > lim) { this.pos.z = Math.sign(this.pos.z) * lim; this.vel.z *= -0.3; }
    if (this.pos.y > 2600) { this.pos.y = 2600; this.vel.y = Math.min(0, this.vel.y); }
  }

  _land(rig, impact) {
    if (this.state === 'ground') return;
    this.state = 'ground';
    const hard = impact > 12;
    this.vel.set(0, 0, 0);
    if (hard) {
      this.landTimer = 1.1;
      this.armor.setPose('land', 14);
      rig.addTrauma(clamp(impact / 40, 0.3, 0.8));
      this.fx.dust(this.pos.clone().setY(this.pos.y - 1.1), 1.4);
      this.fx.ring(this.pos.clone().setY(this.pos.y - 1.05), 9, 0.6, 0xfff0d0, new THREE.Vector3(0, 1, 0));
      audio.play('land', this.pos, 1.4);
      if (impact > 30) this.damage((impact - 30) * 0.3);
    } else {
      this.fx.dust(this.pos.clone().setY(this.pos.y - 1.1), 0.5);
      audio.play('land', this.pos, 0.5);
    }
    bus.emit('landed', { hard, pos: this.pos.clone() });
  }

  _systems(dt, a) {
    const st = this.stats;
    this.invuln = Math.max(0, this.invuln - dt);
    this.lastDamage += dt;
    // Temperatura dei propulsori.
    if (this.boosting) this.heat += 24 * dt;
    else this.heat -= st.coolRate * dt * (this.state === 'ground' ? 1.6 : 1);
    this.heat = clamp(this.heat, 0, 100);
    if (this.heat >= 100 && !this.overheated) { this.overheated = true; bus.emit('overheat', {}); audio.play('warning'); }
    if (this.overheated && this.heat < 35) { this.overheated = false; bus.emit('cooled', {}); }
    // Energia del reattore.
    if (this.boosting) this.energy -= 7 * dt;
    else this.energy += st.energyRegen * dt * (this.state === 'ground' ? 1.5 : 1);
    this.energy = clamp(this.energy, 0, this.maxEnergy);
    // Riparazione automatica lenta dopo 6 s senza danni.
    if (this.alive && this.lastDamage > 6) this.hp = Math.min(this.maxHp, this.hp + 3 * dt);
    // Bang supersonico.
    const sp = this.speed;
    if (!this.supersonic && sp > 175) { this.supersonic = true; this.fx.sonicBoom(this.pos.clone(), this.vel.clone().normalize()); bus.emit('sonic', {}); }
    if (this.supersonic && sp < 150) this.supersonic = false;
  }

  _visuals(dt, a, rig) {
    const A = this.armor;
    const sp = this.speed;
    const horiz = Math.hypot(this.vel.x, this.vel.z);
    this.landTimer = Math.max(0, this.landTimer - dt);
    let pitchT = 0, rollT = 0, yawT = this.yaw;
    if (this.state === 'ground') {
      if (this.landTimer <= 0) A.setPose(this.firingSide ? 'idle' : 'idle', 5);
      yawT = this.alive ? rig.yaw + Math.PI : this.yaw;
      if (this.landTimer > 0) yawT = this.yaw;
      A.setThrust({ hands: 0, feet: 0.05, back: 0, boost: 0 });
      this.thrustVis = damp(this.thrustVis, 0, 4, dt);
    } else if (!this.alive) {
      A.setPose('tumble', 4);
      A.setThrust({ hands: 0, feet: 0, back: 0, boost: 0 });
    } else {
      const flying = sp > 28 || this.boosting;
      if (this.braking) A.setPose('brake', 8);
      else if (this.boosting) A.setPose('boost', 6);
      else if (flying) A.setPose('fly', 5);
      else A.setPose('hover', 5);
      if (flying && horiz > 5) yawT = Math.atan2(this.vel.x, this.vel.z);
      else yawT = rig.yaw + Math.PI;
      if (flying && !this.braking) {
        // Il corpo si inclina nella direzione del moto (fino a orizzontale).
        const vdir = this._vd || (this._vd = new THREE.Vector3());
        vdir.copy(this.vel).normalize();
        const climb = Math.asin(clamp(vdir.y, -1, 1));
        pitchT = clamp(Math.PI / 2 - climb, 0.2, Math.PI - 0.2) * clamp((sp - 15) / 40, 0, 1);
      } else if (this.braking) pitchT = -0.35;
      else pitchT = clamp(a.forward * 0.35 + horiz * 0.012, -0.3, 0.55);
      // Rollio nelle virate.
      const yawRate = wrapAngle(yawT - this.prevYaw) / Math.max(dt, 1e-4);
      rollT = clamp(-yawRate * 0.35 * clamp(sp / 60, 0, 1), -1.1, 1.1) - a.right * 0.25;
      const thrust = clamp(0.45 + Math.abs(a.forward) * 0.4 + Math.max(0, a.up) * 0.4 + sp / 300, 0, 1.2);
      this.thrustVis = damp(this.thrustVis, thrust, 8, dt);
      A.setThrust({ hands: flying ? this.thrustVis * 0.9 : this.thrustVis * 0.8, feet: this.thrustVis, back: this.boosting ? 1 : 0, boost: this.boosting ? 1 : 0 });
    }
    if (this.poseOverride && this.alive) A.setPose(this.poseOverride, 7);
    A.setFlaps(this.boosting);
    this.prevYaw = this.yaw;
    this.yaw = dampAngle(this.yaw, yawT, this.state === 'ground' ? 6 : 7, dt);
    this.bodyPitch = damp(this.bodyPitch, pitchT, 5, dt);
    this.bodyRoll = damp(this.bodyRoll, rollT, 4, dt);
    this.yawRateSmooth = rollT;
    this._sync();
    A.look(rig.aimDir(new THREE.Vector3()));
    A.update(dt, performance.now() / 1000);
  }

  _sync() {
    // Il perno di rotazione è il baricentro (bacino): la figura ruota attorno ad esso.
    this.root.position.copy(this.renderPos);
    if (this.state === 'ground' && this.landTimer > 0) this.root.position.y -= 0.42 * Math.min(1, this.landTimer * 2);
    // Rollio attorno all'asse di avanzamento orizzontale: funziona sia in hover (inclinazione laterale)
    // sia in volo orizzontale (virata con il corpo disteso).
    const qa = this._qa || (this._qa = new THREE.Quaternion());
    const qb = this._qb || (this._qb = new THREE.Quaternion());
    const ax = this._ax || (this._ax = new THREE.Vector3());
    qa.setFromEuler(this._eu || (this._eu = new THREE.Euler(0, 0, 0, 'YXZ')).set(this.bodyPitch, this.yaw, 0, 'YXZ'));
    ax.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    qb.setFromAxisAngle(ax, this.bodyRoll);
    this.root.quaternion.copy(qb).multiply(qa);
  }
}
