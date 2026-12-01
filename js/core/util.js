/* ELEMENTAL WARS — shared utilities (EW.util, EW.events, EW.ELEMENTS, EW.TICK)
   Owner: core. Every other module may depend on this file. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};

  EW.VERSION = '1.0.0';
  EW.TICK = 1 / 60;                 // fixed simulation step (seconds)
  EW.TPS = 60;                      // ticks per second

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const smoother = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
  const TAU = Math.PI * 2;
  const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  /** frame-rate independent exponential smoothing: move a toward b */
  const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
  const dampAngle = (a, b, lambda, dt) => a + angDiff(a, b) * (1 - Math.exp(-lambda * dt));

  const ease = {
    linear: t => t,
    inQuad: t => t * t, outQuad: t => t * (2 - t), inOutQuad: t => (t < .5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
    inCubic: t => t * t * t, outCubic: t => 1 - Math.pow(1 - t, 3), inOutCubic: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    inExpo: t => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)), outExpo: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    inOutSine: t => -(Math.cos(Math.PI * t) - 1) / 2,
    outBack: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    inBack: t => { const c1 = 1.70158, c3 = c1 + 1; return c3 * t * t * t - c1 * t * t; },
    outElastic: t => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - .75) * (TAU / 3)) + 1),
  };

  /** seeded PRNG (mulberry32). rng(seed) -> () => [0,1) */
  function rng(seed) {
    let s = seed >>> 0;
    return function () { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const rand = (a, b) => a + (b - a) * Math.random();
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = arr => arr[(Math.random() * arr.length) | 0];
  function shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

  /** Generic object pool. create() builds a new item; reset(item) is called on release. */
  class Pool {
    constructor(create, reset) { this.create = create; this.reset = reset || null; this.free = []; this.size = 0; }
    get() { if (this.free.length) return this.free.pop(); this.size++; return this.create(); }
    release(o) { if (this.reset) this.reset(o); this.free.push(o); }
  }

  /** Tiny event emitter */
  class Emitter {
    constructor() { this._h = new Map(); }
    on(evt, fn) { if (!this._h.has(evt)) this._h.set(evt, new Set()); this._h.get(evt).add(fn); return () => this.off(evt, fn); }
    once(evt, fn) { const off = this.on(evt, d => { off(); fn(d); }); return off; }
    off(evt, fn) { const s = this._h.get(evt); if (s) s.delete(fn); }
    emit(evt, data) { const s = this._h.get(evt); if (!s) return; for (const fn of Array.from(s)) { try { fn(data); } catch (e) { console.error('[EW.events] handler error for', evt, e); } } }
  }

  /** forward unit vector (x,z) for a yaw angle (model faces +Z) */
  const fwd = yaw => ({ x: Math.sin(yaw), z: Math.cos(yaw) });

  /** Dispose geometries/materials/textures of an Object3D tree. Objects/materials with userData.shared are skipped. */
  function disposeObject(obj) {
    if (!obj) return;
    obj.traverse(o => {
      if (o.userData && o.userData.shared) return;
      if (o.geometry && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        if (!m || (m.userData && m.userData.shared)) continue;
        for (const k of ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap']) if (m[k] && !(m[k].userData && m[k].userData.shared)) m[k].dispose();
        m.dispose();
      }
    });
    if (obj.parent) obj.parent.remove(obj);
  }

  /** Canvas texture helper. draw(ctx, w, h) */
  function canvasTexture(w, h, draw, opts = {}) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
    t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    return t;
  }

  /** Merge non-indexed or indexed BufferGeometries that share position/normal/uv attributes. */
  function mergeGeometries(geos) {
    let n = 0; const list = geos.map(g => (g.index ? g.toNonIndexed() : g));
    for (const g of list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
    for (const g of list) {
      const a = g.attributes; pos.set(a.position.array, o * 3);
      if (a.normal) nor.set(a.normal.array, o * 3);
      if (a.uv) uv.set(a.uv.array, o * 2);
      o += a.position.count;
    }
    const m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    m.computeBoundingSphere();
    return m;
  }

  /** Project a world position to CSS pixel coordinates. Returns {x, y, visible}. */
  const _pv = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
  function toScreen(pos, camera, out = {}) {
    _pv.copy(pos).project(camera);
    out.x = (_pv.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-_pv.y * 0.5 + 0.5) * window.innerHeight;
    out.visible = _pv.z > -1 && _pv.z < 1 && Math.abs(_pv.x) < 1.2 && Math.abs(_pv.y) < 1.2;
    return out;
  }

  const safeStorage = {
    get(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode / blocked */ } },
  };

  EW.util = { clamp, lerp, invLerp, smooth, smoother, TAU, angDiff, damp, dampAngle, ease, rng, rand, randInt, pick, shuffle, Pool, Emitter, fwd, disposeObject, canvasTexture, mergeGeometries, toScreen, storage: safeStorage };
  EW.events = new Emitter();

  /** Shared elemental palette. c1 = primary, c2 = secondary, glow = emissive/bloom color. */
  EW.ELEMENTS = {
    fire: { name: 'Fuoco', c1: 0xff5a1f, c2: 0xffc23a, glow: 0xff7a2a },
    ice: { name: 'Ghiaccio', c1: 0x7fd6ff, c2: 0xe6fbff, glow: 0x9fe6ff },
    thunder: { name: 'Fulmine', c1: 0xffe23a, c2: 0x9fd0ff, glow: 0xfff07a },
    earth: { name: 'Terra', c1: 0xa8773f, c2: 0x6b8f3a, glow: 0xffb35a },
    water: { name: 'Acqua', c1: 0x2fa8ff, c2: 0x8ff0ff, glow: 0x4fd2ff },
    wind: { name: 'Vento', c1: 0x9ff5d0, c2: 0xffffff, glow: 0xc8fff0 },
    shadow: { name: 'Ombra', c1: 0x6a2cff, c2: 0x1a0b2e, glow: 0xa060ff },
    light: { name: 'Luce', c1: 0xffe9a8, c2: 0xffffff, glow: 0xfff3c0 },
    magma: { name: 'Magma', c1: 0xff3d0a, c2: 0x2a1410, glow: 0xff6a1a },
    venom: { name: 'Veleno', c1: 0x7cff3a, c2: 0x4a1f6e, glow: 0x9dff5a },
    time: { name: 'Tempo', c1: 0xe8c46a, c2: 0x6ad0e8, glow: 0xffe08a },
    dragon: { name: 'Drago', c1: 0xd03a3a, c2: 0xf2c14e, glow: 0xff8a4a },
    neutral: { name: 'Neutro', c1: 0xffffff, c2: 0xffe6c0, glow: 0xffffff },
  };
})();
