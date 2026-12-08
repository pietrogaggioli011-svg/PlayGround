import * as THREE from 'three';

const VS = /* glsl */`
attribute float psize;
attribute float palpha;
attribute vec3 pcolor;
uniform float uScale;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vAlpha = palpha;
  vColor = pcolor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = min(psize * uScale / max(-mv.z, 0.1), 512.0);
  gl_Position = projectionMatrix * mv;
}`;

const FS = /* glsl */`
uniform float uSoft;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = dot(c, c) * 4.0;
  if (d > 1.0 || vAlpha <= 0.001) discard;
  float a = pow(1.0 - d, uSoft);
  gl_FragColor = vec4(vColor, a * vAlpha);
}`;

class System {
  constructor(max, additive) {
    this.max = max;
    this.next = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.a0 = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    const mk = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', mk(this.pos, 3));
    g.setAttribute('pcolor', mk(this.col, 3));
    g.setAttribute('psize', mk(this.size, 1));
    g.setAttribute('palpha', mk(this.alpha, 1));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      uniforms: { uScale: { value: 500 }, uSoft: { value: additive ? 1.6 : 1.0 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    this.active = 0;
  }

  emit(p, v, life, s0, s1, c0, c1, alpha = 1, drag = 0, grav = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = p.x; this.pos[i3 + 1] = p.y; this.pos[i3 + 2] = p.z;
    this.vel[i3] = v.x; this.vel[i3 + 1] = v.y; this.vel[i3 + 2] = v.z;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.c0[i3] = c0[0]; this.c0[i3 + 1] = c0[1]; this.c0[i3 + 2] = c0[2];
    this.c1[i3] = c1[0]; this.c1[i3 + 1] = c1[1]; this.c1[i3 + 2] = c1[2];
    this.a0[i] = alpha;
    this.drag[i] = drag;
    this.grav[i] = grav;
  }

  update(dt) {
    let active = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.size[i] = 0; }
        continue;
      }
      active++;
      this.life[i] -= dt;
      const t = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      const i3 = i * 3;
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.alpha[i] = this.a0[i] * (1 - t) * Math.min(1, t * 12 + 0.25);
      this.col[i3] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      this.col[i3 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      this.col[i3 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
    }
    this.active = active;
    const a = this.geo.attributes;
    a.position.needsUpdate = true;
    a.pcolor.needsUpdate = true;
    a.psize.needsUpdate = true;
    a.palpha.needsUpdate = true;
  }
}

const _v = new THREE.Vector3();
const _p = new THREE.Vector3();

function rndDir(out, scale = 1) {
  let x, y, z, d;
  do {
    x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1;
    d = x * x + y * y + z * z;
  } while (d > 1 || d < 0.01);
  return out.set(x, y, z).multiplyScalar(scale / Math.sqrt(d));
}

export class Particles {
  constructor(scene) {
    this.glow = new System(5000, true);
    this.smoke = new System(2500, false);
    scene.add(this.glow.points, this.smoke.points);
    // luci-lampo riutilizzabili (numero fisso: nessuna ricompilazione degli shader)
    this.flashes = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffa040, 0, 60, 1.6);
      l.userData.t = 0;
      scene.add(l);
      this.flashes.push(l);
    }
    this.flashIdx = 0;
  }

  setScale(px) {
    this.glow.mat.uniforms.uScale.value = px;
    this.smoke.mat.uniforms.uScale.value = px;
  }

  flash(pos, power = 1, color = 0xffa040) {
    const l = this.flashes[this.flashIdx];
    this.flashIdx = (this.flashIdx + 1) % this.flashes.length;
    l.position.copy(pos);
    l.color.set(color);
    l.userData.power = 40 * power;
    l.userData.t = 0.35;
    l.distance = 50 * Math.sqrt(power);
  }

  explosion(pos, scale = 1) {
    for (let i = 0; i < 45 * scale; i++) {
      rndDir(_v, (8 + Math.random() * 22) * scale);
      this.glow.emit(pos, _v, 0.5 + Math.random() * 0.5, 2.5 * scale, 6 * scale,
        [3.5, 2.2, 0.8], [1.2, 0.18, 0.02], 1, 3.2, -1);
    }
    for (let i = 0; i < 30 * scale; i++) {
      rndDir(_v, (4 + Math.random() * 8) * scale);
      _p.copy(pos).addScaledVector(_v, 0.15);
      this.smoke.emit(_p, _v, 1.8 + Math.random() * 1.6, 3 * scale, 11 * scale,
        [0.25, 0.22, 0.2], [0.42, 0.41, 0.4], 0.65, 1.6, -2.2);
    }
    for (let i = 0; i < 35 * scale; i++) {
      rndDir(_v, (18 + Math.random() * 30) * scale);
      _v.y += 6;
      this.glow.emit(pos, _v, 0.7 + Math.random() * 0.8, 0.5, 0.2,
        [4, 3, 1.4], [2, 0.6, 0.1], 1, 0.8, 18);
    }
    this.flash(pos, 1.5 * scale);
  }

  sparks(pos, normal, color = [3, 2.4, 1.2], n = 14, speed = 14) {
    for (let i = 0; i < n; i++) {
      rndDir(_v, speed * (0.4 + Math.random()));
      if (normal) _v.addScaledVector(normal, speed * 0.8);
      this.glow.emit(pos, _v, 0.25 + Math.random() * 0.35, 0.45, 0.1, color, [color[0] * 0.4, color[1] * 0.2, color[2] * 0.1], 1, 2, 12);
    }
  }

  impact(pos, color) {
    this.glow.emit(pos, _v.set(0, 0, 0), 0.18, 1.2, 4.5, color, [color[0] * 0.2, color[1] * 0.2, color[2] * 0.2], 1);
    this.sparks(pos, null, color, 8, 10);
  }

  trail(pos, vel, color = [0.5, 1.6, 2.2], size = 0.9, life = 0.25) {
    this.glow.emit(pos, vel, life, size, size * 0.2, color, [color[0] * 0.2, color[1] * 0.3, color[2] * 0.4], 0.8, 4);
  }

  smokePuff(pos, size = 1.2, life = 1.4, shade = 0.75) {
    rndDir(_v, 0.8);
    this.smoke.emit(pos, _v, life, size, size * 3.5, [shade, shade, shade], [shade * 0.9, shade * 0.9, shade * 0.9], 0.45, 0.8, -0.4);
  }

  dust(pos, n = 40, radius = 10) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      _v.set(Math.cos(a), 0.05 + Math.random() * 0.15, Math.sin(a)).multiplyScalar(radius * (0.8 + Math.random() * 0.6));
      this.smoke.emit(pos, _v, 1.0 + Math.random() * 0.8, 1.5, 5, [0.55, 0.5, 0.45], [0.6, 0.58, 0.55], 0.5, 2.5, 0);
    }
  }

  ring(pos, normal, color = [1.2, 2.2, 2.6], n = 48, speed = 40) {
    const t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
    t1.set(normal.y, normal.z, normal.x).cross(normal).normalize();
    t2.crossVectors(normal, t1);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      _v.copy(t1).multiplyScalar(Math.cos(a) * speed).addScaledVector(t2, Math.sin(a) * speed);
      this.glow.emit(pos, _v, 0.45, 1.6, 0.4, color, [color[0] * 0.2, color[1] * 0.2, color[2] * 0.2], 0.9, 3);
    }
  }

  update(dt) {
    this.glow.update(dt);
    this.smoke.update(dt);
    for (const l of this.flashes) {
      if (l.userData.t > 0) {
        l.userData.t -= dt;
        l.intensity = Math.max(0, l.userData.t / 0.35) * l.userData.power;
      } else if (l.intensity !== 0) {
        l.intensity = 0;
      }
    }
  }
}
