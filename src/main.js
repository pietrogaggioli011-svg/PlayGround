import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { World } from './world.js';
import { Player, CameraRig, FEET } from './player.js';
import { Input } from './input.js';
import { Particles } from './particles.js';
import { Weapons } from './weapons.js';
import { Enemies } from './enemies.js';
import { Missions } from './missions.js';
import { HUD } from './hud.js';
import { Sfx } from './audio.js';
import { QUALITY, loadSettings, saveSettings, DynamicResolution } from './settings.js';

// Immagine del titolo generata con Higgsfield (opzionale): es. 'assets/art/keyart.jpg'
const KEYART = null;

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------------
// Renderer e post-processing
// ---------------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.3, 30000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.4, 1.05);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const input = new Input(renderer.domElement);
const sfx = new Sfx();
const hud = new HUD();
const particles = new Particles(scene);

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);

// ---------------------------------------------------------------------------
// Impostazioni: qualità grafica, risoluzione dinamica, controlli, audio
// ---------------------------------------------------------------------------

const settings = loadSettings();
let basePR = 1;
const dynres = new DynamicResolution((k) => {
  renderer.setPixelRatio(basePR * k);
  composer.setPixelRatio(basePR * k);
  resize();
});

function applyQuality() {
  const q = QUALITY[settings.quality];
  basePR = Math.min(devicePixelRatio || 1, q.pr);
  bloom.enabled = q.bloom;
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
    if (rt.samples !== q.msaa) { rt.samples = q.msaa; rt.dispose(); }
  }
  const sun = g.world && g.world.sun;
  if (sun) {
    sun.castShadow = q.shadows;
    if (sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
  }
  dynres.enabled = settings.dynamic;
  dynres.reset();
}

function applySettings() {
  applyQuality();
  if (g.rig) {
    g.rig.sens = 0.0022 * settings.sens;
    g.rig.invertY = settings.invertY;
    g.rig.baseFov = settings.fov;
  }
  sfx.setVolume(settings.volume);
  $('fps').classList.toggle('hidden', !settings.fps);
}

function syncSettingsUI() {
  for (const b of $('setQuality').children) b.classList.toggle('on', b.dataset.v === settings.quality);
  $('qualityHint').textContent = QUALITY[settings.quality].hint;
  $('setDyn').classList.toggle('on', settings.dynamic);
  $('setInvert').classList.toggle('on', settings.invertY);
  $('setFps').classList.toggle('on', settings.fps);
  $('setSens').value = settings.sens; $('sensOut').textContent = settings.sens.toFixed(2) + '×';
  $('setFov').value = settings.fov; $('fovOut').textContent = settings.fov + '°';
  $('setVol').value = settings.volume; $('volOut').textContent = Math.round(settings.volume * 100) + '%';
}

function changeSetting(k, v, heavy = false) {
  settings[k] = v;
  saveSettings(settings);
  syncSettingsUI();
  if (heavy) applyQuality();
  else applySettings();
}

$('setQuality').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (v) changeSetting('quality', v, true); });
$('setDyn').addEventListener('click', () => changeSetting('dynamic', !settings.dynamic, true));
$('setInvert').addEventListener('click', () => changeSetting('invertY', !settings.invertY));
$('setFps').addEventListener('click', () => changeSetting('fps', !settings.fps));
$('setSens').addEventListener('input', (e) => changeSetting('sens', +e.target.value));
$('setFov').addEventListener('input', (e) => changeSetting('fov', +e.target.value));
$('setVol').addEventListener('input', (e) => changeSetting('volume', +e.target.value));

function openDrawer(id) {
  for (const d of ['settings', 'controls']) $(d).classList.toggle('hidden', d !== id);
  if (id === 'settings') syncSettingsUI();
}
function closeDrawers() { $('settings').classList.add('hidden'); $('controls').classList.add('hidden'); }
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', closeDrawers);
$('settingsBtn').addEventListener('click', () => openDrawer('settings'));
$('controlsBtn').addEventListener('click', () => openDrawer('controls'));
$('pauseSettingsBtn').addEventListener('click', () => openDrawer('settings'));
$('pauseControlsBtn').addEventListener('click', () => openDrawer('controls'));
addEventListener('keydown', (e) => { if (e.code === 'Escape' && g.state !== 'playing') closeDrawers(); });

// ---------------------------------------------------------------------------
// Caricamento modelli Blender
// ---------------------------------------------------------------------------

async function loadAssets() {
  const loader = new GLTFLoader();
  const files = ['fulgor', 'drone', 'city_kit', 'props'];
  const prog = Object.fromEntries(files.map((f) => [f, 0]));
  const upd = () => {
    const p = files.reduce((s, f) => s + prog[f], 0) / files.length;
    $('loadBar').style.width = (p * 100).toFixed(0) + '%';
  };
  // Modelli già in memoria (pagine dove il fetch è limitato): si analizzano direttamente,
  // con le texture caricate da <img> invece che da fetch.
  const embedded = window.FULGOR_GLB;
  if (embedded) {
    loader.register((parser) => {
      const tl = new THREE.TextureLoader(parser.options.manager);
      tl.setCrossOrigin(parser.options.crossOrigin);
      parser.textureLoader = tl;
      return { name: 'fulgor_img_textures' };
    });
    const res = await Promise.all(files.map((f) => loader.parseAsync(embedded[f], '')
      .then((gl) => { prog[f] = 1; upd(); return gl.scene; })));
    return { suit: res[0], drone: res[1], cityKit: res[2], props: res[3] };
  }
  // La build a file singolo (dist/fulgor.html) fornisce i modelli come blob URL.
  const url = (f) => (window.FULGOR_ASSETS && window.FULGOR_ASSETS[f]) || `assets/models/${f}.glb`;
  const res = await Promise.all(files.map((f) => loader.loadAsync(url(f), (e) => {
    if (e.total) { prog[f] = e.loaded / e.total; upd(); }
  }).then((gl) => { prog[f] = 1; upd(); return gl.scene; })));
  return { suit: res[0], drone: res[1], cityKit: res[2], props: res[3] };
}

// ---------------------------------------------------------------------------
// Stato di gioco
// ---------------------------------------------------------------------------

const g = {
  state: 'loading',
  score: 0,
  camera,
  aimPoint: new THREE.Vector3(),
  aimDrone: null,
  locked: [],
  fireCd: 0,
  handToggle: false,
  repairMsg: 0,
  deadTimer: 0,
  message: (t, s) => hud.message(t, s),
  addScore(n, label) {
    g.score += n;
    if (label) hud.message(label, `+${n} punti`, 1.6);
  },
  damageDrone(d, dmg, point) {
    if (!d.alive) return;
    d.hp -= dmg;
    d.alert = true;
    if (dmg >= 0.5) { d.flash = 0.12; hud.hitmarker(); sfx.hitConfirm(); }
    if (d.hp <= 0) {
      g.enemies.kill(d);
      const dist = d.pos.distanceTo(g.player.pos);
      particles.explosion(d.pos, d.heavy ? 1.7 : 1.05);
      sfx.explosion(dist, d.heavy);
      if (dist < 80) g.rig.shake = Math.min(1, g.rig.shake + (d.heavy ? 0.5 : 0.25));
      g.score += d.heavy ? 400 : 150;
      if (g.enemies.list.filter((x) => x.alive).length === 0) {
        const bonus = 500 * g.enemies.wave;
        g.score += bonus;
        hud.message(`ONDATA ${g.enemies.wave} COMPLETATA`, `+${bonus} punti bonus`, 3);
        sfx.fanfare();
      }
    }
  },
  hurtPlayer(dmg, from) {
    if (g.state !== 'playing') return;
    g.player.damage(dmg, from);
    hud.hurt();
    sfx.hurt();
    g.rig.shake = Math.min(1, g.rig.shake + 0.18);
    if (g.player.dead) die();
  },
  onWave(n, w) {
    hud.message(`ONDATA ${n}`, `${w.light} droni${w.heavy ? ` + ${w.heavy} corazzati` : ''} in avvicinamento`, 3);
    sfx.alert();
  },
};

// ---------------------------------------------------------------------------
// Mira, aggancio missili, armi
// ---------------------------------------------------------------------------

const _hit = { point: new THREE.Vector3(), normal: new THREE.Vector3(), kind: null };
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

function computeAim() {
  const { rig, world, enemies, player } = g;
  const o = camera.position, d = rig.forward;
  let dist = world.raycast(o, d, 2500, _hit);
  if (dist === Infinity) dist = 2500;
  g.aimDrone = null;
  const dh = enemies.raycast(o, d, dist);
  if (dh) { dist = dh.dist; g.aimDrone = dh.drone; }
  else {
    // assistenza alla mira: drone vicino al mirino
    let bestA = 0.03;
    for (const dr of enemies.list) {
      const to = _v.subVectors(dr.pos, o);
      const L = to.length();
      if (L > 900 || L > dist + 20) continue;
      const a = to.angleTo(d);
      if (a < bestA) { bestA = a; g.aimDrone = dr; }
    }
  }
  g.aimPoint.copy(o).addScaledVector(d, dist);
  if (g.aimDrone) {
    const L = g.aimDrone.pos.distanceTo(player.pos);
    g.aimPoint.copy(g.aimDrone.vel).multiplyScalar(L / 220).add(g.aimDrone.pos);
  }
  if (_w.subVectors(g.aimPoint, player.pos).dot(d) < 3) g.aimPoint.copy(player.pos).addScaledVector(d, 60);
  rig.aimPoint = g.aimPoint;
}

function updateLocks(dt) {
  const cand = [];
  for (const d of g.enemies.list) {
    _v.copy(d.pos).project(camera);
    const nd = Math.hypot(_v.x, _v.y * camera.aspect * 0.6);
    const dist = d.pos.distanceTo(g.player.pos);
    if (_v.z < 1 && nd < 0.42 && dist < 750) { d.lock += dt; d._nd = nd; if (d.lock >= 0.45) cand.push(d); }
    else d.lock = Math.max(0, d.lock - dt * 2);
  }
  cand.sort((a, b) => a._nd - b._nd);
  const prev = g.locked.length;
  g.locked = cand.slice(0, 4);
  if (g.locked.length > prev) sfx.chime([1500], 0, 0.05);
}

function handleWeapons(dt) {
  const p = g.player;
  g.fireCd -= dt;
  // raggio pettorale
  p.beam = input.down('KeyQ') && p.energy > 1 && !p.dead;
  if (p.beam) { p.energy = Math.max(0, p.energy - 24 * dt); p.lastSpend = 0; }
  // repulsori
  if (input.mouse.left && !p.beam && g.fireCd <= 0) {
    if (p.spend(2.5)) {
      g.handToggle = !g.handToggle;
      const hand = g.handToggle ? 'R' : 'L';
      p.aimHand = hand;
      p.aimTimer = 0.6;
      const from = p.palmWorld(hand, new THREE.Vector3());
      const dir = new THREE.Vector3().subVectors(g.aimPoint, from).normalize();
      g.weapons.fireBolt(from, dir, false, 230, 1);
      particles.impact(from, [0.6, 2.2, 3]);
      sfx.repulsor();
      g.fireCd = 0.15;
    } else g.fireCd = 0.3;
  }
  // micro-missili
  if ((input.mouse.rightPressed || input.hit('KeyF')) && p.missiles > 0) {
    const targets = g.locked.length ? g.locked.slice() : [g.aimDrone];
    const n = Math.min(p.missiles, g.locked.length ? targets.length : 2);
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 'L' : 'R';
      const from = p.fx['FX_Back_' + side].getWorldPosition(new THREE.Vector3());
      from.y += 0.6;
      if (g.weapons.fireMissile(from, g.rig.forward, targets[i % targets.length])) p.missiles--;
    }
    p.missileRegen = 0;
    sfx.missile();
  }
}

// ---------------------------------------------------------------------------
// Ciclo di vita
// ---------------------------------------------------------------------------

function die() {
  g.state = 'dead';
  g.deadTimer = 1.6;
  particles.explosion(g.player.pos, 1.4);
  sfx.explosion(0, true);
  g.player.root.visible = false;
  g.player.beam = false;
  g.missions.cancelRace();
}

function respawn() {
  $('dead').classList.add('hidden');
  g.weapons.clear();
  g.player.reset(g.world.spawn);
  g.rig.yaw = 0;
  g.rig.pitch = -0.12;
  // allontana i droni dalla torre
  for (const d of g.enemies.list) if (d.pos.distanceTo(g.player.pos) < 200) d.pos.add(_v.set(0, 120, 250));
  g.state = 'playing';
  input.enabled = true;
  input.lock();
  hud.message('SISTEMI RIPRISTINATI', 'armatura al 100%');
}

function start() {
  closeDrawers();
  sfx.init();
  $('title').classList.add('hidden');
  hud.show(true);
  g.state = 'playing';
  input.enabled = true;
  input.lock();
  g.rig.yaw = 0;
  g.rig.pitch = -0.12;
  g.player.yaw = 0;
  hud.message('FULGOR MK-II ONLINE', 'Spazio per decollare · Shift per il boost', 4);
}

function pause() {
  if (g.state !== 'playing') return;
  g.state = 'paused';
  input.enabled = false;
  input.unlock();
  sfx.suspend();
  const r = g.missions.race;
  $('pauseStats').innerHTML = `Punti: <b>${g.score.toLocaleString('it-IT')}</b><br>Droni abbattuti: <b>${g.enemies.killed}</b> · Ondata ${g.enemies.wave}<br>` +
    `Nuclei: <b>${g.missions.coresTaken}/${g.missions.cores.length}</b>${r.best ? ` · Record corsa: <b>${r.best.toFixed(2)} s</b>` : ''}`;
  $('pause').classList.remove('hidden');
}

function resume() {
  closeDrawers();
  $('pause').classList.add('hidden');
  g.state = 'playing';
  input.enabled = true;
  input.lock();
  sfx.resume();
}

input.onLockChange = (locked) => {
  if (!locked && g.state === 'playing') pause();
};
$('startBtn').addEventListener('click', start);
$('resumeBtn').addEventListener('click', resume);
$('respawnBtn').addEventListener('click', respawn);

// ---------------------------------------------------------------------------
// Aggiornamento
// ---------------------------------------------------------------------------

const idleInput = { down: () => false, hit: () => false, mouse: { dx: 0, dy: 0, wheel: 0 } };
const titleRig = { yaw: 0, pitch: 0, forward: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0), aimPoint: null, shake: 0 };
let titleAngle = 0.6;

function stepTitle(dt) {
  // camera dal lato del sole: armatura illuminata frontalmente, città sullo sfondo
  titleAngle += dt;
  const sun = g.world.sunDir;
  const a = Math.atan2(sun.z, sun.x) + 0.55 + Math.sin(titleAngle * 0.12) * 0.4;
  const c = _v.copy(g.player.pos).add(_w.set(0, 0.25, 0));
  camera.position.set(c.x + Math.cos(a) * 5.4, c.y + 0.5 + Math.sin(titleAngle * 0.09) * 0.3, c.z + Math.sin(a) * 5.4);
  g.player.yaw = Math.atan2(-(camera.position.x - c.x), -(camera.position.z - c.z)) + 0.35;
  // lo sguardo vaga lentamente sulla città
  titleRig.yaw = g.player.yaw + Math.sin(titleAngle * 0.31) * 0.55 - 0.2;
  titleRig.pitch = 0.08 + Math.sin(titleAngle * 0.23) * 0.12;
  g.player.update(dt, idleInput, titleRig, { message() {} });
  // il bersaglio è spostato a sinistra: l'armatura resta nel terzo destro dello schermo
  const fx = c.x - camera.position.x, fz = c.z - camera.position.z;
  const fl = Math.hypot(fx, fz);
  camera.lookAt(c.x + (fz / fl) * 1.7, c.y + 0.1, c.z - (fx / fl) * 1.7);
  camera.fov = 55;
  camera.updateProjectionMatrix();
  g.world.updateSun(g.player.pos);
}

function stepGame(dt) {
  const p = g.player;
  if (input.hit('KeyM')) hud.message(sfx.toggleMute() ? 'AUDIO DISATTIVATO' : 'AUDIO ATTIVO', '', 1.2);
  if (input.hit('KeyH')) hud.toggleHelp();
  if (input.hit('Escape') && g.state === 'playing') { pause(); return; }

  if (g.state === 'playing') {
    // ordine: visuale -> giocatore -> camera -> mira (la camera usa la posizione aggiornata)
    g.rig.look(dt, input);
    p.update(dt, input, g.rig, g);
    g.rig.follow(dt, p);
    computeAim();
    handleWeapons(dt);
    updateLocks(dt);
    // riparazione sulla piattaforma della torre
    const sp = g.world.spawn;
    if (p.mode === 'ground' && Math.hypot(p.pos.x - sp.x, p.pos.z - sp.z) < 13 && Math.abs(p.pos.y - FEET - (sp.y - 1.1)) < 3) {
      const needs = p.armor < 100 || p.energy < 100 || p.missiles < 8;
      p.armor = Math.min(100, p.armor + 30 * dt);
      p.energy = Math.min(100, p.energy + 40 * dt);
      if (p.missiles < 8 && Math.random() < dt * 4) p.missiles++;
      if (needs && g.repairMsg <= 0) { hud.message('RIPARAZIONE IN CORSO', 'piattaforma della Torre FULGOR', 1.5); g.repairMsg = 3; }
    }
    g.repairMsg -= dt;
  } else {
    g.rig.update(dt, p, idleInput);
    g.deadTimer -= dt;
    if (g.deadTimer <= 0 && $('dead').classList.contains('hidden')) {
      $('dead').classList.remove('hidden');
      input.enabled = false;
      input.unlock();
    }
  }
  g.enemies.update(dt, p, g);
  g.weapons.update(dt, p, g.enemies, g);
  g.missions.update(dt, p, g);
  g.world.updateSun(p.pos);
  sfx.setLoops(p.thrust.boot, p.boosting ? 1 : 0, p.speed, p.beam && g.state === 'playing');
  hud.update(dt, g);
}

let last = performance.now();
let smoothDt = 1 / 60;
const fpsMeter = { t: 0, n: 0 };
const _buf = new THREE.Vector2();
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(0.1, Math.max(0.0001, (now - last) / 1000));
  last = now;
  // passo levigato: assorbe il jitter dei timestamp senza perdere tempo reale
  smoothDt += (raw - smoothDt) * 0.35;
  if (Math.abs(raw - smoothDt) > 0.03) smoothDt = raw;
  const dt = Math.min(0.05, smoothDt);
  if (g.state === 'playing' || g.state === 'title') dynres.sample(raw * 1000, raw);
  fpsMeter.t += raw; fpsMeter.n++;
  if (fpsMeter.t >= 0.5) {
    if (settings.fps) $('fps').textContent = `${Math.round(fpsMeter.n / fpsMeter.t)} FPS · ${(renderer.getPixelRatio()).toFixed(2)}x`;
    fpsMeter.t = 0; fpsMeter.n = 0;
  }
  if (g.state === 'loading') return;
  if (g.state === 'title') stepTitle(dt);
  else if (g.state === 'playing' || g.state === 'dead') stepGame(dt);
  if (g.state !== 'paused') {
    particles.update(dt);
    g.world.update(dt);
  }
  input.endFrame();
  renderer.getDrawingBufferSize(_buf);
  particles.setScale(_buf.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
  composer.render();
}

// ---------------------------------------------------------------------------
// Avvio
// ---------------------------------------------------------------------------

(async function boot() {
  syncSettingsUI();
  applyQuality();
  if (KEYART) {
    $('title').classList.add('keyart');
    $('title').style.backgroundImage = `linear-gradient(90deg, rgba(0,6,12,0.92) 0%, rgba(0,6,12,0.6) 40%, transparent 65%), url("${KEYART}")`;
  }
  try {
    const assets = await loadAssets();
    $('loadTxt').textContent = 'Costruzione di Nova Porto…';
    await new Promise((r) => setTimeout(r, 30));
    g.world = new World(scene, renderer, assets);
    g.weapons = new Weapons(scene, g.world, particles, sfx);
    g.enemies = new Enemies(scene, assets.drone, g.world, particles, sfx, g.weapons);
    g.player = new Player(scene, assets.suit, g.world, particles, sfx);
    g.missions = new Missions(scene, assets.props, g.world, particles, sfx);
    g.rig = new CameraRig(camera, g.world);
    g.particles = particles;
    g.hud = hud;
    g.input = input;
    renderer.compile(scene, camera);
    g.state = 'title';
    $('loadTxt').textContent = 'Pronto. Città caricata.';
    $('startBtn').disabled = false;
    $('loadWrap').classList.add('done');
    applySettings();
    window.__fulgor = window.__aegis = g;
    g.bloom = bloom;
    // simulazione a passo fisso senza rendering (usata dai test automatici)
    g.simulate = (seconds, dt = 1 / 30) => {
      for (let t = 0; t < seconds; t += dt) {
        if (g.state === 'playing' || g.state === 'dead') stepGame(dt);
        particles.update(dt);
        g.world.update(dt);
        input.endFrame();
      }
    };
  } catch (err) {
    console.error(err);
    $('loadTxt').textContent = 'Errore di caricamento: ' + err.message;
  }
})();
requestAnimationFrame(frame);
