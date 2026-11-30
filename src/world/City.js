// Nova Meridian: città procedurale (~3 km di lato) con grattacieli instanziati, strade, traffico,
// lampioni, parchi, torre quartier generale e un sistema di collisioni/raycast su griglia.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded, clamp, lerp } from '../core/MathUtil.js';
import { settings } from '../core/Settings.js';
import { makeFacadeMaterial, makeGroundMaterial, makeWaterMaterial, cityUniforms } from './Materials.js';

export const LAYOUT = { cells: 22, lot: 110, road: 28, lampGap: 36 };
LAYOUT.pitch = LAYOUT.lot + LAYOUT.road;
LAYOUT.half = (LAYOUT.cells * LAYOUT.pitch) / 2;

const STYLES = [
  { glass: 1, wall: 0x1d2630, glassColor: 0x1c3550, wallMetal: 0.7, wallRough: 0.35, winW: 2.2, floorH: 3.9, litAmount: 0.4 },
  { glass: 1, wall: 0x2a2620, glassColor: 0x3a3020, wallMetal: 0.6, wallRough: 0.4, winW: 2.6, floorH: 4.2, litAmount: 0.35, lit: 0xffd9a0 },
  { glass: 0, wall: 0x8d8a84, glassColor: 0x15202a, wallMetal: 0.05, wallRough: 0.82, winW: 3.4, floorH: 3.6, litAmount: 0.5 },
  { glass: 0, wall: 0x5d4e44, glassColor: 0x1a1d22, wallMetal: 0.05, wallRough: 0.85, winW: 3.0, floorH: 3.5, litAmount: 0.55, lit: 0xffb870 },
  { glass: 1, wall: 0x2c3a42, glassColor: 0x2a4a52, wallMetal: 0.8, wallRough: 0.25, winW: 1.8, floorH: 4.4, litAmount: 0.3, lit: 0xd8f0ff },
];

export class City {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.boxes = [];
    this.grid = new Map();
    this.roofs = [];
    this.parks = [];
    this.rand = seeded(1977);
    this._stamp = 0;

    this.towerLot = [11, 5];
    this.plazaLots = new Set(['10,10', '11,10', '10,11', '11,11']);
    this.relayLot = [4, 15];
    const po = this.lotOrigin(11, 11);
    this.plazaCenter = new THREE.Vector3(po.x - LAYOUT.road / 2, 0, po.z - LAYOUT.road / 2);

    this._buildGround();
    this._buildBuildings();
    this._buildTower();
    this._buildStreetLamps();
    this._buildTrees();
    this._buildTraffic();
    settings.onChange((k) => { if (k === 'quality') this._buildTraffic(); });
  }

  lotOrigin(i, j) { return { x: -LAYOUT.half + i * LAYOUT.pitch + LAYOUT.road, z: -LAYOUT.half + j * LAYOUT.pitch + LAYOUT.road }; }
  lotCenter(i, j) { const o = this.lotOrigin(i, j); return { x: o.x + LAYOUT.lot / 2, z: o.z + LAYOUT.lot / 2 }; }

  // ---------------- Collisioni ----------------
  addBox(minX, minY, minZ, maxX, maxY, maxZ, tag = 'building') {
    const b = { minX, minY, minZ, maxX, maxY, maxZ, tag, s: 0 };
    this.boxes.push(b);
    const p = LAYOUT.pitch, h = LAYOUT.half;
    const i0 = Math.floor((minX + h) / p), i1 = Math.floor((maxX + h) / p);
    const j0 = Math.floor((minZ + h) / p), j1 = Math.floor((maxZ + h) / p);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i * 4096 + j;
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(b);
    }
    return b;
  }
  removeBox(b) {
    const i = this.boxes.indexOf(b);
    if (i >= 0) this.boxes.splice(i, 1);
    for (const list of this.grid.values()) { const k = list.indexOf(b); if (k >= 0) list.splice(k, 1); }
  }
  _cellBoxes(i, j) { return this.grid.get(i * 4096 + j); }

  /** Spinge fuori una sfera dagli edifici. Restituisce {hit, nx, ny, nz, depth}. */
  collideSphere(pos, r, out = { hit: false, nx: 0, ny: 0, nz: 0, depth: 0 }) {
    out.hit = false; out.depth = 0; out.nx = out.ny = out.nz = 0;
    const p = LAYOUT.pitch, h = LAYOUT.half;
    const i0 = Math.floor((pos.x - r + h) / p), i1 = Math.floor((pos.x + r + h) / p);
    const j0 = Math.floor((pos.z - r + h) / p), j1 = Math.floor((pos.z + r + h) / p);
    const stamp = ++this._stamp;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const list = this._cellBoxes(i, j);
      if (!list) continue;
      for (const b of list) {
        if (b.s === stamp) continue;
        b.s = stamp;
        const cx = clamp(pos.x, b.minX, b.maxX), cy = clamp(pos.y, b.minY, b.maxY), cz = clamp(pos.z, b.minZ, b.maxZ);
        let dx = pos.x - cx, dy = pos.y - cy, dz = pos.z - cz;
        let d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r * r) continue;
        let d = Math.sqrt(d2), depth;
        if (d < 1e-5) {
          // Centro dentro il box: esci dalla faccia più vicina.
          const ex = [pos.x - b.minX, b.maxX - pos.x, pos.y - b.minY, b.maxY - pos.y, pos.z - b.minZ, b.maxZ - pos.z];
          let m = 0; for (let k = 1; k < 6; k++) if (ex[k] < ex[m]) m = k;
          dx = m === 0 ? -1 : m === 1 ? 1 : 0; dy = m === 2 ? -1 : m === 3 ? 1 : 0; dz = m === 4 ? -1 : m === 5 ? 1 : 0;
          depth = ex[m] + r; d = 1;
        } else depth = r - d;
        pos.x += (dx / d) * depth; pos.y += (dy / d) * depth; pos.z += (dz / d) * depth;
        if (depth > out.depth) { out.depth = depth; out.nx = dx / d; out.ny = dy / d; out.nz = dz / d; }
        out.hit = true;
      }
    }
    return out;
  }

  /** Raycast contro edifici e suolo con DDA sulla griglia. Restituisce {dist, nx, ny, nz} o null. */
  raycast(o, d, maxDist = 2000, groundLevel = 0) {
    let best = maxDist, nx = 0, ny = 0, nz = 0, found = false;
    if (d.y < -1e-6) {
      const t = (groundLevel - o.y) / d.y;
      if (t >= 0 && t < best) { best = t; nx = 0; ny = 1; nz = 0; found = true; }
    }
    const p = LAYOUT.pitch, h = LAYOUT.half;
    let i = Math.floor((o.x + h) / p), j = Math.floor((o.z + h) / p);
    const stepI = d.x > 0 ? 1 : -1, stepJ = d.z > 0 ? 1 : -1;
    const tDeltaX = Math.abs(d.x) > 1e-9 ? p / Math.abs(d.x) : Infinity;
    const tDeltaZ = Math.abs(d.z) > 1e-9 ? p / Math.abs(d.z) : Infinity;
    const nextX = -h + (i + (d.x > 0 ? 1 : 0)) * p, nextZ = -h + (j + (d.z > 0 ? 1 : 0)) * p;
    let tMaxX = Math.abs(d.x) > 1e-9 ? (nextX - o.x) / d.x : Infinity;
    let tMaxZ = Math.abs(d.z) > 1e-9 ? (nextZ - o.z) / d.z : Infinity;
    const stamp = ++this._stamp;
    let t = 0;
    for (let steps = 0; steps < 64 && t <= best; steps++) {
      const list = this._cellBoxes(i, j);
      if (list) for (const b of list) {
        if (b.s === stamp) continue;
        b.s = stamp;
        const r = rayBox(o, d, b, best);
        if (r) { best = r.t; nx = r.nx; ny = r.ny; nz = r.nz; found = true; }
      }
      if (tMaxX < tMaxZ) { t = tMaxX; tMaxX += tDeltaX; i += stepI; } else { t = tMaxZ; tMaxZ += tDeltaZ; j += stepJ; }
      if (t === Infinity) break;
    }
    return found ? { dist: best, nx, ny, nz } : null;
  }

  heightAt(x, z) {
    const p = LAYOUT.pitch, h = LAYOUT.half;
    const list = this._cellBoxes(Math.floor((x + h) / p), Math.floor((z + h) / p));
    let y = 0;
    if (list) for (const b of list) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) y = Math.max(y, b.maxY);
    return y;
  }

  // ---------------- Costruzione ----------------
  _buildGround() {
    const size = (LAYOUT.half + LAYOUT.road + 160) * 2;
    const g = new THREE.PlaneGeometry(size, size, 1, 1);
    g.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(g, makeGroundMaterial(LAYOUT));
    ground.receiveShadow = true;
    this.group.add(ground);
    const wg = new THREE.PlaneGeometry(40000, 40000, 1, 1);
    wg.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(wg, makeWaterMaterial());
    water.position.y = -1.5;
    this.group.add(water);
    // Muro del lungomare.
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b3a38, roughness: 0.9 });
    const e = size / 2;
    for (const [x, z, w, d] of [[0, e, size, 3], [0, -e, size, 3], [e, 0, 3, size], [-e, 0, 3, size]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 4, d), wallMat);
      m.position.set(x, -1, z);
      m.receiveShadow = true;
      this.group.add(m);
    }
  }

  _buildBuildings() {
    const R = this.rand;
    const perStyle = STYLES.map(() => []);
    const roofUnits = [];
    const antennas = [];
    const crowns = [];
    const center = new THREE.Vector2(0, 0);
    const tmp = new THREE.Vector2();

    const addBuilding = (cx, cz, w, d, h, style) => {
      const tall = h > 120;
      const tint = new THREE.Color().setHSL(R(), R() * 0.08, lerp(0.75, 1.15, R()));
      let y = 0, cw = w, cd = d;
      const sections = tall ? (R() < 0.6 ? 3 : 2) : (R() < 0.25 ? 2 : 1);
      const fr = sections === 3 ? [0.5, 0.32, 0.18] : sections === 2 ? [0.68, 0.32] : [1];
      for (let s = 0; s < sections; s++) {
        const sh = h * fr[s];
        perStyle[style].push({ x: cx, y, z: cz, w: cw, h: sh, d: cd, tint });
        this.addBox(cx - cw / 2, y, cz - cd / 2, cx + cw / 2, y + sh, cz + cd / 2);
        y += sh;
        if (s < sections - 1) { cw *= lerp(0.62, 0.85, R()); cd *= lerp(0.62, 0.85, R()); }
      }
      this.roofs.push({ x: cx, y, z: cz, w: cw, d: cd });
      // Dettagli sul tetto.
      const units = 1 + Math.floor(R() * 4);
      for (let u = 0; u < units; u++) {
        const uw = lerp(3, Math.min(9, cw * 0.4), R()), ud = lerp(3, Math.min(9, cd * 0.4), R()), uh = lerp(1.5, 4, R());
        const ux = cx + (R() - 0.5) * (cw - uw - 2), uz = cz + (R() - 0.5) * (cd - ud - 2);
        roofUnits.push({ x: ux, y, z: uz, w: uw, h: uh, d: ud });
      }
      if (tall && R() < 0.65) {
        const ah = lerp(12, 45, R());
        antennas.push({ x: cx + (R() - 0.5) * cw * 0.3, y, z: cz + (R() - 0.5) * cd * 0.3, h: ah });
        this.addBox(cx - 1, y, cz - 1, cx + 1, y + ah, cz + 1, 'antenna');
      }
      if (tall && R() < 0.45) crowns.push({ x: cx, y: y - 3, z: cz, w: cw + 0.6, d: cd + 0.6, hue: R() });
    };

    for (let i = 0; i < LAYOUT.cells; i++) {
      for (let j = 0; j < LAYOUT.cells; j++) {
        const key = `${i},${j}`;
        if (this.plazaLots.has(key)) continue;
        if (i === this.towerLot[0] && j === this.towerLot[1]) continue;
        if (i === this.relayLot[0] && j === this.relayLot[1]) continue;
        const o = this.lotOrigin(i, j);
        const c = this.lotCenter(i, j);
        const dn = tmp.set(c.x, c.z).distanceTo(center) / (LAYOUT.half * 1.2);
        if (R() < 0.05 + dn * 0.06) { this.parks.push({ x: c.x, z: c.z, i, j }); continue; }
        const baseH = lerp(300, 38, Math.pow(clamp(dn, 0, 1), 0.7));
        const lot = LAYOUT.lot, m = 7;
        const split = R();
        const style = () => Math.floor(R() * STYLES.length);
        if (split < 0.45) {
          let h = baseH * lerp(0.55, 1.35, R());
          if (R() < 0.08) h *= 1.6;
          const w = lerp(lot * 0.55, lot - m * 2, R()), d = lerp(lot * 0.55, lot - m * 2, R());
          addBuilding(c.x, c.z, w, d, Math.max(20, h), style());
        } else if (split < 0.75) {
          const vertical = R() < 0.5;
          for (let k = 0; k < 2; k++) {
            const h = Math.max(16, baseH * lerp(0.3, 1.05, R()));
            const sw = (lot - m * 3) / 2;
            const w = vertical ? lerp(sw * 0.7, sw, R()) : lerp(lot * 0.5, lot - m * 2, R());
            const d = vertical ? lerp(lot * 0.5, lot - m * 2, R()) : lerp(sw * 0.7, sw, R());
            const cx = vertical ? o.x + m + sw / 2 + k * (sw + m) : c.x;
            const cz = vertical ? c.z : o.z + m + sw / 2 + k * (sw + m);
            addBuilding(cx, cz, w, d, h, style());
          }
        } else {
          const sw = (lot - m * 3) / 2;
          for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
            const h = Math.max(12, baseH * lerp(0.2, 0.8, R()));
            addBuilding(o.x + m + sw / 2 + a * (sw + m), o.z + m + sw / 2 + b * (sw + m), lerp(sw * 0.7, sw, R()), lerp(sw * 0.7, sw, R()), h, style());
          }
        }
      }
    }

    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const m4 = new THREE.Matrix4();
    STYLES.forEach((st, si) => {
      const list = perStyle[si];
      const mesh = new THREE.InstancedMesh(box, makeFacadeMaterial(st), list.length);
      list.forEach((b, k) => {
        m4.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z);
        mesh.setMatrixAt(k, m4);
        mesh.setColorAt(k, b.tint);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    });

    // Unità di climatizzazione sui tetti.
    const unitMat = new THREE.MeshStandardMaterial({ color: 0x5a5d62, roughness: 0.6, metalness: 0.5 });
    const units = new THREE.InstancedMesh(box, unitMat, roofUnits.length);
    roofUnits.forEach((u, k) => { m4.makeScale(u.w, u.h, u.d).setPosition(u.x, u.y, u.z); units.setMatrixAt(k, m4); });
    units.castShadow = false; units.receiveShadow = true;
    this.group.add(units);

    // Antenne con luce rossa lampeggiante.
    const antGeo = new THREE.CylinderGeometry(0.25, 0.6, 1, 6);
    antGeo.translate(0, 0.5, 0);
    const antMesh = new THREE.InstancedMesh(antGeo, new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.8, roughness: 0.4 }), antennas.length);
    const beaconGeo = new THREE.SphereGeometry(0.9, 8, 6);
    this.beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.2, 0.1) });
    const beacons = new THREE.InstancedMesh(beaconGeo, this.beaconMat, antennas.length);
    antennas.forEach((a, k) => {
      m4.makeScale(1, a.h, 1).setPosition(a.x, a.y, a.z); antMesh.setMatrixAt(k, m4);
      m4.makeTranslation(a.x, a.y + a.h, a.z); beacons.setMatrixAt(k, m4);
    });
    this.group.add(antMesh, beacons);

    // Corone luminose sui grattacieli (si accendono di notte).
    const crownGeo = new THREE.BoxGeometry(1, 1, 1);
    const crownMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: false });
    this.crownMat = crownMat;
    const crownMesh = new THREE.InstancedMesh(crownGeo, crownMat, crowns.length * 4);
    let ci = 0;
    const cc = new THREE.Color();
    for (const c of crowns) {
      cc.setHSL(c.hue < 0.5 ? 0.55 : 0.1, 0.6, 0.75);
      const bars = [[c.x, c.z + c.d / 2, c.w, 0.5], [c.x, c.z - c.d / 2, c.w, 0.5], [c.x + c.w / 2, c.z, 0.5, c.d], [c.x - c.w / 2, c.z, 0.5, c.d]];
      for (const [x, z, w, d] of bars) {
        m4.makeScale(w, 1.2, d).setPosition(x, c.y, z);
        crownMesh.setMatrixAt(ci, m4); crownMesh.setColorAt(ci, cc); ci++;
      }
    }
    this.group.add(crownMesh);
  }

  _buildTower() {
    const c = this.lotCenter(...this.towerLot);
    const g = new THREE.Group();
    g.position.set(c.x, 0, c.z);
    const glass = makeFacadeMaterial({ glass: 1, wall: 0x22303c, glassColor: 0x203a58, wallMetal: 0.85, wallRough: 0.2, winW: 2.0, floorH: 4.6, litAmount: 0.55, lit: 0xcfe8ff });
    const trim = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 1, roughness: 0.25 });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.15, 1.7) });
    this.towerGlow = glow;
    const sections = [[0, 150, 36, 33], [150, 300, 30, 27], [300, 390, 24, 22]];
    for (const [y0, y1, r0, r1] of sections) {
      const geo = new THREE.CylinderGeometry(r1, r0, y1 - y0, 8, 1);
      const m = new THREE.Mesh(geo, glass);
      m.position.y = (y0 + y1) / 2;
      m.rotation.y = Math.PI / 8;
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(r1 + 1.2, r1 + 1.2, 2.2, 8, 1, true), trim);
      ring.position.y = y1; ring.rotation.y = Math.PI / 8;
      g.add(ring);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r1 + 1.4, r1 + 1.4, 0.5, 8, 1, true), glow);
      band.position.y = y1 - 1.6; band.rotation.y = Math.PI / 8;
      g.add(band);
      const rr = Math.min(r0, r1) * 0.92 * Math.cos(Math.PI / 8);
      this.addBox(c.x - rr, y0, c.z - rr, c.x + rr, y1, c.z + rr, 'tower');
      // Spigoli luminosi verticali.
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.5, y1 - y0 - 4, 0.5), glow);
        const rm = (r0 + r1) / 2 + 0.2;
        strip.position.set(Math.cos(a) * rm, (y0 + y1) / 2, Math.sin(a) * rm);
        g.add(strip);
      }
    }
    // Piattaforma di atterraggio.
    const padY = 396;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(24, 22, 6, 32), new THREE.MeshStandardMaterial({ color: 0x2b2f35, metalness: 0.6, roughness: 0.45 }));
    pad.position.y = padY - 3; pad.receiveShadow = true; pad.castShadow = true;
    g.add(pad);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(10, 18, 8, 16), trim);
    pillar.position.y = 390;
    g.add(pillar);
    const padRing = new THREE.Mesh(new THREE.TorusGeometry(19, 0.22, 8, 64), glow);
    padRing.rotation.x = Math.PI / 2; padRing.position.y = padY + 0.05;
    g.add(padRing);
    const padRing2 = new THREE.Mesh(new THREE.TorusGeometry(8, 0.25, 8, 48), glow);
    padRing2.rotation.x = Math.PI / 2; padRing2.position.y = padY + 0.05;
    g.add(padRing2);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.2, 0.4) }));
      l.position.set(Math.cos(a) * 22.5, padY + 0.3, Math.sin(a) * 22.5);
      g.add(l);
    }
    // Antenna sommitale.
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1.2, 40, 8), trim);
    spire.position.set(0, padY + 20, -20);
    g.add(spire);
    this.addBox(c.x - 23, 0, c.z - 23, c.x + 23, padY, c.z + 23, 'tower');
    this.addBox(c.x - 1.2, padY, c.z - 21.2, c.x + 1.2, padY + 40, c.z - 18.8, 'antenna');
    this.group.add(g);
    this.towerPad = new THREE.Vector3(c.x, padY, c.z);
  }

  _buildStreetLamps() {
    const pts = [];
    const f = settings.q.lamps;
    const R = seeded(99);
    for (let i = 0; i <= LAYOUT.cells; i++) {
      const roadX = -LAYOUT.half + i * LAYOUT.pitch;
      for (let z = -LAYOUT.half; z <= LAYOUT.half; z += LAYOUT.lampGap) {
        const lz = Math.round(z / LAYOUT.lampGap) * LAYOUT.lampGap;
        const local = ((lz + LAYOUT.half) % LAYOUT.pitch + LAYOUT.pitch) % LAYOUT.pitch;
        if (local < LAYOUT.road + 2) continue;
        if (R() > f) continue;
        pts.push({ x: roadX + LAYOUT.road + 1.5, z: lz, rot: 0 });
      }
      const roadZ = -LAYOUT.half + i * LAYOUT.pitch;
      for (let x = -LAYOUT.half; x <= LAYOUT.half; x += LAYOUT.lampGap) {
        const lx = Math.round(x / LAYOUT.lampGap) * LAYOUT.lampGap;
        const local = ((lx + LAYOUT.half) % LAYOUT.pitch + LAYOUT.pitch) % LAYOUT.pitch;
        if (local < LAYOUT.road + 2) continue;
        if (R() > f) continue;
        pts.push({ x: lx, z: roadZ + LAYOUT.road + 1.5, rot: 1 });
      }
    }
    const pole = new THREE.CylinderGeometry(0.12, 0.2, 9, 6);
    pole.translate(0, 4.5, 0);
    const arm = new THREE.BoxGeometry(5.5, 0.15, 0.2);
    arm.translate(-2.75, 9, 0);
    const poleGeo = mergeGeometries([pole, arm]);
    const head = new THREE.BoxGeometry(1.2, 0.25, 0.5);
    head.translate(-5.5, 8.85, 0);
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x2c2f33, metalness: 0.7, roughness: 0.5 }), pts.length);
    this.lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.8, 0.55) });
    const heads = new THREE.InstancedMesh(head, this.lampMat, pts.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    pts.forEach((l, k) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.rot ? -Math.PI / 2 : 0);
      m4.compose(p.set(l.x, 0, l.z), q, s);
      poles.setMatrixAt(k, m4); heads.setMatrixAt(k, m4);
    });
    poles.castShadow = false;
    this.group.add(poles, heads);
  }

  _buildTrees() {
    const R = seeded(7);
    const trees = [];
    for (const pk of this.parks) {
      for (let k = 0; k < 26; k++) trees.push({ x: pk.x + (R() - 0.5) * 92, z: pk.z + (R() - 0.5) * 92, s: lerp(0.8, 1.5, R()) });
    }
    // Alberi lungo la piazza centrale.
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      trees.push({ x: this.plazaCenter.x + Math.cos(a) * 120, z: this.plazaCenter.z + Math.sin(a) * 120, s: 1.1 });
    }
    const trunk = new THREE.CylinderGeometry(0.25, 0.4, 3, 6); trunk.translate(0, 1.5, 0);
    const crown = new THREE.IcosahedronGeometry(3.2, 1); crown.scale(1, 1.25, 1); crown.translate(0, 6, 0);
    const trunks = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 1 }), trees.length);
    const crowns = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: 0x2f5a2a, roughness: 0.9, flatShading: true }), trees.length);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    trees.forEach((t, k) => {
      m4.makeScale(t.s, t.s, t.s).setPosition(t.x, 0, t.z);
      trunks.setMatrixAt(k, m4); crowns.setMatrixAt(k, m4);
      crowns.setColorAt(k, col.setHSL(0.25 + R() * 0.08, 0.4, 0.25 + R() * 0.1));
    });
    crowns.castShadow = false;
    this.group.add(trunks, crowns);
    // Pavimentazione della piazza centrale: anello luminoso.
    const ring = new THREE.Mesh(new THREE.RingGeometry(60, 62, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.4, 2) }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(this.plazaCenter).setY(0.05);
    this.group.add(ring);
    this.plazaRing = ring;
  }

  _buildTraffic() {
    if (this.traffic) { for (const m of this.traffic.meshes) { this.group.remove(m); } }
    const count = settings.q.traffic;
    const R = seeded(42);
    const body = new RoundedBoxGeometry(4.4, 1.0, 1.9, 2, 0.3); body.translate(0, 0.75, 0);
    const cabin = new RoundedBoxGeometry(2.4, 0.8, 1.7, 2, 0.3); cabin.translate(-0.25, 1.55, 0);
    const paint = (g, r, gg, b) => {
      const n = g.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      return g;
    };
    const carGeo = mergeGeometries([paint(body, 1, 1, 1), paint(cabin, 0.05, 0.06, 0.07)]);
    const carMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
    const front = new THREE.PlaneGeometry(0.5, 0.25); front.rotateY(Math.PI / 2);
    const lightsGeo = [];
    for (const z of [-0.65, 0.65]) {
      const f = front.clone(); f.translate(2.22, 0.85, z); lightsGeo.push(paint(f, 1, 0.95, 0.85));
      const b = front.clone(); b.rotateY(Math.PI); b.translate(-2.22, 0.9, z); lightsGeo.push(paint(b, 1, 0.05, 0.03));
    }
    const lightGeo = mergeGeometries(lightsGeo);
    this.carLightMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const cars = new THREE.InstancedMesh(carGeo, carMat, count);
    const lights = new THREE.InstancedMesh(lightGeo, this.carLightMat, count);
    cars.castShadow = false; cars.receiveShadow = true;
    cars.frustumCulled = false; lights.frustumCulled = false;
    const list = [];
    const col = new THREE.Color();
    const palette = [0xe8e8e8, 0x1a1a1a, 0x8a0d12, 0x1d3a6b, 0x6b6e73, 0xb8b9bb, 0x2c4a2e, 0xc78b1c];
    for (let k = 0; k < count; k++) {
      const axisZ = R() < 0.5;
      const roadIdx = Math.floor(R() * (LAYOUT.cells + 1));
      const center = -LAYOUT.half + roadIdx * LAYOUT.pitch + LAYOUT.road / 2;
      const dir = R() < 0.5 ? 1 : -1;
      const lane = dir * (R() < 0.5 ? 3.5 : 9.5);
      list.push({ axisZ, cross: center + lane * (axisZ ? -1 : 1), dir, t: (R() * 2 - 1) * LAYOUT.half, speed: lerp(11, 20, R()) });
      cars.setColorAt(k, col.set(palette[Math.floor(R() * palette.length)]));
    }
    this.group.add(cars, lights);
    this.traffic = { cars: list, carMesh: cars, lightMesh: lights, meshes: [cars, lights] };
  }

  update(dt, time, night, camPos) {
    cityUniforms.uTime.value = time;
    cityUniforms.uNight.value = night;
    const blink = Math.sin(time * 3) > 0.6 ? 1 : 0.08;
    this.beaconMat.color.setRGB(4 * blink, 0.2 * blink, 0.1 * blink);
    const n = lerp(0.15, 1, night);
    this.lampMat.color.setRGB(1.4 * n * 2.2, 1.0 * n * 2.2, 0.6 * n * 2.2);
    this.crownMat.color.setScalar(lerp(0.4, 2.6, night));
    this.carLightMat.color.setScalar(lerp(1, 5, night));
    // Traffico.
    const tr = this.traffic;
    const m4 = new THREE.Matrix4();
    const lim = LAYOUT.half;
    for (let k = 0; k < tr.cars.length; k++) {
      const c = tr.cars[k];
      c.t += c.dir * c.speed * dt;
      if (c.t > lim) c.t -= lim * 2; else if (c.t < -lim) c.t += lim * 2;
      const x = c.axisZ ? c.cross : c.t, z = c.axisZ ? c.t : c.cross;
      const yaw = c.axisZ ? (c.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (c.dir > 0 ? 0 : Math.PI);
      m4.makeRotationY(yaw).setPosition(x, 0, z);
      tr.carMesh.setMatrixAt(k, m4);
      tr.lightMesh.setMatrixAt(k, m4);
    }
    tr.carMesh.instanceMatrix.needsUpdate = true;
    tr.lightMesh.instanceMatrix.needsUpdate = true;
  }
}

// Intersezione raggio-AABB (metodo degli slab) con normale della faccia colpita.
function rayBox(o, d, b, maxT) {
  let tmin = 0, tmax = maxT, nAxis = -1, nSign = 0;
  const axes = [['x', b.minX, b.maxX], ['y', b.minY, b.maxY], ['z', b.minZ, b.maxZ]];
  for (let a = 0; a < 3; a++) {
    const [k, mn, mx] = axes[a];
    const oo = o[k], dd = d[k];
    if (Math.abs(dd) < 1e-9) { if (oo < mn || oo > mx) return null; continue; }
    let t1 = (mn - oo) / dd, t2 = (mx - oo) / dd, s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; nAxis = a; nSign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (nAxis < 0) return null;
  return { t: tmin, nx: nAxis === 0 ? nSign : 0, ny: nAxis === 1 ? nSign : 0, nz: nAxis === 2 ? nSign : 0 };
}
