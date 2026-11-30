// Effetti visivi: esplosioni stratificate (lampo, palla di fuoco, scintille, fumo, onda d'urto, detriti,
// luce dinamica), impatti, scie, polvere al decollo, cono di vapore supersonico, linee di velocità.
import * as THREE from 'three';
import { Particles } from './Particles.js';
import { getHaloTexture } from '../armor/Thruster.js';
import { rand } from '../core/MathUtil.js';
import { audio } from '../core/Audio.js';
import { bus } from '../core/Events.js';

const FIRE = [[3.2, 2.2, 1.1], [2.6, 1.1, 0.25]];
const FIRE_END = [0.6, 0.12, 0.03];
const SPARK = [3, 2.4, 1.4];
const BLUE = [1.6, 2.8, 3.6];
const _v = new THREE.Vector3();

export class Effects {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.particles = new Particles(scene);
    this.p = this.particles;

    // Lampi (sprite additivi riutilizzati).
    this.flashes = [];
    for (let i = 0; i < 24; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: getHaloTexture(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      s.visible = false; s.renderOrder = 25;
      scene.add(s);
      this.flashes.push({ s, life: 0, max: 1, size: 1, grow: 1, color: new THREE.Color() });
    }
    // Onde d'urto.
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.85, 1, 48);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd8a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; m.renderOrder = 22;
      scene.add(m);
      this.rings.push({ m, life: 0, max: 1, size: 1 });
    }
    // Pool di luci dinamiche per le esplosioni.
    this.lights = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffa050, 0, 120, 2);
      scene.add(l);
      this.lights.push({ l, life: 0, max: 1, power: 0 });
    }
    // Detriti metallici con fisica semplice.
    const debGeo = new THREE.BoxGeometry(1, 1, 1);
    this.debrisMesh = new THREE.InstancedMesh(debGeo, new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.8, roughness: 0.5 }), 260);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.castShadow = true;
    this.debris = [];
    for (let i = 0; i < 260; i++) this.debris.push({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), rv: new THREE.Vector3(), s: 1, burn: 0 });
    this.debrisCursor = 0;
    scene.add(this.debrisMesh);
    this._m4 = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();

    // Linee di velocità attorno alla camera.
    const n = 160;
    const pos = new Float32Array(n * 6);
    this.streaks = [];
    for (let i = 0; i < n; i++) this.streaks.push({ a: rand(0, 6.28), r: rand(4, 14), z: rand(-60, 0), len: rand(3, 9) });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.streakMat = new THREE.LineBasicMaterial({ color: 0xcfe9ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.streakLines = new THREE.LineSegments(g, this.streakMat);
    this.streakLines.frustumCulled = false;
    camera.add(this.streakLines);

    // Cono di vapore (bang supersonico).
    const coneGeo = new THREE.ConeGeometry(1, 1.4, 32, 1, true);
    coneGeo.rotateX(-Math.PI / 2);
    this.vapor = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.vapor.visible = false;
    this.vaporLife = 0;
    scene.add(this.vapor);
  }

  flash(pos, size, color = 0xffd9a0, life = 0.25, grow = 1.5) {
    const f = this.flashes.find((x) => x.life <= 0) || this.flashes[0];
    f.life = f.max = life; f.size = size; f.grow = grow;
    f.s.position.copy(pos);
    f.s.material.color.set(color);
    f.s.visible = true;
  }
  ring(pos, size, life = 0.6, color = 0xffd8a0, normal = null) {
    const r = this.rings.find((x) => x.life <= 0) || this.rings[0];
    r.life = r.max = life; r.size = size;
    r.m.position.copy(pos);
    r.m.material.color.set(color);
    if (normal) r.m.lookAt(_v.copy(pos).add(normal)); else r.m.quaternion.copy(this.camera.quaternion);
    r.m.visible = true;
  }
  light(pos, power, life = 0.5, color = 0xffa050) {
    const l = this.lights.reduce((a, b) => (a.life < b.life ? a : b));
    l.l.position.copy(pos); l.l.color.set(color);
    l.life = l.max = life; l.power = power;
  }

  /** Esplosione completa. scale ~1 per un drone, ~4 per un boss. */
  explosion(pos, scale = 1, { debris = true, sound = true } = {}) {
    const P = this.p;
    this.flash(pos, 14 * scale, 0xffe2b0, 0.22, 2.2);
    this.flash(pos, 6 * scale, 0xffffff, 0.1, 1.5);
    this.ring(pos, 18 * scale, 0.55, 0xffcf90);
    this.light(pos, 4000 * scale * scale, 0.6 + scale * 0.2);
    const n = Math.round(34 * Math.min(scale, 4));
    for (let i = 0; i < n; i++) {
      _v.set(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(rand(4, 16) * Math.sqrt(scale));
      P.add.emit({ x: pos.x, y: pos.y, z: pos.z, vx: _v.x, vy: _v.y, vz: _v.z, color: FIRE[i % 2], color1: FIRE_END, size: rand(3, 6) * scale, size1: rand(6, 11) * scale, life: rand(0.5, 1.1), drag: 2.2, gravity: -2 });
    }
    for (let i = 0; i < n * 1.3; i++) {
      _v.set(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(rand(20, 60) * Math.sqrt(scale));
      P.add.emit({ x: pos.x, y: pos.y, z: pos.z, vx: _v.x, vy: _v.y, vz: _v.z, color: SPARK, color1: [1.4, 0.4, 0.1], size: rand(0.25, 0.6), life: rand(0.5, 1.6), drag: 1.2, gravity: 18 });
    }
    for (let i = 0; i < n * 0.6; i++) {
      _v.set(rand(-1, 1), rand(0, 1), rand(-1, 1)).normalize().multiplyScalar(rand(2, 7) * Math.sqrt(scale));
      const g = rand(0.06, 0.12);
      P.smoke.emit({ x: pos.x + rand(-1, 1) * scale, y: pos.y, z: pos.z + rand(-1, 1) * scale, vx: _v.x, vy: _v.y + 2, vz: _v.z, color: [g * 1.4, g, g * 0.8], color1: [0.16, 0.16, 0.17], size: 5 * scale, size1: rand(14, 22) * scale, life: rand(2.2, 4.5), alpha: 0.85, drag: 0.9, gravity: -1.5, spin: 1 });
    }
    if (debris) this.debrisBurst(pos, Math.round(6 * Math.min(scale, 5)), scale);
    if (sound) audio.play('explosion', pos, scale);
    bus.emit('explosion', { pos: pos.clone(), scale });
  }

  debrisBurst(pos, count, scale = 1) {
    for (let i = 0; i < count; i++) {
      const d = this.debris[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
      d.life = rand(2.5, 5);
      d.p.copy(pos);
      d.v.set(rand(-1, 1), rand(0.2, 1.3), rand(-1, 1)).normalize().multiplyScalar(rand(10, 30) * Math.sqrt(scale));
      d.r.set(rand(0, 6), rand(0, 6), rand(0, 6));
      d.rv.set(rand(-8, 8), rand(-8, 8), rand(-8, 8));
      d.s = rand(0.2, 0.8) * Math.sqrt(scale);
      d.burn = Math.random() < 0.6 ? 1 : 0;
    }
  }

  /** Impatto di un colpo su una superficie: scintille + lampo. */
  impact(pos, normal, color = BLUE, big = false) {
    const P = this.p;
    const n = big ? 26 : 12;
    for (let i = 0; i < n; i++) {
      _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().add(normal ? _v.clone().copy(normal).multiplyScalar(1.3) : _v).normalize().multiplyScalar(rand(8, 30));
      P.add.emit({ x: pos.x, y: pos.y, z: pos.z, vx: _v.x, vy: _v.y, vz: _v.z, color: i % 3 ? SPARK : color, color1: [1, 0.3, 0.05], size: rand(0.15, 0.4), life: rand(0.2, 0.6), drag: 2, gravity: 14 });
    }
    this.flash(pos, big ? 7 : 3.5, big ? 0xbfe8ff : 0x9fdcff, 0.12, 1.4);
    P.smoke.emit({ x: pos.x, y: pos.y, z: pos.z, vy: 1.5, color: [0.25, 0.25, 0.27], size: 1.5, size1: 5, life: 1.2, alpha: 0.5, drag: 1 });
  }

  muzzle(pos, color = 0xbff0ff) {
    this.flash(pos, 1.4, color, 0.08, 1.8);
  }

  /** Polvere e onda radiale durante il decollo o l'atterraggio. */
  dust(pos, strength = 1) {
    const P = this.p;
    for (let i = 0; i < 26 * strength; i++) {
      const a = rand(0, 6.28), s = rand(6, 18) * strength;
      P.smoke.emit({ x: pos.x + Math.cos(a), y: pos.y + 0.3, z: pos.z + Math.sin(a), vx: Math.cos(a) * s, vy: rand(0.5, 2), vz: Math.sin(a) * s, color: [0.42, 0.4, 0.37], color1: [0.3, 0.29, 0.28], size: 1.5, size1: rand(5, 9), life: rand(1, 2.2), alpha: 0.55, drag: 2.2, spin: 2 });
    }
    this.ring(pos.clone().setY(pos.y + 0.2), 10 * strength, 0.5, 0xbfe8ff, new THREE.Vector3(0, 1, 0));
  }

  smokeTrail(pos, size = 1, dark = false) {
    const g = dark ? 0.08 : 0.55;
    this.p.smoke.emit({ x: pos.x, y: pos.y, z: pos.z, vx: rand(-0.5, 0.5), vy: rand(0, 1), vz: rand(-0.5, 0.5), color: [g, g, g * 1.02], color1: [0.3, 0.3, 0.32], size: 0.6 * size, size1: 3.5 * size, life: rand(1.2, 2.2), alpha: dark ? 0.7 : 0.45, drag: 0.6 });
  }
  fireTrail(pos, size = 1) {
    this.p.add.emit({ x: pos.x, y: pos.y, z: pos.z, vx: rand(-1, 1), vy: rand(0, 2), vz: rand(-1, 1), color: FIRE[0], color1: FIRE_END, size: 1.4 * size, size1: 0.3 * size, life: rand(0.15, 0.35), drag: 1 });
  }
  /** Colonna di fuoco e fumo continua (edifici in fiamme). */
  burning(pos, intensity = 1) {
    const P = this.p;
    if (Math.random() < 0.8 * intensity) P.add.emit({ x: pos.x + rand(-4, 4), y: pos.y + rand(0, 2), z: pos.z + rand(-4, 4), vx: rand(-1, 1), vy: rand(4, 9), vz: rand(-1, 1), color: FIRE[0], color1: FIRE_END, size: rand(3, 6), size1: rand(1, 2), life: rand(0.6, 1.3), drag: 0.5 });
    if (Math.random() < 0.5 * intensity) P.smoke.emit({ x: pos.x + rand(-3, 3), y: pos.y + 4, z: pos.z + rand(-3, 3), vx: rand(-1, 1) + 2, vy: rand(5, 9), vz: rand(-1, 1), color: [0.12, 0.11, 0.11], color1: [0.2, 0.2, 0.21], size: 5, size1: rand(18, 30), life: rand(4, 7), alpha: 0.75, drag: 0.25, spin: 0.6 });
  }

  sonicBoom(pos, dir) {
    this.vapor.visible = true;
    this.vaporLife = 0.6;
    this.vapor.position.copy(pos);
    this.vapor.lookAt(_v.copy(pos).sub(dir));
    this.ring(pos, 14, 0.5, 0xffffff, dir);
    audio.play('boom');
  }

  update(dt, camera, speed) {
    this.particles.update(dt);
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      const t = 1 - Math.max(0, f.life) / f.max;
      const s = f.size * (1 + t * f.grow);
      f.s.scale.set(s, s, s);
      f.s.material.opacity = (1 - t) * (1 - t);
      if (f.life <= 0) f.s.visible = false;
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const t = 1 - Math.max(0, r.life) / r.max;
      const s = r.size * (0.2 + t * 1.2);
      r.m.scale.set(s, s, s);
      r.m.material.opacity = (1 - t) * 0.8;
      if (r.life <= 0) r.m.visible = false;
    }
    for (const l of this.lights) {
      if (l.life <= 0) { l.l.intensity = 0; continue; }
      l.life -= dt;
      const t = Math.max(0, l.life) / l.max;
      l.l.intensity = l.power * t * t;
    }
    // Detriti.
    let k = 0;
    for (const d of this.debris) {
      if (d.life <= 0) { this._m4.makeScale(0, 0, 0); this.debrisMesh.setMatrixAt(k++, this._m4); continue; }
      d.life -= dt;
      d.v.y -= 22 * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y < 0.2) { d.p.y = 0.2; d.v.y *= -0.35; d.v.x *= 0.6; d.v.z *= 0.6; d.rv.multiplyScalar(0.6); }
      d.r.x += d.rv.x * dt; d.r.y += d.rv.y * dt; d.r.z += d.rv.z * dt;
      if (d.burn && Math.random() < 0.5) {
        this.fireTrail(d.p, d.s);
        if (Math.random() < 0.3) this.smokeTrail(d.p, d.s * 0.8, true);
      }
      const sc = d.s * Math.min(1, d.life * 2);
      this._m4.compose(d.p, this._q.setFromEuler(d.r), this._s.set(sc, sc * 0.6, sc * 1.4));
      this.debrisMesh.setMatrixAt(k++, this._m4);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    // Linee di velocità.
    const v = Math.max(0, (speed - 50) / 120);
    this.streakMat.opacity = Math.min(0.55, v * 0.55);
    this.streakLines.visible = v > 0.01;
    if (this.streakLines.visible) {
      const arr = this.streakLines.geometry.attributes.position.array;
      for (let i = 0; i < this.streaks.length; i++) {
        const s = this.streaks[i];
        s.z += speed * 0.7 * dt;
        if (s.z > 2) { s.z = rand(-80, -40); s.a = rand(0, 6.28); s.r = rand(4, 16); }
        const x = Math.cos(s.a) * s.r, y = Math.sin(s.a) * s.r * 0.7;
        const len = s.len * (0.5 + v);
        arr.set([x, y, s.z, x, y, s.z - len], i * 6);
      }
      this.streakLines.geometry.attributes.position.needsUpdate = true;
    }
    if (this.vaporLife > 0) {
      this.vaporLife -= dt;
      const t = 1 - this.vaporLife / 0.6;
      this.vapor.scale.setScalar(3 + t * 8);
      this.vapor.material.opacity = (1 - t) * 0.35;
      if (this.vaporLife <= 0) this.vapor.visible = false;
    }
  }

  clear() {
    this.particles.clear();
    for (const d of this.debris) d.life = 0;
    for (const f of this.flashes) { f.life = 0; f.s.visible = false; }
    for (const r of this.rings) { r.life = 0; r.m.visible = false; }
    for (const l of this.lights) { l.life = 0; l.l.intensity = 0; }
  }
}
