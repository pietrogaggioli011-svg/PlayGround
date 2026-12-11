// Telecamera in terza persona: inseguimento morbido, distanza dinamica, collisione con i palazzi,
// screen shake a "trauma", zoom temporanei per le abilità e inquadratura del bersaglio agganciato.
import * as THREE from 'three';
import { CAMERA } from '../core/Constants.js';
import { EventBus, Events } from '../core/EventBus.js';
import { Settings } from '../core/Settings.js';
import { clamp, damp, dampAngle, noise1, angleDiff } from '../core/MathUtils.js';

export class CameraRig {
  constructor(camera, collision) {
    this.camera = camera;
    this.collision = collision;
    this.yaw = 0;
    this.pitch = 0.22;
    this.distance = CAMERA.DIST_GROUND;
    this.pivot = new THREE.Vector3();
    this.fov = CAMERA.FOV;
    this.trauma = 0;
    this.time = 0;
    this.zooms = []; // { amount, time, duration }
    this.shoulder = CAMERA.SHOULDER;
    this.cinematic = null; // { pos, look, time, duration } per finisher e cutscene
    this.forward = new THREE.Vector3(0, 0, -1);
    this.right = new THREE.Vector3(1, 0, 0);
    this.lookDir = new THREE.Vector3(0, 0, -1);
    this.hit = {};
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();
    this.lastHeroPos = new THREE.Vector3();

    EventBus.on(Events.CAMERA_SHAKE, ({ amount }) => this.shake(amount));
    EventBus.on(Events.CAMERA_ZOOM, ({ amount, duration }) => this.zooms.push({ amount, time: 0, duration }));
  }

  shake(amount) { this.trauma = clamp(this.trauma + amount * Settings.get('shake'), 0, 1); }

  look(dx, dy) {
    const s = CAMERA.SENSITIVITY * Settings.get('sensitivity');
    this.yaw -= dx * s;
    this.pitch += dy * s * (Settings.get('invertY') ? -1 : 1);
    this.pitch = clamp(this.pitch, CAMERA.PITCH_MIN, CAMERA.PITCH_MAX);
  }

  snapTo(hero) {
    this.yaw = hero.yaw + Math.PI;
    this.pivot.copy(hero.pos).y += CAMERA.PIVOT_HEIGHT;
    this.distance = CAMERA.DIST_GROUND;
    this.lastHeroPos.copy(hero.pos);
  }

  // Avvia un'inquadratura cinematica temporanea (finisher, cutscene).
  startCinematic(pos, look, duration) {
    this.cinematic = { pos: pos.clone(), look: look.clone(), time: 0, duration };
  }

  update(dt, hero, lockTarget) {
    this.time += dt;
    const profile = hero.cameraProfile();

    // Aggancio: la camera ruota dolcemente per inquadrare eroe e bersaglio.
    if (lockTarget) {
      const tp = lockTarget.position;
      const fx = tp.x - hero.pos.x;
      const fz = tp.z - hero.pos.z;
      if (fx * fx + fz * fz > 1) {
        const want = Math.atan2(-fx, -fz);
        this.yaw = dampAngle(this.yaw, want, CAMERA.LOCK_YAW_LAMBDA, dt);
        const dy = (tp.y + 1) - (hero.pos.y + CAMERA.PIVOT_HEIGHT);
        const flat = Math.hypot(fx, fz);
        const wantPitch = clamp(0.2 - Math.atan2(dy, flat) * 0.6, CAMERA.PITCH_MIN, CAMERA.PITCH_MAX);
        this.pitch = damp(this.pitch, wantPitch, 2, dt);
      }
    }

    // Perno: segue l'eroe con un leggero ritardo (in volo più lungo per trasmettere velocità).
    const lambda = profile.air ? CAMERA.FOLLOW_LAMBDA_AIR : CAMERA.FOLLOW_LAMBDA;
    const targetPivot = this.tmp.copy(hero.pos);
    targetPivot.y += profile.height ?? CAMERA.PIVOT_HEIGHT;
    this.pivot.x = damp(this.pivot.x, targetPivot.x, lambda, dt);
    this.pivot.y = damp(this.pivot.y, targetPivot.y, lambda * 1.2, dt);
    this.pivot.z = damp(this.pivot.z, targetPivot.z, lambda, dt);
    // Ritardo massimo limitato: ad alta velocità l'eroe resta sempre ben inquadrato.
    const maxLag = profile.air ? 2.6 : 1.2;
    const lag = this.pivot.distanceTo(targetPivot);
    if (lag > maxLag) this.pivot.lerp(targetPivot, 1 - maxLag / lag);

    // Zoom temporanei
    let zoom = 0;
    for (let i = this.zooms.length - 1; i >= 0; i--) {
      const z = this.zooms[i];
      z.time += dt;
      const k = z.time / z.duration;
      if (k >= 1) { this.zooms.splice(i, 1); continue; }
      const env = k < 0.15 ? k / 0.15 : k > 0.75 ? (1 - k) / 0.25 : 1;
      zoom = Math.max(zoom, z.amount * env);
    }

    const wantDist = profile.distance * (1 - zoom * 0.45);
    // Collisione: la camera non attraversa i palazzi.
    const cp = Math.cos(this.pitch);
    const ox = Math.sin(this.yaw) * cp;
    const oy = Math.sin(this.pitch);
    const oz = Math.cos(this.yaw) * cp;
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const sh = profile.shoulder ?? this.shoulder;
    this.shoulder = damp(this.shoulder, sh, 6, dt);
    const px = this.pivot.x + this.right.x * this.shoulder;
    const pz = this.pivot.z + this.right.z * this.shoulder;
    const py = this.pivot.y;
    const hit = this.collision.raycast(px, py, pz, ox, oy, oz, wantDist + 0.5, this.hit);
    let allowed = wantDist;
    if (hit) allowed = Math.max(0.8, hit.dist - 0.45);
    if (allowed < this.distance) this.distance = damp(this.distance, allowed, 30, dt);
    else this.distance = damp(this.distance, allowed, 3.5, dt);

    const cam = this.camera;
    cam.position.set(px + ox * this.distance, py + oy * this.distance, pz + oz * this.distance);
    if (cam.position.y < 0.35) cam.position.y = 0.35;
    this.lookDir.set(-ox, -oy, -oz).normalize();
    this.forward.set(-ox, 0, -oz).normalize();
    this.tmp2.set(px, py, pz).addScaledVector(this.lookDir, 30);

    // Inquadratura cinematica (finisher): sostituisce temporaneamente la posizione.
    if (this.cinematic) {
      const c = this.cinematic;
      c.time += dt;
      const k = c.time / c.duration;
      if (k >= 1) this.cinematic = null;
      else {
        const w = k < 0.2 ? k / 0.2 : k > 0.8 ? (1 - k) / 0.2 : 1;
        const s = w * w * (3 - 2 * w);
        cam.position.lerp(c.pos, s);
        this.tmp2.lerp(c.look, s);
      }
    }
    cam.lookAt(this.tmp2);

    // Screen shake
    this.trauma = Math.max(0, this.trauma - CAMERA.SHAKE_DECAY * dt);
    const t2 = this.trauma * this.trauma;
    if (t2 > 0.0001) {
      const t = this.time * 22;
      cam.position.x += noise1(t) * CAMERA.SHAKE_OFFSET * t2;
      cam.position.y += noise1(t + 37) * CAMERA.SHAKE_OFFSET * t2;
      cam.position.z += noise1(t + 71) * CAMERA.SHAKE_OFFSET * t2;
      cam.rotateZ(noise1(t + 113) * CAMERA.SHAKE_ROLL * t2);
    }

    // FOV: allarga in boost, stringe negli zoom
    const wantFov = CAMERA.FOV + (CAMERA.FOV_BOOST - CAMERA.FOV) * (profile.boost || 0) - (CAMERA.FOV - CAMERA.FOV_ZOOM) * zoom;
    this.fov = damp(this.fov, wantFov, 5, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    this.lastHeroPos.copy(hero.pos);
  }

  // Direzione di mira 3D dal centro dello schermo.
  aimRay(origin, dir) {
    origin.copy(this.camera.position);
    this.camera.getWorldDirection(dir);
    return dir;
  }

  yawFacing() { return Math.atan2(this.forward.x, this.forward.z); }

  angleTo(yaw) { return angleDiff(this.yawFacing(), yaw); }
}
