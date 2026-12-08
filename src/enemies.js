import * as THREE from 'three';
import { CITY_R } from './world.js';
import { segPointDist2, segClosest } from './weapons.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _n = new THREE.Vector3();
const _hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), kind: null };

export class Enemies {
  constructor(scene, template, world, particles, sfx, weapons) {
    this.scene = scene;
    this.template = template;
    this.world = world;
    this.particles = particles;
    this.sfx = sfx;
    this.weapons = weapons;
    this.list = [];
    this.wave = 0;
    this.waveTimer = 4;
    this.killed = 0;

    template.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        if (o.material.name === 'Eye') o.material.emissiveIntensity = 9;
      }
    });
    // variante pesante: piastre rosso scuro
    this.heavyMats = new Map();
    template.traverse((o) => {
      if (o.isMesh && o.material.name === 'Plate' && !this.heavyMats.has(o.material)) {
        const m = o.material.clone();
        m.color.set(0x5a0a12);
        m.emissive = new THREE.Color(0x400008);
        m.emissiveIntensity = 0.6;
        this.heavyMats.set(o.material, m);
      }
    });
  }

  get alive() { return this.list.filter((d) => d.alive).length; }

  spawnDrone(heavy, pos) {
    const obj = this.template.clone(true);
    if (heavy) {
      obj.traverse((o) => { if (o.isMesh && this.heavyMats.has(o.material)) o.material = this.heavyMats.get(o.material); });
      obj.scale.setScalar(1.9);
    }
    const rotors = [];
    for (let i = 0; i < 4; i++) rotors.push(obj.getObjectByName('Rotor_' + i));
    const guns = [obj.getObjectByName('FX_Gun_L'), obj.getObjectByName('FX_Gun_R')];
    obj.position.copy(pos);
    this.scene.add(obj);
    const d = {
      obj, rotors, guns, heavy, alive: true,
      pos: obj.position, vel: new THREE.Vector3(),
      hp: heavy ? 14 : 3, maxHp: heavy ? 14 : 3,
      radius: heavy ? 2.4 : 1.3,
      fireCd: 1.5 + Math.random() * 2,
      burst: 0, burstCd: 0,
      orbit: Math.random() * Math.PI * 2,
      orbitDir: Math.random() < 0.5 ? -1 : 1,
      orbitR: heavy ? 55 + Math.random() * 20 : 28 + Math.random() * 22,
      altOff: heavy ? 18 + Math.random() * 20 : 4 + Math.random() * 22,
      home: pos.clone(),
      alert: false,
      flash: 0,
      yaw: 0,
      lock: 0,
    };
    this.list.push(d);
    return d;
  }

  spawnWave(player) {
    this.wave++;
    const light = Math.min(4 + this.wave * 2, 16);
    const heavy = Math.min(Math.floor(this.wave / 2), 4);
    for (let i = 0; i < light + heavy; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 320 + Math.random() * 260;
      const pos = new THREE.Vector3(player.pos.x + Math.cos(a) * r, 0, player.pos.z + Math.sin(a) * r);
      const rr = Math.hypot(pos.x, pos.z);
      if (rr > CITY_R + 150) pos.multiplyScalar((CITY_R + 150) / rr);
      pos.y = Math.max(70, player.pos.y + 20 + Math.random() * 90);
      for (let k = 0; k < 8 && this.world.insideBuilding(pos, 4); k++) pos.y += 40;
      const fl = this.world.floorAt(pos.x, pos.y + 500, pos.z);
      if (pos.y < fl + 25) pos.y = fl + 25;
      this.spawnDrone(i >= light, pos);
    }
    return { light, heavy };
  }

  /** primo drone colpito dal segmento p0-p1 */
  segmentHit(p0, p1, extra = 0) {
    let best = null;
    const len = p0.distanceTo(p1);
    const o = {};
    for (const d of this.list) {
      if (!d.alive) continue;
      const r = d.radius + extra;
      const d2 = segPointDist2(p0, p1, d.pos, o);
      if (d2 < r * r) {
        const dist = o.t * len;
        if (!best || dist < best.dist) best = { drone: d, dist, point: segClosest.clone() };
      }
    }
    return best;
  }

  raycast(o, dir, maxDist) {
    let best = null;
    for (const d of this.list) {
      if (!d.alive) continue;
      _v.subVectors(d.pos, o);
      const t = _v.dot(dir);
      if (t < 0 || t > maxDist) continue;
      const perp2 = _v.lengthSq() - t * t;
      if (perp2 < d.radius * d.radius * 1.4 && (!best || t < best.dist)) best = { drone: d, dist: t };
    }
    return best;
  }

  kill(d) {
    d.alive = false;
    this.scene.remove(d.obj);
    this.killed++;
  }

  update(dt, player, game) {
    const world = this.world;
    for (const d of this.list) {
      if (!d.alive) continue;
      const toP = _v.subVectors(player.pos, d.pos);
      const dist = toP.length();
      if (dist < 450 || d.hp < d.maxHp) d.alert = true;
      const maxSpeed = d.heavy ? 22 : 34;
      const target = _w;
      if (d.alert && !player.dead) {
        d.orbit += dt * d.orbitDir * (d.heavy ? 0.25 : 0.55);
        target.set(Math.cos(d.orbit) * d.orbitR, d.altOff, Math.sin(d.orbit) * d.orbitR).add(player.pos);
      } else {
        d.orbit += dt * 0.25;
        target.set(Math.cos(d.orbit) * 70, Math.sin(d.orbit * 2) * 10, Math.sin(d.orbit) * 70).add(d.home);
      }
      const to = target.sub(d.pos);
      const tl = to.length();
      const desired = to.multiplyScalar(Math.min(maxSpeed, tl * 0.8) / Math.max(tl, 0.001));
      d.vel.lerp(desired, 1 - Math.exp(-1.6 * dt));
      d.pos.addScaledVector(d.vel, dt);
      if (world.collideSphere(d.pos, d.radius + 1, _n)) {
        const vn = d.vel.dot(_n);
        if (vn < 0) d.vel.addScaledVector(_n, -vn);
        d.vel.y += 25 * dt;
      }
      const fl = world.floorAt(d.pos.x, d.pos.y, d.pos.z);
      if (d.pos.y < fl + 5) { d.pos.y = fl + 5; d.vel.y = Math.max(d.vel.y, 2); }

      // orientamento: guarda il giocatore se in allerta, altrimenti la direzione di moto
      const look = d.alert ? toP : d.vel;
      const tyaw = Math.atan2(-look.x, -look.z);
      let dy = tyaw - d.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      d.yaw += dy * (1 - Math.exp(-5 * dt));
      d.obj.rotation.set(THREE.MathUtils.clamp(-d.vel.dot(_n.set(-Math.sin(d.yaw), 0, -Math.cos(d.yaw))) * 0.012, -0.4, 0.4), d.yaw, 0, 'YXZ');
      for (const r of d.rotors) r.rotation.y += dt * 45;

      if (d.flash > 0) {
        d.flash -= dt;
        const s = (d.heavy ? 1.9 : 1) * (1 + Math.max(0, d.flash) * 0.6);
        d.obj.scale.setScalar(s);
      }
      if (d.hp < d.maxHp * 0.4 && Math.random() < 0.3) this.particles.smokePuff(d.pos, d.radius * 0.6, 1.4, 0.25);

      // fuoco
      if (d.alert && !player.dead) {
        d.fireCd -= dt;
        if (d.burst > 0) {
          d.burstCd -= dt;
          if (d.burstCd <= 0) { this._shoot(d, player, dist); d.burst--; d.burstCd = 0.13; }
        } else if (d.fireCd <= 0 && dist < 280) {
          d.fireCd = d.heavy ? 2.8 + Math.random() : 1.3 + Math.random() * 1.6;
          d.guns[0].getWorldPosition(_n);
          const dirToP = _w.subVectors(player.pos, _n).normalize();
          if (world.raycast(_n, dirToP, dist, _hit) >= dist - 3) {
            if (d.heavy) { d.burst = 4; d.burstCd = 0; } else this._shoot(d, player, dist);
          }
        }
      }
    }
    // compatta la lista
    if (this.list.some((d) => !d.alive)) this.list = this.list.filter((d) => d.alive);

    // ondate
    if (this.list.length === 0) {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        const w = this.spawnWave(player);
        this.waveTimer = 8;
        game.onWave(this.wave, w);
      }
    }
  }

  _shoot(d, player, dist) {
    const gun = d.guns[Math.random() < 0.5 ? 0 : 1];
    const from = gun.getWorldPosition(new THREE.Vector3());
    const speed = d.heavy ? 80 : 95;
    const t = dist / speed;
    const aim = player.pos.clone().addScaledVector(player.vel, t * 0.75);
    const dir = aim.sub(from).normalize();
    const spread = d.heavy ? 0.04 : 0.06;
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();
    this.weapons.fireBolt(from, dir, true, speed, d.heavy ? 6 : 4);
    this.particles.trail(from, _n.set(0, 0, 0), [3, 1, 0.2], 1.5, 0.1);
    this.sfx.enemyShot(dist);
  }

  clear() {
    for (const d of this.list) this.scene.remove(d.obj);
    this.list.length = 0;
  }
}
