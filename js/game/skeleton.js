/* ELEMENTAL WARS — shared humanoid skeleton (EW.skeleton)
   Owner: core. This file IS the joint contract between rig.js (meshes) and anim.js (motion).

   Conventions (all joints are THREE.Group; rest rotation = identity for every joint):
   - Local axes match the character root: +X = character's LEFT, +Y = up, +Z = forward (face direction).
   - Rest pose: standing straight, arms hanging straight down beside the body, legs straight down.
   - Limbs hang along -Y from their joint (shoulder→elbow→hand, thigh→knee→foot).
     Rotation signs for limbs hanging down:  rotation.x < 0 swings the limb FORWARD (+Z);
     left arm/leg  rotation.z > 0 swings it OUTWARD (+X); right arm/leg rotation.z < 0 swings it outward (−X);
     elbow bend = elbow.rotation.x < 0 (forearm comes forward/up); knee bend = knee.rotation.x > 0 (shin goes back).
   - Upward segments (spine, chest, neck, head): rotation.x > 0 leans FORWARD; rotation.y twists (positive = turn toward +X / character's left);
     rotation.z > 0 tilts toward character's right? (z>0 rotates +Y toward −X, i.e. tilts to the character's RIGHT side).
   - pivot: child of root at y = hipHeight. Whole-body rotations (flips, rolls, knockdowns, spins) rotate the pivot.
     Knockdown lying on the back: pivot.rotation.x = −PI/2 and pivot.position.y ≈ 0.2 (top of body goes toward −Z).
   - Weapon convention: a weapon parented to a hand socket points its blade/shaft along the socket's local +Z
     (at rest the arm hangs down and the weapon points forward). weapon.userData.base / .tip = Vector3 in weapon-local space.
*/
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};

  const DEFAULT_PROPORTIONS = {
    ankle: 0.08,     // ankle joint height above ground
    shin: 0.43,      // knee → ankle
    thigh: 0.45,     // hip → knee
    pelvis: 0.12,    // hips → spine joint
    spine: 0.18,     // spine → chest joint
    chest: 0.30,     // chest joint → neck joint
    neck: 0.10,      // neck joint → head joint (base of skull)
    head: 0.25,      // head joint → top of head (no joint, used for height)
    shoulderY: 0.26, // shoulder joints height above chest joint
    shoulderW: 0.42, // distance between shoulder joints
    hipW: 0.20,      // distance between thigh joints
    upperArm: 0.30,  // shoulder → elbow
    forearm: 0.27,   // elbow → wrist (hand joint)
    hand: 0.09,      // wrist → knuckles (no joint)
    foot: 0.24,      // foot length (heel→toe), toe points +Z
  };

  const JOINT_NAMES = ['hips', 'spine', 'chest', 'neck', 'head',
    'shoulderL', 'elbowL', 'handL', 'shoulderR', 'elbowR', 'handR',
    'thighL', 'kneeL', 'footL', 'thighR', 'kneeR', 'footR'];

  /**
   * create({ proportions?, scale? }) → { root, pivot, joints, dims, names }
   * root: put it in the scene at the fighter's feet; root.rotation.y = yaw; root.scale = scale.
   */
  function create(opts = {}) {
    const p = Object.assign({}, DEFAULT_PROPORTIONS, opts.proportions || {});
    const scale = opts.scale || 1;
    const root = new THREE.Group(); root.name = 'root';
    const pivot = new THREE.Group(); pivot.name = 'pivot';
    const hipH = p.ankle + p.shin + p.thigh;
    pivot.position.set(0, hipH, 0);
    root.add(pivot);
    const J = {};
    const mk = (name, parent, x, y, z) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); J[name] = g; return g; };
    mk('hips', pivot, 0, 0, 0);
    mk('spine', J.hips, 0, p.pelvis, 0);
    mk('chest', J.spine, 0, p.spine, 0);
    mk('neck', J.chest, 0, p.chest, 0);
    mk('head', J.neck, 0, p.neck, 0);
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      mk('shoulder' + side, J.chest, s * p.shoulderW / 2, p.shoulderY, 0);
      mk('elbow' + side, J['shoulder' + side], 0, -p.upperArm, 0);
      mk('hand' + side, J['elbow' + side], 0, -p.forearm, 0);
      mk('thigh' + side, J.hips, s * p.hipW / 2, 0, 0);
      mk('knee' + side, J['thigh' + side], 0, -p.thigh, 0);
      mk('foot' + side, J['knee' + side], 0, -p.shin, 0);
    }
    root.scale.setScalar(scale);
    const height = hipH + p.pelvis + p.spine + p.chest + p.neck + p.head;
    const dims = Object.assign({}, p, { hipH, height, scale, worldHeight: height * scale });
    return { root, pivot, joints: J, dims, names: JOINT_NAMES.slice() };
  }

  /** Simple box visualisation of a skeleton (for anim tests without rig.js). Returns the added meshes. */
  function debugMeshes(skel, color = 0xcccccc) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: .7 });
    const J = skel.joints, d = skel.dims, out = [];
    const seg = (joint, len, w, dir = -1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), mat); m.position.y = dir * len / 2; m.castShadow = true; joint.add(m); out.push(m); };
    seg(J.hips, d.pelvis, .26, 1); seg(J.spine, d.spine, .28, 1); seg(J.chest, d.chest, .36, 1); seg(J.neck, d.neck, .1, 1);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 8), mat); head.position.y = .12; J.head.add(head); out.push(head);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(.04, .04, .08), mat); nose.position.set(0, .12, .12); J.head.add(nose); out.push(nose);
    for (const s of ['L', 'R']) {
      seg(J['shoulder' + s], d.upperArm, .09); seg(J['elbow' + s], d.forearm, .08); seg(J['hand' + s], d.hand, .07);
      seg(J['thigh' + s], d.thigh, .13); seg(J['knee' + s], d.shin, .11);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(.1, .07, d.foot), mat); foot.position.set(0, -d.ankle + .035, d.foot * .3); J['foot' + s].add(foot); out.push(foot);
    }
    return out;
  }

  /** World position of a joint (writes into out). Call root.updateMatrixWorld() first if transforms changed. */
  function jointWorld(skel, name, out) { return skel.joints[name].getWorldPosition(out); }

  EW.skeleton = { create, debugMeshes, jointWorld, DEFAULT_PROPORTIONS, JOINT_NAMES };
})();
