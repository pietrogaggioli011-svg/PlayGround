// Armatura procedurale "Mk-VII": modello articolato (rig a giunti), materiali PBR con clearcoat,
// maschera apribile, flap dorsali, lanciamissili sulle spalle, reattore ARC e propulsori su mani e piedi.
// Le parti statiche di ogni giunto vengono unite per materiale (poche draw call).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Thruster } from './Thruster.js';
import { POSES } from './Poses.js';
import { Animator } from './Animator.js';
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

// Superficie di rotazione: i punti vengono ordinati per y crescente così le normali puntano sempre
// verso l'esterno (con l'ordine inverso si vedrebbe l'interno del guscio).
function lathe(profile, segs = 32, phiStart = 0, phiLen = Math.PI * 2) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)).sort((a, b) => a.y - b.y);
  return new THREE.LatheGeometry(pts, segs, phiStart, phiLen);
}
// Raggio di un profilo [[r, y], ...] a una certa quota.
function radiusAt(profile, y) {
  const p = [...profile].sort((a, b) => a[1] - b[1]);
  if (y <= p[0][1]) return p[0][0];
  for (let i = 0; i < p.length - 1; i++) {
    if (y <= p[i + 1][1]) { const t = (y - p[i][1]) / (p[i + 1][1] - p[i][1] || 1); return p[i][0] * (1 - t) + p[i + 1][0] * t; }
  }
  return p[p.length - 1][0];
}
// Placca curva che segue il profilo tra y0 e y1, nel settore angolare centrato su phiC
// (phi = 0 davanti, +PI/2 lato sinistro). I bordi rientrano leggermente per dare spessore visivo.
function plate(profile, y0, y1, phiC, phiL, grow = 1.05, rows = 10, segs = 18) {
  const lo = Math.min(y0, y1), hi = Math.max(y0, y1), e = (hi - lo) * 0.04;
  const pts = [[radiusAt(profile, lo) * grow * 0.965, lo]];
  for (let k = 0; k <= rows; k++) {
    const y = lo + e + (hi - lo - 2 * e) * (k / rows);
    pts.push([radiusAt(profile, y) * grow, y]);
  }
  pts.push([radiusAt(profile, hi) * grow * 0.965, hi]);
  return lathe(pts, segs, phiC - phiL / 2, phiL);
}
// Modella una sfera in un elmo: mascella affusolata, viso a V, cranio allungato.
function sculptHead(geo, r) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = y / r;
    const low = Math.max(0, -t), high = Math.max(0, t);
    x *= 0.84 * (1 - 0.36 * Math.pow(low, 1.2)) * (1 - 0.08 * high);
    if (z > 0) {
      z *= 0.9;
      z -= Math.abs(x) * 0.32;                 // spigolo centrale del volto (forma a V)
      z += r * 0.1 * Math.pow(low, 2);         // mento pronunciato
    } else z *= 1.12;                          // nuca allungata
    z *= 1 - 0.05 * low;
    y *= 1.04;
    if (t > 0.55) y -= (t - 0.55) * r * 0.14;  // calotta più piatta
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}
const HEAD_R = 0.12;

export class ArmorModel {
  constructor(schemeId = 'classic', { minimalLights = false } = {}) {
    this.minimalLights = minimalLights;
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

    this.recoil = { L: { x: 0, v: 0 }, R: { x: 0, v: 0 } };
    this.faceRate = 5;
    this._lookQ = new THREE.Quaternion();
    this._makeMaterials();
    this._build();
    this.anim = new Animator(this);
    this.setScheme(schemeId);
  }

  _makeMaterials() {
    const normalMap = panelNormalMap();
    this.mats = {
      primary: new THREE.MeshPhysicalMaterial({ color: 0x7d0b11, metalness: 0.78, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, normalMap, normalScale: new THREE.Vector2(0.35, 0.35) }),
      secondary: new THREE.MeshPhysicalMaterial({ color: 0xc99a3a, metalness: 1, roughness: 0.27, clearcoat: 0.6, clearcoatRoughness: 0.15, normalMap, normalScale: new THREE.Vector2(0.25, 0.25) }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.85, roughness: 0.42 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xc8ced6, metalness: 1, roughness: 0.15 }),
      seam: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    };
    this.glowColor = new THREE.Color(0xbff0ff);
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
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
    this.reactorLight?.color.copy(this.glowColor);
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
  _part(joint, mat, geo, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], q = null } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const pos = Array.isArray(p) ? new THREE.Vector3(...p) : p;
    const m = new THREE.Matrix4().compose(pos, q || new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
    g.applyMatrix4(m);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const key = joint + '|' + mat;
    if (!this.buckets.has(key)) this.buckets.set(key, []);
    this.buckets.get(key).push(g);
  }
  _glow(joint, mat, geo, opts = {}) {
    const m = new THREE.Mesh(geo, mat);
    const { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], q = null } = opts;
    if (Array.isArray(p)) m.position.set(...p); else m.position.copy(p);
    if (q) m.quaternion.copy(q); else m.rotation.set(...r);
    m.scale.set(...s);
    m.userData.proc = true;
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
      mesh.userData.proc = true;
      this.joints[joint].add(mesh);
    }
    this.buckets.clear();
  }

  // Punto sulla superficie di una geometria, raggiunto da un raggio lungo -Z (per posare dettagli sul volto).
  _surface(geo, x, y) {
    const mesh = this._rayMesh || (this._rayMesh = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    mesh.geometry = geo;
    mesh.updateMatrixWorld();
    const rc = new THREE.Raycaster(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1));
    const hit = rc.intersectObject(mesh, false)[0];
    if (!hit) return { p: new THREE.Vector3(x, y, 0), n: new THREE.Vector3(0, 0, 1) };
    const n = hit.face.normal.clone();
    if (n.z < 0) n.negate();
    return { p: hit.point.clone(), n };
  }
  // Orientamento che allinea +Z alla normale della superficie, con rotazione attorno ad essa.
  _alignQ(n, roll = 0) {
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll));
  }

  /**
   * Arto corazzato: tuta scura di base + placche anteriori/posteriori (divise in due segmenti),
   * fascia laterale nel colore secondario e una linea luminosa sottile nella giuntura.
   */
  _limb(joint, profile, top, bot, sx, { zs = 0.95, frontMat = 'primary', backMat = 'primary', sideMat = 'secondary', split = true, seam = true, sideL = 0.42 } = {}) {
    const opt = { s: [1, 1, zs] };
    this._part(joint, 'dark', lathe(profile, 28), opt);
    const mid = (top + bot) / 2, g = 0.008;
    const spans = split ? [[top - 0.01, mid + g], [mid - g, bot + 0.012]] : [[top - 0.01, bot + 0.012]];
    for (const [a, b] of spans) {
      this._part(joint, frontMat, plate(profile, a, b, 0, 2.35, 1.06), opt);
      this._part(joint, backMat, plate(profile, a, b, Math.PI, 2.2, 1.055), opt);
    }
    const side = (Math.PI / 2) * sx;
    this._part(joint, sideMat, plate(profile, top - 0.02, bot + 0.03, side, sideL, 1.075), opt);
    if (seam) this._part(joint, 'seam', plate(profile, top - 0.04, bot + 0.05, side - 1.27 * sx, 0.045, 1.05, 8, 3), opt);
  }

  _build() {
    const P = 'primary', S = 'secondary', D = 'dark', C = 'chrome', G = 'seam';
    const rb = (w, h, d, r = 0.012) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
    const sph = (r, ws = 24, hs = 16, ...rest) => new THREE.SphereGeometry(r, ws, hs, ...rest);
    const cyl = (rt, rb_, h, s = 20) => new THREE.CylinderGeometry(rt, rb_, h, s);
    const tor = (r, t, rs = 8, ts = 32) => new THREE.TorusGeometry(r, t, rs, ts);

    // ----- Rig -----
    this._joint('pelvis', null, 0, 0, 0);
    this._joint('spine', 'pelvis', 0, 0.1, 0);
    this._joint('chest', 'spine', 0, 0.2, 0);
    this._joint('neck', 'chest', 0, 0.36, 0);
    this._joint('head', 'neck', 0, 0.07, 0);
    this._joint('face', 'head', 0, 0.21, 0.015);
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      this._joint('shoulder' + side, 'chest', 0.26 * sx, 0.28, 0);
      this._joint('elbow' + side, 'shoulder' + side, 0, -0.3, 0);
      this._joint('wrist' + side, 'elbow' + side, 0, -0.27, 0);
      this._joint('pod' + side, 'shoulder' + side, 0, 0.0, -0.02);
      this._joint('flap' + side, 'chest', 0.075 * sx, 0.31, -0.13);
      this._joint('hip' + side, 'pelvis', 0.1 * sx, -0.06, 0);
      this._joint('knee' + side, 'hip' + side, 0, -0.44, 0);
      this._joint('ankle' + side, 'knee' + side, 0, -0.43, 0);
    }

    // ----- Bacino -----
    const PV = [[0.0001, -0.145], [0.07, -0.138], [0.118, -0.105], [0.15, -0.045], [0.156, 0.02], [0.148, 0.075], [0.0001, 0.08]];
    const pz = { s: [1, 1, 0.72] };
    this._part('pelvis', D, lathe(PV), pz);
    this._part('pelvis', P, plate(PV, -0.06, 0.03, 0, 1.6, 1.04), pz);
    this._part('pelvis', P, plate(PV, -0.07, 0.03, Math.PI, 2.2, 1.04), pz);
    this._part('pelvis', S, plate(PV, -0.135, -0.05, 0, 0.42, 1.07), pz);
    this._part('pelvis', D, plate(PV, 0.035, 0.078, 0, Math.PI * 2, 1.045, 4, 32), pz);
    this._part('pelvis', G, plate(PV, 0.052, 0.058, 0, Math.PI * 2, 1.05, 2, 32), pz);
    for (const sx of [1, -1]) {
      // Fiancali (tasset) con bordo dorato.
      this._part('pelvis', P, plate(PV, -0.12, 0.03, (Math.PI / 2) * sx, 0.95, 1.11), pz);
      this._part('pelvis', S, plate(PV, -0.128, -0.11, (Math.PI / 2) * sx, 0.95, 1.12, 2), pz);
    }

    // ----- Addome: fasce segmentate -----
    const AB = [[0.124, -0.02], [0.116, 0.05], [0.119, 0.12], [0.128, 0.19], [0.132, 0.23]];
    const az = { s: [1, 1, 0.66] };
    this._part('spine', D, lathe(AB), az);
    for (let k = 0; k < 4; k++) {
      const y0 = -0.005 + k * 0.05, y1 = y0 + 0.046;
      this._part('spine', P, plate(AB, y0, y1, 0, 2.3, 1.07 + k * 0.004, 4), az);
      if (k >= 2) for (const sx of [1, -1]) this._part('spine', S, plate(AB, y0 + 0.006, y1 - 0.006, 0.3 * sx, 0.34, 1.11 + k * 0.004, 4, 8), az);
      this._part('spine', P, plate(AB, y0, y1, Math.PI, 2.0, 1.06, 4), az);
    }
    for (const sx of [1, -1]) this._part('spine', P, plate(AB, 0.0, 0.2, 1.55 * sx, 0.55, 1.09), az);

    // ----- Torace a V -----
    const CH = [[0.118, -0.03], [0.136, 0.02], [0.166, 0.08], [0.199, 0.15], [0.216, 0.21], [0.213, 0.26], [0.19, 0.3], [0.15, 0.335], [0.09, 0.358], [0.0001, 0.366]];
    const cz = { s: [1, 1, 0.6] };
    this._part('chest', D, lathe(CH, 40), cz);
    for (const sx of [1, -1]) {
      this._part('chest', P, plate(CH, 0.135, 0.3, 0.6 * sx, 1.0, 1.045, 12, 20), cz);          // pettorali
      this._part('chest', P, plate(CH, 0.045, 0.118, 0.62 * sx, 0.85, 1.05, 6, 14), cz);       // costole
      this._part('chest', G, plate(CH, 0.121, 0.128, 0.6 * sx, 0.95, 1.04, 2, 14), cz);         // linea luminosa
      this._part('chest', P, plate(CH, 0.01, 0.25, 1.45 * sx, 0.62, 1.04), cz);                 // dorsali
      this._part('chest', S, plate(CH, 0.27, 0.33, 0.95 * sx, 0.7, 1.05, 4, 10), cz);           // clavicole
      this._glow('chest', this.ventMat, new THREE.BoxGeometry(0.004, 0.07, 0.012), { p: [0.214 * sx, 0.11, 0.03], r: [0, 0, 0.1 * sx] });
    }
    this._part('chest', S, plate(CH, 0.1, 0.3, 0, 0.36, 1.065, 12, 10), cz);                  // sterno
    this._part('chest', P, plate(CH, 0.04, 0.34, Math.PI, 1.9, 1.045), cz);                    // schiena
    this._part('chest', S, plate(CH, 0.0, 0.34, Math.PI, 0.16, 1.075, 10, 4), cz);             // cresta dorsale
    this._part('chest', S, tor(0.088, 0.01, 8, 40), { p: [0, 0.345, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.78, 1] });
    // Reattore ARC incassato nello sterno.
    const rz = radiusAt(CH, 0.2) * 1.065 * 0.6;
    this.reactorZ = rz;
    this._part('chest', S, tor(0.047, 0.011, 10, 40), { p: [0, 0.2, rz + 0.002] });
    this._part('chest', D, cyl(0.048, 0.048, 0.016, 32), { p: [0, 0.2, rz - 0.004], r: [Math.PI / 2, 0, 0] });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      this._part('chest', C, rb(0.006, 0.014, 0.006, 0.002), { p: [Math.cos(a) * 0.058, 0.2 + Math.sin(a) * 0.058, rz + 0.001], r: [0, 0, a + Math.PI / 2] });
    }
    this.reactor = this._glow('chest', this.reactorMat, new THREE.CircleGeometry(0.04, 40), { p: [0, 0.2, rz + 0.005] });
    // Zaino propulsore dorsale.
    this._part('chest', D, rb(0.2, 0.2, 0.05, 0.02), { p: [0, 0.2, -0.135] });
    this._glow('chest', this.ventMat, new THREE.BoxGeometry(0.03, 0.12, 0.004), { p: [0.04, 0.24, -0.161] });
    this._glow('chest', this.ventMat, new THREE.BoxGeometry(0.03, 0.12, 0.004), { p: [-0.04, 0.24, -0.161] });
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      this._part('flap' + side, P, rb(0.095, 0.17, 0.022, 0.008), { p: [0, -0.085, -0.01], r: [0, 0, 0.05 * sx] });
      this._part('flap' + side, S, rb(0.07, 0.012, 0.024, 0.004), { p: [0, -0.02, -0.012] });
    }
    // Collo.
    this._part('neck', D, cyl(0.052, 0.062, 0.09, 24), { p: [0, 0.03, 0] });
    this._part('neck', C, tor(0.056, 0.005), { p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] });
    this._part('neck', C, tor(0.058, 0.005), { p: [0, 0.04, 0], r: [Math.PI / 2, 0, 0] });

    // ----- Elmo scolpito -----
    const HC = [0, 0.1, -0.005];
    this._part('head', P, sculptHead(sph(HEAD_R, 48, 36), HEAD_R), { p: HC });
    this._part('head', D, sculptHead(sph(HEAD_R * 0.9, 24, 18), HEAD_R * 0.9), { p: [0, 0.095, 0.0] });
    // Cresta centrale e scanalature.
    this._part('head', P, sculptHead(sph(HEAD_R * 1.025, 6, 24, Math.PI / 2 - 0.1, 0.2, 0.05, 0.95), HEAD_R * 1.025), { p: HC });
    this._part('head', P, sculptHead(sph(HEAD_R * 1.025, 6, 24, Math.PI * 1.5 - 0.1, 0.2, 0.05, 1.8), HEAD_R * 1.025), { p: HC });
    for (const sx of [1, -1]) {
      this._part('head', S, cyl(0.033, 0.036, 0.016, 28), { p: [0.1 * sx, 0.095, -0.012], r: [0, 0, Math.PI / 2] });
      this._part('head', D, cyl(0.02, 0.02, 0.02, 20), { p: [0.103 * sx, 0.095, -0.012], r: [0, 0, Math.PI / 2] });
    }
    // Maschera apribile (perno sulla sommità): oro con cornice rossa su fronte, guance e mento.
    const FO = new THREE.Vector3(0, -0.11, -0.02);
    const fo = (v) => v.clone().add(FO);
    const mask = sculptHead(sph(HEAD_R * 1.035, 48, 36, Math.PI / 2 - 1.0, 2.0, 0.62, 1.95), HEAD_R * 1.035);
    this._part('face', S, mask, { p: FO });
    this._part('face', P, sculptHead(sph(HEAD_R * 1.05, 40, 6, Math.PI / 2 - 1.08, 2.16, 0.5, 0.2), HEAD_R * 1.05), { p: FO });
    for (const sx of [1, -1]) {
      const c0 = Math.PI / 2 + sx * 0.9;
      this._part('face', P, sculptHead(sph(HEAD_R * 1.048, 12, 16, c0 - 0.17, 0.34, 1.55, 0.85), HEAD_R * 1.048), { p: FO });
    }
    this._part('face', P, sculptHead(sph(HEAD_R * 1.05, 24, 6, Math.PI / 2 - 0.55, 1.1, 2.3, 0.32), HEAD_R * 1.05), { p: FO });
    // Occhi a fessura inclinata, posati sulla superficie della maschera.
    const eyeShape = new THREE.Shape();
    eyeShape.moveTo(-0.024, -0.006); eyeShape.lineTo(0.018, -0.002); eyeShape.lineTo(0.027, 0.008); eyeShape.lineTo(-0.02, 0.0045); eyeShape.closePath();
    const eyeGeo = new THREE.ExtrudeGeometry(eyeShape, { depth: 0.004, bevelEnabled: false });
    eyeGeo.translate(0, 0, -0.0015);
    for (const sx of [1, -1]) {
      const e = this._surface(mask, 0.036 * sx, 0.024);
      this._glow('face', this.eyeMat, eyeGeo, { p: fo(e.p).addScaledVector(e.n, 0.0015), q: this._alignQ(e.n, 0), s: [sx, 1, 1] });
      const c = this._surface(mask, 0.05 * sx, -0.02);
      this._part('face', D, rb(0.004, 0.03, 0.006, 0.002), { p: fo(c.p), q: this._alignQ(c.n, 0.25 * sx) });
    }
    for (const [y, w] of [[-0.052, 0.046], [-0.061, 0.038]]) {
      const m = this._surface(mask, 0, y);
      this._part('face', D, rb(w, 0.004, 0.006, 0.002), { p: fo(m.p), q: this._alignQ(m.n) });
    }

    // ----- Braccia -----
    const UA = [[0.06, 0.005], [0.066, -0.06], [0.068, -0.12], [0.061, -0.2], [0.053, -0.265], [0.05, -0.285]];
    const FA = [[0.05, 0.005], [0.059, -0.04], [0.063, -0.1], [0.057, -0.18], [0.059, -0.215], [0.066, -0.245], [0.062, -0.255]];
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      const sh = 'shoulder' + side, el = 'elbow' + side, wr = 'wrist' + side, pod = 'pod' + side;
      // Spallaccio a strati.
      const pr = [0, 0, -0.32 * sx], ps = [1.0, 0.78, 0.96];
      this._part(sh, D, sph(0.068, 20, 14), {});
      this._part(sh, P, sph(0.108, 32, 18, 0, Math.PI * 2, 0, 1.42), { p: [0.012 * sx, 0.005, 0], r: pr, s: ps });
      this._part(sh, P, sph(0.114, 32, 8, 0, Math.PI * 2, 1.2, 0.36), { p: [0.016 * sx, -0.018, 0], r: pr, s: ps });
      this._part(sh, S, sph(0.12, 32, 6, 0, Math.PI * 2, 1.38, 0.22), { p: [0.02 * sx, -0.038, 0], r: pr, s: ps });
      this._part(sh, S, sph(0.11, 8, 16, (sx > 0 ? Math.PI : 0) - 0.2, 0.4, 0.1, 1.2), { p: [0.012 * sx, 0.006, 0], r: pr, s: ps });
      this._limb(sh, UA, -0.02, -0.27, sx, { zs: 0.92 });
      this._part(sh, D, plate(UA, -0.27, -0.285, 0, Math.PI * 2, 1.04, 2, 24), { s: [1, 1, 0.92] });
      // Lanciamissili nascosto nello spallaccio.
      this._part(pod, D, rb(0.07, 0.045, 0.12, 0.01), { p: [0.02 * sx, 0.03, 0] });
      for (let k = 0; k < 3; k++) this._part(pod, C, cyl(0.011, 0.011, 0.012, 10), { p: [0.02 * sx + (k - 1) * 0.022, 0.056, 0.0] });
      // Gomito con cubitiera a strati.
      this._part(el, D, sph(0.05, 18, 12), {});
      this._part(el, S, sph(0.046, 18, 10, 0, Math.PI * 2, 0, 1.3), { p: [0, 0.005, -0.03], r: [-1.35, 0, 0] });
      this._part(el, P, sph(0.052, 18, 10, 0, Math.PI * 2, 0, 1.0), { p: [0, 0.02, -0.025], r: [-1.1, 0, 0] });
      // Avambraccio con guanto svasato e linea luminosa.
      this._limb(el, FA, -0.02, -0.22, sx, { zs: 0.92, sideL: 0.5 });
      this._part(el, S, plate(FA, -0.255, -0.222, 0, Math.PI * 2, 1.05, 4, 32), { s: [1, 1, 0.92] });
      // Mano: palmo verso +Z, dita articolate su tre falangi.
      this._part(wr, P, rb(0.082, 0.088, 0.034, 0.013), { p: [0, -0.052, 0] });
      this._part(wr, S, rb(0.068, 0.058, 0.012, 0.005), { p: [0, -0.048, -0.019] });
      this._part(wr, D, rb(0.086, 0.016, 0.03, 0.006), { p: [0, -0.097, -0.002] });
      for (let f = 0; f < 4; f++) {
        const fx = (f - 1.5) * 0.0195;
        const len = f === 0 || f === 3 ? 0.85 : 1;
        let y = -0.105, z = 0.002, ang = -0.2;
        for (let k = 0; k < 3; k++) {
          const l = [0.03, 0.022, 0.017][k] * len;
          const cy = y - Math.cos(ang) * l / 2, cz = z + Math.sin(-ang) * l / 2;
          this._part(wr, k === 0 ? P : D, new THREE.CapsuleGeometry(0.0088 - k * 0.0008, l, 4, 8), { p: [fx, cy, cz], r: [ang, 0, 0] });
          y -= Math.cos(ang) * l; z += Math.sin(-ang) * l;
          ang -= 0.3;
        }
      }
      this._part(wr, P, new THREE.CapsuleGeometry(0.0105, 0.03, 4, 8), { p: [0.045 * sx, -0.068, 0.014], r: [0.3, 0, 0.55 * sx] });
      this._part(wr, D, new THREE.CapsuleGeometry(0.009, 0.022, 4, 8), { p: [0.058 * sx, -0.093, 0.024], r: [0.5, 0, 0.35 * sx] });
      this._part(wr, C, tor(0.021, 0.0035, 6, 28), { p: [0, -0.053, 0.0175] });
      this._glow(wr, this.palmMat, new THREE.CircleGeometry(0.019, 24), { p: [0, -0.053, 0.0185] });
    }

    // ----- Gambe -----
    const TH = [[0.08, 0.012], [0.092, -0.06], [0.094, -0.14], [0.087, -0.25], [0.073, -0.36], [0.062, -0.43]];
    const SH = [[0.06, 0.005], [0.07, -0.07], [0.074, -0.15], [0.066, -0.26], [0.055, -0.36], [0.05, -0.42]];
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      const hip = 'hip' + side, kn = 'knee' + side, an = 'ankle' + side;
      this._part(hip, D, sph(0.07, 18, 12), {});
      this._limb(hip, TH, -0.03, -0.41, sx, { zs: 0.95 });
      // Ginocchio a strati.
      this._part(kn, D, sph(0.058, 18, 12), {});
      this._part(kn, S, sph(0.06, 20, 10, 0, Math.PI * 2, 0, 1.25), { p: [0, -0.005, 0.03], r: [1.45, 0, 0], s: [1, 1, 0.8] });
      this._part(kn, P, sph(0.064, 20, 8, 0, Math.PI * 2, 0, 0.9), { p: [0, 0.03, 0.026], r: [1.25, 0, 0], s: [1, 1, 0.8] });
      // Stinco con cresta dorata e polpaccio.
      this._limb(kn, SH, -0.03, -0.4, sx, { zs: 0.95, sideMat: 'primary', sideL: 0.3 });
      this._part(kn, S, plate(SH, -0.05, -0.33, 0, 0.42, 1.1, 12, 8), { s: [1, 1, 0.95] });
      // Stivale.
      this._part(an, D, sph(0.047, 16, 10), {});
      this._part(an, S, tor(0.05, 0.009, 8, 32), { p: [0, 0.0, 0.0], r: [Math.PI / 2, 0, 0] });
      this._part(an, P, rb(0.104, 0.075, 0.2, 0.026), { p: [0, -0.05, 0.02] });
      this._part(an, S, rb(0.094, 0.05, 0.085, 0.022), { p: [0, -0.06, 0.135], r: [0.22, 0, 0] });
      this._part(an, P, rb(0.09, 0.045, 0.05, 0.015), { p: [0, -0.04, -0.075], r: [-0.2, 0, 0] });
      for (const k of [1, -1]) this._part(an, S, rb(0.012, 0.05, 0.1, 0.005), { p: [0.052 * k, -0.03, 0.02] });
      this._part(an, D, rb(0.11, 0.02, 0.26, 0.008), { p: [0, -0.095, 0.045] });
      this._part(an, D, cyl(0.04, 0.045, 0.012, 24), { p: [0, -0.102, 0.0] });
      this._part(an, C, tor(0.036, 0.004, 6, 28), { p: [0, -0.107, 0], r: [Math.PI / 2, 0, 0] });
      this._glow(an, this.soleMat, new THREE.CircleGeometry(0.034, 24), { p: [0, -0.1095, 0.0], r: [Math.PI / 2, 0, 0] });
    }
    this._flush();

    // ----- Emettitori (il -Y locale è la direzione di scarico) -----
    this.emitters = {};
    for (const side of ['L', 'R']) {
      const h = new THREE.Object3D(); h.position.set(0, -0.053, 0.022); h.rotation.x = -Math.PI / 2;
      this.joints['wrist' + side].add(h); this.emitters['hand' + side] = h;
      const f = new THREE.Object3D(); f.position.set(0, -0.112, 0.0);
      this.joints['ankle' + side].add(f); this.emitters['foot' + side] = f;
    }
    const chestE = new THREE.Object3D(); chestE.position.set(0, 0.2, this.reactorZ + 0.008); chestE.rotation.x = -Math.PI / 2;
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
    // Nel gioco basta una luce (meno luci = shader più leggeri su tutta la città).
    this.footLight = new THREE.PointLight(0x9fdcff, 0, 22, 2);
    this.root.add(this.footLight);
    this.handLight = null;
    this.reactorLight = null;
    if (!this.minimalLights) {
      this.handLight = new THREE.PointLight(0x9fdcff, 0, 14, 2);
      this.reactorLight = new THREE.PointLight(0xbff0ff, 0.6, 3, 2);
      this.reactorLight.position.set(0, 0.2, 0.32);
      this.joints.chest.add(this.reactorLight);
      this.root.add(this.handLight);
    }

    for (const j of Object.values(this.joints)) { j.userData.rest.copy(j.quaternion); j.userData.restPos = j.position.clone(); }
    this.thrustLevels = { hands: 0, feet: 0, back: 0, boost: 0 };
  }

  /** 'procedural' = modello generato dal codice; 'hd' = modello ad alta definizione (Higgsfield) se caricato. */
  setModelMode(mode) {
    const hd = mode === 'hd' && this.hasHD;
    this.modelMode = hd ? 'hd' : 'procedural';
    // Il modello HD usa lunghezze di braccia/gambe calibrate sulla sua mesh.
    for (const [n, j] of Object.entries(this.joints)) {
      const p = hd && this.hdJointPos?.get(n);
      if (p) j.position.copy(p); else if (j.userData.restPos && !['face', 'podL', 'podR'].includes(n)) j.position.copy(j.userData.restPos);
    }
    for (const j of Object.values(this.joints)) {
      for (const c of j.children) {
        if (c.userData.proc) c.visible = !hd || c === this.reactor;
        if (c.userData.hd) c.visible = hd;
      }
    }
    if (this.reactorHalo) this.reactorHalo.visible = hd;
  }

  // ---------- controllo ----------
  /** Cambia la posa base; rate alto (>=50) = cambio istantaneo, altrimenti dissolvenza morbida. */
  setPose(name, rate = 6) {
    if (!POSES[name]) return;
    this.pose = name;
    this.poseRate = rate;
    if (rate >= 50) this.snapPose(name);
    else this.anim.setBase(name, Math.min(0.8, Math.max(0.12, 2.2 / rate)));
  }
  /** Porta subito tutti i giunti in una posa (senza molle), es. allo spawn. */
  snapPose(name) {
    const A = this.anim;
    A.base = name; A.prevPose = POSES[name]; A.blend = 1;
    for (const [n, st] of Object.entries(A.state)) {
      const p = POSES[name][n] || [0, 0, 0];
      st.y = [...p]; st.xp = [...p]; st.yd = [0, 0, 0];
      this.joints[n].rotation.set(p[0], p[1], p[2]);
    }
  }
  play(clip, opts) { return this.anim.play(clip, opts); }
  stopClip(clip, fade) { this.anim.stop(clip, fade); }
  /** Rinculo del braccio dopo un colpo di repulsore (oscillatore smorzato). */
  kick(side, strength = 1) { this.recoil[side].v += 11 * strength; }
  setFaceplate(open, rate = 5) { this.faceTarget = open ? 1 : 0; this.faceRate = rate; }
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
    // Strati di animazione (posa base + clip + moto secondario + molle).
    this.anim.update(dt);
    this.breath += dt;
    const br = Math.sin(this.breath * 1.6);
    J.chest.scale.set(1 + br * 0.006, 1 + br * 0.008, 1 + br * 0.01);
    // Testa che segue lo sguardo: direzione addolcita, poi sommata alla posa animata.
    if (this.lookDir) {
      J.neck.parent.getWorldQuaternion(this._q2);
      const local = this._v.copy(this.lookDir).applyQuaternion(this._q2.invert());
      const yaw = clamp(Math.atan2(local.x, local.z), -0.9, 0.9);
      const pitch = clamp(-Math.asin(clamp(local.y, -1, 1)), -0.9, 0.7);
      this._q.setFromEuler(this._e.set(pitch * 0.6, yaw * 0.7, 0));
      this._lookQ.slerp(this._q, dampFactor(6, dt));
      J.neck.quaternion.slerp(this._lookQ, 0.8);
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
    // Rinculo dei repulsori: il gomito si piega e la spalla sobbalza, poi tutto torna in sede.
    for (const side of ['L', 'R']) {
      const r = this.recoil[side];
      r.v += (-260 * r.x - 22 * r.v) * dt;
      r.x += r.v * dt;
      if (Math.abs(r.x) < 1e-4 && Math.abs(r.v) < 1e-3) continue;
      J['elbow' + side].rotateX(-r.x * 0.9);
      J['shoulder' + side].rotateX(-r.x * 0.3);
      J['wrist' + side].rotateX(r.x * 0.5);
    }
    // Parti mobili.
    const mk = dampFactor(5, dt);
    this.faceOpen += (this.faceTarget - this.faceOpen) * dampFactor(this.faceRate, dt);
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
    if (this.reactorLight) this.reactorLight.intensity = 0.4 * pulse * this.reactorPower;
    const tl = this.thrustLevels;
    this.palmMat.color.copy(g).multiplyScalar(0.6 + tl.hands * 4);
    this.soleMat.color.copy(g).multiplyScalar(0.6 + tl.feet * 4);
    this.ventMat.color.copy(g).multiplyScalar(0.8 + tl.boost * 3 + pulse * 0.4);
    this.mats.seam.color.copy(g).multiplyScalar((0.9 + tl.boost * 1.6 + this.flash * 2) * (0.6 + this.eyePower * 0.4));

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
    // La luce sta ben sotto i piedi: mai a pochi centimetri dal metallo lucido.
    this.footLight.position.copy(a).y -= 1.3;
    this.footLight.intensity = this.thr.footL.thrust * 28 + this.thr.footL.boost * 40 + this.flash * 20;
    if (this.handLight) {
      this.emitters.handL.getWorldPosition(a); this.emitters.handR.getWorldPosition(b);
      this.root.worldToLocal(a.add(b).multiplyScalar(0.5));
      this.handLight.position.copy(a).z += 0.6;
      this.handLight.intensity = this.thr.handL.thrust * 10 + this.flash * 30;
      this.handLight.color.copy(g);
    }
    this.flash = Math.max(0, (this.flash || 0) - dt * 8);
    this.footLight.color.copy(g);
  }

  muzzleFlash() { this.flash = 1; }
}

function smooth(t) { return t * t * (3 - 2 * t); }
