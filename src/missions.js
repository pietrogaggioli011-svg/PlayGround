import * as THREE from 'three';
import { terrainHeight, mulberry32, CITY_R } from './world.js';

const Z = new THREE.Vector3(0, 0, 1);
const _v = new THREE.Vector3();
const _c = new THREE.Vector3();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _m3 = new THREE.Matrix4();

// percorso della corsa ad anelli: incroci della griglia stradale (x,z) + quota
const RACE_PATH = [
  [45, 30, -330], [45, 40, 135], [-135, 50, 135], [-135, 30, 405], [-405, 62, 405],
  [-405, 40, 45], [-225, 28, 45], [-225, 55, -225], [135, 35, -225], [135, 70, -45], [315, 45, -45], [315, 90, 225],
];

export class Missions {
  constructor(scene, props, world, particles, sfx) {
    this.scene = scene;
    this.world = world;
    this.particles = particles;
    this.sfx = sfx;
    const coreT = props.getObjectByName('Core');
    const ringT = props.getObjectByName('Ring');
    coreT.position.set(0, 0, 0);
    ringT.position.set(0, 0, 0);
    coreT.traverse((o) => { if (o.isMesh && o.material.name === 'CoreGlow') o.material.emissiveIntensity = 4; });

    // --- nuclei energetici ---
    const rnd = mulberry32(99);
    const spots = [];
    const roofs = world.roofs.slice().sort(() => rnd() - 0.5);
    for (const r of roofs.slice(0, 16)) spots.push(r.clone().add(_v.set(0, 2.2, 0)));
    for (const p of world.parks.slice(0, 4)) spots.push(p.clone().add(_v.set(8, 2.5, -6)));
    for (let k = 0; spots.length < 24 && k < 400; k++) {
      const a = rnd() * Math.PI * 2, r = CITY_R + 300 + rnd() * 450;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = terrainHeight(x, z);
      if (h > 20) spots.push(new THREE.Vector3(x, h + 3, z));
    }
    const beamGeo = new THREE.CylinderGeometry(0.35, 0.35, 70, 8, 1, true).translate(0, 35, 0);
    const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.9, 1.0), transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    // nuclei istanziati: tre chiamate di disegno per tutti (cristallo, anello, raggio)
    const crystal = coreT.getObjectByName('CoreCrystal'), ringM = coreT.getObjectByName('CoreRing');
    const N = spots.length;
    this.coreMeshes = {
      crystal: new THREE.InstancedMesh(crystal.geometry, crystal.material, N),
      ring: new THREE.InstancedMesh(ringM.geometry, ringM.material, N),
      beam: new THREE.InstancedMesh(beamGeo, beamMat, N),
    };
    this.coreLocal = { crystal: crystal.matrix.clone(), ring: ringM.matrix.clone() };
    for (const m of Object.values(this.coreMeshes)) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      scene.add(m);
    }
    this.coreMeshes.crystal.castShadow = true;
    this.cores = spots.map((p, i) => ({ pos: p, taken: false, i, spin: i * 0.7, ringSpin: i * 1.3 }));
    this._updateCores(0, 0);
    this.coresTaken = 0;

    // --- corsa ad anelli ---
    const pts = (world.racePath || RACE_PATH).map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const rings = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i > 0) {
        const a = pts[i - 1];
        const n = Math.max(1, Math.round(p.distanceTo(a) / 160));
        for (let k = 1; k <= n; k++) rings.push(a.clone().lerp(p, k / (n + 1)));
      }
      rings.push(p.clone());
    }
    this.rings = rings.map((pos, i) => {
      const next = rings[i + 1] || pos.clone().add(_v.subVectors(pos, rings[i - 1]));
      const prev = rings[i - 1] || pos.clone().sub(_v.subVectors(next, pos));
      const dir = new THREE.Vector3().subVectors(next, prev).normalize();
      const obj = ringT.clone(true);
      obj.traverse((o) => { if (o.isMesh) o.material = o.material.clone(); });
      obj.position.copy(pos);
      obj.quaternion.setFromUnitVectors(Z, dir);
      obj.visible = false;
      scene.add(obj);
      return { obj, pos, dir };
    });
    this.race = { state: 'idle', idx: 0, time: 0, best: Number(localStorage.getItem('fulgor_best_race') || localStorage.getItem('aegis_best_race')) || 0 };
    this._showRings();
    this.prevPos = new THREE.Vector3();
    this.first = true;
  }

  _showRings() {
    const r = this.race;
    this.rings.forEach((ring, i) => {
      let vis = false, glow = 0.6;
      if (r.state === 'idle') { vis = i === 0; glow = 1; }
      else if (i === r.idx) { vis = true; glow = 1.3; }
      else if (i === r.idx + 1) { vis = true; glow = 0.35; }
      ring.obj.visible = vis;
      ring.obj.traverse((o) => { if (o.isMesh && o.material.name === 'RingGlow') o.material.emissiveIntensity = 5 * glow; });
    });
  }

  get nextRing() {
    const r = this.race;
    return this.rings[r.state === 'idle' ? 0 : r.idx];
  }

  _updateCores(dt, t) {
    const M = this.coreMeshes;
    for (const c of this.cores) {
      if (c.taken) {
        _m.makeScale(0, 0, 0);
        M.crystal.setMatrixAt(c.i, _m); M.ring.setMatrixAt(c.i, _m); M.beam.setMatrixAt(c.i, _m);
        continue;
      }
      c.spin += dt * 1.6;
      c.ringSpin += dt * 2.2;
      _p.set(c.pos.x, c.pos.y + Math.sin(t * 2 + c.pos.x) * 0.3, c.pos.z);
      _q.setFromAxisAngle(_up, c.spin);
      _m.compose(_p, _q, _s.setScalar(1.4));
      M.crystal.setMatrixAt(c.i, _m2.multiplyMatrices(_m, this.coreLocal.crystal));
      _m3.makeRotationX(c.ringSpin);
      M.ring.setMatrixAt(c.i, _m2.multiplyMatrices(_m, _m3).multiply(this.coreLocal.ring));
      M.beam.setMatrixAt(c.i, _m.makeTranslation(c.pos.x, c.pos.y, c.pos.z));
    }
    for (const m of Object.values(M)) m.instanceMatrix.needsUpdate = true;
  }

  update(dt, player, game) {
    const t = performance.now() / 1000;
    // nuclei
    for (const c of this.cores) {
      if (c.taken) continue;
      if (c.pos.distanceToSquared(player.pos) < 4.2 * 4.2) {
        c.taken = true;
        this.coresTaken++;
        player.energy = Math.min(100, player.energy + 35);
        player.armor = Math.min(100, player.armor + 15);
        this.particles.ring(c.pos, _v.set(0, 1, 0), [0.6, 2.4, 2.6], 40, 14);
        this.particles.sparks(c.pos, null, [0.6, 2.4, 2.6], 24, 10);
        this.sfx.pickup();
        game.addScore(100, 'NUCLEO ENERGETICO');
        if (this.coresTaken === this.cores.length) game.message('TUTTI I NUCLEI RACCOLTI!', '+2000 punti'), game.addScore(2000);
      }
    }
    this._updateCores(dt, t);

    // anelli
    const r = this.race;
    if (r.state === 'running') r.time += dt;
    const ring = this.nextRing;
    const pulse = 1 + Math.sin(t * 5) * 0.04;
    ring.obj.scale.setScalar(pulse);
    if (!this.first) {
      const s0 = _v.subVectors(this.prevPos, ring.pos).dot(ring.dir);
      const s1 = _c.subVectors(player.pos, ring.pos).dot(ring.dir);
      if (s0 <= 0 && s1 > 0) {
        const k = -s0 / (s1 - s0);
        const cross = _v.copy(this.prevPos).lerp(player.pos, k);
        if (cross.distanceTo(ring.pos) < 6.8) this._passRing(game);
      }
    }
    this.first = false;
    this.prevPos.copy(player.pos);
  }

  _passRing(game) {
    const r = this.race;
    const ring = this.nextRing;
    this.particles.ring(ring.pos, ring.dir, [3, 1.8, 0.4], 56, 22);
    if (r.state === 'idle') {
      r.state = 'running';
      r.idx = 1;
      r.time = 0;
      this.sfx.ring();
      game.message('CORSA AD ANELLI', `attraversa ${this.rings.length} anelli`);
    } else {
      r.idx++;
      this.sfx.ring();
      game.addScore(50);
      if (r.idx >= this.rings.length) {
        const tm = r.time;
        const rec = !r.best || tm < r.best;
        if (rec) { r.best = tm; localStorage.setItem('fulgor_best_race', tm.toFixed(2)); }
        const bonus = Math.max(200, Math.round(3000 - tm * 25));
        game.addScore(bonus);
        game.message(rec ? 'NUOVO RECORD!' : 'CORSA COMPLETATA', `${tm.toFixed(2)} s · +${bonus} punti`);
        this.sfx.fanfare();
        r.state = 'idle';
        r.idx = 0;
      }
    }
    this._showRings();
  }

  cancelRace() {
    if (this.race.state === 'running') {
      this.race.state = 'idle';
      this.race.idx = 0;
      this._showRings();
    }
  }
}
