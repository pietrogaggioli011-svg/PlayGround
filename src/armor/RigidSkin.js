// "Skinning rigido" automatico: prende un modello GLB statico (in posa A, es. generato con Higgsfield)
// e lo divide in pezzi agganciati ai giunti del rig procedurale. Ogni triangolo viene assegnato all'osso
// più vicino; così il modello segue tutte le pose (volo, frenata, mira, atterraggio) come un'armatura
// a piastre rigide.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

function distToSegment(p, a, b) {
  _a.subVectors(b, a);
  const t = Math.max(0, Math.min(1, _b.subVectors(p, a).dot(_a) / (_a.lengthSq() || 1e-9)));
  return _c.copy(a).addScaledVector(_a, t).distanceTo(p);
}

/**
 * @param {import('./ArmorModel.js').ArmorModel} armor
 * @param {THREE.Object3D} source  scena del GLB
 * @param {object} cfg  { yaw, armAngle, legAngle, scale }
 * @returns {THREE.Object3D[]} le mesh create (una per giunto e materiale)
 */
export function attachRigidModel(armor, source, cfg = {}) {
  const J = armor.joints;
  const root = armor.root;
  // Salva lo stato e porta il rig in posa A di riferimento con il root nell'origine.
  const saved = { pos: root.position.clone(), quat: root.quaternion.clone(), parent: root.parent, joints: new Map() };
  for (const [n, j] of Object.entries(J)) saved.joints.set(n, { q: j.quaternion.clone(), p: j.position.clone() });
  if (root.parent) root.parent.remove(root);
  root.position.set(0, 0, 0);
  root.quaternion.identity();
  for (const j of Object.values(J)) { j.quaternion.copy(j.userData.rest); if (j.userData.restPos) j.position.copy(j.userData.restPos); }
  let arm = cfg.armAngle ?? 0.72, leg = cfg.legAngle ?? 0.07;
  const setPose = () => {
    J.shoulderL.rotation.set(0, 0, arm); J.shoulderR.rotation.set(0, 0, -arm);
    J.hipL.rotation.set(0, 0, leg); J.hipR.rotation.set(0, 0, -leg);
    J.face.rotation.set(0, 0, 0);
    root.updateMatrixWorld(true);
  };
  setPose();

  const P = (name, off = [0, 0, 0]) => J[name].localToWorld(new THREE.Vector3(...off));
  // Ossa come segmenti, con un raggio tipico (le parti larghe "attirano" i triangoli vicini).
  const segs = [
    ['pelvis', P('pelvis', [0, -0.12, 0]), P('pelvis', [0, 0.06, 0]), 0.15],
    ['spine', P('spine', [0, 0, 0]), P('spine', [0, 0.19, 0]), 0.13],
    ['chest', P('chest', [0, 0.0, 0]), P('chest', [0, 0.3, 0]), 0.18],
    ['head', P('neck', [0, 0.02, 0]), P('head', [0, 0.22, 0]), 0.12],
  ];
  for (const s of ['L', 'R']) {
    segs.push(
      ['shoulder' + s, P('shoulder' + s, [0, 0.02, 0]), P('elbow' + s), 0.075],
      ['elbow' + s, P('elbow' + s), P('wrist' + s), 0.065],
      ['wrist' + s, P('wrist' + s), P('wrist' + s, [0, -0.19, 0.01]), 0.05],
      ['hip' + s, P('hip' + s, [0, 0.03, 0]), P('knee' + s), 0.095],
      ['knee' + s, P('knee' + s), P('ankle' + s), 0.075],
      ['ankle' + s, P('ankle' + s), P('ankle' + s, [0, -0.08, 0.17]), 0.065],
    );
  }
  const neckY = P('neck', [0, 0.03, 0]).y;
  const footY = P('ankleL', [0, -0.105, 0]).y;
  const topY = P('head', [0, 0.235, 0]).y;

  // Normalizza il modello: altezza, appoggio dei piedi, centratura e orientamento.
  const src = source.clone(true);
  src.rotation.y = cfg.yaw ?? 0;
  src.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(src);
  const size = box.getSize(new THREE.Vector3());
  const s = ((topY - footY) / size.y) * (cfg.scale ?? 1);
  const center = box.getCenter(new THREE.Vector3());
  const norm = new THREE.Matrix4().makeTranslation(0, footY, 0)
    .multiply(new THREE.Matrix4().makeScale(s, s, s))
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));

  // Calibrazione automatica: misura braccia e gambe del modello e adatta angoli e lunghezze del rig,
  // così i perni di gomiti, polsi e ginocchia cadono nei punti giusti della mesh.
  const sample = [];
  src.traverse((o) => {
    if (!o.isMesh) return;
    const pa = o.geometry.attributes.position, m = new THREE.Matrix4().multiplyMatrices(norm, o.matrixWorld);
    for (let i = 0; i < pa.count; i += 5) sample.push(new THREE.Vector3().fromBufferAttribute(pa, i).applyMatrix4(m));
  });
  const avg = (list) => list.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, list.length));
  const maxX = sample.reduce((m, v) => Math.max(m, v.x), 0);
  const tip = avg(sample.filter((v) => v.x > maxX * 0.93));
  const foot = avg(sample.filter((v) => v.x > 0.02 && v.y < footY + 0.06));
  const fit = {};
  if (cfg.autoFit !== false && sample.length) {
    const sh = P('shoulderL', [0, 0, 0]);
    const armVec = tip.clone().sub(sh);
    const armLen = (0.3 + 0.27 + 0.17) * armor.body.scale.x;
    arm = Math.atan2(armVec.x, -armVec.y);
    fit.arm = Math.min(1.45, Math.max(0.8, armVec.length() / armLen));
    const hp = P('hipL', [0, 0, 0]);
    const legVec = foot.clone().sub(hp);
    leg = Math.max(0, Math.atan2(legVec.x, -legVec.y));
    fit.leg = Math.min(1.25, Math.max(0.85, legVec.length() / ((0.44 + 0.43 + 0.1) * armor.body.scale.x)));
    for (const s of ['L', 'R']) {
      J['elbow' + s].position.y = -0.3 * fit.arm;
      J['wrist' + s].position.y = -0.27 * fit.arm;
      J['knee' + s].position.y = -0.44 * fit.leg;
      J['ankle' + s].position.y = -0.43 * fit.leg;
    }
    setPose();
    segs.length = 0;
    segs.push(
      ['pelvis', P('pelvis', [0, -0.12, 0]), P('pelvis', [0, 0.06, 0]), 0.15],
      ['spine', P('spine', [0, 0, 0]), P('spine', [0, 0.19, 0]), 0.13],
      ['chest', P('chest', [0, 0.0, 0]), P('chest', [0, 0.3, 0]), 0.18],
      ['head', P('neck', [0, 0.02, 0]), P('head', [0, 0.22, 0]), 0.12],
    );
    for (const s of ['L', 'R']) {
      segs.push(
        ['shoulder' + s, P('shoulder' + s, [0, 0.02, 0]), P('elbow' + s), 0.075],
        ['elbow' + s, P('elbow' + s), P('wrist' + s), 0.065],
        ['wrist' + s, P('wrist' + s), P('wrist' + s, [0, -0.22, 0.01]), 0.055],
        ['hip' + s, P('hip' + s, [0, 0.03, 0]), P('knee' + s), 0.095],
        ['knee' + s, P('knee' + s), P('ankle' + s), 0.075],
        ['ankle' + s, P('ankle' + s), P('ankle' + s, [0, -0.08, 0.17]), 0.065],
      );
    }
  }

  const buckets = new Map(); // "giunto|indiceMateriale" -> { joint, mat, tris: [] }
  const materials = [];
  const meshes = [];
  src.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const inv = new THREE.Matrix4();
  for (const mesh of meshes) {
    let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(norm, mesh.matrixWorld));
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
    const pos = g.attributes.position;
    const cen = new THREE.Vector3();
    for (const grp of groups) {
      const mat = mats[grp.materialIndex] || mats[0];
      let mi = materials.indexOf(mat);
      if (mi < 0) { materials.push(mat); mi = materials.length - 1; }
      for (let v = grp.start; v < grp.start + grp.count; v += 3) {
        cen.set(0, 0, 0);
        for (let k = 0; k < 3; k++) cen.x += pos.getX(v + k), cen.y += pos.getY(v + k), cen.z += pos.getZ(v + k);
        cen.multiplyScalar(1 / 3);
        let best = 'chest', bestScore = Infinity;
        if (cen.y > neckY + 0.02 && Math.abs(cen.x) < 0.16) best = 'head';
        else for (const [name, a, b, r] of segs) {
          const sc = distToSegment(cen, a, b) - r * 0.85;
          if (sc < bestScore) { bestScore = sc; best = name; }
        }
        const key = best + '|' + mi;
        if (!buckets.has(key)) buckets.set(key, { joint: best, mi, geo: g, tris: [] });
        const bk = buckets.get(key);
        if (bk.geo !== g) { bk.extra = bk.extra || []; bk.extra.push([g, v]); } else bk.tris.push(v);
      }
    }
  }

  // Costruisce una geometria per ogni secchio, nello spazio locale del giunto.
  const created = [];
  for (const bk of buckets.values()) {
    const items = bk.tris.map((v) => [bk.geo, v]).concat(bk.extra || []);
    const ref = items[0][0];
    const names = Object.keys(ref.attributes).filter((n) => items.every(([g]) => g.attributes[n]));
    const out = new THREE.BufferGeometry();
    for (const n of names) {
      const sz = ref.attributes[n].itemSize;
      const arr = new Float32Array(items.length * 3 * sz);
      let o = 0;
      for (const [g, v] of items) {
        const at = g.attributes[n];
        for (let k = 0; k < 3; k++) for (let c = 0; c < sz; c++) arr[o++] = at.getComponent(v + k, c);
      }
      out.setAttribute(n, new THREE.BufferAttribute(arr, sz));
    }
    inv.copy(J[bk.joint].matrixWorld).invert();
    out.applyMatrix4(inv);
    if (!out.attributes.normal) out.computeVertexNormals();
    out.computeBoundingSphere();
    const m = new THREE.Mesh(out, materials[bk.mi]);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.hd = true;
    J[bk.joint].add(m);
    created.push(m);
  }

  // Memorizza le lunghezze calibrate (usate quando il modello HD è attivo) e ripristina il rig.
  armor.hdJointPos = new Map();
  for (const s of ['L', 'R']) for (const n of ['elbow', 'wrist', 'knee', 'ankle']) armor.hdJointPos.set(n + s, J[n + s].position.clone());
  for (const [n, st] of saved.joints) { J[n].quaternion.copy(st.q); J[n].position.copy(st.p); }
  root.position.copy(saved.pos); root.quaternion.copy(saved.quat);
  if (saved.parent) saved.parent.add(root);
  root.updateMatrixWorld(true);
  return created;
}
