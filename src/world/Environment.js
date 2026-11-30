// Cielo fisico (Rayleigh/Mie), sole/luna, nebbia, environment map PBR, nuvole a due strati, pioggia e fulmini.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { settings } from '../core/Settings.js';
import { audio } from '../core/Audio.js';
import { clamp, lerp, smoothstep, rand } from '../core/MathUtil.js';

const WEATHER = {
  clear: { coverage: 0.38, dark: 0, rain: 0, fog: 1, turbidity: 3.5 },
  cloudy: { coverage: 0.62, dark: 0.25, rain: 0, fog: 1.5, turbidity: 8 },
  storm: { coverage: 0.86, dark: 0.75, rain: 1, fog: 2.6, turbidity: 14 },
};

const cloudVert = /* glsl */`
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const cloudFrag = /* glsl */`
  uniform float uTime, uCoverage, uDark, uNight, uSeed, uDensity;
  uniform vec3 uSunDir, uSunColor, uSkyColor, uCamPos;
  varying vec3 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
    return v;
  }
  float fbm3(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 3; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 p = vWorld.xz * 0.00045 + vec2(uTime * 0.004, uTime * 0.0016) + uSeed;
    float n = fbm(p);
    float d = smoothstep(1.0 - uCoverage, 1.0 - uCoverage + 0.28, n);
    // Illuminazione fittizia: campione spostato verso il sole per simulare lo spessore della nube.
    float n2 = fbm3(p + uSunDir.xz * 0.06) + 0.06;
    float shade = clamp(0.55 + (n - n2) * 3.0, 0.15, 1.0);
    vec3 lit = mix(uSkyColor * 0.9, uSunColor, shade);
    lit = mix(lit, vec3(0.18, 0.2, 0.23), uDark);
    lit *= mix(1.0, 0.12, uNight);
    // Bordi luminosi controluce (silver lining).
    vec3 toSun = normalize(uSunDir);
    vec3 view = normalize(vWorld - uCamPos);
    float silver = pow(max(dot(view, toSun), 0.0), 8.0) * (1.0 - d) * 2.0;
    lit += uSunColor * silver * (1.0 - uNight) * (1.0 - uDark);
    float dist = length(vWorld.xz - uCamPos.xz);
    float fade = 1.0 - smoothstep(5000.0, 11000.0, dist);
    gl_FragColor = vec4(lit, d * fade * uDensity);
  }
`;

export class Environment {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.time = 18.4;
    this.cycle = false;
    this.weatherName = 'clear';
    this.w = { ...WEATHER.clear };
    this.wTarget = WEATHER.clear;
    this.elapsed = 0;
    this.lightning = 0;
    this.nextLightning = 5;
    this.nightFactor = 0;

    this.sky = new Sky();
    this._patchSky(this.sky);
    this.sky.scale.setScalar(9000);
    this.sky.material.uniforms.mieDirectionalG.value = 0.8;
    scene.add(this.sky);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    const sc = this.sun.shadow.camera;
    sc.left = -170; sc.right = 170; sc.top = 170; sc.bottom = -170; sc.near = 10; sc.far = 1600;
    scene.add(this.sun, this.sun.target);
    this._applyShadowSize();
    settings.onChange((k) => { if (k === 'quality') this._applyShadowSize(); });

    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x3a2c24, 0.9);
    scene.add(this.hemi);

    scene.fog = new THREE.FogExp2(0x9fb4c8, 0.00026);

    // Environment map per i riflessi PBR, rigenerata quando cambia l'illuminazione.
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this._patchSky(this.envSky);
    this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);
    // Bagliore della città all'orizzonte (visibile nei riflessi notturni dell'armatura).
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff9a50, side: THREE.BackSide, transparent: true, opacity: 0 });
    this.cityGlow = new THREE.Mesh(new THREE.CylinderGeometry(500, 500, 120, 32, 1, true), glowMat);
    this.cityGlow.position.y = -40;
    this.envScene.add(this.cityGlow);
    const groundMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1e, side: THREE.DoubleSide });
    this.envGround = new THREE.Mesh(new THREE.CircleGeometry(900, 32), groundMat);
    this.envGround.rotation.x = -Math.PI / 2; this.envGround.position.y = -60;
    this.envScene.add(this.envGround);
    this.envRT = null;
    this.envDirty = true;
    this.envTimer = 0;

    this._buildClouds();
    this._buildStars();
    this._buildRain();
    this.sunDir = new THREE.Vector3();
    this.update(0, new THREE.Vector3());
  }

  // Il cielo fisico è molto luminoso: un guadagno regolabile evita che la scena risulti slavata.
  _patchSky(sky) {
    const m = sky.material;
    m.uniforms.skyGain = { value: 0.5 };
    m.fragmentShader = 'uniform float skyGain;\n' + m.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * skyGain, 1.0 );');
    m.needsUpdate = true;
  }

  _applyShadowSize() {
    const s = settings.q.shadowSize;
    this.sun.shadow.mapSize.set(s, s);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
  }

  _buildClouds() {
    this.cloudLayers = [];
    const geo = new THREE.PlaneGeometry(24000, 24000, 1, 1);
    geo.rotateX(Math.PI / 2);
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: cloudVert,
        fragmentShader: cloudFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 }, uCoverage: { value: 0.4 }, uDark: { value: 0 }, uNight: { value: 0 },
          uSeed: { value: i * 17.3 }, uDensity: { value: i === 0 ? 0.92 : 0.6 },
          uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 1, 1) },
          uSkyColor: { value: new THREE.Color(0.6, 0.7, 0.8) }, uCamPos: { value: new THREE.Vector3() },
        },
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.y = i === 0 ? 1150 : 1700;
      m.renderOrder = -1;
      m.frustumCulled = false;
      this.scene.add(m);
      this.cloudLayers.push(m);
    }
  }

  _buildStars() {
    const n = 1800;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random(), v = Math.random() * 0.95;
      const th = u * Math.PI * 2, ph = Math.acos(1 - v);
      pos[i * 3] = Math.sin(ph) * Math.cos(th) * 8000;
      pos[i * 3 + 1] = Math.cos(ph) * 8000;
      pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 8000;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(g, this.starMat);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  _buildRain() {
    const n = 7000;
    const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const x = rand(-120, 120), y = rand(-80, 80), z = rand(-120, 120);
      pos.set([x, y, z, x + 0.4, y + 2.6, z + 0.2], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uCam: { value: new THREE.Vector3() } },
      vertexShader: /* glsl */`
        uniform float uTime; uniform vec3 uCam;
        varying float vA;
        void main() {
          vec3 p = position;
          p.y = mod(p.y - uTime * 55.0 + 80.0, 160.0) - 80.0;
          vec3 w = p + uCam;
          vA = 1.0 - smoothstep(60.0, 120.0, length(p.xz));
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform float uOpacity; varying float vA;
        void main() { gl_FragColor = vec4(0.75, 0.82, 0.95, uOpacity * vA * 0.5); }`,
    });
    this.rain = new THREE.LineSegments(g, this.rainMat);
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  setTime(h) { this.time = ((h % 24) + 24) % 24; this.envDirty = true; }
  setWeather(name) { this.weatherName = WEATHER[name] ? name : 'clear'; this.wTarget = WEATHER[this.weatherName]; this.envDirty = true; }
  snapWeather() { this.w = { ...this.wTarget }; }

  // Restituisce i parametri di illuminazione in base all'ora.
  _lighting() {
    const t = this.time;
    // Elevazione del sole: picco alle 13, tramonto alle ~19, alba alle ~6.
    const elev = Math.sin(((t - 6.5) / 13) * Math.PI) * 62;
    const azimuth = 110 + (t - 6.5) * 12;
    return { elev, azimuth };
  }

  update(dt, camPos) {
    this.elapsed += dt;
    if (this.cycle) this.setTime(this.time + dt * 0.02);
    for (const k of Object.keys(this.w)) this.w[k] = lerp(this.w[k], this.wTarget[k], 1 - Math.exp(-0.5 * dt));
    const { elev, azimuth } = this._lighting();
    const phi = THREE.MathUtils.degToRad(90 - Math.max(elev, -12));
    const theta = THREE.MathUtils.degToRad(azimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    const night = smoothstep(4, -8, elev);
    this.nightFactor = night;
    const dark = this.w.dark;

    const su = this.sky.material.uniforms;
    su.sunPosition.value.copy(this.sunDir);
    su.turbidity.value = this.w.turbidity;
    su.rayleigh.value = lerp(1.6, 0.4, dark) * (1 - night * 0.7);
    su.mieCoefficient.value = lerp(0.006, 0.02, dark);
    su.skyGain.value = lerp(0.42, 0.75, smoothstep(30, 2, elev)) * lerp(1, 0.6, dark) + this.lightning * 0.6;
    const eu = this.envSky.material.uniforms;
    eu.skyGain.value = su.skyGain.value;
    eu.sunPosition.value.copy(this.sunDir);
    eu.turbidity.value = su.turbidity.value; eu.rayleigh.value = su.rayleigh.value; eu.mieCoefficient.value = su.mieCoefficient.value;
    eu.mieDirectionalG.value = 0.8;
    this.sky.position.copy(camPos);

    // Sole: caldo all'orizzonte, bianco a mezzogiorno; di notte diventa luce lunare azzurra.
    const low = smoothstep(25, 2, elev);
    const sunCol = new THREE.Color().setRGB(1, lerp(0.96, 0.6, low), lerp(0.9, 0.38, low));
    const moonCol = new THREE.Color(0.55, 0.65, 0.9);
    const lightCol = sunCol.clone().lerp(moonCol, night);
    const sunI = lerp(3.2, 0.35, night) * lerp(1, 0.25, dark) * (elev > -4 ? 1 : 1);
    this.sun.color.copy(lightCol);
    this.sun.intensity = sunI + this.lightning * 4;
    // Di notte la direzionale arriva dalla "luna" (opposta), mai sotto l'orizzonte.
    const ldir = night > 0.5 ? new THREE.Vector3(-this.sunDir.x, 0.6, -this.sunDir.z).normalize() : this.sunDir.clone();
    if (ldir.y < 0.12) { ldir.y = 0.12; ldir.normalize(); }
    this.sun.position.copy(camPos).addScaledVector(ldir, 700);
    this.sun.target.position.copy(camPos);
    this.sun.target.updateMatrixWorld();
    this.hemi.intensity = lerp(1.0, 0.28, night) * lerp(1, 0.55, dark) + this.lightning * 3;
    this.hemi.color.setRGB(lerp(0.75, 0.25, night), lerp(0.84, 0.32, night), lerp(1, 0.55, night));
    this.hemi.groundColor.setRGB(lerp(0.3, 0.16, night), lerp(0.24, 0.1, night), lerp(0.2, 0.08, night));

    // Nebbia coerente con il colore dell'orizzonte.
    const fogDay = new THREE.Color(0.62, 0.72, 0.82);
    const fogSunset = new THREE.Color(0.85, 0.58, 0.45);
    const fogNight = new THREE.Color(0.035, 0.05, 0.09);
    const fogStorm = new THREE.Color(0.3, 0.33, 0.37);
    const fc = fogDay.clone().lerp(fogSunset, low * (1 - night)).lerp(fogNight, night).lerp(fogStorm.clone().multiplyScalar(1 - night * 0.8), dark * 0.85);
    this.scene.fog.color.copy(fc);
    this.scene.fog.density = 0.00022 * this.w.fog;
    this.renderer.toneMappingExposure = lerp(0.95, 1.25, night) * lerp(1, 1.1, dark);

    // Nuvole.
    for (const l of this.cloudLayers) {
      const u = l.material.uniforms;
      u.uTime.value = this.elapsed;
      u.uCoverage.value = this.w.coverage;
      u.uDark.value = dark;
      u.uNight.value = night;
      u.uSunDir.value.copy(this.sunDir);
      u.uSunColor.value.copy(sunCol).multiplyScalar(1 + this.lightning * 2);
      u.uSkyColor.value.copy(fc);
      u.uCamPos.value.copy(camPos);
      l.position.x = camPos.x; l.position.z = camPos.z;
      l.visible = settings.q.clouds > 0 && (l === this.cloudLayers[0] || settings.q.clouds > 1);
    }
    this.starMat.opacity = night * (1 - dark) * 0.9;
    this.stars.position.copy(camPos);

    // Pioggia e fulmini.
    this.rainMat.uniforms.uTime.value = this.elapsed;
    this.rainMat.uniforms.uOpacity.value = this.w.rain;
    this.rainMat.uniforms.uCam.value.copy(camPos);
    this.rain.visible = this.w.rain > 0.02;
    this.lightning = Math.max(0, this.lightning - dt * 5);
    if (this.w.rain > 0.5) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.nextLightning = rand(4, 12);
        const reduce = settings.get('reduceFlash');
        this.lightning = reduce ? 0.25 : 1;
        const delay = rand(0.3, 2.2);
        setTimeout(() => audio.play('thunder', null, clamp(1.6 - delay * 0.4, 0.4, 1)), delay * 1000);
      }
    }

    // Rigenera l'environment map (costosa: solo quando serve).
    this.envTimer -= dt;
    if (this.envDirty || (this.cycle && this.envTimer <= 0)) {
      this.cityGlow.material.opacity = night * 0.85;
      this.envGround.material.color.copy(fc).multiplyScalar(0.35);
      const old = this.envRT;
      this.envRT = this.pmrem.fromScene(this.envScene, 0.02);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = lerp(0.75, 0.6, night);
      if (old) old.dispose();
      this.envDirty = false;
      this.envTimer = 4;
    }
  }
}
