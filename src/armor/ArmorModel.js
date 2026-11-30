// Armatura procedurale "Mk-VII": modello articolato (rig a giunti), materiali PBR con clearcoat,
// maschera apribile, flap dorsali, lanciamissili sulle spalle, reattore ARC e propulsori su mani e piedi.
// Le parti statiche di ogni giunto vengono unite per materiale (poche draw call).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Thruster } from './Thruster.js';
import { POSES } from './Poses.js';
import { dampFactor, clamp } from '../core/MathUtil.js';

export const SCHEMES = {
  classic: { name: 'Mk-VII Classica', primary: 0x7d0b11, secondary: 0xc99a3a, dark: 0x2a2d33, glow: 0xbff0ff },
  crimson: { name: 'Cremisi Notte', primary: 0x5a060c, secondary: 0x2b2b2f, dark: 0x16171a, glow: 0xff6a5a },
  stealth: { name: 'Ombra', primary: 0x17191d, secondary: 0x6c737d, dark: 0x0d0e10, glow: 0x8fd4ff },
  arctic: { name: 'Artica', primary: 0xd9dee4, secondary: 0x2f6fb5, dark: 0x3a4048, glow: 0x9be8ff },
  gilded: { name: 'Oro Imperiale', primary: 0xc9952f, secondary: 0x1d1e22, dark: 0x2a2620, glow: 0xffe3a0 },
  sentinel: { name: 'Sentinella', primary: 0x3a4148, secondary: 0xa8b0b8, dark: 0x1e2226, glow: 0x7dffb0 },
};

function reactorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 4, 128, 128, 128);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.35, '#d8f6ff'); grd.addColorStop(0.7, '#6fc8ff'); grd.addColorStop(1, '#1b4f7a');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(20,60,90,0.85)'; g.lineWidth = 5;
  for (const r of [40, 78, 112]) { g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.stroke(); }
  g.lineWidth = 7;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    g.beginPath(); g.moveTo(128 + Math.cos(a) * 80, 128 + Math.sin(a) * 80); g.lineTo(128 + Math.cos(a) * 110, 128 + Math.sin(a) * 110); g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath(); g.moveTo(128, 92); g.lineTo(160, 150); g.lineTo(96, 150); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Normal map procedurale con pannellature sottili per dare dettaglio meccanico al metallo.
function panelNormalMap() {
  const s = 512;
  const c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, s, s);
  const line = (x0, y0, x1, y1) => {
    g.strokeStyle = 'rgb(100,100,255)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = 'rgb(156,156,255)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + 2, y0 + 2); g.lineTo(x1 + 2, y1 + 2); g.stroke();
  };
  for (let i = 0; i < 9; i++) line(0, 30 + i * 58, s, 30 + i * 58 + (i % 2 ? 10 : -6));
  for (let i = 0; i < 6; i++) { const x = 40 + i * 85; line(x, 0, x + 12, s); }
  // Rivetti.
  for (let i = 0; i < 80; i++) {
    const x = Math.random() * s, y = Math.random() * s;
    const grd = g.createRadialGradient(x - 1, y - 1, 0, x, y, 4);
    grd.addColorStop(0, 'rgb(160,160,255)'); grd.addColorStop(1, 'rgb(110,110,255)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

const lathe = (profile, segs = 28) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs);
// Profilo affusolato per un arto, dalla radice (y=0) verso -len.
function limbProfile(len, radii) {
  const pts = [[0.0001, 0.012]];
  radii.forEach((r, i) => pts.push([r, -len * (i / (radii.length - 1))]));
  pts.push([0.0001, -len - 0.012]);
  return pts;
}

// Placca curva che segue il profilo dell'arto (porzione di superficie di rotazione).
function limbPlate(len, radii, f0, f1, phiC, phiL, grow = 1.07, segs = 14) {
  const rAt = (f) => {
    const x = f * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(x)), t = x - i;
    return radii[i] * (1 - t) + radii[i + 1] * t;
  };
  const pts = [];
  for (let k = 0; k <= 8; k++) {
    const f = f0 + (f1 - f0) * (k / 8);
    const edge = k === 0 || k === 8 ? 0.97 : 1;
    pts.push(new THREE.Vector2(rAt(f) * grow * edge, -len * f));
  }
  pts.reverse();
  return new THREE.LatheGeometry(pts, segs, phiC - phiL / 2, phiL);
}

export class ArmorModel {
  constructor(schemeId = 'classic') {
    this.root = new THREE.Group();
    this.root.name = 'armor';
    this.body = new THREE.Group();          // scala globale della figura
    this.body.scale.setScalar(1.1);
    this.root.add(this.body);
    this.joints = {};
    this.buckets = new Map();
    this.faceOpen = 0; this.faceTarget = 0;
    this.flapOpen = 0; this.flapTarget = 0;
    this.podOpen = 0; this.podTarget = 0;
    this.eyePower = 1; this.eyeTarget = 1;
    this.reactorPower = 1;
    this.pose = 'idle';
    this.poseRate = 6;
    this.aimWeight = { L: 0, R: 0 };
    this.aimTarget = { L: 0, R: 0 };
    this.aimDir = { L: new THREE.Vector3(0, 0, 1), R: new THREE.Vector3(0, 0, 1) };
    this.lookDir = null;
    this.breath = 0;
    this.flash = 0;
    this._q = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._v = new THREE.Vector3();

    this._makeMaterials();
    this._build();
    this.setScheme(schemeId);
  }

  _makeMaterials() {
    const normalMap = panelNormalMap();
    this.mats = {
      primary: new THREE.MeshPhysicalMaterial({ color: 0x7d0b11, metalness: 0.78, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, normalMap, normalScale: new THREE.Vector2(0.35, 0.35) }),
      secondary: new THREE.MeshPhysicalMaterial({ color: 0xc99a3a, metalness: 1, roughness: 0.27, clearcoat: 0.6, clearcoatRoughness: 0.15, normalMap, normalScale: new THREE.Vector2(0.25, 0.25) }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.85, roughness: 0.42 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xc8ced6, metalness: 1, roughness: 0.15 }),
    };
    this.glowColor = new THREE.Color(0xbff0ff);
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.reactorMat = new THREE.MeshBasicMaterial({ map: reactorTexture(), color: 0xffffff });
    this.palmMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.soleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.ventMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  }

  setScheme(id) {
    const s = SCHEMES[id] || SCHEMES.classic;
    this.schemeId = SCHEMES[id] ? id : 'classic';
    this.mats.primary.color.set(s.primary);
    this.mats.secondary.color.set(s.secondary);
    this.mats.dark.color.set(s.dark);
    this.glowColor.set(s.glow);
    for (const t of this.thrusters) t.setColor(this.glowColor);
    this.reactorLight.color.copy(this.glowColor);
  }

  // ---------- costruzione ----------
  _joint(name, parent, x = 0, y = 0, z = 0) {
    const j = new THREE.Group();
    j.name = name;
    j.position.set(x, y, z);
    (parent ? this.joints[parent] : this.body).add(j);
    this.joints[name] = j;
    j.userData.rest = new THREE.Quaternion();
    return j;
  }
  // Aggiunge una geometria (già trasformata localmente) al "secchio" giunto+materiale.
  _part(joint, mat, geo, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
    g.applyMatrix4(m);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const key = joint + '|' + mat;
    if (!this.buckets.has(key)) this.buckets.set(key, []);
    this.buckets.get(key).push(g);
  }
  _glow(joint, mat, geo, opts = {}) {
    const m = new THREE.Mesh(geo, mat);
    const { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = opts;
    m.position.set(...p); m.rotation.set(...r); m.scale.set(...s);
    this.joints[joint].add(m);
    return m;
  }
  _flush() {
    for (const [key, geos] of this.buckets) {
      const [joint, mat] = key.split('|');
      const merged = mergeGeometries(geos, false);
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, this.mats[mat]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.joints[joint].add(mesh);
    }
    this.buckets.clear();
  }

  _build() {
    const P = 'primary', S = 'secondary', D = 'dark', C = 'chrome';
    const rb = (w, h, d, r = 0.012) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
    const sph = (r, ws = 24, hs = 16, ...rest) => new THREE.SphereGeometry(r, ws, hs, ...rest);
    const cyl = (rt, rb_, h, s = 20) => new THREE.CylinderGeometry(rt, rb_, h, s);
    const tor = (r, t) => new THREE.TorusGeometry(r, t, 8, 32);

    // ----- Rig -----
    this._joint('pelvis', null, 0, 0, 0);
    this._joint('spine', 'pelvis', 0, 0.1, 0);
    this._joint('chest', 'spine', 0, 0.2, 0);
    this._joint('neck', 'chest', 0, 0.36, 0);
    this._joint('head', 'neck', 0, 0.07, 0);
    this._joint('face', 'head', 0, 0.21, 0.015);
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      this._joint('shoulder' + side, 'chest', 0.25 * sx, 0.28, 0);
      this._joint('elbow' + side, 'shoulder' + side, 0, -0.3, 0);
      this._joint('wrist' + side, 'elbow' + side, 0, -0.27, 0);
      this._joint('pod' + side, 'shoulder' + side, 0, 0.0, -0.02);
      this._joint('flap' + side, 'chest', 0.075 * sx, 0.31, -0.135);
      this._joint('hip' + side, 'pelvis', 0.1 * sx, -0.06, 0);
      this._joint('knee' + side, 'hip' + side, 0, -0.44, 0);
      this._joint('ankle' + side, 'knee' + side, 0, -0.43, 0);
    }

    // ----- Bacino -----
    this._part('pelvis', P, lathe([[0.0001, -0.13], [0.07, -0.125], [0.13, -0.09], [0.158, -0.02], [0.155, 0.05], [0.0001, 0.07]]), { s: [1, 1, 0.72] });
    this._part('pelvis', D, cyl(0.15, 0.152, 0.05, 28), { p: [0, 0.07, 0], s: [1, 1, 0.74] });
    this._part('pelvis', S, rb(0.11, 0.13, 0.05, 0.02), { p: [0, -0.07, 0.1], r: [0.25, 0, 0] });
    for (const sx of [1, -1]) {
      this._part('pelvis', P, rb(0.035, 0.13, 0.13, 0.015), { p: [0.155 * sx, -0.02, 0], r: [0, 0, 0.12 * sx] });
      this._part('pelvis', S, rb(0.012, 0.06, 0.07, 0.005), { p: [0.174 * sx, -0.01, 0], r: [0, 0, 0.12 * sx] });
    }
    // ----- Addome -----
    this._part('spine', D, cyl(0.12, 0.125, 0.22, 24), { p: [0, 0.08, 0], s: [1, 1, 0.68] });
    for (let row = 0; row < 3; row++) for (const sx of [1, -1]) {
      this._part('spine', row === 2 ? P : S, rb(0.068, 0.052, 0.034, 0.016), { p: [0.037 * sx, 0.012 + row * 0.058, 0.08], r: [-0.08, 0, 0] });
    }
    this._part('spine', D, rb(0.006, 0.16, 0.03, 0.002), { p: [0, 0.07, 0.083] });
    for (const sx of [1, -1]) this._part('spine', P, rb(0.045, 0.19, 0.13, 0.02), { p: [0.11 * sx, 0.07, -0.005], r: [0, 0, -0.1 * sx] });
    this._part('spine', P, rb(0.16, 0.2, 0.05, 0.02), { p: [0, 0.08, -0.075] });

    // ----- Torace -----
    this._part('chest', P, lathe([[0.0001, -0.03], [0.125, -0.02], [0.15, 0.06], [0.19, 0.15], [0.205, 0.22], [0.19, 0.29], [0.14, 0.335], [0.075, 0.36], [0.0001, 0.362]], 32), { s: [1, 1, 0.62] });
    for (const sx of [1, -1]) {
      this._part('chest', P, sph(0.112, 28, 18), { p: [0.085 * sx, 0.2, 0.068], s: [1, 0.72, 0.4] });
      this._part('chest', S, sph(0.114, 28, 18, Math.PI / 2 - 0.55 * sx - 0.25, 0.5, 1.05, 0.5), { p: [0.085 * sx, 0.2, 0.068], s: [1, 0.72, 0.42] });
      this._part('chest', S, rb(0.13, 0.026, 0.07, 0.01), { p: [0.085 * sx, 0.31, 0.05], r: [0.2, 0, -0.28 * sx] });
      this._part('chest', P, rb(0.05, 0.19, 0.17, 0.02), { p: [0.18 * sx, 0.14, -0.01], r: [0, 0, 0.08 * sx] });
      this._part('chest', D, rb(0.012, 0.15, 0.13, 0.005), { p: [0.208 * sx, 0.14, -0.01], r: [0, 0, 0.08 * sx] });
      // Prese d'aria laterali luminose.
      this._glow('chest', this.ventMat, new THREE.BoxGeometry(0.004, 0.06, 0.012), { p: [0.21 * sx, 0.1, 0.04], r: [0, 0, 0.08 * sx] });
    }
    // Alloggiamento del reattore.
    this._part('chest', S, tor(0.048, 0.012), { p: [0, 0.2, 0.128] });
    this._part('chest', D, cyl(0.05, 0.05, 0.02, 28), { p: [0, 0.2, 0.118], r: [Math.PI / 2, 0, 0] });
    this.reactor = this._glow('chest', this.reactorMat, new THREE.CircleGeometry(0.041, 32), { p: [0, 0.2, 0.1295] });
    this._part('chest', S, rb(0.07, 0.05, 0.03, 0.01), { p: [0, 0.12, 0.112], r: [-0.25, 0, 0] });
    // Schiena.
    this._part('chest', P, rb(0.3, 0.24, 0.09, 0.03), { p: [0, 0.18, -0.1] });
    this._part('chest', D, rb(0.2, 0.2, 0.04, 0.015), { p: [0, 0.2, -0.14] });
    this._glow('chest', this.ventMat, new THREE.BoxGeometry(0.03, 0.12, 0.004), { p: [0.04, 0.24, -0.161] });
    this._glow('chest', this.ventMat, new THREE.BoxGeometry(0.03, 0.12, 0.004), { p: [-0.04, 0.24, -0.161] });
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      this._part('flap' + side, P, rb(0.095, 0.17, 0.022, 0.008), { p: [0, -0.085, -0.01], r: [0, 0, 0.05 * sx] });
      this._part('flap' + side, S, rb(0.07, 0.012, 0.024, 0.004), { p: [0, -0.02, -0.012] });
    }
    // Collo.
    this._part('neck', D, cyl(0.055, 0.065, 0.09, 20), { p: [0, 0.03, 0] });
    this._part('neck', C, tor(0.058, 0.006), { p: [0, 0.02, 0], r: [Math.PI / 2, 0, 0] });
    this._part('neck', C, tor(0.06, 0.006), { p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0] });

    // ----- Testa / elmo -----
    const HS = [0.92, 1.12, 1.04];
    this._part('head', P, sph(0.122, 32, 24), { p: [0, 0.1, -0.005], s: HS });
    this._part('head', D, sph(0.1, 20, 14), { p: [0, 0.09, 0.02] });
    this._part('head', P, rb(0.05, 0.03, 0.2, 0.012), { p: [0, 0.225, -0.01], r: [0.1, 0, 0] });
    for (const sx of [1, -1]) {
      this._part('head', S, cyl(0.036, 0.036, 0.022, 20), { p: [0.108 * sx, 0.09, -0.005], r: [0, 0, Math.PI / 2] });
      this._part('head', D, cyl(0.022, 0.022, 0.026, 16), { p: [0.11 * sx, 0.09, -0.005], r: [0, 0, Math.PI / 2] });
    }
    // Maschera (si apre ruotando attorno al perno sulla sommità).
    const faceOff = [0, -0.11, -0.02];
    this._part('face', S, sph(0.124, 32, 24, Math.PI / 2 - 0.92, 1.84, 0.62, 1.55), { p: faceOff, s: [HS[0] * 1.02, HS[1] * 1.01, HS[2] * 1.03] });
    this._part('face', P, sph(0.126, 32, 24, Math.PI / 2 - 1.05, 2.1, 0.35, 0.32), { p: faceOff, s: [HS[0] * 1.03, HS[1] * 1.02, HS[2] * 1.04] });
    this._part('face', P, rb(0.075, 0.045, 0.05, 0.015), { p: [0, -0.215, 0.085], r: [0.2, 0, 0] });
    this._part('face', D, rb(0.05, 0.004, 0.006, 0.002), { p: [0, -0.165, 0.12] });
    this._part('face', D, rb(0.004, 0.035, 0.006, 0.002), { p: [0.03, -0.15, 0.118], r: [0, 0.2, 0.15] });
    this._part('face', D, rb(0.004, 0.035, 0.006, 0.002), { p: [-0.03, -0.15, 0.118], r: [0, -0.2, -0.15] });
    for (const sx of [1, -1]) {
      this._glow('face', this.eyeMat, new RoundedBoxGeometry(0.05, 0.014, 0.012, 2, 0.005), { p: [0.036 * sx, -0.09, 0.121], r: [0, 0.24 * sx, -0.16 * sx] });
      this._part('face', D, rb(0.058, 0.006, 0.014, 0.002), { p: [0.037 * sx, -0.079, 0.121], r: [0, 0.24 * sx, -0.2 * sx] });
      this._part('face', P, sph(0.127, 16, 12, Math.PI / 2 + sx * 0.62 - 0.22, 0.44, 1.3, 0.75), { p: faceOff, s: [HS[0] * 1.03, HS[1] * 1.02, HS[2] * 1.04] });
    }

    // ----- Braccia -----
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      const sh = 'shoulder' + side, el = 'elbow' + side, wr = 'wrist' + side, pod = 'pod' + side;
      this._part(sh, P, sph(0.105, 28, 18, 0, Math.PI * 2, 0, 1.65), { p: [0.01 * sx, 0.0, 0], s: [1.12, 0.95, 1.05], r: [0, 0, -0.25 * sx] });
      this._part(sh, S, sph(0.108, 28, 6, 0, Math.PI * 2, 1.38, 0.16), { p: [0.01 * sx, 0.0, 0], s: [1.12, 0.95, 1.05], r: [0, 0, -0.25 * sx] });
      this._part(sh, S, sph(0.107, 20, 8, Math.PI / 2 * sx - 0.35, 0.7, 0.15, 0.9), { p: [0.01 * sx, 0.0, 0], s: [1.12, 0.95, 1.05], r: [0, 0, -0.25 * sx] });
      this._part(sh, D, sph(0.07, 18, 12), {});
      this._part(sh, P, lathe(limbProfile(0.27, [0.058, 0.066, 0.064, 0.056, 0.05])), { p: [0, -0.03, 0], s: [1, 1, 0.92] });
      this._part(sh, S, limbPlate(0.27, [0.058, 0.066, 0.064, 0.056, 0.05], 0.2, 0.75, Math.PI / 2 * sx, 1.1), { p: [0, -0.03, 0], s: [1, 1, 0.92] });
      this._part(sh, D, tor(0.054, 0.007), { p: [0, -0.275, 0], r: [Math.PI / 2, 0, 0] });
      // Lanciamissili nascosto nello spallaccio.
      this._part(pod, D, rb(0.07, 0.045, 0.12, 0.01), { p: [0.02 * sx, 0.03, 0] });
      for (let k = 0; k < 3; k++) this._part(pod, C, cyl(0.011, 0.011, 0.012, 10), { p: [0.02 * sx + (k - 1) * 0.022, 0.056, 0.0], r: [0, 0, 0] });
      // Gomito e avambraccio.
      this._part(el, D, sph(0.052, 18, 12), {});
      this._part(el, S, sph(0.04, 16, 10, 0, Math.PI * 2, 0, 1.4), { p: [0, 0.0, -0.035], r: [-1.3, 0, 0] });
      this._part(el, P, lathe(limbProfile(0.245, [0.056, 0.066, 0.064, 0.055, 0.047])), { p: [0, -0.02, 0], s: [1, 1, 0.92] });
      this._part(el, S, limbPlate(0.245, [0.056, 0.066, 0.064, 0.055, 0.047], 0.15, 0.8, Math.PI, 1.3), { p: [0, -0.02, 0], s: [1, 1, 0.92] });
      this._part(el, S, tor(0.049, 0.008), { p: [0, -0.245, 0], r: [Math.PI / 2, 0, 0] });
      // Mano: palmo rivolto verso +Z.
      this._part(wr, P, rb(0.085, 0.095, 0.04, 0.014), { p: [0, -0.055, 0] });
      this._part(wr, S, rb(0.07, 0.06, 0.012, 0.005), { p: [0, -0.05, -0.022] });
      for (let f = 0; f < 4; f++) {
        const fx = (f - 1.5) * 0.02;
        this._part(wr, f % 2 ? D : P, new THREE.CapsuleGeometry(0.0095, 0.04, 4, 8), { p: [fx, -0.125, 0.006], r: [-0.25, 0, 0] });
        this._part(wr, D, new THREE.CapsuleGeometry(0.0085, 0.028, 4, 8), { p: [fx, -0.168, 0.022], r: [-0.65, 0, 0] });
      }
      this._part(wr, P, new THREE.CapsuleGeometry(0.011, 0.045, 4, 8), { p: [0.048 * sx, -0.07, 0.018], r: [0.3, 0, 0.5 * sx] });
      this._part(wr, D, cyl(0.026, 0.026, 0.008, 20), { p: [0, -0.055, 0.019], r: [Math.PI / 2, 0, 0] });
      this._glow(wr, this.palmMat, new THREE.CircleGeometry(0.02, 20), { p: [0, -0.055, 0.0235] });
    }

    // ----- Gambe -----
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      const hip = 'hip' + side, kn = 'knee' + side, an = 'ankle' + side;
      this._part(hip, D, sph(0.07, 18, 12), {});
      this._part(hip, P, lathe(limbProfile(0.42, [0.082, 0.094, 0.092, 0.083, 0.07, 0.06])), { p: [0, -0.01, 0], s: [1, 1, 0.95] });
      this._part(hip, S, limbPlate(0.42, [0.082, 0.094, 0.092, 0.083, 0.07, 0.06], 0.12, 0.62, Math.PI / 2 * sx, 0.9), { p: [0, -0.01, 0], s: [1, 1, 0.95] });
      this._part(hip, S, limbPlate(0.42, [0.082, 0.094, 0.092, 0.083, 0.07, 0.06], 0.1, 0.42, 0, 1.0), { p: [0, -0.01, 0], s: [1, 1, 0.95] });
      this._part(hip, D, limbPlate(0.42, [0.082, 0.094, 0.092, 0.083, 0.07, 0.06], 0.66, 0.7, 0, 6.28, 1.04, 28), { p: [0, -0.01, 0], s: [1, 1, 0.95] });
      this._part(kn, D, sph(0.058, 18, 12), {});
      this._part(kn, S, rb(0.075, 0.085, 0.035, 0.014), { p: [0, 0.0, 0.058], r: [0.1, 0, 0] });
      this._part(kn, P, lathe(limbProfile(0.42, [0.06, 0.071, 0.074, 0.063, 0.052, 0.046])), { p: [0, -0.02, 0], s: [1, 1, 0.95] });
      this._part(kn, S, limbPlate(0.42, [0.06, 0.071, 0.074, 0.063, 0.052, 0.046], 0.12, 0.78, 0, 0.95), { p: [0, -0.02, 0], s: [1, 1, 0.95] });
      this._part(kn, D, limbPlate(0.42, [0.06, 0.071, 0.074, 0.063, 0.052, 0.046], 0.3, 0.7, Math.PI / 2 * sx + 0.5 * sx, 0.18, 1.05), { p: [0, -0.02, 0], s: [1, 1, 0.95] });
      this._part(an, D, sph(0.047, 16, 10), {});
      this._part(an, P, rb(0.105, 0.075, 0.25, 0.025), { p: [0, -0.055, 0.045] });
      this._part(an, S, rb(0.09, 0.04, 0.07, 0.015), { p: [0, -0.045, 0.15], r: [0.25, 0, 0] });
      this._part(an, D, rb(0.11, 0.02, 0.26, 0.008), { p: [0, -0.095, 0.045] });
      this._part(an, D, cyl(0.04, 0.045, 0.012, 24), { p: [0, -0.102, 0.0] });
      this._glow(an, this.soleMat, new THREE.CircleGeometry(0.034, 24), { p: [0, -0.1095, 0.0], r: [Math.PI / 2, 0, 0] });
    }
    this._flush();

    // ----- Emettitori (il -Y locale è la direzione di scarico) -----
    this.emitters = {};
    for (const side of ['L', 'R']) {
      const h = new THREE.Object3D(); h.position.set(0, -0.055, 0.026); h.rotation.x = -Math.PI / 2;
      this.joints['wrist' + side].add(h); this.emitters['hand' + side] = h;
      const f = new THREE.Object3D(); f.position.set(0, -0.112, 0.0);
      this.joints['ankle' + side].add(f); this.emitters['foot' + side] = f;
    }
    const chestE = new THREE.Object3D(); chestE.position.set(0, 0.2, 0.135); chestE.rotation.x = -Math.PI / 2;
    this.joints.chest.add(chestE); this.emitters.chest = chestE;
    const backL = new THREE.Object3D(); backL.position.set(0.075, 0.2, -0.16); backL.rotation.x = Math.PI / 2;
    const backR = backL.clone(); backR.position.x = -0.075;
    this.joints.chest.add(backL, backR);
    this.emitters.backL = backL; this.emitters.backR = backR;

    this.thrusters = [];
    this.thr = {};
    for (const [name, cfg] of [['handL', { radius: 0.022, length: 0.45 }], ['handR', { radius: 0.022, length: 0.45 }], ['footL', { radius: 0.034, length: 0.8 }], ['footR', { radius: 0.034, length: 0.8 }], ['backL', { radius: 0.02, length: 0.5 }], ['backR', { radius: 0.02, length: 0.5 }]]) {
      const t = new Thruster(cfg);
      this.emitters[name].add(t.group);
      this.thrusters.push(t);
      this.thr[name] = t;
    }
    // Luci dinamiche: i propulsori illuminano l'ambiente circostante.
    this.footLight = new THREE.PointLight(0x9fdcff, 0, 26, 2);
    this.handLight = new THREE.PointLight(0x9fdcff, 0, 18, 2);
    this.reactorLight = new THREE.PointLight(0xbff0ff, 0.6, 3, 2);
    this.reactorLight.position.set(0, 0.2, 0.3);
    this.joints.chest.add(this.reactorLight);
    this.root.add(this.footLight, this.handLight);

    for (const j of Object.values(this.joints)) j.userData.rest.copy(j.quaternion);
    this.thrustLevels = { hands: 0, feet: 0, back: 0, boost: 0 };
  }

  // ---------- controllo ----------
  setPose(name, rate = 6) { if (POSES[name]) { this.pose = name; this.poseRate = rate; } }
  setFaceplate(open) { this.faceTarget = open ? 1 : 0; }
  setFlaps(open) { this.flapTarget = open ? 1 : 0; }
  setPods(open) { this.podTarget = open ? 1 : 0; }
  setEyes(on) { this.eyeTarget = on ? 1 : 0; }
  setThrust({ hands = 0, feet = 0, back = 0, boost = 0 }) { Object.assign(this.thrustLevels, { hands, feet, back, boost }); }
  /** Punta il braccio verso una direzione nel mondo (per sparare con i repulsori). */
  aim(side, dirWorld, on = true) {
    this.aimTarget[side] = on ? 1 : 0;
    if (dirWorld) this.aimDir[side].copy(dirWorld).normalize();
  }
  look(dirWorld) { this.lookDir = dirWorld ? dirWorld.clone().normalize() : null; }

  getEmitterWorld(name, outPos, outDir) {
    const e = this.emitters[name];
    e.getWorldPosition(outPos);
    if (outDir) { e.getWorldQuaternion(this._q); outDir.set(0, -1, 0).applyQuaternion(this._q); }
    return outPos;
  }

  update(dt, time) {
    const J = this.joints;
    const pose = POSES[this.pose];
    const k = dampFactor(this.poseRate, dt);
    // Pose base.
    for (const name in J) {
      const j = J[name];
      const target = pose[name];
      if (target) this._q.setFromEuler(this._e.set(target[0], target[1], target[2]));
      else this._q.copy(j.userData.rest);
      j.quaternion.slerp(this._q, k);
    }
    // Respiro e micro-movimenti.
    this.breath += dt;
    const br = Math.sin(this.breath * 1.6);
    J.chest.scale.set(1 + br * 0.006, 1 + br * 0.008, 1 + br * 0.01);
    J.spine.rotation.x += br * 0.004;
    // Testa che guarda verso la direzione di mira.
    if (this.lookDir) {
      J.neck.parent.getWorldQuaternion(this._q2);
      const local = this._v.copy(this.lookDir).applyQuaternion(this._q2.invert());
      const yaw = clamp(Math.atan2(local.x, local.z), -0.9, 0.9);
      const pitch = clamp(-Math.asin(clamp(local.y, -1, 1)), -0.9, 0.7);
      this._q.setFromEuler(this._e.set(pitch * 0.6, yaw * 0.7, 0));
      J.neck.quaternion.slerp(this._q, dampFactor(8, dt));
    }
    // Braccia puntate (IK semplificata: la spalla allinea il braccio alla direzione).
    for (const side of ['L', 'R']) {
      this.aimWeight[side] += (this.aimTarget[side] - this.aimWeight[side]) * dampFactor(14, dt);
      const w = this.aimWeight[side];
      if (w < 0.01) continue;
      const sh = J['shoulder' + side];
      sh.parent.getWorldQuaternion(this._q2);
      const local = this._v.copy(this.aimDir[side]).applyQuaternion(this._q2.invert());
      this._q.setFromUnitVectors(new THREE.Vector3(0, -1, 0), local);
      sh.quaternion.slerp(this._q, w);
      this._q.identity();
      J['elbow' + side].quaternion.slerp(this._q, w);
      this._q.setFromEuler(this._e.set(1.45, 0, 0));
      J['wrist' + side].quaternion.slerp(this._q, w);
    }
    // Parti mobili.
    const mk = dampFactor(5, dt);
    this.faceOpen += (this.faceTarget - this.faceOpen) * mk;
    J.face.rotation.x = -1.32 * smooth(this.faceOpen);
    J.face.position.y = 0.21 + 0.012 * this.faceOpen;
    J.face.position.z = 0.015 - 0.035 * this.faceOpen;
    this.flapOpen += (this.flapTarget - this.flapOpen) * dampFactor(9, dt);
    J.flapL.rotation.set(-0.75 * this.flapOpen, 0, -0.2 * this.flapOpen);
    J.flapR.rotation.set(-0.75 * this.flapOpen, 0, 0.2 * this.flapOpen);
    this.podOpen += (this.podTarget - this.podOpen) * dampFactor(10, dt);
    J.podL.position.y = -0.03 + this.podOpen * 0.075;
    J.podR.position.y = -0.03 + this.podOpen * 0.075;
    J.podL.visible = J.podR.visible = this.podOpen > 0.02;

    // Luminosità.
    this.eyePower += (this.eyeTarget * (1 - this.faceOpen * 0.85) - this.eyePower) * dampFactor(6, dt);
    const g = this.glowColor;
    const pulse = 0.85 + Math.sin(time * 3.1) * 0.12;
    this.eyeMat.color.copy(g).multiplyScalar(0.3 + this.eyePower * 4.5);
    this.reactorMat.color.setRGB(1, 1, 1).lerp(g, 0.3).multiplyScalar((1.4 + pulse * 2.2) * this.reactorPower);
    this.reactorLight.intensity = 0.4 * pulse * this.reactorPower;
    const tl = this.thrustLevels;
    this.palmMat.color.copy(g).multiplyScalar(0.6 + tl.hands * 4);
    this.soleMat.color.copy(g).multiplyScalar(0.6 + tl.feet * 4);
    this.ventMat.color.copy(g).multiplyScalar(0.8 + tl.boost * 3 + pulse * 0.4);

    for (const t of this.thrusters) {
      const isHand = t === this.thr.handL || t === this.thr.handR;
      const isBack = t === this.thr.backL || t === this.thr.backR;
      const lvl = isBack ? tl.back * this.flapOpen : isHand ? tl.hands : tl.feet;
      t.update(dt, time, lvl, isBack ? tl.boost : tl.boost * (isHand ? 0.5 : 1));
    }
    // Posizione delle luci al centro degli emettitori.
    this.root.updateMatrixWorld(true);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    this.emitters.footL.getWorldPosition(a); this.emitters.footR.getWorldPosition(b);
    this.root.worldToLocal(a.add(b).multiplyScalar(0.5));
    this.footLight.position.copy(a).y -= 0.4;
    this.footLight.intensity = (this.thr.footL.thrust * 60 + this.thr.footL.boost * 90);
    this.emitters.handL.getWorldPosition(a); this.emitters.handR.getWorldPosition(b);
    this.root.worldToLocal(a.add(b).multiplyScalar(0.5));
    this.handLight.position.copy(a);
    this.handLight.intensity = this.thr.handL.thrust * 25 + this.flash * 120;
    this.flash = Math.max(0, (this.flash || 0) - dt * 8);
    this.footLight.color.copy(g); this.handLight.color.copy(g);
  }

  muzzleFlash() { this.flash = 1; }
}

function smooth(t) { return t * t * (3 - 2 * t); }
