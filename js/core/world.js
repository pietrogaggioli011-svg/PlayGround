/* ELEMENTAL WARS — world (EW.world, EW.ARENAS)
   Owner: core.
   The valley map is the ORIGINAL map of the "Arena del Drago" project (legacy/arena-del-drago.html), extracted verbatim:
   same procedural code, same seeded generator (seed 20261201) → identical layout, colliders and assets.
   Additions: fight-arena definitions (EW.ARENAS), ambient update, area names, minimap background, hooks for VFX. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const W = EW.world = { built: false };

  function build(scene, renderer) {
  if (W.built) return W;
  const isTouch = EW.settings.isTouch;
  const brazierLights = EW.settings.get('gfx.preset') !== 'low';
  let seed = 20261201;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const rr = (a, b) => a + (b - a) * rnd();
  const { clamp, lerp, smooth, TAU, angDiff, mergeGeometries } = EW.util;

  // ---- sky (outputs linear HDR through three's tone-mapping/colorspace chunks so it matches both render paths)
  const sunDir = new THREE.Vector3(-0.55, 0.42, -0.72).normalize();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sunDir: { value: sunDir }, skyGain: { value: 0.95 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 sunDir; uniform float skyGain; varying vec3 vP;
    void main(){ vec3 d=normalize(vP); float h=clamp(d.y,-0.2,1.0);
      vec3 top=vec3(0.033,0.073,0.296), hor=vec3(1.0,0.508,0.263), low=vec3(0.694,0.319,0.171);
      vec3 c = h>0.0 ? mix(hor, top, pow(h,0.5)) : mix(hor, low, -h*4.0);
      float s=max(dot(d,sunDir),0.0);
      c += vec3(1.0,0.263,0.051)*pow(s,6.0)*0.45 + vec3(1.0,0.83,0.52)*pow(s,600.0)*6.0;
      gl_FragColor=vec4(c*skyGain,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }));
  sky.renderOrder = -1; sky.frustumCulled = false;
  scene.add(sky);
  const hemi = new THREE.HemisphereLight(0xffe4c8, 0x5d4a38, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd6a8, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 320 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

/* ================= texture procedurali ================= */
function ctex(size, draw, rx = 1, ry = rx, w = size) {
  const c = document.createElement('canvas'); c.width = w; c.height = size;
  draw(c.getContext('2d'), w, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t;
}
function speckle(g, w, h, base, cols, n, sz) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.globalAlpha = Math.random() * .5 + .2; const s = Math.random() * sz + 1; g.fillRect(Math.random() * w, Math.random() * h, s, s); }
  g.globalAlpha = 1;
}
const texGrass = ctex(256, (g, w, h) => speckle(g, w, h, '#7f904f', ['#6c7f43', '#93a35c', '#a2ab68', '#5d703a', '#b0a072'], 6000, 3), 140);
const texStone = ctex(128, (g, w, h) => speckle(g, w, h, '#c9bfae', ['#b6ab98', '#d6cdbd', '#a59a88', '#e0d8ca'], 1500, 3));
const makeTiles = (rx, ry) => ctex(512, (g, w, h) => {
  speckle(g, w, h, '#b9ab94', ['#aa9c86', '#c6b8a0', '#9f937e', '#cfc2aa'], 4000, 4);
  const n = 8, s = w / n; g.strokeStyle = 'rgba(70,55,40,.5)'; g.lineWidth = 3;
  for (let j = 0; j < n; j++) for (let i = -1; i < n; i++) {
    const x = i * s + (j % 2) * s / 2; g.fillStyle = `rgba(${Math.random() < .5 ? '255,240,220' : '60,45,30'},${Math.random() * .08})`;
    g.fillRect(x, j * s, s, s); g.strokeRect(x, j * s, s, s);
  }
}, rx, ry);
const texEmblem = ctex(1024, (g, w) => {
  const c = w / 2; g.fillStyle = '#7d1f17'; g.fillRect(0, 0, w, w);
  const ring = (r, lw, col) => { g.beginPath(); g.arc(c, c, r, 0, TAU); g.lineWidth = lw; g.strokeStyle = col; g.stroke(); };
  g.fillStyle = '#8f281d'; g.beginPath(); g.arc(c, c, c * .96, 0, TAU); g.fill();
  ring(c * .97, 14, '#d9a640'); ring(c * .86, 5, '#d9a640'); ring(c * .38, 10, '#d9a640');
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; g.beginPath(); g.moveTo(c + Math.cos(a) * c * .4, c + Math.sin(a) * c * .4); g.lineTo(c + Math.cos(a) * c * .85, c + Math.sin(a) * c * .85); g.lineWidth = i % 2 ? 2 : 6; g.strokeStyle = 'rgba(217,166,64,.8)'; g.stroke(); }
  // spirale stilizzata
  g.lineWidth = 16; g.strokeStyle = '#e8bd55'; g.lineCap = 'round'; g.beginPath();
  for (let t = 0; t < 1; t += .005) { const a = t * TAU * 2.2, r = c * .05 + t * c * .28; const x = c + Math.cos(a) * r, y = c + Math.sin(a) * r; t ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + .2; g.fillStyle = '#e8bd55'; g.beginPath(); g.arc(c + Math.cos(a) * c * .91, c + Math.sin(a) * c * .91, 12, 0, TAU); g.fill(); }
});
const texFall = ctex(256, (g, w, h) => {
  g.fillStyle = 'rgba(190,225,240,.78)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .6 + .1})`; const x = Math.random() * w; g.fillRect(x, Math.random() * h, Math.random() * 3 + 1, Math.random() * 90 + 20); }
}, 1, 2, 128);
texFall.colorSpace = THREE.SRGBColorSpace;
const texBamboo = ctex(256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#6f8f3a'); gr.addColorStop(.5, '#a6c25e'); gr.addColorStop(1, '#6f8f3a');
  g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#4c6326'; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 5);
}, 1, 6, 32);

/* ================= materiali ================= */
const std = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .85 }, o));
const M = {
  stone: std(0xcfc4b2, { map: texStone }), stone2: std(0xa39886, { map: texStone }),
  plaster: std(0xf1e8d8), red: std(0xb32b1d, { roughness: .55 }), black: std(0x2b2522, { roughness: .7 }),
  gold: std(0xd9a843, { metalness: .7, roughness: .35 }), roof: std(0x37443f, { roughness: .7, flatShading: true }),
  wood: std(0x70492b), trunk: std(0x4e382a), blossom: std(0xf5aec6, { flatShading: true }), blossom2: std(0xfbd3e0, { flatShading: true }),
  pine: std(0x34503a, { flatShading: true }), rock: std(0x8a8072, { flatShading: true }), cliff: std(0x756b60, { flatShading: true }),
  moss: std(0x5d7440, { flatShading: true }), sand: std(0xdcc89c),
  lantern: std(0xffe1b0, { emissive: 0xff9a3c, emissiveIntensity: 1.5 }),
  mount: std(0x6f7893, { flatShading: true }), snow: std(0xf3f0ec, { flatShading: true }),
  lily: std(0x4f7d3a, { flatShading: true }),
};
M.mount.userData.noShadow = true; M.snow.userData.noShadow = true; M.lily.userData.noShadow = true;

/* ================= geometria statica + collisioni ================= */
const colliders = [];
const staticGeos = new Map();
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function sGeo(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  if (geo.index) geo = geo.toNonIndexed();
  _m4.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
  geo.applyMatrix4(_m4);
  if (!staticGeos.has(mat)) staticGeos.set(mat, []);
  staticGeos.get(mat).push(geo);
}
function colBox(x0, x1, z0, z1, y0, top) { colliders.push({ t: 0, minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), y0, top }); }
function colCyl(x, z, r, y0, top) { colliders.push({ t: 1, x, z, r, y0, top }); }
function sBox(w, h, d, x, y, z, mat, col = true, ry = 0) {
  sGeo(new THREE.BoxGeometry(w, h, d), mat, x, y + h / 2, z, 0, ry, 0);
  if (col) colBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h);
}
function sCyl(rt, rb, h, x, y, z, mat, col = true, seg = 16) {
  sGeo(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y + h / 2, z);
  if (col) colCyl(x, z, Math.max(rt, rb), y, y + h);
}
function sRoof(w, d, h, x, y, z, mat = M.roof) { sGeo(new THREE.ConeGeometry(1, 1, 4), mat, x, y + h / 2, z, 0, Math.PI / 4, 0, w * .78, h, d * .78); }
function finalizeStatic() {
  for (const [mat, geos] of staticGeos) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.castShadow = !mat.userData.noShadow; mesh.receiveShadow = true;
    scene.add(mesh); geos.forEach(g => g.dispose());
  }
  staticGeos.clear();
}

/* griglia spaziale per collisioni */
const GRID = 8, grid = new Map(), EMPTY = [];
const gkey = (i, j) => i * 4096 + j;
function buildGrid() {
  for (const c of colliders) {
    const pad = 1.2;
    const x0 = c.t ? c.x - c.r : c.minX, x1 = c.t ? c.x + c.r : c.maxX, z0 = c.t ? c.z - c.r : c.minZ, z1 = c.t ? c.z + c.r : c.maxZ;
    for (let i = Math.floor((x0 - pad) / GRID); i <= Math.floor((x1 + pad) / GRID); i++)
      for (let j = Math.floor((z0 - pad) / GRID); j <= Math.floor((z1 + pad) / GRID); j++) {
        const k = gkey(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c);
      }
  }
}
const near = (x, z) => grid.get(gkey(Math.floor(x / GRID), Math.floor(z / GRID))) || EMPTY;
const STEP = 0.65;
function groundAt(x, z, maxY) {
  let h = 0;
  for (const c of near(x, z)) {
    if (c.top > maxY || c.top <= h) continue;
    if (c.t === 0) { if (x >= c.minX - .12 && x <= c.maxX + .12 && z >= c.minZ - .12 && z <= c.maxZ + .12) h = c.top; }
    else { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < (c.r + .08) ** 2) h = c.top; }
  }
  return h;
}
function solidAt(x, y, z) {
  for (const c of near(x, z)) {
    if (y < c.y0 || y > c.top) continue;
    if (c.t === 0) { if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true; }
    else { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < c.r * c.r) return true; }
  }
  return false;
}
function resolve(f) {
  const r = f.radius, feet = f.pos.y, head = feet + 1.75 * f.scale;
  for (let it = 0; it < 2; it++) for (const c of near(f.pos.x, f.pos.z)) {
    if (c.top <= feet + STEP || c.y0 >= head) continue;
    if (c.t === 0) {
      const cx = clamp(f.pos.x, c.minX, c.maxX), cz = clamp(f.pos.z, c.minZ, c.maxZ);
      let dx = f.pos.x - cx, dz = f.pos.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), p = (r - d) / d; f.pos.x += dx * p; f.pos.z += dz * p; }
      else {
        const pl = f.pos.x - c.minX, pr = c.maxX - f.pos.x, pb = f.pos.z - c.minZ, pf = c.maxZ - f.pos.z, m = Math.min(pl, pr, pb, pf);
        if (m === pl) f.pos.x = c.minX - r; else if (m === pr) f.pos.x = c.maxX + r; else if (m === pb) f.pos.z = c.minZ - r; else f.pos.z = c.maxZ + r;
      }
    } else {
      const dx = f.pos.x - c.x, dz = f.pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d >= m) continue;
      if (d < 1e-4) { f.pos.x += m; continue; }
      f.pos.x = c.x + dx / d * m; f.pos.z = c.z + dz / d * m;
    }
  }
}

/* ================= costruzione del mondo ================= */
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), std(0xffffff, { map: texGrass }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
function flat(geo, mat, x, z, y = .02, ry = 0) {
  const m = new THREE.Mesh(geo, mat); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m;
}
const tileMat = (rx, ry) => std(0xffffff, { map: makeTiles(rx, ry) });

// --- Arena del Drago (cortile centrale)
flat(new THREE.PlaneGeometry(96, 96), tileMat(12, 12), 0, 0);
flat(new THREE.PlaneGeometry(12, 22), tileMat(1.5, 2.75), 0, -59);           // sentiero nord
flat(new THREE.PlaneGeometry(10, 104), tileMat(1.25, 13), 0, 100.5);         // viale sud
flat(new THREE.PlaneGeometry(36, 6), tileMat(4.5, .75), 67, 0);              // sentiero est
flat(new THREE.PlaneGeometry(14, 6), tileMat(1.75, .75), -55, 0);            // sentiero ovest
flat(new THREE.CircleGeometry(16, 48), tileMat(2, 2), 0, 150, .025);         // piazza d'ingresso

sCyl(15, 15.3, .4, 0, 0, 0, M.stone2, true, 64);
sCyl(14.2, 14.2, .8, 0, 0, 0, M.stone, true, 64);
sCyl(13.4, 13.4, 1.2, 0, 0, 0, M.stone2, true, 64);
flat(new THREE.CircleGeometry(13.2, 72), std(0xffffff, { map: texEmblem, roughness: .7 }), 0, 0, 1.205);
for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; sCyl(.12, .12, .9, Math.cos(a) * 13, 1.2, Math.sin(a) * 13, M.gold, false, 8); sGeo(new THREE.SphereGeometry(.18, 8, 6), M.gold, Math.cos(a) * 13, 2.15, Math.sin(a) * 13); }
// pilastri rossi con lanterne
for (let i = 0; i < 8; i++) {
  const a = i / 8 * TAU + TAU / 16, x = Math.cos(a) * 19, z = Math.sin(a) * 19;
  sCyl(.85, .95, .5, x, 0, z, M.stone2); sCyl(.45, .45, 8, x, .5, z, M.red);
  sBox(1.3, .3, 1.3, x, 8.5, z, M.gold, false); sCyl(.38, .38, .7, x, 8.8, z, M.lantern, false, 10);
  sGeo(new THREE.ConeGeometry(.6, .45, 8), M.black, x, 9.72, z);
}
// bracieri
const fires = [];
const fireMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
function brazier(x, z, y = 0, light = true) {
  sCyl(.55, .4, 1.1, x, y, z, M.stone2, true, 10); sCyl(.95, .55, .45, x, y + 1.1, z, M.black, false, 12);
  const fm = new THREE.Mesh(new THREE.ConeGeometry(.55, 1.4, 8), fireMat); fm.position.set(x, y + 2.2, z); scene.add(fm);
  let L = null; if (light && brazierLights) { L = new THREE.PointLight(0xff8a33, 40, 30, 1.6); L.position.set(x, y + 2.6, z); scene.add(L); }
  fires.push({ m: fm, L, ph: rnd() * 10 });
}
for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + TAU / 8; brazier(Math.cos(a) * 23, Math.sin(a) * 23); }

// tribune a gradoni + mura
const spectatorSpots = [];
for (let i = 0; i < 6; i++) {
  const h = .6 * (i + 1), d0 = 36 + 2 * i, mat = i % 2 ? M.stone : M.stone2;
  for (const [a, b] of [[-48, -7], [7, 48]]) {
    const len = b - a, mid = (a + b) / 2;
    sBox(len, h, 2, mid, 0, -(d0 + 1), mat); sBox(len, h, 2, mid, 0, d0 + 1, mat);
    if (i > 0) for (let p = a + 1; p < b - .5; p += 1.25) { spectatorSpots.push([p, h, -(d0 + 1), 0]); spectatorSpots.push([p, h, d0 + 1, Math.PI]); }
  }
  for (const [a, b] of [[-36, -7], [7, 36]]) {
    const len = b - a, mid = (a + b) / 2;
    sBox(2, h, len, d0 + 1, 0, mid, mat); sBox(2, h, len, -(d0 + 1), 0, mid, mat);
    if (i > 0) for (let p = a + 1; p < b - .5; p += 1.25) { spectatorSpots.push([d0 + 1, h, p, -Math.PI / 2]); spectatorSpots.push([-(d0 + 1), h, p, Math.PI / 2]); }
  }
}
for (const [a, b] of [[-49, -7.6], [7.6, 49]]) {
  const len = b - a, mid = (a + b) / 2;
  for (const s of [-1, 1]) {
    sBox(len, 6, 1, mid, 0, s * 48.5, M.plaster); sBox(len + .4, .5, 2, mid, 6, s * 48.5, M.roof, false);
    sBox(1, 6, len, s * 48.5, 0, mid, M.plaster); sBox(2, .5, len + .4, s * 48.5, 6, mid, M.roof, false);
    for (let p = a + 3; p < b; p += 6) { sBox(.5, 6.1, 1.2, p, 0, s * 48.5, M.red, false); sBox(1.2, 6.1, .5, s * 48.5, 0, p, M.red, false); }
  }
}
// portali d'ingresso
const banners = [];
function gate(axis, s) {
  const P = (u, v) => axis === 'z' ? [u, v] : [v, u];
  for (const u of [-8.2, 8.2]) { const [x, z] = P(u, s * 48.5); sCyl(.75, .8, 9.5, x, 0, z, M.red, true, 14); sCyl(1, 1, .6, x, 0, z, M.stone2, false, 14); }
  const [cx, cz] = P(0, s * 48.5);
  if (axis === 'z') { sBox(21, .7, 1.6, cx, 9.4, cz, M.black, false); sBox(18, .45, .9, cx, 8.1, cz, M.red, false); sBox(2.6, 1.3, .3, cx, 8.6, cz + s * .55, M.gold, false); }
  else { sBox(1.6, .7, 21, cx, 9.4, cz, M.black, false); sBox(.9, .45, 18, cx, 8.1, cz, M.red, false); sBox(.3, 1.3, 2.6, cx + s * .55, 8.6, cz, M.gold, false); }
  for (const u of [-11, 11]) { const [x, z] = P(u, s * 50.5); banners.push(makeBanner(x, z, axis === 'z' ? 0 : Math.PI / 2, s > 0 ? 0xb32b1d : 0x1f3c6e)); }
}
const bannerMats = {};
function makeBanner(x, z, ry, col) {
  sCyl(.12, .12, 12, x, 0, z, M.black, true, 8); sGeo(new THREE.SphereGeometry(.25, 8, 6), M.gold, x, 12.1, z);
  const mat = bannerMats[col] || (bannerMats[col] = std(col, { side: THREE.DoubleSide, roughness: .9 }));
  const geo = new THREE.PlaneGeometry(1.8, 6, 6, 10); geo.translate(.95, -3, 0);
  const m = new THREE.Mesh(geo, mat); m.position.set(x, 11.6, z); m.rotation.y = ry; m.castShadow = true; scene.add(m);
  return { m, base: geo.attributes.position.array.slice(), ph: rnd() * 10 };
}
gate('z', -1); gate('z', 1); gate('x', -1); gate('x', 1);
for (const [x, z] of [[-46, -46], [46, -46], [-46, 46], [46, 46]]) { sBox(3, 9, 3, x, 0, z, M.plaster); sRoof(5, 5, 2.4, x, 9, z); sBox(3.2, .4, 3.2, x, 8.8, z, M.red, false); }

// --- Tempio della Montagna (nord)
sBox(44, 4.2, 34, 0, 0, -97, M.stone2);
for (let k = 0; k < 14; k++) sBox(12, (k + 1) * .3, .8, 0, 0, -80 + (13 - k) * .8 + .4, k % 2 ? M.stone : M.stone2);
for (const s of [-1, 1]) {
  for (let k = 0; k < 14; k++) sBox(.8, (k + 1) * .3 + .5, .8, s * 6.4, 0, -80 + (13 - k) * .8 + .4, M.stone2, false);
  // guardiani
  sBox(2, 1.2, 2.4, s * 8, 4.2, -82.5, M.stone); sBox(1.4, 1.6, 2, s * 8, 5.4, -82.6, M.stone2, false); sBox(1.3, 1.1, 1.2, s * 8, 6.9, -81.7, M.stone2, false);
  sGeo(new THREE.SphereGeometry(.65, 8, 6), M.stone, s * 8, 7.9, -81.6);
  brazier(s * 4, -83, 4.2, false);
}
sBox(16, .6, 16, 0, 4.2, -100, M.stone);
for (let i = 0; i < 5; i++) {
  const w = 12 - i * 2, y = 4.8 + i * 3.7;
  sBox(w, 2.9, w, 0, y, -100, i % 2 ? M.plaster : M.red, i === 0);
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sCyl(.25, .25, 2.9, cx * w / 2, y, -100 + cz * w / 2, M.red, false, 8);
  sBox(w + .8, .3, w + .8, 0, y + 2.9, -100, M.black, false);
  sRoof(w + 3.4, w + 3.4, 1.5, 0, y + 2.9, -100);
}
sBox(3, 2.6, .3, 0, 4.8, -93.9, M.black, false); sBox(3.4, .3, .4, 0, 7.4, -93.9, M.gold, false);
sCyl(.12, .3, 4, 0, 4.8 + 5 * 3.7 - .3, -100, M.gold, false, 8);
for (let i = 0; i < 5; i++) sGeo(new THREE.TorusGeometry(.4 - i * .05, .07, 6, 12), M.gold, 0, 23.5 + i * .55, -100, Math.PI / 2);
function hall(x, z, w, d, h, y0 = 0, door = 's') {
  sBox(w, h, d, x, y0, z, M.plaster);
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sCyl(.28, .28, h, x + cx * (w / 2 + .1), y0, z + cz * (d / 2 + .1), M.red, false, 8);
  sBox(w + .6, .35, d + .6, x, y0 + h, z, M.red, false);
  sRoof(w + 3, d + 3, h * .6, x, y0 + h + .3, z);
  if (door === 's') sBox(w * .35, h * .7, .2, x, y0, z + d / 2 + .05, M.wood, false);
  if (door === 'e') sBox(.2, h * .7, d * .35, x + w / 2 + .05, y0, z, M.wood, false);
}
hall(-15, -94, 8, 12, 4, 4.2); hall(15, -94, 8, 12, 4, 4.2);
hall(0, -110, 14, 5, 3.5, 4.2);

// --- Viale dei Mille Portali (sud)
function torii(x, z, s = 1) {
  for (const u of [-3.2, 3.2]) { sCyl(.32 * s, .36 * s, 6.6 * s, x + u * s, 0, z, M.red, true, 10); sCyl(.45 * s, .45 * s, .5, x + u * s, 0, z, M.black, false, 10); }
  sBox(9.2 * s, .5 * s, .7 * s, x, 6.6 * s, z, M.black, false); sBox(8.4 * s, .3 * s, .5 * s, x, 6.4 * s, z, M.red, false);
  sBox(7.4 * s, .35 * s, .35 * s, x, 5.3 * s, z, M.red, false); sBox(.35 * s, 1 * s, .3 * s, x, 5.5 * s, z, M.red, false);
}
function stoneLantern(x, z) {
  sBox(.8, .3, .8, x, 0, z, M.stone2, false); sCyl(.16, .2, 1.1, x, .3, z, M.stone, false, 8);
  sBox(.55, .5, .55, x, 1.4, z, M.lantern, false); sBox(.75, .1, .75, x, 1.35, z, M.stone2, false);
  sGeo(new THREE.ConeGeometry(.62, .45, 4), M.stone2, x, 2.13, z, 0, Math.PI / 4);
  colCyl(x, z, .45, 0, 2.35);
}
for (let z = 58; z <= 140; z += 9) torii(0, z);
for (let z = 54; z <= 146; z += 9) { stoneLantern(-6.2, z); stoneLantern(6.2, z); }
torii(0, 156, 1.6);
for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; stoneLantern(Math.cos(a) * 13, 150 + Math.sin(a) * 13); }

// --- Foresta di Bambù (est)
const bamboo = [];
for (let n = 0; n < 2600 && bamboo.length < 950; n++) {
  const x = rr(54, 138), z = rr(-58, 58);
  if (Math.hypot(x - 96, z) < 15) continue;
  if (Math.abs(z) < 3.5 && x < 84) continue;
  if (Math.hypot(x - 122, z - 38) < 5) continue;
  bamboo.push([x, z, rr(8, 15)]);
}
{
  const geo = new THREE.CylinderGeometry(.1, .13, 1, 6); geo.translate(0, .5, 0);
  const mat = std(0xffffff, { map: texBamboo, roughness: .6 });
  const im = new THREE.InstancedMesh(geo, mat, bamboo.length); im.castShadow = true; im.receiveShadow = true;
  const lg = new THREE.ConeGeometry(1.1, 3.2, 6); lg.rotateX(Math.PI);
  const lm = new THREE.InstancedMesh(lg, std(0x5f8a3a, { flatShading: true }), bamboo.length * 2); lm.castShadow = true;
  const o = new THREE.Object3D(); const lc = new THREE.Color();
  bamboo.forEach(([x, z, h], i) => {
    o.position.set(x, 0, z); o.rotation.set(rr(-.04, .04), 0, rr(-.04, .04)); o.scale.set(1, h, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    for (let k = 0; k < 2; k++) {
      o.position.set(x + rr(-.7, .7), h - k * 2.4 - .5, z + rr(-.7, .7)); o.rotation.set(rr(-.3, .3), rr(0, TAU), rr(-.3, .3)); o.scale.setScalar(rr(.7, 1.2)); o.updateMatrix(); lm.setMatrixAt(i * 2 + k, o.matrix);
      lm.setColorAt(i * 2 + k, lc.setHSL(.26 + rr(-.03, .03), .45, rr(.28, .4)));
    }
    colCyl(x, z, .18, 0, h);
  });
  scene.add(im, lm);
}
flat(new THREE.CircleGeometry(15, 48), M.sand, 96, 0, .03);
for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; sCyl(.25, .25, 1.1, 96 + Math.cos(a) * 14.6, 0, Math.sin(a) * 14.6, M.wood, false, 6); }
hall(96, -11, 7, 4, 3.2, 0);
stoneLantern(91, -7.5); stoneLantern(101, -7.5);
const dummies = [];
function makeDummy(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const piv = new THREE.Group(); g.add(piv);
  const add = (geo, mat, px, py, pz, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.rotation.z = rz; m.castShadow = true; piv.add(m); return m; };
  add(new THREE.CylinderGeometry(.12, .15, 1, 8), M.wood, 0, .5, 0);
  add(new THREE.CylinderGeometry(.3, .28, 1.1, 10), std(0xb7894e), 0, 1.5, 0);
  add(new THREE.SphereGeometry(.24, 10, 8), std(0xc89a5e), 0, 2.25, 0);
  add(new THREE.CylinderGeometry(.06, .06, .9, 6), M.wood, 0, 1.75, 0, Math.PI / 2);
  add(new THREE.CylinderGeometry(.06, .06, .7, 6), M.wood, 0, 1.35, .2, Math.PI / 2);
  colCyl(x, z, .35, 0, 2.4); (W.dummyColliders = W.dummyColliders || []).push(colliders[colliders.length - 1]);
  dummies.push({ isDummy: true, g, piv, pos: new THREE.Vector3(x, 0, z), radius: .4, scale: 1, wob: 0, wobV: 0, hitYaw: 0, dead: false });
}
for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .5; makeDummy(96 + Math.cos(a) * 8, Math.sin(a) * 8 + 1); }

// --- Stagno delle Carpe + cascata + Picco del Maestro (ovest)
const PX = -84;
const water = flat(new THREE.CircleGeometry(24, 64), std(0x2f7896, { transparent: true, opacity: .84, roughness: .12, metalness: .15 }), PX, 0, .07);
water.receiveShadow = true;
flat(new THREE.CircleGeometry(25.5, 64), M.sand, PX, 0, .035);
for (let i = 0; i < 46; i++) {
  const a = i / 46 * TAU; if (Math.abs(Math.sin(a)) > .97 || Math.abs(angDiff(a, 0)) < .14) continue;
  const r = rr(.5, 1.3), x = PX + Math.cos(a) * 24.6, z = Math.sin(a) * 24.6;
  sGeo(new THREE.DodecahedronGeometry(r, 0), M.rock, x, r * .4, z, rnd() * 3, rnd() * 3, 0, 1, .7, 1); colCyl(x, z, r * .8, 0, r * .9);
}
for (let i = 0; i < 26; i++) { const a = rnd() * TAU, d = rr(5, 21); sGeo(new THREE.CylinderGeometry(.7, .7, .03, 9), M.lily, PX + Math.cos(a) * d, .09, Math.sin(a) * d); }
// ponte ad arco nord-sud
for (let k = 0; k < 26; k++) {
  const z = -26 + k * 2 + 1, t = (z + 26) / 52, h = .25 + 2.3 * Math.sin(Math.PI * t);
  sBox(3.4, .4, 2.05, PX, h - .4, z, M.wood);
  for (const s of [-1, 1]) { sCyl(.08, .08, 1, PX + s * 1.6, h, z, M.red, false, 6); }
  sBox(.12, .1, 2.05, PX - 1.6, h + 1, z, M.red, false); sBox(.12, .1, 2.05, PX + 1.6, h + 1, z, M.red, false);
}
// scogliera + cascata
sBox(18, 18, 64, -121, 0, 0, M.cliff);
for (let i = 0; i < 40; i++) {
  const z = rr(-32, 32), y = rr(0, 17), r = rr(1.2, 3);
  if (Math.abs(z) < 5.5) continue;
  sGeo(new THREE.DodecahedronGeometry(r, 0), rnd() < .3 ? M.moss : M.cliff, -112.3 + rr(-.5, .5), y, z, rnd() * 3, rnd() * 3, 0, .6, 1, 1);
}
for (let i = 0; i < 14; i++) { const z = rr(-30, 30), x = rr(-128, -114), r = rr(.6, 1.6); sGeo(new THREE.DodecahedronGeometry(r, 0), M.moss, x, 18 + r * .3, z, rnd() * 3, rnd() * 3, 0, 1, .5, 1); }
const fallMat = new THREE.MeshStandardMaterial({ map: texFall, transparent: true, opacity: .9, roughness: .2, emissive: 0x335566, emissiveIntensity: .25, depthWrite: false });
const fall = new THREE.Mesh(new THREE.PlaneGeometry(8, 18.4), fallMat); fall.position.set(-111.7, 9.2, 0); fall.rotation.y = Math.PI / 2; scene.add(fall);
const fall2 = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 1.2), fallMat); fall2.rotation.x = -Math.PI / 2; fall2.position.set(-112.2, 18.05, 0); scene.add(fall2);
// sentiero di pilastri verso il picco
const pillarTops = [];
for (let i = 0; i < 12; i++) {
  const x = -66 - i * 3.75, z = 30 + Math.sin(i * .7) * 3.2, h = 1.4 * (i + 1);
  sCyl(1.05, 1.25, h, x, 0, z, i % 2 ? M.stone : M.stone2, true, 12);
  sCyl(1.15, 1.15, .25, x, h - .25, z, M.red, false, 12);
  pillarTops.push([x, h, z]);
}
// santuario sul picco
for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sCyl(.3, .3, 4, -121 + cx * 3, 18, cz * 3, M.red, true, 8);
sBox(7.6, .4, 7.6, -121, 22, 0, M.red, false); sRoof(10, 10, 2.6, -121, 22.4, 0);
sBox(4, .5, 4, -121, 18, 0, M.stone, true);
sGeo(new THREE.CylinderGeometry(.9, 1.1, 1.6, 12), M.gold, -121, 21, 0);

// --- Rovine Antiche (sud-est)
const RX = 120, RZ = 115;
sCyl(13, 13.5, .5, RX, 0, RZ, M.stone2, true, 40);
for (let i = 0; i < 6; i++) { const a = i / 6 * TAU * 1.15 + .4, r = 7 - i * .5; sCyl(.9, 1, 1.5 + i * 1.3, RX + Math.cos(a) * r, .5, RZ + Math.sin(a) * r, M.stone, true, 10); }
for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; if (i % 3 === 0) continue; sCyl(.8, .85, rr(2, 7), RX + Math.cos(a) * 11.5, .5, RZ + Math.sin(a) * 11.5, M.stone2, true, 10); }
for (let i = 0; i < 4; i++) { const a = rnd() * TAU; sGeo(new THREE.CylinderGeometry(.8, .8, rr(4, 7), 10), M.stone2, RX + Math.cos(a) * rr(15, 20), .8, RZ + Math.sin(a) * rr(15, 20), Math.PI / 2, rnd() * 3, 0); }

// --- Cerchio della Meditazione (sud-ovest)
const MX = -100, MZ = 110;
flat(new THREE.CircleGeometry(10, 40), M.sand, MX, MZ, .03);
for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; sBox(1.2, rr(2.5, 4), .8, MX + Math.cos(a) * 9, 0, MZ + Math.sin(a) * 9, M.stone2, true); }
sCyl(2.2, 2.4, .6, MX, 0, MZ, M.stone, true, 20);

// --- vegetazione, rocce, montagne
function isFree(x, z, pad = 2) {
  if (Math.hypot(x, z) > 162) return false;
  if (Math.abs(x) < 52 + pad && Math.abs(z) < 52 + pad) return false;
  if (Math.abs(x) < 10 + pad && z > 44 && z < 170) return false;
  if (Math.hypot(x, z - 150) < 18 + pad) return false;
  if (Math.abs(x) < 25 + pad && z < -46 && z > -116 - pad) return false;
  if (x > 50 - pad && x < 140 + pad && z > -60 - pad && z < 60 + pad) return false;
  if (Math.hypot(x - PX, z) < 28 + pad) return false;
  if (x < -108 && Math.abs(z) < 36) return false;
  if (x > -112 && x < -60 && z > 24 && z < 37) return false;
  if (Math.hypot(x - RX, z - RZ) < 15 + pad) return false;
  if (Math.hypot(x - MX, z - MZ) < 11 + pad) return false;
  if (Math.abs(z) < 4 && x < -48 && x > -62) return false;
  return true;
}
function cherry(x, z, s) {
  sCyl(.2 * s, .34 * s, 3 * s, x, 0, z, M.trunk, false, 7);
  sGeo(new THREE.CylinderGeometry(.1 * s, .16 * s, 1.8 * s, 6), M.trunk, x + .5 * s, 3.2 * s, z, 0, 0, -.7);
  colCyl(x, z, .35 * s, 0, 3 * s);
  for (let k = 0; k < 6; k++) { const r = rr(1, 1.7) * s; sGeo(new THREE.IcosahedronGeometry(r, 0), rnd() < .5 ? M.blossom : M.blossom2, x + rr(-1.6, 1.6) * s, rr(3.4, 4.8) * s, z + rr(-1.6, 1.6) * s, rnd() * 3, rnd() * 3, 0, 1, .8, 1); }
}
function pine(x, z, s) {
  sCyl(.18 * s, .28 * s, 2 * s, x, 0, z, M.trunk, false, 6); colCyl(x, z, .3 * s, 0, 2 * s);
  for (let k = 0; k < 3; k++) sGeo(new THREE.ConeGeometry((2.4 - k * .6) * s, 2.6 * s, 7), M.pine, x, (2.4 + k * 1.5) * s, z, 0, rnd() * 3, 0);
}
const cherryPos = [];
for (let n = 0; n < 600 && cherryPos.length < 70; n++) { const x = rr(-160, 160), z = rr(-160, 160); if (isFree(x, z, 3)) { cherry(x, z, rr(.9, 1.4)); cherryPos.push([x, z]); } }
for (let n = 0, c = 0; n < 600 && c < 70; n++) { const a = rnd() * TAU, d = rr(110, 165), x = Math.cos(a) * d, z = Math.sin(a) * d; if (isFree(x, z, 2)) { pine(x, z, rr(1, 1.8)); c++; } }
for (const [x, z] of [[-30, -92], [30, -92], [-18, -78], [18, -78], [86, 9], [108, 6], [-60, 18], [-98, -30], [-14, 140], [14, 140]]) cherry(x, z, 1.15);
for (let n = 0, c = 0; n < 500 && c < 70; n++) {
  const x = rr(-165, 165), z = rr(-165, 165); if (!isFree(x, z, 1)) continue;
  const r = rr(.4, 1.6); sGeo(new THREE.DodecahedronGeometry(r, 0), rnd() < .25 ? M.moss : M.rock, x, r * .35, z, rnd() * 3, rnd() * 3, 0, 1, .7, 1); colCyl(x, z, r * .8, 0, r * .8); c++;
}
for (let i = 0; i < 70; i++) { const a = i / 70 * TAU + rr(-.03, .03), d = rr(172, 186), r = rr(4, 9); sGeo(new THREE.DodecahedronGeometry(r, 0), M.rock, Math.cos(a) * d, r * .3, Math.sin(a) * d, rnd() * 3, rnd() * 3, 0, 1.4, .8, 1); }
for (let i = 0; i < 44; i++) {
  const a = i / 44 * TAU + rr(-.05, .05), d = rr(250, 360), h = rr(70, 170), r = rr(55, 95), x = Math.cos(a) * d, z = Math.sin(a) * d;
  sGeo(new THREE.ConeGeometry(r, h, 7), M.mount, x, h / 2 - 2, z, 0, rnd() * 3, 0);
  if (h > 110) sGeo(new THREE.ConeGeometry(r * .32, h * .32, 7), M.snow, x, h - h * .16 - 1.6, z, 0, rnd() * 3, 0);
}
finalizeStatic();
buildGrid();

// --- pubblico sulle tribune
const crowd = [];
{
  const spots = spectatorSpots.filter(() => rnd() < .5);
  const bg = new THREE.BoxGeometry(.5, .8, .4); bg.translate(0, .4, 0);
  const hg = new THREE.SphereGeometry(.17, 8, 6);
  const bodies = new THREE.InstancedMesh(bg, std(0xffffff), spots.length), heads = new THREE.InstancedMesh(hg, std(0xd9ab84), spots.length);
  const palette = [0xb32b1d, 0x2d4f8a, 0xe0a030, 0x3d7a46, 0xefe6d6, 0x6b3d8a, 0x222222, 0xcc6a2a];
  const c = new THREE.Color();
  spots.forEach((s, i) => { bodies.setColorAt(i, c.set(palette[(rnd() * palette.length) | 0])); crowd.push({ x: s[0], y: s[1], z: s[2], ry: s[3], ph: rnd() * TAU }); });
  bodies.castShadow = true; scene.add(bodies, heads);
  crowd.bodies = bodies; crowd.heads = heads;
}
const _o = new THREE.Object3D();
let cheer = 0;
function updateCrowd(t) {
  const amp = .04 + cheer * .35;
  crowd.forEach((p, i) => {
    const b = Math.max(0, Math.sin(t * (4 + cheer * 6) + p.ph)) * amp;
    _o.position.set(p.x, p.y + b, p.z); _o.rotation.set(0, p.ry, 0); _o.scale.set(1, 1, 1); _o.updateMatrix(); crowd.bodies.setMatrixAt(i, _o.matrix);
    _o.position.y = p.y + b + .98; _o.updateMatrix(); crowd.heads.setMatrixAt(i, _o.matrix);
  });
  crowd.bodies.instanceMatrix.needsUpdate = crowd.heads.instanceMatrix.needsUpdate = true;
}

// --- carpe
const kois = [];
for (let i = 0; i < 9; i++) {
  const g = new THREE.Group(); const col = [0xff7a2a, 0xffffff, 0xf2b234][i % 3];
  const b = new THREE.Mesh(new THREE.SphereGeometry(.22, 8, 6), std(col, { roughness: .4 })); b.scale.set(1, .6, 2.2); g.add(b);
  const t = new THREE.Mesh(new THREE.ConeGeometry(.18, .4, 4), std(col)); t.rotation.x = -Math.PI / 2; t.position.z = -.55; t.scale.set(1, .3, 1); g.add(t);
  g.position.y = .03; scene.add(g); kois.push({ g, r: rr(6, 20), a: rnd() * TAU, s: rr(.15, .35) * (rnd() < .5 ? 1 : -1) });
}

/* ================= petali ================= */
const PET = 700;
const petGeo = new THREE.BufferGeometry(); const petPos = new Float32Array(PET * 3); const petPh = new Float32Array(PET);
for (let i = 0; i < PET; i++) { petPos[i * 3] = rr(-50, 50); petPos[i * 3 + 1] = rr(0, 25); petPos[i * 3 + 2] = rr(-50, 50); petPh[i] = rnd() * TAU; }
petGeo.setAttribute('position', new THREE.BufferAttribute(petPos, 3));
const petals = new THREE.Points(petGeo, new THREE.PointsMaterial({ color: 0xffb6cf, size: .22, transparent: true, opacity: .9, depthWrite: false }));
petals.frustumCulled = false; scene.add(petals);


/* ================= sfere del chi ================= */
const ORB_SPOTS = [
  [0, 1.2, 0], [-28, 3.6, -47], [44, 3.6, 22], [0, 4.2, -114.5], [0, 0, 150], [96, 0, -3], [122, 0, 38],
  [PX, 2.55, 0], [pillarTops[6][0], pillarTops[6][1], pillarTops[6][2]], [-121, 18.5, 0], [-109, 0, 14],
  [RX + Math.cos(5 / 6 * TAU * 1.15 + .4) * 4.5, 8.5, RZ + Math.sin(5 / 6 * TAU * 1.15 + .4) * 4.5], [MX, .6, MZ], [-92, 0, -96],
];
const orbGeo = new THREE.IcosahedronGeometry(.38, 0), orbMat = std(0xffd35a, { emissive: 0xffa31a, emissiveIntensity: 1.4, metalness: .3, roughness: .3, flatShading: true });
const haloMat = new THREE.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: .25, blending: THREE.AdditiveBlending, depthWrite: false });
const orbs = ORB_SPOTS.map(([x, y, z]) => {
  const g = new THREE.Group(); g.position.set(x, y + 1.1, z);
  g.add(new THREE.Mesh(orbGeo, orbMat)); g.add(new THREE.Mesh(new THREE.SphereGeometry(.75, 12, 8), haloMat));
  scene.add(g); return { g, base: y + 1.1, taken: false };
});

  // ---------------------------------------------------------------- exports
  const landmarks = { PX, RX, RZ, MX, MZ, pillarTops };
  Object.assign(W, {
    scene, sky, sun, sunDir, hemi, M, colliders, groundAt, solidAt, resolve, near, STEP,
    fires, banners, kois, dummies, orbs, ORB_SPOTS, crowd, petals, water, fall, texFall, landmarks,
    cheer(amount) { cheer = Math.min(1, cheer + amount); },
  });

  const _mist = new THREE.Vector3();
  W.update = function (dt, t, camera, focus) {
    const details = EW.settings.get('gfx.details');
    for (const fr of fires) { const k = 1 + Math.sin(t * 13 + fr.ph) * .12 + Math.sin(t * 29 + fr.ph) * .08; fr.m.scale.set(k, k * (1 + Math.sin(t * 9 + fr.ph) * .15), k); if (fr.L) fr.L.intensity = 40 * k; }
    texFall.offset.y += dt * 1.6;
    for (const b of banners) {
      const pos = b.m.geometry.attributes.position, arr = pos.array, base = b.base;
      for (let i = 0; i < arr.length; i += 3) { const x = base[i], y = base[i + 1]; arr[i + 2] = Math.sin(t * 2.4 + x * 1.6 + y * .4 + b.ph) * .25 * (x / 1.9); }
      pos.needsUpdate = true;
    }
    for (const k of kois) { k.a += k.s * dt; const x = PX + Math.cos(k.a) * k.r, z = Math.sin(k.a) * k.r; k.g.position.x = x; k.g.position.z = z; k.g.rotation.y = Math.atan2(-Math.sin(k.a) * Math.sign(k.s), Math.cos(k.a) * Math.sign(k.s)); }
    for (const o of orbs) { if (o.taken) continue; o.g.rotation.y += dt * 1.5; o.g.position.y = o.base + Math.sin(t * 2 + o.base) * .2; }
    for (const d of dummies) {
      d.wobV += (-d.wob * 45 - d.wobV * 3.5) * dt; d.wob += d.wobV * dt;
      d.g.rotation.y = d.hitYaw; d.piv.rotation.x = clamp(d.wob, -.9, .9) * .5;
    }
    petals.visible = details;
    if (details) {
      const cx = camera.position.x, cz = camera.position.z;
      for (let i = 0; i < PET; i++) {
        let x = petPos[i * 3], y = petPos[i * 3 + 1], z = petPos[i * 3 + 2];
        y -= dt * (.8 + (i % 5) * .15); x += Math.sin(t * .8 + petPh[i]) * dt * .8 + dt * .6; z += Math.cos(t * .6 + petPh[i]) * dt * .5;
        if (y < 0) y += 25; if (x - cx > 50) x -= 100; if (x - cx < -50) x += 100; if (z - cz > 50) z -= 100; if (z - cz < -50) z += 100;
        petPos[i * 3] = x; petPos[i * 3 + 1] = y; petPos[i * 3 + 2] = z;
      }
      petGeo.attributes.position.needsUpdate = true;
    }
    if (EW.vfx && EW.vfx.emit && Math.random() < dt * 10 && Math.abs(camera.position.x + 110) < 80) EW.vfx.emit('mist', _mist.set(-110.5, .3, rr(-3.5, 3.5)), { count: 1, speed: 2 });
    cheer = Math.max(0, cheer - dt * .25);
    crowd.bodies.visible = crowd.heads.visible = details;
    if (details && Math.abs(focus.x) < 70 && Math.abs(focus.z) < 70) updateCrowd(t);
    sky.position.copy(camera.position);
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(sunDir, 150);
  };

  W.built = true;
  return W;
  }

  // ---------------------------------------------------------------- area names (original)
  const AREA_FN = (PX, RX, RZ, MX, MZ) => {
const AREA_SUB = {
      'Arena del Drago': 'Il cuore della valle', 'Tempio della Montagna': 'Dimora del Maestro dell\'Ombra', 'Foresta di Bambù': 'Terreno di allenamento',
      'Stagno delle Carpe': 'Acque tranquille', 'Picco del Maestro': 'Solo i più agili arrivano quassù', 'Viale dei Mille Portali': 'La via del guerriero',
      'Rovine Antiche': 'Pietre di un\'era dimenticata', 'Cerchio della Meditazione': 'Respira. Ascolta.', 'Valle dei Ciliegi': 'Petali nel vento',
    };
    function areaAt(x, z, y) {
      if (x < -106 && Math.abs(z) < 33 && y > 12) return 'Picco del Maestro';
      if (Math.abs(x) < 49 && Math.abs(z) < 49) return 'Arena del Drago';
      if (Math.abs(x) < 26 && z < -48 && z > -118) return 'Tempio della Montagna';
      if (x > 50 && x < 140 && z > -60 && z < 60) return 'Foresta di Bambù';
      if (Math.hypot(x - PX, z) < 30 || (x < -60 && x > -114 && z > 22 && z < 40)) return 'Stagno delle Carpe';
      if (Math.abs(x) < 16 && z > 48) return 'Viale dei Mille Portali';
      if (Math.hypot(x - RX, z - RZ) < 22) return 'Rovine Antiche';
      if (Math.hypot(x - MX, z - MZ) < 18) return 'Cerchio della Meditazione';
      return 'Valle dei Ciliegi';
    }
    return { AREA_SUB, areaAt };
  };

  /** Minimap background canvas (original drawing). */
  function mapBackground(MS = 340) {
    const { PX, RX, RZ, MX, MZ, pillarTops } = W.landmarks; const TAU = Math.PI * 2;
    const WR = 180, w2m = v => (v + WR) / (WR * 2) * MS;
    const mmBg = document.createElement('canvas'); mmBg.width = mmBg.height = MS;
{
  const g = mmBg.getContext('2d'); g.fillStyle = '#3d4a2c'; g.fillRect(0, 0, MS, MS);
  g.fillStyle = '#6f7f47'; g.beginPath(); g.arc(MS / 2, MS / 2, (168 / WR) * MS / 2, 0, TAU); g.fill();
  const rect = (x0, z0, x1, z1, c) => { g.fillStyle = c; g.fillRect(w2m(x0), w2m(z0), w2m(x1) - w2m(x0), w2m(z1) - w2m(z0)); };
  const circ = (x, z, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(w2m(x), w2m(z), r / (WR * 2) * MS, 0, TAU); g.fill(); };
  rect(55, -58, 138, 58, '#3b5a28'); circ(96, 0, 15, '#d4c393');
  rect(-49, -49, 49, 49, '#a99c86'); rect(-38, -38, 38, 38, '#bfb29b'); circ(0, 0, 15, '#8f2a1e');
  rect(-6, -70, 6, -48, '#bfb29b'); rect(-22, -114, 22, -80, '#968b78'); rect(-6, -106, 6, -94, '#7d1f17');
  rect(-5, 48, 5, 152, '#bfb29b'); circ(0, 150, 16, '#bfb29b'); for (let z = 58; z <= 140; z += 9) rect(-3.5, z - .6, 3.5, z + .6, '#b32b1d');
  rect(48, -3, 84, 3, '#bfb29b'); rect(-62, -3, -48, 3, '#bfb29b');
  circ(PX, 0, 25, '#d4c393'); circ(PX, 0, 24, '#3b7fa0'); rect(PX - 1.7, -26, PX + 1.7, 26, '#8a5a36');
  rect(-130, -32, -112, 32, '#5d564e'); rect(-112.5, -4, -110, 4, '#cfeaf5');
  for (const [x, , z] of pillarTops) circ(x, z, 1.4, '#cfc4b2');
  circ(RX, RZ, 13, '#a89f8f'); circ(MX, MZ, 10, '#d4c393');
  g.fillStyle = 'rgba(255,240,220,.85)'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center';
  [['ARENA', 0, -20], ['TEMPIO', 0, -122], ['BAMBÙ', 96, 30], ['STAGNO', PX, 36], ['PICCO', -121, -38], ['ROVINE', RX, RZ + 22], ['PORTALI', 18, 100]].forEach(([t, x, z]) => g.fillText(t, w2m(x), w2m(z)));
}
    return mmBg;
  }


  /* Fight arenas = places of the existing map (no new geometry). center = [x, groundY, z]; radius = playable circle.
     cam: preferred versus-camera side hint (unit vector in XZ pointing from center toward the camera), preview: menu shot. */
  EW.ARENAS = [
    { id: 'dragon', name: 'Arena del Drago', desc: 'Il cuore della valle: la piattaforma sacra circondata dalle tribune.', center: [0, 1.2, 0], radius: 12, reverb: 0.35, size: 'large', ambient: 'valley', surface: 'stone', cam: [0, 1], preview: { pos: [0, 9, 30], look: [0, 2.2, 0] } },
    { id: 'temple', name: 'Ai Piedi del Tempio', desc: 'Sotto la scalinata della pagoda, dove veglia il Maestro dell\'Ombra.', center: [0, 0, -58.5], radius: 9, reverb: 0.3, size: 'medium', ambient: 'temple', surface: 'grass', cam: [1, 0.35], preview: { pos: [15, 6, -46], look: [0, 4, -72] } },
    { id: 'bamboo', name: 'Radura di Bambù', desc: 'Una radura di sabbia nel cuore della foresta di bambù.', center: [96, 0, 3], radius: 9, reverb: 0.25, size: 'small', ambient: 'forest', surface: 'sand', hideDummies: true, cam: [0, 1], preview: { pos: [96, 5, 22], look: [96, 2.5, 0] } },
    { id: 'pond', name: 'Stagno delle Carpe', desc: 'Si combatte nell\'acqua bassa, tra ninfee, il ponte rosso e la cascata.', center: [-72, 0, 0], radius: 9, reverb: 0.3, size: 'open', ambient: 'water', surface: 'water', cam: [0.35, 1], preview: { pos: [-55, 5, 12], look: [-82, 2.5, 0] } },
    { id: 'peak', name: 'Picco del Maestro', desc: 'In cima alla scogliera, sopra la cascata, con tutta la valle ai piedi.', center: [-121, 18, -16], radius: 7.5, reverb: 0.1, size: 'open', ambient: 'peak', surface: 'stone', cam: [1, -0.25], preview: { pos: [-104, 24, -30], look: [-121, 19.5, -12] } },
    { id: 'circle', name: 'Cerchio della Meditazione', desc: 'Un anello di pietre antiche immerso nella valle dei ciliegi.', center: [-100, 0, 110], radius: 8, reverb: 0.15, size: 'open', ambient: 'valley', surface: 'sand', cam: [0.6, 1], preview: { pos: [-86, 5, 124], look: [-100, 1.5, 110] } },
    { id: 'gates', name: 'Piazza dei Portali', desc: 'All\'ingresso del viale dei mille portali rossi.', center: [0, 0, 150], radius: 7, reverb: 0.2, size: 'open', ambient: 'valley', surface: 'stone', cam: [1, 0], preview: { pos: [15, 5, 160], look: [0, 2.5, 148] } },
  ];
  EW.arenaById = id => EW.ARENAS.find(a => a.id === id) || EW.ARENAS[0];

  /** Prepare the world for a fight in arena `id` (or null to restore exploration state). */
  W.setArena = function (id) {
    const a = id ? EW.arenaById(id) : null;
    const hide = !!(a && a.hideDummies);
    for (const d of (W.dummies || [])) { d.g.visible = !hide; d.disabled = hide; }
    if (W.dummyColliders) for (const c of W.dummyColliders) c.top = hide ? -1 : 2.4;
    if (W.orbs) for (const o of W.orbs) o.g.visible = !a && !o.taken;
  };
  /** surface type for footsteps */
  W.surfaceAt = function (x, z, y) {
    if (Math.hypot(x - W.landmarks.PX, z) < 23.5 && y < 0.3) return 'water';
    if (y > 0.25 && y < 2.6 && Math.abs(x - W.landmarks.PX) < 1.8 && Math.abs(z) < 26) return 'wood';
    if (Math.abs(x) < 49 && Math.abs(z) < 49) return 'stone';
    if (Math.hypot(x - 96, z) < 15 || Math.hypot(x - W.landmarks.MX, z - W.landmarks.MZ) < 10) return 'sand';
    if (y > 0.3) return 'stone';
    return 'grass';
  };

  W.build = function (scene, renderer) {
    build(scene, renderer);
    const a = AREA_FN(W.landmarks.PX, W.landmarks.RX, W.landmarks.RZ, W.landmarks.MX, W.landmarks.MZ);
    W.areaAt = a.areaAt; W.AREA_SUB = a.AREA_SUB;
    W.mapBackground = mapBackground;
    W.mapScale = { WR: 180 };
    return W;
  };
})();
