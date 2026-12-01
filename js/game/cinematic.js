/* ELEMENTAL WARS — cinematic sequences (EW.cine)
   Owner: core. Runs ultimate cinematics (and other scripted sequences) in REAL time while the simulation is frozen.
   Ultimate flow: super flash (camera on the user, world darkens, name card) → connect check (range + invulnerability)
   → sequence built by the character's `ult.sequence(seq)` → camera returns to the fight. Skippable after 0.6 s. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const U = EW.util;

  const R = EW.cine = { active: null, FLASH: 0.85 };
  const C = () => EW.combat;

  function val(x, seq) { return typeof x === 'function' ? x(seq) : x; }
  const _p = new THREE.Vector3(), _l = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

  /**
   * Sequence builder handed to `ult.sequence(seq)` (all times in seconds):
   *  seq.at(t, fn)                         run fn(seq) once at time t
   *  seq.during(t0, t1, fn)                fn(k 0..1, dt, seq) every frame in [t0, t1]
   *  seq.shot(t0, t1, { pos:[from,to], look:[from,to], fov:[a,b], roll:[a,b], ease, dof:{focus, range, blur} })
   *                                        positions are Vector3 or functions (seq) => Vector3 (evaluated every frame)
   *  seq.hit(t, hitData)                   damage the target (unblockable, cinematic scaling); damage values are totals before power/defense
   *  seq.anim(t, fighter, clip, opts)      play a clip
   *  seq.move(t0, t1, fighter, toPos, ease)  move a fighter (Vector3 or fn) smoothly
   *  seq.track(objOrHandle)                auto-dispose at the end (Object3D → removed/disposed, handle → stop()/dispose())
   *  seq.end(t)                            total duration
   *  helpers: seq.user, seq.target, seq.center (arena center Vector3), seq.el (element palette),
   *           seq.p(fighter, x, y, z) world point in the fighter frame (x = left, z = forward), seq.v(x,y,z), seq.mid(y)
   */
  function makeSeq(user, target) {
    const s = {
      user, target, t: 0, duration: 4, el: EW.ELEMENTS[user.element] || EW.ELEMENTS.neutral,
      center: C().arena ? C().arena.centerV.clone() : user.pos.clone(),
      _ev: [], _dur: [], _shots: [], _hits: [], _tracked: [], _moves: [],
      at(t, fn) { s._ev.push({ t, fn, done: false }); return s; },
      during(t0, t1, fn) { s._dur.push({ t0, t1, fn }); return s; },
      shot(t0, t1, spec) { s._shots.push({ t0, t1, spec }); return s; },
      hit(t, h) { s._hits.push({ t, h, done: false }); return s; },
      anim(t, f, clip, opts) { return s.at(t, () => C().api.animPlay(f, clip, opts)); },
      move(t0, t1, f, to, ease = 'inOutCubic') { s._moves.push({ t0, t1, f, to, ease, from: null }); return s; },
      track(o) { if (o) s._tracked.push(o); return o; },
      end(t) { s.duration = t; return s; },
      p(f, x, y, z) { return f.point(x, y, z, new THREE.Vector3()); },
      v(x, y, z) { return new THREE.Vector3(x, y, z); },
      mid(y = 1.2) { return new THREE.Vector3((user.pos.x + target.pos.x) / 2, (user.pos.y + target.pos.y) / 2 + y, (user.pos.z + target.pos.z) / 2); },
    };
    return s;
  }

  function cleanupTracked(seq) {
    for (const o of seq._tracked) {
      try {
        if (o.isObject3D) U.disposeObject(o);
        else { if (o.stop) o.stop(); if (o.dispose) o.dispose(); }
      } catch (e) { /* ignore */ }
    }
    seq._tracked.length = 0;
  }

  function lock(f, on) { f.cineLock = on; if (on) { f.vel.set(0, 0, 0); f.kb.set(0, 0, 0); } }

  /** Start an ultimate for fighter f with ult definition from its kit. */
  R.startUltimate = function (f, ult) {
    const CB = C();
    const target = f.target;
    const participants = CB.fighters.filter(x => !x.dead);
    for (const x of participants) lock(x, true);
    CB.setState(f, 'ultimate');
    CB.api.animPlay(f, 'ult_start', { fade: 0.05 });
    const ui = EW.ui && EW.ui.hud;
    const el = EW.ELEMENTS[f.element];
    try { if (ui) { ui.letterbox(true); ui.ultimateCard({ name: f.def.name, ult: ult.name || f.def.ultimate.name, color: f.def.color, element: f.element, portrait: EW.portraits ? EW.portraits.get(f.id) : null, side: f.slot }, R.FLASH + 0.6); } } catch (e) { console.warn(e); }
    CB.fx('superFlash', f.point(0, 1.2, 0), f.element);
    CB.sfx('ultimate', f.id, 'start', { pos: f.pos }); CB.sfx('voice', f.def.voice, 'ultimate', { pos: f.pos });
    if (EW.audio && EW.audio.music && EW.audio.music.stinger) { try { EW.audio.music.stinger('ultimate'); EW.audio.duck(0.6, 1.5); } catch (e) { /* */ } }
    CB.post('grade', { saturation: 0.35, contrast: 1.2, exposure: 0.7, vignette: 0.6, tint: hexToRgb(el.glow), tintAmount: 0.15 }, 0.15);
    CB.post('radialBlur', 0.8, 0.5, f.point(0, 1.2, 0));
    EW.events.emit('ultimate:start', { f });
    if (EW.cam) EW.cam.beginCine();
    const flashStart = f.point(0, 1.6, 4.2), flashEnd = f.point(0.6, 1.4, 2.4);
    R.active = { kind: 'flash', f, ult, t: 0, target, participants, flashStart, flashEnd };
  };

  function hexToRgb(h) { return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]; }

  function connect(A) {
    const CB = C(), f = A.f, t = A.target, ult = A.ult;
    CB.post('resetGrade', 0.25);
    const inRange = t && !t.dead && CB.dist(f, t) <= (ult.range || 14) && Math.abs(t.pos.y - f.pos.y) < 6;
    const inv = t ? CB.isInvulnerable(t) : true;
    const ok = inRange && (!inv || t.state === 'knockdown' || t.cineLock);
    if (!ok || !EW.settings.get('game.cinematicUltimates')) {
      if (!ok) return whiff(A);
      return quick(A);
    }
    const seq = makeSeq(f, t);
    // damage scaling if used as a combo ender
    seq._scale = Math.max(0.5, f.combo.count > 0 && f.combo.target === t ? 1 - 0.06 * f.combo.count : 1);
    try { (ult.sequence || (EW.moves && EW.moves.genericUltimate))(seq); }
    catch (e) { console.error('[cine] ultimate sequence error', f.id, e); cleanupTracked(seq); return quick(A); }
    A.kind = 'seq'; A.seq = seq; A.t = 0; A.skippable = true;
    CB.setState(t, 'cine');
    if (EW.ui && EW.ui.hud) { try { EW.ui.hud.skipHint(true); } catch (e) { /* */ } }
    if (EW.settings.get('gfx.dof')) CB.post('dof', { enabled: true, focusDistance: 8, focusRange: 6, maxBlur: 1 });
  }

  function whiff(A) {
    const CB = C(), f = A.f;
    f.ult = Math.max(f.ult, 50); // refund half
    end(A, false);
    CB.api.animPlay(f, 'ult_pose', { fade: 0.08 });
    CB.setState(f, 'land', 40);
    CB.fx('explosion', f.point(0, 1, 1.5), { element: f.element, radius: 2.5, strength: 0.7 });
    if (EW.ui && EW.ui.hud) { try { EW.ui.hud.popup(f.slot, 'ULTIMATE MANCATA', { color: '#bbbbbb' }); } catch (e) { /* */ } }
  }

  function quick(A) {
    // non-cinematic resolution: one heavy hit with big effects
    const CB = C(), f = A.f, t = A.target, ult = A.ult;
    end(A, false);
    if (!t || t.dead) return;
    const total = ult.damage || 320;
    CB.fx('explosion', t.point(0, 1.2, 0), { element: f.element, radius: 4, strength: 1.5 });
    CB.fx('pillar', t.pos, { element: f.element, radius: 2, height: 14, dur: 1 });
    CB.sfx('ultimate', f.id, 'impact', { pos: t.pos });
    CB.resolveHit(f, t, { damage: total, strength: 'ultimate', knock: [7, 10], launch: true, knockdown: true, level: 'unblockable' }, { cine: true, scale: 1 });
  }

  function end(A, fromSeq) {
    const CB = C();
    for (const x of A.participants) { lock(x, false); }
    if (A.seq) cleanupTracked(A.seq);
    const settle = x => { const g = EW.world ? EW.world.groundAt(x.pos.x, x.pos.z, x.pos.y + 0.5) : 0; if (x.pos.y <= g + 0.3) { x.pos.y = g; x.grounded = true; } else { x.grounded = false; x.vel.y = Math.min(x.vel.y, 1); } };
    for (const x of A.participants) if (!x.dead) settle(x);
    if (CB.fighters.includes(A.f) && (A.f.state === 'ultimate' || A.f.state === 'cine')) CB.toNeutral(A.f);
    const t = A.target;
    if (t && !t.dead && t.state === 'cine') {
      if (t.grounded) { CB.setState(t, 'knockdown'); CB.api.animPlay(t, 'lie', { loop: true, fade: 0.1 }); }
      else { CB.setState(t, 'launched'); t.knockdownOnLand = true; }
    }
    if (EW.cam) EW.cam.cinematic(false);
    CB.post('resetGrade', 0.4); CB.post('dof', { enabled: false });
    if (EW.ui && EW.ui.hud) { try { EW.ui.hud.letterbox(false); EW.ui.hud.skipHint(false); } catch (e) { /* */ } }
    if (fromSeq) CB.sfx('ultimate', A.f.id, 'end', { pos: A.f.pos });
    EW.events.emit('ultimate:end', { f: A.f, target: t, hit: fromSeq });
    R.active = null;
  }

  function applyHit(A, entry, silent) {
    const CB = C(), f = A.f, t = A.target;
    if (!t || t.dead) return;
    const h = Object.assign({ strength: 'ultimate', level: 'unblockable', knock: [0, 0], hitstop: 0, meter: 0 }, entry.h);
    if (silent) { h.vfx = false; h.sfx = false; }
    CB.resolveHit(f, t, h, { cine: true, scale: A.seq._scale, pos: t.point(0, 1.1, 0), dir: entry.h.dir });
    // keep target locked during the sequence even after reactions
    if (!t.dead) { t.cineLock = true; if (t.state !== 'ko') CB.setState(t, 'cine'); t.kb.set(0, 0, 0); }
  }

  R.skip = function () {
    const A = R.active; if (!A || A.kind !== 'seq' || !A.skippable) return;
    for (const h of A.seq._hits) if (!h.done) { h.done = true; applyHit(A, h, true); }
    // put fighters back where the sequence would have left them
    for (const m of A.seq._moves) { const to = val(m.to, A.seq); if (to) m.f.pos.copy(to); }
    A.f.pos.y = EW.world ? EW.world.groundAt(A.f.pos.x, A.f.pos.z, A.f.pos.y + 1) : A.f.pos.y;
    end(A, true);
  };

  /** per-frame update (real time). Returns true while a cinematic is running. */
  R.update = function (dt) {
    const A = R.active; if (!A) return false;
    const CB = C();
    A.t += dt;
    for (const x of A.participants) CB.animOnly(x, dt);
    if (A.kind === 'flash') {
      const k = U.ease.outCubic(Math.min(1, A.t / R.FLASH));
      _p.copy(A.flashStart).lerp(A.flashEnd, k);
      _l.copy(A.f.pos); _l.y += 1.35 * A.f.scale;
      if (EW.cam) EW.cam.setShot(_p, _l, 40 - k * 8, Math.sin(A.t * 3) * 0.02);
      if (A.t >= R.FLASH) connect(A);
      return true;
    }
    if (A.kind !== 'seq') return true;
    const seq = A.seq; seq.t = A.t;
    // skip
    if (A.skippable && A.t > 0.6 && EW.input) {
      for (const f of A.participants) if (f.controller && f.controller.type === 'human' && EW.input.anyPressed(f.controller.slot)) { EW.input.clear(); R.skip(); return true; }
    }
    for (const e of seq._ev) if (!e.done && A.t >= e.t) { e.done = true; try { e.fn(seq); } catch (err) { console.error('[cine] event', err); } }
    for (const d of seq._dur) if (A.t >= d.t0 && A.t <= d.t1 + dt) { const k = Math.min(1, (A.t - d.t0) / Math.max(0.001, d.t1 - d.t0)); try { d.fn(k, dt, seq); } catch (err) { console.error('[cine] during', err); } }
    for (const m of seq._moves) {
      if (A.t < m.t0) continue;
      if (!m.from) m.from = m.f.pos.clone();
      const k = U.ease[m.ease] ? U.ease[m.ease](Math.min(1, (A.t - m.t0) / Math.max(0.001, m.t1 - m.t0))) : Math.min(1, (A.t - m.t0) / (m.t1 - m.t0));
      const to = val(m.to, seq); if (to) m.f.pos.copy(m.from).lerp(to, k);
    }
    for (const h of seq._hits) if (!h.done && A.t >= h.t) { h.done = true; applyHit(A, h, false); }
    // camera
    let shot = null; for (const s of seq._shots) if (A.t >= s.t0 && A.t <= s.t1) shot = s;
    if (!shot && seq._shots.length) { for (const s of seq._shots) if (A.t > s.t1) shot = s; }
    if (shot && EW.cam) {
      const sp = shot.spec, raw = Math.min(1, (A.t - shot.t0) / Math.max(0.001, shot.t1 - shot.t0));
      const k = (U.ease[sp.ease || 'inOutCubic'] || U.ease.inOutCubic)(raw);
      const P = sp.pos, L = sp.look;
      if (Array.isArray(P)) _p.copy(val(P[0], seq)).lerp(val(P[1] || P[0], seq), k); else _p.copy(val(P, seq));
      if (Array.isArray(L)) _l.copy(val(L[0], seq)).lerp(val(L[1] || L[0], seq), k); else _l.copy(val(L, seq));
      const fov = Array.isArray(sp.fov) ? sp.fov[0] + (sp.fov[1] - sp.fov[0]) * k : (sp.fov || 45);
      const roll = Array.isArray(sp.roll) ? sp.roll[0] + (sp.roll[1] - sp.roll[0]) * k : (sp.roll || 0);
      EW.cam.setShot(_p, _l, fov, roll);
      if (sp.dof && EW.settings.get('gfx.dof')) { const fp = val(sp.dof.focus, seq) || _l; CB.post('dof', { enabled: true, focusDistance: _p.distanceTo(fp), focusRange: sp.dof.range || 4, maxBlur: sp.dof.blur || 1 }); }
    }
    if (A.t >= seq.duration) {
      for (const h of seq._hits) if (!h.done) { h.done = true; applyHit(A, h, true); }
      end(A, true);
    }
    return true;
  };

  /** Generic scripted sequence (intros, victories): play(fnBuilder(seq), { user, target, skippable }) */
  R.play = function (builder, opts = {}) {
    const CB = C(); const user = opts.user, target = opts.target || opts.user;
    const seq = makeSeq(user, target); seq._scale = 1;
    try { builder(seq); } catch (e) { console.error('[cine] builder', e); return; }
    const participants = opts.lock || [user];
    for (const x of participants) lock(x, true);
    if (EW.cam) EW.cam.beginCine();
    R.active = { kind: 'seq', f: user, target: opts.hitTarget || null, t: 0, seq, participants, skippable: opts.skippable !== false, ult: {} };
  };
  R.running = () => !!R.active;
  R.abort = function () { const A = R.active; if (!A) return; if (A.seq) cleanupTracked(A.seq); for (const x of A.participants) lock(x, false); if (EW.cam) EW.cam.cinematic(false); R.active = null; };
})();
