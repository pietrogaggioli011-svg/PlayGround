// Città esplorabile procedurale: isolati, grattacieli con facciate texturizzate, strade,
// piazza centrale, arena del boss, torre, lampioni, alberi e skyline lontano.
import * as THREE from 'three';
import { WORLD } from '../core/Constants.js';
import { seededRandom, clamp, lerp } from '../core/MathUtils.js';
import { GeoBuilder } from './GeoBuilder.js';
import * as T from './Textures.js';

const VARIANTS = ['office', 'brick', 'glass', 'modern', 'stone'];
const HALF = WORLD.BLOCK / 2;
const SIDEWALK = 3;
const CURB = 0.18;

export class City {
  constructor(scene, collision, quality) {
    this.scene = scene;
    this.collision = collision;
    this.quality = quality;
    this.rnd = seededRandom(WORLD.SEED);
    this.group = new THREE.Group();
    this.group.name = 'city';
    scene.add(this.group);

    this.b = {
      store: new GeoBuilder(), roof: new GeoBuilder(), trim: new GeoBuilder(), sidewalk: new GeoBuilder(),
      plaza: new GeoBuilder(), detail: new GeoBuilder(), wood: new GeoBuilder(), marking: new GeoBuilder(),
      crosswalk: new GeoBuilder(), neon: new GeoBuilder(), steel: new GeoBuilder(), water: new GeoBuilder(),
      arena: new GeoBuilder(),
    };
    this.facade = {};
    for (const v of VARIANTS) this.facade[v] = new GeoBuilder();
    this.towerFacade = new GeoBuilder();

    this.dynamicMats = []; // materiali con emissione che dipende dalla notte
    this.lamps = [];
    this.trees = [];
    this.carSpots = [];
    this.spawnPoints = [];
    this.zones = {};
    this.buildingBoxes = [];

    this.build();
  }

  build() {
    this.buildGround();
    const G = WORLD.GRID;
    for (let i = -G - 1; i <= G + 1; i++) {
      for (let j = -G - 1; j <= G + 1; j++) this.buildBlock(i, j, Math.abs(i) > G || Math.abs(j) > G);
    }
    this.buildRoads();
    this.buildMeshes();
    this.buildStreetLights();
    this.buildTrees();
    this.buildDistantSkyline();
  }

  // ---------- Suolo e strade ----------
  buildGround() {
    const asphalt = T.asphaltTexture();
    const tex = asphalt.clone();
    tex.needsUpdate = true;
    tex.repeat.set(220, 220);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2600, 2600),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.02, color: 0xbdbdbd }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.name = 'ground';
    this.group.add(ground);
  }

  buildRoads() {
    const G = WORLD.GRID;
    const C = WORLD.CELL;
    const R = WORLD.ROAD;
    const lines = [];
    for (let k = -G - 1; k <= G; k++) lines.push(k * C + C / 2);
    const minL = lines[0];
    const maxL = lines[lines.length - 1];
    const m = this.b.marking;
    const y = 0.02;
    for (const L of lines) {
      for (let i = -G - 1; i <= G + 1; i++) {
        const a = i * C - HALF;
        const b2 = i * C + HALF;
        if (b2 < minL || a > maxL) continue;
        // strada lungo X (z costante)
        m.quad([a, y, L + R / 2], [b2, y, L + R / 2], [b2, y, L - R / 2], [a, y, L - R / 2], [0, 1, 0],
          [[0, a / 12], [0, b2 / 12], [1, b2 / 12], [1, a / 12]]);
        // strada lungo Z (x costante)
        m.quad([L - R / 2, y, b2], [L + R / 2, y, b2], [L + R / 2, y, a], [L - R / 2, y, a], [0, 1, 0],
          [[0, b2 / 12], [1, b2 / 12], [1, a / 12], [0, a / 12]]);
      }
    }
    // strisce pedonali ai quattro lati di ogni incrocio
    const cw = this.b.crosswalk;
    const d = 3.2;
    for (const X of lines) {
      for (const Z of lines) {
        this.spawnPoints.push(new THREE.Vector3(X, 0, Z));
        const yy = 0.025;
        const o = R / 2 + d / 2 + 0.3;
        // nord/sud
        for (const s of [-1, 1]) {
          const zc = Z + s * o;
          cw.quad([X - R / 2, yy, zc + d / 2], [X + R / 2, yy, zc + d / 2], [X + R / 2, yy, zc - d / 2], [X - R / 2, yy, zc - d / 2], [0, 1, 0],
            [[0, 1], [1, 1], [1, 0], [0, 0]]);
          const xc = X + s * o;
          cw.quad([xc - d / 2, yy, Z + R / 2], [xc + d / 2, yy, Z + R / 2], [xc + d / 2, yy, Z - R / 2], [xc - d / 2, yy, Z - R / 2], [0, 1, 0],
            [[0, 0], [0, 1], [1, 1], [1, 0]]);
        }
      }
    }
    // posti auto lungo i marciapiedi
    for (const L of lines) {
      for (let i = -G; i <= G; i++) {
        const c = i * C;
        for (const side of [-1, 1]) {
          if (this.rnd() < 0.42) this.carSpots.push({ x: c + (this.rnd() - 0.5) * 22, z: L + side * 4.6, heading: side > 0 ? Math.PI / 2 : -Math.PI / 2 });
          if (this.rnd() < 0.42) this.carSpots.push({ x: L + side * 4.6, z: c + (this.rnd() - 0.5) * 22, heading: side > 0 ? Math.PI : 0 });
        }
      }
    }
  }

  // ---------- Isolati ----------
  buildBlock(i, j, outer) {
    const cx = i * WORLD.CELL;
    const cz = j * WORLD.CELL;
    const { PLAZA, BOSS_ARENA, TOWER } = WORLD;
    const isPlaza = i === PLAZA.i && j === PLAZA.j;
    const isArena = i === BOSS_ARENA.i && j === BOSS_ARENA.j;
    const isTower = i === TOWER.i && j === TOWER.j;

    const slab = isPlaza ? this.b.plaza : isArena ? this.b.arena : this.b.sidewalk;
    slab.box(cx - HALF, 0, cz - HALF, cx + HALF, CURB, cz + HALF, isPlaza || isArena ? 8 : 6);
    this.collision.addBox(cx - HALF, cx + HALF, cz - HALF, cz + HALF, CURB, 'sidewalk');

    if (isPlaza) return this.buildPlaza(cx, cz);
    if (isArena) return this.buildArena(cx, cz);
    if (isTower) return this.buildTower(cx, cz);

    const inner = HALF - SIDEWALK;
    const dist = Math.hypot(i, j);
    const base = outer ? 34 : 118 - dist * 23;
    const r = this.rnd();
    const lots = [];
    const g = 0;
    if (!outer && r < 0.2) lots.push([-inner, -inner, inner, inner, 1.25]);
    else if (r < 0.55) {
      if (this.rnd() < 0.5) { lots.push([-inner, -inner, -g, inner, 1]); lots.push([g, -inner, inner, inner, 1]); } else { lots.push([-inner, -inner, inner, -g, 1]); lots.push([-inner, g, inner, inner, 1]); }
    } else {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          lots.push([sx < 0 ? -inner : g, sz < 0 ? -inner : g, sx < 0 ? -g : inner, sz < 0 ? -g : inner, 0.85]);
        }
      }
    }
    for (const [x0, z0, x1, z1, k] of lots) {
      const h = clamp(base * (0.42 + this.rnd() * 0.85) * k, 13, 150);
      let variant;
      const v = this.rnd();
      if (h > 75) variant = v < 0.6 ? 'glass' : 'modern';
      else if (h > 38) variant = v < 0.35 ? 'office' : v < 0.6 ? 'modern' : v < 0.8 ? 'stone' : 'glass';
      else variant = v < 0.45 ? 'brick' : v < 0.75 ? 'stone' : 'office';
      this.addBuilding(cx + x0, cz + z0, cx + x1, cz + z1, h, variant, true);
    }
  }

  addBuilding(x0, z0, x1, z1, h, variant, ground, builder = null, baseY = 0) {
    const fb = builder || this.facade[variant];
    const uOff = Math.floor(this.rnd() * 4) / 4;
    const w = x1 - x0;
    const d = z1 - z0;
    const setback = ground && h > 55 && Math.min(w, d) > 13 && this.rnd() < 0.5;
    const h1 = setback ? Math.round(h * 0.62) : h;
    const y0 = ground ? CURB : baseY;
    let yStart = y0;
    if (ground) {
      const s = this.b.store;
      const so = this.rnd();
      s.wall(x0, z1, x1, z1, y0, 4.5, T.STORE_TILE.w, T.STORE_TILE.h, so);
      s.wall(x1, z1, x1, z0, y0, 4.5, T.STORE_TILE.w, T.STORE_TILE.h, so + 0.31);
      s.wall(x1, z0, x0, z0, y0, 4.5, T.STORE_TILE.w, T.STORE_TILE.h, so + 0.57);
      s.wall(x0, z0, x0, z1, y0, 4.5, T.STORE_TILE.w, T.STORE_TILE.h, so + 0.83);
      yStart = 4.5;
      // marcapiano sopra i negozi
      this.b.trim.box(x0 - 0.25, 4.3, z0 - 0.25, x1 + 0.25, 4.8, z1 + 0.25, 4);
    }
    const vOff = -4.5 / T.FACADE_TILE.h;
    fb.wall(x0, z1, x1, z1, yStart, h1, T.FACADE_TILE.w, T.FACADE_TILE.h, uOff, vOff);
    fb.wall(x1, z1, x1, z0, yStart, h1, T.FACADE_TILE.w, T.FACADE_TILE.h, uOff + 0.5, vOff);
    fb.wall(x1, z0, x0, z0, yStart, h1, T.FACADE_TILE.w, T.FACADE_TILE.h, uOff + 0.25, vOff);
    fb.wall(x0, z0, x0, z1, yStart, h1, T.FACADE_TILE.w, T.FACADE_TILE.h, uOff + 0.75, vOff);
    this.addCornice(x0, z0, x1, z1, h1);
    this.b.roof.top(x0, z0, x1, z1, h1, 16);
    this.buildingBoxes.push(this.collision.addBox(x0, x1, z0, z1, h1, 'building'));

    if (setback) {
      const ins = 3.5;
      this.addBuilding(x0 + ins, z0 + ins, x1 - ins, z1 - ins, h, variant, false, fb, h1);
      return;
    }
    this.addRoofDetails(x0, z0, x1, z1, h1, variant);
  }

  addCornice(x0, z0, x1, z1, h) {
    const t = this.b.trim;
    const o = 0.35;
    t.box(x0 - o, h - 0.9, z0 - o, x1 + o, h, z1 + o, 4);
    // parapetto
    const p = 0.3;
    t.box(x0, h, z0, x1, h + 1.0, z0 + p, 4);
    t.box(x0, h, z1 - p, x1, h + 1.0, z1, 4);
    t.box(x0, h, z0 + p, x0 + p, h + 1.0, z1 - p, 4);
    t.box(x1 - p, h, z0 + p, x1, h + 1.0, z1 - p, 4);
  }

  addRoofDetails(x0, z0, x1, z1, h, variant) {
    const w = x1 - x0;
    const d = z1 - z0;
    const r = this.rnd;
    const n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const sx = 1.5 + r() * 2.5;
      const sz = 1.5 + r() * 2.5;
      const px = x0 + 1.5 + r() * Math.max(0.1, w - 3 - sx);
      const pz = z0 + 1.5 + r() * Math.max(0.1, d - 3 - sz);
      this.b.detail.box(px, h, pz, px + sx, h + 1.2 + r() * 1.5, pz + sz, 2);
    }
    if ((variant === 'brick' || variant === 'stone' || variant === 'office') && h < 60 && r() < 0.55 && w > 7 && d > 7) {
      this.addWaterTower(x0 + w * (0.3 + r() * 0.4), z0 + d * (0.3 + r() * 0.4), h);
    }
    if (h > 80 && r() < 0.6) {
      const m = new THREE.Matrix4().makeTranslation((x0 + x1) / 2, h + 9, (z0 + z1) / 2);
      this.b.steel.addGeometry(new THREE.CylinderGeometry(0.15, 0.3, 18, 6), m);
      this.b.neon.addGeometry(new THREE.SphereGeometry(0.45, 8, 6), new THREE.Matrix4().makeTranslation((x0 + x1) / 2, h + 18.4, (z0 + z1) / 2));
    }
  }

  addWaterTower(x, z, h) {
    const wb = this.b.wood;
    const legH = 3.2;
    for (const [lx, lz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
      this.b.detail.box(x + lx - 0.12, h, z + lz - 0.12, x + lx + 0.12, h + legH, z + lz + 0.12, 2);
    }
    wb.addGeometry(new THREE.CylinderGeometry(2.1, 2.1, 3.8, 14), new THREE.Matrix4().makeTranslation(x, h + legH + 1.9, z));
    wb.addGeometry(new THREE.ConeGeometry(2.3, 1.6, 14), new THREE.Matrix4().makeTranslation(x, h + legH + 4.6, z));
    this.collision.addBox(x - 2.1, x + 2.1, z - 2.1, z + 2.1, h + legH + 3.8, 'detail', h + legH);
  }

  buildPlaza(cx, cz) {
    this.zones.plaza = { x: cx, z: cz, r: 30 };
    // fontana
    const ring = new THREE.CylinderGeometry(7, 7.3, 0.9, 40, 1, true);
    this.b.trim.addGeometry(ring, new THREE.Matrix4().makeTranslation(cx, CURB + 0.45, cz));
    this.b.trim.addGeometry(new THREE.RingGeometry(6.4, 7, 40).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(cx, CURB + 0.9, cz));
    this.b.trim.addGeometry(new THREE.CylinderGeometry(6.4, 6.4, 0.9, 40, 1, true).scale(-1, 1, 1), new THREE.Matrix4().makeTranslation(cx, CURB + 0.45, cz));
    this.b.water.addGeometry(new THREE.CircleGeometry(6.5, 40).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(cx, CURB + 0.6, cz));
    this.collision.addBox(cx - 7, cx + 7, cz - 7, cz + 7, CURB + 0.9, 'fountain');
    // monumento: globo d'acciaio con anelli orbitali
    this.b.trim.addGeometry(new THREE.CylinderGeometry(1.1, 1.6, 5, 10), new THREE.Matrix4().makeTranslation(cx, CURB + 3, cz));
    this.b.steel.addGeometry(new THREE.SphereGeometry(3.2, 28, 18), new THREE.Matrix4().makeTranslation(cx, CURB + 8.6, cz));
    const ringGeo = new THREE.TorusGeometry(4.8, 0.16, 6, 48);
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2 + 0.5 * (k - 1), k * 1.1, 0.35 * k));
      m.setPosition(cx, CURB + 8.6, cz);
      this.b.steel.addGeometry(ringGeo, m);
    }
    this.collision.addBox(cx - 1.6, cx + 1.6, cz - 1.6, cz + 1.6, CURB + 11.8, 'monument');
    // aiuole con alberi
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = cx + sx * 12.5;
        const pz = cz + sz * 12.5;
        this.b.trim.box(px - 2.2, CURB, pz - 2.2, px + 2.2, CURB + 0.6, pz + 2.2, 2);
        this.trees.push({ x: px, z: pz, y: CURB + 0.6, s: 1.3 });
        this.collision.addBox(px - 2.2, px + 2.2, pz - 2.2, pz + 2.2, CURB + 0.6, 'planter');
      }
    }
    // panchine
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const px = cx + Math.cos(a) * 10;
      const pz = cz + Math.sin(a) * 10;
      const m = new THREE.Matrix4().makeRotationY(-a);
      m.setPosition(px, CURB + 0.25, pz);
      this.b.wood.addGeometry(new THREE.BoxGeometry(0.6, 0.12, 2.2), m);
      const back = new THREE.Matrix4().makeRotationY(-a);
      back.setPosition(px + Math.cos(a) * 0.3, CURB + 0.6, pz + Math.sin(a) * 0.3);
      this.b.wood.addGeometry(new THREE.BoxGeometry(0.1, 0.5, 2.2), back);
    }
  }

  buildArena(cx, cz) {
    this.zones.arena = { x: cx, z: cz, r: 34 };
    // torri faro agli angoli
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = cx + sx * 15.5;
        const pz = cz + sz * 15.5;
        this.b.steel.addGeometry(new THREE.CylinderGeometry(0.3, 0.45, 18, 8), new THREE.Matrix4().makeTranslation(px, CURB + 9, pz));
        const head = new THREE.Matrix4().makeRotationY(Math.atan2(-sx, -sz));
        head.setPosition(px, CURB + 18.3, pz);
        this.b.steel.addGeometry(new THREE.BoxGeometry(3, 1.4, 0.5), head);
        const lamp = head.clone();
        lamp.multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.3));
        this.b.neon.addGeometry(new THREE.BoxGeometry(2.6, 1.0, 0.1), lamp);
        this.collision.addBox(px - 0.45, px + 0.45, pz - 0.45, pz + 0.45, CURB + 18, 'pole');
      }
    }
    // blocchi di cemento sparsi (coperture)
    const r = this.rnd;
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + r() * 0.4;
      const rr = 9 + r() * 6;
      const px = cx + Math.cos(a) * rr;
      const pz = cz + Math.sin(a) * rr;
      const sx = 1.5 + r() * 2;
      const sz = 1.5 + r() * 2;
      const sy = 1 + r() * 1.6;
      this.b.trim.box(px - sx / 2, CURB, pz - sz / 2, px + sx / 2, CURB + sy, pz + sz / 2, 2);
      this.collision.addBox(px - sx / 2, px + sx / 2, pz - sz / 2, pz + sz / 2, CURB + sy, 'cover');
    }
  }

  buildTower(cx, cz) {
    this.zones.tower = { x: cx, z: cz };
    const f = this.towerFacade;
    const stages = [[13, 110], [10.5, 150], [8, 178]];
    let y = CURB;
    for (const [hw, top] of stages) {
      const x0 = cx - hw; const x1 = cx + hw; const z0 = cz - hw; const z1 = cz + hw;
      if (y === CURB) {
        const s = this.b.store;
        s.wall(x0, z1, x1, z1, y, 4.5, T.STORE_TILE.w, T.STORE_TILE.h);
        s.wall(x1, z1, x1, z0, y, 4.5, T.STORE_TILE.w, T.STORE_TILE.h);
        s.wall(x1, z0, x0, z0, y, 4.5, T.STORE_TILE.w, T.STORE_TILE.h);
        s.wall(x0, z0, x0, z1, y, 4.5, T.STORE_TILE.w, T.STORE_TILE.h);
        y = 4.5;
      }
      const vOff = -4.5 / T.FACADE_TILE.h;
      f.wall(x0, z1, x1, z1, y, top, T.FACADE_TILE.w, T.FACADE_TILE.h, 0, vOff);
      f.wall(x1, z1, x1, z0, y, top, T.FACADE_TILE.w, T.FACADE_TILE.h, 0, vOff);
      f.wall(x1, z0, x0, z0, y, top, T.FACADE_TILE.w, T.FACADE_TILE.h, 0, vOff);
      f.wall(x0, z0, x0, z1, y, top, T.FACADE_TILE.w, T.FACADE_TILE.h, 0, vOff);
      // spigoli luminosi
      for (const [ex, ez] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
        this.b.neon.box(ex - 0.18, y, ez - 0.18, ex + 0.18, top, ez + 0.18, 4);
      }
      this.addCornice(x0, z0, x1, z1, top);
      this.b.roof.top(x0, z0, x1, z1, top, 16);
      this.buildingBoxes.push(this.collision.addBox(x0, x1, z0, z1, top, 'tower'));
      y = top;
    }
    // eliporto e antenna
    this.b.neon.addGeometry(new THREE.RingGeometry(4.6, 5.0, 40).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(cx, y + 1.05, cz));
    this.b.steel.addGeometry(new THREE.CylinderGeometry(0.25, 0.6, 34, 8), new THREE.Matrix4().makeTranslation(cx + 5, y + 17, cz + 5));
    this.b.neon.addGeometry(new THREE.SphereGeometry(0.7, 10, 8), new THREE.Matrix4().makeTranslation(cx + 5, y + 34.5, cz + 5));
    this.towerTop = y;
  }

  // ---------- Mesh unite per materiale ----------
  buildMeshes() {
    const add = (builder, material, { cast = true, receive = true, name } = {}) => {
      if (builder.vertexCount === 0) return null;
      const mesh = new THREE.Mesh(builder.build(), material);
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      mesh.name = name || 'city-part';
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      return mesh;
    };
    for (const v of VARIANTS) {
      const t = T.facadeTextures(v);
      const mat = new THREE.MeshStandardMaterial({
        map: t.map, emissiveMap: t.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0,
        roughnessMap: t.roughnessMap, roughness: 1, metalness: v === 'glass' ? 0.45 : 0.12,
        envMapIntensity: v === 'glass' ? 0.55 : 0.3,
      });
      this.dynamicMats.push({ mat, day: 0, night: 1.5 });
      add(this.facade[v], mat, { name: `facade-${v}` });
    }
    {
      const t = T.facadeTextures('glass');
      const mat = new THREE.MeshStandardMaterial({
        map: t.map, emissiveMap: t.emissiveMap, emissive: 0xcfe6ff, emissiveIntensity: 0,
        roughnessMap: t.roughnessMap, roughness: 0.9, metalness: 0.6, color: 0xb8d0e0, envMapIntensity: 0.6,
      });
      this.dynamicMats.push({ mat, day: 0.05, night: 2.2 });
      add(this.towerFacade, mat, { name: 'tower' });
    }
    const st = T.storefrontTextures();
    const storeMat = new THREE.MeshStandardMaterial({ map: st.map, emissiveMap: st.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.55, metalness: 0.2 });
    this.dynamicMats.push({ mat: storeMat, day: 0.35, night: 2.4 });
    add(this.b.store, storeMat, { name: 'storefronts' });

    add(this.b.roof, new THREE.MeshStandardMaterial({ map: T.roofTexture(), roughness: 0.95 }), { name: 'roofs' });
    add(this.b.trim, new THREE.MeshStandardMaterial({ color: 0xa9a59c, map: T.sidewalkTexture(), roughness: 0.85 }), { name: 'trim' });
    add(this.b.sidewalk, new THREE.MeshStandardMaterial({ map: T.sidewalkTexture(), roughness: 0.9 }), { cast: false, name: 'sidewalks' });
    add(this.b.plaza, new THREE.MeshStandardMaterial({ map: T.plazaTexture(), roughness: 0.8 }), { cast: false, name: 'plaza' });
    add(this.b.arena, new THREE.MeshStandardMaterial({ map: T.plazaTexture(), color: 0x7a7670, roughness: 0.85 }), { cast: false, name: 'arena' });
    add(this.b.detail, new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.7, metalness: 0.3 }), { name: 'roof-details' });
    add(this.b.wood, new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.85 }), { name: 'wood' });
    add(this.b.steel, new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.25, metalness: 0.95 }), { name: 'steel' });
    add(this.b.water, new THREE.MeshStandardMaterial({ color: 0x1d4a66, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.88 }), { cast: false, name: 'water' });
    const neonMat = new THREE.MeshStandardMaterial({ color: 0x0b1820, emissive: 0x9fe8ff, emissiveIntensity: 0.4 });
    this.dynamicMats.push({ mat: neonMat, day: 0.5, night: 3.2 });
    add(this.b.neon, neonMat, { cast: false, name: 'neon' });

    const markMat = new THREE.MeshStandardMaterial({ map: T.roadMarkingTexture(), transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    add(this.b.marking, markMat, { cast: false, name: 'markings' });
    const cwMat = new THREE.MeshStandardMaterial({ map: T.crosswalkTexture(), transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    add(this.b.crosswalk, cwMat, { cast: false, name: 'crosswalks' });
  }

  // ---------- Lampioni (instanced, abbattibili) ----------
  buildStreetLights() {
    const G = WORLD.GRID;
    const spots = [];
    for (let i = -G; i <= G; i++) {
      for (let j = -G; j <= G; j++) {
        const cx = i * WORLD.CELL;
        const cz = j * WORLD.CELL;
        const edge = HALF - 0.9;
        for (const t of [-9.5, 9.5]) {
          spots.push({ x: cx + t, z: cz + edge, a: Math.PI / 2 });
          spots.push({ x: cx + t, z: cz - edge, a: -Math.PI / 2 });
          spots.push({ x: cx + edge, z: cz + t, a: 0 });
          spots.push({ x: cx - edge, z: cz + t, a: Math.PI });
        }
      }
    }
    const pole = new GeoBuilder();
    pole.addGeometry(new THREE.CylinderGeometry(0.09, 0.14, 7, 8), new THREE.Matrix4().makeTranslation(0, 3.5, 0));
    pole.addGeometry(new THREE.BoxGeometry(2.0, 0.12, 0.12), new THREE.Matrix4().makeTranslation(1.0, 6.9, 0));
    pole.addGeometry(new THREE.CylinderGeometry(0.22, 0.26, 0.5, 8), new THREE.Matrix4().makeTranslation(0, 0.25, 0));
    const poleGeo = pole.build();
    const headGeo = new THREE.BoxGeometry(0.8, 0.18, 0.38).translate(1.85, 6.8, 0);
    const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

    const n = spots.length;
    this.lampPoles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x2d3136, roughness: 0.5, metalness: 0.7 }), n);
    const headMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd9a0, emissiveIntensity: 0.2 });
    this.dynamicMats.push({ mat: headMat, day: 0.15, night: 7 });
    this.lampHeads = new THREE.InstancedMesh(headGeo, headMat, n);
    this.poolMat = new THREE.MeshBasicMaterial({ map: T.lightPoolTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, color: 0xffcf8a });
    this.lampPools = new THREE.InstancedMesh(poolGeo, this.poolMat, n);
    this.lampPoles.castShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    spots.forEach((s, k) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -s.a);
      m.compose(new THREE.Vector3(s.x, CURB, s.z), q, new THREE.Vector3(1, 1, 1));
      this.lampPoles.setMatrixAt(k, m);
      this.lampHeads.setMatrixAt(k, m);
      const px = s.x + Math.cos(s.a) * 1.9;
      const pz = s.z + Math.sin(s.a) * 1.9;
      m.compose(new THREE.Vector3(px, 0.04, pz), new THREE.Quaternion(), new THREE.Vector3(11, 1, 11));
      this.lampPools.setMatrixAt(k, m);
      this.lamps.push({ index: k, x: s.x, z: s.z, a: s.a, alive: true, fall: 0, fallDir: 0, tilt: 0 });
    });
    this.lampPools.renderOrder = 1;
    this.group.add(this.lampPoles, this.lampHeads, this.lampPools);
  }

  buildTrees() {
    const G = WORLD.GRID;
    for (let i = -G; i <= G; i++) {
      for (let j = -G; j <= G; j++) {
        if ((i === 0 && j === 0) || (i === WORLD.TOWER.i && j === WORLD.TOWER.j) || (i === WORLD.BOSS_ARENA.i && j === WORLD.BOSS_ARENA.j)) continue;
        if (this.rnd() > 0.35) continue;
        const cx = i * WORLD.CELL;
        const cz = j * WORLD.CELL;
        const e = HALF - 1.6;
        for (const t of [-3, 3]) {
          if (this.rnd() < 0.5) this.trees.push({ x: cx + t, z: cz + e, y: CURB, s: 0.9 + this.rnd() * 0.3 });
          if (this.rnd() < 0.5) this.trees.push({ x: cx + e, z: cz + t, y: CURB, s: 0.9 + this.rnd() * 0.3 });
        }
      }
    }
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.2, 3, 6).translate(0, 1.5, 0);
    const leafGeo = new THREE.IcosahedronGeometry(1.9, 1).translate(0, 4.2, 0);
    const n = this.trees.length;
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.9 }), n);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0x3f6b35, roughness: 0.85, flatShading: true }), n);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    this.trees.forEach((t, k) => {
      m.compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.rnd() * 6), new THREE.Vector3(t.s, t.s, t.s));
      trunks.setMatrixAt(k, m);
      leaves.setMatrixAt(k, m);
      leaves.setColorAt(k, c.setHSL(0.27 + this.rnd() * 0.06, 0.38, 0.26 + this.rnd() * 0.08));
    });
    trunks.castShadow = true;
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    this.group.add(trunks, leaves);
  }

  buildDistantSkyline() {
    const n = this.quality.distantBuildings;
    const t = T.distantFacadeTexture();
    const map = t.map.clone(); map.repeat.set(1.4, 1.6); map.needsUpdate = true;
    const em = t.emissiveMap.clone(); em.repeat.set(1.4, 1.6); em.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85, metalness: 0.2 });
    this.dynamicMats.push({ mat, day: 0, night: 1.4 });
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const rnd = seededRandom(99);
    const m = new THREE.Matrix4();
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2;
      const r = 250 + Math.pow(rnd(), 0.7) * 650;
      const h = 30 + rnd() * 120 + (r - 250) * 0.12 * rnd();
      const w = 22 + rnd() * 35;
      m.compose(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.round(rnd() * 4) * (Math.PI / 2) + (rnd() - 0.5) * 0.1), new THREE.Vector3(w, h, 22 + rnd() * 35));
      mesh.setMatrixAt(k, m);
    }
    mesh.name = 'skyline';
    this.group.add(mesh);
  }

  // Abbatte un lampione vicino a un punto (usato da colpi ed esplosioni).
  knockLamp(x, z, radius, dirX, dirZ) {
    let hit = null;
    for (const l of this.lamps) {
      if (!l.alive) continue;
      if ((l.x - x) ** 2 + (l.z - z) ** 2 < radius * radius) {
        l.alive = false;
        l.fallDir = Math.atan2(dirX || l.x - x || 1, dirZ || l.z - z || 1);
        hit = l;
      }
    }
    return hit;
  }

  update(dt, nightFactor) {
    for (const d of this.dynamicMats) d.mat.emissiveIntensity = lerp(d.day, d.night, nightFactor);
    this.poolMat.opacity = nightFactor * 0.5;
    // animazione caduta lampioni
    let dirty = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    for (const l of this.lamps) {
      if (l.alive || l.tilt >= Math.PI / 2 - 0.02) continue;
      l.fall += dt * 3.2;
      l.tilt = Math.min(Math.PI / 2 - 0.02, l.tilt + l.fall * dt * 2.2);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -l.a);
      const axis = new THREE.Vector3(Math.cos(l.fallDir), 0, -Math.sin(l.fallDir));
      q2.setFromAxisAngle(axis, l.tilt);
      q.premultiply(q2);
      m.compose(new THREE.Vector3(l.x, CURB, l.z), q, new THREE.Vector3(1, 1, 1));
      this.lampPoles.setMatrixAt(l.index, m);
      this.lampHeads.setMatrixAt(l.index, m);
      m.compose(new THREE.Vector3(0, -50, 0), q, new THREE.Vector3(0.001, 0.001, 0.001));
      this.lampPools.setMatrixAt(l.index, m);
      dirty = true;
    }
    if (dirty) {
      this.lampPoles.instanceMatrix.needsUpdate = true;
      this.lampHeads.instanceMatrix.needsUpdate = true;
      this.lampPools.instanceMatrix.needsUpdate = true;
    }
  }
}
