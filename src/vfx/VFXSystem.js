// Sistema VFX riutilizzabile e a pool: nessuna allocazione durante il gioco.
// - ParticlePool: particelle GPU (additive per energia/fuoco, alpha per fumo/polvere)
// - Trail: scie a nastro rivolte alla camera
// - Beam: fasci energetici
// - Shockwave: anelli al suolo e sfere d'urto
// - Decal: crepe e bruciature
// - Debris: frammenti fisici instanced
// - Flash: luci puntiformi temporanee
import * as THREE from 'three';
import { EventBus, Events } from '../core/EventBus.js';
import { Settings } from '../core/Settings.js';
import { rand, clamp } from '../core/MathUtils.js';
import { particleAtlas, crackTexture } from '../level/Textures.js';

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpV3 = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();
const beamSide = new THREE.Vector3();
const beamNormal = new THREE.Vector3();
const LIGHTNING_C = new THREE.Color(1.5, 1.9, 3.6);

// ---------------------------------------------------------------- Particelle
const PARTICLE_VS = `
attribute float size; attribute float alpha; attribute vec3 color; attribute float kind;
varying vec3 vColor; varying float vAlpha; varying float vKind;
uniform float scale;
#include <fog_pars_vertex>
void main() {
  vColor = color; vAlpha = alpha; vKind = kind;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(size * scale / max(0.1, -mvPosition.z), 0.0, 900.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const PARTICLE_FS = `
uniform sampler2D map;
varying vec3 vColor; varying float vAlpha; varying float vKind;
#include <fog_pars_fragment>
void main() {
  vec2 uv = vec2(gl_PointCoord.x * 0.5 + vKind * 0.5, 1.0 - gl_PointCoord.y);
  float a = texture2D(map, uv).a * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor, a);
  #include <fog_fragment>
}`;

class ParticlePool {
  constructor(scene, capacity, additive) {
    this.cap = capacity;
    this.alive = 0;
    const n = capacity;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.c0 = new Float32Array(n * 3);
    this.c1 = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.s0 = new Float32Array(n);
    this.s1 = new Float32Array(n);
    this.a0 = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.kindArr = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    this.aKind = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('color', this.aCol);
    g.setAttribute('alpha', this.aAlpha);
    g.setAttribute('size', this.aSize);
    g.setAttribute('kind', this.aKind);
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: particleAtlas() }, scale: { value: 500 } }]),
      vertexShader: PARTICLE_VS,
      fragmentShader: PARTICLE_FS,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: !additive,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
  }

  spawn(px, py, pz, vx, vy, vz, life, s0, s1, r0, g0, b0, r1, g1, b1, alpha, drag, grav, kind) {
    if (this.alive >= this.cap) return;
    const i = this.alive++;
    const i3 = i * 3;
    this.pos[i3] = px; this.pos[i3 + 1] = py; this.pos[i3 + 2] = pz;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.c0[i3] = r0; this.c0[i3 + 1] = g0; this.c0[i3 + 2] = b0;
    this.c1[i3] = r1; this.c1[i3 + 1] = g1; this.c1[i3 + 2] = b1;
    this.life[i] = life; this.max[i] = life;
    this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = alpha;
    this.drag[i] = drag; this.grav[i] = grav; this.kindArr[i] = kind;
  }

  kill(i) {
    const last = --this.alive;
    if (i === last) return;
    const i3 = i * 3;
    const l3 = last * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[i3 + k] = this.pos[l3 + k]; this.vel[i3 + k] = this.vel[l3 + k];
      this.c0[i3 + k] = this.c0[l3 + k]; this.c1[i3 + k] = this.c1[l3 + k];
    }
    this.life[i] = this.life[last]; this.max[i] = this.max[last]; this.s0[i] = this.s0[last]; this.s1[i] = this.s1[last];
    this.a0[i] = this.a0[last]; this.drag[i] = this.drag[last]; this.grav[i] = this.grav[last]; this.kindArr[i] = this.kindArr[last];
  }

  update(dt) {
    const P = this.aPos.array; const C = this.aCol.array; const A = this.aAlpha.array; const S = this.aSize.array; const K = this.aKind.array;
    let i = 0;
    while (i < this.alive) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); continue; }
      const i3 = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= d; this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.02 && this.grav[i] > 0) { this.pos[i3 + 1] = 0.02; this.vel[i3 + 1] *= -0.3; this.vel[i3] *= 0.6; this.vel[i3 + 2] *= 0.6; }
      const t = 1 - this.life[i] / this.max[i];
      P[i3] = this.pos[i3]; P[i3 + 1] = this.pos[i3 + 1]; P[i3 + 2] = this.pos[i3 + 2];
      C[i3] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      C[i3 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      C[i3 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
      // dissolvenza: rapida comparsa, lenta scomparsa
      A[i] = this.a0[i] * Math.min(1, t * 8) * (1 - t * t);
      S[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      K[i] = this.kindArr[i];
      i++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, this.alive);
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aAlpha.needsUpdate = true; this.aSize.needsUpdate = true; this.aKind.needsUpdate = true;
    this.aPos.clearUpdateRanges(); this.aPos.addUpdateRange(0, this.alive * 3);
    this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, this.alive * 3);
    for (const a of [this.aAlpha, this.aSize, this.aKind]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.alive); }
  }

  clear() { this.alive = 0; this.points.geometry.setDrawRange(0, 0); }
}

// ---------------------------------------------------------------- Scie
const TRAIL_VS = `
attribute float alpha; attribute float side;
varying float vAlpha; varying float vSide;
#include <fog_pars_vertex>
void main() { vAlpha = alpha; vSide = side; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`;
const TRAIL_FS = `
uniform vec3 color; uniform float opacity;
varying float vAlpha; varying float vSide;
#include <fog_pars_fragment>
void main() { float e = 1.0 - vSide * vSide; float a = vAlpha * opacity * e;
  gl_FragColor = vec4(color * (0.6 + 0.8 * e), a);
  #include <fog_fragment>
}`;

class Trail {
  constructor(scene, maxPoints = 28) {
    this.max = maxPoints;
    this.px = new Float32Array(maxPoints); this.py = new Float32Array(maxPoints); this.pz = new Float32Array(maxPoints); this.age = new Float32Array(maxPoints);
    this.count = 0;
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(maxPoints * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(new Float32Array(maxPoints * 2), 1).setUsage(THREE.DynamicDrawUsage);
    const side = new Float32Array(maxPoints * 2);
    for (let i = 0; i < maxPoints; i++) { side[i * 2] = -1; side[i * 2 + 1] = 1; }
    g.setAttribute('position', this.aPos);
    g.setAttribute('alpha', this.aAlpha);
    g.setAttribute('side', new THREE.BufferAttribute(side, 1));
    const idx = [];
    for (let i = 0; i < maxPoints - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { color: { value: new THREE.Color() }, opacity: { value: 1 } }]),
      vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    scene.add(this.mesh);
    this.active = false;
  }

  start(opts) {
    this.active = true;
    this.attached = true;
    this.count = 0;
    this.width = opts.width ?? 0.2;
    this.life = opts.life ?? 0.4;
    this.minDist = opts.minDist ?? 0.25;
    this.taper = opts.taper ?? true;
    this.material.uniforms.color.value.copy(opts.color);
    this.material.uniforms.opacity.value = opts.opacity ?? 1;
    this.material.blending = opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending;
    this.material.fog = opts.additive === false;
    this.material.needsUpdate = true;
    this.mesh.visible = true;
    return this;
  }

  detach() { this.attached = false; }

  push(p) {
    if (this.count > 0) {
      const dx = p.x - this.px[0]; const dy = p.y - this.py[0]; const dz = p.z - this.pz[0];
      if (dx * dx + dy * dy + dz * dz < this.minDist * this.minDist && this.count > 1) {
        this.px[0] = p.x; this.py[0] = p.y; this.pz[0] = p.z; this.age[0] = 0;
        return;
      }
    }
    const n = Math.min(this.count, this.max - 1);
    for (let i = n; i > 0; i--) { this.px[i] = this.px[i - 1]; this.py[i] = this.py[i - 1]; this.pz[i] = this.pz[i - 1]; this.age[i] = this.age[i - 1]; }
    this.px[0] = p.x; this.py[0] = p.y; this.pz[0] = p.z; this.age[0] = 0;
    this.count = n + 1;
  }

  update(dt, camPos, head) {
    for (let i = 0; i < this.count; i++) this.age[i] += dt;
    if (head && this.attached) this.push(head);
    while (this.count > 0 && this.age[this.count - 1] > this.life) this.count--;
    if (!this.attached && this.count < 2) { this.active = false; this.mesh.visible = false; return; }
    const P = this.aPos.array; const A = this.aAlpha.array;
    const n = this.count;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1); const b = Math.min(n - 1, i + 1);
      tmpV.set(this.px[a] - this.px[b], this.py[a] - this.py[b], this.pz[a] - this.pz[b]);
      tmpV2.set(camPos.x - this.px[i], camPos.y - this.py[i], camPos.z - this.pz[i]);
      tmpV3.crossVectors(tmpV, tmpV2);
      const l = tmpV3.length() || 1;
      const t = n > 1 ? i / (n - 1) : 0;
      const w = this.width * (this.taper ? 1 - t * 0.85 : 1) / l;
      const o = i * 6;
      P[o] = this.px[i] + tmpV3.x * w; P[o + 1] = this.py[i] + tmpV3.y * w; P[o + 2] = this.pz[i] + tmpV3.z * w;
      P[o + 3] = this.px[i] - tmpV3.x * w; P[o + 4] = this.py[i] - tmpV3.y * w; P[o + 5] = this.pz[i] - tmpV3.z * w;
      const al = clamp(1 - this.age[i] / this.life, 0, 1) * (1 - t);
      A[i * 2] = al; A[i * 2 + 1] = al;
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.aPos.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
  }

  stop() { this.active = false; this.attached = false; this.count = 0; this.mesh.visible = false; }
}

// ---------------------------------------------------------------- Fulmini
// Nastro frastagliato rivolto alla camera che si rigenera di continuo (sfarfallio).
class Bolt extends Trail {
  constructor(scene) {
    super(scene, 22);
    this.from = new THREE.Vector3();
    this.to = new THREE.Vector3();
  }

  fire(from, to, opts = {}) {
    this.start({ width: opts.width ?? 0.2, life: opts.life ?? 0.25, color: opts.color, opacity: opts.opacity ?? 1 });
    this.from.copy(from);
    this.to.copy(to);
    this.jag = opts.jag ?? 0.13;
    this.manual = !!opts.manual;
    this.t = 0;
    this.regenT = 0;
    this.build();
    return this;
  }

  set(from, to) { this.from.copy(from); this.to.copy(to); }

  build() {
    const d = tmpV.subVectors(this.to, this.from);
    const len = d.length() || 0.001;
    const segs = clamp(Math.round(len / 1.3), 3, this.max - 1);
    // due assi perpendicolari al fulmine per le deviazioni
    tmpV2.set(0, 1, 0);
    if (Math.abs(d.y / len) > 0.9) tmpV2.set(1, 0, 0);
    tmpV3.crossVectors(d, tmpV2).normalize();
    tmpV2.crossVectors(tmpV3, d).normalize();
    let ox = 0; let oy = 0;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const env = Math.sin(Math.PI * t);
      ox = ox * 0.45 + rand(-1, 1) * len * this.jag;
      oy = oy * 0.45 + rand(-1, 1) * len * this.jag;
      const ex = i === 0 || i === segs ? 0 : ox * env;
      const ey = i === 0 || i === segs ? 0 : oy * env;
      this.px[i] = this.from.x + d.x * t + tmpV3.x * ex + tmpV2.x * ey;
      this.py[i] = this.from.y + d.y * t + tmpV3.y * ex + tmpV2.y * ey;
      this.pz[i] = this.from.z + d.z * t + tmpV3.z * ex + tmpV2.z * ey;
    }
    this.count = segs + 1;
  }

  update(dt, camPos) {
    this.t += dt;
    if (!this.manual && this.t >= this.life) { this.stop(); return; }
    this.regenT -= dt;
    if (this.regenT <= 0) { this.build(); this.regenT = 0.04; }
    const fade = this.manual ? 1 : 1 - this.t / this.life;
    const al = fade * (0.55 + Math.random() * 0.45);
    const P = this.aPos.array; const A = this.aAlpha.array;
    const n = this.count;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1); const b = Math.min(n - 1, i + 1);
      tmpV.set(this.px[a] - this.px[b], this.py[a] - this.py[b], this.pz[a] - this.pz[b]);
      tmpV2.set(camPos.x - this.px[i], camPos.y - this.py[i], camPos.z - this.pz[i]);
      tmpV3.crossVectors(tmpV, tmpV2);
      const w = this.width / (tmpV3.length() || 1);
      const o = i * 6;
      P[o] = this.px[i] + tmpV3.x * w; P[o + 1] = this.py[i] + tmpV3.y * w; P[o + 2] = this.pz[i] + tmpV3.z * w;
      P[o + 3] = this.px[i] - tmpV3.x * w; P[o + 4] = this.py[i] - tmpV3.y * w; P[o + 5] = this.pz[i] - tmpV3.z * w;
      A[i * 2] = al; A[i * 2 + 1] = al;
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.aPos.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- Fasci
const BEAM_FS = `
uniform vec3 color; uniform float opacity; uniform float time; uniform float flicker;
varying vec2 vUv;
void main() {
  float across = abs(vUv.y * 2.0 - 1.0);
  float n = sin(vUv.x * 60.0 - time * 50.0) * 0.5 + 0.5;
  float core = smoothstep(0.32, 0.0, across);
  float glow = pow(1.0 - across, 2.2);
  float ends = smoothstep(0.0, 0.02, vUv.x) * smoothstep(1.0, 0.97, vUv.x);
  float f = 1.0 - flicker * 0.35 * n;
  vec3 c = color * glow * 1.6 + vec3(1.0) * core * 3.0;
  gl_FragColor = vec4(c * f, (glow * 0.9 + core) * opacity * ends);
}`;

class Beam {
  constructor(scene) {
    this.material = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color() }, opacity: { value: 1 }, time: { value: 0 }, flicker: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const geo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 7;
    this.mesh.matrixAutoUpdate = false;
    scene.add(this.mesh);
    this.active = false;
    this.from = new THREE.Vector3();
    this.to = new THREE.Vector3();
  }

  start(from, to, opts) {
    this.active = true;
    this.from.copy(from); this.to.copy(to);
    this.radius = opts.radius ?? 0.3;
    this.duration = opts.duration ?? 0.15;
    this.time = 0;
    this.manual = !!opts.manual;
    this.material.uniforms.color.value.copy(opts.color);
    this.material.uniforms.flicker.value = opts.flicker ?? 1;
    this.mesh.visible = true;
    return this;
  }

  set(from, to, radius) { this.from.copy(from); this.to.copy(to); if (radius !== undefined) this.radius = radius; }

  update(dt, camPos) {
    this.time += dt;
    this.material.uniforms.time.value += dt;
    let k = 1;
    if (!this.manual) {
      k = 1 - this.time / this.duration;
      if (k <= 0) { this.stop(); return; }
    }
    this.material.uniforms.opacity.value = this.manual ? 1 : k;
    const dir = tmpV.subVectors(this.to, this.from);
    const len = dir.length() || 0.001;
    dir.divideScalar(len);
    const mid = tmpV2.copy(this.from).addScaledVector(dir, len * 0.5);
    const view = tmpV3.subVectors(camPos, mid);
    const side = beamSide.crossVectors(dir, view).normalize();
    const normal = beamNormal.crossVectors(dir, side);
    const r = this.radius * (this.manual ? 1 : 0.6 + 0.4 * k) * 2;
    tmpM.makeBasis(dir.multiplyScalar(len), side.multiplyScalar(r), normal);
    tmpM.setPosition(this.from);
    this.mesh.matrix.copy(tmpM);
    this.mesh.matrixWorldNeedsUpdate = true;
  }

  stop() { this.active = false; this.mesh.visible = false; }
}

// ---------------------------------------------------------------- Onde d'urto
const RING_FS = `
uniform vec3 color; uniform float opacity; uniform float thickness; varying vec2 vUv;
void main() { float r = length(vUv - 0.5) * 2.0; if (r > 1.0) discard;
  float band = smoothstep(1.0 - thickness, 1.0 - thickness * 0.4, r) * smoothstep(1.0, 0.96, r);
  float inner = smoothstep(0.0, 1.0, r) * 0.18;
  gl_FragColor = vec4(color, (band + inner) * opacity); }`;
const SPHERE_FS = `
uniform vec3 color; uniform float opacity; varying vec3 vN; varying vec3 vV;
void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); f = pow(f, 2.5);
  gl_FragColor = vec4(color, f * opacity); }`;

class Shockwave {
  constructor(scene, sphere) {
    this.sphere = sphere;
    if (sphere) {
      this.material = new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color() }, opacity: { value: 1 } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
        fragmentShader: SPHERE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), this.material);
    } else {
      this.material = new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color() }, opacity: { value: 1 }, thickness: { value: 0.3 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: RING_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -4,
      });
      this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.material);
    }
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    scene.add(this.mesh);
    this.active = false;
  }

  start(pos, opts) {
    this.active = true;
    this.mesh.position.copy(pos);
    this.time = 0;
    this.duration = opts.duration ?? 0.6;
    this.r0 = opts.r0 ?? 0.5;
    this.r1 = opts.radius ?? 6;
    this.alpha = opts.opacity ?? 1;
    this.grow = !!opts.grow; // avviso d'attacco: cresce linearmente e si intensifica
    this.material.uniforms.color.value.copy(opts.color);
    if (opts.normal && !this.sphere) this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), opts.normal);
    else this.mesh.quaternion.identity();
    this.mesh.visible = true;
  }

  update(dt) {
    this.time += dt;
    const k = this.time / this.duration;
    if (k >= 1) { this.active = false; this.mesh.visible = false; return; }
    const e = this.grow ? k : 1 - Math.pow(1 - k, 3);
    this.mesh.scale.setScalar(this.r0 + (this.r1 - this.r0) * e);
    this.material.uniforms.opacity.value = this.grow ? this.alpha * (0.35 + 0.65 * k) : this.alpha * (1 - k);
    if (!this.sphere) this.material.uniforms.thickness.value = this.grow ? 0.12 : 0.45 * (1 - k) + 0.08;
  }

  stop() { this.active = false; this.mesh.visible = false; }
}

// ---------------------------------------------------------------- Portali alieni
const PORTAL_FS = `
uniform float time; uniform float open; uniform vec3 colA; uniform vec3 colB;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x);
  float swirl = sin(a * 5.0 + r * 14.0 - time * 7.0) * 0.5 + 0.5;
  float swirl2 = sin(a * 3.0 - r * 9.0 + time * 4.0) * 0.5 + 0.5;
  float rim = smoothstep(0.78, 0.93, r) * smoothstep(1.0, 0.94, r);
  float core = smoothstep(0.55, 0.0, r);
  vec3 c = mix(colA, colB, swirl) * (0.35 + 0.65 * swirl2) * smoothstep(1.0, 0.2, r);
  c += colB * rim * 2.2 + vec3(1.2, 0.9, 1.4) * core * 0.6;
  float alpha = (smoothstep(1.0, 0.86, r) * (0.45 + 0.55 * swirl) + rim) * open;
  gl_FragColor = vec4(c, alpha);
}`;

class Portal {
  constructor(scene) {
    this.material = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, open: { value: 0 }, colA: { value: new THREE.Color(0.35, 0.05, 0.6) }, colB: { value: new THREE.Color(1.3, 0.45, 2.2) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: PORTAL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this.active = false;
  }

  start(pos, normal, radius, duration) {
    this.active = true;
    this.time = 0;
    this.duration = duration;
    this.radius = radius;
    this.mesh.position.copy(pos);
    this.mesh.lookAt(tmpV.copy(pos).add(normal));
    this.mesh.visible = true;
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    const open = Math.min(1, t / 0.35) * Math.min(1, Math.max(0, (this.duration - t) / 0.4));
    if (t >= this.duration) { this.stop(); return; }
    const e = 1 - Math.pow(1 - Math.min(1, t / 0.35), 3);
    const s = this.radius * (t < this.duration - 0.4 ? e : open);
    this.mesh.scale.set(s, s, 1);
    this.mesh.rotation.z += dt * 0.8;
    this.material.uniforms.time.value = t;
    this.material.uniforms.open.value = open;
  }

  stop() { this.active = false; this.mesh.visible = false; }
}

// ---------------------------------------------------------------- Sistema
export class VFXSystem {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.camera = game.camera;
    const q = Settings.quality();
    this.q = q;
    this.mul = q.maxParticles >= 6000 ? 1 : q.maxParticles >= 3000 ? 0.8 : 0.5;
    this.add = new ParticlePool(this.scene, Math.floor(q.maxParticles * 0.6), true);
    this.smoke = new ParticlePool(this.scene, Math.floor(q.maxParticles * 0.4), false);
    this.trails = Array.from({ length: 28 }, () => new Trail(this.scene));
    this.beams = Array.from({ length: 14 }, () => new Beam(this.scene));
    this.rings = Array.from({ length: 12 }, () => new Shockwave(this.scene, false));
    this.spheres = Array.from({ length: 8 }, () => new Shockwave(this.scene, true));
    this.portals = Array.from({ length: 4 }, () => new Portal(this.scene));
    this.bolts = Array.from({ length: 18 }, () => new Bolt(this.scene));
    this.lights = Array.from({ length: 4 }, () => {
      const l = new THREE.PointLight(0xffffff, 0, 30, 2);
      l.userData = { t: 0, d: 1, i: 0 };
      this.scene.add(l);
      return l;
    });
    this.lightCursor = 0;
    this.emitters = []; // fuochi e colonne di fumo persistenti
    this.buildDecals();
    this.buildDebris(q.maxDebris);
    this.camPos = new THREE.Vector3();
    this.onResize();
    window.addEventListener('resize', () => this.onResize());
  }

  onResize() {
    const h = this.game.render.renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    this.pixelScale = h / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
  }

  // ---- Decalcomanie al suolo
  buildDecals() {
    this.decals = [];
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: crackTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, color: 0xffffff }));
      m.visible = false;
      m.renderOrder = 2;
      this.scene.add(m);
      this.decals.push({ mesh: m, life: 0, max: 1 });
    }
    this.decalCursor = 0;
  }

  decal(pos, size, life = 14, tint = 0xffffff) {
    const d = this.decals[this.decalCursor++ % this.decals.length];
    d.mesh.position.set(pos.x, pos.y + 0.035, pos.z);
    d.mesh.rotation.y = Math.random() * Math.PI * 2;
    d.mesh.scale.set(size, 1, size);
    d.mesh.material.color.set(tint);
    d.mesh.material.opacity = 1;
    d.mesh.visible = true;
    d.life = life; d.max = life;
  }

  // ---- Detriti fisici
  buildDebris(n) {
    this.debrisN = n;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.1 });
    this.debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, n);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.castShadow = this.q.shadows;
    this.debrisMesh.frustumCulled = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) { this.debrisMesh.setMatrixAt(i, zero); this.debrisMesh.setColorAt(i, tmpC.set(0x888888)); }
    this.scene.add(this.debrisMesh);
    this.debris = Array.from({ length: n }, () => ({ active: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 1, life: 0, floor: 0 }));
    this.debrisCursor = 0;
  }

  spawnDebris(pos, count, opts = {}) {
    const n = Math.round(count * this.mul);
    const floor = opts.floor ?? 0;
    for (let k = 0; k < n; k++) {
      const i = this.debrisCursor++ % this.debrisN;
      const d = this.debris[i];
      d.active = true;
      d.p.set(pos.x + rand(-0.4, 0.4), pos.y + rand(0, 0.4), pos.z + rand(-0.4, 0.4));
      const sp = rand(opts.speed?.[0] ?? 4, opts.speed?.[1] ?? 12);
      const a = Math.random() * Math.PI * 2;
      const up = rand(0.4, 1);
      d.v.set(Math.cos(a) * sp * (1 - up * 0.5), sp * up * (opts.up ?? 1), Math.sin(a) * sp * (1 - up * 0.5));
      if (opts.dir) d.v.addScaledVector(opts.dir, rand(2, 8));
      d.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      d.w.set(rand(-10, 10), rand(-10, 10), rand(-10, 10));
      d.s = rand(opts.size?.[0] ?? 0.12, opts.size?.[1] ?? 0.45);
      d.life = rand(2.5, 4.5);
      d.floor = floor;
      const col = opts.colors ? opts.colors[Math.floor(Math.random() * opts.colors.length)] : 0x8a8680;
      this.debrisMesh.setColorAt(i, tmpC.set(col));
    }
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  updateDebris(dt) {
    let any = false;
    for (let i = 0; i < this.debrisN; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      any = true;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        this.debrisMesh.setMatrixAt(i, tmpM.makeScale(0, 0, 0));
        continue;
      }
      d.v.y -= 26 * dt;
      d.p.addScaledVector(d.v, dt);
      const half = d.s * 0.5;
      if (d.p.y < d.floor + half) {
        d.p.y = d.floor + half;
        d.v.y *= -0.35;
        d.v.x *= 0.6; d.v.z *= 0.6;
        d.w.multiplyScalar(0.6);
      }
      d.r.x += d.w.x * dt; d.r.y += d.w.y * dt; d.r.z += d.w.z * dt;
      const s = d.s * Math.min(1, d.life / 0.6);
      tmpQ.setFromEuler(d.r);
      tmpS.set(s, s * 0.7, s * 0.9);
      tmpM.compose(d.p, tmpQ, tmpS);
      this.debrisMesh.setMatrixAt(i, tmpM);
    }
    if (any || this.debrisDirty) this.debrisMesh.instanceMatrix.needsUpdate = true;
    this.debrisDirty = any;
  }

  // ---- API di base
  emit(o) {
    const pool = o.smoke ? this.smoke : this.add;
    const n = Math.max(o.min ?? 0, Math.round((o.count ?? 1) * (o.exact ? 1 : this.mul)));
    const c0 = o.color || [1, 1, 1];
    const c1 = o.color2 || c0;
    const sp = o.speed || [0, 0];
    const life = o.life || [0.3, 0.6];
    const size = o.size || [0.3, 0.6];
    const sizeEnd = o.sizeEnd ?? null;
    const j = o.jitter || 0;
    for (let k = 0; k < n; k++) {
      let dx; let dy; let dz;
      if (o.dir) {
        const s = o.spread ?? 0.3;
        dx = o.dir.x + rand(-s, s); dy = o.dir.y + rand(-s, s); dz = o.dir.z + rand(-s, s);
      } else {
        dx = rand(-1, 1); dy = rand(-1, 1) * (o.flat ? 0.15 : 1); dz = rand(-1, 1);
      }
      const l = Math.hypot(dx, dy, dz) || 1;
      const v = rand(sp[0], sp[1]) / l;
      const s0 = rand(size[0], size[1]);
      const s1 = sizeEnd === null ? s0 * 0.2 : s0 * sizeEnd;
      pool.spawn(
        o.pos.x + rand(-j, j), o.pos.y + rand(-j, j) * (o.flat ? 0.2 : 1), o.pos.z + rand(-j, j),
        dx * v + (o.vel?.x || 0), dy * v + (o.vel?.y || 0) + (o.up || 0), dz * v + (o.vel?.z || 0),
        rand(life[0], life[1]), s0, s1, c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], o.alpha ?? 1, o.drag ?? 1.5, o.gravity ?? 0, o.smoke ? 1 : 0,
      );
    }
  }

  trail(opts) {
    const t = this.trails.find((x) => !x.active) || this.trails[0];
    return t.start(opts);
  }

  beam(from, to, opts) {
    const b = this.beams.find((x) => !x.active) || this.beams[0];
    return b.start(from, to, opts);
  }

  ring(pos, opts) {
    const r = this.rings.find((x) => !x.active) || this.rings[0];
    r.start(pos, opts);
    return r;
  }

  sphere(pos, opts) {
    const s = this.spheres.find((x) => !x.active) || this.spheres[0];
    s.start(pos, opts);
    return s;
  }

  // Fulmine tra due punti con diramazioni, scintille e lampo di luce.
  lightning(from, to, opts = {}) {
    const color = opts.color || LIGHTNING_C;
    const main = (this.bolts.find((x) => !x.active) || this.bolts[0]).fire(from, to, { ...opts, color });
    const len = from.distanceTo(to);
    const branches = opts.branches ?? Math.min(3, Math.floor(len / 5));
    for (let i = 0; i < branches; i++) {
      const b = this.bolts.find((x) => !x.active);
      if (!b) break;
      const k = Math.floor(rand(0.2, 0.8) * (main.count - 1));
      tmpV.set(main.px[k], main.py[k], main.pz[k]);
      tmpV2.set(rand(-1, 1), rand(-0.6, 0.4), rand(-1, 1)).normalize().multiplyScalar(len * rand(0.15, 0.35)).add(tmpV);
      b.fire(tmpV, tmpV2, { width: (opts.width ?? 0.2) * 0.45, life: (opts.life ?? 0.25) * 0.8, color, jag: 0.18, opacity: 0.8 });
    }
    if (opts.sparks !== false) {
      this.emit({ pos: to, count: 10, speed: [4, 14], life: [0.15, 0.4], size: [0.08, 0.16], color: [2.2, 2.8, 4], color2: [0.6, 0.8, 2], gravity: 10, drag: 2 });
      this.emit({ pos: to, count: 2, exact: true, life: [0.06, 0.1], size: [1.4, 2.2], sizeEnd: 1.3, color: [1.6, 2, 3.4], drag: 0 });
    }
    if (opts.light !== false) this.flash(to, 0xaac8ff, opts.lightIntensity ?? 30, 22, 0.16);
    return main;
  }

  portal(pos, normal, radius = 2.6, duration = 2) {
    const p = this.portals.find((x) => !x.active) || this.portals[0];
    p.start(pos, normal, radius, duration);
    return p;
  }

  flash(pos, color, intensity, distance = 25, duration = 0.18) {
    const l = this.lights[this.lightCursor++ % this.lights.length];
    l.position.copy(pos);
    l.color.set(color);
    l.distance = distance;
    l.userData.t = duration; l.userData.d = duration; l.userData.i = intensity;
    l.intensity = intensity;
  }

  // ---- Effetti composti
  sparks(pos, color = [3, 2.4, 1.4], count = 14, dir = null, speed = 14) {
    this.emit({ pos, count, dir, spread: dir ? 0.7 : 0, speed: [speed * 0.4, speed], life: [0.18, 0.45], size: [0.06, 0.14], sizeEnd: 0.4, color, color2: [1.2, 0.4, 0.1], gravity: 16, drag: 2 });
  }

  energyImpact(pos, color, scale = 1, normal = null) {
    const c = color;
    this.emit({ pos, count: 6 * scale, speed: [0, 1], life: [0.08, 0.16], size: [1.2 * scale, 2.2 * scale], sizeEnd: 1.6, color: [c[0] * 2, c[1] * 2, c[2] * 2], color2: c, drag: 4 });
    this.emit({ pos, count: 16 * scale, dir: normal, spread: normal ? 0.9 : 0, speed: [4, 16 * Math.sqrt(scale)], life: [0.15, 0.4], size: [0.08, 0.18], color: [c[0] * 2.5, c[1] * 2.5, c[2] * 2.5], color2: c, gravity: 8, drag: 3 });
    this.flash(pos, new THREE.Color(c[0], c[1], c[2]), 18 * scale, 10 * scale, 0.12);
  }

  explosion(pos, scale = 1, opts = {}) {
    const floor = opts.floor ?? 0;
    const s = scale;
    // nucleo incandescente
    this.emit({ pos, count: 6 * s, min: 3, speed: [0, 2], life: [0.12, 0.22], size: [3 * s, 5 * s], sizeEnd: 1.5, color: [6, 4.6, 2.6], color2: [3, 1.2, 0.3], drag: 3 });
    // palla di fuoco
    this.emit({ pos, count: 26 * s, min: 8, jitter: 0.5 * s, speed: [3 * s, 9 * s], life: [0.35, 0.8], size: [1.6 * s, 3.2 * s], sizeEnd: 1.6, color: [4, 2.2, 0.7], color2: [0.9, 0.25, 0.05], drag: 4, up: 1.5 });
    // fumo
    this.emit({ smoke: true, pos, count: 16 * s, min: 5, jitter: 0.8 * s, speed: [2 * s, 6 * s], life: [1.6, 3.2], size: [2.2 * s, 4 * s], sizeEnd: 2.4, color: [0.18, 0.16, 0.15], color2: [0.42, 0.4, 0.38], alpha: 0.75, drag: 2.2, up: 2.2 });
    // scintille
    this.emit({ pos, count: 30 * s, min: 10, speed: [10 * s, 26 * s], life: [0.4, 1.0], size: [0.08, 0.18], sizeEnd: 0.4, color: [4, 3, 1.5], color2: [1.5, 0.4, 0.05], gravity: 18, drag: 1.5 });
    this.sphere(pos, { color: new THREE.Color(1.4, 0.7, 0.3), radius: 5 * s, r0: 0.5, duration: 0.45, opacity: 0.9 });
    if (pos.y - floor < 3 * s) {
      this.ring(tmpV.set(pos.x, floor + 0.06, pos.z), { color: new THREE.Color(1.2, 0.75, 0.4), radius: 7 * s, duration: 0.6, opacity: 0.8 });
      this.decal(tmpV.set(pos.x, floor, pos.z), 4 * s, 18, 0x222222);
      this.spawnDebris(tmpV.set(pos.x, floor + 0.2, pos.z), 10 * s, { floor, colors: opts.debrisColors || [0x6f6b66, 0x4a4845, 0x8a857c, 0x2e2e30] });
    }
    this.flash(pos, 0xff9a4a, 60 * s, 28 * s, 0.35);
    EventBus.emit(Events.CAMERA_SHAKE, { amount: Math.min(0.8, 0.35 * s * this.proximity(pos, 40)) });
  }

  groundImpact(pos, radius, opts = {}) {
    const floor = pos.y;
    const color = opts.dustColor || [0.45, 0.4, 0.34];
    this.emit({ smoke: true, pos: tmpV.set(pos.x, floor + 1.1, pos.z), count: 24 * (radius / 6), min: 8, flat: true, jitter: radius * 0.25, speed: [radius * 1.4, radius * 3], life: [0.8, 1.8], size: [1.4, 2.6], sizeEnd: 2.2, color, color2: [color[0] * 1.2, color[1] * 1.2, color[2] * 1.2], alpha: 0.55, drag: 2.6, up: 1.2 });
    this.ring(tmpV.set(pos.x, floor + 0.08, pos.z), { color: opts.ringColor || new THREE.Color(0.9, 0.85, 0.8), radius: radius * 1.4, duration: 0.55, opacity: 0.85 });
    this.decal(tmpV.set(pos.x, floor, pos.z), radius * 1.1, 20);
    this.spawnDebris(tmpV.set(pos.x, floor + 0.2, pos.z), opts.debris ?? 14, { floor, speed: [4, 11], colors: [0x6f6b66, 0x4a4845, 0x8a857c, 0x2e2e30] });
    if (opts.energy) {
      this.emit({ pos: tmpV.set(pos.x, floor + 0.4, pos.z), count: 24, flat: true, speed: [8, 18], life: [0.2, 0.45], size: [0.3, 0.6], color: opts.energy, color2: [0.2, 0.4, 1], drag: 4 });
    }
  }

  // Gli sprite di fumo vicini al suolo vanno sollevati di metà dimensione, altrimenti
  // l'asfalto li taglia con un bordo netto.
  dustPuff(pos, count = 6, color = [0.5, 0.46, 0.4]) {
    this.emit({ smoke: true, pos: tmpV3.set(pos.x, pos.y + 0.45, pos.z), count, flat: true, jitter: 0.4, speed: [1, 3.5], life: [0.6, 1.2], size: [0.6, 1.1], sizeEnd: 2.2, color, alpha: 0.5, drag: 3, up: 1.1 });
  }

  // Fuoco e fumo persistenti (auto in fiamme, macerie).
  addEmitter(pos, opts = {}) {
    const e = { pos: pos.clone(), fire: opts.fire ?? true, smoke: opts.smoke ?? true, life: opts.life ?? 25, scale: opts.scale ?? 1, acc: 0 };
    this.emitters.push(e);
    if (this.emitters.length > 24) this.emitters.shift();
    return e;
  }

  updateEmitters(dt) {
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      e.life -= dt;
      if (e.life <= 0) { this.emitters.splice(i, 1); continue; }
      if (this.camPos.distanceToSquared(e.pos) > 260 * 260) continue;
      e.acc += dt;
      if (e.acc < 0.06) continue;
      e.acc = 0;
      const s = e.scale;
      if (e.fire && e.life > 6) {
        this.emit({ pos: e.pos, count: 2 * s, exact: true, jitter: 0.6 * s, dir: tmpV.set(0, 1, 0), spread: 0.25, speed: [1.5, 3.5], life: [0.4, 0.8], size: [0.9 * s, 1.6 * s], sizeEnd: 0.3, color: [3.2, 1.6, 0.45], color2: [1.2, 0.3, 0.05], drag: 1 });
      }
      if (e.smoke) {
        this.emit({ smoke: true, pos: tmpV.set(e.pos.x, e.pos.y + 1.2 * s, e.pos.z), count: 1, exact: true, jitter: 0.5 * s, dir: tmpV2.set(0.15, 1, 0.05), spread: 0.15, speed: [2, 4], life: [3, 5.5], size: [1.6 * s, 2.6 * s], sizeEnd: 3.2, color: [0.12, 0.11, 0.1], color2: [0.32, 0.31, 0.3], alpha: 0.55, drag: 0.4 });
      }
    }
  }

  // Attenuazione dello shake con la distanza dalla camera.
  proximity(pos, range) { return clamp(1 - this.camPos.distanceTo(pos) / range, 0, 1); }

  onQualityChanged(q) {
    this.mul = q.maxParticles >= 6000 ? 1 : q.maxParticles >= 3000 ? 0.8 : 0.5;
    this.debrisMesh.castShadow = q.shadows;
  }

  reset() {
    this.add.clear();
    this.smoke.clear();
    this.emitters.length = 0;
    for (const t of this.trails) t.stop();
    for (const b of this.beams) b.stop();
    for (const r of this.rings) r.stop();
    for (const sp of this.spheres) sp.stop();
    for (const p of this.portals) p.stop();
    for (const b of this.bolts) b.stop();
    for (const d of this.decals) d.mesh.visible = false;
    // i frammenti inattivi non vengono più aggiornati: vanno nascosti subito, altrimenti restano congelati in scena
    for (let i = 0; i < this.debrisN; i++) { this.debris[i].active = false; this.debrisMesh.setMatrixAt(i, tmpM.makeScale(0, 0, 0)); }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    this.camPos.copy(this.camera.position);
    const scale = this.pixelScale * (this.camera.fov ? Math.tan(THREE.MathUtils.degToRad(68) / 2) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) : 1);
    this.add.material.uniforms.scale.value = scale;
    this.smoke.material.uniforms.scale.value = scale;
    this.updateEmitters(dt);
    this.add.update(dt);
    this.smoke.update(dt);
    for (const t of this.trails) if (t.active) t.update(dt, this.camPos, t.head || null);
    for (const b of this.beams) if (b.active) b.update(dt, this.camPos);
    for (const r of this.rings) if (r.active) r.update(dt);
    for (const s of this.spheres) if (s.active) s.update(dt);
    for (const p of this.portals) if (p.active) p.update(dt);
    for (const b of this.bolts) if (b.active) b.update(dt, this.camPos);
    for (const l of this.lights) {
      const u = l.userData;
      if (u.t > 0) { u.t -= dt; l.intensity = u.i * Math.max(0, u.t / u.d); } else l.intensity = 0;
    }
    for (const d of this.decals) {
      if (!d.mesh.visible) continue;
      d.life -= dt;
      d.mesh.material.opacity = clamp(d.life / 3, 0, 1);
      if (d.life <= 0) d.mesh.visible = false;
    }
    this.updateDebris(dt);
  }

  idleUpdate(dt) { this.update(dt); }
}
