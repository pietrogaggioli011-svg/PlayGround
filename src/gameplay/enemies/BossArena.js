// Arena del boss: colonna di luce che indica dove andare e barriera d'energia cilindrica
// che si alza all'inizio dello scontro (tiene eroe e boss dentro l'arena).
import * as THREE from 'three';
import { BOSS_ARENA } from '../../core/Constants.js';
import { damp } from '../../core/MathUtils.js';

// Barriera: bagliore intenso solo alla base, griglia leggera sopra; svanisce vicino alla camera
// (altrimenti tingerebbe tutta l'inquadratura quando la camera la sfiora).
const WALL_FS = `
uniform vec3 color; uniform float opacity; uniform float time; varying vec2 vUv; varying vec3 vW;
void main() {
  float h = vUv.y;
  float base = pow(1.0 - h, 10.0) * 0.6;
  float wave = 0.5 + 0.5 * sin(vUv.x * 160.0 + time * 3.0 + h * 20.0);
  float grid = step(0.975, fract(vUv.x * 56.0)) * 0.4 + step(0.965, fract(h * 9.0 - time * 0.5)) * 0.3;
  float a = base * (0.7 + wave * 0.3) + grid * smoothstep(1.0, 0.55, h) * 0.4 + 0.01;
  a *= smoothstep(4.0, 16.0, distance(vW, cameraPosition));
  gl_FragColor = vec4(color, a * opacity);
}`;

const BEACON_FS = `
uniform vec3 color; uniform float opacity; uniform float time; varying vec2 vUv;
void main() {
  float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
  float a = pow(edge, 2.0) * (1.0 - vUv.y) * (0.75 + 0.25 * sin(vUv.y * 40.0 - time * 6.0));
  gl_FragColor = vec4(color, a * opacity);
}`;

export class BossArena {
  constructor(game) {
    this.game = game;
    const R = BOSS_ARENA.radius;
    const H = BOSS_ARENA.wallHeight;
    const vs = 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
    this.wallMat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(1.3, 0.45, 2.4) }, opacity: { value: 0 }, time: { value: 0 } },
      vertexShader: vs, fragmentShader: WALL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 96, 1, true).translate(0, H / 2, 0), this.wallMat);
    this.wall.visible = false;
    this.wall.renderOrder = 5;
    this.wall.frustumCulled = false;
    game.scene.add(this.wall);
    this.beaconMat = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(1.6, 0.5, 2.8) }, opacity: { value: 0 }, time: { value: 0 } },
      vertexShader: vs, fragmentShader: BEACON_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const beaconGeo = new THREE.CylinderGeometry(3.5, 3.5, 160, 24, 1, true).translate(0, 80, 0);
    this.beacon = new THREE.Mesh(beaconGeo, this.beaconMat);
    this.beacon.visible = false;
    this.beacon.renderOrder = 5;
    game.scene.add(this.beacon);
    this.wallOn = false;
    this.beaconOn = false;
    this.wallK = 0;
    this.beaconK = 0;
  }

  center() {
    const z = this.game.city.zones.arena;
    return new THREE.Vector3(z.x, 0, z.z);
  }

  showBeacon(on) {
    this.beaconOn = on;
    if (on) this.beacon.position.copy(this.center());
  }

  raiseWall(on) {
    this.wallOn = on;
    if (on) this.wall.position.copy(this.center());
  }

  // L'eroe non può uscire dalla barriera finché è alzata.
  confine(hero) {
    if (!this.wallOn || !hero) return;
    const c = this.wall.position;
    const R = BOSS_ARENA.radius - (hero.def.radius || 0.5) - 0.3;
    const dx = hero.pos.x - c.x; const dz = hero.pos.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d > R) {
      hero.pos.x = c.x + (dx / d) * R;
      hero.pos.z = c.z + (dz / d) * R;
      const vn = (hero.vel.x * dx + hero.vel.z * dz) / d;
      if (vn > 0) { hero.vel.x -= (dx / d) * vn * 1.6; hero.vel.z -= (dz / d) * vn * 1.6; }
      this.wallFlash = 1;
    }
  }

  update(dt) {
    this.wallK = damp(this.wallK, this.wallOn ? 1 : 0, this.wallOn ? 1.5 : 3, dt);
    this.beaconK = damp(this.beaconK, this.beaconOn ? 1 : 0, 2, dt);
    this.wallFlash = Math.max(0, (this.wallFlash || 0) - dt * 3);
    this.wall.visible = this.wallK > 0.01;
    this.beacon.visible = this.beaconK > 0.01;
    if (this.wall.visible) {
      this.wallMat.uniforms.time.value += dt;
      this.wallMat.uniforms.opacity.value = this.wallK * (0.75 + this.wallFlash * 1.2);
      this.wall.scale.set(1, this.wallK, 1);
    }
    if (this.beacon.visible) {
      this.beaconMat.uniforms.time.value += dt;
      this.beaconMat.uniforms.opacity.value = this.beaconK * 0.9;
    }
  }

  reset() {
    this.wallOn = false;
    this.beaconOn = false;
    this.wallK = 0;
    this.beaconK = 0;
    this.wall.visible = false;
    this.beacon.visible = false;
  }
}
