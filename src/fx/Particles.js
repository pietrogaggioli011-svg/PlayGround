// Sistema di particelle su GPU (THREE.Points) con buffer circolare preallocato: nessuna allocazione
// a runtime. Due pool: additivo (fuoco, scintille, bagliori) e alpha (fumo, polvere).
import * as THREE from 'three';
import { settings } from '../core/Settings.js';

const vert = /* glsl */`
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  attribute float aRot;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  varying float vRot;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vRot = aRot;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const fragAdd = /* glsl */`
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    float a = pow(max(0.0, 1.0 - d), 1.8) * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * a, a);
  }
`;
const fragSmoke = /* glsl */`
  varying float vAlpha;
  varying vec3 vColor;
  varying float vRot;
  float h(vec2 p) { return fract(sin(dot(p, vec2(12.7, 311.7))) * 43758.5); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float cs = cos(vRot), sn = sin(vRot);
    c = mat2(cs, -sn, sn, cs) * c;
    float d = length(c) * 2.0;
    float puff = n(c * 5.0 + vRot * 3.0) * 0.6 + n(c * 11.0 - vRot) * 0.4;
    float a = smoothstep(1.0, 0.2, d + (puff - 0.5) * 0.7) * vAlpha;
    if (a < 0.004) discard;
    vec3 col = vColor * (0.75 + puff * 0.45);
    gl_FragColor = vec4(col, a);
  }
`;

class Pool {
  constructor(count, additive) {
    this.count = count;
    this.cursor = 0;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.col0 = new Float32Array(count * 3);
    this.col1 = new Float32Array(count * 3);
    this.size = new Float32Array(count);
    this.size0 = new Float32Array(count);
    this.size1 = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.alpha0 = new Float32Array(count);
    this.rot = new Float32Array(count);
    this.rotV = new Float32Array(count);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.drag = new Float32Array(count);
    this.grav = new Float32Array(count);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { uScale: { value: 500 } };
    const mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: additive ? fragAdd : fragSmoke,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 15;
    this.geo = g;
    this.active = 0;
  }

  emit(o) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    const i3 = i * 3;
    this.pos[i3] = o.x; this.pos[i3 + 1] = o.y; this.pos[i3 + 2] = o.z;
    this.vel[i3] = o.vx || 0; this.vel[i3 + 1] = o.vy || 0; this.vel[i3 + 2] = o.vz || 0;
    const c0 = o.color, c1 = o.color1 || o.color;
    this.col0[i3] = c0[0]; this.col0[i3 + 1] = c0[1]; this.col0[i3 + 2] = c0[2];
    this.col1[i3] = c1[0]; this.col1[i3 + 1] = c1[1]; this.col1[i3 + 2] = c1[2];
    this.size0[i] = o.size; this.size1[i] = o.size1 ?? o.size;
    this.alpha0[i] = o.alpha ?? 1;
    this.life[i] = this.maxLife[i] = o.life;
    this.drag[i] = o.drag ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.rot[i] = Math.random() * 6.28;
    this.rotV[i] = (Math.random() - 0.5) * (o.spin ?? 1);
  }

  update(dt) {
    let active = 0;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.size[i] = 0; } continue; }
      active++;
      this.life[i] -= dt;
      const t = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      const i3 = i * 3;
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.col[i3] = this.col0[i3] + (this.col1[i3] - this.col0[i3]) * t;
      this.col[i3 + 1] = this.col0[i3 + 1] + (this.col1[i3 + 1] - this.col0[i3 + 1]) * t;
      this.col[i3 + 2] = this.col0[i3 + 2] + (this.col1[i3 + 2] - this.col0[i3 + 2]) * t;
      this.size[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      // Dissolvenza: entra rapidamente, esce morbida.
      this.alpha[i] = this.alpha0[i] * Math.min(1, t * 12) * (1 - t * t);
      this.rot[i] += this.rotV[i] * dt;
    }
    this.active = active;
    const a = this.geo.attributes;
    a.position.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = a.aRot.needsUpdate = true;
  }

  clear() { this.life.fill(0); }
}

export class Particles {
  constructor(scene) {
    const f = settings.q.particles;
    this.add = new Pool(Math.round(9000 * f), true);
    this.smoke = new Pool(Math.round(3500 * f), false);
    scene.add(this.smoke.points, this.add.points);
  }
  setViewport(heightPx, fovDeg) {
    const s = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    this.add.uniforms.uScale.value = s;
    this.smoke.uniforms.uScale.value = s;
  }
  update(dt) { this.add.update(dt); this.smoke.update(dt); }
  clear() { this.add.clear(); this.smoke.clear(); }
}
