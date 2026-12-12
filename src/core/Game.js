// Orchestratore: crea i sistemi, gestisce il ciclo di gioco, il tempo (slow-motion, hitstop) e gli stati.
import * as THREE from 'three';
import { CAMERA, WORLD, COMBAT } from './Constants.js';
import { EventBus, Events } from './EventBus.js';
import { GameState } from './GameState.js';
import { Settings } from './Settings.js';
import { Input } from './Input.js';
import { RenderSystem } from '../systems/RenderSystem.js';
import { SkySystem } from '../systems/SkySystem.js';
import { CollisionWorld } from '../systems/CollisionWorld.js';
import { CameraRig } from '../systems/CameraRig.js';
import { City } from '../level/City.js';
import { setMaxAnisotropy } from '../level/Textures.js';
import { IronMan } from '../gameplay/heroes/IronMan.js';
import { Hulk } from '../gameplay/heroes/Hulk.js';
import { Thor } from '../gameplay/heroes/Thor.js';
import { Captain } from '../gameplay/heroes/Captain.js';
import { VFXSystem } from '../vfx/VFXSystem.js';
import { AudioSystem } from '../audio/AudioSystem.js';
import { CombatSystem } from '../gameplay/CombatSystem.js';
import { ProjectileSystem } from '../gameplay/Projectiles.js';
import { PropSystem } from '../level/Props.js';
import { DummySystem } from '../gameplay/TrainingDummy.js';
import { EnemySystem } from '../gameplay/enemies/EnemySystem.js';

const HERO_CLASSES = { ironman: IronMan, hulk: Hulk, thor: Thor, captain: Captain };

export class Game {
  constructor(container, ui) {
    this.container = container;
    this.ui = ui;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA.FOV, window.innerWidth / window.innerHeight, CAMERA.NEAR, CAMERA.FAR);
    this.render = new RenderSystem(container, this.scene, this.camera);
    setMaxAnisotropy(this.render.renderer.capabilities.getMaxAnisotropy());
    this.collision = new CollisionWorld();
    this.sky = new SkySystem(this.scene, this.render.renderer);
    this.sky.setShadowMapSize(Settings.quality().shadowMapSize);
    this.city = new City(this.scene, this.collision, Settings.quality());
    this.input = new Input(this.render.renderer.domElement);
    this.cameraRig = new CameraRig(this.camera, this.collision);
    this.systems = []; // sistemi aggiuntivi con update(dt, realDt)
    // Ordine di aggiornamento: combattimento -> proiettili -> oggetti -> effetti -> audio
    this.combat = this.addSystem(new CombatSystem(this));
    this.enemies = this.addSystem(new EnemySystem(this));
    this.projectiles = this.addSystem(new ProjectileSystem(this));
    this.props = this.addSystem(new PropSystem(this));
    this.dummies = this.addSystem(new DummySystem(this));
    this.vfx = this.addSystem(new VFXSystem(this));
    this.audio = this.addSystem(new AudioSystem(this));
    this.dirty = false; // true dopo una partita: serve un reset prima della prossima
    // Strumenti di debug per test automatici e prove manuali dalla console.
    this.debug = { spawnDummy: (x, y, z, hp) => this.dummies.spawn(x, y, z, hp) };

    this.hero = null;
    this.slowmo = { scale: 1, time: 0 };
    this.hitstop = 0;
    this.last = performance.now();
    this.fps = 60;
    this.frameCount = 0;
    this.menuOrbit = 0;

    this.input.onLockChange = (locked) => {
      if (!locked && GameState.mode === 'playing' && !this.ignoreUnlock) this.pause();
    };
    EventBus.on(Events.TIME_SLOW, ({ scale, duration }) => {
      if (scale < this.slowmo.scale || this.slowmo.time <= 0) this.slowmo = { scale, time: duration };
    });
    EventBus.on(Events.HITSTOP, ({ duration }) => { this.hitstop = Math.max(this.hitstop, duration); });
    EventBus.on(Events.SETTINGS_CHANGED, ({ key }) => {
      if (key === 'quality') {
        this.render.applyQuality();
        this.sky.setShadowMapSize(Settings.quality().shadowMapSize);
        for (const s of this.systems) s.onQualityChanged?.(Settings.quality());
      }
    });
    // Sconfitta: la schermata finale arriva dopo la caduta dell'eroe (tempo reale di gioco).
    EventBus.on(Events.HERO_DIED, () => { this.deathTimer = 2.4; });
    // Eroe colpito: scossa proporzionale al danno.
    EventBus.on(Events.HERO_DAMAGED, ({ amount }) => EventBus.emit(Events.CAMERA_SHAKE, { amount: Math.min(0.45, 0.08 + amount / 70) }));
    // Schivata perfetta: rallentamento del tempo e bagliore.
    EventBus.on(Events.HERO_PERFECT_DODGE, ({ hero }) => {
      if (GameState.time - (this.lastPerfect ?? -9) < 1.2) return;
      this.lastPerfect = GameState.time;
      EventBus.emit(Events.TIME_SLOW, { scale: COMBAT.PERFECT_DODGE_SLOW, duration: COMBAT.PERFECT_DODGE_TIME });
      EventBus.emit(Events.UI_TOAST, { title: 'Schivata perfetta', subtitle: '' });
      this.vfx.sphere(hero.chest(new THREE.Vector3()), { color: new THREE.Color(0.5, 0.8, 1.4), radius: 5, duration: 0.5, opacity: 0.7 });
    });

    this.cameraRig.pivot.set(0, 30, 60);
    this.render.renderer.setAnimationLoop(() => this.frame());
  }

  addSystem(system) { this.systems.push(system); return system; }

  spawnHero(id = GameState.heroId, skin) {
    if (this.hero) this.hero.dispose();
    const Cls = HERO_CLASSES[id] || IronMan;
    this.hero = new Cls(this, skin);
    this.hero.spawn(new THREE.Vector3(0, 0, WORLD.CELL / 2), Math.PI);
    this.cameraRig.snapTo(this.hero);
    return this.hero;
  }

  resetSystems() {
    for (const s of this.systems) s.reset?.();
    this.dirty = false;
  }

  start(heroId = 'ironman', skin) {
    if (this.dirty) this.resetSystems();
    this.dirty = true;
    this.deathTimer = 0;
    GameState.reset();
    GameState.heroId = heroId;
    GameState.mode = 'playing';
    this.spawnHero(heroId, skin);
    this.slowmo = { scale: 1, time: 0 };
    this.hitstop = 0;
    EventBus.emit(Events.GAME_START, { heroId });
    this.input.requestLock();
  }

  pause() {
    if (GameState.mode !== 'playing') return;
    GameState.mode = 'paused';
    this.input.releaseAll();
    EventBus.emit(Events.GAME_PAUSE);
  }

  resume() {
    if (GameState.mode !== 'paused') return;
    GameState.mode = 'playing';
    this.last = performance.now();
    EventBus.emit(Events.GAME_RESUME);
    this.input.requestLock();
  }

  endGame(victory) {
    if (GameState.mode !== 'playing') return;
    GameState.mode = victory ? 'victory' : 'defeat';
    this.ignoreUnlock = true;
    this.input.exitLock();
    setTimeout(() => { this.ignoreUnlock = false; }, 300);
    EventBus.emit(victory ? Events.GAME_VICTORY : Events.GAME_OVER, { score: GameState.score });
  }

  toMenu() {
    GameState.mode = 'menu';
    this.resetSystems();
    if (this.hero) { this.hero.dispose(); this.hero = null; }
    EventBus.emit(Events.GAME_MENU);
  }

  frame() {
    if (this.manual) return; // i test pilotano il tempo con advanceTime()
    const now = performance.now();
    const realDt = Math.min((now - this.last) / 1000, 1 / 20);
    this.last = now;
    this.fps = this.fps * 0.95 + (realDt > 0 ? 1 / realDt : 60) * 0.05;
    if (GameState.mode === 'playing') this.step(realDt);
    else this.idle(realDt);
    this.render.render();
    this.frameCount++;
  }

  timeScale(realDt) {
    let scale = 1;
    if (this.slowmo.time > 0) {
      this.slowmo.time -= realDt;
      scale = this.slowmo.scale;
    }
    if (this.hitstop > 0) {
      this.hitstop -= realDt;
      scale = Math.min(scale, 0.05);
    }
    GameState.timeScale = scale;
    return scale;
  }

  step(realDt) {
    if (this.deathTimer > 0) {
      this.deathTimer -= realDt;
      if (this.deathTimer <= 0) { this.endGame(false); return; }
    }
    const dt = realDt * this.timeScale(realDt);
    GameState.time += dt;
    if (GameState.comboTimer > 0) {
      GameState.comboTimer -= dt;
      if (GameState.comboTimer <= 0) { GameState.combo = 0; EventBus.emit(Events.COMBO_CHANGED, { combo: 0 }); }
    }
    const look = this.input.consumeLook();
    this.cameraRig.look(look.x, look.y);
    if (this.input.wasPressed('pause')) this.pause();
    const hero = this.hero;
    if (hero) hero.update(dt, this.input, this.cameraRig);
    for (const s of this.systems) s.update?.(dt, realDt);
    this.sky.update(dt, this.camera, hero ? hero.pos : this.cameraRig.pivot);
    this.city.update(dt, this.sky.nightFactor);
    this.render.setBloomThreshold(1.05 + this.sky.dayFactor * 2.4);
    if (hero) this.cameraRig.update(realDt, hero, this.combat?.lockTarget || null);
    this.input.endFrame();
  }

  // Menu: la camera orbita lentamente sulla città.
  idle(realDt) {
    this.menuOrbit += realDt * 0.05;
    for (const s of this.systems) s.idleUpdate?.(realDt);
    if (GameState.mode === 'menu') {
      const r = 165;
      this.camera.position.set(Math.sin(this.menuOrbit) * r, 118 + Math.sin(this.menuOrbit * 0.7) * 10, Math.cos(this.menuOrbit) * r);
      this.camera.lookAt(20, 40, -60);
      this.sky.update(realDt * 0.6, this.camera, this.camera.position);
      this.city.update(realDt, this.sky.nightFactor);
      this.render.setBloomThreshold(1.05 + this.sky.dayFactor * 2.4);
    }
    this.input.consumeLook();
    if (GameState.mode === 'paused' && this.input.wasPressed('pause')) { /* gestito dalla UI */ }
    this.input.endFrame();
  }

  // ---------- Hook per test automatici e agenti ----------
  advanceTime(ms) {
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let i = 0; i < steps; i++) {
      if (GameState.mode === 'playing') this.step(1 / 60); else this.idle(1 / 60);
    }
    this.render.render();
  }

  textState() {
    const h = this.hero;
    return JSON.stringify({
      mode: GameState.mode,
      hour: Number(GameState.hour.toFixed(2)),
      hero: h ? {
        id: h.id, mode: h.mode, pos: h.pos.toArray().map((v) => Number(v.toFixed(2))), speed: Number(h.vel.length().toFixed(2)),
        health: Math.round(h.health), energy: Math.round(h.energy), grounded: h.grounded, boosting: !!h.boosting,
        action: h.action ? h.action.def.name : null, guarding: !!h.guarding, sprinting: !!h.sprinting, dodging: (h.dodgeT || 0) > 0,
        weapon: h.hammerState || h.shieldState || null, rage: (h.rageT || 0) > 0,
      } : null,
      wave: GameState.wave,
      totalWaves: GameState.totalWaves,
      enemies: GameState.enemiesAlive,
      remaining: GameState.enemiesRemaining,
      enemyList: this.enemies.list.filter((e) => e.alive).slice(0, 8).map((e) => ({ type: e.type, state: e.state, hp: Math.round(e.hp), pos: e.position.toArray().map((v) => Number(v.toFixed(1))) })),
      boss: (() => {
        const b = this.enemies.boss;
        if (!b || !b.active) return null;
        return { hp: Math.round(b.hp), max: Math.round(b.maxHpNow), phase: b.phaseN, state: b.state, attack: b.attack ? b.attack.name : null, shielded: !!b.shielded, pos: b.position.toArray().map((v) => Number(v.toFixed(1))) };
      })(),
      encounter: this.enemies.state,
      style: GameState.styleRank || 'D', stylePoints: Math.round(GameState.style || 0),
      score: GameState.score,
      combo: GameState.combo,
      kills: GameState.kills,
      fps: Math.round(this.fps),
    });
  }
}
