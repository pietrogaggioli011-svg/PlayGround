/* ELEMENTAL WARS — match manager (EW.match)
   Owner: core. Rounds, timer, intros, KO slow-motion, victory, HUD feed, training mode, CPU-vs-CPU simulation.
   Also exposes EW.controllers (human / AI / training dummy) and the camera-relative → world intent conversion. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const U = EW.util;
  const C = () => EW.combat;

  // ---------------------------------------------------------------- controllers
  const _fw = { x: 0, z: -1 };
  /** convert raw camera-relative input to a world-space intent object */
  function humanIntent(slot, out) {
    const raw = EW.input.read(slot);
    EW.cam.forwardXZ(_fw);
    const rx = -_fw.z, rz = _fw.x; // camera right on XZ
    out.moveX = _fw.x * raw.y + rx * raw.x; out.moveZ = _fw.z * raw.y + rz * raw.x;
    out.run = raw.run; out.block = raw.block; out.pressed = raw.pressed;
    return out;
  }
  function humanController(slot) { const out = { moveX: 0, moveZ: 0, run: false, block: false, pressed: {} }; return { type: 'human', slot, think: () => humanIntent(slot, out) }; }

  /** Built-in fallback AI (used only if js/game/ai.js is missing). */
  function fallbackAI(f, opts = {}) {
    const diff = opts.difficulty || 'normal';
    const P = { easy: { react: 30, block: 0.15, aggr: 0.35 }, normal: { react: 18, block: 0.35, aggr: 0.55 }, hard: { react: 10, block: 0.55, aggr: 0.7 }, expert: { react: 6, block: 0.7, aggr: 0.8 } }[diff];
    const out = { moveX: 0, moveZ: 0, run: false, block: false, pressed: {} };
    let wait = 20, blockT = 0, chain = 0, strafe = Math.random() < 0.5 ? 1 : -1;
    return {
      type: 'ai', difficulty: diff,
      think(me) {
        out.moveX = 0; out.moveZ = 0; out.run = false; out.block = false; out.pressed = {};
        const t = me.target; if (!t || t.dead || me.dead) return out;
        const dx = t.pos.x - me.pos.x, dz = t.pos.z - me.pos.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
        if (t.state === 'attack' && d < 3.2 && Math.random() < P.block * 0.25) blockT = 22;
        if (blockT > 0) { blockT--; out.block = true; return out; }
        if (chain > 0 && me.state === 'attack' && (me.moveHit || me.moveBlocked)) { out.pressed.light = true; chain--; }
        if (d > 2.0) { out.moveX = nx; out.moveZ = nz; out.run = d > 7; if (d > 4 && d < 10 && Math.random() < 0.01 * P.aggr && me.energy > 30) out.pressed.special1 = true; }
        else { out.moveX = -nz * strafe * 0.4; out.moveZ = nx * strafe * 0.4; if (Math.random() < 0.01) strafe *= -1; }
        if (--wait <= 0 && d < 2.4) {
          wait = P.react + Math.floor(Math.random() * 20);
          const r = Math.random();
          if (r < P.aggr * 0.6) { out.pressed.light = true; chain = diff === 'easy' ? 1 : diff === 'normal' ? 2 : 3; }
          else if (r < P.aggr * 0.85) out.pressed.heavy = true;
          else if (r < P.aggr) out.pressed.special2 = true;
          else if (r < P.aggr + 0.1) out.pressed.grab = true;
          else out.pressed.dodge = true;
        }
        if (me.ult >= 100 && d < 6 && Math.random() < 0.02) out.pressed.ultimate = true;
        return out;
      },
    };
  }

  /** Training dummy controller */
  function dummyController(mode) {
    const out = { moveX: 0, moveZ: 0, run: false, block: false, pressed: {} };
    let t = 0;
    return {
      type: 'dummy', mode,
      think(me) {
        t++; out.moveX = 0; out.moveZ = 0; out.run = false; out.pressed = {};
        const m = EW.match.trainingOpts ? EW.match.trainingOpts.dummy : mode;
        out.block = m === 'block' || (m === 'randomBlock' && (Math.floor(t / 50) % 2 === 0));
        if (m === 'jump' && t % 70 === 0) out.pressed.jump = true;
        return out;
      },
    };
  }

  function makeAI(f, opts) {
    if (EW.ai && EW.ai.create) { try { return EW.ai.create(f, opts); } catch (e) { console.error('[match] ai.create failed, using fallback', e); } }
    return fallbackAI(f, opts);
  }
  EW.controllers = { human: humanController, ai: makeAI, dummy: dummyController, fallbackAI, humanIntent };

  // ---------------------------------------------------------------- match
  const M = EW.match = { running: false, paused: false, phase: 'none', cfg: null, fighters: [], trainingOpts: null };
  const WIN_TEXT = 'VITTORIA';
  let roundsWon = [0, 0], round = 1, phaseT = 0, timer = 99, timeAcc = 0, result = null, introIdx = 0, lastTimerInt = -1;
  const _sp = { x: 0, y: 0, visible: false };

  function hud() { return EW.ui && EW.ui.hud ? EW.ui.hud : null; }
  function H(fn, ...a) { const h = hud(); if (h && typeof h[fn] === 'function') { try { return h[fn](...a); } catch (e) { console.warn('[match] hud.' + fn, e); } } }
  function au(fn, ...a) { if (!EW.audio) return; const parts = fn.split('.'); let o = EW.audio; for (let i = 0; i < parts.length - 1; i++) o = o && o[parts[i]]; const f = o && o[parts[parts.length - 1]]; if (typeof f === 'function') { try { f.apply(o, a); } catch (e) { console.warn('[match] audio.' + fn, e); } } }

  function startPositions(arena) {
    const c = new THREE.Vector3(arena.center[0], arena.center[1], arena.center[2]);
    const cam = arena.cam || [0, 1]; const l = Math.hypot(cam[0], cam[1]) || 1; const cx = cam[0] / l, cz = cam[1] / l;
    const right = new THREE.Vector3(cz, 0, -cx);
    const sep = Math.min(3.2, arena.radius * 0.42);
    const p0 = c.clone().addScaledVector(right, -sep), p1 = c.clone().addScaledVector(right, sep);
    for (const p of [p0, p1]) p.y = EW.world.groundAt(p.x, p.z, c.y + 1);
    return [p0, p1];
  }

  M.start = function (cfg) {
    M.quit(true);
    if (EW.preview && EW.preview.stop) EW.preview.stop();
    const CB = C();
    cfg = Object.assign({ mode: 'versus', rounds: EW.settings.get('game.rounds'), timer: EW.settings.get('game.timer'), hpStart: [1, 1] }, cfg);
    if (cfg.mode === 'training') { cfg.rounds = 0; cfg.timer = 0; }
    M.cfg = cfg; M.trainingOpts = cfg.mode === 'training' ? Object.assign({ dummy: 'idle', infiniteHp: true, infiniteEnergy: true, infiniteUltimate: false, showHitboxes: false, showFrameData: true }, cfg.training || {}) : null;
    const arena = EW.arenaById(cfg.arena);
    M.arena = arena;
    EW.world.setArena(arena.id); CB.setArena(arena);
    const humans = cfg.fighters.filter(x => x.control === 'human').length;
    EW.input.autoAssign(humans);
    const pos = startPositions(arena);
    M.fighters = cfg.fighters.map((fc, i) => {
      const f = CB.createFighter(fc.charId, { team: i, slot: i, boss: !!fc.boss, scale: fc.scale, hpMul: fc.hpMul, powerMul: fc.powerMul });
      if (fc.control === 'human') f.controller = humanController(fc.player == null ? i : fc.player);
      else if (cfg.mode === 'training' && i === 1) f.controller = dummyController(M.trainingOpts.dummy);
      else f.controller = makeAI(f, { difficulty: fc.difficulty || EW.settings.get('game.difficulty'), style: f.def.ai });
      return f;
    });
    M.fighters[0].target = M.fighters[1]; M.fighters[1].target = M.fighters[0];
    if (M.trainingOpts && M.trainingOpts.dummy === 'cpu') M.fighters[1].controller = makeAI(M.fighters[1], { difficulty: 'normal' });
    CB.training = M.trainingOpts; CB.setShowHitboxes(M.trainingOpts && M.trainingOpts.showHitboxes);
    roundsWon = [0, 0]; round = 1; result = null;
    for (const f of M.fighters) f.stats = { damage: 0, hits: 0, maxCombo: 0, parries: 0, perfectDodges: 0, ultimates: 0 };
    M.running = true; M.paused = false; CB.paused = false;
    EW.cam.setVersus(M.fighters[0], M.fighters[1], arena);
    H('show', { fighters: M.fighters.map(f => ({ name: f.name, title: f.def.title, element: f.element, color: f.def.color, portrait: EW.portraits ? EW.portraits.get(f.id) : null, charId: f.id })), rounds: cfg.rounds, timer: cfg.timer, mode: cfg.mode });
    au('setEnvironment', { reverb: arena.reverb, size: arena.size }); au('ambient', arena.ambient);
    au('music.play', cfg.mode === 'training' ? 'training' : (cfg.fighters.some(x => x.boss) ? 'boss' : 'battle'));
    if (EW.ui && EW.ui.touchControls) { try { EW.ui.touchControls('fight'); } catch (e) { /* */ } }
    resetRound(true);
    const intros = EW.settings.get('game.intros') && cfg.mode !== 'training' && !cfg.skipIntro;
    if (intros) beginIntro(); else beginRoundIntro();
  };

  function resetRound(first) {
    const CB = C();
    for (const p of CB.projectiles) p.kill = true; for (const z of CB.zones) z.life = 0;
    const pos = startPositions(M.arena);
    M.fighters.forEach((f, i) => {
      const hp = first ? (M.cfg.hpStart ? M.cfg.hpStart[i] : 1) : 1;
      CB.resetFighter(f, pos[i], Math.atan2(pos[1 - i].x - pos[i].x, pos[1 - i].z - pos[i].z), { hp: hp == null ? 1 : hp, keepUlt: !first });
      f.target = M.fighters[1 - i];
      try { f.anim.update(0.016); } catch (e) { /* */ }
      CB.updateAnim(f);
    });
    timer = M.cfg.timer || 0; timeAcc = 0; lastTimerInt = -1;
  }

  // ---- intro (character presentations)
  function beginIntro() { M.phase = 'intro'; phaseT = 0; introIdx = 0; setupIntroShot(0); }
  function setupIntroShot(i) {
    const f = M.fighters[i]; if (!f) return;
    C().setState(f, 'intro'); C().api.animPlay(f, 'intro', { fade: 0.1 });
    const fw = f.forward();
    const pos = f.point(0.9, 1.5, 3.4), look = f.point(0, 1.25 * 1, 0);
    EW.cam.setStatic(pos, look, 38, 0.5);
    H('introCard', i, { name: f.name, title: f.def.title, color: f.def.color, element: f.element });
    au('voice', f.def.voice, 'intro', { pos: f.pos });
    C().fx('cast', f.point(0, 1.2, 0.4), f.element, 1.4);
    C().fx('shockwave', f.pos, { element: f.element, radius: 3, dur: 0.6 });
    if (f.kit.onIntro) { try { f.kit.onIntro(f); } catch (e) { console.error(e); } }
    void fw;
  }
  function beginRoundIntro() {
    M.phase = 'roundIntro'; phaseT = 0;
    EW.cam.setVersus(M.fighters[0], M.fighters[1], M.arena);
    for (const f of M.fighters) { if (f.state === 'intro') C().toNeutral(f); }
    if (M.cfg.mode === 'training') { M.phase = 'fight'; EW.input.gameplay = true; return; }
    const final = roundsWon[0] === roundsWon[1] && roundsWon[0] === needed() - 1 && needed() > 1;
    H('announce', final ? 'ROUND FINALE' : 'ROUND ' + round, { style: 'round', dur: 1.2 });
    au('announce', 'round', round); au('music.stinger', 'round');
  }
  function needed() { return Math.ceil((M.cfg.rounds || 1) / 2); }

  function fightStart() {
    M.phase = 'fight'; phaseT = 0; EW.input.gameplay = true; EW.input.clear();
    H('announce', 'COMBATTETE!', { style: 'fight', dur: 0.9 }); au('announce', 'fight');
    EW.events.emit('match:fight', {});
  }

  // ---- events → HUD feedback
  function slotOf(f) { return M.fighters.indexOf(f); }
  EW.events.on('hit', e => {
    if (!M.running) return;
    if (EW.settings.get('game.damageNumbers')) { U.toScreen(e.pos, EW.engine.camera, _sp); if (_sp.visible) H('damage', _sp.x, _sp.y, e.damage, { kind: e.counter ? 'counter' : (e.strength === 'heavy' || e.strength === 'ultimate') ? 'heavy' : 'normal' }); }
    if (e.counter) H('popup', slotOf(e.a), 'CONTRATTACCO!', { color: '#ffb02e' });
    if (EW.world.cheer && M.arena && M.arena.id === 'dragon') EW.world.cheer(e.strength === 'light' ? 0.08 : 0.25);
  });
  EW.events.on('block', e => { if (M.running && e.damage > 0 && EW.settings.get('game.damageNumbers')) { U.toScreen(e.pos, EW.engine.camera, _sp); if (_sp.visible) H('damage', _sp.x, _sp.y, e.damage, { kind: 'blocked' }); } });
  EW.events.on('parry', e => { if (M.running) H('popup', slotOf(e.t), 'PARATA PERFETTA', { color: '#8fe3ff' }); });
  EW.events.on('perfectDodge', e => { if (M.running) H('popup', slotOf(e.f), 'SCHIVATA PERFETTA', { color: '#c8a0ff' }); });
  EW.events.on('guardBreak', e => { if (M.running) H('popup', slotOf(e.f), 'GUARDIA ROTTA', { color: '#ff6a4a' }); });
  EW.events.on('grabTech', e => { if (M.running) H('popup', slotOf(e.b), 'PRESA SPEZZATA', { color: '#ffffff' }); });
  EW.events.on('wallSplat', e => { if (M.running) H('popup', 1 - slotOf(e.f), 'IMPATTO A MURO', { color: '#ffd27a' }); });
  EW.events.on('heal', e => { if (M.running && EW.settings.get('game.damageNumbers')) { U.toScreen(e.pos, EW.engine.camera, _sp); if (_sp.visible) H('damage', _sp.x, _sp.y, Math.round(e.amount), { kind: 'heal' }); } });
  EW.events.on('ko', e => {
    if (!M.running || M.phase !== 'fight') return;
    if (M.cfg.mode === 'training') return;
    M.phase = 'ko'; phaseT = 0; EW.input.gameplay = false;
    C().slowmo(0.22, 1.5);
    const winner = M.fighters.find(f => !f.dead);
    const perfect = winner && winner.hp >= winner.maxHp;
    H('announce', 'K.O.', { style: 'ko', sub: perfect ? 'PERFETTO!' : '', dur: 2 });
    au('announce', 'ko'); au('music.stinger', 'ko'); if (perfect) setTimeout(() => au('announce', 'perfect'), 900);
    // dramatic KO camera on the loser
    const loser = e.f; EW.cam.setStatic(loser.point(2.4, 1.6, 3.2), loser.point(0, 1, 0), 42, 0.35);
    EW.events.emit('match:roundEnd', { winner: winner ? slotOf(winner) : null });
  });

  // ---- round end / match end
  function endRound(winnerSlot) {
    if (winnerSlot != null) roundsWon[winnerSlot]++;
    const n = needed();
    if (roundsWon[0] >= n || roundsWon[1] >= n || (M.cfg.rounds === 1)) return endMatch(roundsWon[0] > roundsWon[1] ? 0 : roundsWon[1] > roundsWon[0] ? 1 : winnerSlot);
    round++;
    resetRound(false);
    beginRoundIntro();
  }
  function endMatch(winnerSlot) {
    M.phase = 'victory'; phaseT = 0; EW.input.gameplay = false;
    const w = winnerSlot == null ? null : M.fighters[winnerSlot];
    result = {
      winner: winnerSlot, roundsWon: roundsWon.slice(), hpLeft: M.fighters.map(f => Math.max(0, f.hp / f.maxHp)),
      stats: { damage: M.fighters.map(f => Math.round(f.stats.damage)), maxCombo: M.fighters.map(f => f.stats.maxCombo), hits: M.fighters.map(f => f.stats.hits),
        parries: M.fighters.map(f => f.stats.parries), perfectDodges: M.fighters.map(f => f.stats.perfectDodges), ultimates: M.fighters.map(f => f.stats.ultimates), time: Math.round(EW.combat.tick / 60) },
      fighters: M.fighters.map(f => f.id), mode: M.cfg.mode,
    };
    if (w) {
      if (!w.dead) { C().toNeutral(w); C().setState(w, 'victory'); C().api.animPlay(w, 'victory', { fade: 0.15 }); }
      const l = M.fighters[1 - winnerSlot]; if (l && !l.dead) { C().toNeutral(l); C().setState(l, 'defeat'); C().api.animPlay(l, 'defeat', { fade: 0.2 }); }
      au('voice', w.def.voice, 'victory', { pos: w.pos });
      H('announce', WIN_TEXT, { sub: w.name, style: 'win', dur: 3 });
      au('announce', 'win', w.name);
      const human = M.fighters.find(f => f.controller && f.controller.type === 'human');
      au('music.play', !human || human === w ? 'victory' : 'defeat');
      if (w.kit.onVictory) { try { w.kit.onVictory(w); } catch (e) { console.error(e); } }
      C().fx('aura', w.rig.root, w.element, { intensity: 1.5 });
    } else { H('announce', 'PAREGGIO', { style: 'draw', dur: 2.5 }); au('announce', 'draw'); }
    M.victoryFighter = w; M._vicCam = false;
    EW.events.emit('match:end', result);
  }

  // ---------------------------------------------------------------- per-frame update
  function readIntent(f) { return f.controller && f.controller.think ? f.controller.think(f) : null; }
  M.readIntent = readIntent;

  M.update = function (dt) {
    if (!M.running) return;
    const CB = C();
    phaseT += dt;
    if (M.paused) { feedHud(); return; }
    switch (M.phase) {
      case 'intro': {
        const per = 2.1;
        for (const f of M.fighters) CB.animOnly(f, dt);
        const anyKey = EW.input.anyPressed(0) || EW.input.anyPressed(1);
        if (phaseT > per || (anyKey && phaseT > 0.3)) {
          EW.input.clear();
          introIdx++; phaseT = 0;
          if (introIdx >= M.fighters.length || anyKey) beginRoundIntro(); else setupIntroShot(introIdx);
        }
        break;
      }
      case 'roundIntro': {
        CB.advance(dt, () => null);
        if (phaseT > 1.35) fightStart();
        break;
      }
      case 'fight': {
        if (EW.cine && EW.cine.active) { EW.cine.update(dt); break; }
        CB.advance(dt, readIntent);
        if (M.cfg.timer > 0 && !(EW.cine && EW.cine.active)) {
          timeAcc += dt * CB.timeScale; if (timeAcc >= 1) { timeAcc -= 1; timer = Math.max(0, timer - 1); }
          if (timer <= 0) {
            M.phase = 'timeup'; phaseT = 0; EW.input.gameplay = false;
            H('announce', 'TEMPO SCADUTO', { style: 'timeup', dur: 2 }); au('announce', 'timeup');
          }
        }
        if (M.trainingOpts) trainingFrame();
        musicIntensity();
        break;
      }
      case 'ko': {
        if (EW.cine && EW.cine.active) { EW.cine.update(dt); break; }
        CB.advance(dt, () => null);
        if (phaseT > 3.0) {
          EW.cam.setVersus(M.fighters[0], M.fighters[1], M.arena);
          const alive = M.fighters.filter(f => !f.dead);
          endRound(alive.length === 1 ? slotOf(alive[0]) : null);
        }
        break;
      }
      case 'timeup': {
        CB.advance(dt, () => null);
        if (phaseT > 2.2) {
          const r = M.fighters.map(f => f.hp / f.maxHp);
          endRound(r[0] > r[1] + 1e-4 ? 0 : r[1] > r[0] + 1e-4 ? 1 : null);
        }
        break;
      }
      case 'victory': {
        CB.advance(dt, () => null);
        const w = M.victoryFighter;
        if (w) {
          const a = phaseT * 0.35, cp = w.point(Math.sin(a) * 3.6, 1.7, Math.cos(a) * 3.6 + 0.4), cl = w.point(0, 1.2, 0);
          if (!M._vicCam) { M._vicCam = true; EW.cam.setStatic(cp, cl, 40, 1.2); } else EW.cam.retarget(cp, cl, 40);
        }
        if (phaseT > 4.2) finish();
        break;
      }
    }
    feedHud();
  };

  function finish() {
    const r = result, cb = M.cfg && M.cfg.onEnd;
    M.phase = 'done';
    if (cb) { try { cb(r); } catch (e) { console.error('[match] onEnd', e); } }
  }

  function musicIntensity() {
    const f = M.fighters; if (!f.length) return;
    const low = Math.min(f[0].hp / f[0].maxHp, f[1].hp / f[1].maxHp);
    const combo = Math.max(f[0].combo.count, f[1].combo.count);
    au('music.setIntensity', U.clamp(0.35 + (1 - low) * 0.5 + Math.min(combo, 8) * 0.03, 0, 1));
  }

  const hudState = { p: [{}, {}], timer: null, combo: [null, null] };
  function statusList(f) { const out = []; for (const k in f.status) { const n = k === 'frost' || k === 'frozen' ? 'freeze' : k; if (!out.includes(n)) out.push(n); } return out; }
  function feedHud() {
    const h = hud(); if (!h || !M.fighters.length) return;
    M.fighters.forEach((f, i) => {
      const p = hudState.p[i];
      p.hp = Math.max(0, f.hp); p.maxHp = f.maxHp; p.stamina = f.stamina; p.maxStamina = f.maxStamina; p.energy = f.energy; p.maxEnergy = f.maxEnergy;
      p.ult = f.ult; p.ultReady = f.ult >= 100; p.roundsWon = roundsWon[i]; p.status = statusList(f);
      hudState.combo[i] = f.combo.count >= 2 ? { count: f.combo.count, damage: Math.round(f.combo.damage) } : null;
    });
    hudState.timer = M.cfg && M.cfg.timer > 0 ? Math.ceil(timer) : null;
    try { h.update(hudState); } catch (e) { if (!M._hudErr) { M._hudErr = true; console.warn('[match] hud.update', e); } }
  }

  // ---------------------------------------------------------------- training
  let lastMove = null;
  function trainingFrame() {
    const p = M.fighters[0];
    if (M.trainingOpts.showFrameData && p.move && p.move !== lastMove) { lastMove = p.move; H('frameData', C().frameData(p.move)); }
    if (!p.move) lastMove = null;
    for (const f of M.fighters) if (f.dead) { f.dead = false; f.hp = f.maxHp; C().toNeutral(f); }
  }
  EW.events.on('input:reset', () => { if (M.running && M.trainingOpts) { resetRound(true); EW.cam.setVersus(M.fighters[0], M.fighters[1], M.arena); } });
  M.setTraining = function (opts) {
    if (!M.trainingOpts) return;
    Object.assign(M.trainingOpts, opts);
    C().training = M.trainingOpts; C().setShowHitboxes(M.trainingOpts.showHitboxes);
    const d = M.fighters[1];
    if (d) d.controller = M.trainingOpts.dummy === 'cpu' ? makeAI(d, { difficulty: 'normal' }) : dummyController(M.trainingOpts.dummy);
  };

  // ---------------------------------------------------------------- lifecycle
  M.pause = function () { if (!M.running || M.paused) return; M.paused = true; C().paused = true; EW.input.gameplay = false; au('duck', 0.6, 0.3); };
  M.resume = function () { if (!M.running || !M.paused) return; M.paused = false; C().paused = false; EW.input.gameplay = M.phase === 'fight'; EW.input.clear(); };
  M.restart = function () { const cfg = M.cfg; if (!cfg) return; M.start(Object.assign({}, cfg, { skipIntro: true })); };
  M.quit = function (internal) {
    if (EW.cine && EW.cine.active) EW.cine.abort();
    if (M.running || internal) {
      C().clear(); M.fighters = []; M.running = false; M.paused = false; M.phase = 'none';
      EW.input.gameplay = false; C().training = null;
      if (EW.world && EW.world.setArena) EW.world.setArena(null);
      C().setArena(null);
      H('hide');
      if (EW.ui && EW.ui.touchControls) { try { EW.ui.touchControls(null); } catch (e) { /* */ } }
      if (EW.post && EW.post.resetGrade) EW.post.resetGrade(0.1);
    }
  };

  /** Instant CPU-vs-CPU result for tournaments (stat-weighted coin flip per round). */
  M.simulate = function (a, b, difficulty = 'normal') {
    const ra = EW.roster.get(a).ratings, rb = EW.roster.get(b).ratings;
    const sc = r => r.power * 1.1 + r.speed + r.defense + r.range * 0.8 + 2;
    const pa = sc(ra) / (sc(ra) + sc(rb));
    let wa = 0, wb = 0;
    while (wa < 2 && wb < 2) { if (Math.random() < pa) wa++; else wb++; }
    return { winner: wa > wb ? 0 : 1, score: Math.max(wa, wb) + '-' + Math.min(wa, wb), difficulty };
  };
})();
