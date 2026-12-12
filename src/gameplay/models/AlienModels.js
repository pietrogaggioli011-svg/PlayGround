// Modelli procedurali (originali) degli invasori alieni.
// Le geometrie di ogni tipo vengono costruite una sola volta e unite per articolazione e materiale:
// ogni istanza crea solo le mesh (poche draw call) e i propri materiali (per lampi e dissolvenza).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HumanoidRig } from '../Rig.js';

export const ALIEN_GLOW = {
  grunt: [2.6, 1.0, 0.25],
  gunner: [0.5, 2.6, 1.3],
  brute: [2.8, 0.45, 0.25],
  drone: [1.5, 0.6, 2.8],
  warlord: [2.4, 0.55, 2.8],
};

export const BRUTE_DIMS = {
  hipsY: 1.5, spine: 0.2, chest: 0.36, neck: 0.5, head: 0.02, shoulderX: 0.56, shoulderY: 0.34,
  uArm: 0.5, fArm: 0.5, hipX: 0.22, thigh: 0.64, shin: 0.66,
};
export const WARLORD_DIMS = {
  hipsY: 1.5, spine: 0.22, chest: 0.38, neck: 0.52, head: 0.04, shoulderX: 0.6, shoulderY: 0.36,
  uArm: 0.52, fArm: 0.52, hipX: 0.24, thigh: 0.66, shin: 0.66,
};
export const GRUNT_DIMS = { hipsY: 0.98, shoulderX: 0.24, uArm: 0.32, fArm: 0.31, thigh: 0.45, shin: 0.47 };

const rb = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const cap = (r, l, seg = 8) => new THREE.CapsuleGeometry(r, l, 3, seg);
const sph = (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
const cone = (r, h, s = 6) => new THREE.ConeGeometry(r, h, s);
const cyl = (rt, rb2, h, s = 10) => new THREE.CylinderGeometry(rt, rb2, h, s);

// Raccoglie le parti e le unisce per (articolazione, materiale).
class PartList {
  constructor() { this.parts = []; }
  add(joint, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    this.parts.push({ joint, geo, mat, pos, rot, scale });
    return this;
  }
  bake() {
    const groups = new Map();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (const p of this.parts) {
      let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      m.compose(new THREE.Vector3(...p.pos), q.setFromEuler(new THREE.Euler(...p.rot)), new THREE.Vector3(...p.scale));
      g.applyMatrix4(m);
      const key = `${p.joint}|${p.mat}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(g);
    }
    const out = [];
    for (const [key, geos] of groups) {
      const [joint, mat] = key.split('|');
      const merged = mergeGeometries(geos);
      merged.computeBoundingSphere();
      out.push({ joint, mat, geo: merged });
      for (const g of geos) g.dispose();
    }
    return out;
  }
}

// ---------------------------------------------------------------- Predone (corpo a corpo)
function gruntParts() {
  const P = new PartList();
  P.add('hips', rb(0.3, 0.18, 0.2, 0.05), 'armor');
  P.add('spine', rb(0.24, 0.22, 0.17, 0.06), 'skin', [0, 0.1, 0]);
  P.add('chest', rb(0.44, 0.3, 0.27, 0.07), 'armor', [0, 0.13, 0]);
  P.add('chest', rb(0.3, 0.035, 0.02, 0.01), 'glow', [0, 0.17, 0.14]);
  for (let k = 0; k < 3; k++) P.add('chest', cone(0.04, 0.2, 5), 'trim', [0, 0.05 + k * 0.09, -0.17], [-1.9, 0, 0]);
  P.add('neck', cyl(0.05, 0.065, 0.12, 8), 'skin', [0, 0.02, 0]);
  P.add('head', sph(0.12, 14, 10), 'skin', [0, 0.1, -0.01], [0, 0, 0], [0.9, 1.15, 1.35]);
  P.add('head', rb(0.17, 0.03, 0.03, 0.01), 'glow', [0, 0.12, 0.14]);
  P.add('head', rb(0.2, 0.06, 0.16, 0.02), 'armor', [0, 0.17, 0.03]);
  for (const s of [-1, 1]) P.add('head', cone(0.035, 0.32, 5), 'trim', [s * 0.07, 0.2, -0.12], [-2.2, 0, s * 0.25]);
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    P.add(`uArm${side}`, sph(0.1, 10, 8), 'armor', [sx * 0.02, 0, 0], [0, 0, 0], [1.1, 0.9, 1.1]);
    P.add(`uArm${side}`, cone(0.03, 0.16, 5), 'trim', [sx * 0.08, 0.06, 0], [0, 0, -sx * 1.1]);
    P.add(`uArm${side}`, cap(0.055, 0.2), 'skin', [0, -0.16, 0]);
    P.add(`fArm${side}`, cap(0.05, 0.2), 'skin', [0, -0.14, 0]);
    P.add(`fArm${side}`, rb(0.12, 0.18, 0.12, 0.03), 'armor', [0, -0.16, 0]);
    P.add(`fArm${side}`, rb(0.018, 0.5, 0.07, 0.008), 'trim', [sx * 0.07, -0.33, 0.02]);
    P.add(`fArm${side}`, rb(0.02, 0.4, 0.012, 0.005), 'glow', [sx * 0.08, -0.33, 0.045]);
    P.add(`hand${side}`, rb(0.08, 0.09, 0.05, 0.015), 'skin', [0, -0.045, 0]);
    for (let c = -1; c <= 1; c++) P.add(`hand${side}`, cone(0.012, 0.09, 4), 'trim', [c * 0.025, -0.12, 0.01], [Math.PI, 0, 0]);
  }
  for (const side of ['L', 'R']) {
    P.add(`thigh${side}`, cap(0.075, 0.26), 'skin', [0, -0.22, 0]);
    P.add(`thigh${side}`, rb(0.13, 0.22, 0.06, 0.02), 'armor', [0, -0.2, 0.06]);
    P.add(`shin${side}`, cap(0.07, 0.3), 'armor', [0, -0.23, 0]);
    P.add(`shin${side}`, cone(0.035, 0.14, 5), 'trim', [0, -0.03, 0.08], [0.6, 0, 0]);
    P.add(`foot${side}`, rb(0.11, 0.08, 0.24, 0.03), 'armor', [0, -0.03, 0.05]);
  }
  return P;
}

// ---------------------------------------------------------------- Tiratore (cannone al braccio)
function gunnerParts() {
  const P = gruntParts();
  // via le lame del braccio destro: sostituite dal cannone (le parti si filtrano per nome)
  P.parts = P.parts.filter((p) => !(p.joint === 'fArmR' && (p.mat === 'trim' || p.mat === 'glow')) && !(p.joint === 'head' && p.mat === 'trim'));
  P.add('head', sph(0.135, 14, 10), 'armor', [0, 0.12, 0], [0, 0, 0], [1, 1.05, 1.1]);
  P.add('head', sph(0.04, 10, 8), 'glow', [0, 0.12, 0.14]);
  P.add('uArmL', rb(0.2, 0.08, 0.2, 0.03), 'armor', [0.04, 0.07, 0], [0, 0, 0.35]);
  P.add('chest', rb(0.3, 0.32, 0.14, 0.04), 'armor', [0, 0.14, -0.2]);
  for (const s of [-1, 1]) P.add('chest', cyl(0.045, 0.045, 0.26, 10), 'glow', [s * 0.09, 0.14, -0.29]);
  P.add('fArmR', cyl(0.085, 0.075, 0.42, 12), 'armor', [0, -0.3, 0]);
  P.add('fArmR', cyl(0.05, 0.05, 0.26, 10), 'trim', [0, -0.6, 0]);
  for (let k = 0; k < 3; k++) P.add('fArmR', new THREE.TorusGeometry(0.07, 0.014, 6, 14), 'glow', [0, -0.2 - k * 0.1, 0], [Math.PI / 2, 0, 0]);
  P.add('fArmR', cyl(0.035, 0.035, 0.02, 10), 'glow', [0, -0.735, 0]);
  return P;
}

// ---------------------------------------------------------------- Bruto (mini-boss corazzato)
function bruteParts() {
  const P = new PartList();
  P.add('hips', rb(0.62, 0.34, 0.44, 0.08), 'armor');
  P.add('spine', rb(0.56, 0.36, 0.42, 0.1), 'skin', [0, 0.14, 0]);
  P.add('chest', rb(1.05, 0.66, 0.68, 0.16), 'armor', [0, 0.26, 0.02]);
  P.add('chest', sph(0.13, 14, 10), 'glow', [0, 0.28, 0.33]);
  P.add('chest', new THREE.TorusGeometry(0.17, 0.035, 8, 20), 'trim', [0, 0.28, 0.34]);
  for (const s of [-1, 1]) {
    P.add('chest', rb(0.5, 0.26, 0.6, 0.08), 'armor', [s * 0.55, 0.52, 0], [0, 0, s * -0.35]);
    for (let k = 0; k < 3; k++) P.add('chest', cone(0.06, 0.28, 5), 'trim', [s * (0.5 + k * 0.1), 0.66, -0.12 + k * 0.1], [0, 0, s * -0.5]);
    P.add('chest', rb(0.1, 0.3, 0.05, 0.02), 'glow', [s * 0.24, 0.28, -0.35]);
  }
  P.add('neck', cyl(0.16, 0.22, 0.24, 10), 'skin', [0, -0.02, 0.06]);
  P.add('head', sph(0.2, 14, 10), 'skin', [0, 0.05, 0.12], [0, 0, 0], [1.1, 0.9, 1.15]);
  P.add('head', rb(0.3, 0.12, 0.26, 0.04), 'armor', [0, 0.12, 0.12]);
  P.add('head', rb(0.24, 0.035, 0.03, 0.01), 'glow', [0, 0.06, 0.34]);
  for (const s of [-1, 1]) P.add('head', cone(0.06, 0.34, 6), 'trim', [s * 0.17, 0.18, 0.05], [-0.5, 0, s * -0.9]);
  for (const side of ['L', 'R']) {
    P.add(`uArm${side}`, cap(0.17, 0.32, 10), 'skin', [0, -0.25, 0]);
    P.add(`uArm${side}`, rb(0.4, 0.3, 0.4, 0.08), 'armor', [0, -0.08, 0]);
    P.add(`fArm${side}`, cap(0.19, 0.3, 10), 'skin', [0, -0.22, 0]);
    P.add(`fArm${side}`, rb(0.44, 0.36, 0.44, 0.08), 'armor', [0, -0.3, 0]);
    P.add(`fArm${side}`, rb(0.04, 0.26, 0.04, 0.01), 'glow', [0, -0.3, 0.23]);
    P.add(`hand${side}`, rb(0.4, 0.36, 0.38, 0.1), 'armor', [0, -0.16, 0]);
    for (let c = -1; c <= 1; c++) P.add(`hand${side}`, cone(0.05, 0.16, 5), 'trim', [c * 0.12, -0.12, 0.22], [Math.PI / 2, 0, 0]);
  }
  for (const side of ['L', 'R']) {
    P.add(`thigh${side}`, cap(0.17, 0.42, 10), 'skin', [0, -0.3, 0]);
    P.add(`thigh${side}`, rb(0.34, 0.4, 0.14, 0.05), 'armor', [0, -0.28, 0.12]);
    P.add(`shin${side}`, cap(0.16, 0.44, 10), 'armor', [0, -0.32, 0]);
    P.add(`foot${side}`, rb(0.32, 0.16, 0.48, 0.06), 'armor', [0, -0.05, 0.08]);
  }
  return P;
}

// ---------------------------------------------------------------- Kragor, signore della guerra (boss)
// Silhouette leggibile da lontano: corona di corna, spallacci con punte, nucleo luminoso nel petto
// (punto debole), lama d'energia sul braccio destro e artiglio con sfera sul sinistro.
function warlordParts() {
  const P = new PartList();
  P.add('hips', rb(0.68, 0.32, 0.48, 0.08), 'armor');
  P.add('hips', rb(0.7, 0.06, 0.5, 0.02), 'trim', [0, 0.1, 0]);
  for (const z of [1, -1]) {
    P.add('hips', rb(0.4, 0.72, 0.06, 0.03), 'armor', [0, -0.4, z * 0.25], [z * 0.08, 0, 0]);
    P.add('hips', rb(0.06, 0.5, 0.07, 0.02), 'glow', [0, -0.36, z * 0.29], [z * 0.08, 0, 0]);
  }
  P.add('spine', rb(0.6, 0.38, 0.46, 0.1), 'skin', [0, 0.14, 0]);
  P.add('chest', rb(1.12, 0.72, 0.74, 0.16), 'armor', [0, 0.26, 0.02]);
  P.add('chest', sph(0.19, 16, 12), 'glow', [0, 0.27, 0.36]);
  P.add('chest', new THREE.TorusGeometry(0.24, 0.05, 8, 24), 'trim', [0, 0.27, 0.37]);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    P.add('chest', cone(0.045, 0.16, 4), 'trim', [Math.cos(a) * 0.31, 0.27 + Math.sin(a) * 0.31, 0.37], [Math.PI / 2, 0, 0]);
  }
  P.add('chest', cyl(0.3, 0.38, 0.16, 12), 'armor', [0, 0.62, 0.0]); // collare
  for (let k = 0; k < 3; k++) P.add('chest', cone(0.09, 0.6 - k * 0.1, 5), 'trim', [0, 0.5 - k * 0.2, -0.4], [-1.9, 0, 0]);
  for (const s of [-1, 1]) {
    P.add('chest', rb(0.6, 0.3, 0.72, 0.1), 'armor', [s * 0.6, 0.56, 0], [0, 0, s * -0.32]);
    P.add('chest', rb(0.62, 0.05, 0.74, 0.02), 'trim', [s * 0.6, 0.48, 0], [0, 0, s * -0.32]);
    for (let k = 0; k < 4; k++) P.add('chest', cone(0.07, 0.42 - k * 0.04, 5), 'trim', [s * (0.52 + k * 0.1), 0.74, -0.2 + k * 0.13], [0, 0, s * -0.45]);
    P.add('chest', rb(0.12, 0.34, 0.05, 0.02), 'glow', [s * 0.26, 0.24, -0.38]);
  }
  P.add('neck', cyl(0.17, 0.24, 0.26, 10), 'skin', [0, -0.02, 0.06]);
  P.add('head', sph(0.21, 16, 12), 'skin', [0, 0.06, 0.12], [0, 0, 0], [1.1, 0.95, 1.15]);
  P.add('head', rb(0.34, 0.14, 0.28, 0.05), 'armor', [0, 0.16, 0.1]);
  P.add('head', rb(0.3, 0.12, 0.2, 0.05), 'armor', [0, -0.08, 0.2]); // mascella corazzata
  for (const s of [-1, 1]) P.add('head', rb(0.09, 0.035, 0.03, 0.01), 'glow', [s * 0.08, 0.07, 0.35], [0, 0, s * -0.25]);
  // corona di corna
  for (let k = 0; k < 5; k++) {
    const a = (k - 2) * 0.42;
    P.add('head', cone(0.045, 0.32 + (k === 2 ? 0.12 : 0), 5), 'trim', [Math.sin(a) * 0.16, 0.3, 0.06 + Math.cos(a) * 0.05], [-0.25, 0, -a * 0.8]);
  }
  for (const s of [-1, 1]) {
    P.add('head', cone(0.08, 0.6, 6), 'armor', [s * 0.24, 0.24, 0.0], [-0.6, 0, s * -1.1]);
    P.add('head', cone(0.05, 0.36, 6), 'trim', [s * 0.48, 0.44, -0.18], [-1.2, 0, s * -0.4]);
  }
  for (const side of ['L', 'R']) {
    P.add(`uArm${side}`, cap(0.18, 0.32, 10), 'skin', [0, -0.26, 0]);
    P.add(`uArm${side}`, rb(0.42, 0.32, 0.42, 0.08), 'armor', [0, -0.08, 0]);
    P.add(`fArm${side}`, cap(0.19, 0.3, 10), 'skin', [0, -0.22, 0]);
    P.add(`fArm${side}`, rb(0.46, 0.38, 0.46, 0.08), 'armor', [0, -0.3, 0]);
    P.add(`fArm${side}`, rb(0.04, 0.28, 0.04, 0.01), 'glow', [0, -0.3, 0.24]);
    P.add(`hand${side}`, rb(0.4, 0.34, 0.38, 0.1), 'armor', [0, -0.16, 0]);
  }
  // braccio destro: lama d'energia montata sull'avambraccio (prosegue oltre il pugno)
  P.add('handR', rb(0.1, 1.9, 0.36, 0.03), 'armor', [0, -1.0, -0.02]);
  P.add('handR', rb(0.05, 1.95, 0.46, 0.02), 'glow', [0, -1.04, 0.06]);
  P.add('handR', cone(0.18, 0.5, 4), 'glow', [0, -2.2, 0.06], [Math.PI, Math.PI / 4, 0], [0.4, 1, 1.4]);
  // braccio sinistro: artiglio con sfera del vuoto
  for (let c = -1; c <= 1; c++) P.add('handL', cone(0.05, 0.26, 5), 'trim', [c * 0.12, -0.3, 0.16], [Math.PI * 0.85, 0, 0]);
  P.add('handL', sph(0.15, 14, 10), 'glow', [0, -0.26, 0.24]);
  for (const side of ['L', 'R']) {
    P.add(`thigh${side}`, cap(0.18, 0.44, 10), 'skin', [0, -0.32, 0]);
    P.add(`thigh${side}`, rb(0.36, 0.42, 0.14, 0.05), 'armor', [0, -0.3, 0.13]);
    P.add(`shin${side}`, cap(0.17, 0.44, 10), 'armor', [0, -0.32, 0]);
    P.add(`shin${side}`, cone(0.07, 0.3, 5), 'trim', [0, 0.02, 0.2], [Math.PI / 2 - 0.4, 0, 0]);
    P.add(`foot${side}`, rb(0.34, 0.16, 0.5, 0.06), 'armor', [0, -0.05, 0.08]);
  }
  return P;
}

// ---------------------------------------------------------------- Drone volante
function droneParts() {
  const P = new PartList();
  P.add('root', sph(0.55, 16, 12), 'armor', [0, 0, 0], [0, 0, 0], [1, 0.5, 1.3]);
  P.add('root', sph(0.36, 14, 10), 'skin', [0, 0.16, -0.1], [0, 0, 0], [1, 0.6, 1.1]);
  P.add('root', sph(0.15, 12, 10), 'glow', [0, 0, 0.62]);
  P.add('root', new THREE.TorusGeometry(0.78, 0.045, 6, 28), 'trim', [0, -0.02, 0], [Math.PI / 2, 0, 0]);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI;
    P.add('root', rb(0.05, 0.22, 0.5, 0.02), 'armor', [Math.sin(a) * 0.55, -0.05, Math.cos(a) * 0.55], [0, a, 0]);
  }
  P.add('root', cyl(0.18, 0.1, 0.12, 12), 'trim', [0, -0.3, 0]);
  P.add('root', new THREE.CircleGeometry(0.12, 12), 'glow', [0, -0.37, 0], [Math.PI / 2, 0, 0]);
  return P;
}

const BUILDERS = { grunt: gruntParts, gunner: gunnerParts, brute: bruteParts, drone: droneParts, warlord: warlordParts };
const SKIN = { brute: 0x4a2633, warlord: 0x2c1a33 };
const ARMOR = { brute: 0x2f2a2c, warlord: 0x1d1922 };
const CACHE = {};
const SHARED = {};

function shared() {
  if (!SHARED.trim) SHARED.trim = new THREE.MeshStandardMaterial({ color: 0x8c7146, metalness: 0.9, roughness: 0.32 });
  return SHARED;
}

// Crea un'istanza: { root, rig|null, mats, glowBase, joints }.
export function buildAlien(type) {
  if (!CACHE[type]) CACHE[type] = BUILDERS[type]().bake();
  const baked = CACHE[type];
  const glowBase = new THREE.Color(...ALIEN_GLOW[type]);
  const mats = {
    skin: new THREE.MeshStandardMaterial({ color: SKIN[type] ?? 0x3a2347, roughness: 0.62, metalness: 0.08 }),
    armor: new THREE.MeshStandardMaterial({ color: ARMOR[type] ?? 0x262a33, metalness: 0.78, roughness: 0.36 }),
    trim: shared().trim,
    glow: new THREE.MeshBasicMaterial({ color: glowBase.clone() }),
  };
  if (type === 'drone') {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    for (const b of baked) body.add(new THREE.Mesh(b.geo, mats[b.mat]));
    return { root, body, rig: null, mats, glowBase };
  }
  const rig = new HumanoidRig(type === 'brute' ? BRUTE_DIMS : type === 'warlord' ? WARLORD_DIMS : GRUNT_DIMS);
  for (const b of baked) rig.j[b.joint].add(new THREE.Mesh(b.geo, mats[b.mat]));
  if (type === 'warlord') {
    // il boss è un umanoide ingrandito: un gruppo intermedio scala tutto (bacino compreso) dai piedi
    const scaler = new THREE.Group();
    scaler.scale.setScalar(1.9);
    rig.root.remove(rig.body);
    scaler.add(rig.body);
    rig.root.add(scaler);
  }
  return { root: rig.root, body: rig.body, rig, mats, glowBase };
}

export function setAlienShadows(model, cast) {
  model.root.traverse((o) => { if (o.isMesh) { o.castShadow = cast && o.material !== model.mats.glow; o.receiveShadow = false; } });
}
