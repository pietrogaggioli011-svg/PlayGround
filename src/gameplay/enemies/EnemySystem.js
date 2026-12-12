// Direttore degli scontri: ondate, portali di arrivo, pool dei nemici (riuso senza allocazioni),
// turni d'attacco (pochi nemici colpiscono insieme: combattimento leggibile), separazione tra i
// nemici, vittoria a fine ondate. Aggiorna GameState per HUD, musica e test.
import * as THREE from 'three';
import { WAVES, COMBAT, BOSS_ARENA } from '../../core/Constants.js';
import { EventBus, Events } from '../../core/EventBus.js';
import { GameState } from '../../core/GameState.js';
import { Settings } from '../../core/Settings.js';
import { rand, pick } from '../../core/MathUtils.js';
import { Grunt } from './Grunt.js';
import { Gunner } from './Gunner.js';
import { Drone } from './Drone.js';
import { Brute } from './Brute.js';
import { Warlord } from './Warlord.js';
import { BossArena } from './BossArena.js';

const CLASSES = { grunt: Grunt, gunner: Gunner, drone: Drone, brute: Brute, warlord: Warlord };
const PORTAL_C = new THREE.Color(1.3, 0.45, 2.2);
const tmp = new THREE.Vector3();

export class EnemySystem {
  constructor(game) {
    this.game = game;
    this.pool = { grunt: [], gunner: [], drone: [], brute: [], warlord: [] };
    this.list = []; // nemici attivi
    this.tokens = 0;
    this.maxTokens = 2;
    this.queue = [];
    this.portals = [];
    this.waveIndex = -1;
    this.state = 'idle'; // idle | intro | spawning | cleared | done
    this.timer = 0;
    this.enabled = true; // false per test/allenamento libero
    this.arena = new BossArena(game);
    this.arenaRadius = BOSS_ARENA.radius;
    this.boss = null;
    EventBus.on(Events.GAME_START, () => this.begin());
    EventBus.on(Events.ENEMY_KILLED, (e) => this.onKilled(e));
  }

  get waves() { return this.customWaves || WAVES; }

  begin() {
    this.reset();
    if (!this.enabled) return;
    GameState.totalWaves = this.waves.length;
    this.state = 'intro';
    this.timer = 3;
    EventBus.emit(Events.UI_OBJECTIVE, { text: 'Respingi l\'invasione aliena' });
  }

  // ---------------------------------------------------------------- pool
  obtain(type) {
    const free = this.pool[type].find((e) => !e.active);
    if (free) return free;
    const e = new CLASSES[type](this.game);
    this.pool[type].push(e);
    return e;
  }

  spawn(type, pos, opts = {}) {
    const e = this.obtain(type);
    const h = this.game.hero;
    const yaw = h ? Math.atan2(h.pos.x - pos.x, h.pos.z - pos.z) : 0;
    e.activate(pos, yaw, opts);
    e.isMinion = !!opts.minion;
    this.list.push(e);
    GameState.enemiesAlive = this.aliveCount();
    EventBus.emit(Events.ENEMY_SPAWNED, { enemy: e });
    return e;
  }

  aliveCount() { let n = 0; for (const e of this.list) if (e.alive) n++; return n; }

  // ---------------------------------------------------------------- turni d'attacco
  takeToken() {
    if (this.tokens >= this.maxTokens) return false;
    this.tokens++;
    return true;
  }

  returnToken() { this.tokens = Math.max(0, this.tokens - 1); }

  // ---------------------------------------------------------------- ondate
  startWave(i) {
    const w = this.waves[i];
    this.waveIndex = i;
    GameState.wave = i + 1;
    if (w.boss) { this.startBossWave(i, w); return; }
    const q = [];
    for (const [type, count] of Object.entries(w.spawns)) for (let k = 0; k < count; k++) q.push(type);
    // ordine: mischiati, i bruti arrivano a metà ondata
    for (let k = q.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [q[k], q[j]] = [q[j], q[k]]; }
    const brutes = q.filter((t) => t === 'brute');
    const rest = q.filter((t) => t !== 'brute');
    rest.splice(Math.floor(rest.length * 0.4), 0, ...brutes);
    this.queue = rest;
    this.maxTokens = 2 + Math.floor(i / 2);
    this.state = 'spawning';
    this.timer = 0.5;
    GameState.enemiesRemaining = this.queue.length;
    EventBus.emit(Events.WAVE_START, { index: i, title: w.title });
    EventBus.emit(Events.UI_TOAST, { title: `Ondata ${i + 1}`, subtitle: w.title });
    EventBus.emit(Events.UI_OBJECTIVE, { text: `Sconfiggi gli invasori · ondata ${i + 1}/${this.waves.length}` });
  }

  // ---------------------------------------------------------------- boss
  // Ondata del boss: l'eroe raggiunge l'arena (colonna di luce), poi si alza la barriera e arriva il boss.
  startBossWave(i, w) {
    this.state = 'travel';
    this.bossType = w.boss;
    this.arena.showBeacon(true);
    const c = this.arena.center();
    EventBus.emit(Events.WAVE_START, { index: i, title: w.title, boss: true });
    EventBus.emit(Events.UI_TOAST, { title: 'Ultima battaglia', subtitle: w.title });
    EventBus.emit(Events.UI_OBJECTIVE, { text: 'Raggiungi l\'arena: segui la colonna di luce' });
    EventBus.emit(Events.UI_WAYPOINT, { pos: c.setY(3) });
  }

  beginBoss(opts = {}) {
    const c = this.arena.center();
    this.state = 'boss';
    this.arena.showBeacon(false);
    this.arena.raiseWall(true);
    EventBus.emit(Events.UI_WAYPOINT, { pos: null });
    EventBus.emit(Events.UI_OBJECTIVE, { text: '' });
    c.y = this.game.collision.groundHeight(c.x, c.z, 0.5);
    this.boss = this.spawn(this.bossType || 'warlord', c, { arena: c.clone(), intro: opts.intro, spawnDur: 0 });
    this.maxTokens = 2;
    return this.boss;
  }

  // Servitori evocati dal boss: portali attorno al centro dell'arena.
  summon(spawns, center) {
    const ground = [];
    const air = [];
    for (const [type, n] of Object.entries(spawns)) for (let k = 0; k < n; k++) (type === 'drone' ? air : ground).push(type);
    const groups = [];
    for (let k = 0; k < ground.length; k += 3) groups.push(ground.slice(k, k + 3));
    if (air.length) groups.push(air);
    const a0 = Math.random() * Math.PI * 2;
    groups.forEach((types, k) => {
      const a = a0 + (k / groups.length) * Math.PI * 2;
      const p = new THREE.Vector3(center.x + Math.cos(a) * 17, 0, center.z + Math.sin(a) * 17);
      if (types[0] === 'drone') p.y = rand(9, 13);
      else p.y = this.game.collision.groundHeight(p.x, p.z, 0.5);
      this.openPortal(p, types, { minion: true });
    });
  }

  minionsAlive() {
    let n = 0;
    for (const p of this.portals) if (p.minion) n += p.types.length;
    for (const e of this.list) if (e.alive && e.isMinion) n++;
    return n;
  }

  killMinions() {
    this.portals = this.portals.filter((p) => !p.minion);
    for (const e of [...this.list]) if (e.alive && e.isMinion) e.die({ damage: 0 }, tmp.set(0, 2, 0));
  }

  bossDefeated() {
    this.state = 'bossDown';
    this.timer = 4.5;
    this.boss = null;
    this.arena.raiseWall(false);
    this.killMinions();
    EventBus.emit(Events.UI_OBJECTIVE, { text: '' });
  }

  // Sceglie un punto d'arrivo: incrocio a media distanza dall'eroe.
  portalPoint(type) {
    const h = this.game.hero;
    const pts = this.game.city.spawnPoints;
    const cands = pts.filter((p) => { const d = Math.hypot(p.x - h.pos.x, p.z - h.pos.z); return d > 22 && d < 58; });
    // preferisce i portali davanti alla camera: l'arrivo dei nemici deve essere visibile
    const fwd = this.game.cameraRig.forward;
    const seen = cands.filter((p) => { const dx = p.x - h.pos.x; const dz = p.z - h.pos.z; return (dx * fwd.x + dz * fwd.z) / Math.hypot(dx, dz) > 0.35; });
    const pool = seen.length && Math.random() < 0.75 ? seen : cands;
    const p = (pool.length ? pick(pool) : pts.reduce((a, b) => (Math.hypot(a.x - h.pos.x, a.z - h.pos.z) < Math.hypot(b.x - h.pos.x, b.z - h.pos.z) ? a : b))).clone();
    p.x += rand(-4, 4); p.z += rand(-4, 4);
    if (type === 'drone') p.y = rand(9, 16);
    return p;
  }

  openPortal(pos, types, opts = {}) {
    const g = this.game;
    const h = g.hero;
    const normal = tmp.set(h.pos.x - pos.x, 0, h.pos.z - pos.z).normalize().clone();
    const center = pos.clone();
    center.y += pos.y > 1 ? 0 : 2.2;
    const big = types.includes('brute');
    center.y += big ? 1 : 0;
    g.vfx.portal(center, normal, big ? 3.6 : 2.6, 1.2 + types.length * 0.45);
    g.vfx.ring(center, { color: PORTAL_C, radius: big ? 6 : 4.5, r0: 0.4, duration: 0.7, opacity: 0.9, normal });
    g.vfx.sphere(center, { color: new THREE.Color(0.8, 0.3, 1.4), radius: 3, r0: 0.5, duration: 0.6, opacity: 0.7 });
    g.vfx.flash(center, 0xb070ff, 30, 22, 0.5);
    g.vfx.emit({ pos: center, count: 40, speed: [3, 10], life: [0.4, 0.9], size: [0.15, 0.35], color: [1.6, 0.6, 2.6], color2: [0.5, 0.1, 1.2], drag: 2 });
    g.audio?.play('portal', center);
    this.portals.push({ pos: center, normal, t: 0, types: [...types], spawnT: 0.35, minion: !!opts.minion });
  }

  updatePortals(dt) {
    const g = this.game;
    for (let i = this.portals.length - 1; i >= 0; i--) {
      const p = this.portals[i];
      p.t += dt;
      p.spawnT -= dt;
      // luce e vortice di particelle
      p.lightT = (p.lightT || 0) - dt;
      if (p.lightT <= 0) { g.vfx.flash(p.pos, 0x9a50ff, 14, 18, 0.32); p.lightT = 0.3; }
      if (Math.random() < 0.8) g.vfx.emit({ pos: p.pos, count: 2, exact: true, jitter: 1.8, speed: [-3, -1], life: [0.3, 0.6], size: [0.12, 0.3], color: [1.4, 0.5, 2.4], drag: 0 });
      if (p.spawnT <= 0 && p.types.length) {
        const type = p.types.shift();
        const pos = p.pos.clone();
        if (type !== 'drone') { pos.y = g.collision.groundHeight(pos.x, pos.z, 0.5); pos.x += rand(-1.5, 1.5); pos.z += rand(-1.5, 1.5); }
        this.spawn(type, pos, { minion: p.minion });
        g.vfx.emit({ pos: p.pos, count: 16, speed: [4, 9], life: [0.3, 0.6], size: [0.15, 0.3], color: [1.6, 0.6, 2.6], drag: 2 });
        p.spawnT = 0.45;
      }
      if (!p.types.length && p.t > 1.2) this.portals.splice(i, 1);
    }
  }

  update(dt) {
    const g = this.game;
    this.arena.update(dt);
    for (const e of this.list) e.update(dt);
    this.arena.confine(g.hero);
    this.separate();
    // rimuove i nemici disattivati (restano nel pool)
    for (let i = this.list.length - 1; i >= 0; i--) if (!this.list[i].active) this.list.splice(i, 1);
    this.updatePortals(dt);
    GameState.enemiesAlive = this.aliveCount();
    GameState.enemiesRemaining = this.queue.length + this.portals.reduce((n, p) => n + p.types.length, 0) + GameState.enemiesAlive;
    if (!this.enabled || GameState.mode !== 'playing' || !g.hero) return;

    this.timer -= dt;
    if (this.state === 'intro' && this.timer <= 0) this.startWave(0);
    else if (this.state === 'spawning') {
      const cap = Settings.quality().maxEnemies;
      if (this.timer <= 0 && this.queue.length) {
        const room = cap - GameState.enemiesAlive - this.portals.reduce((n, p) => n + p.types.length, 0);
        if (room > 0) {
          // gruppo di 1-4 dallo stesso portale (i droni hanno il loro portale in quota)
          const first = this.queue[0];
          const group = [];
          while (group.length < Math.min(room, first === 'brute' ? 1 : 4) && this.queue.length && (this.queue[0] === 'drone') === (first === 'drone') && (this.queue[0] !== 'brute' || group.length === 0)) {
            group.push(this.queue.shift());
            if (first === 'brute') break;
          }
          this.openPortal(this.portalPoint(first), group);
          this.timer = rand(1.6, 3.2);
        } else this.timer = 0.5;
      }
      if (!this.queue.length && !this.portals.length && GameState.enemiesAlive === 0) this.waveCleared();
    } else if (this.state === 'travel') {
      const c = this.arena.center();
      if (Math.hypot(g.hero.pos.x - c.x, g.hero.pos.z - c.z) < BOSS_ARENA.trigger) this.beginBoss();
    } else if (this.state === 'bossDown' && this.timer <= 0) {
      this.victory();
    } else if (this.state === 'cleared' && this.timer <= 0) {
      if (this.waveIndex + 1 < this.waves.length) this.startWave(this.waveIndex + 1);
      else this.victory();
    }
  }

  waveCleared() {
    this.state = 'cleared';
    this.timer = 4;
    EventBus.emit(Events.WAVE_CLEARED, { index: this.waveIndex });
    const last = this.waveIndex + 1 >= this.waves.length;
    EventBus.emit(Events.UI_TOAST, { title: last ? 'Invasione respinta' : 'Ondata superata', subtitle: last ? '' : 'Arrivano altri portali...' });
    if (!last) EventBus.emit(Events.UI_OBJECTIVE, { text: 'Preparati alla prossima ondata' });
  }

  victory() {
    this.state = 'done';
    EventBus.emit(Events.UI_OBJECTIVE, { text: '' });
    this.game.endGame(true);
  }

  onKilled({ enemy }) {
    if (!(enemy instanceof Grunt || enemy instanceof Gunner || enemy instanceof Drone || enemy instanceof Brute || enemy instanceof Warlord)) return;
    GameState.kills++;
    this.game.combat.addScore(enemy.def.score);
    if (enemy.isBoss) { this.bossDefeated(); return; }
    // ultimo nemico dell'ondata: rallentatore cinematografico
    const remaining = this.queue.length + this.portals.reduce((n, p) => n + p.types.length, 0) + this.aliveCount();
    if (this.state === 'spawning' && remaining === 0) {
      EventBus.emit(Events.TIME_SLOW, { scale: 0.25, duration: 0.9 });
      EventBus.emit(Events.CAMERA_ZOOM, { amount: 0.35, duration: 1.0 });
    }
  }

  // Separazione semplice: i nemici non si compenetrano tra loro né con l'eroe.
  separate() {
    const L = this.list;
    const h = this.game.hero;
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (!a.alive || a.grabbed) continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j];
        if (!b.alive || b.grabbed || a.flying !== b.flying) continue;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const r = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 > r * r || d2 < 1e-6 || Math.abs(a.position.y - b.position.y) > 2) continue;
        const d = Math.sqrt(d2);
        const push = (r - d) * 0.5;
        const wa = b.def.mass / (a.def.mass + b.def.mass);
        a.position.x -= (dx / d) * push * 2 * wa; a.position.z -= (dz / d) * push * 2 * wa;
        b.position.x += (dx / d) * push * 2 * (1 - wa); b.position.z += (dz / d) * push * 2 * (1 - wa);
      }
      if (h && h.alive && !a.flying) {
        const dx = a.position.x - h.pos.x;
        const dz = a.position.z - h.pos.z;
        const r = a.radius + h.def.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r && d2 > 1e-6 && Math.abs(a.position.y - h.pos.y) < 1.8) {
          const d = Math.sqrt(d2);
          a.position.x += (dx / d) * (r - d);
          a.position.z += (dz / d) * (r - d);
        }
      }
    }
  }

  onQualityChanged(q) {
    for (const type in this.pool) for (const e of this.pool[type]) if (e.active) e.model.root.traverse((o) => { if (o.isMesh) o.castShadow = q.enemyShadows && o.material !== e.model.mats.glow; });
  }

  reset() {
    for (const e of this.list) e.deactivate();
    this.list.length = 0;
    this.arena.reset();
    this.boss = null;
    EventBus.emit(Events.BOSS_BAR, { boss: null });
    EventBus.emit(Events.UI_WAYPOINT, { pos: null });
    this.queue.length = 0;
    this.portals.length = 0;
    this.tokens = 0;
    this.waveIndex = -1;
    this.state = 'idle';
    GameState.enemiesAlive = 0;
    GameState.enemiesRemaining = 0;
  }
}

export { COMBAT };
