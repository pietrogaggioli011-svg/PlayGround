/* ELEMENTAL WARS — combat system (EW.combat)
   Owner: core.
   Fixed 60 Hz simulation: fighters (state machine + frame data), hitboxes vs hurtboxes (spheres/capsules from joints
   and weapons), hitstop, knockback, launches/juggles, air combos, wall splats, ground bounces, knockdown/get-up/tech,
   block/chip/guard break, perfect parry → counter window, perfect dodge → witch-time, grabs + tech, counter-hits,
   cancels (chains, special/ultimate cancels, jump cancel, dodge-cancel), stamina, elemental energy, ultimate meter,
   projectiles (clash/reflect), zones, status effects (burn freeze shock poison slow wet), buffs, combo scaling.
   Moveset authoring: docs/MOVES_GUIDE.md. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const U = EW.util;
  const { clamp, lerp, angDiff } = U;
  const TICK = EW.TICK;

  const K = {
    GRAV: 30, JUMP: 10.8, DJUMP: 9.8, AIR_ACCEL: 16, GROUND_ACCEL: 50, TURN: 14, BUFFER: 9,
    DODGE_TICKS: 20, DODGE_INV0: 1, DODGE_INV1: 12, DODGE_PERFECT: 9, DODGE_DIST: 3.6, DODGE_COST: 22,
    DASH_TICKS: 11, DASH_SPEED: 14.5, DASH_COST: 12, AIRDASH_SPEED: 13.5,
    PARRY_WINDOW: 7, BLOCK_CONE: -0.2, PARRY_STAGGER: 30, COUNTER_WINDOW: 26,
    KD_TICKS: 46, KD_MIN: 18, GETUP_TICKS: 20, TECH_TICKS: 18,
    STAMINA_REGEN: 32, STAMINA_DELAY: 32, RUN_DRAIN: 9, ENERGY_REGEN: 2.2,
    JUGGLE_MAX: 14, GUARD_BREAK_TICKS: 58, GRAB_RANGE: 1.6, GRAB_TECH: 14,
    WALL_SPEED: 7.5, CANCEL_DODGE_STAMINA: 35, CANCEL_DODGE_ENERGY: 15,
  };
  const STRENGTH_STOP = { light: 5, medium: 7, heavy: 10, ultimate: 14 };
  const ZERO = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const BUF_ACTIONS = ['light', 'heavy', 'special1', 'special2', 'defensive', 'grab', 'dodge', 'dash', 'jump', 'ultimate'];
  const EMPTY_INTENT = { moveX: 0, moveZ: 0, run: false, block: false, pressed: {} };

  const C = EW.combat = {
    K, fighters: [], projectiles: [], zones: [], targets: [],
    arena: null, tick: 0, acc: 0, timeScale: 1, slowT: 0, freezeT: 0, paused: false, cine: null,
    training: null, showHitboxes: false, onFrameData: null,
  };

  // ------------------------------------------------------------------ safe calls into other modules
  function call(mod, fn, ...args) { const m = EW[mod]; if (!m || typeof m[fn] !== 'function') return undefined; try { return m[fn](...args); } catch (e) { console.warn('[combat] ' + mod + '.' + fn + ' failed', e); return undefined; } }
  C.fx = (fn, ...a) => call('vfx', fn, ...a);
  C.sfx = (fn, ...a) => call('audio', fn, ...a);
  C.post = (fn, ...a) => call('post', fn, ...a);
  const fx = C.fx, sfx = C.sfx, post = C.post;
  C.shake = function (amount) { if (EW.cam && EW.cam.shake) EW.cam.shake(amount); };

  // ------------------------------------------------------------------ rig/anim with graceful fallbacks
  function buildRig(id) {
    if (EW.rig && EW.rig.build) { try { return EW.rig.build(id); } catch (e) { console.error('[combat] rig.build failed for ' + id, e); } }
    const def = EW.roster.get(id);
    const sk = EW.skeleton.create({ scale: 1 });
    EW.skeleton.debugMeshes(sk, def ? def.color : 0xcccccc);
    return Object.assign(sk, { id, sockets: {}, weapons: { R: null, L: null }, chains: [], materials: [], glowMaterials: [],
      dims: Object.assign(sk.dims, { bodyRadius: 0.24, headRadius: 0.14, limbRadius: 0.1 }),
      setFlash() {}, setGlow() {}, setHand() {}, setVisible(v) { sk.root.visible = v; }, update() {}, dispose() { U.disposeObject(sk.root); } });
  }
  function buildAnim(rig, id) {
    if (EW.anim && EW.anim.create) { try { return EW.anim.create(rig, { style: id }); } catch (e) { console.error('[combat] anim.create failed', e); } }
    return { setLocomotion() {}, play() {}, stop() {}, update() {}, setLookAt() {}, setGround() {}, setHandIK() {}, impulse() {}, current: { name: '', time: 0, duration: 0, done: true } };
  }
  function animPlay(f, name, opts) { try { f.anim.play(name, opts || {}); } catch (e) { /* missing clip */ } }

  // ------------------------------------------------------------------ geometry helpers
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
  function segSegDist2(p1, q1, p2, q2) {
    // Real-Time Collision Detection, closest points between segments
    const d1x = q1.x - p1.x, d1y = q1.y - p1.y, d1z = q1.z - p1.z;
    const d2x = q2.x - p2.x, d2y = q2.y - p2.y, d2z = q2.z - p2.z;
    const rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z;
    const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
    let s, t;
    if (a <= 1e-8 && e <= 1e-8) { s = t = 0; }
    else if (a <= 1e-8) { s = 0; t = clamp(f / e, 0, 1); }
    else {
      const c = d1x * rx + d1y * ry + d1z * rz;
      if (e <= 1e-8) { t = 0; s = clamp(-c / a, 0, 1); }
      else {
        const b = d1x * d2x + d1y * d2y + d1z * d2z, denom = a * e - b * b;
        s = denom !== 0 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
      }
    }
    const cx = p1.x + d1x * s - (p2.x + d2x * t), cy = p1.y + d1y * s - (p2.y + d2y * t), cz = p1.z + d1z * s - (p2.z + d2z * t);
    return cx * cx + cy * cy + cz * cz;
  }
  C.segSegDist2 = segSegDist2;

  // ------------------------------------------------------------------ Fighter
  let NEXT_ID = 1;
  class Fighter {
    constructor(charId, opts = {}) {
      const def = EW.roster.get(charId);
      if (!def) throw new Error('Unknown fighter ' + charId);
      this.uid = NEXT_ID++;
      this.def = def; this.id = charId; this.name = opts.name || def.name; this.element = def.element;
      this.team = opts.team == null ? 0 : opts.team; this.slot = opts.slot == null ? 0 : opts.slot;
      this.controller = opts.controller || null;
      this.isBoss = !!opts.boss;
      this.rig = buildRig(charId);
      if (opts.scale && opts.scale !== 1) this.rig.root.scale.multiplyScalar(opts.scale);
      this.scale = this.rig.root.scale.x;
      this.anim = buildAnim(this.rig, charId);
      this.kit = def.kit || (EW.moves && EW.moves.defaultKit ? EW.moves.defaultKit(def) : { moves: {} });
      this.moves = this.kit.moves || {};
      const st = def.stats;
      this.power = (st.power || 1) * (opts.powerMul || 1); this.defense = st.defense || 1; this.weight = st.weight || 1;
      this.maxHp = Math.round(st.hp * (opts.hpMul || 1)); this.hp = this.maxHp;
      this.maxStamina = 100; this.stamina = 100; this.maxEnergy = 100; this.energy = 50; this.ult = 0;
      this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.kb = new THREE.Vector3();
      this.yaw = 0; this.grounded = true; this.airJumps = st.airJumps; this.airDashes = 1;
      this.state = 'idle'; this.st = 0; this.dur = 0;
      this.move = null; this.moveKey = null; this.mt = 0; this.moveHit = false; this.moveBlocked = false; this.hitLog = new Map(); this.trail = null;
      this.buf = {}; this.held = { block: false, run: false }; this.intent = EMPTY_INTENT;
      this.blockPressT = -999; this.blockPresses = 0;
      this.hitstop = 0; this.timeScale = 1; this.timeAcc = 0; this.slowT = 0; this.ticked = false;
      this.status = {}; this.buffs = {};
      this.juggle = 0; this.wallUsed = false; this.bounceUsed = false; this.pendingBounce = false; this.knockdownOnLand = false;
      this.combo = { count: 0, damage: 0, t: 0 };
      this.counterT = 0; this.staminaT = 0; this.lastHitT = -999; this.flashT = 0; this.perfectUsed = false;
      this.dead = false; this.invulnT = 0; this.locked = false; this.cineLock = false; this.frozenFlag = false;
      this.radius = Math.max(0.32, ((this.rig.dims.bodyRadius || 0.24) + 0.12) * this.scale);
      this.height = (this.rig.dims.height || 1.9) * this.scale;
      this.target = null; this.stats = { damage: 0, hits: 0, maxCombo: 0, parries: 0, perfectDodges: 0, ultimates: 0 };
      this.hurt = [{ a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 }, { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 }, { a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 }];
      this.home = new THREE.Vector3();
      this.data = {};  // free storage for character kits
      if (EW.engine && EW.engine.scene) EW.engine.scene.add(this.rig.root);
      try { this.anim.setGround((x, z) => EW.world ? EW.world.groundAt(x, z, this.pos.y + 0.7) : 0); } catch (e) { /* optional */ }
      if (this.kit.init) { try { this.kit.init(this); } catch (e) { console.error('[combat] kit.init', e); } }
    }
    get airborne() { return !this.grounded; }
    forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
    /** world point from fighter-local coords (x = fighter's left, y up, z forward), scaled by the fighter's size */
    point(x, y, z, out = new THREE.Vector3()) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), k = this.scale;
      return out.set(this.pos.x + (x * c + z * s) * k, this.pos.y + y * k, this.pos.z + (-x * s + z * c) * k);
    }
    jointPos(name, out = new THREE.Vector3()) { const j = this.rig.joints[name] || (this.rig.sockets && this.rig.sockets[name]); return j ? j.getWorldPosition(out) : this.point(0, 1.2, 0, out); }
    isActionable() { return this.state === 'idle' || this.state === 'air' || this.state === 'block'; }
    hasBuff(n) { return !!this.buffs[n]; }
  }
  C.Fighter = Fighter;

  C.createFighter = function (charId, opts) { const f = new Fighter(charId, opts); C.fighters.push(f); return f; };
  C.removeFighter = function (f) {
    const i = C.fighters.indexOf(f); if (i >= 0) C.fighters.splice(i, 1);
    stopTrail(f); for (const k in f.status) if (f.status[k].h) f.status[k].h.stop && f.status[k].h.stop();
    if (f.aura) { f.aura.stop && f.aura.stop(); f.aura = null; }
    try { f.rig.dispose(); } catch (e) { U.disposeObject(f.rig.root); }
  };
  C.clear = function () {
    for (const f of C.fighters.slice()) C.removeFighter(f);
    for (const p of C.projectiles) killProjectile(p, true);
    for (const z of C.zones) endZone(z);
    C.projectiles.length = 0; C.zones.length = 0; C.targets.length = 0;
    C.tick = 0; C.acc = 0; C.timeScale = 1; C.slowT = 0; C.freezeT = 0; C.cine = null; C.paused = false;
    clearHitboxDebug();
    call('vfx', 'clear');
  };

  /** place fighter, reset round state */
  C.resetFighter = function (f, pos, yaw, opts = {}) {
    f.pos.copy(pos); f.vel.set(0, 0, 0); f.kb.set(0, 0, 0); f.yaw = yaw; f.grounded = true;
    f.hp = Math.round(f.maxHp * (opts.hp == null ? 1 : opts.hp)); f.stamina = f.maxStamina; f.energy = opts.energy == null ? 50 : opts.energy;
    if (!opts.keepUlt) f.ult = opts.ult || 0;
    f.dead = false; f.move = null; f.buf = {}; f.status = {}; f.hitstop = 0; f.timeScale = 1; f.slowT = 0;
    for (const k in f.buffs) endBuff(f, k);
    f.juggle = 0; f.wallUsed = false; f.combo.count = 0; f.combo.damage = 0; f.counterT = 0; f.invulnT = 0; f.cineLock = false;
    stopTrail(f); f.rig.root.visible = true;
    setState(f, 'idle'); try { f.anim.stop(0); } catch (e) { /* */ }
    f.rig.root.position.copy(f.pos); f.rig.root.rotation.y = f.yaw;
    if (f.kit.onReset) { try { f.kit.onReset(f); } catch (e) { console.error(e); } }
  };

  // ------------------------------------------------------------------ state helpers
  function setState(f, s, dur = 0) { f.state = s; f.st = 0; f.dur = dur; }
  C.setState = setState;

  function stopTrail(f) { if (f.trail) { for (const t of f.trail) t && t.stop && t.stop(); f.trail = null; } }

  function endMove(f) {
    if (f.move && f.move.onEnd) { try { f.move.onEnd(f, ctxFor(f)); } catch (e) { console.error(e); } }
    stopTrail(f); f.move = null; f.moveKey = null;
  }

  function toNeutral(f) {
    endMove(f);
    setState(f, f.grounded ? 'idle' : 'air');
    try { f.anim.stop(0.12); } catch (e) { /* */ }
  }
  C.toNeutral = toNeutral;

  function ctxFor(f) { return { f, target: f.target, combat: C, api: C.api, K }; }

  // ------------------------------------------------------------------ meters
  function spendStamina(f, n) { f.stamina = Math.max(0, f.stamina - n); f.staminaT = K.STAMINA_DELAY; }
  function addEnergy(f, n) { if (C.training && C.training.infiniteEnergy && f.team === 0) { f.energy = f.maxEnergy; return; } f.energy = clamp(f.energy + n, 0, f.maxEnergy); }
  function addUlt(f, n) {
    const was = f.ult; f.ult = clamp(f.ult + n, 0, 100);
    if (was < 100 && f.ult >= 100) { sfx('play', 'ult_ready', { pos: f.pos }); EW.events.emit('ultReady', { f }); }
  }
  C.addEnergy = addEnergy; C.addUlt = addUlt;

  // ------------------------------------------------------------------ buffs & status
  function addBuff(f, name, ticks, data = {}) {
    if (f.buffs[name] && f.buffs[name].onEnd) { /* refresh keeps original */ f.buffs[name].t = Math.max(f.buffs[name].t, ticks); Object.assign(f.buffs[name], data); return f.buffs[name]; }
    f.buffs[name] = Object.assign({ t: ticks }, data);
    return f.buffs[name];
  }
  function endBuff(f, name) { const b = f.buffs[name]; if (!b) return; delete f.buffs[name]; if (b.fx && b.fx.stop) b.fx.stop(); if (b.onEnd) { try { b.onEnd(f); } catch (e) { console.error(e); } } }
  C.addBuff = addBuff; C.endBuff = endBuff;

  const STATUS_DEF = {
    burn: { every: 30, dmg: 9 }, poison: { every: 30, dmg: 7 }, shock: {}, freeze: {}, slow: {}, wet: {},
  };
  function applyStatus(t, type, dur, power = 1, src = null) {
    if (t.dead) return;
    if (type === 'freeze') {
      // freeze builds up: 3 stacks → frozen solid
      const s = t.status.frost || (t.status.frost = { t: 0, stacks: 0 });
      s.stacks += Math.max(1, Math.round(power)) + (t.status.wet ? 1 : 0); s.t = 240;
      if (s.stacks >= 3 && t.state !== 'frozen' && !t.isBoss) {
        s.stacks = 0; endMove(t); setState(t, 'frozen', Math.round(dur || 70)); t.vel.set(0, t.vel.y, 0);
        animPlay(t, 'frozen', { loop: true, fade: 0.05 });
        const h = fx('status', t.rig.root, 'freeze', (dur || 70) / 60); t.status.frozen = { t: dur || 70, h };
        sfx('play', 'freeze', { pos: t.pos });
      } else if (!s.h) s.h = fx('status', t.rig.root, 'slow', 1.2);
      return;
    }
    const prev = t.status[type];
    if (prev) { prev.t = Math.max(prev.t, dur); prev.power = Math.max(prev.power, power); return; }
    const st = { t: dur, power, src, n: 0, h: fx('status', t.rig.root, type, dur / 60) };
    t.status[type] = st;
    if (type === 'slow') { t.timeScale = Math.min(t.timeScale, 0.55); }
    if (type === 'shock' && t.grounded && t.state !== 'frozen') { endMove(t); setState(t, 'hitstun', Math.round(16 * power)); animPlay(t, 'hit_mid', { fade: 0.03 }); }
    sfx('play', type, { pos: t.pos });
  }
  C.applyStatus = applyStatus;

  function tickStatus(f) {
    for (const type in f.status) {
      const s = f.status[type];
      s.t--;
      const d = STATUS_DEF[type];
      if (d && d.every && s.t % d.every === 0 && !f.dead) {
        const dmg = d.dmg * s.power;
        dealRaw(f, dmg, s.src); if (type === 'poison') f.staminaT = Math.max(f.staminaT, 20);
      }
      if (s.t <= 0) {
        if (s.h && s.h.stop) s.h.stop();
        delete f.status[type];
        if (type === 'slow') f.timeScale = 1;
        if (type === 'frozen' && f.state === 'frozen') { toNeutral(f); fx('hit', { pos: f.point(0, 1.1, 0), dir: UP, element: 'ice', strength: 'medium' }); }
      }
    }
    for (const name in f.buffs) { const b = f.buffs[name]; if (b.tick) { try { b.tick(f, b); } catch (e) { console.error(e); } } if (--b.t <= 0) endBuff(f, name); }
  }

  function dealRaw(f, dmg, src) {
    if (f.dead || dmg <= 0) return;
    if (C.training && C.training.infiniteHp && f.team !== 0) { f.hp = Math.max(1, f.hp - dmg); if (f.hp <= 1) f.hp = f.maxHp; return; }
    f.hp -= dmg; if (src) { src.stats.damage += dmg; }
    EW.events.emit('damage', { f, damage: dmg, src, pos: f.point(0, 1.6, 0) });
    if (f.hp <= 0) ko(f, src);
  }

  // ------------------------------------------------------------------ intents
  function ingestIntent(f, it) {
    f.intent = it || EMPTY_INTENT;
    for (const k in f.buf) if (f.buf[k] > 0) f.buf[k]--;
    const p = f.intent.pressed;
    if (p) for (const k of BUF_ACTIONS) if (p[k]) f.buf[k] = K.BUFFER;
    if (p && p.block) { f.blockPresses = (C.tick - f.blockPressT < 24) ? f.blockPresses + 1 : 1; f.blockPressT = C.tick; }
    f.held.block = !!f.intent.block; f.held.run = !!f.intent.run;
  }
  function take(f, a) { if (f.buf[a] > 0) { f.buf[a] = 0; return true; } return false; }
  function has(f, a) { return f.buf[a] > 0; }

  // ------------------------------------------------------------------ moves
  function moveTotal(m) { return m.frames[0] + m.frames[1] + m.frames[2]; }
  C.moveTotal = moveTotal;

  function canAfford(f, m) {
    const c = m.cost || {};
    if (c.energy && f.energy < c.energy) return false;
    if (c.stamina && f.stamina < c.stamina * 0.5) return false;
    return true;
  }

  function startMove(f, key, m, opts = {}) {
    if (!m) return false;
    if (!canAfford(f, m)) { if (f.controller && f.controller.type === 'human') sfx('ui', 'error'); return false; }
    endMove(f);
    const c = m.cost || {};
    if (c.energy) addEnergy(f, -c.energy);
    if (c.stamina) spendStamina(f, c.stamina);
    f.move = m; f.moveKey = key; f.mt = 0; f.moveHit = false; f.moveBlocked = false; f.hitLog.clear(); f.counterAttack = !!opts.counter;
    setState(f, 'attack');
    // face target (tracking at start)
    if (f.target && !f.target.dead && m.track !== false) {
      const ang = Math.atan2(f.target.pos.x - f.pos.x, f.target.pos.z - f.pos.z);
      const maxSnap = f.controller && f.controller.type === 'human' ? 2.4 : 3.2;
      if (Math.abs(angDiff(f.yaw, ang)) < maxSnap || m.type !== 'light') f.yaw = ang;
    }
    const [s0, s1] = m.frames;
    const total = moveTotal(m);
    const anim = m.anim || 'jab';
    animPlay(f, anim, Object.assign({ fade: m.fade == null ? 0.05 : m.fade, duration: total * TICK, hitTime: Math.max(1, s0) * TICK }, m.animOpts || {}));
    const vt = m.voice === undefined ? ({ light: 'light', heavy: 'heavy', special: 'special', grab: 'effort', defensive: 'effort', air: 'light', counter: 'heavy' })[m.type] : m.voice;
    const vchance = m.type === 'light' || m.type === 'air' ? 0.35 : 0.8;
    if (vt && Math.random() < vchance) sfx('voice', f.def.voice, vt, { pos: f.pos });
    if (m.onStart) { try { m.onStart(f, ctxFor(f)); } catch (e) { console.error('[combat] move.onStart', f.id, key, e); } }
    return true;
  }
  C.startMove = startMove;

  /** start a move by key from the fighter's kit */
  C.doMove = function (f, key, opts) { return startMove(f, key, f.moves[key], opts); };

  function phaseOf(f) {
    const m = f.move; if (!m) return null;
    const [s0, s1] = m.frames;
    return f.mt < s0 ? 'startup' : f.mt < s0 + s1 ? 'active' : 'recovery';
  }
  C.phaseOf = phaseOf;

  const TRAIL_BONES = { handR: 'handR', handL: 'handL', footR: 'footR', footL: 'footL' };
  function startTrails(f, m) {
    const spec = m.trail; if (!spec || f.trail) return;
    const list = spec === 'weapons' ? ['weaponR', 'weaponL'] : Array.isArray(spec) ? spec : [spec];
    f.trail = [];
    const el = m.element || f.element, life = m.trailLife || 0.2;
    for (const t of list) {
      if (t === 'weaponR' || t === 'weaponL') {
        const w = f.rig.weapons && f.rig.weapons[t === 'weaponR' ? 'R' : 'L'];
        if (!w || !w.userData.tip) continue;
        const base = w.userData.base || ZERO, tip = w.userData.tip;
        const A = new THREE.Vector3(), B = new THREE.Vector3();
        f.trail.push(fx('trail', () => w.localToWorld(A.copy(base)), () => w.localToWorld(B.copy(tip)), { element: el, life, width: 1 }));
      } else if (TRAIL_BONES[t]) {
        const j = f.rig.joints[TRAIL_BONES[t]]; if (!j) continue;
        const A = new THREE.Vector3(), B = new THREE.Vector3();
        const off = t.startsWith('foot') ? new THREE.Vector3(0, -0.05, 0.2) : new THREE.Vector3(0, -0.12, 0);
        f.trail.push(fx('trail', () => j.getWorldPosition(A), () => j.localToWorld(B.copy(off)), { element: el, life: life * 0.8, width: 0.6 }));
      }
    }
  }

  function tickMove(f) {
    const m = f.move, t = f.mt;
    const [s0, s1, s2] = m.frames, total = s0 + s1 + s2;
    // tracking during startup
    if (t < s0 && f.target && !f.target.dead) {
      const tr = m.tracking == null ? 0.5 : m.tracking;
      if (tr > 0) { const ang = Math.atan2(f.target.pos.x - f.pos.x, f.target.pos.z - f.pos.z); f.yaw += angDiff(f.yaw, ang) * Math.min(1, tr * 0.35); }
    }
    // root motion
    let mv = 0;
    if (m.motion) for (const seg of m.motion) {
      if (seg.y != null && t === (seg.from || 0)) { f.vel.y = seg.y; if (seg.y > 0) f.grounded = false; }
      if (seg.dist && t >= (seg.from || 0) && t < seg.to) mv += seg.dist / Math.max(1, seg.to - (seg.from || 0));
    }
    if (mv !== 0) {
      // don't run through the target
      if (f.target && !f.target.dead && mv > 0 && C.dist(f, f.target) < f.radius + f.target.radius + 0.15 && !m.passThrough) mv = 0;
      const s = Math.sin(f.yaw), c = Math.cos(f.yaw);
      f.vel.x = s * mv * 60; f.vel.z = c * mv * 60;
    } else if (f.grounded) { f.vel.x *= 0.7; f.vel.z *= 0.7; }
    if (t === s0) {
      startTrails(f, m);
      if (m.sfx !== 'none') sfx('swing', { weight: m.type === 'light' || m.type === 'air' ? 'light' : 'heavy', weapon: m.weapon || f.kit.weapon || 'fist', element: m.element || f.element, pos: f.pos });
    }
    if (t === s0 + s1 + 3) stopTrail(f);
    if (m.onTick) { try { m.onTick(f, t, ctxFor(f)); } catch (e) { console.error('[combat] move.onTick', f.id, f.moveKey, e); } }
    if (!f.move) return; // move ended itself
    f.mt++;
    if (f.mt >= total) { endMove(f); setState(f, f.grounded ? 'idle' : 'air'); try { f.anim.stop(0.14); } catch (e) { /* */ } }
  }

  // which move keys a fighter may cancel into right now
  const DEFAULT_CANCEL = {
    light: { on: 'contact', into: ['chain', 'heavy', 'special', 'ultimate'] },
    air: { on: 'contact', into: ['chain', 'heavy', 'special', 'ultimate'] },
    heavy: { on: 'contact', into: ['special', 'ultimate'] },
    special: { on: 'hit', into: ['ultimate'] },
    counter: { on: 'contact', into: ['special', 'ultimate'] },
    defensive: { on: 'hit', into: ['ultimate'] },
    grab: { on: 'never', into: [] }, ultimate: { on: 'never', into: [] },
  };
  function cancelInfo(f) {
    const m = f.move; if (!m) return null;
    const c = m.cancel || DEFAULT_CANCEL[m.type] || DEFAULT_CANCEL.light;
    const [s0] = m.frames;
    const from = c.from == null ? s0 : c.from;
    if (f.mt < from) return null;
    const contact = f.moveHit || f.moveBlocked;
    const ok = c.on === 'any' || (c.on === 'contact' && contact) || (c.on === 'hit' && f.moveHit) || (c.on === 'block' && f.moveBlocked);
    return ok ? c.into : null;
  }

  // ------------------------------------------------------------------ action selection
  function tryActions(f, inMove) {
    const M = f.moves;
    const cancel = inMove ? cancelInfo(f) : null;
    const can = k => !inMove || (cancel && cancel.includes(k));
    // ultimate
    if (has(f, 'ultimate') && f.ult >= 100 && M.ult && can('ultimate') && !f.target?.dead) { take(f, 'ultimate'); return C.startUltimate(f); }
    // counter strike after perfect parry
    if (f.counterT > 0 && (has(f, 'light') || has(f, 'heavy'))) { take(f, 'light'); take(f, 'heavy'); f.counterT = 0; return startMove(f, 'counter', M.counter || (EW.moves && EW.moves.generic.counter), { counter: true }); }
    // grab (ground, neutral only)
    if (!inMove && f.grounded && has(f, 'grab')) { take(f, 'grab'); return startMove(f, 'grab', M.grab || (EW.moves && EW.moves.generic.grab)); }
    // specials
    for (const [act, gk, ak] of [['special1', 's1', 'as1'], ['special2', 's2', 'as2']]) {
      if (has(f, act) && can('special')) {
        const key = !f.grounded ? (M[ak] ? ak : (M[gk] && M[gk].airOK ? gk : null)) : gk;
        if (key && M[key]) { const ok = startMove(f, key, M[key]); take(f, act); if (ok) return true; }
      }
    }
    if (has(f, 'defensive') && M.def && (!inMove || (cancel && cancel.includes('special')) || f.state === 'block' || f.state === 'blockstun')) {
      take(f, 'defensive'); if (startMove(f, 'def', M.def)) return true;
    }
    // heavy
    if (has(f, 'heavy') && can('heavy')) {
      let key;
      if (!f.grounded) key = M.ah ? 'ah' : null;
      else if (inMove && f.move && f.move.type === 'light' && M.launcher) key = 'launcher';
      else if (f.held.run && M.hf) key = 'hf';
      else key = 'h';
      if (key && M[key]) { take(f, 'heavy'); if (startMove(f, key, M[key])) return true; }
    }
    // light
    if (has(f, 'light')) {
      let key = null;
      if (inMove) { if (cancel && cancel.includes('chain') && f.move.next && M[f.move.next]) key = f.move.next; }
      else if (!f.grounded) key = M.al1 ? 'al1' : null;
      else if ((f.state === 'dash' || f.held.run) && M.dashAttack) key = 'dashAttack';
      else key = 'l1';
      if (key && M[key]) { take(f, 'light'); if (startMove(f, key, M[key])) return true; }
    }
    // jump cancel (launchers) and dodge cancel
    if (inMove && f.move) {
      const m = f.move;
      if (has(f, 'jump') && f.moveHit && m.jumpCancel && f.mt >= m.frames[0]) { take(f, 'jump'); endMove(f); doJump(f, true); return true; }
      if (has(f, 'dodge') && f.mt >= m.frames[0] && m.type !== 'ultimate' && m.type !== 'grab' && f.stamina >= K.CANCEL_DODGE_STAMINA && f.energy >= K.CANCEL_DODGE_ENERGY) {
        take(f, 'dodge'); spendStamina(f, K.CANCEL_DODGE_STAMINA - K.DODGE_COST); addEnergy(f, -K.CANCEL_DODGE_ENERGY); endMove(f);
        fx('afterimage', f.rig.root, { color: EW.ELEMENTS[f.element].glow, dur: 0.35 });
        return startDodge(f);
      }
    }
    if (inMove) return false;
    // movement actions
    if (has(f, 'dodge') && f.grounded) { take(f, 'dodge'); if (startDodge(f)) return true; }
    if (has(f, 'dash')) { take(f, 'dash'); if (startDash(f)) return true; }
    if (has(f, 'jump')) { if (doJump(f)) { take(f, 'jump'); return true; } }
    return false;
  }

  // ------------------------------------------------------------------ movement verbs
  function doJump(f, fromCancel) {
    if (f.grounded) {
      f.vel.y = K.JUMP - (f.weight - 1) * 2.2; f.grounded = false; f.airJumps = f.def.stats.airJumps; f.airDashes = 1;
      setState(f, 'air'); animPlay(f, 'jump', { fade: 0.04 });
      sfx('play', 'jump', { pos: f.pos }); fx('dust', f.pos, { amount: 0.6 });
      if (fromCancel && f.target) { const d = C.dirTo(f, f.target); f.vel.x = d.x * 3; f.vel.z = d.z * 3; }
      return true;
    }
    if (f.airJumps > 0) {
      f.airJumps--; f.vel.y = K.DJUMP - (f.weight - 1) * 2; endMove(f); setState(f, 'air'); animPlay(f, 'double_jump', { fade: 0.04 });
      sfx('play', 'jump', { pos: f.pos, pitch: 1.2 }); fx('emit', 'wind_ring', f.pos, { count: 1 }); fx('shockwave', f.point(0, 0.2, 0), { element: f.element, radius: 1.2, dur: 0.25, ground: true });
      return true;
    }
    return false;
  }
  function moveDirLocal(f) {
    const it = f.intent; const m = Math.hypot(it.moveX, it.moveZ);
    if (m < 0.2) return null;
    const s = Math.sin(f.yaw), c = Math.cos(f.yaw);
    // local: z forward, x left
    const lz = it.moveX * s + it.moveZ * c, lx = it.moveX * c - it.moveZ * s;
    return { lx: lx / m, lz: lz / m, wx: it.moveX / m, wz: it.moveZ / m };
  }
  function startDodge(f) {
    if (f.stamina < K.DODGE_COST * 0.5) { sfx('ui', 'error'); return false; }
    spendStamina(f, K.DODGE_COST);
    const d = moveDirLocal(f);
    let clip = 'dodge_back', wx = -Math.sin(f.yaw), wz = -Math.cos(f.yaw);
    if (d) {
      wx = d.wx; wz = d.wz;
      if (Math.abs(d.lx) > Math.abs(d.lz)) clip = d.lx > 0 ? 'dodge_left' : 'dodge_right'; else clip = d.lz > 0 ? 'dodge_forward' : 'dodge_back';
    }
    f.dodgeDir = { x: wx, z: wz };
    endMove(f); setState(f, 'dodge', K.DODGE_TICKS); f.perfectUsed = false;
    animPlay(f, clip, { duration: K.DODGE_TICKS * TICK, fade: 0.03 });
    sfx('play', 'dodge', { pos: f.pos }); fx('dust', f.pos, { amount: 0.5, dir: new THREE.Vector3(-wx, 0, -wz) });
    return true;
  }
  function startDash(f) {
    if (f.stamina < K.DASH_COST * 0.5) return false;
    if (!f.grounded && f.airDashes <= 0) return false;
    spendStamina(f, K.DASH_COST);
    const d = moveDirLocal(f);
    let wx, wz;
    if (d) { wx = d.wx; wz = d.wz; } else if (f.target) { const t = C.dirTo(f, f.target); wx = t.x; wz = t.z; } else { wx = Math.sin(f.yaw); wz = Math.cos(f.yaw); }
    f.dashDir = { x: wx, z: wz };
    if (!f.grounded) { f.airDashes--; f.vel.y = Math.max(f.vel.y, 1.5); }
    endMove(f); setState(f, 'dash', K.DASH_TICKS);
    f.yaw = Math.atan2(wx, wz);
    animPlay(f, f.grounded ? 'dash' : 'air_dash', { duration: K.DASH_TICKS * TICK, fade: 0.03 });
    sfx('play', 'dash', { pos: f.pos }); fx('dust', f.pos, { amount: 0.8, dir: new THREE.Vector3(-wx, 0, -wz) });
    fx('emit', 'dash_' + f.element, f.point(0, 1, 0), { count: 6 });
    return true;
  }

  // ------------------------------------------------------------------ neutral movement
  function neutralMove(f) {
    const it = f.intent;
    const m = Math.min(1, Math.hypot(it.moveX, it.moveZ));
    const st = f.def.stats;
    let tx = 0, tz = 0, run = false;
    const blocking = f.state === 'block';
    if (m > 0.15) {
      run = f.held.run && f.stamina > 1 && !blocking;
      let sp = (run ? st.run : st.walk) * m;
      if (blocking) sp *= 0.35;
      if (f.inWater) sp *= 0.9;
      if (f.target && !run) {
        // walking backward is slower
        const d = C.dirTo(f, f.target); const back = -(it.moveX * d.x + it.moveZ * d.z) / Math.max(m, 1e-3);
        if (back > 0.5) sp *= 0.82;
      }
      tx = it.moveX / Math.max(m, 1e-3) * sp; tz = it.moveZ / Math.max(m, 1e-3) * sp;
      if (run) { spendStamina(f, K.RUN_DRAIN * TICK); f.staminaT = 6; }
    }
    const acc = f.grounded ? K.GROUND_ACCEL : K.AIR_ACCEL;
    const k = Math.min(1, acc * TICK / Math.max(1, Math.hypot(tx - f.vel.x, tz - f.vel.z)));
    f.vel.x += (tx - f.vel.x) * (f.grounded ? Math.min(1, k * 4) : k); f.vel.z += (tz - f.vel.z) * (f.grounded ? Math.min(1, k * 4) : k);
    // facing: lock on target unless running
    let face = null;
    if (run && m > 0.15) face = Math.atan2(tx, tz);
    else if (f.target && !f.target.dead) face = Math.atan2(f.target.pos.x - f.pos.x, f.target.pos.z - f.pos.z);
    else if (m > 0.15) face = Math.atan2(tx, tz);
    if (face != null) f.yaw += angDiff(f.yaw, face) * Math.min(1, K.TURN * TICK);
    f.isRunning = run;
  }

  // ------------------------------------------------------------------ main fighter tick
  function tickFighter(f) {
    f.ticked = true;
    if (f.hitstop > 0) { f.hitstop--; return; }
    f.st++;
    if (f.invulnT > 0) f.invulnT--;
    if (f.counterT > 0) f.counterT--;
    if (f.flashT > 0) f.flashT--;
    if (f.staminaT > 0) f.staminaT--; else if (f.state !== 'block' && f.state !== 'blockstun') f.stamina = Math.min(f.maxStamina, f.stamina + K.STAMINA_REGEN * TICK * (f.status.poison ? 0.5 : 1));
    if (!f.dead) addEnergy(f, K.ENERGY_REGEN * TICK);
    if (C.training && f.team === 0) { if (C.training.infiniteEnergy) f.energy = f.maxEnergy; if (C.training.infiniteUltimate) f.ult = 100; }
    tickStatus(f);
    if (f.kit.onTick) { try { f.kit.onTick(f); } catch (e) { console.error('[combat] kit.onTick', e); } }

    if (f.dead) { physics(f); updateAnim(f); return; }
    if (f.cineLock) { return; }

    switch (f.state) {
      case 'idle': case 'air': case 'block': {
        // block
        if (f.grounded && f.held.block && f.state !== 'block' && !has(f, 'grab') && !(has(f, 'light') && f.held.block)) {
          setState(f, 'block'); animPlay(f, 'block', { loop: true, fade: 0.06 });
        }
        if (f.state === 'block' && (!f.held.block || !f.grounded)) { toNeutral(f); }
        if (tryActions(f, false)) break;
        neutralMove(f);
        break;
      }
      case 'attack': {
        tickMove(f);
        if (f.move) tryActions(f, true);
        break;
      }
      case 'dodge': {
        const t = f.st / K.DODGE_TICKS;
        const speed = (K.DODGE_DIST / (K.DODGE_TICKS * TICK)) * 1.9 * Math.max(0, 1 - t * 1.25);
        f.vel.x = f.dodgeDir.x * speed; f.vel.z = f.dodgeDir.z * speed;
        if (f.st >= K.DODGE_TICKS) toNeutral(f);
        break;
      }
      case 'dash': {
        const sp = f.grounded ? K.DASH_SPEED : K.AIRDASH_SPEED;
        f.vel.x = f.dashDir.x * sp; f.vel.z = f.dashDir.z * sp;
        if (!f.grounded) f.vel.y = Math.max(f.vel.y, 0);
        if (f.st >= 4 && tryActions(f, false)) break;
        if (f.st >= K.DASH_TICKS) { toNeutral(f); if (f.grounded && f.held.run) f.isRunning = true; }
        break;
      }
      case 'hitstun': case 'blockstun': case 'stagger': {
        f.vel.x *= 0.8; f.vel.z *= 0.8;
        if (f.st >= f.dur) {
          if (f.state === 'blockstun' && f.held.block) { setState(f, 'block'); animPlay(f, 'block', { loop: true, fade: 0.05 }); }
          else toNeutral(f);
        }
        break;
      }
      case 'frozen': { f.vel.x = 0; f.vel.z = 0; if (f.st >= f.dur) { if (f.status.frozen) { f.status.frozen.t = 0; } toNeutral(f); } break; }
      case 'launched': {
        // airborne hitstun: wait for landing (handled in physics)
        if (f.st === 16 && f.juggle > 1) animPlay(f, 'launched', { loop: true, fade: 0.15 });
        if (f.st > 240) toNeutral(f);
        break;
      }
      case 'knockdown': {
        f.vel.x *= 0.7; f.vel.z *= 0.7;
        const wake = f.st >= K.KD_MIN && (has(f, 'jump') || has(f, 'light') || has(f, 'heavy') || has(f, 'dodge') || Math.hypot(f.intent.moveX, f.intent.moveZ) > 0.5);
        if (f.st >= K.KD_TICKS || wake) {
          f.buf = {}; setState(f, 'getup', K.GETUP_TICKS); f.invulnT = K.GETUP_TICKS;
          animPlay(f, 'getup', { duration: K.GETUP_TICKS * TICK, fade: 0.06 });
        }
        break;
      }
      case 'getup': case 'tech': case 'land': {
        f.vel.x *= 0.8; f.vel.z *= 0.8;
        if (f.state === 'tech' && f.techDir) { f.vel.x = f.techDir.x * 5 * (1 - f.st / f.dur); f.vel.z = f.techDir.z * 5 * (1 - f.st / f.dur); }
        if (f.st >= f.dur) toNeutral(f);
        break;
      }
      case 'grabbing': case 'grabbed': tickGrab(f); break;
      case 'ultimate': case 'cine': break;
      case 'intro': case 'victory': case 'defeat': f.vel.x = 0; f.vel.z = 0; break;
      default: break;
    }
    physics(f);
    updateAnim(f);
  }

  // ------------------------------------------------------------------ physics
  function physics(f) {
    const dt = TICK;
    const m = f.move;
    let g = K.GRAV * (1 + f.juggle * 0.045);
    if (m && m.gravity != null) g *= m.gravity;
    if (f.state === 'dash' && !f.grounded) g *= 0.15;
    if (f.state === 'frozen' && f.grounded) g = K.GRAV;
    if (!f.grounded || f.vel.y > 0) f.vel.y -= g * dt;
    f.pos.x += (f.vel.x + f.kb.x) * dt; f.pos.z += (f.vel.z + f.kb.z) * dt;
    const fr = f.grounded ? (f.state === 'knockdown' ? 0.82 : 0.86) : 0.975;
    f.kb.x *= fr; f.kb.z *= fr;
    if (EW.world && EW.world.resolve) EW.world.resolve(f);
    // arena boundary + wall splat
    const A = C.arena;
    if (A) {
      const dx = f.pos.x - A.cx, dz = f.pos.z - A.cz, d = Math.hypot(dx, dz), lim = A.radius - f.radius * 0.5;
      if (d > lim) {
        const hs = Math.hypot(f.vel.x + f.kb.x, f.vel.z + f.kb.z);
        f.pos.x = A.cx + dx / d * lim; f.pos.z = A.cz + dz / d * lim;
        const nx = dx / d, nz = dz / d;
        const vn = f.kb.x * nx + f.kb.z * nz; if (vn > 0) { f.kb.x -= nx * vn; f.kb.z -= nz * vn; }
        const vn2 = f.vel.x * nx + f.vel.z * nz; if (vn2 > 0) { f.vel.x -= nx * vn2; f.vel.z -= nz * vn2; }
        if ((f.state === 'launched' || f.state === 'hitstun') && hs > K.WALL_SPEED && !f.wallUsed && !f.dead) wallSplat(f, nx, nz);
      }
    }
    f.pos.y += f.vel.y * dt;
    const STEP = EW.world ? EW.world.STEP : 0.65;
    const ground = EW.world ? EW.world.groundAt(f.pos.x, f.pos.z, f.pos.y + STEP) : 0;
    const wasGrounded = f.grounded;
    if (f.pos.y <= ground || (wasGrounded && f.vel.y <= 0 && f.pos.y - ground < 0.35)) {
      f.pos.y = ground;
      const impact = f.vel.y;
      if (f.vel.y < 0) f.vel.y = 0;
      f.grounded = true;
      if (!wasGrounded) onLand(f, impact);
    } else f.grounded = false;
    f.inWater = EW.world && EW.world.landmarks ? (Math.hypot(f.pos.x - EW.world.landmarks.PX, f.pos.z) < 23.5 && f.pos.y < 0.3) : false;
    if (f.pos.y < -20) { f.pos.copy(C.arena ? C.arena.centerV : f.home); f.vel.set(0, 0, 0); }
  }

  function onLand(f, vy) {
    f.airJumps = f.def.stats.airJumps; f.airDashes = 1;
    if (f.dead) { fx('landing', f.pos, 1); return; }
    if (f.state === 'launched') {
      if (f.pendingBounce && !f.bounceUsed) {
        f.bounceUsed = true; f.pendingBounce = false; f.vel.y = 7.5; f.grounded = false;
        fx('landing', f.pos, 1.4); fx('shockwave', f.pos, { element: 'earth', radius: 2.5, dur: 0.35 }); sfx('play', 'land', { pos: f.pos, vol: 1.2 });
        animPlay(f, 'ground_bounce', { fade: 0.03 }); C.shake(0.3); return;
      }
      if (f.buf.dodge > 0 && !f.knockdownOnLand) { // tech
        f.buf.dodge = 0; setState(f, 'tech', K.TECH_TICKS); f.invulnT = K.TECH_TICKS; f.juggle = 0;
        const d = f.target ? C.dirTo(f.target, f) : { x: -Math.sin(f.yaw), z: -Math.cos(f.yaw) }; f.techDir = d;
        animPlay(f, 'tech_roll', { duration: K.TECH_TICKS * TICK, fade: 0.03 }); sfx('play', 'tech', { pos: f.pos });
        fx('dust', f.pos, { amount: 1 });
        return;
      }
      setState(f, 'knockdown'); f.juggle = 0; f.knockdownOnLand = false;
      animPlay(f, 'knockdown', { fade: 0.04 });
      fx('landing', f.pos, 1.2); sfx('play', 'land', { pos: f.pos, vol: 1.3 }); C.shake(0.18);
      return;
    }
    if (f.state === 'attack' && f.move && f.move.air) {
      const lr = f.move.landing == null ? 6 : f.move.landing;
      const m = f.move;
      if (m.onLand) { try { m.onLand(f, ctxFor(f)); } catch (e) { console.error(e); } }
      endMove(f); setState(f, 'land', lr); animPlay(f, 'land', { duration: Math.max(0.1, lr * TICK), fade: 0.03 });
      fx('landing', f.pos, 0.8); sfx('play', 'land', { pos: f.pos });
      return;
    }
    if (f.state === 'air' || f.state === 'dash') {
      const heavy = vy < -13;
      setState(f, 'land', heavy ? 6 : 3); animPlay(f, heavy ? 'land_heavy' : 'land', { fade: 0.03, duration: heavy ? 0.22 : 0.12 });
      fx('landing', f.pos, heavy ? 1 : 0.5); sfx('play', 'land', { pos: f.pos, vol: heavy ? 1 : 0.6 });
      if (EW.world && EW.world.surfaceAt) sfx('footstep', { pos: f.pos, surface: EW.world.surfaceAt(f.pos.x, f.pos.z, f.pos.y), weight: f.weight });
    }
  }

  function wallSplat(f, nx, nz) {
    f.wallUsed = true; f.kb.set(0, 0, 0); f.vel.set(0, Math.min(f.vel.y, 0), 0);
    setState(f, 'hitstun', 38); animPlay(f, 'wall_splat', { fade: 0.03 });
    const p = f.point(0, 1.1, 0);
    fx('hit', { pos: p, dir: new THREE.Vector3(nx, 0, nz), element: 'earth', strength: 'heavy' });
    fx('shockwave', p, { element: 'neutral', radius: 2.5, dur: 0.35, ground: false });
    sfx('play', 'wall', { pos: p }); C.shake(0.45); post('chromatic', 0.6, 0.25);
    dealRaw(f, 25, f.lastAttacker || null);
    EW.events.emit('wallSplat', { f });
    // airborne wall splat slides down
    if (!f.grounded) { f.vel.y = -1; setState(f, 'launched'); f.knockdownOnLand = true; }
  }

  // ------------------------------------------------------------------ animation driving
  const _lv = new THREE.Vector3();
  function updateAnim(f) {
    const a = f.anim;
    try {
      const s = Math.sin(-f.yaw), c = Math.cos(-f.yaw);
      const lx = f.vel.x * c + f.vel.z * s, lz = -f.vel.x * s + f.vel.z * c;
      a.setLocomotion({ speed: Math.hypot(f.vel.x, f.vel.z), localX: lx, localZ: lz, grounded: f.grounded, vy: f.vel.y, run: !!f.isRunning, blocking: f.state === 'block' });
      if (f.target && !f.target.dead && (f.state === 'idle' || f.state === 'block' || f.state === 'attack')) a.setLookAt(f.target.point(0, 1.5, 0, _lv)); else a.setLookAt(null);
      a.update(TICK);
    } catch (e) { if (!f._animErr) { f._animErr = true; console.error('[combat] anim update', f.id, e); } }
    f.rig.root.position.copy(f.pos); f.rig.root.rotation.y = f.yaw;
    f.rig.root.updateMatrixWorld(true);
    computeHurt(f);
  }

  function computeHurt(f) {
    const J = f.rig.joints, d = f.rig.dims, s = f.scale;
    const [body, head, legs] = f.hurt;
    J.hips.getWorldPosition(body.a); J.neck.getWorldPosition(body.b); body.r = (d.bodyRadius || 0.24) * s;
    J.head.getWorldPosition(head.a); head.a.y += 0.11 * s; head.b.copy(head.a); head.r = (d.headRadius || 0.14) * s * 1.1;
    J.hips.getWorldPosition(legs.a); J.footL.getWorldPosition(_a); J.footR.getWorldPosition(_b); legs.b.copy(_a).add(_b).multiplyScalar(0.5); legs.r = (d.limbRadius || 0.1) * s * 1.7;
  }
  C.computeHurt = computeHurt;

  // ------------------------------------------------------------------ hitboxes
  const _p = new THREE.Vector3(), _q = new THREE.Vector3();
  function hitboxWorld(f, h, A, B) {
    // returns radius; A (and B for capsules) in world space; B === A for spheres
    const sc = f.scale;
    if (h.shape === 'blade') {
      const w = f.rig.weapons && f.rig.weapons[h.weapon || 'R'];
      if (w && w.userData.tip) {
        A.copy(w.userData.base || ZERO); w.localToWorld(A);
        B.copy(w.userData.tip); w.localToWorld(B);
        // extend a little beyond the tip
        _c.subVectors(B, A); B.addScaledVector(_c, (h.extend || 0.1));
        return (h.radius || 0.22) * sc;
      }
    }
    let node = f.rig.root;
    if (h.bone && h.bone !== 'root') node = f.rig.joints[h.bone] || (f.rig.sockets && f.rig.sockets[h.bone]) || f.rig.root;
    const o = h.offset || (node === f.rig.root ? [0, 1.2, 0.9] : [0, 0, 0]);
    if (node === f.rig.root) { f.point(o[0], o[1], o[2], A); if (h.shape === 'capsule' && h.offset2) f.point(h.offset2[0], h.offset2[1], h.offset2[2], B); else B.copy(A); }
    else { A.set(o[0], o[1], o[2]); node.localToWorld(A); if (h.shape === 'capsule' && h.offset2) { B.set(h.offset2[0], h.offset2[1], h.offset2[2]); node.localToWorld(B); } else B.copy(A); }
    return (h.radius || 0.45) * sc;
  }
  C.hitboxWorld = hitboxWorld;

  function overlapHurt(t, A, B, r) {
    for (const c of t.hurt) {
      const rr = r + c.r;
      if (segSegDist2(A, B, c.a, c.b) <= rr * rr) return c;
    }
    return null;
  }
  C.overlapHurt = overlapHurt;

  function enemiesOf(f) {
    const out = [];
    for (const o of C.fighters) if (o !== f && o.team !== f.team && !o.dead) out.push(o);
    return out;
  }
  C.enemiesOf = enemiesOf;

  function checkMoveHits(f) {
    const m = f.move; if (!m || !m.hits || f.hitstop > 0) return;
    const t = f.mt - 1; // tickMove already advanced
    for (let hi = 0; hi < m.hits.length; hi++) {
      const h = m.hits[hi];
      const from = h.from == null ? m.frames[0] : h.from, to = h.to == null ? m.frames[0] + m.frames[1] : h.to;
      if (t < from || t >= to) continue;
      const r = hitboxWorld(f, h, _p, _q);
      if (C.showHitboxes) drawHitbox(_p, _q, r, 0xff3030);
      for (const tgt of enemiesOf(f)) {
        const key = tgt.uid * 100 + hi;
        const last = f.hitLog.get(key);
        if (last != null && (!h.multi || t - last < h.multi)) continue;
        if (h.maxHits && last != null && (f.hitLog.get(key + 50) || 1) >= h.maxHits) continue;
        if (!overlapHurt(tgt, _p, _q, r)) continue;
        f.hitLog.set(key, t); f.hitLog.set(key + 50, (f.hitLog.get(key + 50) || 0) + 1);
        const contactPos = _c.copy(_p).lerp(tgt.hurt[0].a, 0.35);
        resolveHit(f, tgt, h, { move: m, pos: contactPos });
      }
      // generic targets (training dummies in exploration)
      for (const d of C.targets) {
        if (d.disabled) continue;
        const key = 9000000 + d.id * 100 + hi; if (f.hitLog.has(key)) continue;
        const rr = r + d.radius; if (segSegDist2(_p, _q, d.a, d.b) > rr * rr) continue;
        f.hitLog.set(key, t); f.moveHit = true;
        d.onHit(f, h, _p);
        const hitstop = h.hitstop || STRENGTH_STOP[h.strength || strengthOf(m)] || 6;
        f.hitstop = Math.max(f.hitstop, Math.round(hitstop * 0.7));
      }
    }
  }

  function strengthOf(m) { return m.type === 'light' || m.type === 'air' ? 'light' : m.type === 'heavy' || m.type === 'counter' ? 'heavy' : m.type === 'ultimate' ? 'ultimate' : 'medium'; }

  // ------------------------------------------------------------------ hit resolution
  function isInvulnerable(t, h, src) {
    if (t.dead) return true;
    if (src && src.cine) return false;
    if (t.cineLock) return true;
    if (t.invulnT > 0 && !(h && h.ignoreInvuln)) return true;
    if (t.state === 'getup' || t.state === 'tech' || t.state === 'intro' || t.state === 'victory' || t.state === 'ultimate') return true;
    if (t.state === 'knockdown' && !(h && h.otg)) return true;
    if (t.state === 'dodge' && t.st >= K.DODGE_INV0 && t.st <= K.DODGE_INV1) return 'dodge';
    if (t.move && t.move.invuln && t.mt >= t.move.invuln[0] && t.mt <= t.move.invuln[1]) return true;
    if (t.state === 'launched' && t.juggle >= K.JUGGLE_MAX && !(h && h.ignoreJuggle)) return true;
    return false;
  }
  C.isInvulnerable = isInvulnerable;

  function comboScale(n) { return n <= 2 ? 1 : Math.max(0.3, 1 - 0.09 * (n - 2)); }

  /**
   * Resolve a hit from attacker `a` on target `t` with hit data `h`.
   * src: { move?, projectile?, zone?, cine?, pos?, dir? } → returns 'hit' | 'block' | 'parry' | 'dodge' | 'reflect' | false
   */
  function resolveHit(a, t, h, src = {}) {
    const inv = isInvulnerable(t, h, src);
    if (inv === 'dodge') { if (!t.perfectUsed && t.st <= K.DODGE_PERFECT && !src.zone) perfectDodge(t, a); return 'dodge'; }
    if (inv) return false;
    // direction from attacker to target
    const dir = _d;
    if (src.dir) dir.copy(src.dir).setY(0).normalize();
    else dir.set(t.pos.x - a.pos.x, 0, t.pos.z - a.pos.z);
    if (dir.lengthSq() < 1e-6) dir.set(Math.sin(a.yaw), 0, Math.cos(a.yaw)); else dir.normalize();
    const facing = -(Math.sin(t.yaw) * dir.x + Math.cos(t.yaw) * dir.z) > K.BLOCK_CONE;
    const pos = src.pos ? _e.copy(src.pos) : t.point(0, 1.2, 0, _e);
    const el = h.element || (src.move && src.move.element) || a.element;
    const strength = h.strength || (src.move ? strengthOf(src.move) : 'medium');
    const unblockable = h.level === 'unblockable' || src.cine;
    // counter stance (Aqua mirror, Umbra substitution…)
    if (t.buffs.counterStance && !src.projectile && !src.zone && !unblockable) {
      const b = t.buffs.counterStance; endBuff(t, 'counterStance');
      if (b.onTrigger) { try { b.onTrigger(t, a, h); } catch (e) { console.error(e); } }
      return 'parry';
    }
    // reflect (projectiles only)
    if (src.projectile && t.buffs.reflect && facing) return 'reflect';
    const canGuard = t.grounded && facing && !unblockable && ['idle', 'block', 'blockstun', 'land', 'dash'].includes(t.state);
    // perfect parry
    if (canGuard && C.tick - t.blockPressT <= K.PARRY_WINDOW && t.blockPresses <= 2 && !src.zone) {
      parry(t, a, src, pos); return 'parry';
    }
    // block
    if ((canGuard && (t.state === 'block' || t.state === 'blockstun')) || (t.buffs.guard && facing && !unblockable)) {
      blockHit(a, t, h, src, pos, dir, el, strength); return 'block';
    }
    // ---- HIT
    const counter = !!(t.move && phaseOf(t) === 'startup' && !h.noCounter && !src.zone) || (t.state === 'stagger' && !src.zone);
    const combo = a.combo; const tStunned = ['hitstun', 'launched', 'stagger', 'frozen', 'knockdown', 'grabbed'].includes(t.state);
    if (!tStunned || combo.count === 0 || combo.target !== t) { combo.count = 0; combo.damage = 0; }
    combo.count++; combo.target = t; combo.t = 90;
    let dmg = (h.damage || 0) * a.power * (t.defense || 1) * (src.cine ? (src.scale || 1) : comboScale(combo.count));
    if (a.buffs.damageUp) dmg *= a.buffs.damageUp.mult || 1.25;
    if (t.buffs.damageDown) dmg *= t.buffs.damageDown.mult || 0.7;
    if (counter) dmg *= 1.2;
    if (t.status.wet && (el === 'thunder' || el === 'ice')) dmg *= 1.25;
    if (t.state === 'frozen') { dmg *= 1.3; if (t.status.frozen) t.status.frozen.t = 0; t.dur = 0; fx('hit', { pos, dir, element: 'ice', strength: 'heavy' }); sfx('element', 'ice', 'impact', { pos, size: 1.4 }); }
    if (src.counterAttack || (src.move && a.counterAttack)) dmg *= 1.25;
    const armored = !unblockable && strength !== 'ultimate' && ((t.move && t.move.armor && t.mt >= t.move.armor[0] && t.mt <= t.move.armor[1]) || t.buffs.armor);
    if (armored) dmg *= t.buffs.armor && t.buffs.armor.mult ? t.buffs.armor.mult : 0.75;
    dmg = Math.max(1, Math.round(dmg));
    combo.damage += dmg; a.stats.hits++; a.stats.maxCombo = Math.max(a.stats.maxCombo, combo.count);
    t.lastAttacker = a; t.lastHitT = C.tick;
    if (src.move) a.moveHit = true;
    // meters
    addEnergy(a, strength === 'light' ? 4 : strength === 'medium' ? 6 : 8); addEnergy(t, 3);
    if (!src.cine) { addUlt(a, dmg / 1000 * 55 * (h.meter == null ? 1 : h.meter)); addUlt(t, dmg / 1000 * 75); }
    // feedback
    let stop = h.hitstop || STRENGTH_STOP[strength] || 6; if (counter) stop += 3;
    const vfxStrength = counter && strength === 'light' ? 'medium' : strength;
    if (h.vfx !== false) fx('hit', { pos, dir, element: el, strength: vfxStrength, counter });
    if (h.sfx !== false) sfx('hit', { element: el, strength: vfxStrength, counter, pos, weapon: (src.move && src.move.weapon) || a.kit.weapon || 'fist' });
    if (strength === 'heavy' || strength === 'ultimate' || counter) { post('chromatic', strength === 'ultimate' ? 1.2 : 0.5, 0.2); }
    if (strength === 'ultimate') { post('shockwave', pos, { strength: 0.5, dur: 0.6 }); post('flash', EW.ELEMENTS[el] ? EW.ELEMENTS[el].glow : 0xffffff, 0.35, 0.15); }
    C.shake({ light: 0.1, medium: 0.18, heavy: 0.32, ultimate: 0.6 }[strength] * (counter ? 1.4 : 1));
    if (EW.input && a.controller && a.controller.type === 'human') EW.input.vibrate(a.controller.slot, strength === 'light' ? 0.25 : 0.6, 90);
    if (EW.input && t.controller && t.controller.type === 'human') EW.input.vibrate(t.controller.slot, 0.7, 140);
    try { t.anim.impulse(dir, strength === 'light' ? 0.4 : strength === 'medium' ? 0.7 : 1); } catch (e) { /* */ }
    t.flashT = 6; try { t.rig.setFlash(0xffffff, 1); } catch (e) { /* */ }
    if (counter) { EW.events.emit('counter', { a, t }); sfx('play', 'counter', { pos }); }
    if (Math.random() < (strength === 'light' ? 0.25 : 0.7)) sfx('voice', t.def.voice, strength === 'light' || strength === 'medium' ? 'hurt' : 'hurtHeavy', { pos: t.pos });
    // damage
    t.hp -= dmg; a.stats.damage += dmg;
    if (C.training && C.training.infiniteHp && t.team !== 0 && t.hp <= 0) t.hp = t.maxHp;
    EW.events.emit('hit', { a, t, damage: dmg, counter, strength, pos: pos.clone(), element: el, combo: combo.count, blocked: false });
    // status
    if (h.status) applyStatus(t, h.status.type, h.status.dur || 180, h.status.power || 1, a);
    if (t.hp <= 0) { t.hp = 0; a.hitstop = stop; ko(t, a, h, dir); callHitHooks(a, t, h, src, dmg, counter); return 'hit'; }
    // reaction
    a.hitstop = Math.max(a.hitstop, src.projectile || src.zone ? 0 : stop); t.hitstop = Math.max(t.hitstop, stop);
    if (!armored) {
      endMove(t); t.buf = {};
      const kb = h.knock || [strength === 'light' ? 2.2 : 4, 0];
      const wmul = 1 / (t.weight || 1);
      const back = kb[0] * wmul;
      t.kb.x = dir.x * back; t.kb.z = dir.z * back;
      if (h.pull) { t.kb.x -= dir.x * h.pull; t.kb.z -= dir.z * h.pull; }
      const launch = h.launch || (!t.grounded) || t.state === 'launched';
      if (launch) {
        const up = (kb[1] || (t.grounded ? 0 : 3)) * (t.isBoss ? 0.6 : 1) * (0.85 + 0.15 * wmul);
        t.vel.y = t.grounded ? Math.max(up, 4) : Math.max(up || 3.2, 2.5);
        t.grounded = false; t.juggle += h.juggle == null ? 1 : h.juggle;
        if (h.groundBounce) t.pendingBounce = true;
        if (h.knockdown) t.knockdownOnLand = true;
        setState(t, 'launched'); animPlay(t, t.juggle <= 1 ? 'launched' : 'air_hit', { fade: 0.03, loop: t.juggle <= 1 });
      } else if (h.knockdown) {
        t.vel.y = 3.5; t.grounded = false; t.knockdownOnLand = true; t.juggle = K.JUGGLE_MAX - 2;
        setState(t, 'launched'); animPlay(t, 'hit_heavy', { fade: 0.03 });
      } else {
        let stun = h.hitstun || (strength === 'light' ? 17 : strength === 'medium' ? 21 : 25);
        if (counter) stun = Math.round(stun * 1.4);
        if (t.isBoss) stun = Math.round(stun * 0.75);
        setState(t, 'hitstun', stun);
        const back2 = Math.sin(t.yaw) * dir.x + Math.cos(t.yaw) * dir.z > 0.3;
        const clip = back2 ? 'hit_back' : strength === 'heavy' || strength === 'ultimate' ? 'hit_heavy' : h.level === 'high' ? 'hit_high' : h.level === 'low' ? 'hit_low' : 'hit_mid';
        animPlay(t, clip, { fade: 0.02, duration: Math.min(stun, 40) * TICK });
      }
    } else {
      fx('emit', 'armor_' + (t.element || 'earth'), pos, { count: 8 });
    }
    callHitHooks(a, t, h, src, dmg, counter);
    return 'hit';
  }
  C.resolveHit = resolveHit;

  function callHitHooks(a, t, h, src, dmg, counter) {
    const info = { damage: dmg, counter, blocked: false, pos: _e, combo: a.combo.count };
    try {
      if (h.onHit) h.onHit(a, t, info);
      if (src.move && src.move.onHit && src.move === a.move) src.move.onHit(a, t, info, ctxFor(a));
      if (a.kit.onHitDealt) a.kit.onHitDealt(a, t, info, h);
      if (t.kit.onHitTaken) t.kit.onHitTaken(t, a, info, h);
    } catch (e) { console.error('[combat] hit hook', e); }
  }

  function blockHit(a, t, h, src, pos, dir, el, strength) {
    if (src.move) a.moveBlocked = true;
    const chip = h.chip == null ? (src.move && (src.move.type === 'special' || src.move.type === 'ultimate') ? 0.12 : 0) : h.chip;
    const dmg = Math.round((h.damage || 0) * a.power * chip);
    if (dmg > 0) { t.hp = Math.max(1, t.hp - dmg); a.stats.damage += dmg; }
    const gd = h.guardDamage == null ? (h.damage || 20) * 0.32 : h.guardDamage;
    if (!t.buffs.guard) spendStamina(t, gd);
    addEnergy(a, 2); addEnergy(t, 4); addUlt(t, 1.5);
    const stop = Math.round((h.hitstop || STRENGTH_STOP[strength] || 6) * 0.6);
    a.hitstop = Math.max(a.hitstop, src.projectile || src.zone ? 0 : stop); t.hitstop = Math.max(t.hitstop, stop);
    const back = ((h.knock && h.knock[0]) || 3) * 0.55 / (t.weight || 1);
    t.kb.x = dir.x * back; t.kb.z = dir.z * back;
    fx('hit', { pos, dir, element: el, strength, blocked: true }); sfx('hit', { element: el, strength, blocked: true, pos });
    C.shake(0.06);
    EW.events.emit('block', { a, t, pos: pos.clone(), damage: dmg });
    if (h.onBlock) { try { h.onBlock(a, t); } catch (e) { console.error(e); } }
    if (t.stamina <= 0 && !t.buffs.guard) { guardBreak(t); return; }
    if (!t.buffs.guard) {
      const bs = h.blockstun || (strength === 'light' ? 9 : strength === 'medium' ? 13 : 17);
      endMove(t); setState(t, 'blockstun', bs); animPlay(t, 'block_hit', { fade: 0.02 });
    }
  }

  function guardBreak(t) {
    endMove(t); setState(t, 'stagger', K.GUARD_BREAK_TICKS); t.stamina = 0; t.staminaT = 70;
    animPlay(t, 'guard_break', { fade: 0.03 });
    fx('hit', { pos: t.point(0, 1.3, 0), dir: UP, element: 'neutral', strength: 'heavy', blocked: true });
    sfx('play', 'guard_break', { pos: t.pos }); C.shake(0.35); post('chromatic', 0.8, 0.3);
    EW.events.emit('guardBreak', { f: t });
  }

  function parry(t, a, src, pos) {
    t.stats.parries++;
    addEnergy(t, 12); addUlt(t, 5);
    t.counterT = K.COUNTER_WINDOW; t.blockPressT = -999;
    endMove(t); setState(t, 'block'); animPlay(t, 'parry', { fade: 0.02 });
    if (src.projectile) { src.projectile.kill = true; }
    else if (!src.zone) {
      endMove(a); a.buf = {}; setState(a, 'stagger', K.PARRY_STAGGER); animPlay(a, 'stagger', { fade: 0.03, loop: true });
      const d = C.dirTo(t, a); a.kb.x = d.x * 3; a.kb.z = d.z * 3;
    }
    a.hitstop = Math.max(a.hitstop, 8); t.hitstop = Math.max(t.hitstop, 8);
    fx('hit', { pos, dir: UP, element: t.element, strength: 'heavy', parried: true });
    sfx('hit', { element: t.element, strength: 'heavy', parried: true, pos }); sfx('play', 'parry', { pos });
    post('flash', 0xffffff, 0.35, 0.12); post('chromatic', 0.8, 0.25); C.shake(0.25);
    C.slowmo(0.35, 0.35);
    EW.events.emit('parry', { a, t, pos: pos.clone() });
  }

  function perfectDodge(t, a) {
    t.perfectUsed = true; t.stats.perfectDodges++;
    addEnergy(t, 15); addUlt(t, 4); t.stamina = Math.min(t.maxStamina, t.stamina + K.DODGE_COST);
    // witch time: the attacker is slowed
    a.timeScale = Math.min(a.timeScale, 0.3); a.slowT = 70;
    fx('afterimage', t.rig.root, { color: EW.ELEMENTS[t.element].glow, dur: 0.5 });
    sfx('play', 'perfect_dodge', { pos: t.pos }); post('radialBlur', 0.6, 0.35); post('grade', { saturation: 0.55, contrast: 1.1 }, 0.1);
    setTimeout(() => post('resetGrade', 0.6), 900);
    EW.events.emit('perfectDodge', { f: t, a });
  }

  function ko(t, a, h, dir) {
    if (t.dead) return;
    t.dead = true; t.hp = 0; endMove(t); t.buf = {};
    for (const k in t.status) { const s = t.status[k]; if (s.h && s.h.stop) s.h.stop(); } t.status = {};
    for (const k in t.buffs) endBuff(t, k);
    const d = dir || (a ? C.dirTo(a, t) : { x: 0, z: 1 });
    t.kb.x = d.x * 7 / t.weight; t.kb.z = d.z * 7 / t.weight; t.vel.y = 6.5; t.grounded = false;
    setState(t, 'ko'); animPlay(t, 'ko', { fade: 0.04 });
    fx('ko', t.point(0, 1.1, 0), t.element);
    sfx('voice', t.def.voice, 'ko', { pos: t.pos }); sfx('play', 'ko', { pos: t.pos });
    C.shake(0.6); post('flash', 0xffffff, 0.5, 0.18); post('chromatic', 1.4, 0.5);
    EW.events.emit('ko', { f: t, by: a });
  }
  C.ko = ko;

  // ------------------------------------------------------------------ grabs
  function tryGrabConnect(f) {
    const t = f.target; if (!t || t.dead) return false;
    if (!t.grounded || isInvulnerable(t) || ['hitstun', 'blockstun', 'grabbed', 'grabbing', 'frozen', 'launched', 'knockdown'].includes(t.state)) return false;
    const fwd = f.forward(_a); const dx = t.pos.x - f.pos.x, dz = t.pos.z - f.pos.z; const d = Math.hypot(dx, dz);
    if (d > K.GRAB_RANGE * f.scale + t.radius * 0.5 || (dx * fwd.x + dz * fwd.z) / (d || 1) < 0.4) return false;
    if (t.move && t.move.type === 'grab' && phaseOf(t) === 'active') { grabClash(f, t); return true; }
    // connect
    endMove(f); endMove(t); t.buf = {};
    setState(f, 'grabbing', 46); setState(t, 'grabbed', 46);
    f.grabbed = t; t.grabber = f;
    t.yaw = Math.atan2(f.pos.x - t.pos.x, f.pos.z - t.pos.z);
    animPlay(f, 'throw', { duration: 46 * TICK, hitTime: 30 * TICK, fade: 0.04 }); animPlay(t, 'grabbed', { loop: true, fade: 0.04 });
    sfx('play', 'grab', { pos: f.pos }); fx('cast', f.point(0, 1.2, 0.5), f.element, 0.6);
    return true;
  }
  function grabClash(a, b) {
    endMove(a); endMove(b);
    for (const [x, y] of [[a, b], [b, a]]) { const d = C.dirTo(y, x); x.kb.x = d.x * 6; x.kb.z = d.z * 6; setState(x, 'hitstun', 18); animPlay(x, 'grab_break', { fade: 0.03 }); }
    sfx('play', 'tech', { pos: a.pos }); fx('hit', { pos: a.point(0, 1.2, 0.6), dir: UP, element: 'neutral', strength: 'medium', blocked: true });
    EW.events.emit('grabTech', { a, b });
  }
  function tickGrab(f) {
    if (f.state === 'grabbed') { f.vel.set(0, f.vel.y, 0); return; }
    const t = f.grabbed;
    if (!t || t.dead || t.state !== 'grabbed') { toNeutral(f); return; }
    // hold victim in front
    const p = f.point(0, 0, 0.85, _a); t.pos.x = lerp(t.pos.x, p.x, 0.35); t.pos.z = lerp(t.pos.z, p.z, 0.35);
    // tech window
    if (f.st <= K.GRAB_TECH && (has(t, 'grab') || has(t, 'dodge') || (has(t, 'light') && t.held.block))) {
      take(t, 'grab'); take(t, 'dodge'); take(t, 'light');
      grabClash(f, t); f.grabbed = null; t.grabber = null; return;
    }
    if (f.st === 30) {
      const throwMove = f.moves.throw || (EW.moves && EW.moves.generic.throw);
      const h = Object.assign({ damage: 95, knock: [7, 6], launch: true, knockdown: true, strength: 'heavy', level: 'unblockable' }, throwMove ? throwMove.hit : {});
      t.state = 'hitstun'; // allow the hit
      const d = f.forward(_b);
      resolveHit(f, t, h, { pos: t.point(0, 1.1, 0), dir: d });
      if (throwMove && throwMove.onThrow) { try { throwMove.onThrow(f, t); } catch (e) { console.error(e); } }
    }
    if (f.st >= f.dur) { f.grabbed = null; if (t.grabber === f) t.grabber = null; toNeutral(f); }
  }
  C.tryGrabConnect = tryGrabConnect;

  // ------------------------------------------------------------------ projectiles
  let PID = 1;
  /**
   * EW.combat.projectile(owner, spec) — spec: { pos, dir, speed=22, radius=.4, life=90, gravity=0, homing=0, pierce=false,
   *   visual: {element, variant, size} | Object3D, hit: {...hit data}, onHit(p, target, result), onExpire(p), onTick(p),
   *   destroyOnWorld=true, reflectable=true, clash=true }
   */
  C.projectile = function (owner, spec = {}) {
    const p = {
      id: PID++, owner, team: owner.team, alive: true, kill: false, t: 0,
      pos: (spec.pos ? spec.pos.clone() : owner.point(0, 1.25, 0.8)),
      vel: new THREE.Vector3(), radius: (spec.radius || 0.4), life: spec.life || 90, gravity: spec.gravity || 0, homing: spec.homing || 0,
      pierce: !!spec.pierce, hitSet: new Set(), spec, hit: Object.assign({ damage: 60, strength: 'medium', knock: [4, 0] }, spec.hit || {}),
      visual: null,
    };
    let dir = spec.dir ? spec.dir.clone() : null;
    if (!dir) { if (owner.target && !owner.target.dead) dir = owner.target.point(0, 1.1, 0).sub(p.pos); else dir = owner.forward(); }
    if (spec.flat !== false && !spec.dir) dir.y = 0;
    dir.normalize();
    p.vel.copy(dir).multiplyScalar(spec.speed == null ? 22 : spec.speed);
    if (spec.vy) p.vel.y = spec.vy;
    if (spec.visual && spec.visual.isObject3D) { p.visual = { object: spec.visual, dispose() { U.disposeObject(spec.visual); } }; EW.engine.scene.add(spec.visual); }
    else p.visual = fx('projectile', Object.assign({ element: owner.element, variant: 'orb', size: 1 }, spec.visual || {}));
    if (p.visual && p.visual.object) { p.visual.object.position.copy(p.pos); orientTo(p.visual.object, p.vel); }
    if (spec.sound !== false) sfx('element', (spec.visual && spec.visual.element) || owner.element, 'projectile', { pos: p.pos, size: spec.radius || 0.4 });
    C.projectiles.push(p);
    return p;
  };
  function orientTo(obj, v) { if (v.lengthSq() > 1e-6) { _c.copy(obj.position).add(v); obj.lookAt(_c); } }
  function killProjectile(p, silent) {
    p.alive = false;
    if (p.visual && p.visual.dispose) p.visual.dispose();
    if (!silent) {
      const el = (p.spec.visual && p.spec.visual.element) || p.owner.element;
      if (p.spec.onExpire) { try { p.spec.onExpire(p); } catch (e) { console.error(e); } }
      else if (p.spec.explode !== false) { fx('explosion', p.pos, { element: el, radius: p.radius * 2.5, strength: 0.6 }); }
    }
  }
  function tickProjectiles() {
    for (let i = C.projectiles.length - 1; i >= 0; i--) {
      const p = C.projectiles[i];
      if (!p.alive) { C.projectiles.splice(i, 1); continue; }
      if (p.owner.hitstop > 0 && p.t < 2) continue;
      p.t++;
      if (p.homing > 0 && p.owner.target && !p.owner.target.dead) {
        const tp = p.owner.target.point(0, 1.1, 0, _a); _b.subVectors(tp, p.pos).normalize();
        const sp = p.vel.length(); _c.copy(p.vel).normalize().lerp(_b, Math.min(1, p.homing * TICK)).normalize(); p.vel.copy(_c).multiplyScalar(sp);
      }
      p.vel.y -= p.gravity * TICK;
      p.pos.addScaledVector(p.vel, TICK);
      if (p.visual && p.visual.object) { p.visual.object.position.copy(p.pos); orientTo(p.visual.object, p.vel); }
      if (p.spec.onTick) { try { p.spec.onTick(p); } catch (e) { console.error(e); } }
      let dead = p.kill || p.t >= p.life;
      // world / ground
      if (!dead && p.spec.destroyOnWorld !== false && EW.world) {
        const g = EW.world.groundAt(p.pos.x, p.pos.z, p.pos.y + 0.1);
        if (p.pos.y < g + 0.05 || EW.world.solidAt(p.pos.x, p.pos.y, p.pos.z)) dead = true;
      }
      if (!dead && C.arena && Math.hypot(p.pos.x - C.arena.cx, p.pos.z - C.arena.cz) > C.arena.radius + 3) dead = true;
      // clash with enemy projectiles
      if (!dead && p.spec.clash !== false) for (const o of C.projectiles) {
        if (o === p || !o.alive || o.team === p.team || o.spec.clash === false) continue;
        const rr = p.radius + o.radius; if (p.pos.distanceToSquared(o.pos) < rr * rr) { dead = true; o.kill = true; fx('explosion', p.pos, { element: p.owner.element, radius: 1.6, strength: 0.8 }); sfx('element', p.owner.element, 'impact', { pos: p.pos }); break; }
      }
      // fighters
      if (!dead) for (const t of C.fighters) {
        if (t.team === p.team || t.dead || p.hitSet.has(t.uid)) continue;
        if (!overlapHurt(t, p.pos, p.pos, p.radius)) continue;
        p.hitSet.add(t.uid);
        const res = resolveHit(p.owner, t, p.hit, { projectile: p, pos: p.pos, dir: p.vel });
        if (res === 'reflect' && p.spec.reflectable !== false) {
          p.owner = t; p.team = t.team; p.vel.multiplyScalar(-1.15); p.hitSet.clear(); p.t = 0;
          fx('hit', { pos: p.pos, dir: UP, element: t.element, strength: 'medium', parried: true }); sfx('play', 'parry', { pos: p.pos });
          continue;
        }
        if (res === false || res === 'dodge') continue;
        if (p.spec.onHit) { try { p.spec.onHit(p, t, res); } catch (e) { console.error(e); } }
        if (!p.pierce) { dead = true; break; }
      }
      if (dead) { killProjectile(p); C.projectiles.splice(i, 1); }
    }
  }

  // ------------------------------------------------------------------ zones
  let ZID = 1;
  /**
   * EW.combat.zone(owner, spec) — spec: { pos, radius=3, height=3, life=180, every=20, hit: {...}|null, follow: Fighter|null,
   *   visual: {element, radius} | false, affects: 'enemies'|'all'|'allies', onTick(z, fighter), onEnd(z), delay=0 }
   */
  C.zone = function (owner, spec = {}) {
    const z = { id: ZID++, owner, team: owner.team, t: 0, alive: true, spec, pos: (spec.pos ? spec.pos.clone() : owner.pos.clone()),
      radius: spec.radius || 3, height: spec.height || 3, life: spec.life || 180, every: spec.every || 20, visual: null };
    if (spec.visual !== false) z.visual = fx('zone', z.pos, Object.assign({ element: owner.element, radius: z.radius, dur: z.life / 60 }, spec.visual || {}));
    C.zones.push(z);
    return z;
  };
  function endZone(z) { z.alive = false; if (z.visual && z.visual.stop) z.visual.stop(); if (z.spec.onEnd) { try { z.spec.onEnd(z); } catch (e) { console.error(e); } } }
  C.endZone = endZone;
  function tickZones() {
    for (let i = C.zones.length - 1; i >= 0; i--) {
      const z = C.zones[i];
      if (!z.alive) { C.zones.splice(i, 1); continue; }
      z.t++;
      if (z.spec.follow) { z.pos.copy(z.spec.follow.pos); if (z.visual && z.visual.setPos) z.visual.setPos(z.pos); }
      const delay = z.spec.delay || 0;
      if (z.t > delay && (z.t - delay) % z.every === 0) {
        for (const f of C.fighters) {
          if (f.dead) continue;
          const aff = z.spec.affects || 'enemies';
          if (aff === 'enemies' && f.team === z.team) continue; if (aff === 'allies' && f.team !== z.team) continue;
          const dx = f.pos.x - z.pos.x, dz = f.pos.z - z.pos.z;
          if (dx * dx + dz * dz > (z.radius + f.radius) ** 2 || f.pos.y > z.pos.y + z.height || f.pos.y + f.height < z.pos.y - 0.5) continue;
          if (z.spec.onTick) { try { z.spec.onTick(z, f); } catch (e) { console.error(e); } }
          if (z.spec.hit && f.team !== z.team) resolveHit(z.owner, f, z.spec.hit, { zone: z, pos: f.point(0, 1, 0), dir: _a.set(dx, 0, dz).normalize() });
        }
      }
      if (z.t >= z.life) { endZone(z); C.zones.splice(i, 1); }
    }
  }

  // ------------------------------------------------------------------ separation between fighters
  function separate() {
    const F = C.fighters;
    for (let i = 0; i < F.length; i++) {
      const a = F[i]; if (a.dead || a.state === 'grabbed' || a.cineLock) continue;
      for (let j = i + 1; j < F.length; j++) {
        const b = F[j]; if (b.dead || b.state === 'grabbed' || b.cineLock) continue;
        if (Math.abs(a.pos.y - b.pos.y) > 1.4 * Math.max(a.scale, b.scale)) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), m = a.radius + b.radius;
        if (d < m) {
          const nx = d > 1e-4 ? dx / d : 1, nz = d > 1e-4 ? dz / d : 0, p = (m - d) * 0.5;
          const wa = b.weight / (a.weight + b.weight), wb = 1 - wa;
          a.pos.x -= nx * p * 2 * wa; a.pos.z -= nz * p * 2 * wa; b.pos.x += nx * p * 2 * wb; b.pos.z += nz * p * 2 * wb;
        }
      }
    }
  }

  // ------------------------------------------------------------------ ultimate
  C.startUltimate = function (f) {
    const ult = f.moves.ult; if (!ult || f.ult < 100) return false;
    f.ult = 0; f.stats.ultimates++;
    endMove(f); f.buf = {};
    if (EW.cine && EW.cine.startUltimate) { EW.cine.startUltimate(f, ult); return true; }
    // fallback without cinematic module: a big direct hit
    const t = f.target;
    if (t && !t.dead && C.dist(f, t) < (ult.range || 12)) resolveHit(f, t, { damage: ult.damage || 300, strength: 'ultimate', knock: [8, 9], launch: true, knockdown: true, level: 'unblockable' }, { cine: true });
    return true;
  };

  // ------------------------------------------------------------------ public helpers (used by movesets)
  C.dist = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
  C.dirTo = (a, b) => { const x = b.pos.x - a.pos.x, z = b.pos.z - a.pos.z, d = Math.hypot(x, z) || 1; return { x: x / d, z: z / d }; };
  C.slowmo = function (scale, realSec) { C.timeScale = Math.min(C.timeScale, scale); C.slowT = Math.max(C.slowT, realSec); sfx('setTimeScale', C.timeScale); };
  C.freeze = function (realSec) { C.freezeT = Math.max(C.freezeT, realSec); };
  C.api = {
    K, startMove, doMove: C.doMove, resolveHit, projectile: C.projectile, zone: C.zone, applyStatus, addBuff, endBuff, addEnergy, addUlt,
    dist: C.dist, dirTo: C.dirTo, slowmo: C.slowmo, freeze: C.freeze, shake: C.shake, toNeutral, setState,
    enemiesOf, animPlay, fx, sfx, post,
    /** teleport keeping inside the arena; face = face the target */
    teleport(f, pos, face = true) {
      f.pos.copy(pos);
      if (C.arena) { const dx = f.pos.x - C.arena.cx, dz = f.pos.z - C.arena.cz, d = Math.hypot(dx, dz), lim = C.arena.radius - f.radius; if (d > lim) { f.pos.x = C.arena.cx + dx / d * lim; f.pos.z = C.arena.cz + dz / d * lim; } }
      if (EW.world) { if (EW.world.resolve) EW.world.resolve(f); f.pos.y = Math.max(f.pos.y, EW.world.groundAt(f.pos.x, f.pos.z, f.pos.y + 3)); }
      if (face && f.target) f.yaw = Math.atan2(f.target.pos.x - f.pos.x, f.target.pos.z - f.pos.z);
      f.rig.root.position.copy(f.pos); f.rig.root.rotation.y = f.yaw;
    },
    behind(t, dist = 1.4, out = new THREE.Vector3()) { return out.set(t.pos.x - Math.sin(t.yaw) * dist, t.pos.y, t.pos.z - Math.cos(t.yaw) * dist); },
    heal(f, n) { f.hp = Math.min(f.maxHp, f.hp + n); EW.events.emit('heal', { f, amount: n, pos: f.point(0, 1.8, 0) }); },
    hitstop(f, ticks) { f.hitstop = Math.max(f.hitstop, ticks); },
    isAirborne: f => !f.grounded,
    phase: phaseOf,
  };

  // ------------------------------------------------------------------ simulation step
  C.setArena = function (arena) {
    if (!arena) { C.arena = null; return; }
    C.arena = { id: arena.id, cx: arena.center[0], cy: arena.center[1], cz: arena.center[2], radius: arena.radius, centerV: new THREE.Vector3(arena.center[0], arena.center[1], arena.center[2]) };
  };

  /** advance the simulation by real time (handles slow motion & freezes) */
  C.advance = function (realDt, readIntent) {
    if (C.paused) return 0;
    if (C.slowT > 0) { C.slowT -= realDt; if (C.slowT <= 0) { C.timeScale = 1; sfx('setTimeScale', 1); } }
    if (C.freezeT > 0) { C.freezeT -= realDt; return 0; }
    C.acc += realDt * C.timeScale;
    let n = 0;
    while (C.acc >= TICK && n < 4) { C.acc -= TICK; C.step(readIntent); n++; }
    if (n >= 4) C.acc = 0;
    return n;
  };

  C.step = function (readIntent) {
    C.tick++;
    if (C.showHitboxes) beginHitboxDebug();
    for (const f of C.fighters) { ingestIntent(f, readIntent ? readIntent(f) : EMPTY_INTENT); f.ticked = false; if (f.slowT > 0 && --f.slowT <= 0 && !f.status.slow) f.timeScale = 1; }
    for (const f of C.fighters) {
      if (f.dormant) continue;
      f.timeAcc += f.timeScale;
      let guard = 0;
      while (f.timeAcc >= 1 && guard++ < 3) { f.timeAcc -= 1; tickFighter(f); }
      if (!f.ticked) { updateAnimFrozen(f); }
    }
    separate();
    for (const f of C.fighters) {
      if (f.dormant) continue;
      if (f.ticked && f.state === 'attack' && f.move) {
        if (f.move.type === 'grab' && phaseOf(f) === 'active' && f.mt - 1 === f.move.frames[0]) { if (tryGrabConnect(f)) continue; }
        checkMoveHits(f);
      }
      if (f.flashT <= 0 && f._flashing !== false) { try { f.rig.setFlash(0xffffff, 0); } catch (e) { /* */ } f._flashing = false; }
      if (f.flashT > 0) f._flashing = true;
      // combo expiry
      if (f.combo.count > 0) {
        const t = f.combo.target;
        const stunned = t && !t.dead && ['hitstun', 'launched', 'stagger', 'frozen', 'grabbed', 'knockdown'].includes(t.state);
        if (!stunned && --f.combo.t <= 0) { EW.events.emit('comboEnd', { f, count: f.combo.count, damage: f.combo.damage }); f.combo.count = 0; f.combo.damage = 0; }
      }
      if (C.showHitboxes) for (const c of f.hurt) drawHitbox(c.a, c.b, c.r, 0x30ff60);
    }
    tickProjectiles();
    tickZones();
    if (C.showHitboxes) endHitboxDebug();
  };

  function updateAnimFrozen(f) { f.rig.root.position.copy(f.pos); f.rig.root.rotation.y = f.yaw; }
  /** animation-only update (used by cinematics while fighters are locked) */
  C.animOnly = function (f, dt) {
    try { f.anim.setLocomotion({ speed: 0, localX: 0, localZ: 0, grounded: f.grounded, vy: f.vel.y, run: false, blocking: false }); f.anim.update(dt); } catch (e) { /* */ }
    f.rig.root.position.copy(f.pos); f.rig.root.rotation.y = f.yaw; f.rig.root.updateMatrixWorld(true); computeHurt(f);
  };
  C.updateAnim = updateAnim;

  /** per render frame: visual-only updates (rig accessories, hitstop shake, glow) */
  C.frame = function (realDt, gameDt) {
    for (const f of C.fighters) {
      try { f.rig.update(gameDt, EW.engine.time); } catch (e) { /* optional */ }
      // hitstop shake on the victim
      if (f.hitstop > 0 && f.state !== 'attack') { const s = 0.03 * f.scale; f.rig.root.position.set(f.pos.x + (Math.random() - 0.5) * s, f.pos.y, f.pos.z + (Math.random() - 0.5) * s); }
      const glow = f.ult >= 100 ? 1.4 + Math.sin(EW.engine.time * 6) * 0.4 : 0.6 + f.energy / 100 * 0.6;
      try { f.rig.setGlow(glow); } catch (e) { /* */ }
      if (f.ult >= 100 && !f.aura && !f.dead) f.aura = fx('aura', f.rig.root, f.element, { intensity: 1 });
      if ((f.ult < 100 || f.dead) && f.aura) { if (f.aura.stop) f.aura.stop(); f.aura = null; }
    }
  };

  // ------------------------------------------------------------------ hitbox debug drawing (training)
  let dbgGroup = null, dbgPool = [], dbgUsed = 0, dbgGeo = null, dbgMats = {};
  function beginHitboxDebug() {
    if (!dbgGroup) { dbgGroup = new THREE.Group(); dbgGroup.renderOrder = 999; EW.engine.scene.add(dbgGroup); dbgGeo = new THREE.SphereGeometry(1, 10, 6); }
    dbgUsed = 0;
  }
  function drawHitbox(A, B, r, color) {
    if (!dbgGroup) return;
    const mat = dbgMats[color] || (dbgMats[color] = new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.55, depthTest: false }));
    const steps = A.distanceTo(B) > 0.01 ? Math.min(6, 2 + Math.ceil(A.distanceTo(B) / r)) : 1;
    for (let i = 0; i < steps; i++) {
      let m = dbgPool[dbgUsed]; if (!m) { m = new THREE.Mesh(dbgGeo, mat); dbgPool.push(m); dbgGroup.add(m); }
      m.material = mat; m.visible = true; m.scale.setScalar(r);
      m.position.copy(A).lerp(B, steps === 1 ? 0 : i / (steps - 1)); dbgUsed++;
    }
  }
  function endHitboxDebug() { for (let i = dbgUsed; i < dbgPool.length; i++) dbgPool[i].visible = false; }
  function clearHitboxDebug() { for (const m of dbgPool) m.visible = false; }
  C.setShowHitboxes = function (on) { C.showHitboxes = !!on; if (!on) clearHitboxDebug(); };

  /** frame data summary for the training panel */
  C.frameData = function (m) {
    if (!m) return null;
    const [s0, s1, s2] = m.frames; const h = (m.hits && m.hits[0]) || {};
    const strength = h.strength || strengthOf(m);
    const hitstun = h.hitstun || (strength === 'light' ? 17 : strength === 'medium' ? 21 : 25);
    const blockstun = h.blockstun || (strength === 'light' ? 9 : strength === 'medium' ? 13 : 17);
    const after = s1 - 1 + s2;
    return { move: m.name || '', startup: s0 + 1, active: s1, recovery: s2, onHit: h.launch || h.knockdown ? 'KD' : hitstun - after, onBlock: blockstun - after, damage: Math.round((h.damage || 0)) };
  };
})();
