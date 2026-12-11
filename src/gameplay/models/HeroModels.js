// Modelli procedurali di Hulk, Thor e Captain America (nessun asset esterno).
// Ogni modello è un HumanoidRig con mesh agganciate alle articolazioni, più oggetti speciali
// (martello, scudo, mantello) che il codice dell'eroe può staccare e animare.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HumanoidRig } from '../Rig.js';

const rb = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const cap = (r, l, s = 12) => new THREE.CapsuleGeometry(r, l, 5, s);
const sph = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const cyl = (rt, rb_, h, s = 14) => new THREE.CylinderGeometry(rt, rb_, h, s);
const M = (g, m) => new THREE.Mesh(g, m);

function starShape(outer, inner) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

export const HERO_SKINS = {
  hulk: {
    classic: { label: 'Classico', skin: 0x3b6b25, shorts: 0x4a2a6e, hair: 0x15170f, eye: [0.6, 1.8, 0.5] },
    grey: { label: 'Grigio', skin: 0x7d8084, shorts: 0x3a3a46, hair: 0x101010, eye: [1.6, 1.6, 1.4] },
  },
  thor: {
    classic: { label: 'Classico', armor: 0x262b36, discs: 0xc9ced6, cape: 0x931616, hair: 0xd9b45c, skin: 0xe2b597 },
    dark: { label: 'Guerriero', armor: 0x1b1b1f, discs: 0x9aa0aa, cape: 0x2c2f3a, hair: 0xb48a3c, skin: 0xd9a888 },
  },
  captain: {
    classic: { label: 'Classico', suit: 0x1f3c82, red: 0xa71d27, white: 0xe9e9ee, belt: 0x5d3c22, skin: 0xe2b597 },
    stealth: { label: 'Stealth', suit: 0x1d2433, red: 0x3a4150, white: 0xb8c0cc, belt: 0x2a2a2a, skin: 0xe2b597 },
  },
};

// ---------------------------------------------------------------- Hulk
export function buildHulk(skinId = 'classic') {
  const S = HERO_SKINS.hulk[skinId] || HERO_SKINS.hulk.classic;
  const rig = new HumanoidRig({
    hipsY: 0.98, spine: 0.13, chest: 0.24, neck: 0.36, head: 0.04,
    shoulderX: 0.37, shoulderY: 0.25, uArm: 0.33, fArm: 0.31, hipX: 0.15, thigh: 0.45, shin: 0.44,
  });
  const skin = new THREE.MeshPhysicalMaterial({ color: S.skin, roughness: 0.5, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.7, sheen: 0.25, sheenColor: new THREE.Color(0.35, 0.55, 0.3), sheenRoughness: 0.7 });
  const shorts = new THREE.MeshStandardMaterial({ color: S.shorts, roughness: 0.92 });
  const hair = new THREE.MeshStandardMaterial({ color: S.hair, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2a14, roughness: 0.7 });
  const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(...S.eye) });

  // bacino e pantaloncini strappati
  rig.attach('hips', M(rb(0.56, 0.3, 0.38, 0.1), shorts), 0, -0.02, 0);
  for (const [x, z] of [[0.2, 0.12], [-0.18, 0.14], [0.05, -0.17], [-0.22, -0.1]]) rig.attach('hips', M(rb(0.09, 0.06, 0.05, 0.015), shorts), x, -0.17, z, 0, 0, 0.4);
  // addome con addominali scolpiti
  rig.attach('spine', M(rb(0.5, 0.34, 0.36, 0.12), skin), 0, 0.08, 0);
  for (let r = 0; r < 3; r++) for (const sx of [-1, 1]) rig.attach('spine', M(rb(0.1, 0.075, 0.05, 0.025), skin), sx * 0.065, 0.0 + r * 0.085, 0.175);
  // torace enorme: pettorali, trapezi, dorsali
  const torso = rig.attach('chest', M(sph(0.36, 20, 16), skin), 0, 0.16, -0.02);
  torso.scale.set(1.32, 0.95, 0.88);
  for (const sx of [-1, 1]) {
    const pec = rig.attach('chest', M(sph(0.18, 16, 12), skin), sx * 0.15, 0.2, 0.16);
    pec.scale.set(1.15, 0.78, 0.6);
    const trap = rig.attach('chest', M(sph(0.16, 14, 10), skin), sx * 0.19, 0.38, -0.04);
    trap.scale.set(1.2, 0.7, 1);
    const lat = rig.attach('chest', M(sph(0.17, 14, 10), skin), sx * 0.3, 0.06, -0.08);
    lat.scale.set(0.8, 1.2, 0.9);
  }
  // collo e testa
  rig.attach('neck', M(cyl(0.12, 0.16, 0.16, 14), skin), 0, 0.02, 0);
  const head = rig.attach('head', M(sph(0.15, 18, 14), skin), 0, 0.15, 0.01);
  head.scale.set(1, 1.05, 1.05);
  rig.attach('head', M(rb(0.27, 0.07, 0.1, 0.03), skin), 0, 0.2, 0.1); // arcata sopracciliare
  rig.attach('head', M(rb(0.25, 0.12, 0.18, 0.05), skin), 0, 0.05, 0.06); // mascella
  const hairCap = rig.attach('head', M(new THREE.SphereGeometry(0.158, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hair), 0, 0.17, -0.015);
  hairCap.scale.set(1.02, 1.0, 1.08);
  rig.attach('head', M(rb(0.26, 0.12, 0.06, 0.03), hair), 0, 0.17, -0.14);
  for (const sx of [-1, 1]) rig.attach('head', M(rb(0.045, 0.016, 0.01, 0.005), eye), sx * 0.055, 0.165, 0.152, 0, 0, sx * -0.18);
  rig.attach('head', M(rb(0.08, 0.012, 0.01, 0.004), dark), 0, 0.075, 0.155);

  // braccia possenti
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    const delt = rig.attach(`uArm${side}`, M(sph(0.19, 16, 12), skin), sx * 0.02, -0.02, 0);
    delt.scale.set(1.05, 1, 1.05);
    const bic = rig.attach(`uArm${side}`, M(cap(0.135, 0.2), skin), 0, -0.18, 0.02);
    bic.scale.set(1, 1, 1.1);
    rig.attach(`fArm${side}`, M(sph(0.12, 12, 10), skin), 0, 0, 0);
    const fore = rig.attach(`fArm${side}`, M(cyl(0.135, 0.095, 0.3, 14), skin), 0, -0.15, 0);
    fore.scale.set(1, 1, 1.12);
    rig.attach(`hand${side}`, M(rb(0.2, 0.19, 0.17, 0.06), skin), 0, -0.08, 0.01);
    rig.attach(`hand${side}`, M(rb(0.19, 0.05, 0.06, 0.02), skin), 0, -0.11, 0.08);
  }
  // gambe
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    rig.attach(`thigh${side}`, M(cyl(0.19, 0.17, 0.24, 14), shorts), 0, -0.08, 0);
    rig.attach(`thigh${side}`, M(rb(0.08, 0.06, 0.05, 0.02), shorts), sx * 0.12, -0.21, 0.08, 0, 0, sx * 0.6);
    rig.attach(`thigh${side}`, M(cap(0.15, 0.24), skin), 0, -0.25, 0);
    rig.attach(`shin${side}`, M(sph(0.12, 12, 10), skin), 0, 0, 0.02);
    rig.attach(`shin${side}`, M(cap(0.115, 0.26), skin), 0, -0.21, 0);
    const calf = rig.attach(`shin${side}`, M(sph(0.12, 12, 10), skin), 0, -0.14, -0.06);
    calf.scale.set(0.95, 1.4, 0.9);
    rig.attach(`foot${side}`, M(rb(0.17, 0.1, 0.3, 0.05), skin), 0, -0.035, 0.06);
  }
  rig.setShadows(true);
  return { rig, materials: { skin, shorts, hair, eye }, eye, skinColor: new THREE.Color(S.skin) };
}

// ---------------------------------------------------------------- Thor
export function buildThor(skinId = 'classic') {
  const S = HERO_SKINS.thor[skinId] || HERO_SKINS.thor.classic;
  const rig = new HumanoidRig({ shoulderX: 0.27, chest: 0.23, uArm: 0.31, fArm: 0.28 });
  const armor = new THREE.MeshPhysicalMaterial({ color: S.armor, metalness: 0.7, roughness: 0.38, clearcoat: 0.4 });
  const discs = new THREE.MeshPhysicalMaterial({ color: S.discs, metalness: 1, roughness: 0.22, clearcoat: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: S.skin, roughness: 0.6 });
  const hair = new THREE.MeshStandardMaterial({ color: S.hair, roughness: 0.75 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x2e241c, roughness: 0.8 });
  const capeMat = new THREE.MeshStandardMaterial({ color: S.cape, roughness: 0.85, side: THREE.DoubleSide });
  const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.1, 1.4) });
  const steel = new THREE.MeshPhysicalMaterial({ color: 0x8e949c, metalness: 1, roughness: 0.3, clearcoat: 0.5 });

  // bacino, cintura, gonnellino
  rig.attach('hips', M(rb(0.36, 0.22, 0.24, 0.06), armor), 0, 0, 0);
  rig.attach('hips', M(rb(0.38, 0.07, 0.26, 0.02), leather), 0, 0.09, 0);
  rig.attach('hips', M(cyl(0.035, 0.035, 0.02, 12), discs), 0, 0.09, 0.135, Math.PI / 2);
  rig.attach('spine', M(rb(0.32, 0.24, 0.21, 0.07), armor), 0, 0.1, 0);
  // corazza con dischi
  rig.attach('chest', M(rb(0.5, 0.36, 0.29, 0.1), armor), 0, 0.15, 0);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    rig.attach('chest', M(cyl(0.05, 0.05, 0.025, 18), discs), (c - 1) * 0.12, 0.1 + r * 0.12, 0.15, Math.PI / 2);
  }
  for (const sx of [-1, 1]) {
    const pad = rig.attach('chest', M(sph(0.1, 12, 10), armor), sx * 0.25, 0.3, 0);
    pad.scale.set(1.2, 0.7, 1);
  }
  // testa, capelli, barba
  rig.attach('neck', M(cyl(0.065, 0.075, 0.11, 10), skin), 0, 0, 0);
  const head = rig.attach('head', M(sph(0.125, 18, 14), skin), 0, 0.12, 0);
  head.scale.set(0.95, 1.12, 1.02);
  const hairTop = rig.attach('head', M(new THREE.SphereGeometry(0.135, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair), 0, 0.14, -0.01);
  hairTop.scale.set(1.02, 1.08, 1.08);
  const hairBack = rig.attach('head', M(rb(0.26, 0.3, 0.1, 0.04), hair), 0, 0.02, -0.09);
  hairBack.rotation.x = 0.15;
  rig.attach('head', M(rb(0.17, 0.08, 0.08, 0.035), hair), 0, 0.03, 0.08); // barba
  for (const sx of [-1, 1]) rig.attach('head', M(rb(0.03, 0.012, 0.01, 0.004), eye), sx * 0.042, 0.14, 0.122);
  // braccia: bicipiti scoperti e bracciali d'acciaio
  for (const side of ['L', 'R']) {
    rig.attach(`uArm${side}`, M(sph(0.1, 12, 10), armor), 0, -0.01, 0);
    rig.attach(`uArm${side}`, M(cap(0.07, 0.17), skin), 0, -0.17, 0);
    rig.attach(`fArm${side}`, M(sph(0.06, 10, 8), skin), 0, 0, 0);
    rig.attach(`fArm${side}`, M(cyl(0.078, 0.068, 0.22, 14), steel), 0, -0.15, 0);
    rig.attach(`hand${side}`, M(rb(0.085, 0.1, 0.06, 0.02), skin), 0, -0.055, 0);
  }
  for (const side of ['L', 'R']) {
    rig.attach(`thigh${side}`, M(cap(0.095, 0.29), armor), 0, -0.23, 0);
    rig.attach(`shin${side}`, M(sph(0.07, 10, 8), armor), 0, 0, 0.02);
    rig.attach(`shin${side}`, M(cap(0.085, 0.28), leather), 0, -0.22, 0);
    rig.attach(`shin${side}`, M(cyl(0.092, 0.09, 0.06, 12), steel), 0, -0.1, 0);
    rig.attach(`foot${side}`, M(rb(0.12, 0.1, 0.25, 0.03), leather), 0, -0.03, 0.045);
  }

  // mantello: tre segmenti agganciati alle spalle, animati dall'eroe
  const cape = [];
  let parent = rig.j.chest;
  let y = 0.33;
  // ogni pannello è un arco di cilindro aperto: il tessuto avvolge la schiena e si allarga verso il basso
  const radii = [0.25, 0.28, 0.31, 0.35];
  const arc = 2.1;
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, y, i === 0 ? -0.1 : 0);
    parent.add(seg);
    const h = 0.42;
    const geo = new THREE.CylinderGeometry(radii[i], radii[i + 1], h + 0.03, 10, 2, true, Math.PI - arc / 2, arc);
    const cloth = M(geo, capeMat);
    cloth.position.set(0, -h / 2, radii[0] * Math.cos(arc / 2));
    seg.add(cloth);
    cape.push(seg);
    parent = seg;
    y = -h;
  }
  for (const sx of [-1, 1]) rig.attach('chest', M(cyl(0.04, 0.04, 0.03, 14), discs), sx * 0.2, 0.32, -0.12, Math.PI / 2);

  // martello: impugnatura in mano, testa in basso
  const hammer = new THREE.Group();
  const headGeo = rb(0.17, 0.17, 0.3, 0.025);
  const hHead = M(headGeo, steel);
  hHead.position.set(0, -0.36, 0);
  hammer.add(hHead);
  for (const z of [-0.155, 0.155]) { const face = M(rb(0.18, 0.18, 0.012, 0.01), discs); face.position.set(0, -0.36, z); hammer.add(face); }
  const band = M(rb(0.176, 0.05, 0.305, 0.01), discs);
  band.position.set(0, -0.36, 0);
  hammer.add(band);
  const handle = M(cyl(0.022, 0.022, 0.34, 10), leather);
  handle.position.set(0, -0.12, 0);
  hammer.add(handle);
  const pommel = M(cyl(0.03, 0.03, 0.03, 10), steel);
  pommel.position.set(0, 0.05, 0);
  hammer.add(pommel);
  const tip = new THREE.Object3D(); // punto della testa per scie e impatti
  tip.position.set(0, -0.36, 0);
  hammer.add(tip);
  hammer.position.set(0, -0.06, 0.02);
  rig.j.handR.add(hammer);
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.8, 3.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const aura = M(sph(0.26, 14, 10), glow);
  aura.position.set(0, -0.36, 0);
  aura.userData.noShadow = true;
  hammer.add(aura);

  rig.setShadows(true);
  capeMat.side = THREE.DoubleSide;
  return { rig, materials: { armor, discs, skin, hair, capeMat, eye, steel }, cape, hammer, hammerTip: tip, hammerAura: aura, eye };
}

// ---------------------------------------------------------------- Captain America
export function buildCaptain(skinId = 'classic') {
  const S = HERO_SKINS.captain[skinId] || HERO_SKINS.captain.classic;
  const rig = new HumanoidRig({ shoulderX: 0.255 });
  const suit = new THREE.MeshPhysicalMaterial({ color: S.suit, roughness: 0.62, metalness: 0.05, sheen: 0.5, sheenColor: new THREE.Color(0.4, 0.5, 0.9), sheenRoughness: 0.5 });
  const red = new THREE.MeshStandardMaterial({ color: S.red, roughness: 0.55 });
  const white = new THREE.MeshStandardMaterial({ color: S.white, roughness: 0.5 });
  const belt = new THREE.MeshStandardMaterial({ color: S.belt, roughness: 0.75 });
  const skin = new THREE.MeshStandardMaterial({ color: S.skin, roughness: 0.6 });
  const metal = new THREE.MeshPhysicalMaterial({ color: 0xc4c8cf, metalness: 1, roughness: 0.3 });

  rig.attach('hips', M(rb(0.33, 0.2, 0.22, 0.06), suit), 0, 0, 0);
  rig.attach('hips', M(rb(0.35, 0.065, 0.24, 0.02), belt), 0, 0.08, 0);
  rig.attach('hips', M(rb(0.06, 0.05, 0.02, 0.008), metal), 0, 0.08, 0.125);
  for (const sx of [-1, 1]) rig.attach('hips', M(rb(0.07, 0.07, 0.05, 0.015), belt), sx * 0.13, 0.05, 0.1);
  // addome a strisce bianche e rosse
  rig.attach('spine', M(rb(0.29, 0.24, 0.19, 0.07), white), 0, 0.1, 0);
  for (let i = -2; i <= 2; i++) rig.attach('spine', M(rb(0.035, 0.25, 0.2, 0.012), red), i * 0.06, 0.1, 0.0);
  // torace blu con stella
  rig.attach('chest', M(rb(0.46, 0.34, 0.26, 0.09), suit), 0, 0.15, 0);
  const star = M(new THREE.ExtrudeGeometry(starShape(0.085, 0.034), { depth: 0.012, bevelEnabled: false }), white);
  rig.attach('chest', star, 0, 0.17, 0.128);
  for (const sx of [-1, 1]) rig.attach('chest', M(rb(0.025, 0.3, 0.022, 0.008), belt), sx * 0.13, 0.16, 0.13, 0, 0, sx * 0.12);
  // testa con elmetto
  rig.attach('neck', M(cyl(0.062, 0.07, 0.1, 10), suit), 0, 0, 0);
  const face = rig.attach('head', M(sph(0.12, 18, 14), skin), 0, 0.11, 0.005);
  face.scale.set(0.95, 1.1, 1.02);
  const helmet = rig.attach('head', M(new THREE.SphereGeometry(0.132, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), suit), 0, 0.125, -0.005);
  helmet.scale.set(1.0, 1.12, 1.08);
  const mask = rig.attach('head', M(new THREE.SphereGeometry(0.131, 20, 10, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.3, Math.PI * 0.18), suit), 0, 0.125, 0.0);
  mask.scale.set(1.0, 1.12, 1.08);
  // "A" bianca sulla fronte e alette laterali
  rig.attach('head', M(rb(0.012, 0.06, 0.008, 0.003), white), -0.012, 0.21, 0.122, 0, 0, -0.3);
  rig.attach('head', M(rb(0.012, 0.06, 0.008, 0.003), white), 0.012, 0.21, 0.122, 0, 0, 0.3);
  rig.attach('head', M(rb(0.025, 0.008, 0.008, 0.003), white), 0, 0.203, 0.124);
  for (const sx of [-1, 1]) {
    const wing = rig.attach('head', M(rb(0.008, 0.045, 0.07, 0.004), white), sx * 0.132, 0.16, -0.01, 0.35, 0, 0);
    wing.rotation.z = sx * 0.12;
  }
  // braccia: guanti rossi
  for (const side of ['L', 'R']) {
    rig.attach(`uArm${side}`, M(sph(0.095, 12, 10), suit), 0, -0.01, 0);
    rig.attach(`uArm${side}`, M(cap(0.068, 0.17), suit), 0, -0.16, 0);
    rig.attach(`fArm${side}`, M(sph(0.058, 10, 8), suit), 0, 0, 0);
    rig.attach(`fArm${side}`, M(cap(0.062, 0.08), suit), 0, -0.07, 0);
    rig.attach(`fArm${side}`, M(cyl(0.078, 0.066, 0.14, 12), red), 0, -0.19, 0);
    rig.attach(`hand${side}`, M(rb(0.08, 0.1, 0.055, 0.02), red), 0, -0.055, 0);
  }
  // gambe e stivali
  for (const side of ['L', 'R']) {
    rig.attach(`thigh${side}`, M(cap(0.088, 0.29), suit), 0, -0.23, 0);
    rig.attach(`shin${side}`, M(sph(0.068, 10, 8), suit), 0, 0, 0.02);
    rig.attach(`shin${side}`, M(cap(0.07, 0.12), suit), 0, -0.08, 0);
    rig.attach(`shin${side}`, M(cyl(0.085, 0.075, 0.26, 12), red), 0, -0.3, 0);
    rig.attach(`foot${side}`, M(rb(0.11, 0.1, 0.24, 0.03), red), 0, -0.03, 0.045);
  }

  // scudo: dischi concentrici leggermente bombati, stella al centro
  const shield = new THREE.Group();
  const shieldMetal = (c) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.55, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const rings = [[0.36, S.red, 0], [0.29, S.white, 0.008], [0.22, S.red, 0.016], [0.15, S.suit, 0.024]];
  for (const [r, c, z] of rings) {
    const disc = M(cyl(r, r, 0.03, 40), shieldMetal(c));
    disc.rotation.x = Math.PI / 2;
    disc.position.z = z;
    shield.add(disc);
  }
  const rim = M(new THREE.TorusGeometry(0.36, 0.012, 8, 48), metal);
  shield.add(rim);
  const sStar = M(new THREE.ExtrudeGeometry(starShape(0.13, 0.052), { depth: 0.02, bevelEnabled: false }), shieldMetal(S.white));
  sStar.position.z = 0.03;
  shield.add(sStar);
  const back = M(cyl(0.355, 0.355, 0.01, 40), metal);
  back.rotation.x = Math.PI / 2;
  back.position.z = -0.018;
  shield.add(back);
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const shine = M(new THREE.CircleGeometry(0.4, 32), glow);
  shine.position.z = 0.05;
  shine.userData.noShadow = true;
  shield.add(shine);
  // sull'avambraccio sinistro, rivolto verso l'esterno
  const mount = new THREE.Group();
  mount.position.set(0.09, -0.16, 0);
  mount.rotation.set(0, Math.PI / 2, 0);
  rig.j.fArmL.add(mount);
  mount.add(shield);
  rig.setShadows(true);
  return { rig, materials: { suit, red, white, belt, skin }, shield, shieldMount: mount, shieldShine: shine };
}
