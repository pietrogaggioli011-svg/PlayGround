// Proiettili (repulsori, plasma nemico) e missili a ricerca. Pool preallocati.
// Le collisioni sono continue: si testa il segmento percorso nel frame (niente tunneling ad alta velocità).
import * as THREE from 'three';
import { getHaloTexture } from '../armor/Thruster.js';
import { segmentPointDist2, rand, clamp } from '../core/MathUtil.js';
import { audio } from '../core/Audio.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3();

function boltMesh(color, len, radius) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(radius, radius * 0.6, len, 8, 1);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, -len / 2);
  const core = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getHaloTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  glow.scale.setScalar(radius * 14);
  g.add(core, glow);
  g.visible = false;
  return g;
}

export class Projectiles {
  constructor(scene, city, fx) {
    this.scene = scene;
    this.city = city;
    this.fx = fx;
    this.bolts = [];
    for (let i = 0; i < 260; i++) {
      const enemy = i >= 100;
      const m = enemy ? boltMesh(0xff5a2a, 3.2, 0.22) : boltMesh(0x9fe4ff, 5, 0.16);
      scene.add(m);
      this.bolts.push({ m, enemy, alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, dmg: 0, owner: null });
    }
    this.missiles = [];
    const bodyGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.1, 10); bodyGeo.rotateX(Math.PI / 2);
    const finGeo = new THREE.BoxGeometry(0.42, 0.02, 0.22); finGeo.translate(0, 0, 0.45);
    const fin2 = finGeo.clone(); fin2.rotateZ(Math.PI / 2);
    for (let i = 0; i < 48; i++) {
      const enemy = i >= 24;
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: enemy ? 0x3a3a40 : 0xb8bec6, metalness: 0.8, roughness: 0.35 }));
      if (enemy) body.scale.setScalar(1.8);
      const fins = new THREE.Mesh(finGeo, body.material); const fins2 = new THREE.Mesh(fin2, body.material);
      if (enemy) { fins.scale.setScalar(1.8); fins2.scale.setScalar(1.8); }
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: getHaloTexture(), color: enemy ? 0xff7a30 : 0xffd27a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      flame.position.z = enemy ? 1.1 : 0.65; flame.scale.setScalar(enemy ? 2.6 : 1.6);
      g.add(body, fins, fins2, flame);
      g.visible = false;
      scene.add(g);
      this.missiles.push({ g, enemy, alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), target: null, life: 0, speed: 0, dmg: 0, radius: 0, turn: 0, hp: 1 });
    }
    this.targets = [];      // nemici (impostati dal gioco)
    this.friendlies = [];   // strutture alleate colpibili dai nemici (es. relè)
    this.player = null;     // giocatore (bersaglio dei colpi nemici)
    this.onHit = null;      // callback(target, dmg, pos, kind)
  }

  fireBolt(from, dir, { enemy = false, speed = 320, dmg = 10, life = 2.2, owner = null } = {}) {
    const pool = this.bolts;
    const start = enemy ? 100 : 0, end = enemy ? pool.length : 100;
    let b = null;
    for (let i = start; i < end; i++) if (!pool[i].alive) { b = pool[i]; break; }
    if (!b) return null;
    b.alive = true; b.pos.copy(from); b.vel.copy(dir).normalize().multiplyScalar(speed);
    b.life = life; b.dmg = dmg; b.owner = owner;
    b.m.visible = true;
    b.m.position.copy(from);
    b.m.lookAt(_a.copy(from).add(dir));
    return b;
  }

  fireMissile(from, dir, target, { enemy = false, dmg = 120, speed = 50, turn = 4 } = {}) {
    const start = enemy ? 24 : 0, end = enemy ? 48 : 24;
    let m = null;
    for (let i = start; i < end; i++) if (!this.missiles[i].alive) { m = this.missiles[i]; break; }
    if (!m) return null;
    m.alive = true; m.pos.copy(from); m.vel.copy(dir).normalize().multiplyScalar(speed);
    m.target = target; m.life = enemy ? 9 : 7; m.speed = speed; m.dmg = dmg; m.turn = turn; m.hp = 1;
    m.radius = enemy ? 1.6 : 0.8;
    m.arm = 0.25;
    m.g.visible = true;
    m.g.position.copy(from);
    audio.play('missileLaunch', from, enemy ? 1.2 : 0.8);
    return m;
  }

  // Missili nemici: possono essere abbattuti dai repulsori.
  get enemyMissiles() { return this.missiles.filter((m) => m.enemy && m.alive); }

  update(dt) {
    for (const b of this.bolts) if (b.alive) this._updateBolt(b, dt);
    for (const m of this.missiles) if (m.alive) this._updateMissile(m, dt);
  }

  _updateBolt(b, dt) {
    _a.copy(b.pos);
    b.pos.addScaledVector(b.vel, dt);
    b.life -= dt;
    const segLen = b.vel.length() * dt;
    _d.copy(b.vel).normalize();
    let hitDist = segLen;
    let hitTarget = null;
    // Bersagli.
    if (!b.enemy) {
      for (const t of this.targets) {
        if (!t.alive) continue;
        const r = t.radius + 0.4;
        if (segmentPointDist2(_a.x, _a.y, _a.z, b.pos.x, b.pos.y, b.pos.z, t.pos.x, t.pos.y, t.pos.z) < r * r) {
          const along = _b.copy(t.pos).sub(_a).dot(_d);
          if (along < hitDist + r) { hitDist = Math.max(0, along - r * 0.5); hitTarget = t; }
        }
      }
      // I repulsori abbattono i missili nemici.
      for (const m of this.missiles) {
        if (!m.alive || !m.enemy) continue;
        if (segmentPointDist2(_a.x, _a.y, _a.z, b.pos.x, b.pos.y, b.pos.z, m.pos.x, m.pos.y, m.pos.z) < 4) {
          this._detonate(m, true);
          b.alive = false; b.m.visible = false;
          return;
        }
      }
    } else {
      for (const f of this.friendlies) {
        if (!f.alive) continue;
        const r = f.radius;
        if (segmentPointDist2(_a.x, _a.y, _a.z, b.pos.x, b.pos.y, b.pos.z, f.pos.x, f.pos.y, f.pos.z) < r * r) {
          f.damage(b.dmg);
          this.fx.impact(b.pos, _n.copy(_d).negate(), [3, 1.2, 0.4]);
          b.alive = false; b.m.visible = false;
          return;
        }
      }
    }
    if (b.enemy && this.player?.alive) {
      const p = this.player.pos, r = 1.0;
      if (segmentPointDist2(_a.x, _a.y, _a.z, b.pos.x, b.pos.y, b.pos.z, p.x, p.y, p.z) < r * r) {
        this.onPlayerHit?.(b.dmg, _a.clone());
        this.fx.impact(p.clone().addScaledVector(_d, -0.8), _n.copy(_d).negate(), [3, 1.2, 0.4]);
        b.alive = false; b.m.visible = false;
        return;
      }
    }
    // Edifici e suolo.
    const wall = this.city.raycast(_a, _d, hitDist + 0.01);
    if (wall && wall.dist <= hitDist) {
      const hp = _b.copy(_a).addScaledVector(_d, wall.dist);
      this.fx.impact(hp, _n.set(wall.nx, wall.ny, wall.nz), b.enemy ? [3, 1, 0.3] : undefined);
      b.alive = false; b.m.visible = false;
      return;
    }
    if (hitTarget) {
      const hp = _b.copy(_a).addScaledVector(_d, hitDist);
      this.onHit?.(hitTarget, b.dmg, hp.clone(), 'bolt');
      this.fx.impact(hp, _n.copy(_d).negate(), undefined, false);
      b.alive = false; b.m.visible = false;
      return;
    }
    if (b.life <= 0) { b.alive = false; b.m.visible = false; return; }
    b.m.position.copy(b.pos);
  }

  _updateMissile(m, dt) {
    m.life -= dt;
    m.arm -= dt;
    m.speed = Math.min(m.enemy ? 95 : 190, m.speed + (m.enemy ? 55 : 160) * dt);
    const tgt = m.enemy ? (this.player?.alive ? this.player.pos : null) : (m.target?.alive ? m.target.pos : null);
    if (tgt && m.arm <= 0) {
      _d.copy(tgt).sub(m.pos).normalize();
      const cur = _a.copy(m.vel).normalize();
      cur.lerp(_d, clamp(m.turn * dt, 0, 1)).normalize();
      m.vel.copy(cur).multiplyScalar(m.speed);
    } else {
      m.vel.setLength(m.speed);
      if (!m.enemy) m.vel.y += 2 * dt;
    }
    _a.copy(m.pos);
    m.pos.addScaledVector(m.vel, dt);
    m.g.position.copy(m.pos);
    m.g.lookAt(_b.copy(m.pos).sub(m.vel));
    // Scia di fumo e fuoco.
    this.fx.smokeTrail(m.pos, m.enemy ? 1.4 : 0.8);
    this.fx.fireTrail(m.pos, m.enemy ? 1.2 : 0.7);
    // Impatto con il bersaglio.
    let boom = false;
    if (m.enemy) {
      if (this.player?.alive && m.pos.distanceTo(this.player.pos) < 2.2) boom = true;
    } else {
      for (const t of this.targets) {
        if (!t.alive) continue;
        const r = t.radius + 1.5;
        if (segmentPointDist2(_a.x, _a.y, _a.z, m.pos.x, m.pos.y, m.pos.z, t.pos.x, t.pos.y, t.pos.z) < r * r) { boom = true; break; }
      }
    }
    _d.copy(m.vel).normalize();
    const wall = this.city.raycast(_a, _d, m.vel.length() * dt + 0.5);
    if (wall || m.life <= 0) boom = true;
    if (boom) this._detonate(m);
  }

  _detonate(m, shotDown = false) {
    m.alive = false;
    m.g.visible = false;
    this.fx.explosion(m.pos, m.enemy ? 1.1 : 0.8, { debris: false });
    if (shotDown) return;
    const radius = m.enemy ? 9 : 10;
    if (m.enemy) {
      if (this.player?.alive) {
        const d = m.pos.distanceTo(this.player.pos);
        if (d < radius) this.onPlayerHit?.(m.dmg * (1 - d / radius) + 6, m.pos.clone());
      }
    } else {
      for (const t of this.targets) {
        if (!t.alive) continue;
        const d = m.pos.distanceTo(t.pos) - t.radius;
        if (d < radius) this.onHit?.(t, m.dmg * clamp(1 - d / radius, 0.3, 1), m.pos.clone(), 'missile');
      }
    }
  }

  clear() {
    for (const b of this.bolts) { b.alive = false; b.m.visible = false; }
    for (const m of this.missiles) { m.alive = false; m.g.visible = false; }
  }
}
