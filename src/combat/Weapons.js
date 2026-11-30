// Armi del giocatore: repulsori alternati dalle mani (con aim assist leggero), aggancio multiplo
// dei micro-missili (tieni premuto / rilascia) e uniraggio dal reattore sul petto.
import * as THREE from 'three';
import { getHaloTexture } from '../armor/Thruster.js';
import { audio } from '../core/Audio.js';
import { bus } from '../core/Events.js';
import { clamp, segmentPointDist2 } from '../core/MathUtil.js';

const beamVert = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const beamFrag = /* glsl */`
  uniform float uTime, uIntensity, uLen;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float ring = abs(vUv.x - 0.5) * 2.0;
    float edge = 1.0 - smoothstep(0.0, 1.0, ring);
    float flow = 0.75 + 0.25 * sin(vUv.y * uLen * 0.8 - uTime * 60.0);
    vec3 col = mix(vec3(1.0), uColor, ring * 0.9) * flow;
    float a = edge * uIntensity;
    gl_FragColor = vec4(col * a * 3.0, a);
  }
`;

export class Weapons {
  constructor(game) {
    this.g = game;
    this.fireCd = 0;
    this.side = 'R';
    this.aimHold = { L: 0, R: 0 };
    this.missiles = game.player.stats.missileCap;
    this.missileRegen = 0;
    this.locks = [];
    this.lockTimer = 0;
    this.locking = false;
    this.beamT = 0;
    this.beamCd = 0;
    this.aimPoint = new THREE.Vector3();
    this.aimTarget = null;
    this._v = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this.shots = 0;
    this.hits = 0;

    // Mesh del raggio: nucleo bianco + inviluppo colorato.
    const geo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
    geo.rotateX(Math.PI / 2); geo.translate(0, 0, 0.5);
    const mk = (c) => new THREE.ShaderMaterial({ vertexShader: beamVert, fragmentShader: beamFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 }, uLen: { value: 100 }, uColor: { value: new THREE.Color(c) } } });
    this.beamOuter = new THREE.Mesh(geo, mk(0x5fc8ff));
    this.beamInner = new THREE.Mesh(geo, mk(0xffffff));
    this.beamOuter.frustumCulled = this.beamInner.frustumCulled = false;
    this.beamFlare = new THREE.Sprite(new THREE.SpriteMaterial({ map: getHaloTexture(), color: 0xbff0ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.beamHit = new THREE.Sprite(this.beamFlare.material.clone());
    this.beamLight = new THREE.PointLight(0x9fdcff, 0, 60, 2);
    this.beamGroup = new THREE.Group();
    this.beamGroup.add(this.beamOuter, this.beamInner);
    this.beamGroup.visible = false;
    game.scene.add(this.beamGroup, this.beamFlare, this.beamHit, this.beamLight);
    this.beamFlare.visible = this.beamHit.visible = false;
  }

  reset() {
    this.missiles = this.g.player.stats.missileCap;
    this.locks = [];
    this.locking = false;
    this.beamT = 0;
    this.beamCd = 0;
    this.beamCharge = 0;
    this.beamGroup.visible = this.beamFlare.visible = this.beamHit.visible = false;
    this.beamLight.intensity = 0;
  }

  get beamReady() { return this.beamCd <= 0 && this.beamT <= 0 && !(this.beamCharge > 0); }
  get beamActive() { return this.beamT > 0; }

  /** Calcola il punto mirato: bersaglio sotto il mirino (con piccola assistenza) o edificio. */
  _computeAim(cam, dir) {
    const g = this.g;
    let best = null, bestScore = Infinity;
    const cos = Math.cos(THREE.MathUtils.degToRad(2.6));
    for (const t of g.enemies.targets) {
      if (!t.alive) continue;
      const to = this._v.copy(t.pos).sub(cam.position);
      const d = to.length();
      if (d > 1100) continue;
      const c = to.dot(dir) / d;
      const angR = Math.atan(t.radius / d);
      if (c < Math.cos(Math.acos(cos) + angR)) continue;
      const score = (1 - c) * 1000 + d * 0.001;
      if (score < bestScore) { bestScore = score; best = t; }
    }
    const wall = g.city.raycast(cam.position, dir, 1400);
    const wallDist = wall ? wall.dist : 1400;
    if (best && best.pos.distanceTo(cam.position) < wallDist + best.radius) {
      this.aimTarget = best;
      this.aimPoint.copy(best.pos);
    } else {
      this.aimTarget = null;
      this.aimPoint.copy(cam.position).addScaledVector(dir, wallDist);
    }
  }

  update(dt, a) {
    const g = this.g, P = g.player, A = P.armor, st = P.stats;
    const cam = g.camera;
    const dir = g.rig.aimDir(this._d);
    this._computeAim(cam, dir);
    this.fireCd -= dt;
    this.beamCd -= dt;
    const usable = P.alive && !g.cinematicLock;

    // ----- Repulsori -----
    if (usable && a.fire && this.fireCd <= 0 && P.energy >= 1.2 && !this.beamActive) {
      this.fireCd = 0.12;
      const side = this.side;
      this.side = side === 'R' ? 'L' : 'R';
      const hand = A.getEmitterWorld('hand' + side, this._p);
      const shotDir = this._v.copy(this.aimPoint).sub(hand).normalize();
      // Se la mano è dietro un ostacolo o il bersaglio è troppo vicino, spara lungo la mira.
      if (shotDir.dot(dir) < 0.6) shotDir.copy(dir);
      A.aim(side, shotDir, true);
      this.aimHold[side] = 0.45;
      g.projectiles.fireBolt(hand.clone().addScaledVector(shotDir, 0.4), shotDir, { dmg: st.repulsorDmg, speed: 340 });
      g.fx.muzzle(hand);
      A.muzzleFlash();
      A.kick(side);
      P.energy -= 1.2;
      this.shots++;
      audio.play('repulsor', null, 0.9);
      g.rig.addTrauma(0.04);
      g.input.vibrate(0.1, 0.3, 50);
    }
    for (const s of ['L', 'R']) {
      this.aimHold[s] -= dt;
      if (this.aimHold[s] > 0) A.aim(s, this._v.copy(this.aimPoint).sub(A.getEmitterWorld('hand' + s, this._p)).normalize(), true);
      else A.aim(s, null, false);
    }

    // ----- Micro-missili: aggancio -----
    this.missileRegen += dt;
    if (this.missiles < st.missileCap && this.missileRegen >= st.missileRegen) { this.missiles++; this.missileRegen = 0; }
    if (this.missiles >= st.missileCap) this.missileRegen = 0;
    if (usable && a.missile && !this.beamActive) {
      if (!this.locking) { this.locking = true; this.locks = []; this.lockTimer = 0.1; A.setPods(true); audio.play('servo'); }
      this.lockTimer -= dt;
      this.locks = this.locks.filter((t) => t.alive);
      if (this.lockTimer <= 0 && this.locks.length < this.missiles) {
        const t = this._bestLockCandidate(cam, dir);
        if (t) { this.locks.push(t); this.lockTimer = 0.2; audio.play(this.locks.length === this.missiles ? 'locked' : 'lock'); }
        else this.lockTimer = 0.05;
      }
    } else if (this.locking) {
      this.locking = false;
      A.setPods(false);
      this._launch(dir);
    }

    // ----- Uniraggio -----
    // Anticipazione: mezzo secondo di carica (petto in fuori, braccia indietro, reattore che si intensifica).
    if (usable && a.beam && this.beamReady && P.energy >= 30) {
      this.beamCharge = 0.45;
      P.energy -= 30;
      this.beamCd = st.beamCooldown;
      A.play('beamCharge', { hold: true });
      audio.play('spool');
      g.rig.addTrauma(0.08);
    } else if (a.beam && !this.beamReady && usable) {
      bus.emit('beamNotReady', {});
    }
    if (this.beamCharge > 0) {
      this.beamCharge -= dt;
      A.reactorPower = 1 + (0.45 - Math.max(0, this.beamCharge)) * 6;
      g.rig.rumble = Math.max(g.rig.rumble, 0.25);
      if (this.beamCharge <= 0) {
        this.beamT = 2.6;
        A.stopClip('beamCharge', 0.12);
        audio.play('beamStart');
        bus.emit('beam', {});
        g.rig.addTrauma(0.35);
        g.rig.kickFov(-6);
      }
    }
    this._updateBeam(dt, dir);
  }

  _bestLockCandidate(cam, dir) {
    let best = null, bestC = Math.cos(THREE.MathUtils.degToRad(16));
    for (const t of this.g.enemies.targets) {
      if (!t.alive || this.locks.includes(t)) continue;
      const to = this._v.copy(t.pos).sub(cam.position);
      const d = to.length();
      if (d > 900) continue;
      const c = to.dot(dir) / d;
      if (c > bestC) {
        // Linea di vista libera.
        const wall = this.g.city.raycast(cam.position, to.divideScalar(d), d - t.radius - 1);
        if (!wall) { bestC = c; best = t; }
      }
    }
    return best;
  }

  _launch(dir) {
    const g = this.g, A = g.player.armor;
    const list = this.locks.length ? this.locks : [null, null];
    let k = 0;
    for (const t of list) {
      if (this.missiles <= 0) break;
      this.missiles--;
      const side = k % 2 ? 'L' : 'R';
      const from = A.joints['pod' + side].getWorldPosition(new THREE.Vector3());
      const up = new THREE.Vector3(0, 1, 0);
      const launchDir = dir.clone().multiplyScalar(0.6).add(up.multiplyScalar(0.5)).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6)).normalize();
      setTimeout(() => g.projectiles.fireMissile(from, launchDir, t, { dmg: 140, speed: 40, turn: 5 }), k * 90);
      k++;
    }
    this.missileRegen = 0;
    this.locks = [];
    if (k) { g.rig.addTrauma(0.12); g.input.vibrate(0.3, 0.4, 120); A.play('missileBrace'); bus.emit('missilesLaunched', { count: k }); }
  }

  _updateBeam(dt, dir) {
    const g = this.g, A = g.player.armor;
    const active = this.beamT > 0;
    if (!active) {
      this.beamGroup.visible = this.beamFlare.visible = this.beamHit.visible = false;
      this.beamLight.intensity = 0;
      if (!(this.beamCharge > 0)) A.reactorPower = 1;
      g.player.poseOverride = null;
      return;
    }
    this.beamT -= dt;
    const ramp = clamp(Math.min((2.6 - this.beamT) * 5, this.beamT * 3), 0, 1);
    const from = A.getEmitterWorld('chest', new THREE.Vector3());
    const bdir = this._v.copy(this.aimPoint).sub(from).normalize();
    if (bdir.dot(dir) < 0.5) bdir.copy(dir);
    const wall = g.city.raycast(from, bdir, 900);
    let len = wall ? wall.dist : 900;
    // Danno lungo il raggio.
    const end = from.clone().addScaledVector(bdir, len);
    for (const t of g.enemies.targets) {
      if (!t.alive) continue;
      const r = t.radius + 1.4;
      if (segmentPointDist2(from.x, from.y, from.z, end.x, end.y, end.z, t.pos.x, t.pos.y, t.pos.z) < r * r) {
        g.damageEnemy(t, g.player.stats.beamDps * dt * ramp, t.pos.clone(), 'beam');
        if (Math.random() < 0.5) g.fx.impact(t.pos.clone().addScaledVector(bdir, -t.radius), bdir.clone().negate(), undefined, false);
      }
    }
    for (const m of g.projectiles.missiles) {
      if (m.alive && m.enemy && segmentPointDist2(from.x, from.y, from.z, end.x, end.y, end.z, m.pos.x, m.pos.y, m.pos.z) < 9) g.projectiles._detonate(m, true);
    }
    const w = (0.35 + Math.sin(performance.now() * 0.05) * 0.04) * ramp;
    this.beamGroup.visible = true;
    this.beamGroup.position.copy(from);
    this.beamGroup.lookAt(end);
    this.beamOuter.scale.set(w * 1.8, w * 1.8, len);
    this.beamInner.scale.set(w * 0.6, w * 0.6, len);
    const t = performance.now() / 1000;
    for (const m of [this.beamOuter, this.beamInner]) {
      m.material.uniforms.uTime.value = t;
      m.material.uniforms.uIntensity.value = ramp;
      m.material.uniforms.uLen.value = len;
    }
    this.beamFlare.visible = true;
    this.beamFlare.position.copy(from);
    this.beamFlare.scale.setScalar(3.2 * ramp);
    this.beamHit.visible = !!wall;
    this.beamHit.position.copy(end);
    this.beamHit.scale.setScalar(9 * ramp);
    this.beamLight.position.copy(end).addScaledVector(bdir, -2);
    this.beamLight.intensity = 900 * ramp;
    if (wall && Math.random() < 0.7) g.fx.impact(end, new THREE.Vector3(wall.nx, wall.ny, wall.nz), undefined, true);
    A.reactorPower = 1 + ramp * 2.5;
    g.player.poseOverride = 'unibeam';
    g.rig.rumble = Math.max(g.rig.rumble, 0.6 * ramp);
  }
}
