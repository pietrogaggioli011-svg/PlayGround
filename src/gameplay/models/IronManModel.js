// Armatura rossa e oro costruita con geometrie procedurali (nessun asset esterno).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HumanoidRig } from '../Rig.js';

export const IRONMAN_SKINS = {
  classic: { label: 'Classica', primary: 0x9c1111, secondary: 0xd9a441, glow: [0.7, 0.95, 1.25] },
  stealth: { label: 'Stealth', primary: 0x22262d, secondary: 0x7d858f, glow: [0.6, 1.0, 1.3] },
  silver: { label: 'Centurion', primary: 0xb9c0c8, secondary: 0x2d4f8f, glow: [0.6, 0.9, 1.3] },
};

export function buildIronMan(skinId = 'classic') {
  const skin = IRONMAN_SKINS[skinId] || IRONMAN_SKINS.classic;
  const rig = new HumanoidRig();
  const red = new THREE.MeshPhysicalMaterial({ color: skin.primary, metalness: 0.88, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const gold = new THREE.MeshPhysicalMaterial({ color: skin.secondary, metalness: 1, roughness: 0.27, clearcoat: 0.5, clearcoatRoughness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x25262a, metalness: 0.75, roughness: 0.45 });
  const glowColor = new THREE.Color(...skin.glow).multiplyScalar(2.4);
  const glow = new THREE.MeshBasicMaterial({ color: glowColor, toneMapped: true });
  const eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.8, 3.2) });

  const rb = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, r);
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);
  const M = (g, m) => new THREE.Mesh(g, m);

  // Bacino e addome
  rig.attach('hips', M(rb(0.34, 0.2, 0.22, 0.06), red), 0, 0.0, 0);
  rig.attach('hips', M(rb(0.36, 0.05, 0.235, 0.02), gold), 0, 0.08, 0);
  rig.attach('spine', M(rb(0.29, 0.22, 0.19, 0.06), gold), 0, 0.1, 0.005);
  for (let k = 0; k < 3; k++) rig.attach('spine', M(rb(0.2, 0.035, 0.03, 0.01), dark), 0, 0.03 + k * 0.06, 0.1);

  // Torace
  const chest = rig.attach('chest', M(rb(0.47, 0.34, 0.27, 0.08), red), 0, 0.14, 0);
  chest.scale.set(1, 1, 1);
  rig.attach('chest', M(rb(0.3, 0.2, 0.05, 0.03), gold), 0, 0.17, 0.12);
  const reactor = rig.attach('chest', M(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 20), glow), 0, 0.17, 0.152, Math.PI / 2);
  rig.attach('chest', M(new THREE.TorusGeometry(0.066, 0.012, 6, 20), dark), 0, 0.17, 0.152);
  rig.attach('chest', M(rb(0.32, 0.26, 0.1, 0.04), red), 0, 0.16, -0.15); // schiena
  rig.attach('chest', M(rb(0.12, 0.12, 0.04, 0.02), dark), 0.09, 0.13, -0.2);
  rig.attach('chest', M(rb(0.12, 0.12, 0.04, 0.02), dark), -0.09, 0.13, -0.2);

  // Collo e casco
  rig.attach('neck', M(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10), dark), 0, 0.0, 0);
  const helmet = rig.attach('head', M(new THREE.SphereGeometry(0.13, 20, 16), red), 0, 0.12, -0.005);
  helmet.scale.set(1, 1.16, 1.08);
  const face = rig.attach('head', M(new THREE.SphereGeometry(0.134, 20, 14, Math.PI / 2 - 0.95, 1.9, 0.55, 1.55), gold), 0, 0.12, 0.004);
  face.scale.set(1, 1.16, 1.08);
  face.rotation.y = 0;
  for (const s of [-1, 1]) {
    rig.attach('head', M(new THREE.BoxGeometry(0.05, 0.012, 0.01), eye), s * 0.045, 0.145, 0.142, 0, 0, s * -0.12);
  }
  rig.attach('head', M(new THREE.BoxGeometry(0.07, 0.006, 0.01), dark), 0, 0.055, 0.138);

  // Braccia
  const pods = [];
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    const pad = rig.attach(`uArm${side}`, M(new THREE.SphereGeometry(0.115, 14, 10), red), 0, -0.01, 0);
    pad.scale.set(1.05, 0.9, 1);
    const pod = rig.attach(`uArm${side}`, M(rb(0.08, 0.05, 0.12, 0.015), dark), sx * 0.02, 0.06, -0.02);
    pod.scale.setScalar(0.001);
    pods.push(pod);
    rig.attach(`uArm${side}`, M(cap(0.064, 0.18), gold), 0, -0.16, 0);
    rig.attach(`fArm${side}`, M(new THREE.SphereGeometry(0.06, 10, 8), dark), 0, 0, 0);
    rig.attach(`fArm${side}`, M(cap(0.072, 0.15), red), 0, -0.14, 0);
    rig.attach(`fArm${side}`, M(new THREE.CylinderGeometry(0.078, 0.07, 0.05, 12), gold), 0, -0.22, 0);
    rig.attach(`hand${side}`, M(rb(0.085, 0.11, 0.05, 0.015), red), 0, -0.055, 0);
    const palm = rig.attach(`hand${side}`, M(new THREE.CircleGeometry(0.026, 14), glow), 0, -0.05, -0.027, Math.PI);
    palm.userData.noShadow = true;
  }

  // Gambe
  for (const side of ['L', 'R']) {
    rig.attach(`thigh${side}`, M(cap(0.092, 0.28), red), 0, -0.23, 0);
    rig.attach(`thigh${side}`, M(rb(0.06, 0.2, 0.03, 0.01), gold), side === 'L' ? 0.085 : -0.085, -0.22, 0);
    rig.attach(`shin${side}`, M(new THREE.SphereGeometry(0.075, 10, 8), gold), 0, 0, 0.02);
    rig.attach(`shin${side}`, M(cap(0.078, 0.3), red), 0, -0.23, 0);
    rig.attach(`foot${side}`, M(rb(0.115, 0.1, 0.25, 0.03), red), 0, -0.03, 0.045);
    rig.attach(`foot${side}`, M(rb(0.118, 0.03, 0.12, 0.01), gold), 0, -0.0, 0.1);
    const t = rig.attach(`foot${side}`, M(new THREE.CircleGeometry(0.04, 14), glow), 0, -0.082, 0.0, Math.PI / 2);
    t.userData.noShadow = true;
  }

  rig.setShadows(true);
  return { rig, materials: { red, gold, dark, glow, eye }, glowColor, reactor, pods };
}
