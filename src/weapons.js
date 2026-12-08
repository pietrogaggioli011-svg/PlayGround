import * as THREE from 'three';

const Y = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), kind: null };

function glowMat(r, g, b, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
}

const _sa = new THREE.Vector3();
const _sd = new THREE.Vector3();
export const segClosest = new THREE.Vector3();

/** distanza^2 tra un segmento [p0,p1] e un punto c; out.t = parametro, segClosest = punto più vicino */
export function segPointDist2(p0, p1, c, out) {
  _sd.subVectors(p1, p0);
  const len2 = _sd.lengthSq();
  let t = len2 > 0 ? _sa.subVectors(c, p0).dot(_sd) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  segClosest.copy(p0).addScaledVector(_sd, t);
  if (out) out.t = t;
  return segClosest.distanceToSquared(c);
}

export class Weapons {
  constructor(scene, world, particles, sfx) {
    this.scene = scene;
    this.world = world;
    this.particles = particles;
    this.sfx = sfx;
    this.bolts = [];
    this.missiles = [];

    const boltGeo = new THREE.CapsuleGeometry(0.13, 2.6, 2, 8);
    const boltCore = new THREE.CapsuleGeometry(0.06, 2.2, 2, 6);
    this.matPlayer = [glowMat(0.4, 1.8, 3.0, 0.85), glowMat(3, 3, 3)];
    this.matEnemy = [glowMat(3.0, 0.7, 0.12, 0.9), glowMat(3, 2, 1)];
    this.pool = [];
    for (let i = 0; i < 140; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(boltGeo, this.matPlayer[0]), new THREE.Mesh(boltCore, this.matPlayer[1]));
      g.visible = false;
      g.children.forEach((m) => { m.renderOrder = 4; m.frustumCulled = false; });
      scene.add(g);
      this.pool.push(g);
    }

    // micro-missili
    const mGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.9, 8).rotateX(Math.PI / 2);
    const mMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 0.9, roughness: 0.3 });
    const fGeo = new THREE.SphereGeometry(0.22, 8, 6);
    this.missilePool = [];
    for (let i = 0; i < 24; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(mGeo, mMat);
      const flare = new THREE.Mesh(fGeo, glowMat(3, 1.8, 0.6));
      flare.position.z = 0.55;
      g.add(body, flare);
      g.visible = false;
      scene.add(g);
      this.missilePool.push(g);
    }

    // raggio pettorale
    const beam = new THREE.Group();
    const outer = new THREE.CylinderGeometry(0.42, 0.42, 1, 16, 1, true).translate(0, 0.5, 0);
    const inner = new THREE.CylinderGeometry(0.15, 0.15, 1, 10, 1, true).translate(0, 0.5, 0);
    this.beamOuter = new THREE.Mesh(outer, glowMat(0.5, 1.8, 3, 0.55));
    this.beamInner = new THREE.Mesh(inner, glowMat(3, 3.2, 3.4, 1));
    beam.add(this.beamOuter, this.beamInner);
    beam.children.forEach((m) => { m.renderOrder = 5; m.frustumCulled = false; });
    beam.visible = false;
    scene.add(beam);
    this.beam = beam;
    this.beamEnd = new THREE.Vector3();
  }

  _bolt(enemy) {
    const g = this.pool.find((p) => !p.visible);
    if (!g) return null;
    const mats = enemy ? this.matEnemy : this.matPlayer;
    g.children[0].material = mats[0];
    g.children[1].material = mats[1];
    g.visible = true;
    return g;
  }

  fireBolt(from, dir, enemy, speed, damage) {
    const mesh = this._bolt(enemy);
    if (!mesh) return;
    const b = { mesh, pos: from.clone(), vel: dir.clone().multiplyScalar(speed), life: enemy ? 4 : 2.2, enemy, damage };
    mesh.position.copy(from);
    mesh.quaternion.setFromUnitVectors(Y, dir);
    this.bolts.push(b);
  }

  fireMissile(from, dir, target) {
    const mesh = this.missilePool.find((m) => !m.visible);
    if (!mesh) return false;
    mesh.visible = true;
    mesh.position.copy(from);
    const vel = dir.clone().multiplyScalar(28).add(new THREE.Vector3((Math.random() - 0.5) * 14, 12 + Math.random() * 6, (Math.random() - 0.5) * 14));
    this.missiles.push({ mesh, pos: from.clone(), vel, target, life: 7, age: 0, speed: 30 });
    return true;
  }

  _explode(pos, enemies, game, player, radius = 10, damage = 14) {
    this.particles.explosion(pos, 0.75);
    this.sfx.explosion(pos.distanceTo(player.pos), false);
    for (const d of enemies.list) {
      if (!d.alive) continue;
      const dist = d.pos.distanceTo(pos);
      if (dist < radius + d.radius) game.damageDrone(d, damage * (1 - 0.6 * Math.min(1, dist / radius)), pos);
    }
  }

  update(dt, player, enemies, game) {
    const world = this.world;
    // proiettili
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      const p0 = _a.copy(b.pos);
      const step = b.vel.length() * dt;
      const p1 = b.pos.addScaledVector(b.vel, dt);
      let done = b.life <= 0;
      if (!done) {
        _d.copy(b.vel).normalize();
        const wd = world.raycast(p0, _d, step, _hit);
        let nearest = wd;
        if (!b.enemy) {
          const h = enemies.segmentHit(p0, p1);
          if (h && h.dist < nearest) {
            nearest = h.dist;
            game.damageDrone(h.drone, b.damage, h.point);
            this.particles.impact(h.point, [0.6, 2.2, 3]);
            done = true;
          }
        } else if (!player.dead) {
          const o = {};
          const d2 = segPointDist2(p0, p1, player.pos, o);
          if (d2 < 1.25 * 1.25 && o.t * step < nearest) {
            game.hurtPlayer(b.damage, p0);
            this.particles.impact(segClosest, [3, 1, 0.2]);
            done = true;
          }
        }
        if (!done && wd < Infinity) {
          this.particles.sparks(_hit.point, _hit.normal, b.enemy ? [3, 1.2, 0.3] : [1, 2.4, 3], 10, 9);
          done = true;
        }
      }
      if (done) {
        b.mesh.visible = false;
        this.bolts.splice(i, 1);
      } else {
        b.mesh.position.copy(b.pos);
      }
    }

    // missili
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt;
      m.life -= dt;
      m.speed = Math.min(165, m.speed + 160 * dt);
      const t = m.target && m.target.alive ? m.target : null;
      const cur = _d.copy(m.vel).normalize();
      if (t && m.age > 0.22) {
        const dist = t.pos.distanceTo(m.pos);
        const lead = _b.copy(t.vel).multiplyScalar(dist / m.speed * 0.8).add(t.pos);
        const want = lead.sub(m.pos).normalize();
        const ang = cur.angleTo(want);
        const maxTurn = 5.2 * dt;
        if (ang > 1e-4) {
          const axis = _a.crossVectors(cur, want);
          if (axis.lengthSq() > 1e-10) cur.applyAxisAngle(axis.normalize(), Math.min(ang, maxTurn));
        }
      }
      m.vel.copy(cur).multiplyScalar(m.age > 0.22 ? m.speed : m.vel.length());
      if (m.age < 0.22) m.vel.y -= 10 * dt;
      const p0 = _a.copy(m.pos);
      const step = m.vel.length() * dt;
      m.pos.addScaledVector(m.vel, dt);
      let boom = m.life <= 0;
      const wd = world.raycast(p0, _b.copy(m.vel).normalize(), step + 0.3, _hit);
      if (wd < Infinity) { boom = true; m.pos.copy(_hit.point); }
      if (!boom) {
        const h = enemies.segmentHit(p0, m.pos, 2.0);
        if (h) { boom = true; m.pos.copy(h.point); }
      }
      if (boom) {
        this._explode(m.pos, enemies, game, player);
        m.mesh.visible = false;
        this.missiles.splice(i, 1);
        continue;
      }
      m.mesh.position.copy(m.pos);
      m.mesh.lookAt(_b.copy(m.pos).sub(m.vel));
      this.particles.smokePuff(m.pos, 0.6, 1.1, 0.82);
      this.particles.trail(m.pos, _b.set(0, 0, 0), [3, 1.6, 0.5], 0.9, 0.12);
    }

    // raggio pettorale
    if (player.beam && game.aimPoint) {
      const from = player.chestWorld(new THREE.Vector3());
      const dir = new THREE.Vector3().subVectors(game.aimPoint, from).normalize();
      let len = 700;
      const wd = world.raycast(from, dir, len, _hit);
      if (wd < len) len = wd;
      const end = this.beamEnd.copy(from).addScaledVector(dir, len);
      for (const d of enemies.list) {
        if (!d.alive) continue;
        const o = {};
        const d2 = segPointDist2(from, end, d.pos, o);
        if (d2 < (d.radius + 0.6) ** 2) {
          game.damageDrone(d, 16 * dt, d.pos);
          if (Math.random() < 0.5) this.particles.sparks(d.pos, null, [1, 2.4, 3], 3, 12);
        }
      }
      if (wd < 700) this.particles.sparks(end, _hit.normal, [1.2, 2.5, 3], 3, 14);
      this.beam.visible = true;
      this.beam.position.copy(from);
      this.beam.quaternion.setFromUnitVectors(Y, dir);
      const w = 0.85 + Math.random() * 0.3;
      this.beam.scale.set(w, len, w);
    } else {
      this.beam.visible = false;
    }
  }

  clear() {
    for (const b of this.bolts) b.mesh.visible = false;
    for (const m of this.missiles) m.mesh.visible = false;
    this.bolts.length = 0;
    this.missiles.length = 0;
    this.beam.visible = false;
  }
}
