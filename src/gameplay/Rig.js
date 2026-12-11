// Rig umanoide procedurale + animatore a pose smorzate.
// Le animazioni sono pose bersaglio: le articolazioni le inseguono con una molla smorzata,
// così ogni movimento ha anticipazione, impatto e recupero senza scatti robotici.
import * as THREE from 'three';
import { damp } from '../core/MathUtils.js';

export const JOINTS = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'uArmL', 'fArmL', 'handL', 'uArmR', 'fArmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
];

export const DEFAULT_DIMS = {
  hipsY: 1.02, spine: 0.12, chest: 0.22, neck: 0.3, head: 0.06,
  shoulderX: 0.25, shoulderY: 0.24, uArm: 0.3, fArm: 0.28,
  hipX: 0.11, thigh: 0.47, shin: 0.47,
};

export class HumanoidRig {
  constructor(dims = {}) {
    const d = { ...DEFAULT_DIMS, ...dims };
    this.dims = d;
    this.root = new THREE.Group(); // ai piedi, ruota in yaw
    this.body = new THREE.Group(); // perno all'altezza del bacino: inclinazione e rollio
    this.body.position.y = d.hipsY;
    this.root.add(this.body);
    const j = {};
    const make = (name, parent, x, y, z) => {
      const g = new THREE.Group();
      g.name = name;
      g.position.set(x, y, z);
      g.rotation.order = 'YXZ';
      parent.add(g);
      j[name] = g;
      return g;
    };
    make('hips', this.body, 0, 0, 0);
    make('spine', j.hips, 0, d.spine, 0);
    make('chest', j.spine, 0, d.chest, 0);
    make('neck', j.chest, 0, d.neck, 0);
    make('head', j.neck, 0, d.head, 0);
    make('uArmL', j.chest, d.shoulderX, d.shoulderY, 0);
    make('fArmL', j.uArmL, 0, -d.uArm, 0);
    make('handL', j.fArmL, 0, -d.fArm, 0);
    make('uArmR', j.chest, -d.shoulderX, d.shoulderY, 0);
    make('fArmR', j.uArmR, 0, -d.uArm, 0);
    make('handR', j.fArmR, 0, -d.fArm, 0);
    make('thighL', j.hips, d.hipX, 0, 0);
    make('shinL', j.thighL, 0, -d.thigh, 0);
    make('footL', j.shinL, 0, -d.shin, 0);
    make('thighR', j.hips, -d.hipX, 0, 0);
    make('shinR', j.thighR, 0, -d.thigh, 0);
    make('footR', j.shinR, 0, -d.shin, 0);
    this.j = j;
  }

  // Aggiunge una mesh a un'articolazione con offset locale.
  attach(joint, mesh, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    this.j[joint].add(mesh);
    return mesh;
  }

  setShadows(cast) {
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = cast && !o.userData.noShadow; o.receiveShadow = false; } });
  }
}

// Posa: { joint: [x, y, z] } + opzionali offsetY (abbassamento bacino).
export class Animator {
  constructor(rig) {
    this.rig = rig;
    this.target = {};
    for (const n of JOINTS) this.target[n] = [0, 0, 0];
    this.offsetY = 0;
    this.targetOffsetY = 0;
    this.lambda = 14;
    this.overrideLambda = {}; // lambda specifiche per articolazione in questo frame
  }

  clear() {
    for (const n of JOINTS) { const t = this.target[n]; t[0] = 0; t[1] = 0; t[2] = 0; }
    this.targetOffsetY = 0;
    this.overrideLambda = {};
  }

  // Applica una posa con peso (1 = sostituisce).
  apply(pose, w = 1) {
    for (const n in pose) {
      if (n === 'offsetY') { this.targetOffsetY += (pose.offsetY - this.targetOffsetY) * w; continue; }
      const t = this.target[n];
      const p = pose[n];
      if (!t) continue;
      t[0] += (p[0] - t[0]) * w;
      t[1] += (p[1] - t[1]) * w;
      t[2] += (p[2] - t[2]) * w;
    }
  }

  // Aggiunge rotazioni (per respiro, rinculo, ecc.).
  add(pose, w = 1) {
    for (const n in pose) {
      if (n === 'offsetY') { this.targetOffsetY += pose.offsetY * w; continue; }
      const t = this.target[n];
      if (!t) continue;
      t[0] += pose[n][0] * w; t[1] += pose[n][1] * w; t[2] += pose[n][2] * w;
    }
  }

  setLambda(joints, lambda) { for (const n of joints) this.overrideLambda[n] = lambda; }

  update(dt) {
    const j = this.rig.j;
    for (const n of JOINTS) {
      const l = this.overrideLambda[n] || this.lambda;
      const t = this.target[n];
      const r = j[n].rotation;
      r.x = damp(r.x, t[0], l, dt);
      r.y = damp(r.y, t[1], l, dt);
      r.z = damp(r.z, t[2], l, dt);
    }
    this.offsetY = damp(this.offsetY, this.targetOffsetY, this.lambda, dt);
    this.rig.body.position.y = this.rig.dims.hipsY + this.offsetY;
  }

  // Salta direttamente alla posa (al respawn).
  snap() {
    const j = this.rig.j;
    for (const n of JOINTS) j[n].rotation.set(this.target[n][0], this.target[n][1], this.target[n][2]);
    this.offsetY = this.targetOffsetY;
  }
}

// Posa speculare: scambia lato sinistro/destro e inverte y/z.
export function mirror(pose) {
  const out = {};
  for (const k in pose) {
    if (k === 'offsetY') { out[k] = pose[k]; continue; }
    const p = pose[k];
    let name = k;
    if (k.endsWith('L')) name = k.slice(0, -1) + 'R';
    else if (k.endsWith('R')) name = k.slice(0, -1) + 'L';
    out[name] = [p[0], -p[1], -p[2]];
  }
  return out;
}

// Ciclo di corsa/camminata parametrico.
export function locomotionPose(phase, run, opts = {}) {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const legA = 0.45 + run * 0.45;
  const knee = 0.5 + run * 0.9;
  const armA = (opts.armSwing ?? 0.45) + run * 0.5;
  const lean = (opts.lean ?? 0.06) + run * (opts.runLean ?? 0.18);
  return {
    offsetY: -Math.abs(s) * (0.04 + run * 0.06) - run * 0.05,
    spine: [lean * 0.5, s * 0.12 * (0.5 + run), 0],
    chest: [lean * 0.5, s * 0.1, 0],
    neck: [-lean * 0.6, -s * 0.12, 0],
    uArmL: [armA * s, 0, 0.1 + run * 0.05],
    fArmL: [-0.35 - run * 0.7, 0, 0],
    uArmR: [-armA * s, 0, -0.1 - run * 0.05],
    fArmR: [-0.35 - run * 0.7, 0, 0],
    thighL: [-legA * s - run * 0.1, 0, 0.02],
    shinL: [knee * Math.max(0, c) + 0.1, 0, 0],
    footL: [-0.2 * s, 0, 0],
    thighR: [legA * s - run * 0.1, 0, -0.02],
    shinR: [knee * Math.max(0, -c) + 0.1, 0, 0],
    footR: [0.2 * s, 0, 0],
  };
}

export function idlePose(t, opts = {}) {
  const b = Math.sin(t * 1.8) * 0.025;
  const w = opts.wide ?? 0.12;
  return {
    offsetY: -0.02 + b * 0.4,
    chest: [b, 0, 0],
    neck: [-b, 0, 0],
    uArmL: [0.05, 0, w + b],
    fArmL: [-0.25, 0, 0],
    uArmR: [0.05, 0, -w - b],
    fArmR: [-0.25, 0, 0],
    thighL: [0, 0, 0.05],
    thighR: [0, 0, -0.05],
    shinL: [0.05, 0, 0],
    shinR: [0.05, 0, 0],
  };
}
