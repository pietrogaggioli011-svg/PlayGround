/* ELEMENTAL WARS — free exploration mode (EW.explore)
   Owner: core. Port of the original "Arena del Drago" open-world gameplay onto the new combat engine:
   roaming elemental challengers at their original spawn points, the temple boss, Chi orbs, training dummies,
   area banners, minimap, respawns. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const U = EW.util;
  const C = () => EW.combat;

  // original spawn points (legacy/arena-del-drago.html) — type mapped to an elemental fighter
  const SPAWNS = [
    [6, 4], [-8, -5], [3, -9], [-24, 22], [26, -20], [24, 24],
    [-12, -90], [12, -90], [0, -104, 'boss'],
    [88, 22], [112, -26], [96, 5],
    [-60, 34], [-66, -32], [-3, 92], [3, 118], [120, 112], [-96, 106],
  ];
  const START = new THREE.Vector3(0, 0, 132);

  const X = EW.explore = { running: false, paused: false, player: null, enemies: [], score: 0, kos: 0, orbs: 0 };
  let deadT = 0, area = '', mmT = 0, mmBg = null, msgT = 0;

  X.start = function (opts = {}) {
    if (EW.match && EW.match.running) EW.match.quit();
    if (EW.preview && EW.preview.stop) EW.preview.stop();
    const CB = C();
    CB.clear();
    EW.world.setArena(null);
    CB.setArena({ id: 'valley', center: [0, 0, 0], radius: 168 });
    X.onExit = opts.onExit || null;
    X.score = 0; X.kos = 0; X.orbs = 0;
    for (const o of EW.world.orbs) { o.taken = false; o.g.visible = true; }
    // player
    const p = CB.createFighter(opts.charId || 'ignis', { team: 0, slot: 0 });
    p.controller = EW.controllers.human(0);
    CB.resetFighter(p, START, Math.PI, { energy: 100 });
    X.player = p;
    // enemies
    const rnd = U.rng(77);
    const pool = EW.roster.ids.filter(id => id !== p.id);
    X.enemies = SPAWNS.map(([x, z, kind], i) => {
      const boss = kind === 'boss';
      const id = boss ? 'umbra' === p.id ? 'chronos' : 'umbra' : pool[Math.floor(rnd() * pool.length)];
      const f = CB.createFighter(id, { team: 1, slot: 1, boss, scale: boss ? 1.3 : 1, hpMul: boss ? 2.6 : 0.55, powerMul: boss ? 1.25 : 0.7, name: boss ? 'MAESTRO DELL\'OMBRA' : undefined });
      const pos = new THREE.Vector3(x, 0, z); pos.y = EW.world.groundAt(x, z, 50);
      CB.resetFighter(f, pos, rnd() * Math.PI * 2, {});
      f.home.copy(pos); f.respawnT = 0;
      f.controller = EW.controllers.ai(f, { difficulty: boss ? 'hard' : (i % 3 === 0 ? 'normal' : 'easy'), explore: { home: f.home, aggro: boss ? 18 : 13, leash: 40 } });
      return f;
    });
    // dummies as generic hit targets
    CB.targets.length = 0;
    EW.world.dummies.forEach((d, i) => {
      CB.targets.push({ id: i, radius: 0.4, a: new THREE.Vector3(d.pos.x, 0.4, d.pos.z), b: new THREE.Vector3(d.pos.x, 2.2, d.pos.z), get disabled() { return d.disabled; },
        onHit(att, h, pos) {
          d.wobV += 6 + ((h.knock && h.knock[0]) || 3) * 0.5; d.hitYaw = Math.atan2(d.pos.x - att.pos.x, d.pos.z - att.pos.z);
          CB.fx('hit', { pos: pos.clone(), dir: new THREE.Vector3(0, 1, 0), element: att.element, strength: h.strength || 'medium' });
          CB.sfx('hit', { element: att.element, strength: h.strength || 'medium', pos, weapon: 'blunt' });
          X.score += 5; C().shake(0.08);
        } });
    });
    X.running = true; X.paused = false; deadT = 0; area = ''; mmT = 0;
    EW.input.gameplay = true; EW.input.autoAssign(1);
    EW.cam.setExplore(p);
    if (EW.ui && EW.ui.explore) { try { EW.ui.explore.show(); } catch (e) { console.warn(e); } }
    if (EW.ui && EW.ui.touchControls) { try { EW.ui.touchControls('explore'); } catch (e) { /* */ } }
    if (EW.audio) { try { EW.audio.music.play('explore'); EW.audio.setEnvironment({ reverb: 0.2, size: 'open' }); EW.audio.ambient('valley'); } catch (e) { /* */ } }
    mmBg = EW.world.mapBackground ? EW.world.mapBackground(340) : null;
    message('Esplora la valle: raccogli le Sfere del Chi e sfida i guerrieri elementali', 4);
    canvasHooks(true);
  };

  function message(text, dur = 2.5) { if (EW.ui && EW.ui.explore) { try { EW.ui.explore.message(text, dur); } catch (e) { /* */ } } msgT = dur; }

  // pointer lock + mouse attacks
  let hooked = false;
  function onDown(e) {
    if (!X.running || X.paused) return;
    const cv = EW.engine.canvas;
    if (document.pointerLockElement !== cv) { if (e.button === 0 && e.target === cv) { try { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (err) { /* sandbox */ } } return; }
    const p = X.player; if (!p) return;
    if (e.button === 0) p.buf.light = C().K.BUFFER; else if (e.button === 2) p.buf.heavy = C().K.BUFFER;
  }
  function onCtx(e) { if (X.running) e.preventDefault(); }
  function canvasHooks(on) {
    if (on && !hooked) { window.addEventListener('mousedown', onDown); window.addEventListener('contextmenu', onCtx); hooked = true; }
    if (!on && hooked) { window.removeEventListener('mousedown', onDown); window.removeEventListener('contextmenu', onCtx); hooked = false; if (document.pointerLockElement) document.exitPointerLock(); }
  }

  function readIntent(f) {
    if (f === X.player) return f.controller.think(f);
    if (f.dormant) return null;
    return f.controller && f.controller.think ? f.controller.think(f) : null;
  }

  X.update = function (dt) {
    if (!X.running || X.paused) return;
    const CB = C(), p = X.player;
    // targets: enemies target the player when close; player locks the nearest enemy in front
    let best = null, bd = 9;
    for (const e of X.enemies) {
      const d = CB.dist(e, p);
      e.dormant = d > 70 && !e.dead;
      e.rig.root.visible = d < 120 || e.dead;
      if (e.dead) continue;
      const aggro = e.isBoss ? 18 : 13;
      if (!p.dead && d < aggro && Math.abs(e.pos.y - p.pos.y) < 5 && e.pos.distanceTo(e.home) < 42) e.target = p;
      else if (d > 30 || p.dead || e.pos.distanceTo(e.home) > 48) e.target = null;
      if (d < bd && Math.abs(e.pos.y - p.pos.y) < 3) { bd = d; best = e; }
    }
    p.target = best;
    if (EW.cine && EW.cine.active) EW.cine.update(dt);
    else CB.advance(dt, readIntent);
    // respawns
    for (const e of X.enemies) {
      if (!e.dead) continue;
      e.respawnT += dt;
      if (e.respawnT === dt) { X.kos++; X.score += e.isBoss ? 2500 : 150; message(e.isBoss ? 'Hai sconfitto il Maestro dell\'Ombra! Il tempio è tuo.' : `${e.name} al tappeto!`, e.isBoss ? 4 : 1.6); }
      if (e.respawnT > (e.isBoss ? 30 : 14)) { CB.resetFighter(e, e.home, e.yaw, {}); e.respawnT = 0; CB.fx('cast', e.point(0, 1, 0), e.element, 1.5); }
    }
    if (p.dead) {
      deadT += dt;
      if (deadT > 3) { CB.resetFighter(p, START, Math.PI, { energy: 100, keepUlt: true }); deadT = 0; for (const e of X.enemies) e.target = null; message('Rinasci al Viale dei Portali', 2); }
    } else if (CB.tick - p.lastHitT > 300) p.hp = Math.min(p.maxHp, p.hp + dt * 12);
    // orbs
    for (const o of EW.world.orbs) {
      if (o.taken || p.dead) continue;
      if (p.pos.distanceTo(o.g.position) < 1.7) {
        o.taken = true; o.g.visible = false; X.orbs++; X.score += 250;
        p.energy = p.maxEnergy; CB.api.heal(p, p.maxHp * 0.3); CB.addUlt(p, 25);
        CB.fx('explosion', o.g.position, { element: 'time', radius: 1.5, strength: 0.6 }); CB.sfx('ui', 'confirm_big');
        message(X.orbs === EW.world.orbs.length ? 'Tutte le Sfere del Chi raccolte! Sei un vero Maestro.' : `Sfera del Chi ${X.orbs}/${EW.world.orbs.length}`, 2.5);
      }
    }
    // area banner
    const a = EW.world.areaAt(p.pos.x, p.pos.z, p.pos.y);
    if (a !== area) { area = a; if (EW.ui && EW.ui.explore) { try { EW.ui.explore.area(a, EW.world.AREA_SUB[a] || ''); } catch (e) { /* */ } } if (EW.audio && EW.audio.ambient) { try { EW.audio.ambient(a === 'Stagno delle Carpe' ? 'water' : a === 'Foresta di Bambù' ? 'forest' : a === 'Picco del Maestro' ? 'peak' : a === 'Tempio della Montagna' ? 'temple' : 'valley'); } catch (e) { /* */ } } }
    // HUD + minimap
    if (EW.ui && EW.ui.explore) {
      try { EW.ui.explore.update({ hp: p.hp, maxHp: p.maxHp, energy: p.energy, stamina: p.stamina, ult: p.ult, ultReady: p.ult >= 100, score: X.score, kos: X.kos, orbs: X.orbs, orbsTotal: EW.world.orbs.length }); } catch (e) { /* */ }
      mmT -= dt; if (mmT <= 0) { mmT = 0.05; drawMinimap(); }
    }
  };

  function drawMinimap() {
    const cv = EW.ui.explore.minimap; if (!cv || !mmBg) return;
    const g = cv.getContext('2d'), MS = cv.width, WR = 180, w2m = v => (v + WR) / (WR * 2) * MS;
    g.clearRect(0, 0, MS, MS); g.save(); g.beginPath(); g.arc(MS / 2, MS / 2, MS / 2, 0, Math.PI * 2); g.clip(); g.drawImage(mmBg, 0, 0, MS, MS);
    for (const o of EW.world.orbs) if (!o.taken) { g.fillStyle = '#ffd35a'; g.beginPath(); g.arc(w2m(o.g.position.x), w2m(o.g.position.z), 4.5, 0, Math.PI * 2); g.fill(); }
    for (const e of X.enemies) if (!e.dead) { g.fillStyle = e.isBoss ? '#c070ff' : (e.target ? '#ff4030' : EW.roster.hex(e.def.color)); g.beginPath(); g.arc(w2m(e.pos.x), w2m(e.pos.z), e.isBoss ? 7 : 4, 0, Math.PI * 2); g.fill(); }
    const p = X.player, x = w2m(p.pos.x), y = w2m(p.pos.z);
    g.translate(x, y); g.rotate(-p.yaw); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 11); g.lineTo(-7, -7); g.lineTo(0, -3); g.lineTo(7, -7); g.closePath(); g.stroke(); g.fill();
    g.restore();
  }

  X.pause = function () { if (!X.running) return; X.paused = true; C().paused = true; EW.input.gameplay = false; if (document.pointerLockElement) document.exitPointerLock(); };
  X.resume = function () { if (!X.running) return; X.paused = false; C().paused = false; EW.input.gameplay = true; EW.input.clear(); };
  X.stop = function () {
    if (!X.running) return;
    X.running = false; X.paused = false; canvasHooks(false);
    if (EW.cine && EW.cine.active) EW.cine.abort();
    C().clear(); C().setArena(null); X.player = null; X.enemies = [];
    EW.input.gameplay = false;
    for (const o of EW.world.orbs) { o.g.visible = true; }
    if (EW.ui && EW.ui.explore) { try { EW.ui.explore.hide(); } catch (e) { /* */ } }
    if (EW.ui && EW.ui.touchControls) { try { EW.ui.touchControls(null); } catch (e) { /* */ } }
    const cb = X.onExit; X.onExit = null; if (cb) { try { cb({ score: X.score, kos: X.kos, orbs: X.orbs }); } catch (e) { console.error(e); } }
  };
})();
