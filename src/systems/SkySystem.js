// Cielo atmosferico, sole/luna, stelle, nebbia e ciclo giorno/notte semplice.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { DAY_NIGHT } from '../core/Constants.js';
import { GameState } from '../core/GameState.js';
import { lerp, smoothstep, clamp } from '../core/MathUtils.js';

const DEG = Math.PI / 180;
const C = (hex) => new THREE.Color(hex);
const PALETTE = {
  hemiSky: { night: C(0x1c2848), dusk: C(0x8a6f8f), day: C(0xa8ccff) },
  hemiGround: { night: C(0x14161c), dusk: C(0x4a3a34), day: C(0x5b5248) },
  fog: { night: C(0x0d1426), dusk: C(0xa98d80), day: C(0xb3c8de) },
  sun: { low: C(0xffa060), high: C(0xfff3e2) },
  moon: C(0x9db4ff),
};

export class SkySystem {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.sky = new Sky();
    this.sky.scale.setScalar(2000);
    this.sky.renderOrder = -10;
    scene.add(this.sky);
    const u = this.sky.material.uniforms;
    u.mieCoefficient.value = 0.005;
    u.mieDirectionalG.value = 0.82;
    u.cloudCoverage.value = 0.38;
    u.cloudDensity.value = 0.45;
    u.cloudElevation.value = 0.55;

    this.key = new THREE.DirectionalLight(0xffffff, 3);
    this.key.castShadow = true;
    const sc = this.key.shadow.camera;
    sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 1; sc.far = 520;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.04;
    scene.add(this.key, this.key.target);

    this.hemi = new THREE.HemisphereLight(0xa8ccff, 0x5b5248, 1);
    scene.add(this.hemi);

    scene.fog = new THREE.FogExp2(0xb3c8de, 0.0024);

    this.nightDome = this.makeNightDome();
    scene.add(this.nightDome);
    this.stars = this.makeStars();
    scene.add(this.stars);
    this.moon = new THREE.Mesh(
      new THREE.CircleGeometry(22, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.7, 2.0), fog: false, transparent: true, depthWrite: false }),
    );
    this.moon.renderOrder = -9;
    scene.add(this.moon);

    this.sunDir = new THREE.Vector3();
    this.moonDir = new THREE.Vector3();
    this.nightFactor = 0;
    this.dayFactor = 1;
    this.hour = DAY_NIGHT.START_HOUR;
    this.tmpColor = new THREE.Color();
    this.shadowSize = 2048;
  }

  // Cupola additiva: blu profondo allo zenit e inquinamento luminoso caldo all'orizzonte.
  makeNightDome() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { opacity: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float opacity; varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 zenith = vec3(0.012, 0.03, 0.085);
          vec3 horizon = vec3(0.13, 0.09, 0.12);
          vec3 c = mix(horizon, zenith, pow(h, 0.45));
          gl_FragColor = vec4(c * opacity, 1.0);
        }`,
      side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(950, 32, 16), mat);
    m.renderOrder = -9.5;
    m.frustumCulled = false;
    return m;
  }

  makeStars() {
    const count = 1800;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const v = Math.random() * 0.95 + 0.05;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(v);
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * 900;
      pos[i * 3 + 1] = Math.cos(phi) * 900;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * 900;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = -9;
    pts.frustumCulled = false;
    return pts;
  }

  setShadowMapSize(size) {
    if (this.shadowSize === size) return;
    this.shadowSize = size;
    this.key.shadow.mapSize.set(size, size);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null;
  }

  update(dt, camera, focus) {
    this.hour = (this.hour + (dt * 24) / DAY_NIGHT.DAY_LENGTH) % 24;
    GameState.hour = this.hour;
    const t = ((this.hour - 6) / 12) * Math.PI; // 0 all'alba, PI al tramonto
    const elev = Math.sin(t) * 62 * DEG;
    const azim = ((this.hour / 24) * Math.PI * 2) + Math.PI * 0.35;
    this.sunDir.set(Math.cos(elev) * Math.sin(azim), Math.sin(elev), Math.cos(elev) * Math.cos(azim)).normalize();
    this.moonDir.copy(this.sunDir).multiplyScalar(-1);
    if (this.moonDir.y < 0.25) this.moonDir.y = 0.25;
    this.moonDir.normalize();

    const eDeg = elev / DEG;
    this.dayFactor = smoothstep(-5, 8, eDeg);
    this.nightFactor = 1 - smoothstep(-9, 3, eDeg);
    const golden = 1 - smoothstep(4, 28, Math.abs(eDeg)); // vicino all'orizzonte

    // Cielo
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.turbidity.value = lerp(3.5, 9, golden);
    u.rayleigh.value = lerp(1.1, 2.8, golden) * (1 - this.nightFactor * 0.6);
    u.time.value += dt;
    this.sky.position.copy(camera.position);

    // Luce principale: sole di giorno, luna di notte
    const useSun = eDeg > -3;
    const dir = useSun ? this.sunDir : this.moonDir;
    if (useSun) {
      this.key.color.copy(PALETTE.sun.high).lerp(PALETTE.sun.low, golden);
      this.key.intensity = 3.4 * smoothstep(-3, 7, eDeg);
    } else {
      this.key.color.copy(PALETTE.moon);
      this.key.intensity = 0.55 * this.nightFactor;
    }
    // L'ombra segue il punto di interesse, agganciata alla griglia dei texel per evitare sfarfallii
    const texel = 150 / this.shadowSize;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    this.key.target.position.set(fx, 0, fz);
    this.key.position.set(fx + dir.x * 260, Math.max(30, dir.y * 260), fz + dir.z * 260);

    // Emisfera e nebbia
    const dusk = golden * (1 - this.nightFactor);
    this.blend(this.hemi.color, PALETTE.hemiSky, dusk);
    this.blend(this.hemi.groundColor, PALETTE.hemiGround, dusk);
    this.hemi.intensity = lerp(0.55, 1.15, this.dayFactor);
    this.blend(this.scene.fog.color, PALETTE.fog, dusk);
    this.scene.fog.density = lerp(0.0017, 0.0026, this.nightFactor);

    this.scene.environmentIntensity = lerp(0.3, 0.95, this.dayFactor);
    this.renderer.toneMappingExposure = lerp(1.05, 0.62, this.dayFactor);

    // Stelle, cupola notturna e luna
    this.nightDome.position.copy(camera.position);
    this.nightDome.material.uniforms.opacity.value = this.nightFactor;
    this.nightDome.visible = this.nightFactor > 0.01;
    this.stars.position.copy(camera.position);
    this.stars.material.opacity = clamp(this.nightFactor * 1.1 - 0.1, 0, 1);
    this.moon.position.copy(camera.position).addScaledVector(this.moonDir, 900);
    this.moon.lookAt(camera.position);
    this.moon.material.opacity = this.nightFactor;
    this.moon.visible = this.nightFactor > 0.01;
  }

  blend(target, set, dusk) {
    target.copy(set.day).lerp(set.night, this.nightFactor);
    target.lerp(set.dusk, dusk * 0.85);
  }
}
