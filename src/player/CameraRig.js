// Camera in terza persona: orbita yaw/pitch guidata da mouse/stick, inseguimento con smoothing
// esponenziale, FOV dinamico con la velocità, collisione con gli edifici (spring arm) e shake a "trauma"
// (seni sommati, decadimento in tempo reale) come da skill camera-systems / game-feel.
import * as THREE from 'three';
import { settings } from '../core/Settings.js';
import { clamp, damp, dampFactor, lerp, Spring } from '../core/MathUtil.js';
import { bus } from '../core/Events.js';

export class CameraRig {
  constructor(camera, city) {
    this.camera = camera;
    this.city = city;
    this.yaw = 0;
    this.pitch = -0.15;
    this.distMode = 0; // 0 = normale, 1 = lontana
    this.trauma = 0;
    this.rumble = 0;
    this.shakeT = 0;
    this.pos = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this.fov = settings.get('fov');
    this.dist = 6.5;
    this.cinematic = null;
    this._v = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this.initialized = false;
    // Inquadrature cinematografiche guidate dagli eventi (molle: entrano e escono morbide).
    this.fovKickV = 0;
    this.cineYaw = new Spring(0); this.cineDrop = new Spring(0); this.cineLookUp = new Spring(0); this.cineDist = new Spring(0);
    this.cineTarget = { yaw: 0, drop: 0, lookUp: 0, dist: 0, t: 0 };
    this.bank = new Spring(0);
    this.playerRoll = 0;
    bus.on('takeoffPrep', () => this.frame({ drop: -0.75, lookUp: 1.2, dist: -1.2 }, 0.5));
    bus.on('takeoff', () => this.frame({ drop: -0.4, lookUp: 1.6, dist: 0.8 }, 0.7));
    bus.on('landed', ({ hard }) => { if (hard) this.frame({ yaw: 0.85 * (Math.random() < 0.5 ? 1 : -1), drop: -0.85, lookUp: 0.3, dist: -1.6 }, 1.45); });
    bus.on('boostStart', () => this.frame({ dist: 2.2 }, 0.6));
  }

  /** Inquadratura temporanea: offset di yaw/altezza/distanza per `dur` secondi, poi ritorno. */
  frame(o, dur) { this.cineTarget = { yaw: o.yaw || 0, drop: o.drop || 0, lookUp: o.lookUp || 0, dist: o.dist || 0, t: dur }; }
  kickFov(v) { this.fovKickV += v; }

  get forward() {
    return this._fwd || (this._fwd = new THREE.Vector3());
  }
  /** Direzione di mira (centro schermo). */
  aimDir(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)).normalize();
  }

  addTrauma(t) { this.trauma = clamp(this.trauma + t * settings.get('shake'), 0, 1); }

  handleInput(a, dt) {
    this.yaw -= a.lookX + a.padLookX * 2.6 * dt;
    this.pitch -= a.lookY + a.padLookY * 2.0 * dt;
    this.pitch = clamp(this.pitch, -1.35, 1.25);
    if (a.camera) this.distMode = (this.distMode + 1) % 2;
  }

  snap(target) {
    this.initialized = false;
    this.update(1, target, 0, 0, true);
  }

  update(dt, target, speed, boost, snap = false) {
    const cam = this.camera;
    if (this.cinematic) { this._updateCinematic(dt); return; }
    const sp = clamp(speed / 170, 0, 1);
    const ct = this.cineTarget;
    ct.t -= dt;
    const on = ct.t > 0;
    const cy = this.cineYaw.update(on ? ct.yaw : 0, dt, 0.9, 1);
    const cd = this.cineDrop.update(on ? ct.drop : 0, dt, 1.1, 1);
    const cu = this.cineLookUp.update(on ? ct.lookUp : 0, dt, 1.1, 1);
    const cdist = this.cineDist.update(on ? ct.dist : 0, dt, 1.0, 1);
    const baseDist = this.distMode ? 11 : 6.2;
    const want = baseDist + sp * 4.5 + boost * 1.5 + cdist;
    this.dist = damp(this.dist, want, 3, dt);
    const savedYaw = this.yaw;
    this.yaw += cy;
    const dir = this.aimDir(this._d);
    this.yaw = savedYaw;
    // Pivot sopra la spalla destra: la mira resta libera al centro.
    const right = this._v.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const pivot = new THREE.Vector3().copy(target).addScaledVector(right, 0.9 * (1 - Math.min(1, Math.abs(cy)))).add(new THREE.Vector3(0, 1.1, 0));
    const desired = pivot.clone().addScaledVector(dir, -this.dist);
    desired.y += cd;
    // Spring arm: avvicina la camera se un edificio è in mezzo.
    const back = desired.clone().sub(pivot);
    const len = back.length();
    back.divideScalar(len);
    const hit = this.city?.raycast(pivot, back, len + 0.6, 0.4);
    if (hit) desired.copy(pivot).addScaledVector(back, Math.max(0.8, hit.dist - 0.6));
    if (desired.y < 0.6) desired.y = 0.6;
    if (!this.initialized || snap) { this.pos.copy(desired); this.initialized = true; }
    else this.pos.lerp(desired, dampFactor(hit ? 30 : 14, dt));
    cam.position.copy(this.pos);
    this.lookAt.copy(pivot).addScaledVector(dir, 30 * (1 - Math.min(1, Math.abs(cy)) * 0.85));
    this.lookAt.y += cu * 4;
    cam.lookAt(this.lookAt);
    // Inclinazione dell'orizzonte nelle virate (lieve, per non dare nausea).
    const bank = this.bank.update(-this.playerRoll * 0.18 * settings.get('shake'), dt, 1.2, 0.9);
    cam.rotateZ(bank);
    // FOV dinamico: velocità + "spinte" brevi sugli eventi (decollo, boost, uniraggio).
    this.fovKickV *= Math.exp(-3.2 * dt);
    this.fov = damp(this.fov, settings.get('fov') + sp * 16 + boost * 6 + this.fovKickV, 6, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    this._applyShake(dt, boost);
  }

  _applyShake(dt, boost) {
    // Decadimento in tempo reale: durante l'hit-stop la camera non resta "congelata" fuori centro.
    const realDt = dt;
    this.trauma = Math.max(0, this.trauma - 1.3 * realDt);
    this.shakeT += realDt * 30;
    const base = this.rumble * settings.get('shake');
    const s = this.trauma * this.trauma + base * 0.04 + boost * 0.012 * settings.get('shake');
    if (s <= 0.0001) return;
    const t = this.shakeT;
    this.camera.rotateX(0.05 * s * Math.sin(t * 1.7));
    this.camera.rotateY(0.05 * s * Math.sin(t * 2.3 + 1.3));
    this.camera.rotateZ(0.04 * s * Math.sin(t * 1.1 + 2.1));
  }

  // ----- Sequenze cinematografiche: lista di keyframe {pos, look, t} interpolati con easing -----
  playCinematic(keys, onDone) {
    this.cinematic = { keys, t: 0, onDone, total: keys[keys.length - 1].t };
  }
  _updateCinematic(dt) {
    const c = this.cinematic;
    c.t += dt;
    const ks = c.keys;
    let i = 0;
    while (i < ks.length - 2 && c.t > ks[i + 1].t) i++;
    const a = ks[i], b = ks[i + 1];
    let u = clamp((c.t - a.t) / (b.t - a.t), 0, 1);
    u = u * u * (3 - 2 * u);
    const pa = typeof a.pos === 'function' ? a.pos() : a.pos, pb = typeof b.pos === 'function' ? b.pos() : b.pos;
    const la = typeof a.look === 'function' ? a.look() : a.look, lb = typeof b.look === 'function' ? b.look() : b.look;
    this.camera.position.lerpVectors(pa, pb, u);
    this.camera.lookAt(this._v.lerpVectors(la, lb, u));
    const fov = lerp(a.fov ?? 55, b.fov ?? 55, u);
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this._applyShake(dt, 0);
    if (c.t >= c.total) {
      this.cinematic = null;
      this.pos.copy(this.camera.position);
      c.onDone?.();
    }
  }
}
