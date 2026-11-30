// Orchestratore del mondo di gioco: scena, città, ambiente, giocatore, armi, nemici, effetti, HUD e missioni.
import * as THREE from 'three';
import { Environment } from '../world/Environment.js';
import { City, LAYOUT } from '../world/City.js';
import { cityUniforms } from '../world/Materials.js';
import { Effects } from '../fx/Effects.js';
import { Player } from '../player/Player.js';
import { CameraRig } from '../player/CameraRig.js';
import { Projectiles } from '../combat/Projectiles.js';
import { Weapons } from '../combat/Weapons.js';
import { EnemyManager } from '../combat/Enemies.js';
import { HUD } from '../ui/HUD.js';
import { MissionRunner, MISSIONS } from './Missions.js';
import { audio } from '../core/Audio.js';
import { bus } from '../core/Events.js';
import { save } from '../core/Save.js';
import { settings } from '../core/Settings.js';
import { clamp, rand, damp, lerp } from '../core/MathUtil.js';

export class Game {
  constructor(renderSys, input) {
    this.renderSys = renderSys;
    this.renderer = renderSys.renderer;
    this.input = input;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.get('fov'), innerWidth / innerHeight, 0.1, 12000);
    this.scene.add(this.camera);
    this.env = new Environment(this.renderer, this.scene);
    this.city = new City(this.scene);
    this.fx = new Effects(this.scene, this.camera);
    this.projectiles = new Projectiles(this.scene, this.city, this.fx);
    this.player = new Player(this.scene, this.city, this.fx);
    this.rig = new CameraRig(this.camera, this.city);
    this.enemies = new EnemyManager(this);
    this.weapons = new Weapons(this);
    this.hud = new HUD(this);
    this.missions = new MissionRunner(this);
    this.projectiles.player = this.player;
    this.projectiles.onHit = (t, dmg, pos, kind) => this.damageEnemy(t, dmg, pos, kind);
    this.projectiles.onPlayerHit = (dmg, from) => this.player.damage(dmg, from);
    this.enemies.onKill = (e) => this._onKill(e);
    this.state = 'idle';
    this.mode = 'free';
    this.timeScale = 1;
    this._hitStopId = 0;
    this.damagePulse = 0;
    this.cinematicLock = false;
    this.patrolTimer = 20;
    this.respawnTimer = 0;
    this.mission = null;

    bus.on('playerHit', ({ amount }) => {
      if (this.state !== 'playing') return;
      this.rig.addTrauma(clamp(amount / 40, 0.12, 0.55));
      this.damagePulse = Math.min(1, this.damagePulse + amount / 30);
      this.input.vibrate(0.6, 0.4, 160);
      audio.play('hurt');
    });
    bus.on('playerDown', () => this._onPlayerDown());
    // Atterraggio eroico da grande altezza: breve rallentatore.
    bus.on('landed', ({ hard, impact }) => { if (hard && impact > 24 && this.state === 'playing') this.slowMo(0.4, 0.55); });
    bus.on('explosion', ({ pos, scale }) => {
      const d = pos.distanceTo(this.player.pos);
      this.rig.addTrauma(clamp(scale * 0.5 * (1 - d / (120 * scale)), 0, 0.8));
    });
    bus.on('overheat', () => this.hud.say('Propulsori surriscaldati. Boost disattivato finché non si raffreddano.', 3.5));
    bus.on('beamNotReady', () => { if (!this._beamWarnT || performance.now() - this._beamWarnT > 2500) { this._beamWarnT = performance.now(); this.hud.toast('UNIRAGGIO IN RICARICA'); } });
    bus.on('sonic', () => { this.hud.toast('MACH 0.5 · BARRIERA DEL VENTO'); this.input.vibrate(0.8, 0.8, 300); });
    bus.on('weakPoint', () => { if (!this._wpT || performance.now() - this._wpT > 800) { this._wpT = performance.now(); this.hud.toast('PUNTO DEBOLE ×2'); } });

    this.renderSys.onResize = (w, h, pr) => this.fx.particles.setViewport(h * pr, this.camera.fov);
  }

  // ---------- ciclo di vita ----------
  start(opts) {
    this.mode = opts.mode;
    this.opts = opts;
    this.clearWorld();
    this.player.armor.setScheme(save.data.scheme);
    this.player.applyStats();
    this.weapons.reset();
    this.env.setTime(opts.time ?? 19);
    this.env.setWeather(opts.weather ?? 'clear');
    this.env.snapWeather();
    this.env.cycle = !!opts.cycle;
    this.patrols = opts.enemies !== false;
    this.patrolTimer = 15;
    this.hud.clearAll();
    this.hud.show(true);
    this.state = 'playing';
    this.timeScale = 1;
    this.hitScale = 1;
    this.slow = null;
    this.damagePulse = 0;
    this.respawnTimer = 0;
    const pad = this.city.towerPad;
    this.player.spawn(new THREE.Vector3(pad.x, pad.y + 1.12, pad.z), 0);
    this.rig.yaw = Math.PI; this.rig.pitch = -0.12;
    this.rig.snap(this.player.pos);
    if (opts.mode === 'mission') {
      this.mission = this.missions.start(opts.missionId);
    } else {
      this.mission = null;
      this.hud.setObjective('FREE ROAM', 'Esplora Nova Meridian · Esc per pausa', null);
      this.hud.say('Sistemi online. Benvenuto a Nova Meridian. Premi SPAZIO per decollare.', 5);
      if (this.patrols) this.hud.say('Pattuglie ostili rilevate in città: ogni robot abbattuto vale crediti.', 5);
      this.introCinematic();
    }
    audio.setMusicMood(false);
    this.renderSys.setView(this.scene, this.camera);
    this.fx.particles.setViewport(innerHeight * this.renderSys.pixelRatio(), this.camera.fov);
    this.renderer.compile(this.scene, this.camera);
  }

  /** Inquadratura cinematografica iniziale: la camera gira attorno all'armatura sulla torre. */
  introCinematic(onDone) {
    const p = this.player.pos.clone();
    this.cinematicLock = true;
    this.player.armor.setFaceplate(true);
    document.getElementById('letterbox').classList.add('on');
    const dirTo = (a, r, h) => () => p.clone().add(new THREE.Vector3(Math.sin(a) * r, h, Math.cos(a) * r));
    const look = () => this.player.pos.clone().add(new THREE.Vector3(0, 0.6, 0));
    setTimeout(() => { this.player.armor.setFaceplate(false); audio.play('servo'); }, 1500);
    this.rig.playCinematic([
      { t: 0, pos: dirTo(0.3, 3.2, 0.9), look, fov: 40 },
      { t: 2.2, pos: dirTo(1.2, 3.0, 0.5), look, fov: 38 },
      { t: 4.2, pos: dirTo(2.4, 9, 4), look, fov: 50 },
      { t: 5.6, pos: () => { const d = this.rig.aimDir(new THREE.Vector3()); return this.player.pos.clone().addScaledVector(d, -6.2).add(new THREE.Vector3(0.9, 1.1, 0)); }, look: () => this.player.pos.clone().add(this.rig.aimDir(new THREE.Vector3()).multiplyScalar(30)).add(new THREE.Vector3(0, 1.1, 0)), fov: settings.get('fov') },
    ], () => {
      this.cinematicLock = false;
      document.getElementById('letterbox').classList.remove('on');
      this.rig.initialized = false;
      onDone?.();
    });
  }

  clearWorld() {
    this.missions.cleanup();
    this.enemies.clear();
    this.projectiles.clear();
    this.projectiles.friendlies = [];
    this.fx.clear();
    this.hud.objectiveMarkers = [];
  }

  stop() {
    this.clearWorld();
    this.state = 'idle';
    this.hud.show(false);
    this.hud.clearAll();
    audio.silenceLoops();
    audio.setMusicIntensity(0);
    document.getElementById('letterbox').classList.remove('on');
  }

  // ---------- combattimento ----------
  damageEnemy(t, dmg, pos, kind) {
    if (!t.alive) return;
    t.damage(dmg, pos, kind);
    if (kind !== 'beam') { bus.emit('hitConfirm', {}); audio.play('hit', pos, 0.6); }
    this.weapons.hits++;
  }

  _onKill(e) {
    const cr = e.credits;
    if (this.mission) this.mission.earned += cr;
    else if (this.mode === 'free') save.addCredits(cr);
    this.hud.toast(`${e.name} ABBATTUTO · +${cr} CR`);
    if (e.type === 'titan') { this.hitStop(0.12, 0.05); this.slowMo(0.3, 1.8); }
    else if (e.type !== 'drone') this.hitStop(0.08, 0.1);
    this.input.vibrate(0.5, 0.6, 200);
  }

  /** Hit-stop: rallenta il tempo per un istante; solo la chiamata più recente ripristina. */
  hitStop(duration, scale) {
    const id = ++this._hitStopId;
    this.hitScale = scale;
    setTimeout(() => { if (id === this._hitStopId) this.hitScale = 1; }, duration * 1000);
  }
  /** Rallentatore cinematografico: entra subito, esce con una rampa morbida (tempo reale). */
  slowMo(scale, duration) { this.slow = { scale, t: duration, total: duration }; }
  _updateTimeScale(realDt) {
    let s = 1;
    if (this.slow) {
      this.slow.t -= realDt;
      const out = 0.35;
      s = this.slow.t > out ? this.slow.scale : lerp(1, this.slow.scale, Math.max(0, this.slow.t) / out);
      if (this.slow.t <= 0) this.slow = null;
    }
    this.timeScale = Math.min(s, this.hitScale ?? 1);
  }

  _onPlayerDown() {
    if (this.state !== 'playing') return;
    this.hud.say('Armatura compromessa. Sistemi vitali in emergenza.', 4);
    if (this.mode === 'mission') {
      setTimeout(() => this.missions.fail('Armatura distrutta'), 2500);
    } else {
      this.respawnTimer = 4;
    }
  }

  // ---------- pattuglie del free roam ----------
  _updatePatrols(dt) {
    if (!this.patrols || this.mode !== 'free') return;
    this.patrolTimer -= dt;
    if (this.patrolTimer > 0 || this.enemies.list.length > 10) return;
    this.patrolTimer = rand(28, 45);
    const a = rand(0, Math.PI * 2);
    const c = this.player.pos.clone().add(new THREE.Vector3(Math.cos(a) * 450, 0, Math.sin(a) * 450));
    c.x = clamp(c.x, -1400, 1400); c.z = clamp(c.z, -1400, 1400);
    const r = Math.random();
    if (r < 0.6) { c.y = rand(120, 220); this.enemies.spawnSquad(c, 3 + Math.floor(Math.random() * 3), 'drone'); this.hud.say('Squadriglia di droni in avvicinamento.', 3); }
    else if (r < 0.85) { c.y = 200; this.enemies.spawn('gunship', c); this.enemies.spawnSquad(c.clone().setY(180), 2, 'drone'); this.hud.say('Cannoniera ostile individuata.', 3); }
    else { c.y = 0; this.enemies.spawn('walker', this._nearestRoad(c)); this.hud.say('Camminatore corazzato a livello strada.', 3); }
  }

  _nearestRoad(p) {
    const { pitch, half, road } = LAYOUT;
    const rx = Math.round((p.x + half - road / 2) / pitch) * pitch - half + road / 2;
    return new THREE.Vector3(rx, 0, clamp(p.z, -half, half));
  }

  // ---------- aggiornamento ----------
  update(realDt) {
    if (this.state !== 'playing') return;
    this._updateTimeScale(realDt);
    const dt = realDt * this.timeScale;
    const a = this.input.actions;
    const locked = this.cinematicLock;
    if (!locked) this.rig.handleInput(a, realDt);
    const act = locked ? { forward: 0, right: 0, up: 0, boost: false, brake: false, fire: false, missile: false, beam: false, takeoff: false, lookX: 0, lookY: 0, padLookX: 0, padLookY: 0 } : a;
    this.player.update(dt, act, this.rig);
    this.weapons.update(dt, act);
    this.enemies.update(dt);
    this.projectiles.update(dt);
    this.missions.update(dt);
    this._updatePatrols(dt);
    if (this.respawnTimer > 0) {
      this.respawnTimer -= realDt;
      if (this.respawnTimer <= 0) {
        const pad = this.city.towerPad;
        this.player.spawn(new THREE.Vector3(pad.x, pad.y + 1.12, pad.z), 0);
        this.player.invuln = 3;
        this.rig.snap(this.player.pos);
        this.hud.say('Armatura di riserva attivata sulla torre Aegis.', 3);
      }
    }

    const p = this.player;
    this.rig.rumble = damp(this.rig.rumble, p.boosting ? 0.35 : 0, 4, realDt);
    this.rig.playerRoll = p.bodyRoll;
    this.rig.update(realDt, p.renderPos, p.speed, p.boosting ? 1 : 0);
    this.env.update(dt, this.camera.position);
    cityUniforms.uWet.value = this.env.w.rain;
    this.city.update(dt, this.env.elapsed, this.env.nightFactor, this.camera.position);
    this.fx.update(dt, this.camera, p.speed);

    // Post-processing guidato dal gameplay.
    const cine = this.renderSys.cine.uniforms;
    this.damagePulse = Math.max(0, this.damagePulse - realDt * 0.9);
    const lowHp = p.alive && p.hp / p.maxHp < 0.25 ? 0.35 + Math.sin(performance.now() * 0.006) * 0.15 : 0;
    cine.uDamage.value = clamp(this.damagePulse * 0.8 + lowHp, 0, 1);
    cine.uSpeed.value = damp(cine.uSpeed.value, clamp((p.speed - 50) / 150, 0, 1), 4, realDt);
    const flash = this.env.lightning * (settings.get('reduceFlash') ? 0.08 : 0.35);
    cine.uFlash.value = flash;
    cine.uBars.value = 0;

    // Audio.
    audio.setListener(this.camera.position);
    audio.updateLoops({ thrust: p.state === 'air' ? p.thrustVis : 0.05, speed: p.speed, boost: p.boosting ? 1 : 0, beam: this.weapons.beamActive ? 1 : 0, rain: this.env.w.rain });
    let threat = 0;
    for (const e of this.enemies.list) if (e.alive && e.state === 'attack') threat++;
    audio.setMusicIntensity(clamp(threat / 4, 0, 1) * 0.9 + (this.enemies.list.some((e) => e.type === 'titan' && e.alive) ? 0.4 : 0));
    // Avvisi vocali di A.U.R.A. (con soglie di isteresi e intervalli minimi).
    const hpF = p.hp / p.maxHp;
    if (p.alive && hpF < 0.25 && !this._lowHpSaid) { this._lowHpSaid = true; this.hud.say('Integrità dell\'armatura critica. Allontanati e lascia lavorare l\'autoriparazione.', 4); }
    if (hpF > 0.5) this._lowHpSaid = false;
    const now = performance.now();
    if (now - (this._missileSaid || 0) > 15000 && this.projectiles.missiles.some((m) => m.alive && m.enemy && m.pos.distanceTo(p.pos) < 200)) {
      this._missileSaid = now;
      this.hud.say('Missile in arrivo! Abbattilo con i repulsori o schivalo con il boost.', 3);
    }
    this.hud.update(realDt);
  }
}

export { MISSIONS };
