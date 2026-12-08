import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  CITY_R, RIVER_HALF, POND, PARK, PLAZA_R, BAY_TH, BAY_W, waterDist, buildLayout, mulberry32, district,
} from './city.js';

export { CITY_R, mulberry32 };
export const WATER_LEVEL = -1.5;
export const WORLD_R = 5200;
const RIVER_BED = -6;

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
  const base = 1760 + 150 * Math.sin(3 * th + 1.3) + 90 * Math.sin(5 * th + 0.4) + 50 * Math.sin(11 * th + 2.0);
  let d = Math.abs(th - BAY_TH) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  const bay = 1 - smooth(BAY_W * 0.45, BAY_W, d);
  return base + (CITY_R + 35 - base) * bay;
}

export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const wd = waterDist(x, z);
  if (r < CITY_R + 15) return wd < 0 ? RIVER_BED : 0;
  const th = Math.atan2(z, x);
  const coast = coastRadius(th);
  const inland = smooth(CITY_R + 15, CITY_R + 340, r) * (1 - smooth(coast - 320, coast - 60, r));
  const mask = 0.15 + 0.85 * Math.pow(Math.max(0, Math.cos(th + 2.0)), 1.4);
  const mtn = ridged(x * 0.0019 + 3.1, z * 0.0019 - 1.7) * 560 * mask * inland;
  const hills = fbm(x * 0.006, z * 0.006) * 20 * inland;
  const rise = smooth(CITY_R + 15, CITY_R + 200, r) * 4 * (1 - smooth(coast - 200, coast, r));
  const sea = smooth(coast - 150, coast + 340, r) * 48;
  const h = mtn + hills + rise - sea;
  // valle del fiume scavata nelle colline fino alla baia
  if (wd < 120) return Math.min(h, RIVER_BED + Math.max(0, wd) * 0.35);
  return h;
}

// ---------------------------------------------------------------------------
// Griglia spaziale di box orientati (ruotati attorno a Y) per collisioni e raycast
// ---------------------------------------------------------------------------

function makeBox(cx, cy, cz, hx, hy, hz, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const ex = Math.abs(c) * hx + Math.abs(s) * hz, ez = Math.abs(s) * hx + Math.abs(c) * hz;
  return {
    cx, cy, cz, hx, hy, hz, c, s,
    minX: cx - ex, maxX: cx + ex, minY: cy - hy, maxY: cy + hy, minZ: cz - ez, maxZ: cz + ez, stamp: 0,
  };
}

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

// raggio contro box orientato; restituisce t (o -1) e la normale locale in _ln
const _ln = new THREE.Vector3();
function rayObb(o, d, b) {
  const ox = o.x - b.cx, oz = o.z - b.cz;
  const lox = ox * b.c - oz * b.s, loz = ox * b.s + oz * b.c, loy = o.y - b.cy;
  const ldx = d.x * b.c - d.z * b.s, ldz = d.x * b.s + d.z * b.c, ldy = d.y;
  let tmin = -Infinity, tmax = Infinity, axis = 0, sign = 0;
  const slab = (oo, dd, h, ax) => {
    if (Math.abs(dd) < 1e-9) return oo >= -h && oo <= h;
    const inv = 1 / dd;
    let t1 = (-h - oo) * inv, t2 = (h - oo) * inv, sg = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; sg = 1; }
    if (t1 > tmin) { tmin = t1; axis = ax; sign = sg; }
    if (t2 < tmax) tmax = t2;
    return tmin <= tmax;
  };
  if (!slab(lox, ldx, b.hx, 0) || !slab(loy, ldy, b.hy, 1) || !slab(loz, ldz, b.hz, 2)) return -1;
  if (tmax < 0) return -1;
  _ln.set(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0);
  return tmin < 0 ? 0 : tmin;
}

// ---------------------------------------------------------------------------
// Texture procedurali (canvas)
// ---------------------------------------------------------------------------

function canvasTex(renderer, W, H, draw, srgb = true) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  draw(cv.getContext('2d'), W, H);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function noiseFill(g, W, H, base, spread, n, seed, size = 2) {
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  const rnd = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const v = spread[0] + Math.floor(rnd() * spread[1]);
    g.fillStyle = `rgb(${v},${v},${v + 3})`;
    g.fillRect(rnd() * W, rnd() * H, size, size);
  }
}

// asfalto: u lungo la strada (24 m), v trasversale (0..1)
function asphaltTexture(r) {
  return canvasTex(r, 512, 128, (g, W, H) => {
    noiseFill(g, W, H, '#2a2c30', [34, 24], 7000, 3);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, H * 0.18, W, H * 0.1); g.fillRect(0, H * 0.72, W, H * 0.1);
    g.fillStyle = '#d8d5c8';
    g.fillRect(0, H * 0.05, W, H * 0.022); g.fillRect(0, H * 0.928, W, H * 0.022);
    g.fillStyle = '#e2c97a';
    g.fillRect(0, H * 0.49, W * 0.5, H * 0.022);
    g.fillStyle = '#80817f';
    g.fillRect(0, 0, W, H * 0.025); g.fillRect(0, H * 0.975, W, H * 0.025);
  });
}

// porfido dei vicoli della città vecchia
function cobbleTexture(r) {
  return canvasTex(r, 256, 256, (g, W, H) => {
    g.fillStyle = '#3c3632'; g.fillRect(0, 0, W, H);
    const rnd = mulberry32(17);
    const s = 16;
    for (let y = 0; y < H; y += s) {
      for (let x = (y / s) % 2 ? s / 2 : 0; x < W + s; x += s) {
        const v = 88 + Math.floor(rnd() * 40);
        g.fillStyle = `rgb(${v},${v - 8},${v - 16})`;
        g.beginPath(); g.ellipse(x, y + s / 2, s * 0.44, s * 0.42, 0, 0, Math.PI * 2); g.fill();
      }
    }
  });
}

// lastre di pavimentazione (4 m), per marciapiedi e piazze
function pavingTexture(r) {
  return canvasTex(r, 512, 512, (g, W, H) => {
    noiseFill(g, W, H, '#77787a', [100, 30], 9000, 5);
    const rnd = mulberry32(6);
    const n = 4, s = W / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const v = rnd() * 0.1 - 0.05;
        g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
        g.fillRect(i * s, j * s, s, s);
      }
    }
    g.strokeStyle = 'rgba(30,30,32,0.55)';
    g.lineWidth = 3;
    for (let k = 0; k <= n; k++) {
      g.beginPath(); g.moveTo(k * s, 0); g.lineTo(k * s, H); g.stroke();
      g.beginPath(); g.moveTo(0, k * s); g.lineTo(W, k * s); g.stroke();
    }
  });
}

function grassTexture(r) {
  return canvasTex(r, 256, 256, (g, W, H) => {
    g.fillStyle = '#3d6528'; g.fillRect(0, 0, W, H);
    const rnd = mulberry32(8);
    for (let i = 0; i < 6000; i++) {
      const v = rnd();
      g.fillStyle = v < 0.5 ? `rgba(80,120,40,${0.25 + v * 0.3})` : `rgba(30,55,20,${(v - 0.5) * 0.6})`;
      g.fillRect(rnd() * W, rnd() * H, 2, 3);
    }
  });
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
    setup(sky, 1.12);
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
      // sotto la città il terreno resta nascosto dal suolo urbano (e fa da letto del fiume)
      let y;
      if (r < CITY_R - 5) y = RIVER_BED;
      else if (r < CITY_R + 30) y = Math.min(terrainHeight(x, z), -0.4);
      else y = terrainHeight(x, z);
      pos.setY(i, y);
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
      if (y < 3.5 && Math.hypot(x, z) > Math.max(CITY_R + 40, coastRadius(Math.atan2(z, x)) - 260)) c.copy(sand);
      if (y < WATER_LEVEL - 2) c.copy(seabed);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  _buildWater() {
    const tex = waterNormalTexture();
    tex.repeat.set(900, 900);
    this.waterTex = tex;
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1a4a62, roughness: 0.2, metalness: 0.05, normalMap: tex, normalScale: new THREE.Vector2(0.5, 0.5),
      envMapIntensity: 0.95,
    });
    // un unico piano: mare, fiume e laghetto (il suolo urbano lo copre altrove)
    const water = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), mat);
    water.position.y = WATER_LEVEL;
    water.receiveShadow = true;
    water.renderOrder = 3;   // dopo il suolo: i frammenti nascosti vengono scartati subito
    this.scene.add(water);
  }

  // ---------------- città ----------------

  _readKit(kit) {
    const variants = {};
    kit.updateMatrixWorld(true);
    for (const root of kit.children) {
      const inv = root.matrixWorld.clone().invert();
      const v = { name: root.name, parts: [], cols: [], spawn: null, fp: { hx: 1, hz: 1 } };
      root.traverse((o) => {
        if (o === root) return;
        const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
        if (o.isMesh) {
          v.parts.push({ geometry: o.geometry, material: o.material, rel });
        } else if (o.name.startsWith('COL_')) {
          rel.decompose(_p, _q, _s);
          const yaw = 2 * Math.atan2(_q.y, _q.w);
          v.cols.push({ c: _p.clone(), h: new THREE.Vector3(Math.abs(_s.x), Math.abs(_s.y), Math.abs(_s.z)), yaw });
        } else if (o.name === 'SPAWN') {
          v.spawn = new THREE.Vector3().setFromMatrixPosition(rel);
        }
      });
      let hx = 1, hz = 1;
      for (const col of v.cols) {
        const ca = Math.abs(Math.cos(col.yaw)), sa = Math.abs(Math.sin(col.yaw));
        hx = Math.max(hx, Math.abs(col.c.x) + ca * col.h.x + sa * col.h.z);
        hz = Math.max(hz, Math.abs(col.c.z) + sa * col.h.x + ca * col.h.z);
      }
      v.fp = { hx, hz };
      variants[root.name] = v;
    }
    // materiali: finestre illuminate al tramonto, riflessi
    kit.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m.name === 'Glass') { m.emissiveIntensity = 0.7; m.envMapIntensity = 1.3; }
      if (m.name === 'Residential') m.emissiveIntensity = 0.6;
      if (m.name === 'OldFacade') m.emissiveIntensity = 0.5;
      if (m.name === 'Accent') m.emissiveIntensity = 0.95;
      if (m.name === 'AirLight') m.emissiveIntensity = 4;
      if (m.name === 'Lamp') m.emissiveIntensity = 5;
    });
    return variants;
  }

  _addBox(b) {
    this.boxes.push(b);
    this.grid.add(b);
    return b;
  }

  _buildCity(kit) {
    const V = this._readKit(kit);
    const fp = {};
    for (const [k, v] of Object.entries(V)) fp[k] = v.fp;
    const L = buildLayout(fp);
    this.layout = L;
    const r = this.renderer;
    const tex = {
      paving: pavingTexture(r), asphalt: asphaltTexture(r), cobble: cobbleTexture(r), grass: grassTexture(r),
    };
    const mats = {
      ground: groundMaterial(r),
      stone: new THREE.MeshStandardMaterial({ map: tex.paving, color: 0x9d968a, roughness: 0.88 }),
      concrete: new THREE.MeshStandardMaterial({ map: tex.paving, color: 0x8c8b88, roughness: 0.85,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
      rail: new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.5, metalness: 0.7 }),
    };
    // superfici disegnate sopra il suolo senza scrivere la profondità: niente sfarfallio agli incroci
    const decal = (opts, order) => {
      const m = new THREE.MeshStandardMaterial({
        roughness: 0.9, ...opts, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 * order, depthWrite: false,
      });
      return m;
    };
    mats.road = decal({ map: tex.asphalt, roughness: 0.82 }, 2);
    mats.alley = decal({ map: tex.cobble, roughness: 0.9 }, 2);
    mats.grass = decal({ map: tex.grass, roughness: 1 }, 1);
    mats.path = decal({ color: 0xb9a888, roughness: 1 }, 2);
    mats.plaza = decal({ map: tex.paving, color: 0xe2d9c8, roughness: 0.6, envMapIntensity: 0.6 }, 1);
    mats.inlay = decal({ color: 0x3a3f47, roughness: 0.35, metalness: 0.4 }, 2);
    this.cityMats = mats;

    const blocked = this._blockers(L);
    this._buildGround(L, mats);
    this._buildQuays(L, mats, blocked);
    this._buildRoads(L, mats);
    this._buildParkAndPlaza(L, mats);
    this._buildBridges(L, mats);
    this._buildPiers(L, mats);
    this._buildBuildings(L, V);

    // percorso della corsa: alzato dove attraversa un edificio
    this.racePath = L.race.map(([x, y, z]) => {
      const p = new THREE.Vector3(x, y, z);
      for (let k = 0; k < 40 && this.insideBuilding(p, 10); k++) p.y += 6;
      p.y = Math.max(p.y, this.floorAt(x, 1e4, z) + 12);
      return [p.x, p.y, p.z];
    });
    this.variants = V;
  }

  // zone dove i parapetti del lungofiume vanno interrotti (ponti e moli)
  _blockers(L) {
    const list = [];
    for (const b of L.bridges) list.push({ x: b.x, z: b.z, c: Math.cos(b.rot), s: Math.sin(b.rot), hx: b.len / 2 + 1, hz: b.halfW + 0.5 });
    for (const p of L.piers) list.push({ x: p.x, z: p.z, c: Math.cos(p.rot), s: Math.sin(p.rot), hx: p.hx + 2, hz: p.hz + 0.5 });
    return (x, z) => {
      for (const o of list) {
        const dx = x - o.x, dz = z - o.z;
        if (Math.abs(dx * o.c - dz * o.s) < o.hx && Math.abs(dx * o.s + dz * o.c) < o.hz) return true;
      }
      return false;
    };
  }

  _banks(L) {
    const R = L.river;
    const bank = (side) => R.map((p, i) => {
      const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      return [p[0] - (dz / l) * side * RIVER_HALF, p[1] + (dx / l) * side * RIVER_HALF];
    });
    return { north: bank(-1), south: bank(1) };
  }

  _buildGround(L, mats) {
    const Rc = CITY_R + 28, TAU = Math.PI * 2;
    const inside = (p) => Math.hypot(p[0], p[1]) < Rc;
    const cross = (a, b) => {
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const A = dx * dx + dz * dz, B = 2 * (a[0] * dx + a[1] * dz), C = a[0] * a[0] + a[1] * a[1] - Rc * Rc;
      const t = (-B + Math.sqrt(Math.max(0, B * B - 4 * A * C))) / (2 * A);
      return [a[0] + dx * t, a[1] + dz * t];
    };
    const clip = (pts) => {
      const i0 = pts.findIndex(inside);
      let i1 = i0;
      while (i1 + 1 < pts.length && inside(pts[i1 + 1])) i1++;
      const out = pts.slice(i0, i1 + 1);
      if (i0 > 0) out.unshift(cross(pts[i0], pts[i0 - 1]));
      if (i1 < pts.length - 1) out.push(cross(pts[i1], pts[i1 + 1]));
      return out;
    };
    const norm = (a) => ((a % TAU) + TAU) % TAU;
    const arc = (a0, a1, through) => {
      const ccw = norm(a1 - a0);
      const span = norm(through - a0) < ccw ? ccw : -(TAU - ccw);
      const n = Math.max(2, Math.ceil((Math.abs(span) * Rc) / 8));
      const out = [];
      for (let i = 1; i < n; i++) { const a = a0 + (span * i) / n; out.push([Math.cos(a) * Rc, Math.sin(a) * Rc]); }
      return out;
    };
    const { north, south } = this._banks(L);
    this.bankLines = { north: clip(north), south: clip(south) };
    const make = (bank, through, hole) => {
      const a = bank[0], b = bank[bank.length - 1];
      const ring = [...bank, ...arc(Math.atan2(b[1], b[0]), Math.atan2(a[1], a[0]), through)];
      const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
      if (hole) {
        const h = new THREE.Path();
        h.absarc(hole.x, -hole.z, hole.r, 0, TAU, false);
        shape.holes.push(h);
      }
      return new THREE.ShapeGeometry(shape, 64);
    };
    const geo = mergeGeometries([
      make(this.bankLines.north, -Math.PI / 2, POND),
      make(this.bankLines.south, Math.PI / 2, null),
    ]).rotateX(-Math.PI / 2);
    const gp = geo.attributes.position, guv = geo.attributes.uv;
    for (let i = 0; i < gp.count; i++) guv.setXY(i, (gp.getX(i) + GROUND_R) / (GROUND_R * 2), 1 - (gp.getZ(i) + GROUND_R) / (GROUND_R * 2));
    const mesh = new THREE.Mesh(geo, mats.ground);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  _buildQuays(L, mats, blocked) {
    const geos = [];
    // profilo trasversale: (distanza verso terra, quota); muro dell'argine con parapetto
    const quay = [[0, -6], [0, 0.75], [0.5, 0.75], [0.5, 0]];
    const wall = [[0, -6], [0, 0]];
    const run = (pts, landDir, profile, closed = false) => {
      let cur = [];
      const flush = () => { if (cur.length > 1) geos.push(extrude(cur, profile, closed && cur.length === pts.length)); cur = []; };
      for (let i = 0; i < pts.length; i++) {
        const [x, z] = pts[i];
        if (blocked(x, z)) { flush(); continue; }
        const [lx, lz] = landDir(i);
        cur.push({ x, z, lx, lz });
      }
      flush();
    };
    const dirFrom = (pts, sign) => (i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      return [(-dz / l) * sign, (dx / l) * sign];
    };
    // argini: la terra è dalla parte opposta al fiume
    run(this.bankLines.north, dirFrom(this.bankLines.north, -1), quay);
    run(this.bankLines.south, dirFrom(this.bankLines.south, 1), quay);
    // laghetto
    const pond = [];
    for (let k = 0; k <= 72; k++) { const a = (k / 72) * Math.PI * 2; pond.push([POND.x + Math.cos(a) * POND.r, POND.z + Math.sin(a) * POND.r]); }
    run(pond, (i) => { const a = (i / 72) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; }, quay, true);
    // bordo della città: muro sul mare (parapetto solo dove fuori c'è acqua)
    const Rc = CITY_R + 28, N = 900;
    const ring = [], sea = [];
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI * 2, x = Math.cos(a) * Rc, z = Math.sin(a) * Rc;
      ring.push([x, z]);
      sea.push(waterDist(x, z) > 1 && terrainHeight(Math.cos(a) * (Rc + 14), Math.sin(a) * (Rc + 14)) < WATER_LEVEL);
    }
    const seg = (from, to, profile) => {
      const pts = ring.slice(from, to + 1);
      run(pts, (i) => { const [x, z] = pts[i]; return [-x / Rc, -z / Rc]; }, profile);
    };
    let start = 0;
    const kindAt = (k) => (waterDist(ring[k][0], ring[k][1]) < 1 ? 0 : sea[k] ? 2 : 1);
    for (let k = 1; k <= N; k++) {
      if (k === N || kindAt(k) !== kindAt(start)) {
        const kd = kindAt(start);
        if (kd > 0) seg(start, k, kd === 2 ? quay : wall);
        start = k;
      }
    }
    const geo = mergeGeometries(geos);
    const mesh = new THREE.Mesh(geo, mats.stone);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.scene.add(mesh);
  }

  _buildRoads(L, mats) {
    const asphalt = [], cobble = [];
    for (const rd of L.roads) {
      (rd.kind === 'alley' ? cobble : asphalt).push(ribbon(rd.pts, rd.cum, rd.halfW, 0.02, 24));
    }
    for (const [list, mat] of [[asphalt, mats.road], [cobble, mats.alley]]) {
      if (!list.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.receiveShadow = true;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
    }
  }

  _buildParkAndPlaza(L, mats) {
    // prato del parco con il buco del laghetto
    const shape = new THREE.Shape();
    shape.absellipse(PARK.x, -PARK.z, PARK.rx, PARK.rz, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(POND.x, -POND.z, POND.r + 0.3, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const g = new THREE.ShapeGeometry(shape, 96).rotateX(-Math.PI / 2);
    worldUV(g, 10);
    const grass = new THREE.Mesh(g, mats.grass);
    grass.receiveShadow = true;
    grass.renderOrder = 1;
    this.scene.add(grass);
    // viali del parco: croce e anello attorno al laghetto
    const paths = [];
    const add = (pts) => {
      let cur = [];
      const flush = () => {
        if (cur.length > 1) {
          const cum = [0];
          for (let i = 1; i < cur.length; i++) cum.push(cum[i - 1] + Math.hypot(cur[i][0] - cur[i - 1][0], cur[i][1] - cur[i - 1][1]));
          paths.push(ribbon(cur, cum, 2.6, 0.02, 8));
        }
        cur = [];
      };
      for (const p of pts) {
        const dx = (p[0] - PARK.x) / PARK.rx, dz = (p[1] - PARK.z) / PARK.rz;
        if (Math.hypot(p[0] - POND.x, p[1] - POND.z) < POND.r + 4 || dx * dx + dz * dz > 1) flush(); else cur.push(p);
      }
      flush();
    };
    const line = (x0, z0, x1, z1) => Array.from({ length: 61 }, (_, i) => [x0 + ((x1 - x0) * i) / 60, z0 + ((z1 - z0) * i) / 60]);
    add(line(PARK.x - PARK.rx, PARK.z, PARK.x + PARK.rx, PARK.z));
    add(line(PARK.x, PARK.z - PARK.rz, PARK.x, PARK.z + PARK.rz));
    add(Array.from({ length: 97 }, (_, i) => { const a = (i / 96) * Math.PI * 2; return [POND.x + Math.cos(a) * (POND.r + 9), POND.z + Math.sin(a) * (POND.r + 9)]; }));
    const pm = new THREE.Mesh(mergeGeometries(paths), mats.path);
    pm.receiveShadow = true;
    pm.renderOrder = 2;
    this.scene.add(pm);

    // piazza attorno alla torre, con un anello scuro intarsiato
    const pg = new THREE.CircleGeometry(PLAZA_R, 96).rotateX(-Math.PI / 2);
    worldUV(pg, 8);
    const plaza = new THREE.Mesh(pg, mats.plaza);
    plaza.receiveShadow = true;
    plaza.renderOrder = 1;
    const inlay = new THREE.Mesh(new THREE.RingGeometry(PLAZA_R - 4, PLAZA_R - 2.6, 128).rotateX(-Math.PI / 2), mats.inlay);
    inlay.renderOrder = 2;
    inlay.receiveShadow = true;
    this.scene.add(plaza, inlay);
  }

  _buildBridges(L, mats) {
    const deck = [], rails = [];
    for (const b of L.bridges) {
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const hx = b.len / 2, hz = b.halfW;
      deck.push(boxGeo(b.x, -0.7, b.z, hx, 0.7, hz, b.rot));
      // fascia laterale e ringhiere
      for (const side of [-1, 1]) {
        const ox = s * side * (hz - 0.2), oz = c * side * (hz - 0.2);
        rails.push(boxGeo(b.x + ox, 0.55, b.z + oz, hx, 0.55, 0.12, b.rot));
        deck.push(boxGeo(b.x + s * side * hz, -1.0, b.z + c * side * hz, hx, 0.45, 0.25, b.rot));
      }
      // piloni nell'acqua
      const n = Math.max(1, Math.round(b.len / 26));
      for (let k = 1; k < n; k++) {
        const t = -hx + (b.len * k) / n;
        const px = b.x + t * c, pz = b.z - t * s;
        if (waterDist(px, pz) > -2) continue;
        deck.push(boxGeo(px, -5, pz, 1.4, 4.3, hz * 0.8, b.rot));
      }
      this._addBox(makeBox(b.x, -0.7, b.z, hx, 0.7, hz, b.rot));
    }
    if (!deck.length) return;
    const dm = new THREE.Mesh(mergeGeometries(deck), mats.concrete);
    const rm = new THREE.Mesh(mergeGeometries(rails), mats.rail);
    for (const m of [dm, rm]) { m.castShadow = true; m.receiveShadow = true; this.scene.add(m); }
  }

  _buildPiers(L, mats) {
    const geos = [];
    for (const p of L.piers) {
      geos.push(boxGeo(p.x, -3.5, p.z, p.hx, 3.5, p.hz, p.rot));
      this._addBox(makeBox(p.x, -3.5, p.z, p.hx, 3.5, p.hz, p.rot));
      // bitte d'ormeggio lungo i bordi
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      for (let k = -3; k <= 3; k++) {
        for (const side of [-1, 1]) {
          const lx = k * 22, lz = side * (p.hz - 1);
          geos.push(boxGeo(p.x + lx * c + lz * s, 0.4, p.z - lx * s + lz * c, 0.35, 0.4, 0.35, p.rot));
        }
      }
    }
    const mesh = new THREE.Mesh(mergeGeometries(geos), this.cityMats.concrete);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  _buildBuildings(L, V) {
    const placements = [];
    const place = (v, m) => { placements.push({ v, m }); return m; };
    for (const lot of L.lots) {
      const v = V[lot.name];
      if (!v) continue;
      const m = place(v, new THREE.Matrix4().makeRotationY(lot.rot).setPosition(lot.x, 0, lot.z));
      if (lot.name === 'HQ' && v.spawn) this.spawn.copy(v.spawn).applyMatrix4(m);
      let top = null;
      for (const col of v.cols) {
        _p.copy(col.c).applyMatrix4(m);
        const b = this._addBox(makeBox(_p.x, _p.y, _p.z, col.h.x, col.h.y, col.h.z, lot.rot + col.yaw));
        if (!top || b.maxY > top.maxY) top = b;
      }
      if (top && !NO_ROOF.has(lot.name)) this.roofs.push(new THREE.Vector3(top.cx, top.maxY, top.cz));
    }
    for (const t of L.trees) {
      const m = new THREE.Matrix4().makeRotationY(t.rot).scale(_s.setScalar(t.sc)).setPosition(t.x, 0, t.z);
      place(V.Tree, m);
    }
    for (const l of L.lamps) place(V.Lamp, new THREE.Matrix4().makeRotationY(l.rot).setPosition(l.x, 0, l.z));
    // boschi sulle colline attorno
    const rnd = mulberry32(77);
    for (let k = 0; k < 900; k++) {
      const a = rnd() * Math.PI * 2;
      const rr = CITY_R + 50 + rnd() * 700;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const h = terrainHeight(x, z);
      if (h < 3 || h > 150) continue;
      const sc = 0.9 + rnd() * 0.9;
      place(V.Tree, new THREE.Matrix4().makeRotationY(rnd() * 6.28).scale(_s.setScalar(sc)).setPosition(x, h - 0.3, z));
    }
    this.parks = L.parks;

    // una BatchedMesh per materiale: poche chiamate di disegno e culling per singola istanza
    const groups = new Map();
    for (const { v, m } of placements) {
      for (const part of v.parts) {
        let g = groups.get(part.material);
        if (!g) groups.set(part.material, (g = { geos: new Map(), items: [] }));
        if (!g.geos.has(part.geometry)) g.geos.set(part.geometry, cleanGeo(part.geometry));
        g.items.push({ geo: part.geometry, m: new THREE.Matrix4().multiplyMatrices(m, part.rel) });
      }
    }
    this.batches = [];
    for (const [mat, g] of groups) {
      let nv = 0, ni = 0;
      for (const geo of g.geos.values()) { nv += geo.attributes.position.count; ni += geo.index.count; }
      const bm = new THREE.BatchedMesh(g.items.length, nv, ni, mat);
      const ids = new Map();
      for (const [src, geo] of g.geos) ids.set(src, bm.addGeometry(geo));
      for (const it of g.items) bm.setMatrixAt(bm.addInstance(ids.get(it.geo)), it.m);
      bm.castShadow = mat.name !== 'Lamp' && mat.name !== 'AirLight';
      bm.receiveShadow = true;
      bm.name = 'city_' + mat.name;
      this.scene.add(bm);
      this.batches.push(bm);
    }
    this.instanceCount = placements.length;
  }

  // ---------------- query fisiche ----------------

  floorAt(x, y, z) {
    let h = terrainHeight(x, z);
    let water = false;
    if (h < WATER_LEVEL) { h = WATER_LEVEL; water = true; }
    let roof = false;
    this.grid.each(x, z, x, z, (b) => {
      if (b.maxY > y + 1.2 || b.maxY <= h) return;
      const dx = x - b.cx, dz = z - b.cz;
      if (Math.abs(dx * b.c - dz * b.s) <= b.hx && Math.abs(dx * b.s + dz * b.c) <= b.hz) { h = b.maxY; roof = true; }
    });
    this.lastFloorWater = water && !roof;
    return h;
  }

  collideSphere(p, r, outN) {
    let hit = false;
    outN.set(0, 0, 0);
    this.grid.each(p.x - r, p.z - r, p.x + r, p.z + r, (b) => {
      if (p.y + r < b.minY || p.y - r > b.maxY) return;
      const dx = p.x - b.cx, dz = p.z - b.cz;
      const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c, ly = p.y - b.cy;
      const ex = lx - clamp(lx, -b.hx, b.hx), ey = ly - clamp(ly, -b.hy, b.hy), ez = lz - clamp(lz, -b.hz, b.hz);
      const d2 = ex * ex + ey * ey + ez * ez;
      if (d2 >= r * r) return;
      let nlx = 0, nly = 0, nlz = 0, push;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        nlx = ex / d; nly = ey / d; nlz = ez / d;
        push = r - d;
      } else {
        const px = b.hx - Math.abs(lx), py = b.hy - Math.abs(ly), pz = b.hz - Math.abs(lz);
        if (px <= py && px <= pz) { nlx = lx < 0 ? -1 : 1; push = px + r; }
        else if (py <= pz) { nly = ly < 0 ? -1 : 1; push = py + r; }
        else { nlz = lz < 0 ? -1 : 1; push = pz + r; }
      }
      const nx = nlx * b.c + nlz * b.s, nz = -nlx * b.s + nlz * b.c;
      p.x += nx * push; p.y += nly * push; p.z += nz * push;
      outN.x += nx; outN.y += nly; outN.z += nz;
      hit = true;
    });
    if (hit) outN.normalize();
    return hit;
  }

  insideBuilding(p, margin = 0) {
    let inside = false;
    this.grid.each(p.x - margin, p.z - margin, p.x + margin, p.z + margin, (b) => {
      if (inside || p.y < b.minY - margin || p.y > b.maxY + margin) return;
      const dx = p.x - b.cx, dz = p.z - b.cz;
      if (Math.abs(dx * b.c - dz * b.s) < b.hx + margin && Math.abs(dx * b.s + dz * b.c) < b.hz + margin) inside = true;
    });
    return inside;
  }

  /** Raggio contro edifici, terreno e mare. Restituisce la distanza (Infinity se nulla). */
  raycast(o, d, maxDist, out) {
    let best = maxDist;
    let bestBox = null;
    const bestN = _inv;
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
          const hT = rayObb(o, d, b);
          if (hT >= 0 && hT < best) {
            best = hT; bestBox = b;
            bestN.set(_ln.x * b.c + _ln.z * b.s, _ln.y, -_ln.x * b.s + _ln.z * b.c);
          }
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
      if (kind === 'box') out.normal.copy(bestN);
      else out.normal.set(0, 1, 0);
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

// ---------------------------------------------------------------------------
// Suolo urbano: mappa dei quartieri (colori, verde, lungofiume) + dettaglio
// ---------------------------------------------------------------------------

const GROUND_R = CITY_R + 28;

function cityMapTexture(renderer) {
  const N = 1024, cell = (GROUND_R * 2) / N;
  const COL = {
    downtown: [190, 184, 174], business: [172, 169, 163], midrise: [166, 162, 155], residential: [168, 160, 147],
    old: [181, 160, 132], port: [146, 143, 137], park: [82, 112, 50],
  };
  const GRASS = [86, 118, 52], GRASS2 = [104, 128, 60], PROM = [176, 166, 150];
  return canvasTex(renderer, N, N, (g) => {
    const img = g.createImageData(N, N);
    const d = img.data;
    const rnd = mulberry32(31);
    for (let j = 0; j < N; j++) {
      const z = -GROUND_R + (j + 0.5) * cell;
      for (let i = 0; i < N; i++) {
        const x = -GROUND_R + (i + 0.5) * cell;
        const r = Math.hypot(x, z);
        if (r > GROUND_R + 8) continue;
        const dist = district(x, z);
        let c = COL[dist];
        const n = fbm(x * 0.012 + 7, z * 0.012 - 3);
        const wd = waterDist(x, z);
        if (dist === 'residential' && n > 0.56) c = n > 0.62 ? GRASS2 : GRASS;
        else if (dist === 'midrise' && n > 0.64) c = GRASS;
        if (wd > -1 && wd < 4) c = PROM;
        else if (wd >= 4 && wd < 18 && dist !== 'port' && dist !== 'downtown') c = n > 0.45 ? GRASS2 : GRASS;
        else if (r > CITY_R - 26 && dist !== 'port') c = n > 0.5 ? GRASS2 : GRASS;
        const k = (j * N + i) * 4, v = (rnd() - 0.5) * 10 + (n - 0.5) * 22;
        d[k] = c[0] + v; d[k + 1] = c[1] + v; d[k + 2] = c[2] + v; d[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
}

// dettaglio in scala di grigi centrato su 0.5 (lastre e macchie), lineare
function detailTexture(renderer) {
  return canvasTex(renderer, 512, 512, (g, W, H) => {
    noiseFill(g, W, H, '#808080', [110, 36], 14000, 41, 2);
    const s = W / 4;
    g.strokeStyle = 'rgba(40,40,40,0.5)';
    g.lineWidth = 3;
    for (let k = 0; k <= 4; k++) {
      g.beginPath(); g.moveTo(k * s, 0); g.lineTo(k * s, H); g.stroke();
      g.beginPath(); g.moveTo(0, k * s); g.lineTo(W, k * s); g.stroke();
    }
  }, false);
}

function groundMaterial(renderer) {
  const map = cityMapTexture(renderer);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const detail = detailTexture(renderer);
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.92 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: detail };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCityXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCityXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCityXZ;\nuniform sampler2D uDetail;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dt = texture2D( uDetail, vCityXZ / 16.0 ).r * 0.6 + texture2D( uDetail, vCityXZ / 97.0 + 0.37 ).r * 0.4;
        diffuseColor.rgb *= dt * 2.0;`);
  };
  mat.customProgramCacheKey = () => 'cityGround';
  return mat;
}

// ---------------------------------------------------------------------------
// Utilità geometriche
// ---------------------------------------------------------------------------

const NO_ROOF = new Set(['HQ', 'Crane', 'Containers', 'Lamp', 'Tree']);

// UV planari in coordinate mondo (x, z) / scala
function worldUV(geo, scale) {
  const p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / scale; uv[i * 2 + 1] = p.getZ(i) / scale; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// solo position/normal/uv e indice: attributi coerenti per BatchedMesh
function cleanGeo(src) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position);
  g.setAttribute('normal', src.attributes.normal);
  g.setAttribute('uv', src.attributes.uv || new THREE.BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
  if (src.index) g.setIndex(src.index);
  else g.setIndex(Array.from({ length: src.attributes.position.count }, (_, i) => i));
  return g;
}

// nastro piatto lungo una polilinea (strade, viali): u lungo il percorso, v trasversale
function ribbon(pts, cum, halfW, y, uLen) {
  const n = pts.length;
  const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4), nor = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    const [x, z] = pts[i];
    pos.set([x + nx * halfW, y, z + nz * halfW, x - nx * halfW, y, z - nz * halfW], i * 6);
    nor.set([0, 1, 0, 0, 1, 0], i * 6);
    uv.set([cum[i] / uLen, 1, cum[i] / uLen, 0], i * 4);
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return fixUp(g);
}

function fixUp(g) {
  const p = g.attributes.position, idx = g.index.array;
  if (idx.length < 3) return g;
  const a = idx[0], b = idx[1], c = idx[2];
  const ux = p.getX(b) - p.getX(a), uz = p.getZ(b) - p.getZ(a);
  const vx = p.getX(c) - p.getX(a), vz = p.getZ(c) - p.getZ(a);
  // y della normale = uz*vx - ux*vz
  if (uz * vx - ux * vz < 0) {
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  return g;
}

// estrusione di un profilo (d verso terra, y) lungo una polilinea di punti {x, z, lx, lz}
function extrude(pts, profile, closed) {
  const pos = [], uv = [], idx = [];
  const n = pts.length;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  for (let s = 0; s < profile.length - 1; s++) {
    const [d0, y0] = profile[s], [d1, y1] = profile[s + 1];
    const base = pos.length / 3;
    const vlen = Math.hypot(d1 - d0, y1 - y0);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      pos.push(p.x + p.lx * d0, y0, p.z + p.lz * d0, p.x + p.lx * d1, y1, p.z + p.lz * d1);
      uv.push(cum[i] / 6, 0, cum[i] / 6, vlen / 6);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  orientOutward(g, pts);
  g.computeVertexNormals();
  return g;
}

// le facce del profilo guardano verso l'esterno (acqua, alto): con terra = (-Tz, Tx) l'ordine è già giusto
function orientOutward(g, pts) {
  const idx = g.index.array;
  if (pts.length < 2) return;
  const tx = pts[1].x - pts[0].x, tz = pts[1].z - pts[0].z;
  if (pts[0].lx * -tz + pts[0].lz * tx < 0) {
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
}

// box orientato con UV planari per faccia
function boxGeo(cx, cy, cz, hx, hy, hz, rot) {
  const g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
  g.rotateY(rot).translate(cx, cy, cz);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, x / 8, z / 8);
    else {
      const along = Math.abs(n.getX(i) * c - n.getZ(i) * s) > 0.5 ? x * s + z * c : x * c - z * s;
      uv.setXY(i, along / 8, y / 8);
    }
  }
  return g;
}
