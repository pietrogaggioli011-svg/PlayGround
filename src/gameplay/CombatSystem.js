// Combattimento condiviso: registro bersagli, aggancio, assistenza alla mira, danni (singolo, area,
// raggio, arco corpo a corpo), combo, rango di stile e punteggio. Eroi e nemici passano tutti da qui.
import * as THREE from 'three';
import { COMBAT } from '../core/Constants.js';
import { EventBus, Events } from '../core/EventBus.js';
import { GameState } from '../core/GameState.js';
import { clamp } from '../core/MathUtils.js';

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const frustum = new THREE.Frustum();
const projM = new THREE.Matrix4();

export class CombatSystem {
  constructor(game) {
    this.game = game;
    this.targets = [];
    this.lockTarget = null;
    this.finisherCandidate = null;
    this.hit = {};
    this.clock = 0;
    this.recentMoves = [];
    this.lastStyle = { key: '', t: -1 };
    EventBus.on(Events.ENEMY_KILLED, ({ enemy }) => {
      if (this.lockTarget === enemy) this.lockTarget = this.bestTarget(enemy.position, 25) || null;
    });
    // il rango di stile premia la varietà e cala quando l'eroe viene colpito
    EventBus.on(Events.HERO_DAMAGED, ({ amount }) => { if (amount > 0) this.loseStyle(COMBAT.STYLE_HIT_PENALTY * clamp(amount / 20, 0.25, 1)); });
    EventBus.on(Events.HERO_PARRY, () => this.addStyle(70));
    EventBus.on(Events.HERO_PERFECT_DODGE, () => this.addStyle(45));
  }

  register(t) { this.targets.push(t); }
  unregister(t) {
    const i = this.targets.indexOf(t);
    if (i >= 0) this.targets.splice(i, 1);
    if (this.lockTarget === t) this.lockTarget = null;
  }

  // ---------- Aggancio ----------
  toggleLock() {
    if (this.lockTarget) { this.lockTarget = null; return; }
    this.lockTarget = this.bestTarget();
  }

  bestTarget(near = null, maxDist = COMBAT.LOCK_RANGE) {
    const cam = this.game.cameraRig;
    const hero = this.game.hero;
    if (!hero) return null;
    const origin = near || hero.pos;
    let best = null;
    let bestScore = Infinity;
    for (const t of this.targets) {
      if (!t.alive) continue;
      t.aimPoint(tmp);
      const d = tmp.distanceTo(origin);
      if (d > maxDist) continue;
      tmp2.subVectors(tmp, cam.camera.position).normalize();
      const ang = Math.acos(clamp(tmp2.dot(cam.lookDir), -1, 1));
      if (!near && ang > 0.9) continue;
      const score = ang * 40 + d * 0.5 - (t.isBoss ? 15 : 0);
      if (score < bestScore && this.visible(tmp)) { bestScore = score; best = t; }
    }
    return best;
  }

  cycleLock(dir) {
    const alive = this.targets.filter((t) => t.alive && t.position.distanceTo(this.game.hero.pos) < COMBAT.LOCK_RANGE);
    if (!alive.length) { this.lockTarget = null; return; }
    const cam = this.game.cameraRig;
    alive.sort((a, b) => cam.angleTo(Math.atan2(a.position.x - cam.camera.position.x, a.position.z - cam.camera.position.z))
      - cam.angleTo(Math.atan2(b.position.x - cam.camera.position.x, b.position.z - cam.camera.position.z)));
    const i = alive.indexOf(this.lockTarget);
    this.lockTarget = alive[(i + dir + alive.length) % alive.length];
  }

  visible(point) {
    const c = this.game.camera.position;
    tmp3.subVectors(point, c);
    const d = tmp3.length();
    tmp3.divideScalar(d);
    const h = this.game.collision.raycast(c.x, c.y, c.z, tmp3.x, tmp3.y, tmp3.z, d, this.hit);
    return !h || h.box === 'ground' || h.dist > d - 1.5;
  }

  // Assistenza alla mira: bersaglio vicino al centro dello schermo.
  assistTarget(ro, rd, from, range) {
    let best = null;
    let bestA = COMBAT.AIM_ASSIST_ANGLE;
    for (const t of this.targets) {
      if (!t.alive) continue;
      t.aimPoint(tmp);
      if (from && tmp.distanceTo(from) > range) continue;
      tmp2.subVectors(tmp, ro);
      const d = tmp2.length();
      tmp2.divideScalar(d);
      const a = Math.acos(clamp(tmp2.dot(rd), -1, 1)) - Math.atan((t.radius * 1.5) / d);
      if (a < bestA) { bestA = a; best = t; }
    }
    return best;
  }

  raycastEnemies(ro, rd, range) {
    let best = null;
    let bestD = range;
    for (const t of this.targets) {
      if (!t.alive) continue;
      t.aimPoint(tmp);
      const r = t.radius * 1.3 + 0.3;
      tmp2.subVectors(tmp, ro);
      const proj = tmp2.dot(rd);
      if (proj < 0 || proj > bestD) continue;
      const d2 = tmp2.lengthSq() - proj * proj;
      if (d2 < r * r) { bestD = proj; best = t; }
    }
    return best ? { target: best, dist: bestD } : null;
  }

  // Primo bersaglio colpito da un segmento (proiettili).
  segmentHit(a, b, radius, skip = null) {
    tmp3.subVectors(b, a);
    const len = tmp3.length();
    if (len < 1e-6) return null;
    tmp3.divideScalar(len);
    let best = null;
    let bestT = len;
    for (const t of this.targets) {
      if (!t.alive || t === skip) continue;
      const r = t.radius + radius;
      // capsula approssimata con due sfere (busto e gambe)
      for (const hy of t.hitHeights || [0.5]) {
        tmp.copy(t.position); tmp.y += t.height * hy;
        tmp2.subVectors(tmp, a);
        const proj = clamp(tmp2.dot(tmp3), 0, len);
        const cx = a.x + tmp3.x * proj - tmp.x; const cy = a.y + tmp3.y * proj - tmp.y; const cz = a.z + tmp3.z * proj - tmp.z;
        if (cx * cx + cy * cy + cz * cz < r * r && proj < bestT) { bestT = proj; best = t; }
      }
    }
    return best ? { target: best, dist: bestT, point: a.clone().addScaledVector(tmp3, bestT) } : null;
  }

  // ---------- Applicazione danni ----------
  applyHit(target, hit) {
    if (!target.alive) return null;
    const res = target.takeHit(hit);
    if (!res) return null;
    EventBus.emit(Events.HIT, { source: hit.source || 'hero', target, hit, point: hit.point || target.aimPoint(new THREE.Vector3()), killed: res.killed, damage: res.damage });
    if ((hit.source || 'hero') === 'hero') {
      this.addCombo();
      this.styleFromHit(target, hit, res);
      if (hit.hitstop) EventBus.emit(Events.HITSTOP, { duration: hit.hitstop });
    }
    return res;
  }

  // ---------- Rango di stile ----------
  // Ogni colpo vale punti: di più se pesante, aereo, una finisher o un contrattacco; ripetere
  // sempre la stessa mossa rende sempre meno, cambiarla dà un bonus.
  styleFromHit(target, hit, res) {
    const action = this.game.hero?.action?.def.name;
    const key = hit.move || action || hit.type || 'hit';
    let pts = hit.finisher ? 160 : hit.heavy ? 22 : 12;
    if (key === 'counter') pts += 40;
    if (hit.air || target.state === 'air') pts += 10;
    if (res.killed) pts += 14;
    // più bersagli dello stesso colpo nello stesso istante: solo il primo vale pieno
    if (this.lastStyle.key === key && this.clock - this.lastStyle.t < 0.06) pts *= 0.3;
    else {
      const used = this.recentMoves.filter((m) => m === key).length;
      pts *= used === 0 ? 1.5 : Math.max(0.3, 1 - used * 0.2);
      this.recentMoves.push(key);
      if (this.recentMoves.length > 6) this.recentMoves.shift();
    }
    this.lastStyle.key = key;
    this.lastStyle.t = this.clock;
    this.addStyle(pts);
  }

  addStyle(pts) {
    GameState.style = Math.min(COMBAT.STYLE_MAX, (GameState.style || 0) + pts);
    this.updateRank();
  }

  loseStyle(frac) {
    GameState.style = (GameState.style || 0) * (1 - frac);
    this.updateRank();
  }

  rankIndex(style) {
    const R = COMBAT.STYLE_RANKS;
    let i = 0;
    while (i < R.length - 1 && style >= R[i + 1].min) i++;
    return i;
  }

  styleRank() { return COMBAT.STYLE_RANKS[this.rankIndex(GameState.style || 0)]; }

  updateRank() {
    const R = COMBAT.STYLE_RANKS;
    const i = this.rankIndex(GameState.style || 0);
    const prev = R.findIndex((r) => r.rank === GameState.styleRank);
    if (R[i].rank === GameState.styleRank) return;
    GameState.styleRank = R[i].rank;
    if (i > R.findIndex((r) => r.rank === (GameState.bestRank || 'D'))) GameState.bestRank = R[i].rank;
    EventBus.emit(Events.STYLE_RANK, { rank: R[i].rank, label: R[i].label, color: R[i].color, up: i > prev });
  }

  // Danno ad area con attenuazione e spinta radiale.
  damageRadius(center, radius, hit, opts = {}) {
    let count = 0;
    for (const t of [...this.targets]) {
      if (!t.alive || t === opts.skip) continue;
      t.aimPoint(tmp);
      const d = tmp.distanceTo(center);
      if (d > radius + t.radius) continue;
      const k = opts.noFalloff ? 1 : clamp(1 - (d / (radius + t.radius)) * 0.6, 0.4, 1);
      tmp2.subVectors(t.position, center); tmp2.y = 0;
      if (tmp2.lengthSq() < 0.01) tmp2.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      tmp2.normalize();
      const knock = tmp2.clone().multiplyScalar((hit.knockForce || 8) * k);
      knock.y = (hit.launch || 0) * k;
      if (this.applyHit(t, { ...hit, damage: hit.damage * k, knock, point: tmp.clone() })) count++;
    }
    this.game.props?.damageRadius(center, radius, hit.damage, hit.source);
    if (hit.breaksLamps !== false) {
      const lamp = this.game.city.knockLamp(center.x, center.z, Math.min(radius, 6), 0, 0);
      if (lamp) EventBus.emit('world:lampDown', { x: lamp.x, z: lamp.z });
    }
    return count;
  }

  // Danno lungo un raggio (fasci energetici).
  damageLine(from, to, radius, hit, hitOnce = null) {
    tmp3.subVectors(to, from);
    const len = tmp3.length();
    tmp3.divideScalar(len || 1);
    let count = 0;
    for (const t of [...this.targets]) {
      if (!t.alive || (hitOnce && hitOnce.has(t))) continue;
      t.aimPoint(tmp);
      tmp2.subVectors(tmp, from);
      const proj = clamp(tmp2.dot(tmp3), 0, len);
      const px = from.x + tmp3.x * proj; const py = from.y + tmp3.y * proj; const pz = from.z + tmp3.z * proj;
      const d = Math.hypot(tmp.x - px, tmp.y - py, tmp.z - pz);
      if (d > radius + t.radius) continue;
      const knock = tmp3.clone().multiplyScalar(hit.knockForce || 4);
      knock.y = hit.launch || 0;
      if (this.applyHit(t, { ...hit, knock, point: tmp.clone() })) { count++; hitOnce?.add(t); }
    }
    return count;
  }

  // Arco corpo a corpo davanti all'attaccante.
  meleeArc(origin, forward, range, arc, hit, max = 8) {
    const hits = [];
    for (const t of [...this.targets]) {
      if (!t.alive) continue;
      tmp.subVectors(t.position, origin);
      const vy = tmp.y;
      tmp.y = 0;
      const d = tmp.length() - t.radius;
      if (d > range || Math.abs(vy) > 2.6 + t.height * 0.5) continue;
      if (d > 0.4) {
        tmp.normalize();
        if (tmp.dot(forward) < Math.cos(arc)) continue;
      }
      hits.push({ t, d });
    }
    hits.sort((a, b) => a.d - b.d);
    let n = 0;
    for (const { t } of hits.slice(0, max)) {
      const knock = forward.clone().multiplyScalar(hit.knockForce || 4);
      knock.y = hit.launch || 0;
      if (this.applyHit(t, { ...hit, knock, point: t.aimPoint(new THREE.Vector3()) })) n++;
    }
    this.game.props?.damageRadius(tmp.copy(origin).addScaledVector(forward, range * 0.6).setY(origin.y + 1), range * 0.6, hit.damage, 'hero');
    return n;
  }

  nearest(pos, maxDist, filter = null) {
    let best = null;
    let bd = maxDist;
    for (const t of this.targets) {
      if (!t.alive || (filter && !filter(t))) continue;
      const d = t.position.distanceTo(pos);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  addCombo() {
    GameState.combo++;
    GameState.comboTimer = COMBAT.COMBO_TIMEOUT;
    if (GameState.combo > GameState.bestCombo) GameState.bestCombo = GameState.combo;
    EventBus.emit(Events.COMBO_CHANGED, { combo: GameState.combo });
  }

  addScore(points) {
    GameState.score += Math.round(points * (1 + Math.min(GameState.combo, 50) * 0.04) * this.styleRank().mul);
  }

  // Nemici fuori dall'inquadratura (per le frecce dell'HUD).
  offscreenTargets(n) {
    const cam = this.game.camera;
    projM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projM);
    const out = [];
    for (const t of this.targets) {
      if (!t.alive) continue;
      t.aimPoint(tmp);
      if (!frustum.containsPoint(tmp)) out.push(t);
    }
    const hp = this.game.hero?.pos;
    if (hp) out.sort((a, b) => a.position.distanceToSquared(hp) - b.position.distanceToSquared(hp));
    return out.slice(0, n);
  }

  update(dt) {
    const hero = this.game.hero;
    const input = this.game.input;
    if (!hero) return;
    this.clock += dt;
    // lo stile cala col tempo (più lentamente mentre la combo è attiva)
    if (GameState.style > 0) {
      GameState.style = Math.max(0, GameState.style - COMBAT.STYLE_DECAY * dt * (GameState.combo > 0 ? 0.5 : 1));
      this.updateRank();
    }
    if (input.wasPressed('lock')) this.toggleLock();
    if (this.lockTarget && input.wheel) this.cycleLock(input.wheel > 0 ? 1 : -1);
    if (this.lockTarget && (!this.lockTarget.alive || this.lockTarget.position.distanceTo(hero.pos) > COMBAT.LOCK_RANGE * 1.3)) this.lockTarget = null;
    // Candidato per la finisher: nemico vicino, stordito o con poca vita.
    const fin = hero.def.finisher;
    this.finisherCandidate = null;
    if (fin && hero.alive) {
      let bd = fin.range;
      for (const t of this.targets) {
        if (!t.alive || !t.finisherReady?.(fin.hpThreshold)) continue;
        const d = t.position.distanceTo(hero.pos);
        if (d < bd) { bd = d; this.finisherCandidate = t; }
      }
    }
  }

  reset() {
    this.lockTarget = null;
    this.finisherCandidate = null;
    this.recentMoves.length = 0;
    this.lastStyle.key = '';
    this.clock = 0;
  }
}
