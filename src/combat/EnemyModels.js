// Modelli procedurali dei nemici robotici. Ogni builder restituisce { root, parts, mats } dove parts
// contiene i nodi animati. Le parti statiche sono unite per materiale per ridurre le draw call.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function mats(baseColor = 0x3b4048, accent = 0x6a1010) {
  return {
    hull: new THREE.MeshStandardMaterial({ color: baseColor, metalness: 0.85, roughness: 0.38, emissive: 0x000000 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.7, roughness: 0.5, emissive: 0x000000 }),
    accent: new THREE.MeshStandardMaterial({ color: accent, metalness: 0.6, roughness: 0.35, emissive: 0x000000 }),
    eye: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.25, 0.12) }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 1.1, 0.2) }),
  };
}

class Builder {
  constructor(m) { this.m = m; this.buckets = new Map(); }
  add(node, mat, geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone());
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const key = node.uuid + '|' + mat;
    if (!this.buckets.has(key)) this.buckets.set(key, { node, mat, geos: [] });
    this.buckets.get(key).geos.push(g);
  }
  flush(shadow = true) {
    for (const { node, mat, geos } of this.buckets.values()) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), this.m[mat]);
      mesh.castShadow = shadow;
      mesh.receiveShadow = false;
      node.add(mesh);
    }
    this.buckets.clear();
  }
}
const rb = (w, h, d, r = 0.1) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));

export function buildDrone() {
  const m = mats(0x41474f, 0x7a1414);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const b = new Builder(m);
  b.add(body, 'hull', new THREE.SphereGeometry(0.75, 24, 16), [0, 0, 0], [0, 0, 0], [1.15, 0.6, 1.35]);
  b.add(body, 'accent', new THREE.SphereGeometry(0.77, 24, 12, 0, Math.PI * 2, 0, 0.9), [0, 0.02, 0], [0, 0, 0], [1.1, 0.62, 1.3]);
  b.add(body, 'dark', new THREE.CylinderGeometry(0.42, 0.5, 0.3, 16), [0, -0.38, 0]);
  b.add(body, 'dark', new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8), [0.18, -0.45, 0.55], [Math.PI / 2, 0, 0]);
  b.add(body, 'dark', new THREE.CylinderGeometry(0.07, 0.07, 0.9, 8), [-0.18, -0.45, 0.55], [Math.PI / 2, 0, 0]);
  const rotors = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * 1.25, z = Math.sin(a) * 1.25;
    b.add(body, 'hull', rb(1.1, 0.12, 0.22, 0.05), [x * 0.5, 0.05, z * 0.5], [0, -a, 0]);
    b.add(body, 'dark', new THREE.TorusGeometry(0.5, 0.07, 8, 24), [x, 0.08, z], [Math.PI / 2, 0, 0]);
    const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 0.1), new THREE.MeshStandardMaterial({ color: 0x777b80, metalness: 0.6, roughness: 0.4, transparent: true, opacity: 0.55 }));
    rotor.position.set(x, 0.1, z);
    body.add(rotor);
    rotors.push(rotor);
  }
  b.flush();
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), m.eye);
  eye.position.set(0, 0.02, 0.98);
  body.add(eye);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), m.glow);
  light.position.set(0, -0.55, 0); body.add(light);
  root.scale.setScalar(1.25);
  return { root, parts: { body, rotors, eye }, mats: m, radius: 2.0 };
}

export function buildGunship() {
  const m = mats(0x353a41, 0x5a1212);
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const b = new Builder(m);
  const prof = [[0.01, 4.2], [0.6, 3.4], [1.1, 1.8], [1.3, 0], [1.2, -2.0], [0.8, -3.6], [0.01, -4.0]].map(([r, y]) => new THREE.Vector2(r, y));
  const fus = new THREE.LatheGeometry(prof, 20); fus.rotateX(Math.PI / 2);
  b.add(body, 'hull', fus, [0, 0, 0], [0, 0, 0], [1, 0.7, 1]);
  for (const sx of [1, -1]) {
    const wing = new THREE.Shape();
    wing.moveTo(0, 1.6); wing.lineTo(4.8 * sx, -0.6); wing.lineTo(4.8 * sx, -1.6); wing.lineTo(0, -1.8); wing.closePath();
    const wg = new THREE.ExtrudeGeometry(wing, { depth: 0.18, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 });
    wg.rotateX(Math.PI / 2);
    b.add(body, 'hull', wg, [0, 0.1, 0]);
    b.add(body, 'dark', new THREE.CylinderGeometry(0.5, 0.6, 2.6, 16), [3.2 * sx, 0, -1.2], [Math.PI / 2, 0, 0]);
    b.add(body, 'accent', rb(0.3, 0.6, 1.6, 0.08), [4.7 * sx, 0.3, -1.1]);
    b.add(body, 'dark', new THREE.CylinderGeometry(0.1, 0.1, 1.6, 8), [1.3 * sx, -0.5, 2.4], [Math.PI / 2, 0, 0]);
  }
  b.add(body, 'accent', rb(0.9, 0.9, 2.2, 0.2), [0, 0.55, 0.6]);
  b.add(body, 'hull', rb(0.18, 1.6, 1.6, 0.06), [0, 0.9, -2.8], [0.3, 0, 0]);
  b.flush();
  const visor = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.18, 0.6, 2, 0.06), m.eye);
  visor.position.set(0, 0.75, 1.75); body.add(visor);
  const engines = [];
  for (const sx of [1, -1]) {
    const e = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), m.glow);
    e.position.set(3.2 * sx, 0, -2.52); e.rotation.y = Math.PI; body.add(e); engines.push(e);
  }
  return { root, parts: { body, engines }, mats: m, radius: 4.5 };
}

export function buildWalker() {
  const m = mats(0x4a463f, 0x6b5212);
  const root = new THREE.Group();
  const hull = new THREE.Group(); hull.position.y = 4.2; root.add(hull);
  const turret = new THREE.Group(); turret.position.y = 1.0; hull.add(turret);
  const b = new Builder(m);
  b.add(hull, 'hull', rb(3.6, 1.6, 4.2, 0.4));
  b.add(hull, 'dark', rb(3.0, 0.4, 3.6, 0.15), [0, -0.9, 0]);
  b.add(turret, 'hull', rb(2.2, 1.1, 2.4, 0.3));
  b.add(turret, 'accent', rb(1.6, 0.25, 1.9, 0.1), [0, 0.6, -0.1]);
  for (const sx of [1, -1]) b.add(turret, 'dark', new THREE.CylinderGeometry(0.16, 0.2, 2.8, 10), [0.55 * sx, 0, 2.2], [Math.PI / 2, 0, 0]);
  const legs = [];
  const upperGeo = rb(0.45, 3.0, 0.45, 0.12); upperGeo.translate(0, -1.5, 0);
  const lowerGeo = rb(0.38, 3.6, 0.38, 0.12); lowerGeo.translate(0, -1.8, 0);
  for (let i = 0; i < 4; i++) {
    const sx = i % 2 ? 1 : -1, sz = i < 2 ? 1 : -1;
    const hip = new THREE.Group(); hip.position.set(1.6 * sx, -0.3, 1.7 * sz); hull.add(hip);
    const knee = new THREE.Group(); knee.position.y = -3.0; hip.add(knee);
    b.add(hip, 'hull', upperGeo);
    b.add(hip, 'dark', new THREE.SphereGeometry(0.45, 12, 8));
    b.add(knee, 'dark', new THREE.SphereGeometry(0.38, 12, 8));
    b.add(knee, 'hull', lowerGeo);
    b.add(knee, 'dark', rb(0.9, 0.25, 0.9, 0.1), [0, -3.6, 0]);
    legs.push({ hip, knee, sx, sz, phase: i === 0 || i === 3 ? 0 : Math.PI });
  }
  b.flush();
  const eye = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.18, 0.1, 2, 0.05), m.eye);
  eye.position.set(0, 0.15, 1.22); turret.add(eye);
  return { root, parts: { hull, turret, legs, eye }, mats: m, radius: 3.8 };
}

export function buildTitan() {
  const m = mats(0x2e3238, 0x7a1010);
  m.core = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.6, 0.15) });
  const root = new THREE.Group();
  const pelvis = new THREE.Group(); pelvis.position.y = 13; root.add(pelvis);
  const torso = new THREE.Group(); torso.position.y = 2; pelvis.add(torso);
  const head = new THREE.Group(); head.position.y = 9.5; torso.add(head);
  const b = new Builder(m);
  b.add(pelvis, 'hull', rb(7, 3, 4.5, 0.8));
  b.add(pelvis, 'dark', rb(5, 2, 3.6, 0.5), [0, -1.4, 0]);
  b.add(torso, 'hull', rb(11, 8, 6.5, 1.4), [0, 4.5, 0]);
  b.add(torso, 'accent', rb(8.5, 3, 1.2, 0.5), [0, 6.2, 3.1]);
  b.add(torso, 'dark', rb(6, 4, 1, 0.4), [0, 2.8, 3.2]);
  b.add(torso, 'hull', rb(5, 6, 3, 0.8), [0, 5, -4]);
  for (const sx of [1, -1]) {
    b.add(torso, 'accent', rb(4, 2.4, 5, 0.8), [6.2 * sx, 8.2, 0], [0, 0, -0.25 * sx]);
    b.add(torso, 'dark', new THREE.CylinderGeometry(0.6, 0.8, 3, 10), [1.6 * sx, 6, -5.8], [Math.PI / 2, 0, 0]);
  }
  b.add(head, 'hull', rb(3.2, 2.4, 3.2, 0.6));
  b.add(head, 'dark', rb(2.6, 0.9, 0.5, 0.2), [0, 0.1, 1.5]);
  const arms = [];
  for (const sx of [1, -1]) {
    const sh = new THREE.Group(); sh.position.set(7.2 * sx, 7, 0); torso.add(sh);
    const el = new THREE.Group(); el.position.y = -6; sh.add(el);
    b.add(sh, 'dark', new THREE.SphereGeometry(1.6, 14, 10));
    const ua = rb(2.2, 6, 2.2, 0.5); ua.translate(0, -3, 0);
    b.add(sh, 'hull', ua);
    b.add(el, 'dark', new THREE.SphereGeometry(1.3, 12, 8));
    const fa = rb(3, 6.5, 3, 0.6); fa.translate(0, -3.4, 0);
    b.add(el, 'hull', fa);
    // Cannone sull'avambraccio.
    b.add(el, 'dark', new THREE.CylinderGeometry(0.7, 0.9, 5, 12), [0, -6.5, 0.4]);
    b.add(el, 'accent', new THREE.TorusGeometry(1.0, 0.25, 8, 16), [0, -8.6, 0.4], [Math.PI / 2, 0, 0]);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, -9.2, 0.4); el.add(muzzle);
    arms.push({ sh, el, sx, muzzle });
  }
  const legs = [];
  for (const sx of [1, -1]) {
    const hip = new THREE.Group(); hip.position.set(2.6 * sx, -1.2, 0); pelvis.add(hip);
    const knee = new THREE.Group(); knee.position.y = -6.2; hip.add(knee);
    const th = rb(3, 6.5, 3.2, 0.7); th.translate(0, -3, 0);
    b.add(hip, 'hull', th);
    b.add(hip, 'dark', new THREE.SphereGeometry(1.7, 14, 10));
    b.add(knee, 'dark', new THREE.SphereGeometry(1.4, 12, 8));
    const sh = rb(2.6, 6.2, 2.8, 0.6); sh.translate(0, -3.2, 0);
    b.add(knee, 'hull', sh);
    b.add(knee, 'accent', rb(2.0, 3, 0.8, 0.3), [0, -2.4, 1.5]);
    b.add(knee, 'dark', rb(3.4, 1.0, 5.2, 0.35), [0, -6.3, 0.9]);
    legs.push({ hip, knee, sx });
  }
  b.flush();
  const core = new THREE.Mesh(new THREE.SphereGeometry(1.3, 20, 14), m.core);
  core.position.set(0, 5.4, 3.35); core.scale.z = 0.5;
  torso.add(core);
  const visor = new THREE.Mesh(new RoundedBoxGeometry(2.4, 0.45, 0.3, 2, 0.1), m.eye);
  visor.position.set(0, 0.15, 1.72); head.add(visor);
  const pods = [];
  for (const sx of [1, -1]) {
    const pod = new THREE.Object3D(); pod.position.set(6.2 * sx, 10, 0); torso.add(pod); pods.push(pod);
  }
  return { root, parts: { pelvis, torso, head, arms, legs, core, visor, pods }, mats: m, radius: 9 };
}
