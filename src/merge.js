// Fusione delle primitive per nodo: un modello articolato con molti materiali
// diventa una sola mesh per articolazione con UN materiale condiviso che legge
// colore, metallicità, rugosità, vernice lucida ed emissione dai vertici.
// Meno draw call (anche nelle ombre) = più fluidità.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PHYS_FRAG = THREE.ShaderChunk.lights_physical_fragment.replace(
  'material.clearcoat = clearcoat;', 'material.clearcoat = vPbr.z;');

export function makeUberMaterial({ clearcoat = true } = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true, metalness: 1, roughness: 1,
    clearcoat: clearcoat ? 1 : 0, clearcoatRoughness: 0.07,
    envMapIntensity: 1.4,
  });
  const glow = { value: 1 };
  mat.userData.glow = glow;          // moltiplicatore dell'emissione (pulsazioni, energia)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = glow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 pbr;\nattribute vec3 emis;\nvarying vec4 vPbr;\nvarying vec3 vEmis;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = pbr;\nvEmis = emis;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vPbr;\nvarying vec3 vEmis;\nuniform float uGlow;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.x;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vEmis * mix(1.0, uGlow, vPbr.w);')
      .replace('#include <lights_physical_fragment>', PHYS_FRAG);
  };
  mat.customProgramCacheKey = () => 'uber' + (clearcoat ? 1 : 0);
  return mat;
}

// Converte una primitiva glTF in geometria con gli attributi del materiale unico.
function bake(mesh, toNode, opts) {
  const src = mesh.geometry;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.getAttribute('position').clone());
  g.setAttribute('normal', src.getAttribute('normal').clone());
  if (src.index) g.setIndex(src.index.clone());
  g.applyMatrix4(toNode);
  const n = g.getAttribute('position').count;
  const m = mesh.material;
  const ov = opts.override?.[m.name] || {};
  const col = ov.color ? new THREE.Color(ov.color) : m.color;
  const emi = (ov.emissive ? new THREE.Color(ov.emissive) : m.emissive || new THREE.Color(0))
    .clone().multiplyScalar(ov.emissiveIntensity ?? opts.emissive?.[m.name] ?? m.emissiveIntensity ?? 1);
  const isGlow = emi.r + emi.g + emi.b > 0.3 ? 1 : 0;
  const cc = m.clearcoat ?? 0;
  const color = new Float32Array(n * 3), pbr = new Float32Array(n * 4), emis = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    color[i * 3] = col.r; color[i * 3 + 1] = col.g; color[i * 3 + 2] = col.b;
    pbr[i * 4] = m.metalness ?? 0; pbr[i * 4 + 1] = m.roughness ?? 1; pbr[i * 4 + 2] = cc; pbr[i * 4 + 3] = isGlow;
    emis[i * 3] = emi.r; emis[i * 3 + 1] = emi.g; emis[i * 3 + 2] = emi.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setAttribute('pbr', new THREE.BufferAttribute(pbr, 4));
  g.setAttribute('emis', new THREE.BufferAttribute(emis, 3));
  return g;
}

/**
 * Per ogni nodo nominato, fonde le sue primitive (le mesh figlie senza nome di nodo)
 * in una sola mesh con il materiale `uber`. Restituisce il numero di mesh rimosse.
 * opts.override: { NomeMateriale: { color, emissive, emissiveIntensity } }
 * opts.emissive: { NomeMateriale: intensità }
 */
export function mergeNodes(root, names, uber, opts = {}) {
  root.updateMatrixWorld(true);
  const named = new Set(names);
  let removed = 0;
  for (const name of names) {
    const node = root.getObjectByName(name);
    if (!node) continue;
    const prims = node.isMesh ? [node] : node.children.filter((c) => c.isMesh && !named.has(c.name));
    if (!prims.length) continue;
    const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
    const geos = prims.map((p) => bake(p, p === node ? new THREE.Matrix4() : new THREE.Matrix4().multiplyMatrices(inv, p.matrixWorld), opts));
    const allIndexed = geos.every((g) => g.index);
    const merged = mergeGeometries(allIndexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, uber);
    mesh.name = name + '_merged';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (node.isMesh) {
      // il nodo stesso era la mesh: sostituisce geometria e materiale
      node.geometry = merged;
      node.material = uber;
      node.castShadow = node.receiveShadow = true;
    } else {
      for (const p of prims) node.remove(p);
      node.add(mesh);
    }
    removed += prims.length - 1;
  }
  return removed;
}
