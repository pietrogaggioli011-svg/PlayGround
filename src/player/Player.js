// Fisica di volo dell'armatura: decollo verticale, hover stabilizzato, accelerazione progressiva,
// volo libero 3D, boost con temperatura, frenata aerea, virate con rollio, collisioni con la città,
// atterraggi ed energia/integrità. Il passo fisico è fisso (120 Hz) per stabilità.
import * as THREE from 'three';
import { ArmorModel } from '../armor/ArmorModel.js';
import { save } from '../core/Save.js';
import { audio } from '../core/Audio.js';
import { bus } from '../core/Events.js';
import { clamp, damp, dampAngle, dampFactor, lerp, wrapAngle, Spring, rand } from '../core/MathUtil.js';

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
    // Animazione cinematografica.
    this.pitchSpring = new Spring(0);
    this.rollSpring = new Spring(0);
    this.prepT = 0;              // anticipazione del decollo (accovacciata)
    this.dodgeT = -1; this.dodgeDir = 0; this.dodgeCd = 0;
    this.wasBoosting = false; this.wasBraking = false;
    this.idleT = 0; this.nextIdle = 6;
    this.prevVel = new THREE.Vector3();
    this.accSmooth = new THREE.Vector3();
    this.landingPrep = false;
    this.animT = 0;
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
    this.pitchSpring.reset(0); this.rollSpring.reset(0);
    this.prepT = 0; this.dodgeT = -1; this.landTimer = 0;
    this.armor.anim.clips = [];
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
    // Contraccolpo: busto e testa sobbalzano, le braccia si aprono (impulsi sulle molle dei giunti).
    const k = clamp(amount / 15, 0.4, 2);
    const an = this.armor.anim;
    an.impulse('spine', [-3.5 * k, rand(-1.5, 1.5) * k, rand(-2, 2) * k]);
    an.impulse('neck', [-5 * k, rand(-3, 3) * k, 0]);
    an.impulse('shoulderL', [rand(-3, 0) * k, 0, 4 * k]);
    an.impulse('shoulderR', [rand(-3, 0) * k, 0, -4 * k]);
    bus.emit('playerHit', { amount, fromPos });
    if (this.hp <= 0) {
      this.alive = false;
      bus.emit('playerDown', {});
      this.fx.explosion(this.pos, 1.2, { debris: true });
    }
  }

  update(dt, a, rig) {
    this.stepRig = rig;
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
      // A terra: decollo in due tempi. Anticipazione (accovacciata mentre i propulsori si caricano),
      // poi slancio esplosivo. Una volta iniziato, il decollo prosegue anche se si rilascia il tasto.
      if (this.prepT > 0) {
        this.vel.set(0, 0, 0);
        this.prepT += dt;
        if (this.prepT >= 0.32) this._launch(rig);
        return;
      }
      if ((a.up > 0.5 || a.takeoff) && this.landTimer < 0.6) {
        this.prepT = 0.0001;
        this.armor.anim.stop('lookHand', 0.15); this.armor.anim.stop('lookAround', 0.15);
        this.armor.play('crouch', { hold: true });
        audio.play('spool');
        bus.emit('takeoffPrep', {});
        this.vel.set(0, 0, 0);
        return;
      }
      this._walk(dt, a, flatF, right);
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
      if (c.ny > 0.7 && this.vel.y <= 2 && a.up <= 0 && Math.hypot(this.vel.x, this.vel.z) < 35) this._land(rig, -vn);
    }
    // Suolo.
    const ground = 1.12;
    if (this.pos.y < ground) {
      const impact = -this.vel.y;
      this.pos.y = ground;
      if (this.vel.y < 0) this.vel.y = 0;
      if (a.up <= 0 && Math.hypot(this.vel.x, this.vel.z) < 35) this._land(rig, impact);
      else if (impact > 30) { this.damage((impact - 30) * 0.4); rig.addTrauma(0.5); }
    }
    // Limiti del mondo.
    const lim = 4200;
    if (Math.abs(this.pos.x) > lim) { this.pos.x = Math.sign(this.pos.x) * lim; this.vel.x *= -0.3; }
    if (Math.abs(this.pos.z) > lim) { this.pos.z = Math.sign(this.pos.z) * lim; this.vel.z *= -0.3; }
    if (this.pos.y > 2600) { this.pos.y = 2600; this.vel.y = Math.min(0, this.vel.y); }
  }

  /** Camminata/corsa a terra (Shift = corsa). Scendendo da un bordo si passa al volo. */
  _walk(dt, a, flatF, right) {
    const mv = this._mv || (this._mv = new THREE.Vector3());
    mv.set(0, 0, 0).addScaledVector(flatF, a.forward).addScaledVector(right, a.right);
    const amount = Math.min(1, mv.length());
    const canMove = this.landTimer < 0.35 && this.alive;
    const maxSp = a.boost ? 7.8 : 3.4;
    if (amount > 0.05 && canMove) mv.normalize().multiplyScalar(maxSp * amount); else mv.set(0, 0, 0);
    // Accelerazione e frenata con un po' di peso (l'armatura non parte né si ferma di colpo).
    const k = 1 - Math.exp(-(mv.lengthSq() > this.vel.lengthSq() ? 6 : 9) * dt);
    this.vel.x += (mv.x - this.vel.x) * k;
    this.vel.z += (mv.z - this.vel.z) * k;
    this.vel.y = 0;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    const c = this.city.collideSphere(this.pos, 0.5, this.collision);
    if (c.hit && c.ny < 0.5) { const vn = this.vel.x * c.nx + this.vel.z * c.nz; if (vn < 0) { this.vel.x -= c.nx * vn; this.vel.z -= c.nz * vn; } }
    // Appoggio: tetto, piattaforma o strada sotto i piedi.
    const support = this.city.heightAt(this.pos.x, this.pos.z);
    const feet = this.pos.y - 1.12;
    if (support < feet - 0.6) { this.state = 'air'; this.landTimer = 0; return; }
    this.pos.y = Math.max(support, 0) + 1.12;
    this.walkDist = (this.walkDist || 0) + Math.hypot(this.vel.x, this.vel.z) * dt;
  }

  _footstep(side, k) {
    if (this.state !== 'ground') return;
    audio.play('step', this.pos, k);
    if (k > 0.7) {
      const foot = this.armor.getEmitterWorld('foot' + side, this._fp || (this._fp = new THREE.Vector3()));
      this.fx.p.smoke.emit({ x: foot.x, y: foot.y, z: foot.z, vx: (Math.random() - 0.5) * 2, vy: 0.6, vz: (Math.random() - 0.5) * 2, color: [0.42, 0.4, 0.37], size: 0.4, size1: 1.6, life: 0.8, alpha: 0.35, drag: 2 });
    }
    this.stepRig?.addTrauma(0.025 * k);
  }

  _launch(rig) {
    this.prepT = 0;
    this.state = 'air';
    this.vel.y = 17;
    this.armor.stopClip('crouch', 0.05);
    this.armor.play('launch');
    audio.play('takeoff');
    this.fx.dust(this.pos.clone().setY(this.pos.y - 1.1), 1.4);
    this.fx.ring(this.pos.clone().setY(this.pos.y - 1.05), 12, 0.5, 0xbfe8ff, new THREE.Vector3(0, 1, 0));
    bus.emit('takeoff', {});
    rig.addTrauma(0.45);
    rig.kickFov(9);
  }

  _land(rig, impact) {
    if (this.state === 'ground') return;
    this.state = 'ground';
    const hard = impact > 12;
    this.vel.set(0, 0, 0);
    this.landingPrep = false;
    this.armor.stopClip('landPrep', 0.05);
    if (hard) {
      this.landTimer = 1.55;
      this.armor.play('land');
      rig.addTrauma(clamp(impact / 40, 0.3, 0.8));
      this.fx.dust(this.pos.clone().setY(this.pos.y - 1.1), 1.4);
      this.fx.ring(this.pos.clone().setY(this.pos.y - 1.05), 9, 0.6, 0xfff0d0, new THREE.Vector3(0, 1, 0));
      audio.play('land', this.pos, 1.4);
      if (impact > 30) this.damage((impact - 30) * 0.3);
    } else {
      this.landTimer = 0.4;
      this.armor.play('softLand');
      this.fx.dust(this.pos.clone().setY(this.pos.y - 1.1), 0.5);
      audio.play('land', this.pos, 0.5);
    }
    bus.emit('landed', { hard, impact, pos: this.pos.clone() });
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
    const A = this.armor, an = A.anim;
    const sp = this.speed;
    const horiz = Math.hypot(this.vel.x, this.vel.z);
    this.animT += dt;
    this.landTimer = Math.max(0, this.landTimer - dt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    let pitchT = 0, rollT = 0, yawT = this.yaw;

    // Accelerazione nel sistema del corpo (per il moto secondario degli arti).
    if (dt > 0) {
      const accW = this._accW || (this._accW = new THREE.Vector3());
      accW.copy(this.vel).sub(this.prevVel).divideScalar(dt);
      this.prevVel.copy(this.vel);
      this.accSmooth.lerp(accW, dampFactor(10, dt));
    }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const m = an.motion;
    m.az = this.accSmooth.x * fx + this.accSmooth.z * fz;
    m.ax = this.accSmooth.x * fz - this.accSmooth.z * fx;
    m.ay = this.accSmooth.y;
    m.speed = sp; m.air = this.state === 'air' && this.alive;
    m.boost = this.boosting ? 1 : 0;
    // Velocità nel sistema del corpo (per la blend space dell'hovering), normalizzata su ~18 m/s.
    m.vF = clamp((this.vel.x * fx + this.vel.z * fz) / 18, -1, 1);
    m.vR = clamp((-this.vel.x * fz + this.vel.z * fx) / 18, -1, 1);
    m.vU = clamp(this.vel.y / 18, -1, 1);
    m.groundSpeed = this.state === 'ground' ? horiz : 0;
    if (!an.onStep) an.onStep = (side, k) => this._footstep(side, k);

    if (this.state === 'ground') {
      if (this.landTimer <= 0 && this.prepT <= 0) A.setPose('idle', 5);
      // Camminando il corpo si gira nella direzione di marcia; mirando resta rivolto alla camera.
      const aiming = a.fire || a.missile || this.poseOverride;
      if (!this.alive || this.landTimer > 0) yawT = this.yaw;
      else if (horiz > 0.6 && !aiming) yawT = Math.atan2(this.vel.x, this.vel.z);
      else yawT = rig.yaw + Math.PI;
      m.yawRate = wrapAngle(this.yaw - this.prevYaw) / Math.max(dt, 1e-4);
      A.setThrust({ hands: 0, feet: this.prepT > 0 ? 0.25 + this.prepT * 2 : 0.05, back: 0, boost: 0 });
      this.thrustVis = damp(this.thrustVis, this.prepT > 0 ? 0.6 : 0, 4, dt);
      m.thrust = this.thrustVis;
      // Gesti d'attesa: dopo qualche secondo fermo l'armatura si guarda attorno o controlla il guanto.
      const idle = Math.abs(a.forward) + Math.abs(a.right) + Math.abs(a.up) < 0.05 && !a.fire && !a.missile && this.landTimer <= 0 && this.prepT <= 0;
      this.idleT = idle ? this.idleT + dt : 0;
      if (this.idleT > this.nextIdle) {
        this.idleT = 0; this.nextIdle = rand(7, 12);
        A.play(Math.random() < 0.5 ? 'lookHand' : 'lookAround');
      }
      if (!idle) { an.stop('lookHand', 0.25); an.stop('lookAround', 0.25); }
    } else if (!this.alive) {
      A.setPose('tumble', 4);
      A.setThrust({ hands: 0, feet: 0, back: 0, boost: 0 });
    } else {
      const flying = sp > 28 || this.boosting;
      if (this.braking) A.setPose('brake', 9);
      else if (this.boosting) A.setPose('boost', 6);
      else if (flying) A.setPose('fly', 4.5);
      else A.setPose('hover', 5);
      // Eventi: avvio del boost (scatto delle braccia, FOV, suono) e frenata (le gambe oscillano avanti).
      if (this.boosting && !this.wasBoosting) {
        A.play('boostKick');
        audio.play('boostStart');
        rig.kickFov(7); rig.addTrauma(0.18);
        bus.emit('boostStart', {});
      }
      if (this.braking && !this.wasBraking) {
        for (const s of ['L', 'R']) an.impulse('hip' + s, [-7, 0, 0]);
        an.impulse('spine', [-3, 0, 0]);
        audio.play('whoosh');
      }
      // Preparazione all'atterraggio quando il suolo (o un tetto) è vicino e si sta scendendo.
      if (!this._downT || this.animT > this._downT) {
        this._downT = this.animT + 0.1;
        const hit = this.city.raycast(this.pos, this._down || (this._down = new THREE.Vector3(0, -1, 0)), 12);
        this._groundDist = hit ? hit.dist : 99;
      }
      // Si prepara ~0,5 s prima del contatto: in picchiata si raddrizza e porta i piedi in avanti.
      const near = this._groundDist < Math.max(9, -this.vel.y * 0.5) && this.vel.y < -4 && horiz < 40 && a.up <= 0;
      if (near && !this.landingPrep) { this.landingPrep = true; A.play('landPrep', { hold: true }); }
      else if (!near && this.landingPrep) { this.landingPrep = false; A.stopClip('landPrep', 0.3); }

      if (flying && horiz > 5) yawT = Math.atan2(this.vel.x, this.vel.z);
      else yawT = rig.yaw + Math.PI;
      if (this.landingPrep) pitchT = -0.12;
      else if (flying && !this.braking) {
        // Il corpo si inclina nella direzione del moto (fino a orizzontale).
        const vdir = this._vd || (this._vd = new THREE.Vector3());
        vdir.copy(this.vel).normalize();
        const climb = Math.asin(clamp(vdir.y, -1, 1));
        pitchT = clamp(Math.PI / 2 - climb, 0.2, Math.PI - 0.2) * clamp((sp - 15) / 40, 0, 1);
      } else if (this.braking) pitchT = -0.55;
      else pitchT = clamp(a.forward * 0.35 + horiz * 0.012, -0.3, 0.55);
      // Rollio nelle virate.
      const yawRate = wrapAngle(yawT - this.prevYaw) / Math.max(dt, 1e-4);
      m.yawRate = yawRate;
      rollT = clamp(-yawRate * 0.35 * clamp(sp / 60, 0, 1), -1.1, 1.1) - a.right * 0.25;
      const thrust = clamp(0.45 + Math.abs(a.forward) * 0.4 + Math.max(0, a.up) * 0.4 + sp / 300, 0, 1.2);
      this.thrustVis = damp(this.thrustVis, thrust, 8, dt);
      m.thrust = this.thrustVis;
      A.setThrust({ hands: flying ? this.thrustVis * 0.9 : this.thrustVis * 0.8, feet: this.thrustVis, back: this.boosting ? 1 : 0, boost: this.boosting ? 1 : 0 });

      // Schivata a tonneau: rotazione completa con spinta laterale e breve invulnerabilità.
      if (a.dodge && this.dodgeCd <= 0 && this.dodgeT < 0) {
        this.dodgeT = 0; this.dodgeDir = a.dodge; this.dodgeCd = 0.9;
        const rx = Math.cos(rig.yaw), rz = -Math.sin(rig.yaw);
        this.vel.x += rx * this.dodgeDir * 34; this.vel.z += rz * this.dodgeDir * 34;
        this.invuln = Math.max(this.invuln, 0.4);
        A.play('boostKick', { speed: 1.4 });
        audio.play('whoosh');
        rig.addTrauma(0.12);
        bus.emit('dodge', {});
      }
    }
    if (this.poseOverride && this.alive) A.setPose(this.poseOverride, 7);
    A.setFlaps(this.boosting || this.dodgeT >= 0);
    this.wasBoosting = this.boosting; this.wasBraking = this.braking;
    this.prevYaw = this.yaw;
    this.yaw = dampAngle(this.yaw, yawT, this.state === 'ground' ? 6 : 7, dt);
    // Assetto del corpo con molle (leggero overshoot nei cambi di direzione = sensazione di massa).
    this.bodyPitch = this.pitchSpring.update(pitchT + an.rootPitch, dt, 1.6, 0.72);
    this.bodyRoll = this.rollSpring.update(rollT, dt, 1.4, 0.6);
    let extraRoll = 0;
    if (this.dodgeT >= 0) {
      this.dodgeT += dt;
      const u = clamp(this.dodgeT / 0.55, 0, 1);
      extraRoll = -this.dodgeDir * Math.PI * 2 * (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
      if (u >= 1) this.dodgeT = -1;
    }
    this.extraRoll = extraRoll;
    this.yawRateSmooth = rollT;
    this._sync();
    A.look(rig.aimDir(new THREE.Vector3()));
    A.update(dt, performance.now() / 1000);
  }

  _sync() {
    // Il perno di rotazione è il baricentro (bacino): la figura ruota attorno ad esso.
    this.root.position.copy(this.renderPos);
    // Offset richiesti dalle clip (accovacciata, atterraggio) e oscillazione in hovering.
    this.root.position.y += this.armor.anim.rootY;
    if (this.state === 'air' && this.alive) {
      const hov = clamp(1 - this.speed / 20, 0, 1);
      this.root.position.y += Math.sin(this.animT * 1.7) * 0.06 * hov;
    }
    // Rollio attorno all'asse di avanzamento orizzontale: funziona sia in hover (inclinazione laterale)
    // sia in volo orizzontale (virata con il corpo disteso).
    const qa = this._qa || (this._qa = new THREE.Quaternion());
    const qb = this._qb || (this._qb = new THREE.Quaternion());
    const ax = this._ax || (this._ax = new THREE.Vector3());
    qa.setFromEuler(this._eu || (this._eu = new THREE.Euler(0, 0, 0, 'YXZ')).set(this.bodyPitch, this.yaw, 0, 'YXZ'));
    ax.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    qb.setFromAxisAngle(ax, this.bodyRoll + (this.extraRoll || 0));
    this.root.quaternion.copy(qb).multiply(qa);
  }
}
