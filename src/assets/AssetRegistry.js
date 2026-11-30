// Punto di aggancio per sostituire i modelli procedurali con asset professionali (glTF/GLB).
// Inserisci il percorso in assets/manifest.json, ad esempio { "armor": "assets/models/armor.glb" }.
// L'armatura importata viene montata sul rig esistente (giunti, propulsori, luci e animazioni restano attivi).
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export class AssetRegistry {
  constructor() { this.manifest = {}; this.models = {}; }

  async load() {
    // Aperto come file locale (doppio clic): nessun asset esterno da caricare.
    if (location.protocol === 'file:') return;
    try {
      const res = await fetch('assets/manifest.json', { cache: 'no-cache' });
      if (res.ok) this.manifest = await res.json();
    } catch { this.manifest = {}; }
    const loader = new GLTFLoader();
    for (const [key, url] of Object.entries(this.manifest)) {
      if (typeof url !== 'string' || !url) continue;
      try { this.models[key] = await loader.loadAsync(url); }
      catch (e) { console.warn(`Asset "${key}" non caricato (${url}), uso il modello procedurale.`, e); }
    }
  }

  /** Sostituisce la mesh dell'armatura mantenendo rig ed effetti. */
  applyArmor(armor) {
    const gltf = this.models.armor;
    if (!gltf) return;
    for (const j of Object.values(armor.joints)) for (const c of [...j.children]) if (c.isMesh && !c.material.isMeshBasicMaterial) c.visible = false;
    const scene = gltf.scene.clone(true);
    scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const scale = this.manifest.armorScale ?? 1;
    scene.scale.setScalar(scale);
    scene.position.y = this.manifest.armorOffsetY ?? -1.12;
    armor.root.add(scene);
  }
}
