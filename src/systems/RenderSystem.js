// Renderer WebGL + post-processing (bloom leggero) + mappa d'ambiente per i riflessi metallici.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BLOOM } from '../core/Constants.js';
import { Settings } from '../core/Settings.js';

export class RenderSystem {
  constructor(container, scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.6;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(r.domElement);
    r.domElement.id = 'game-canvas';

    const pmrem = new THREE.PMREMGenerator(r);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = this.envMap;
    pmrem.dispose();

    this.composer = null;
    this.bloomPass = null;
    this.applyQuality();
    window.addEventListener('resize', () => this.resize());
  }

  applyQuality() {
    const q = Settings.quality();
    const dpr = window.devicePixelRatio || 1;
    this.pixelRatio = q.pixelRatio <= 1 ? q.pixelRatio : Math.min(dpr, q.pixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);
    const shadowsChanged = this.renderer.shadowMap.enabled !== q.shadows;
    this.renderer.shadowMap.enabled = q.shadows;
    if (shadowsChanged) this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    this.buildComposer(q);
    this.resize();
  }

  buildComposer(q) {
    if (this.composer) {
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
      this.bloomPass?.dispose();
    }
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: q.msaa,
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = null;
    if (q.bloom) {
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
      this.composer.addPass(this.bloomPass);
    }
    this.composer.addPass(new OutputPass());
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
  }

  setBloomBoost(extra) {
    if (this.bloomPass) this.bloomPass.strength = BLOOM.strength + extra;
  }

  // Di giorno le superfici al sole superano la soglia: la si alza per far brillare solo energia ed effetti.
  setBloomThreshold(v) {
    if (this.bloomPass) this.bloomPass.threshold = v;
  }

  render() { this.composer.render(); }
}
