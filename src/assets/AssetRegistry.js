// Punto di aggancio per sostituire i modelli procedurali con asset professionali (glTF/GLB).
// Il percorso si indica in assets/manifest.json, ad esempio { "armor": "assets/models/armor.glb" }.
// L'armatura importata viene divisa in piastre rigide agganciate al rig esistente (RigidSkin):
// pose, propulsori, luci e animazioni restano attivi. Nella build a file unico gli asset sono incorporati.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { attachRigidModel } from '../armor/RigidSkin.js';
import { getHaloTexture } from '../armor/Thruster.js';
import { settings } from '../core/Settings.js';

function base64ToBuffer(b64) {
  const s = atob(b64.slice(b64.indexOf(',') + 1));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

export class AssetRegistry {
  constructor() { this.manifest = {}; this.models = {}; this.armors = []; }

  async load() {
    const embedded = window.__IRON_ASSETS || null;
    if (embedded) this.manifest = embedded.manifest || {};
    else if (location.protocol !== 'file:') {
      try {
        const res = await fetch('assets/manifest.json', { cache: 'no-cache' });
        if (res.ok) this.manifest = await res.json();
      } catch { this.manifest = {}; }
    }
    const loader = new GLTFLoader();
    for (const key of ['armor']) {
      const url = this.manifest[key];
      if (typeof url !== 'string' || !url) continue;
      try {
        this.models[key] = embedded?.files?.[url]
          ? await loader.parseAsync(base64ToBuffer(embedded.files[url]), '')
          : await loader.loadAsync(url);
      } catch (e) { console.warn(`Asset "${key}" non caricato (${url}): uso il modello procedurale.`, e); }
    }
    settings.onChange((k) => { if (k === 'armorModel') for (const a of this.armors) a.setModelMode(settings.get('armorModel')); });
  }

  get hasArmor() { return !!this.models.armor; }

  /** Monta il modello HD sul rig dell'armatura (se disponibile) e applica la modalità scelta. */
  applyArmor(armor) {
    const gltf = this.models.armor;
    if (gltf && !armor.hasHD) {
      const m = this.manifest;
      attachRigidModel(armor, gltf.scene, { yaw: m.armorYaw ?? 0, armAngle: m.armorArmAngle ?? 0.72, legAngle: m.armorLegAngle ?? 0.07, scale: m.armorScale ?? 1 });
      for (const j of Object.values(armor.joints)) for (const c of j.children) {
        if (c.userData.hd && c.material) {
          c.material.envMapIntensity = 1.25;
          if (c.material.roughness !== undefined) c.material.roughness = Math.min(c.material.roughness, 0.55);
        }
      }
      // Alone del reattore sempre visibile anche sul modello HD.
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: getHaloTexture(), color: 0xbff0ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      halo.scale.setScalar(0.16);
      halo.position.set(0, 0.2, armor.reactorZ + (m.armorReactorOffset ?? 0.05));
      armor.joints.chest.add(halo);
      armor.reactorHalo = halo;
      armor.hasHD = true;
    }
    this.armors.push(armor);
    armor.setModelMode(settings.get('armorModel'));
  }
}
