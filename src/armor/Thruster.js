// Fiamma dei propulsori: due coni additivi (nucleo bianco + inviluppo azzurro) con sfarfallio,
// "diamanti di Mach" durante il boost e un alone luminoso.
import * as THREE from 'three';

const flameVert = /* glsl */`
  uniform float uTime, uSeed;
  varying float vV;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vV = uv.y;                       // 0 = ugello, 1 = punta
    vec3 p = position;
    float wob = sin(uTime * 63.0 + uSeed + p.y * 9.0) * 0.06 + sin(uTime * 41.0 + uSeed * 2.0) * 0.04;
    p.xz *= 1.0 + wob * vV;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const flameFrag = /* glsl */`
  uniform vec3 uColor;
  uniform float uIntensity, uBoost, uCore, uTime;
  varying float vV;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    float edge = pow(abs(dot(normalize(vN), normalize(vView))), 1.4);
    float fall = pow(1.0 - vV, 1.6);
    vec3 col = mix(vec3(1.0), uColor, smoothstep(0.0, 0.5 + uCore * 0.4, vV));
    float diamonds = uBoost * pow(0.5 + 0.5 * cos(vV * 34.0 - uTime * 4.0), 10.0) * (1.0 - vV) * 2.5;
    float a = (fall * edge + diamonds * edge) * uIntensity;
    gl_FragColor = vec4(col * a * 3.0, a);
  }
`;

let haloTex = null;
function getHaloTexture() {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(200,240,255,0.85)');
  grd.addColorStop(0.45, 'rgba(90,180,255,0.25)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  haloTex = new THREE.CanvasTexture(c);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  return haloTex;
}
export { getHaloTexture };

export class Thruster {
  constructor({ radius = 0.05, length = 0.5, color = 0x7fd8ff, seed = Math.random() * 100 } = {}) {
    this.group = new THREE.Group();
    this.radius = radius;
    this.length = length;
    this.thrust = 0;
    this.boost = 0;
    const geo = new THREE.CylinderGeometry(1, 0.15, 1, 18, 10, true);
    geo.translate(0, -0.5, 0);
    // uv.y: 0 alla base (ugello) -> 1 in punta.
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setY(i, -pos.getY(i));
    const mk = (c, core) => new THREE.ShaderMaterial({
      vertexShader: flameVert,
      fragmentShader: flameFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 }, uSeed: { value: seed }, uColor: { value: new THREE.Color(c) },
        uIntensity: { value: 0 }, uBoost: { value: 0 }, uCore: { value: core },
      },
    });
    this.outer = new THREE.Mesh(geo, mk(color, 1));
    this.inner = new THREE.Mesh(geo, mk(0xdff6ff, 0));
    this.outer.renderOrder = 10; this.inner.renderOrder = 11;
    this.outer.frustumCulled = this.inner.frustumCulled = false;
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: getHaloTexture(), color: color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.halo.renderOrder = 12;
    this.group.add(this.outer, this.inner, this.halo);
  }

  setColor(c) {
    this.outer.material.uniforms.uColor.value.set(c);
    this.halo.material.color.set(c);
  }

  update(dt, time, thrust, boost) {
    // Inerzia: la fiamma cresce rapidamente e si spegne in modo morbido.
    const k = 1 - Math.exp(-(thrust > this.thrust ? 18 : 7) * dt);
    this.thrust += (thrust - this.thrust) * k;
    this.boost += (boost - this.boost) * (1 - Math.exp(-6 * dt));
    const t = this.thrust;
    const flick = 0.9 + Math.sin(time * 57 + this.radius * 100) * 0.06 + Math.random() * 0.08;
    const L = this.length * (0.25 + t * 0.9 + this.boost * 1.4) * flick;
    const R = this.radius * (0.8 + t * 0.4 + this.boost * 0.3);
    this.outer.scale.set(R, L, R);
    this.inner.scale.set(R * 0.45, L * 0.6, R * 0.45);
    for (const m of [this.outer, this.inner]) {
      const u = m.material.uniforms;
      u.uTime.value = time;
      u.uIntensity.value = Math.min(1.4, t * 1.1 + this.boost * 0.4);
      u.uBoost.value = this.boost;
    }
    const hs = this.radius * (3 + t * 6 + this.boost * 6) * flick;
    this.halo.scale.set(hs, hs, hs);
    this.halo.material.opacity = Math.min(1, t * 1.2 + 0.05);
    this.group.visible = t > 0.01 || this.boost > 0.01;
  }
}
