// Pipeline di rendering: WebGL2 + HDR (half float, MSAA) -> Bloom -> Tone mapping ACES -> pass cinematografico.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { settings } from './Settings.js';

// Protezione HDR alla fonte: nessun materiale può scrivere luminosità enormi nel buffer a 16 bit.
// (Un riflesso speculare a pochi centimetri da una luce supera il limite del half-float -> infinito,
// e il bloom lo spande su tutto lo schermo trasformandolo in NaN = schermo nero.)
THREE.ShaderChunk.opaque_fragment = THREE.ShaderChunk.opaque_fragment.replace(
  'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
  'gl_FragColor = vec4( clamp( outgoingLight, vec3( 0.0 ), vec3( 48.0 ) ), diffuseColor.a );'
);

// Secondo livello di protezione prima del bloom: azzera NaN, limita infiniti e valori estremi.
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    float safe(float v) { return v < 1e4 ? max(v, 0.0) : (v >= 1e4 ? 48.0 : 0.0); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(min(vec3(safe(c.r), safe(c.g), safe(c.b)), vec3(48.0)), 1.0);
    }
  `,
};

const CinematicShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uDamage: { value: 0 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 1, 1) },
    uVignette: { value: 0.55 },
    uGrain: { value: 0.035 },
    uAberration: { value: 0.0015 },
    uBars: { value: 0 },
    uAspect: { value: 1.77 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime, uSpeed, uDamage, uFlash, uVignette, uGrain, uAberration, uBars, uAspect;
    uniform vec3 uFlashColor;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      vec2 d = uv - 0.5;
      float r = length(d * vec2(uAspect, 1.0)) / uAspect * 1.6;
      // Sfocatura radiale proporzionale alla velocità (solo ai bordi).
      float blur = uSpeed * 0.045 * smoothstep(0.2, 0.9, r);
      vec3 col;
      if (blur < 0.0005) col = texture2D(tDiffuse, uv).rgb;   // nessun costo quando si è lenti
      else {
        col = vec3(0.0);
        for (int i = 0; i < 6; i++) col += texture2D(tDiffuse, uv - d * blur * (float(i) / 5.0)).rgb;
        col /= 6.0;
      }
      // Aberrazione cromatica.
      float ca = (uAberration + uSpeed * 0.004 + uDamage * 0.008) * r;
      col.r = mix(col.r, texture2D(tDiffuse, uv + d * ca).r, 0.85);
      col.b = mix(col.b, texture2D(tDiffuse, uv - d * ca).b, 0.85);
      // Vignettatura + bordo rosso per danni.
      float vig = smoothstep(1.15, 0.35, r);
      col *= mix(1.0, vig, uVignette);
      col = mix(col, vec3(0.55, 0.02, 0.02), uDamage * smoothstep(0.45, 1.1, r) * 0.85);
      col += uFlashColor * uFlash;
      col += (hash(uv * 1024.0 + fract(uTime * 7.3)) - 0.5) * uGrain;
      if (abs(d.y) > 0.5 - uBars) col = vec3(0.0);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class RenderSystem {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = null;
    this.camera = null;
    this.time = 0;
    this.dynScale = 1;          // risoluzione dinamica: scala adattiva per mantenere il framerate
    this._ftAcc = 0; this._ftN = 0; this._ftCooldown = 2;
    this._buildComposer();
    addEventListener('resize', () => this.resize());
    settings.onChange((k) => {
      if (['quality', 'resolution', 'renderScale'].includes(k)) { this._buildComposer(); this.resize(); }
    });
    this.resize();
  }

  _buildComposer() {
    const q = settings.q;
    if (this.composer) this.composer.dispose();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene || new THREE.Scene(), this.camera || new THREE.PerspectiveCamera());
    this.composer.addPass(this.renderPass);
    this.composer.addPass(new ShaderPass(SanitizeShader));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.42, 0.9);
    this.bloom.enabled = q.bloom;
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.cine = new ShaderPass(CinematicShader);
    this.composer.addPass(this.cine);
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.needsUpdate = true;
  }

  setView(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.resize();
  }

  // Calcola il pixel ratio in base a risoluzione target (1080p/1440p/4K) o nativa.
  pixelRatio() {
    const h = Math.max(1, innerHeight);
    const res = settings.get('resolution');
    let pr = res === 'auto' ? Math.min(devicePixelRatio || 1, settings.q.pixelCap) : Number(res) / h;
    pr *= settings.get('renderScale');
    if (settings.get('dynamicRes')) pr *= this.dynScale;
    return Math.max(0.35, Math.min(pr, 4));
  }
  internalResolution() {
    const pr = this.pixelRatio();
    return [Math.round(innerWidth * pr), Math.round(innerHeight * pr)];
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    const pr = this.pixelRatio();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w * pr * 0.5, h * pr * 0.5);
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    this.cine.uniforms.uAspect.value = w / h;
    this.onResize?.(w, h, pr);
  }

  // Abbassa la risoluzione interna se il framerate scende sotto ~52 FPS, la rialza quando c'è margine.
  _adaptResolution(dt) {
    if (!settings.get('dynamicRes')) { if (this.dynScale !== 1) { this.dynScale = 1; this.resize(); } return; }
    this._ftAcc += dt; this._ftN++;
    this._ftCooldown -= dt;
    if (this._ftAcc < 1 || this._ftCooldown > 0) return;
    const avg = this._ftAcc / this._ftN;
    this._ftAcc = 0; this._ftN = 0;
    let next = this.dynScale;
    if (avg > 1 / 52) next = Math.max(0.55, this.dynScale * (avg > 1 / 35 ? 0.82 : 0.9));
    else if (avg < 1 / 58 && this.dynScale < 1) next = Math.min(1, this.dynScale * 1.06);
    if (Math.abs(next - this.dynScale) > 0.01) { this.dynScale = next; this.resize(); this._ftCooldown = 1.5; }
  }

  render(dt) {
    if (!this.scene || !this.camera) return;
    this._adaptResolution(dt);
    this.time += dt;
    this.cine.uniforms.uTime.value = this.time;
    this.composer.render(dt);
  }
}
