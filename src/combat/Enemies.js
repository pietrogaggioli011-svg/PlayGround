// Nemici robotici e loro IA. FSM con percezione a costo crescente (distanza -> linea di vista),
// isteresi sulle soglie, ritardo di reazione e steering con evitamento degli edifici a priorità.
import * as THREE from 'three';
import { buildDrone, buildGunship, buildWalker, buildTitan } from './EnemyModels.js';
import { audio } from '../core/Audio.js';
import { bus } from '../core/Events.js';
import { clamp, rand, damp, dampAngle, lerp, pick } from '../core/MathUtil.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

const TYPES = {
  drone: { hp: 55, speed: 46, credits: 60, name: 'DRONE VESPA', build: buildDrone },
  gunship: { hp: 420, speed: 60, credits: 220, name: 'CANNONIERA CORVO', build: buildGunship },
  walker: { hp: 600, speed: 7, credits: 260, name: 'CAMMINATORE RAGNO', build: buildWalker },
  titan: { hp: 9000, speed: 5, credits: 3000, name: 'TITAN', build: buildTitan },
};

class Enemy {
  constructor(game, type, pos, opts = {}) {
    this.g = game;
    this.type = type;
    const T = TYPES[type];
    this.name = opts.name || T.name;
    const model = T.build();
    this.model = model;
    this.root = model.root;
    this.parts = model.parts;
    this.radius = model.radius;
    this.maxHp = Math.round(T.hp * (opts.hpScale || 1));
    this.hp = this.maxHp;
    this.speed = T.speed * (opts.speedScale || 1);
    this.credits = T.credits;
    this.pos = this.root.position;
    this.pos.copy(pos);
    this.vel = new THREE.Vector3();
    this.home = pos.clone();
    this.alive = true;
    this.lockable = true;
    this.passive = !!opts.passive;
    this.state = 'patrol';
    this.stateTime = 0;
    this.reaction = 0;
    this.fireCd = rand(1, 3);
    this.burst = 0;
    this.burstCd = 0;
    this.losTimer = rand(0, 0.5);
    this.los = false;
    this.flash = 0;
    this.yaw = rand(0, 6.28);
    this.orbitA = rand(0, 6.28);
    this.orbitR = rand(55, 110);
    this.orbitH = rand(-10, 30);
    this.path = opts.path || null;
    this.pathI = 0;
    this.tag = opts.tag || null;
    this.target = opts.target || null;   // bersaglio alternativo (es. relè da difendere)
    this.t = rand(0, 10);
    game.scene.add(this.root);
  }

  hitFlash() {
    this.flash = 0.08;
  }

  damage(amount, hitPos, kind) {
    if (!this.alive) return;
    this.hp -= amount;
    this.hitFlash();
    if (this.state === 'patrol') { this.state = 'alert'; this.reaction = 0.2; }
    if (this.hp <= 0) this.die();
  }

  die() {
    this.alive = false;
    this.g.enemies.onKilled(this);
    this.g.fx.explosion(this.pos, this.type === 'drone' ? 1.3 : 2.6);
    this.g.scene.remove(this.root);
  }

  // Bersaglio corrente (giocatore o obiettivo da difendere).
  aimTarget() {
    const p = this.g.player;
    if (this.target && this.target.alive) {
      const dp = this.pos.distanceTo(p.pos);
      if (dp > 140 || this.preferTarget) return this.target;
    }
    return p.alive ? p : null;
  }

  perceive(dt, rangeIn, rangeOut) {
    const tgt = this.aimTarget();
    if (!tgt) return false;
    const d = this.pos.distanceTo(tgt.pos);
    this.losTimer -= dt;
    if (this.losTimer <= 0) {
      this.losTimer = 0.4 + Math.random() * 0.2; // raycast scaglionati
      if (d < rangeOut) {
        _v.copy(tgt.pos).sub(this.pos);
        const len = _v.length();
        const hit = this.g.city.raycast(this.pos, _v.divideScalar(len), len - (tgt.radius || 1) - 1);
        this.los = !hit;
      } else this.los = false;
    }
    if (this.state === 'patrol' && d < rangeIn && this.los) { this.state = 'alert'; this.reaction = rand(0.25, 0.5); }
    if ((this.state === 'attack' || this.state === 'alert') && d > rangeOut) { this.state = 'patrol'; this.stateTime = 0; }
    return d;
  }

  // Steering con priorità: prima evita gli edifici, poi insegue l'obiettivo.
  steer(desired, dt, accel = 30) {
    const sp = this.vel.length();
    const ahead = Math.max(18, sp * 1.2);
    if (sp > 1) {
      _u.copy(this.vel).divideScalar(sp);
      const hit = this.g.city.raycast(this.pos, _u, ahead);
      if (hit) {
        _w.set(hit.nx, hit.ny, hit.nz).multiplyScalar(this.speed * 1.5).add(_v.set(0, this.speed * 0.8, 0));
        desired.copy(_w);
      }
    }
    if (this.pos.y < 12) desired.y = Math.max(desired.y, 15);
    _v.copy(desired).sub(this.vel);
    const l = _v.length();
    if (l > accel * dt) _v.multiplyScalar((accel * dt) / l);
    this.vel.add(_v);
    this.pos.addScaledVector(this.vel, dt);
    this.g.city.collideSphere(this.pos, this.radius * 0.8);
    if (this.pos.y < 3) this.pos.y = 3;
  }

  fireAt(tgtPos, from, speed = 150, dmg = 6, spread = 0.03) {
    // Mira predittiva con errore: il giocatore può schivare.
    const p = this.g.player;
    _v.copy(tgtPos);
    if (tgtPos === p.pos) {
      const t = this.pos.distanceTo(p.pos) / speed;
      _v.addScaledVector(p.vel, t * 0.7);
    }
    _v.sub(from).normalize();
    _v.x += rand(-spread, spread); _v.y += rand(-spread, spread); _v.z += rand(-spread, spread);
    this.g.projectiles.fireBolt(from, _v, { enemy: true, speed, dmg, life: 4, owner: this });
    audio.play('enemyShot', from, 0.7);
  }

  updateVisualFlash(dt) {
    if (this.flash > 0 || this._flashOn) {
      this.flash -= dt;
      const on = this.flash > 0;
      if (on !== this._flashOn) {
        this._flashOn = on;
        for (const k of ['hull', 'accent', 'dark']) this.model.mats[k].emissive.setRGB(on ? 0.9 : 0, on ? 0.9 : 0, on ? 0.9 : 0);
      }
    }
  }
}

class Drone extends Enemy {
  update(dt) {
    this.t += dt;
    this.stateTime += dt;
    const P = this.g.player;
    const d = this.perceive(dt, 380, 560);
    const tgt = this.aimTarget();
    const desired = _w.set(0, 0, 0);
    if (this.path) {
      // Volo scortato lungo un percorso.
      const wp = this.path[this.pathI % this.path.length];
      desired.copy(wp).sub(this.pos);
      if (desired.length() < 30) this.pathI++;
      desired.setLength(this.speed);
    } else if (this.state === 'patrol' || !tgt) {
      this.orbitA += dt * 0.3;
      desired.set(this.home.x + Math.cos(this.orbitA) * 80, this.home.y + Math.sin(this.t * 0.5) * 10, this.home.z + Math.sin(this.orbitA) * 80).sub(this.pos);
      desired.setLength(Math.min(this.speed * 0.5, desired.length()));
    } else {
      if (this.state === 'alert') { this.reaction -= dt; if (this.reaction <= 0) this.state = 'attack'; }
      // Orbita attorno al bersaglio con quota variabile.
      this.orbitA += dt * (0.35 + (this.orbitR < 80 ? 0.2 : 0));
      const r = tgt === P ? this.orbitR : 45;
      desired.set(tgt.pos.x + Math.cos(this.orbitA) * r, Math.max(20, tgt.pos.y + this.orbitH), tgt.pos.z + Math.sin(this.orbitA) * r).sub(this.pos);
      const dl = desired.length();
      desired.setLength(Math.min(this.speed, dl * 1.2));
      // Fuoco a raffiche.
      if (this.state === 'attack' && !this.passive && this.los) {
        this.fireCd -= dt;
        if (this.fireCd <= 0 && this.burst <= 0) { this.burst = 3; this.burstCd = 0; this.fireCd = rand(2.2, 4); }
        if (this.burst > 0) {
          this.burstCd -= dt;
          if (this.burstCd <= 0) {
            this.burst--; this.burstCd = 0.16;
            const from = this.parts.eye.getWorldPosition(new THREE.Vector3());
            this.fireAt(tgt.pos, from, 160, tgt === P ? 5 : 8, 0.025);
          }
        }
      }
    }
    if (this.passive) desired.multiplyScalar(0.3);
    this.steer(desired, dt, 40);
    // Orientamento verso il bersaglio o la direzione di volo.
    const look = tgt && this.state !== 'patrol' ? _v.copy(tgt.pos).sub(this.pos) : _v.copy(this.vel);
    this.yaw = dampAngle(this.yaw, Math.atan2(look.x, look.z), 5, dt);
    this.root.rotation.set(clamp(this.vel.length() * 0.008, 0, 0.35), this.yaw, Math.sin(this.t * 2) * 0.05, 'YXZ');
    for (const r of this.parts.rotors) r.rotation.y += dt * 50;
    this.updateVisualFlash(dt);
  }
}

class Gunship extends Enemy {
  update(dt) {
    this.t += dt;
    const P = this.g.player;
    this.perceive(dt, 650, 900);
    const tgt = this.aimTarget();
    const desired = _w.set(0, 0, 0);
    if (this.path) {
      const wp = this.path[Math.min(this.pathI, this.path.length - 1)];
      desired.copy(wp).sub(this.pos);
      if (desired.length() < 40) { this.pathI++; if (this.pathI >= this.path.length) { this.pathI = 0; } }
      desired.setLength(this.speed);
      this.lookDir = desired;
    } else if (tgt) {
      this.orbitA += dt * 0.18;
      const r = 160;
      desired.set(tgt.pos.x + Math.cos(this.orbitA) * r, Math.max(60, tgt.pos.y + 40), tgt.pos.z + Math.sin(this.orbitA) * r).sub(this.pos);
      desired.setLength(Math.min(this.speed, desired.length()));
    } else {
      this.orbitA += dt * 0.1;
      desired.set(this.home.x + Math.cos(this.orbitA) * 200, this.home.y, this.home.z + Math.sin(this.orbitA) * 200).sub(this.pos).setLength(this.speed * 0.5);
    }
    if (this.state === 'alert') { this.reaction -= dt; if (this.reaction <= 0) this.state = 'attack'; }
    if (tgt && this.state === 'attack' && this.los && !this.passive) {
      this.fireCd -= dt;
      if (this.fireCd <= 0) {
        this.fireCd = rand(3.5, 6);
        if (Math.random() < 0.55 && tgt === P) {
          for (let i = 0; i < 2; i++) {
            const from = this.root.localToWorld(new THREE.Vector3(i ? 3.2 : -3.2, -0.5, 1));
            setTimeout(() => this.alive && this.g.projectiles.fireMissile(from, _v.set(rand(-0.3, 0.3), 0.3, 1).applyQuaternion(this.root.quaternion), P, { enemy: true, dmg: 22, speed: 40, turn: 1.5 }), i * 400);
          }
        } else {
          for (let i = 0; i < 6; i++) setTimeout(() => {
            if (!this.alive) return;
            const from = this.root.localToWorld(new THREE.Vector3(i % 2 ? 1.3 : -1.3, -0.5, 3.4));
            this.fireAt(tgt.pos, from, 190, tgt === P ? 7 : 12, 0.03);
          }, i * 120);
        }
      }
    }
    this.steer(desired, dt, 25);
    const fwd = this.vel.lengthSq() > 4 ? this.vel : _v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const prev = this.yaw;
    this.yaw = dampAngle(this.yaw, Math.atan2(fwd.x, fwd.z), 2.5, dt);
    const bank = clamp((prev - this.yaw) / Math.max(dt, 1e-4) * 0.8, -0.7, 0.7);
    this.root.rotation.set(-clamp(this.vel.y * 0.01, -0.3, 0.3), this.yaw, damp(this.root.rotation.z, bank, 3, dt), 'YXZ');
    if (Math.random() < 0.6) {
      for (const e of this.parts.engines) this.g.fx.fireTrail(e.getWorldPosition(_u), 1.6);
    }
    if (this.hp < this.maxHp * 0.4 && Math.random() < 0.4) this.g.fx.smokeTrail(this.pos, 2.5, true);
    this.updateVisualFlash(dt);
  }
}

class Walker extends Enemy {
  constructor(...args) {
    super(...args);
    this.pos.y = 0;
    this.radius = 4.5;
    this.center = new THREE.Vector3();
    this.goal = this.home.clone();
    this.turretYaw = 0;
  }
  get aimPos() { return this.parts.turret.getWorldPosition(new THREE.Vector3()); }
  update(dt) {
    this.t += dt;
    const P = this.g.player;
    const d = this.perceive(dt, 420, 600);
    const tgt = this.aimTarget();
    if (this.state === 'alert') { this.reaction -= dt; if (this.reaction <= 0) this.state = 'attack'; }
    // Si muove lentamente verso il bersaglio lungo il terreno.
    const goal = tgt && this.state !== 'patrol' ? tgt.pos : this.goal;
    _v.set(goal.x - this.pos.x, 0, goal.z - this.pos.z);
    const dist = _v.length();
    const moving = dist > 60;
    if (moving) {
      _v.divideScalar(dist);
      this.yaw = dampAngle(this.yaw, Math.atan2(_v.x, _v.z), 1.2, dt);
      const step = this.speed * dt;
      const nx = this.pos.x + Math.sin(this.yaw) * step, nz = this.pos.z + Math.cos(this.yaw) * step;
      const test = _w.set(nx, 4, nz);
      const hit = this.g.city.collideSphere(test, 4);
      if (!hit.hit) { this.pos.x = nx; this.pos.z = nz; } else this.yaw += dt * 1.5;
    }
    this.root.rotation.y = this.yaw;
    // Andatura: le zampe oscillano in coppie diagonali.
    const gait = moving ? this.t * 3.2 : 0;
    for (const L of this.parts.legs) {
      const s = Math.sin(gait + L.phase);
      L.hip.rotation.set(-0.5 * L.sz + s * 0.35 * (moving ? 1 : 0), 0, -0.6 * L.sx);
      L.knee.rotation.set(0.9 * L.sz + Math.max(0, -Math.cos(gait + L.phase)) * 0.4 * (moving ? 1 : 0), 0, 1.0 * L.sx);
    }
    this.parts.hull.position.y = 4.2 + (moving ? Math.abs(Math.sin(gait)) * 0.25 : 0);
    // Torretta.
    if (tgt && this.state === 'attack') {
      const tp = this.aimPos;
      _v.copy(tgt.pos).sub(tp);
      const want = Math.atan2(_v.x, _v.z) - this.yaw;
      this.turretYaw = dampAngle(this.turretYaw, want, 2.5, dt);
      this.parts.turret.rotation.y = this.turretYaw;
      this.fireCd -= dt;
      if (this.fireCd <= 0 && this.los && !this.passive) {
        this.fireCd = rand(1.6, 2.6);
        for (const sx of [1, -1]) {
          const from = this.parts.turret.localToWorld(new THREE.Vector3(0.55 * sx, 0, 3.7));
          this.fireAt(tgt.pos, from, 130, tgt === P ? 10 : 16, 0.02);
        }
        this.g.fx.muzzle(this.parts.turret.localToWorld(new THREE.Vector3(0, 0, 3.7)), 0xff7030);
      }
    }
    this.root.updateMatrixWorld();
    this.center.copy(this.pos).setY(5);
    this.updateVisualFlash(dt);
  }
}

// Il Titan registra "proxy" sferici per testa, torso e gambe: un unico pool di vita.
class TitanProxy {
  constructor(titan, node, offset, radius, lockable) {
    this.titan = titan; this.node = node; this.offset = offset; this.radius = radius; this.lockable = lockable;
    this.pos = new THREE.Vector3();
    this.name = titan.name;
  }
  get alive() { return this.titan.alive && this.titan.active; }
  get hp() { return this.titan.hp; }
  get maxHp() { return this.titan.maxHp; }
  get type() { return 'titanPart'; }
  update() { this.node.localToWorld(this.pos.copy(this.offset)); }
  damage(a, p, k) { this.titan.damage(a, p, k); }
}

class Titan extends Enemy {
  constructor(...args) {
    super(...args);
    this.pos.y = 0;
    this.lockable = false;
    this.active = false;
    this.phase = 1;
    this.attackCd = 3;
    this.attack = null;
    this.attackT = 0;
    this.walkT = 0;
    this.summoned = { 60: false, 30: false };
    this.root.scale.setScalar(1.0);
    const P = this.parts;
    this.proxies = [
      new TitanProxy(this, P.torso, new THREE.Vector3(0, 5, 0), 7.5, true),
      new TitanProxy(this, P.head, new THREE.Vector3(0, 0, 0), 2.6, false),
      new TitanProxy(this, P.pelvis, new THREE.Vector3(0, -3, 0), 5, false),
      new TitanProxy(this, P.legs[0].knee, new THREE.Vector3(0, -2, 0), 2.8, false),
      new TitanProxy(this, P.legs[1].knee, new THREE.Vector3(0, -2, 0), 2.8, false),
    ];
    this.laser = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.laser.visible = false;
    this.g.scene.add(this.laser);
    this.corePos = new THREE.Vector3();
  }
  damage(amount, hitPos, kind) {
    if (!this.alive || !this.active) return;
    this.parts.core.getWorldPosition(this.corePos);
    if (hitPos && hitPos.distanceTo(this.corePos) < 4.5) { amount *= 2; bus.emit('weakPoint', {}); }
    this.hp -= amount;
    this.hitFlash();
    const f = this.hp / this.maxHp;
    if (f < 0.6 && this.phase === 1) { this.phase = 2; bus.emit('bossPhase', { phase: 2 }); audio.play('bossRoar'); }
    if (f < 0.3 && this.phase === 2) { this.phase = 3; bus.emit('bossPhase', { phase: 3 }); audio.play('bossRoar'); }
    for (const th of [60, 30]) if (!this.summoned[th] && f * 100 < th) { this.summoned[th] = true; this.g.enemies.spawnSquad(this.pos.clone().setY(90), 4, 'drone'); }
    if (this.hp <= 0) this.die();
  }
  die() {
    this.alive = false;
    this.laser.visible = false;
    this.g.enemies.onKilled(this);
    // Sequenza di esplosioni a catena, poi crollo e deflagrazione finale.
    const P = this.parts;
    const spots = [P.head, P.torso, P.arms[0].el, P.arms[1].el, P.pelvis, P.legs[0].knee, P.legs[1].knee];
    spots.forEach((n, i) => setTimeout(() => this.g.fx.explosion(n.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(rand(-3, 3), rand(-2, 3), rand(-3, 3))), 2.2), i * 260));
    this.dying = 2.6;
    this.g.enemies.dyingTitan = this;
  }
  updateDeath(dt) {
    this.dying -= dt;
    this.root.rotation.x = lerp(this.root.rotation.x, -0.5, dt * 0.8);
    this.root.position.y -= dt * 2.5;
    if (this.dying <= 0) {
      this.g.fx.explosion(this.parts.torso.getWorldPosition(new THREE.Vector3()), 6);
      this.g.rig.addTrauma(1);
      this.g.scene.remove(this.root);
      this.g.scene.remove(this.laser);
      this.g.enemies.dyingTitan = null;
      bus.emit('titanDestroyed', {});
    }
  }

  update(dt) {
    this.t += dt;
    const P = this.parts, pl = this.g.player;
    for (const p of this.proxies) p.update();
    if (!this.active) { this.updateVisualFlash(dt); return; }
    const toP = _v.copy(pl.pos).sub(this.pos); toP.y = 0;
    const dist = toP.length();
    // Si gira lentamente verso il giocatore e cammina verso il centro dell'arena.
    this.yaw = dampAngle(this.yaw, Math.atan2(toP.x, toP.z), 0.6 + this.phase * 0.2, dt);
    this.root.rotation.y = this.yaw;
    const center = this.home;
    const moving = dist > 70 && this.pos.distanceTo(center) < 110;
    if (moving) {
      this.walkT += dt * (0.9 + this.phase * 0.25);
      this.pos.x += Math.sin(this.yaw) * this.speed * dt * (1 + this.phase * 0.3);
      this.pos.z += Math.cos(this.yaw) * this.speed * dt * (1 + this.phase * 0.3);
      if (Math.sin(this.walkT * 2) > 0.98 && !this._stomped) { this._stomped = true; this.g.rig.addTrauma(0.25 * clamp(1 - dist / 300, 0, 1)); audio.play('land', this.pos, 2); }
      if (Math.sin(this.walkT * 2) < 0.5) this._stomped = false;
    }
    for (const L of P.legs) {
      const s = Math.sin(this.walkT * 2 + (L.sx > 0 ? 0 : Math.PI));
      L.hip.rotation.x = moving ? s * 0.35 : damp(L.hip.rotation.x, 0, 2, dt);
      L.knee.rotation.x = moving ? Math.max(0, -s) * 0.55 : damp(L.knee.rotation.x, 0, 2, dt);
    }
    P.pelvis.position.y = 13 + (moving ? Math.abs(Math.cos(this.walkT * 2)) * 0.4 : 0);
    P.torso.rotation.y = Math.sin(this.t * 0.6) * 0.1;
    // Testa e braccia mirano al giocatore.
    const headWorld = P.head.getWorldPosition(_w);
    const dy = pl.pos.y - headWorld.y;
    P.head.rotation.x = clamp(-Math.atan2(dy, dist), -0.8, 0.6);
    const armPitch = clamp(-Math.PI / 2 - Math.atan2(dy + 8, dist), -2.9, -0.3);
    for (const A of P.arms) A.sh.rotation.x = damp(A.sh.rotation.x, this.attack === 'barrage' ? armPitch : -0.3, 3, dt);
    const pulse = 3 + Math.sin(this.t * 6) * 1.5 + (this.phase - 1) * 1.5;
    this.model.mats.core.color.setRGB(pulse, pulse * 0.12, pulse * 0.04);
    if (this.hp < this.maxHp * 0.5 && Math.random() < 0.5) {
      this.g.fx.smokeTrail(P.torso.localToWorld(new THREE.Vector3(rand(-5, 5), rand(4, 9), rand(-3, 3))), 4, true);
      if (Math.random() < 0.2) this.g.fx.impact(P.torso.localToWorld(new THREE.Vector3(rand(-5, 5), rand(2, 9), 3.2)), new THREE.Vector3(0, 0, 1).applyQuaternion(this.root.quaternion), [3, 1.4, 0.4]);
    }
    this._attacks(dt, pl, dist);
    this.updateVisualFlash(dt);
  }

  _attacks(dt, pl, dist) {
    const P = this.parts;
    if (!this.attack) {
      this.attackCd -= dt;
      if (this.attackCd <= 0) {
        const opts = this.phase === 1 ? ['barrage', 'barrage', 'missiles'] : this.phase === 2 ? ['barrage', 'missiles', 'laser'] : ['laser', 'missiles', 'barrage', 'laser'];
        if (pl.pos.y < 14 && dist < 70) opts.push('stomp', 'stomp');
        this.attack = pick(opts);
        this.attackT = 0;
        this.shots = 0;
        if (this.attack === 'laser') bus.emit('bossTelegraph', { kind: 'laser' });
        if (this.attack === 'missiles') bus.emit('bossTelegraph', { kind: 'missiles' });
      }
      return;
    }
    this.attackT += dt;
    const rate = 1 + (this.phase - 1) * 0.35;
    if (this.attack === 'barrage') {
      if (this.attackT > 0.6 && this.shots < 14 * rate && this.attackT > 0.6 + this.shots * 0.14 / rate) {
        const A = P.arms[this.shots % 2];
        const from = A.muzzle.getWorldPosition(new THREE.Vector3());
        this.fireAt(pl.pos, from, 140, 9, 0.05);
        this.g.fx.muzzle(from, 0xff6030);
        this.shots++;
      }
      if (this.attackT > 3.2) this._endAttack();
    } else if (this.attack === 'missiles') {
      if (this.attackT > 0.8 && this.shots < 4 + this.phase * 2 && this.attackT > 0.8 + this.shots * 0.25) {
        const pod = P.pods[this.shots % 2];
        const from = pod.getWorldPosition(new THREE.Vector3());
        this.g.projectiles.fireMissile(from, new THREE.Vector3(rand(-0.5, 0.5), 1, rand(-0.5, 0.5)).normalize(), pl, { enemy: true, dmg: 20, speed: 35, turn: 1.4 + this.phase * 0.2 });
        this.shots++;
      }
      if (this.attackT > 3.5) this._endAttack();
    } else if (this.attack === 'laser') {
      // Telegrafo (raggio sottile) e poi raggio letale che spazza verso il giocatore.
      const from = P.head.localToWorld(new THREE.Vector3(0, 0.15, 1.8));
      if (!this.laserDir) this.laserDir = new THREE.Vector3().copy(pl.pos).sub(from).normalize();
      const want = _u.copy(pl.pos).sub(from).normalize();
      this.laserDir.lerp(want, dt * (this.attackT < 1.2 ? 3 : 0.9 + this.phase * 0.15)).normalize();
      const wall = this.g.city.raycast(from, this.laserDir, 800);
      const len = wall ? wall.dist : 800;
      this.laser.visible = true;
      this.laser.position.copy(from);
      this.laser.lookAt(_w.copy(from).add(this.laserDir));
      const firing = this.attackT > 1.2;
      const w = firing ? 1.1 + Math.sin(this.t * 40) * 0.15 : 0.08;
      this.laser.scale.set(w, w, len);
      this.laser.material.opacity = firing ? 1 : 0.6;
      if (firing) {
        const end = _w.copy(from).addScaledVector(this.laserDir, len);
        if (wall && Math.random() < 0.8) this.g.fx.impact(end, new THREE.Vector3(wall.nx, wall.ny, wall.nz), [3, 1, 0.3], true);
        // Danno se il giocatore è vicino alla linea del raggio.
        const ap = _u.copy(pl.pos).sub(from);
        const along = clamp(ap.dot(this.laserDir), 0, len);
        const closest = from.clone().addScaledVector(this.laserDir, along);
        if (closest.distanceTo(pl.pos) < 2.6) this.g.projectiles.onPlayerHit?.(45 * dt, from);
        this.g.rig.rumble = Math.max(this.g.rig.rumble, 0.3);
      }
      if (this.attackT > 4.2) { this.laser.visible = false; this.laserDir = null; this._endAttack(); }
    } else if (this.attack === 'stomp') {
      P.pelvis.position.y = 13 - Math.sin(clamp(this.attackT / 1.2, 0, 1) * Math.PI) * 2.5;
      if (this.attackT > 1.2 && !this.stomped) {
        this.stomped = true;
        const c = this.pos.clone().setY(0.5);
        this.g.fx.dust(c, 4);
        this.g.fx.ring(c, 90, 0.9, 0xffb070, UP);
        this.g.fx.explosion(c, 1.5, { debris: true });
        this.g.rig.addTrauma(0.8);
        const d = pl.pos.distanceTo(c);
        if (d < 80 && pl.pos.y < 16) this.g.projectiles.onPlayerHit?.(30 * (1 - d / 80) + 8, c);
      }
      if (this.attackT > 2) { this.stomped = false; this._endAttack(); }
    }
  }
  _endAttack() {
    this.attack = null;
    this.attackCd = rand(1.5, 3) / (1 + (this.phase - 1) * 0.4);
  }
}

const CLASSES = { drone: Drone, gunship: Gunship, walker: Walker, titan: Titan };

export class EnemyManager {
  constructor(game) {
    this.g = game;
    this.list = [];
    this.targets = [];
    this.kills = 0;
    this.dyingTitan = null;
    this.onKill = null;
  }
  spawn(type, pos, opts = {}) {
    const e = new CLASSES[type](this.g, type, pos, opts);
    this.list.push(e);
    this._rebuild();
    return e;
  }
  spawnSquad(center, n, type = 'drone', opts = {}) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out.push(this.spawn(type, center.clone().add(new THREE.Vector3(Math.cos(a) * 25, rand(-5, 10), Math.sin(a) * 25)), opts));
    }
    return out;
  }
  _rebuild() {
    this.targets = [];
    for (const e of this.list) {
      if (!e.alive) continue;
      if (e.proxies) this.targets.push(...e.proxies);
      else this.targets.push(e);
    }
    this.g.projectiles.targets = this.targets;
  }
  onKilled(e) {
    this.kills++;
    this.onKill?.(e);
    bus.emit('enemyKilled', { enemy: e });
    this._dirty = true;
  }
  count(type = null, tag = null) {
    return this.list.filter((e) => e.alive && (!type || e.type === type) && (!tag || e.tag === tag)).length;
  }
  update(dt) {
    for (const e of this.list) if (e.alive) e.update(dt);
    if (this.dyingTitan) this.dyingTitan.updateDeath(dt);
    if (this._dirty) { this.list = this.list.filter((e) => e.alive); this._rebuild(); this._dirty = false; }
  }
  clear() {
    for (const e of this.list) { this.g.scene.remove(e.root); if (e.laser) this.g.scene.remove(e.laser); }
    if (this.dyingTitan) this.g.scene.remove(this.dyingTitan.root);
    this.dyingTitan = null;
    this.list = [];
    this.kills = 0;
    this._rebuild();
  }
}
