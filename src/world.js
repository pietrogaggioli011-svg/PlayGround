import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export const WATER_LEVEL = -1.5;
export const CITY_R = 1080;
export const BLOCK = 90;
export const WORLD_R = 5200;

// ---------------------------------------------------------------------------
// Rumore e terreno
// ---------------------------------------------------------------------------

function hash(i, j) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  const fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, z) {
  let s = 0, a = 0.5, f = 1;
  for (let o = 0; o < 5; o++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; }
  return s;
}

function ridged(x, z) {
  let s = 0, a = 0.55, f = 1;
  for (let o = 0; o < 5; o++) {
    const n = 1 - Math.abs(vnoise(x * f, z * f) * 2 - 1);
    s += a * n * n;
    f *= 2.1; a *= 0.48;
  }
  return s;
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function coastRadius(th) {
  return 1760 + 150 * Math.sin(3 * th + 1.3) + 90 * Math.sin(5 * th + 0.4) + 50 * Math.sin(11 * th + 2.0);
}

export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  if (r < CITY_R + 15) return 0;
  const th = Math.atan2(z, x);
  const coast = coastRadius(th);
  const inland = smooth(CITY_R + 15, CITY_R + 340, r) * (1 - smooth(coast - 320, coast - 60, r));
  const mask = 0.15 + 0.85 * Math.pow(Math.max(0, Math.cos(th + 2.0)), 1.4);
  const mtn = ridged(x * 0.0019 + 3.1, z * 0.0019 - 1.7) * 560 * mask * inland;
  const hills = fbm(x * 0.006, z * 0.006) * 20 * inland;
  const rise = smooth(CITY_R + 15, CITY_R + 200, r) * 4;
  const sea = smooth(coast - 150, coast + 340, r) * 48;
  return mtn + hills + rise - sea;
}

export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Griglia spaziale di AABB per collisioni e raycast
// ---------------------------------------------------------------------------

class BoxGrid {
  constructor(cell) {
    this.cell = cell;
    this.map = new Map();
    this.stamp = 0;
  }
  key(i, j) { return (i + 4096) * 8192 + (j + 4096); }
  list(i, j) { return this.map.get(this.key(i, j)); }
  add(b) {
    const c = this.cell;
    for (let i = Math.floor(b.minX / c); i <= Math.floor(b.maxX / c); i++) {
      for (let j = Math.floor(b.minZ / c); j <= Math.floor(b.maxZ / c); j++) {
        const k = this.key(i, j);
        let l = this.map.get(k);
        if (!l) this.map.set(k, (l = []));
        l.push(b);
      }
    }
  }
  each(minX, minZ, maxX, maxZ, fn) {
    const c = this.cell;
    const s = ++this.stamp;
    for (let i = Math.floor(minX / c); i <= Math.floor(maxX / c); i++) {
      for (let j = Math.floor(minZ / c); j <= Math.floor(maxZ / c); j++) {
        const l = this.map.get(this.key(i, j));
        if (!l) continue;
        for (const b of l) {
          if (b.stamp === s) continue;
          b.stamp = s;
          fn(b);
        }
      }
    }
  }
}

function rayBox(o, inv, b) {
  let t1 = (b.minX - o.x) * inv.x, t2 = (b.maxX - o.x) * inv.x;
  let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2);
  t1 = (b.minY - o.y) * inv.y; t2 = (b.maxY - o.y) * inv.y;
  tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
  t1 = (b.minZ - o.z) * inv.z; t2 = (b.maxZ - o.z) * inv.z;
  tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
  if (tmax < 0 || tmin > tmax) return -1;
  return tmin < 0 ? 0 : tmin;
}

// ---------------------------------------------------------------------------
// Texture procedurali (canvas)
// ---------------------------------------------------------------------------

function roadTexture(renderer) {
  const S = 1024, m = S / BLOCK;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#2b2d31';
  g.fillRect(0, 0, S, S);
  const rnd = mulberry32(3);
  for (let i = 0; i < 9000; i++) {
    const v = 36 + Math.floor(rnd() * 22);
    g.fillStyle = `rgb(${v},${v},${v + 3})`;
    g.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
  // marciapiede e piazza
  g.fillStyle = '#8b8d90';
  g.fillRect(10 * m, 10 * m, 70 * m, 70 * m);
  g.fillStyle = '#6a6d71';
  g.fillRect(13 * m, 13 * m, 64 * m, 64 * m);
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  g.lineWidth = 2;
  for (let k = 13; k <= 77; k += 4) {
    g.beginPath(); g.moveTo(k * m, 13 * m); g.lineTo(k * m, 77 * m); g.stroke();
    g.beginPath(); g.moveTo(13 * m, k * m); g.lineTo(77 * m, k * m); g.stroke();
  }
  // linee di mezzeria tratteggiate sui bordi della tessera (centro strada)
  g.fillStyle = '#d9d6c8';
  const dash = (horizontal) => {
    for (let k = 12; k < 78; k += 6) {
      if (horizontal) { g.fillRect(k * m, -0.2 * m, 3 * m, 0.4 * m); g.fillRect(k * m, S - 0.2 * m, 3 * m, 0.4 * m); }
      else { g.fillRect(-0.2 * m, k * m, 0.4 * m, 3 * m); g.fillRect(S - 0.2 * m, k * m, 0.4 * m, 3 * m); }
    }
  };
  dash(true); dash(false);
  // strisce pedonali vicino agli incroci
  g.fillStyle = '#cfcbbd';
  for (const [y0] of [[11], [75]]) {
    for (let x = 0.4; x < 10; x += 1.3) { g.fillRect(x * m, y0 * m, 0.7 * m, 4 * m); g.fillRect(S - (x + 0.7) * m, y0 * m, 0.7 * m, 4 * m); }
  }
  for (const [x0] of [[11], [75]]) {
    for (let y = 0.4; y < 10; y += 1.3) { g.fillRect(x0 * m, y * m, 4 * m, 0.7 * m); g.fillRect(x0 * m, S - (y + 0.7) * m, 4 * m, 0.7 * m); }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function waterNormalTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const img = g.createImageData(S, S);
  const h = new Float32Array(S * S);
  const waves = [];
  const rnd = mulberry32(11);
  for (let i = 0; i < 14; i++) {
    waves.push({ kx: Math.round(rnd() * 8 - 4) || 1, ky: Math.round(rnd() * 8 - 4) || 2, a: 0.4 + rnd(), p: rnd() * 6.28 });
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 0;
      for (const w of waves) v += w.a * Math.sin(((w.kx * x + w.ky * y) / S) * 6.283 + w.p) / Math.hypot(w.kx, w.ky);
      h[y * S + x] = v;
    }
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = h[y * S + ((x + 1) % S)] - h[y * S + ((x - 1 + S) % S)];
      const dy = h[((y + 1) % S) * S + x] - h[((y - 1 + S) % S) * S + x];
      const n = new THREE.Vector3(-dx * 2.2, -dy * 2.2, 1).normalize();
      const i = (y * S + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// ---------------------------------------------------------------------------
// Mondo
// ---------------------------------------------------------------------------

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _inv = new THREE.Vector3();

export class World {
  constructor(scene, renderer, assets) {
    this.scene = scene;
    this.renderer = renderer;
    this.grid = new BoxGrid(64);
    this.boxes = [];
    this.roofs = [];
    this.parks = [];
    this.spawn = new THREE.Vector3(0, 150, 0);
    this.time = 0;

    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(80.5), THREE.MathUtils.degToRad(-62));
    this._buildSky();
    this._buildLights();
    this._buildTerrain();
    this._buildWater();
    this._buildCity(assets.cityKit);
  }

  _buildSky() {
    const scene = this.scene;
    const setup = (sky, cap) => {
      sky.material.fragmentShader = sky.material.fragmentShader.replace(
        'gl_FragColor = vec4( texColor, 1.0 );',
        `float skyM = max( max( texColor.r, texColor.g ), texColor.b );
        gl_FragColor = vec4( texColor * ( ${cap.toFixed(2)} / max( ${cap.toFixed(2)}, skyM ) ), 1.0 );`);
      const u = sky.material.uniforms;
      u.turbidity.value = 3.2;
      u.rayleigh.value = 1.35;
      u.mieCoefficient.value = 0.0045;
      u.mieDirectionalG.value = 0.86;
      u.sunPosition.value.copy(this.sunDir);
      if (u.cloudCoverage) { u.cloudCoverage.value = 0.32; u.cloudDensity.value = 0.45; u.cloudElevation.value = 0.55; }
    };
    const sky = new Sky();
    sky.scale.setScalar(40000);
    setup(sky, 1.25);
    scene.add(sky);
    this.sky = sky;

    // mappa d'ambiente dal cielo per i riflessi metallici dell'armatura
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const sky2 = new Sky();
    sky2.scale.setScalar(900);
    setup(sky2, 1.6);
    if (sky2.material.uniforms.showSunDisc) sky2.material.uniforms.showSunDisc.value = 0;
    envScene.add(sky2);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x3a3632 }));
    ground.position.y = -40;
    envScene.add(ground);
    this.envMap = pmrem.fromScene(envScene, 0.02, 0.1, 1000).texture;
    scene.environment = this.envMap;
    scene.environmentIntensity = 0.85;
    pmrem.dispose();

    scene.fog = new THREE.FogExp2(0xb9a896, 0.00026);
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0xa9c2ee, 0x5b4a3a, 0.9);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffd0a0, 3.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -170; sc.right = 170; sc.top = 170; sc.bottom = -170;
    sc.near = 10; sc.far = 1600;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.6;
    this.scene.add(sun, sun.target);
    this.sun = sun;
  }

  updateSun(focus) {
    // la camera d'ombra segue il giocatore, agganciata alla griglia dei texel
    const texel = 340 / 2048;
    _p.set(Math.round(focus.x / texel) * texel, Math.round(focus.y / texel) * texel, Math.round(focus.z / texel) * texel);
    this.sun.target.position.copy(_p);
    this.sun.position.copy(_p).addScaledVector(this.sunDir, 800);
    this.sun.target.updateMatrixWorld();
  }

  _buildTerrain() {
    const SIZE = 7600, SEG = 300;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.hypot(x, z);
      pos.setY(i, r < CITY_R + 25 ? -2 : terrainHeight(x, z));
    }
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const sand = new THREE.Color().setRGB(0.74, 0.66, 0.5, THREE.SRGBColorSpace);
    const grass = new THREE.Color().setRGB(0.27, 0.38, 0.17, THREE.SRGBColorSpace);
    const grass2 = new THREE.Color().setRGB(0.36, 0.42, 0.2, THREE.SRGBColorSpace);
    const rock = new THREE.Color().setRGB(0.42, 0.39, 0.36, THREE.SRGBColorSpace);
    const snow = new THREE.Color().setRGB(0.93, 0.94, 0.97, THREE.SRGBColorSpace);
    const seabed = new THREE.Color().setRGB(0.36, 0.34, 0.27, THREE.SRGBColorSpace);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = fbm(x * 0.01, z * 0.01);
      c.copy(grass).lerp(grass2, n);
      const slope = 1 - nrm.getY(i);
      if (slope > 0.22) c.lerp(rock, smooth(0.22, 0.4, slope));
      if (y > 170) c.lerp(rock, smooth(170, 260, y));
      if (y > 300 + n * 60) c.lerp(snow, smooth(300, 360, y - n * 60) * (slope < 0.5 ? 1 : 0.4));
      if (y < 3.5 && Math.hypot(x, z) > CITY_R + 40) c.copy(sand);
      if (y < WATER_LEVEL - 2) c.copy(seabed);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // suolo urbano con strade
    const cg = new THREE.CircleGeometry(CITY_R + 28, 128).rotateX(-Math.PI / 2);
    const cp = cg.attributes.position, uv = cg.attributes.uv;
    for (let i = 0; i < cp.count; i++) uv.setXY(i, cp.getX(i) / BLOCK + 0.5, -cp.getZ(i) / BLOCK + 0.5);
    const city = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ map: roadTexture(this.renderer), roughness: 0.92, metalness: 0 }));
    city.receiveShadow = true;
    this.scene.add(city);
  }

  _buildWater() {
    const tex = waterNormalTexture();
    tex.repeat.set(900, 900);
    this.waterTex = tex;
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1a4a62, roughness: 0.2, metalness: 0.05, normalMap: tex, normalScale: new THREE.Vector2(0.5, 0.5),
      envMapIntensity: 0.95,
    });
    const water = new THREE.Mesh(new THREE.RingGeometry(CITY_R - 10, 30000, 96, 8).rotateX(-Math.PI / 2), mat);
    water.position.y = WATER_LEVEL;
    water.receiveShadow = true;
    this.scene.add(water);
  }

  // ---------------- città ----------------

  _readKit(kit) {
    const variants = {};
    kit.updateMatrixWorld(true);
    for (const root of kit.children) {
      const inv = root.matrixWorld.clone().invert();
      const v = { name: root.name, parts: [], cols: [], spawn: null, instances: [] };
      root.traverse((o) => {
        if (o === root) return;
        const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
        if (o.isMesh) {
          v.parts.push({ geometry: o.geometry, material: o.material, rel });
        } else if (o.name.startsWith('COL_')) {
          rel.decompose(_p, _q, _s);
          v.cols.push({ c: _p.clone(), h: new THREE.Vector3(Math.abs(_s.x), Math.abs(_s.y), Math.abs(_s.z)) });
        } else if (o.name === 'SPAWN') {
          v.spawn = new THREE.Vector3().setFromMatrixPosition(rel);
        }
      });
      variants[root.name] = v;
    }
    // materiali: finestre illuminate al tramonto, riflessi
    kit.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m.name === 'Glass') { m.emissiveIntensity = 0.7; m.envMapIntensity = 1.3; }
      if (m.name === 'Residential') { m.emissiveIntensity = 0.6; }
      if (m.name === 'Accent') m.emissiveIntensity = 0.95;
      if (m.name === 'AirLight') m.emissiveIntensity = 4;
    });
    return variants;
  }

  _place(v, x, z, rotK, colliders = true) {
    const rot = rotK * Math.PI / 2;
    const m = new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0, z);
    v.instances.push(m);
    let top = 0, topC = null;
    if (!colliders) return m;
    for (const col of v.cols) {
      _p.copy(col.c).applyMatrix4(m);
      const odd = rotK % 2 === 1;
      const hx = odd ? col.h.z : col.h.x, hz = odd ? col.h.x : col.h.z;
      const b = {
        minX: _p.x - hx, maxX: _p.x + hx, minY: _p.y - col.h.y, maxY: _p.y + col.h.y,
        minZ: _p.z - hz, maxZ: _p.z + hz, stamp: 0,
      };
      this.boxes.push(b);
      this.grid.add(b);
      if (b.maxY > top) { top = b.maxY; topC = b; }
    }
    if (topC && v.name !== 'HQ') {
      this.roofs.push(new THREE.Vector3((topC.minX + topC.maxX) / 2, top, (topC.minZ + topC.maxZ) / 2));
    }
    return m;
  }

  _buildCity(kit) {
    const V = this._readKit(kit);
    const rnd = mulberry32(2026);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const N = Math.ceil(CITY_R / BLOCK);
    const parkMats = [];
    for (let i = -N; i <= N; i++) {
      for (let j = -N; j <= N; j++) {
        const cx = i * BLOCK, cz = j * BLOCK;
        const r = Math.hypot(cx, cz);
        if (r + 52 > CITY_R) continue;
        if (i === 0 && j === 0) {
          const m = this._place(V.HQ, cx, cz, 0);
          if (V.HQ.spawn) this.spawn.copy(V.HQ.spawn).applyMatrix4(m);
          continue;
        }
        const roll = rnd();
        const rotK = Math.floor(rnd() * 4);
        let park = false;
        if (i === 0 && j === -1) park = true;
        else if (r < 420) {
          if (roll < 0.07) park = true;
          else this._place(V[pick(['Bldg_GlassC', 'Bldg_RoundB', 'Bldg_TwistA', 'Bldg_GlassB', 'Bldg_GlassC', 'Bldg_RoundA'])], cx, cz, rotK);
        } else if (r < 740) {
          if (roll < 0.14) park = true;
          else this._place(V[pick(['Bldg_GlassA', 'Bldg_GlassB', 'Bldg_RoundA', 'Bldg_OfficeA', 'Bldg_BlockB', 'Bldg_TwistA'])], cx, cz, rotK);
        } else {
          if (roll < 0.22) park = true;
          else if (roll < 0.6) {
            const k = rnd() < 0.5 ? 0 : 1;
            const off = 17;
            if (k === 0) { this._place(V.Bldg_BlockA, cx, cz - off, 0); this._place(V.Bldg_BlockA, cx, cz + off, 2); }
            else { this._place(V.Bldg_BlockA, cx - off, cz, 1); this._place(V.Bldg_BlockA, cx + off, cz, 3); }
          } else this._place(V[pick(['Bldg_BlockB', 'Bldg_OfficeA', 'Bldg_GlassA'])], cx, cz, rotK);
        }
        if (park) {
          parkMats.push(new THREE.Matrix4().setPosition(cx, 0.06, cz));
          this.parks.push(new THREE.Vector3(cx, 0, cz));
          const nt = 7 + Math.floor(rnd() * 8);
          for (let t = 0; t < nt; t++) {
            const tx = cx + (rnd() - 0.5) * 58, tz = cz + (rnd() - 0.5) * 58;
            const tm = this._place(V.Tree, tx, tz, Math.floor(rnd() * 4), false);
            const sc = 0.8 + rnd() * 0.6;
            tm.scale(_s.set(sc, sc, sc));
          }
        }
      }
    }
    // alberi lungo la costa
    for (let k = 0; k < 260; k++) {
      const a = rnd() * Math.PI * 2;
      const r = CITY_R + 60 + rnd() * 500;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = terrainHeight(x, z);
      if (h < 3 || h > 150) continue;
      const m = new THREE.Matrix4().makeRotationY(rnd() * 6.28).setPosition(x, h - 0.3, z);
      const sc = 0.9 + rnd() * 0.9;
      m.scale(_s.set(sc, sc, sc));
      V.Tree.instances.push(m);
    }

    // istanziazione: una InstancedMesh per ogni primitiva di ogni variante
    for (const v of Object.values(V)) {
      if (!v.instances.length) continue;
      for (const part of v.parts) {
        const im = new THREE.InstancedMesh(part.geometry, part.material, v.instances.length);
        v.instances.forEach((m, k) => im.setMatrixAt(k, _m.multiplyMatrices(m, part.rel)));
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = true;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        this.scene.add(im);
      }
    }
    // prato dei parchi
    if (parkMats.length) {
      const pg = new THREE.PlaneGeometry(66, 66).rotateX(-Math.PI / 2);
      const pm = new THREE.MeshStandardMaterial({ color: 0x3f6a2c, roughness: 1 });
      const im = new THREE.InstancedMesh(pg, pm, parkMats.length);
      parkMats.forEach((m, k) => im.setMatrixAt(k, m));
      im.receiveShadow = true;
      this.scene.add(im);
    }
    this.variants = V;
  }

  // ---------------- query fisiche ----------------

  floorAt(x, y, z) {
    let h = terrainHeight(x, z);
    let water = false;
    if (h < WATER_LEVEL) { h = WATER_LEVEL; water = true; }
    let roof = false;
    this.grid.each(x, z, x, z, (b) => {
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && b.maxY <= y + 1.2 && b.maxY > h) {
        h = b.maxY; roof = true;
      }
    });
    this.lastFloorWater = water && !roof;
    return h;
  }

  collideSphere(p, r, outN) {
    let hit = false;
    outN.set(0, 0, 0);
    this.grid.each(p.x - r, p.z - r, p.x + r, p.z + r, (b) => {
      if (p.y + r < b.minY || p.y - r > b.maxY) return;
      const qx = clamp(p.x, b.minX, b.maxX), qy = clamp(p.y, b.minY, b.maxY), qz = clamp(p.z, b.minZ, b.maxZ);
      let dx = p.x - qx, dy = p.y - qy, dz = p.z - qz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r) return;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        dx /= d; dy /= d; dz /= d;
        const push = r - d;
        p.x += dx * push; p.y += dy * push; p.z += dz * push;
        outN.x += dx; outN.y += dy; outN.z += dz;
      } else {
        const pen = [p.x - b.minX, b.maxX - p.x, p.y - b.minY, b.maxY - p.y, p.z - b.minZ, b.maxZ - p.z];
        let k = 0;
        for (let i = 1; i < 6; i++) if (pen[i] < pen[k]) k = i;
        const s = k % 2 === 0 ? -1 : 1;
        const amt = pen[k] + r;
        if (k < 2) { p.x += s * amt; outN.x += s; } else if (k < 4) { p.y += s * amt; outN.y += s; } else { p.z += s * amt; outN.z += s; }
      }
      hit = true;
    });
    if (hit) outN.normalize();
    return hit;
  }

  insideBuilding(p, margin = 0) {
    let inside = false;
    this.grid.each(p.x, p.z, p.x, p.z, (b) => {
      if (p.x > b.minX - margin && p.x < b.maxX + margin && p.z > b.minZ - margin && p.z < b.maxZ + margin &&
          p.y > b.minY - margin && p.y < b.maxY + margin) inside = true;
    });
    return inside;
  }

  /** Raggio contro edifici, terreno e mare. Restituisce la distanza (Infinity se nulla). */
  raycast(o, d, maxDist, out) {
    let best = maxDist;
    let bestBox = null;
    _inv.set(1 / (d.x || 1e-9), 1 / (d.y || 1e-9), 1 / (d.z || 1e-9));
    const c = this.grid.cell;
    let ix = Math.floor(o.x / c), iz = Math.floor(o.z / c);
    const sx = d.x > 0 ? 1 : -1, sz = d.z > 0 ? 1 : -1;
    let tMaxX = Math.abs(d.x) > 1e-9 ? ((ix + (sx > 0 ? 1 : 0)) * c - o.x) / d.x : Infinity;
    let tMaxZ = Math.abs(d.z) > 1e-9 ? ((iz + (sz > 0 ? 1 : 0)) * c - o.z) / d.z : Infinity;
    const tDX = Math.abs(d.x) > 1e-9 ? c / Math.abs(d.x) : Infinity;
    const tDZ = Math.abs(d.z) > 1e-9 ? c / Math.abs(d.z) : Infinity;
    const s = ++this.grid.stamp;
    let t = 0;
    for (let guard = 0; guard < 400 && t <= best; guard++) {
      const l = this.grid.list(ix, iz);
      if (l) {
        for (const b of l) {
          if (b.stamp === s) continue;
          b.stamp = s;
          const hT = rayBox(o, _inv, b);
          if (hT >= 0 && hT < best) { best = hT; bestBox = b; }
        }
      }
      if (tMaxX < tMaxZ) { t = tMaxX; tMaxX += tDX; ix += sx; } else { t = tMaxZ; tMaxZ += tDZ; iz += sz; }
    }
    let kind = bestBox ? 'box' : null;
    // terreno / mare: marcia lungo il raggio
    const step = Math.max(2, Math.min(12, best / 60));
    let prevT = 0;
    for (let tt = 0; tt <= best; tt += step) {
      const px = o.x + d.x * tt, py = o.y + d.y * tt, pz = o.z + d.z * tt;
      if (py > 640) { if (d.y >= 0) break; prevT = tt; continue; }
      const h = Math.max(terrainHeight(px, pz), WATER_LEVEL);
      if (py <= h) {
        // affinamento binario
        let a = prevT, bb = tt;
        for (let k = 0; k < 8; k++) {
          const mid = (a + bb) / 2;
          const my = o.y + d.y * mid;
          const mh = Math.max(terrainHeight(o.x + d.x * mid, o.z + d.z * mid), WATER_LEVEL);
          if (my <= mh) bb = mid; else a = mid;
        }
        if (bb < best) { best = bb; kind = 'ground'; }
        break;
      }
      prevT = tt;
    }
    if (!kind) return Infinity;
    if (out) {
      out.point.copy(d).multiplyScalar(best).add(o);
      if (kind === 'box') {
        const b = bestBox, p = out.point, e = 0.05;
        if (Math.abs(p.x - b.minX) < e) out.normal.set(-1, 0, 0);
        else if (Math.abs(p.x - b.maxX) < e) out.normal.set(1, 0, 0);
        else if (Math.abs(p.z - b.minZ) < e) out.normal.set(0, 0, -1);
        else if (Math.abs(p.z - b.maxZ) < e) out.normal.set(0, 0, 1);
        else if (Math.abs(p.y - b.maxY) < e) out.normal.set(0, 1, 0);
        else out.normal.set(0, -1, 0);
      } else {
        out.normal.set(0, 1, 0);
      }
      out.kind = kind;
    }
    return best;
  }

  update(dt) {
    this.time += dt;
    this.waterTex.offset.set(this.time * 0.004, this.time * 0.0025);
    const u = this.sky.material.uniforms;
    if (u.time) u.time.value = this.time;
  }
}
