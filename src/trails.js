// Scie a nastro (vapore dalle punte delle ali, energia dai propulsori).
// Un nastro è una striscia di triangoli rivolta verso la camera, aggiornata
// sulla CPU: pochi punti, nessuna allocazione per frame.
import * as THREE from 'three';

const VS = `
attribute float alpha;
varying float vA;
void main() {
  vA = alpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FS = `
uniform vec3 uColor;
varying float vA;
void main() { gl_FragColor = vec4(uColor * vA, vA); }`;

const _t = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Vector3();

export class Ribbon {
  constructor(scene, { count = 40, width = 0.3, color = 0xffffff, opacity = 0.4, life = 0.7, additive = false } = {}) {
    this.n = count;
    this.width = width;
    this.life = life;
    this.opacity = opacity;
    this.pts = Array.from({ length: count }, () => new THREE.Vector3());
    this.age = new Float32Array(count).fill(1e9);
    this.head = -1;
    this.len = 0;
    this.pos = new Float32Array(count * 6);
    this.alpha = new Float32Array(count * 2);
    const idx = [];
    for (let i = 0; i < count - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS,
      uniforms: { uColor: { value: new THREE.Color(color) } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    if (!additive) {
      // colore non premoltiplicato con miscelazione normale
      mat.fragmentShader = 'uniform vec3 uColor;\nvarying float vA;\nvoid main() { gl_FragColor = vec4(uColor, vA); }';
    }
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  reset() { this.len = 0; this.mesh.visible = false; }

  update(dt, p, active, camPos, strength = 1) {
    for (let i = 0; i < this.n; i++) this.age[i] += dt;
    if (active) {
      if (this.len && this.pts[this.head].distanceToSquared(p) > 2500) this.len = 0;  // teletrasporto
      this.head = (this.head + 1) % this.n;
      this.pts[this.head].copy(p);
      this.age[this.head] = 0;
      this.len = Math.min(this.len + 1, this.n);
    }
    const len = this.len;
    if (len < 2 || this.age[(this.head - len + 1 + this.n) % this.n] > this.life && this.age[this.head] > this.life) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    const n = this.n, pos = this.pos, alpha = this.alpha;
    for (let k = 0; k < len; k++) {
      const i = (this.head - k + n) % n;
      const prev = this.pts[(this.head - Math.max(0, k - 1) + n) % n];
      const next = this.pts[(this.head - Math.min(len - 1, k + 1) + n) % n];
      const P = this.pts[i];
      _t.subVectors(prev, next);
      _c.subVectors(camPos, P);
      _s.crossVectors(_t, _c);
      const sl = _s.length();
      const fadeAge = Math.max(0, 1 - this.age[i] / this.life);
      const taper = 1 - k / (len - 1);
      const w = this.width * (0.35 + 0.65 * fadeAge) * (0.4 + 0.6 * taper);
      if (sl > 1e-6) _s.multiplyScalar(w / sl); else _s.set(0, 0, 0);
      pos[k * 6] = P.x + _s.x; pos[k * 6 + 1] = P.y + _s.y; pos[k * 6 + 2] = P.z + _s.z;
      pos[k * 6 + 3] = P.x - _s.x; pos[k * 6 + 4] = P.y - _s.y; pos[k * 6 + 5] = P.z - _s.z;
      // dissolvenza vicino alla camera e quando il nastro è visto di taglio (niente "fasci" a schermo intero)
      const cl = _c.length() || 1, tl = _t.length() || 1;
      const near = Math.min(1, Math.max(0, (cl - 2.5) / 7));
      const along = Math.abs(_t.dot(_c)) / (tl * cl);
      const a = this.opacity * strength * fadeAge * taper * Math.min(1, k / 2 + 0.3) * near * near * (1 - along ** 8);
      alpha[k * 2] = alpha[k * 2 + 1] = a;
    }
    this.geo.setDrawRange(0, (len - 1) * 6);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }
}
