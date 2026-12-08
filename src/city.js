// Pianta della città: fiume a S, anelli e viali radiali, quartieri, lotti
// allineati alle strade, ponti, moli del porto, alberi e lampioni.
// Solo dati (niente mesh): world.js li trasforma in geometria e collisori.
import * as THREE from 'three';

export const CITY_R = 1080;
export const RIVER_HALF = 30;
export const POND = { x: 470, z: -40, r: 60 };
export const PARK = { x: 455, z: -40, rx: 200, rz: 150 };
export const PLAZA_R = 58;

// linea mediana del fiume (x, z): entra da ovest, passa a sud del centro, esce a est
// (nasce nelle colline a ovest e sfocia nella baia a sud-est)
const RIVER_CTRL = [
  [-1420, 120], [-1180, 190], [-960, 270], [-740, 390], [-520, 470], [-260, 455], [-20, 390],
  [230, 450], [470, 520], [700, 470], [880, 580], [1000, 780], [1120, 1080], [1200, 1300],
];

// baia: il mare arriva al bordo sud della città (porto e lungomare)
export const BAY_TH = 75 * Math.PI / 180;
export const BAY_W = 52 * Math.PI / 180;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Fiume e campo di distanza dall'acqua (griglia 4 m precalcolata)
// ---------------------------------------------------------------------------

let RIVER = null;
export function riverPoints() {
  if (RIVER) return RIVER;
  const curve = new THREE.CatmullRomCurve3(RIVER_CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  RIVER = curve.getSpacedPoints(380).map((p) => [p.x, p.z]);
  return RIVER;
}

const SDF_CELL = 4, SDF_MIN = -1560, SDF_N = 780, SDF_FAR = 160;
let SDF = null;

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / L2, 0, 1) : 0;
  const qx = ax + dx * t - px, qz = az + dz * t - pz;
  return Math.sqrt(qx * qx + qz * qz);
}

function buildSdf() {
  SDF = new Float32Array(SDF_N * SDF_N).fill(SDF_FAR);
  const stamp = (x0, z0, x1, z1, fn) => {
    const i0 = Math.max(0, Math.floor((x0 - SDF_MIN) / SDF_CELL)), i1 = Math.min(SDF_N - 1, Math.ceil((x1 - SDF_MIN) / SDF_CELL));
    const j0 = Math.max(0, Math.floor((z0 - SDF_MIN) / SDF_CELL)), j1 = Math.min(SDF_N - 1, Math.ceil((z1 - SDF_MIN) / SDF_CELL));
    for (let j = j0; j <= j1; j++) {
      const z = SDF_MIN + j * SDF_CELL;
      for (let i = i0; i <= i1; i++) {
        const x = SDF_MIN + i * SDF_CELL;
        const d = fn(x, z);
        const k = j * SDF_N + i;
        if (d < SDF[k]) SDF[k] = d;
      }
    }
  };
  const R = riverPoints();
  const M = SDF_FAR + RIVER_HALF;
  for (let i = 0; i < R.length - 1; i++) {
    const [ax, az] = R[i], [bx, bz] = R[i + 1];
    stamp(Math.min(ax, bx) - M, Math.min(az, bz) - M, Math.max(ax, bx) + M, Math.max(az, bz) + M,
      (x, z) => segDist(x, z, ax, az, bx, bz) - RIVER_HALF);
  }
  const P = POND, PM = SDF_FAR + P.r;
  stamp(P.x - PM, P.z - PM, P.x + PM, P.z + PM, (x, z) => Math.hypot(x - P.x, z - P.z) - P.r);
}

/** Distanza con segno dal bordo dell'acqua interna (negativa = in acqua). */
export function waterDist(x, z) {
  if (!SDF) buildSdf();
  const fx = (x - SDF_MIN) / SDF_CELL, fz = (z - SDF_MIN) / SDF_CELL;
  if (fx < 0 || fz < 0 || fx >= SDF_N - 1 || fz >= SDF_N - 1) return SDF_FAR;
  const i = Math.floor(fx), j = Math.floor(fz);
  const tx = fx - i, tz = fz - j;
  const k = j * SDF_N + i;
  const a = SDF[k], b = SDF[k + 1], c = SDF[k + SDF_N], d = SDF[k + SDF_N + 1];
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

export function inPark(x, z, margin = 0) {
  const dx = (x - PARK.x) / (PARK.rx + margin), dz = (z - PARK.z) / (PARK.rz + margin);
  return dx * dx + dz * dz < 1;
}

/** Quartiere di un punto. */
export function district(x, z) {
  const r = Math.hypot(x, z);
  const th = Math.atan2(z, x) * 180 / Math.PI;
  if (r < 255) return 'downtown';
  if (inPark(x, z, 12)) return 'park';
  if (r > 720 && th > 46 && th < 122) return 'port';
  if (r > 600 && r < 1020 && th > -174 && th < -104) return 'old';
  if (r < 440) return 'business';
  if (r < 620) return 'midrise';
  return 'residential';
}

const PALETTE = {
  downtown: [['Bldg_GlassC', 3], ['Bldg_RoundB', 2], ['Bldg_TwistA', 2], ['Bldg_GlassB', 2]],
  business: [['Bldg_GlassA', 2], ['Bldg_GlassB', 2], ['Bldg_RoundA', 2], ['Bldg_TwistA', 1], ['Bldg_GlassC', 1], ['Bldg_OfficeA', 1]],
  midrise: [['Bldg_OfficeA', 3], ['Bldg_BlockB', 2], ['Bldg_GlassA', 2], ['Bldg_BlockA', 1], ['Bldg_RoundA', 1]],
  residential: [['Bldg_BlockA', 3], ['Bldg_BlockB', 2], ['Bldg_OfficeA', 1], ['Bldg_OldC', 1], ['Bldg_GlassA', 1]],
  old: [['Bldg_OldA', 3], ['Bldg_OldB', 3], ['Bldg_OldC', 2]],
  port: [['Bldg_Warehouse', 3], ['Containers', 2]],
};
const GAP = { downtown: 7, business: 9, midrise: 8, residential: 7, old: 1.5, port: 9 };

// ---------------------------------------------------------------------------
// Geometria 2D di supporto
// ---------------------------------------------------------------------------

function obbCorners(o, m = 0) {
  const c = Math.cos(o.rot), s = Math.sin(o.rot);
  const hx = o.hx + m, hz = o.hz + m;
  const out = [];
  for (const [ax, az] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const lx = ax * hx, lz = az * hz;
    out.push([o.x + lx * c + lz * s, o.z - lx * s + lz * c]);
  }
  return out;
}

function obbOverlap(a, b, m) {
  const ca = obbCorners(a, m), cb = obbCorners(b, 0);
  const axes = [];
  for (const o of [a, b]) {
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    axes.push([c, -s], [s, c]);
  }
  for (const [ax, az] of axes) {
    let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
    for (const [x, z] of ca) { const p = x * ax + z * az; if (p < amin) amin = p; if (p > amax) amax = p; }
    for (const [x, z] of cb) { const p = x * ax + z * az; if (p < bmin) bmin = p; if (p > bmax) bmax = p; }
    if (amax < bmin || bmax < amin) return false;
  }
  return true;
}

class Hash {
  constructor(cell) { this.cell = cell; this.map = new Map(); }
  key(i, j) { return (i + 2048) * 4096 + (j + 2048); }
  add(item, x0, z0, x1, z1) {
    const c = this.cell;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) {
      for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
        const k = this.key(i, j);
        let l = this.map.get(k);
        if (!l) this.map.set(k, (l = []));
        l.push(item);
      }
    }
  }
  at(x, z) { return this.map.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell))) || []; }
  around(x0, z0, x1, z1, fn) {
    const c = this.cell, seen = new Set();
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) {
      for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
        const l = this.map.get(this.key(i, j));
        if (!l) continue;
        for (const it of l) if (!seen.has(it)) { seen.add(it); if (fn(it) === false) return false; }
      }
    }
    return true;
  }
}

// polilinea con lunghezze cumulative
function poly(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1];
  const at = (s) => {
    s = clamp(s, 0, L);
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
    const seg = cum[hi] - cum[lo] || 1;
    const t = (s - cum[lo]) / seg;
    const [ax, az] = pts[lo], [bx, bz] = pts[hi];
    const dx = bx - ax, dz = bz - az, dl = Math.hypot(dx, dz) || 1;
    return { x: ax + dx * t, z: az + dz * t, tx: dx / dl, tz: dz / dl };
  };
  return { pts, cum, L, at };
}

// ---------------------------------------------------------------------------
// Generazione
// ---------------------------------------------------------------------------

/**
 * @param fp  impronte delle varianti { nome: { hx, hz } } (mezze dimensioni in pianta)
 */
export function buildLayout(fp) {
  const rnd = mulberry32(2027);
  const roads = [];
  const segHash = new Hash(64);

  const okRoadPoint = (x, z, kind) => {
    const r = Math.hypot(x, z);
    if (r > CITY_R - 10) return false;
    if (kind !== 'coast' && r < PLAZA_R + 4) return false;
    if (kind !== 'ring' && kind !== 'coast' && inPark(x, z, -8)) return false;
    if (inPark(x, z, -40)) return false;
    return true;
  };
  const addRoad = (pts, halfW, kind, closed = false) => {
    // spezza la polilinea dove esce dalla città, entra nel parco o nella piazza
    let run = [];
    const flush = () => {
      if (run.length > 2) {
        const p = poly(run);
        const road = { ...p, halfW, kind };
        roads.push(road);
        for (let i = 0; i < run.length - 1; i++) {
          const [ax, az] = run[i], [bx, bz] = run[i + 1];
          const m = halfW + 6;
          segHash.add({ ax, az, bx, bz, halfW, road }, Math.min(ax, bx) - m, Math.min(az, bz) - m, Math.max(ax, bx) + m, Math.max(az, bz) + m);
        }
      }
      run = [];
    };
    const list = closed ? [...pts, pts[0]] : pts;
    for (const p of list) {
      if (okRoadPoint(p[0], p[1], kind)) run.push(p); else flush();
    }
    flush();
  };
  const circle = (r, step = 9) => {
    const n = Math.ceil((Math.PI * 2 * r) / step);
    return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
  };
  const arc = (r, a0, a1, step = 9) => {
    const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / step));
    return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [Math.cos(a) * r, Math.sin(a) * r]; });
  };
  const line = (x0, z0, x1, z1, step = 10) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step));
    return Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n]);
  };
  const D = Math.PI / 180;

  // anelli: boulevard del centro, anello medio, lungomare; due anelli secondari
  addRoad(circle(262), 9, 'ring', true);
  addRoad(circle(625), 9, 'ring', true);
  addRoad(circle(CITY_R - 34), 7.5, 'coast', true);
  addRoad(circle(440), 6, 'street', true);
  addRoad(circle(835), 6, 'street', true);
  // viali radiali
  for (let k = 0; k < 12; k++) {
    const a = (15 + 30 * k) * D;
    addRoad(line(Math.cos(a) * 262, Math.sin(a) * 262, Math.cos(a) * (CITY_R - 34), Math.sin(a) * (CITY_R - 34)), 8, 'avenue');
  }
  // griglia del centro (taglia il cerchio del boulevard)
  for (const c of [-180, -90, 90, 180]) {
    const h = Math.sqrt(262 * 262 - c * c);
    addRoad(line(c, -h, c, h), 6, 'street');
    addRoad(line(-h, c, h, c), 6, 'street');
  }
  // città vecchia: vicoli ad arco e traverse
  addRoad(arc(730, -172 * D, -106 * D, 7), 4.5, 'alley');
  addRoad(arc(935, -172 * D, -106 * D, 7), 4.5, 'alley');
  for (const t of [-160, -146, -131, -118]) addRoad(line(Math.cos(t * D) * 628, Math.sin(t * D) * 628, Math.cos(t * D) * 1010, Math.sin(t * D) * 1010, 8), 4.5, 'alley');

  const roadDist = (x, z) => {
    let best = Infinity, road = null;
    for (const s of segHash.at(x, z)) {
      const d = segDist(x, z, s.ax, s.az, s.bx, s.bz) - s.halfW;
      if (d < best) { best = d; road = s; }
    }
    return { d: best, seg: road };
  };

  // ---- ponti: tratti di strada sopra l'acqua ----
  const bridges = [];
  for (const rd of roads) {
    let s0 = -1;
    for (let s = 0; s <= rd.L; s += 2) {
      const p = rd.at(s);
      const wet = waterDist(p.x, p.z) < 2;
      if (wet && s0 < 0) s0 = s;
      if ((!wet || s + 2 > rd.L) && s0 >= 0) {
        const a = Math.max(0, s0 - 6), b = Math.min(rd.L, s + 6);
        const m = rd.at((a + b) / 2);
        bridges.push({ x: m.x, z: m.z, rot: Math.atan2(-m.tz, m.tx), len: b - a, halfW: rd.halfW + 1.6 });
        s0 = -1;
      }
    }
  }

  // ---- moli del porto ----
  const piers = [];
  for (const a of [66, 80, 94, 108]) {
    const dx = Math.cos(a * D), dz = Math.sin(a * D);
    const r = CITY_R + 95;
    piers.push({ x: dx * r, z: dz * r, rot: Math.atan2(-dz, dx), hx: 82, hz: 17, dx, dz });
  }

  // ---- lotti edificabili ----
  const lots = [];
  const lotHash = new Hash(64);
  const lotOK = (o, district0, free = false) => {
    const cs = obbCorners(o, 0);
    const samples = [...cs, [o.x, o.z], ...cs.map((c, i) => [(c[0] + cs[(i + 1) % 4][0]) / 2, (c[1] + cs[(i + 1) % 4][1]) / 2])];
    for (const [x, z] of samples) {
      const r = Math.hypot(x, z);
      if (!free && r > CITY_R - 48) return false;
      if (r < PLAZA_R + 2) return false;
      if (waterDist(x, z) < 7) return false;
      if (roadDist(x, z).d < 2.5) return false;
      if (district0 !== 'park' && inPark(x, z, 4)) return false;
    }
    let ok = true;
    const R = Math.hypot(o.hx, o.hz) + 4;
    lotHash.around(o.x - R, o.z - R, o.x + R, o.z + R, (l) => {
      if (obbOverlap(o, l, 2.2)) { ok = false; return false; }
      return true;
    });
    return ok;
  };
  const addLot = (o) => {
    lots.push(o);
    const R = Math.hypot(o.hx, o.hz);
    lotHash.add(o, o.x - R, o.z - R, o.x + R, o.z + R);
  };
  const pickFor = (d) => {
    const pal = PALETTE[d];
    let tot = 0; for (const [, w] of pal) tot += w;
    let x = rnd() * tot;
    for (const [n, w] of pal) { x -= w; if (x <= 0) return n; }
    return pal[0][0];
  };

  // HQ al centro
  addLot({ name: 'HQ', x: 0, z: 0, rot: 0, hx: fp.HQ.hx, hz: fp.HQ.hz });

  // lotti lungo le strade: la facciata guarda la strada
  for (const rd of roads) {
    for (const side of [-1, 1]) {
      let s = 6 + rnd() * 6;
      while (s < rd.L - 6) {
        const p0 = rd.at(s);
        const d = district(p0.x + -p0.tz * side * 30, p0.z + p0.tx * side * 30);
        if (d === 'park') { s += 14; continue; }
        const name = pickFor(d);
        const f = fp[name];
        let along = f.hx, depth = f.hz, extra = 0;
        if (f.hz > f.hx * 1.15) { along = f.hz; depth = f.hx; extra = Math.PI / 2; }
        const sc = s + along;
        if (sc > rd.L - 4) break;
        const c = rd.at(sc);
        const nx = -c.tz * side, nz = c.tx * side;
        const off = rd.halfW + 3.5 + depth + (d === 'old' ? 0 : rnd() * 3);
        const jit = d === 'old' ? (rnd() - 0.5) * 0.12 : 0;
        const o = { name, x: c.x + nx * off, z: c.z + nz * off, rot: Math.atan2(-c.tz, c.tx) + extra + jit, hx: f.hx, hz: f.hz, district: d };
        if (lotOK(o, d)) { addLot(o); s = sc + along + GAP[d] * (0.7 + rnd() * 0.6); }
        else s += 7;
      }
    }
  }
  // riempimento dei cortili interni, allineato alla strada più vicina
  for (let x = -CITY_R; x <= CITY_R; x += 30) {
    for (let z = -CITY_R; z <= CITY_R; z += 30) {
      const px = x + (rnd() - 0.5) * 18, pz = z + (rnd() - 0.5) * 18;
      const d = district(px, pz);
      if (d === 'park') continue;
      if (Math.hypot(px, pz) > CITY_R - 60) continue;
      if (rnd() < ({ residential: 0.45, midrise: 0.3, business: 0.2, port: 0.05 }[d] ?? 0.15)) continue;
      const name = pickFor(d);
      const f = fp[name];
      let rot = 0;
      let best = Infinity;
      segHash.around(px - 90, pz - 90, px + 90, pz + 90, (sg) => {
        const dd = segDist(px, pz, sg.ax, sg.az, sg.bx, sg.bz);
        if (dd < best) { best = dd; rot = Math.atan2(-(sg.bz - sg.az), sg.bx - sg.ax); }
      });
      const o = { name, x: px, z: pz, rot: rot + (d === 'old' ? (rnd() - 0.5) * 0.15 : 0), hx: f.hx, hz: f.hz, district: d };
      if (lotOK(o, d)) addLot(o);
    }
  }
  // porto: gru e container sui moli
  for (const pr of piers) {
    const tx = pr.dx, tz = pr.dz, nx = -tz, nz = tx;
    for (let k = -2; k <= 2; k++) {
      const along = k * 28;
      for (const side of [-1, 1]) {
        const x = pr.x + tx * along + nx * side * 11, z = pr.z + tz * along + nz * side * 11;
        if (k % 2 === 0) {
          // gru sul bordo, braccio verso l'acqua
          lots.push({ name: 'Crane', x, z, rot: Math.atan2(-nx * side, -nz * side), hx: 8, hz: 6, district: 'port', free: true });
        } else {
          lots.push({ name: 'Containers', x: x - nx * side * 4, z: z - nz * side * 4, rot: pr.rot, hx: 6.2, hz: 4, district: 'port', free: true });
        }
      }
    }
  }

  // ---- alberi ----
  const trees = [];
  const treeOK = (x, z) => {
    if (waterDist(x, z) < 2.5) return false;
    if (roadDist(x, z).d < 0.8) return false;
    if (Math.hypot(x, z) > CITY_R + 20 || Math.hypot(x, z) < PLAZA_R) return false;
    let free = true;
    lotHash.around(x - 2, z - 2, x + 2, z + 2, (l) => {
      const c = Math.cos(l.rot), s = Math.sin(l.rot), dx = x - l.x, dz = z - l.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < l.hx + 2 && Math.abs(lz) < l.hz + 2) { free = false; return false; }
      return true;
    });
    return free;
  };
  const addTree = (x, z, sc = 0.85 + rnd() * 0.6) => { if (treeOK(x, z)) trees.push({ x, z, rot: rnd() * 6.28, sc }); };
  for (const rd of roads) {
    if (rd.halfW < 7.5) continue;
    for (let s = 8; s < rd.L - 8; s += 15) {
      const p = rd.at(s);
      for (const side of [-1, 1]) addTree(p.x - p.tz * side * (rd.halfW + 2.2), p.z + p.tx * side * (rd.halfW + 2.2), 0.8 + rnd() * 0.3);
    }
  }
  const R = riverPoints();
  for (let i = 1; i < R.length - 1; i++) {
    const [ax, az] = R[i - 1], [bx, bz] = R[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    const nx = -(bz - az) / L, nz = (bx - ax) / L;
    if (i % 2) continue;
    for (const side of [-1, 1]) addTree(R[i][0] + nx * side * (RIVER_HALF + 5), R[i][1] + nz * side * (RIVER_HALF + 5));
  }
  for (let k = 0; k < 520; k++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
    const x = PARK.x + Math.cos(a) * r * PARK.rx, z = PARK.z + Math.sin(a) * r * PARK.rz;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 8) continue;
    // viali del parco a croce
    if (Math.abs(z - PARK.z) < 5 || Math.abs(x - PARK.x) < 5) continue;
    addTree(x, z, 0.9 + rnd() * 0.8);
  }
  for (let a = 0; a < Math.PI * 2; a += 15 / (CITY_R - 14)) {
    if (rnd() < 0.25) continue;
    addTree(Math.cos(a) * (CITY_R - 15), Math.sin(a) * (CITY_R - 15), 0.8 + rnd() * 0.4);
  }

  // ---- lampioni lungo le strade principali ----
  const lamps = [];
  for (const rd of roads) {
    if (rd.halfW < 6) continue;
    let side = 1;
    for (let s = 10; s < rd.L - 10; s += 32) {
      const p = rd.at(s);
      side = -side;
      const off = rd.halfW + 0.8;
      const x = p.x - p.tz * side * off, z = p.z + p.tx * side * off;
      if (waterDist(x, z) < 3) continue;
      // il braccio del lampione (+Y in Blender -> -Z) punta verso la strada
      const wx = p.tz * side, wz = -p.tx * side;
      lamps.push({ x, z, rot: Math.atan2(-wx, -wz) });
    }
  }

  // ---- parchi e percorso della corsa (lungo il fiume, poi tra le torri) ----
  const parks = [
    new THREE.Vector3(PARK.x - 120, 0, PARK.z - 40), new THREE.Vector3(PARK.x + 110, 0, PARK.z + 60),
    new THREE.Vector3(PARK.x - 60, 0, PARK.z + 95), new THREE.Vector3(PARK.x + 40, 0, PARK.z - 110),
  ];
  const race = [];
  for (let i = 0; i < R.length; i += 20) {
    const [x, z] = R[i];
    if (Math.hypot(x, z) > CITY_R - 70) continue;
    race.push([x, 10 + 5 * Math.sin(i * 0.3), z]);
  }
  race.push([700, 45, 150], [560, 65, -250], [250, 80, -330], [-20, 100, -150], [0, 175, -60]);
  race.reverse();   // parte dalla torre, scende tra le torri e risale il fiume verso ovest

  return { roads, lots, trees, lamps, bridges, piers, parks, race, river: R };
}
