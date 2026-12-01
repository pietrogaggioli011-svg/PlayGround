/* ELEMENTAL WARS — boot & main loop
   Owner: core. Initializes every module in order with graceful fallbacks when an optional module is missing,
   then drives the per-frame pipeline: input → simulation (match / exploration / preview / cinematics) →
   visuals (fighters, VFX, world ambience) → camera → audio → post-processed render. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};

  // ------------------------------------------------------------------ fallbacks for optional modules
  function ensureStubs() {
    const noop = () => {};
    const handle = { stop: noop, dispose: noop, set: noop, setPos: noop };
    if (!EW.vfx) {
      console.warn('[main] EW.vfx missing — visual effects disabled');
      EW.vfx = new Proxy({ init: noop, update: noop, clear: noop, setQuality: noop }, { get: (t, k) => (k in t ? t[k] : () => (k === 'projectile' ? { object: new THREE.Object3D(), dispose: noop } : handle)) });
    }
    if (!EW.audio) {
      console.warn('[main] EW.audio missing — audio disabled');
      const music = { play: noop, setIntensity: noop, stinger: noop };
      EW.audio = new Proxy({ music }, { get: (t, k) => (k in t ? t[k] : (k === 'loop' ? () => handle : noop)) });
    }
    if (!EW.post) console.warn('[main] EW.post missing — rendering without post-processing');
  }

  function boot() {
    const S = EW.settings;
    if (!window.THREE) { const d = document.createElement('div'); d.className = 'ew-boot-error'; d.textContent = 'Impossibile caricare il motore 3D (Three.js). Controlla la connessione e ricarica.'; document.body.appendChild(d); return; }
    ensureStubs();
    const E = EW.engine.init(document.getElementById('game'));
    if (EW.ui && EW.ui.init) { try { EW.ui.init(); } catch (e) { console.error('[main] ui.init', e); } }
    const loading = (p, t) => { if (EW.ui && EW.ui.loading) { try { EW.ui.loading(p, t); } catch (e) { /* */ } } };
    loading(0.1, 'Costruzione della valle…');
    // defer heavy steps so the loading screen can paint
    const steps = [
      () => { EW.world.build(E.scene, E.renderer); E.applyShadows(); },
      () => { loading(0.45, 'Accensione degli elementi…'); if (EW.post && EW.post.init) { try { EW.post.init(E.renderer, E.scene, E.camera); if (EW.post.setSun) EW.post.setSun(EW.world.sunDir); EW.post.setSize(window.innerWidth, window.innerHeight); } catch (e) { console.error('[main] post.init failed — disabling post', e); EW.post = null; } } },
      () => { if (EW.vfx && EW.vfx.init) { try { EW.vfx.init(E.scene, E.camera, E.renderer); } catch (e) { console.error('[main] vfx.init', e); } } EW.cam.init(E.camera); E.applyResolution(); },
      () => { loading(0.7, 'Risveglio dei guerrieri…'); warmUp(); },
      () => {
        loading(1, 'Pronto');
        E.onFrame(frame);
        E.start();
        if (EW.ui && EW.ui.loadingDone) { try { EW.ui.loadingDone(); } catch (e) { /* */ } }
        if (EW.modes && EW.modes.boot) { try { EW.modes.boot(); } catch (e) { console.error('[main] modes.boot', e); fallbackStart(); } }
        else fallbackStart();
        setTimeout(() => { if (EW.portraits) EW.portraits.generate(); }, 400);
        EW.ready = true; EW.events.emit('ready', {});
      },
    ];
    let i = 0;
    const next = () => { try { steps[i++](); } catch (e) { console.error('[main] boot step', i, e); } if (i < steps.length) setTimeout(next, 30); };
    next();
    // first gesture → audio
    const unlock = () => { if (EW.audio && EW.audio.init) { try { EW.audio.init(); } catch (e) { /* */ } } };
    window.addEventListener('pointerdown', unlock, { once: false });
    window.addEventListener('keydown', unlock, { once: false });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (EW.match && EW.match.running && !EW.match.paused && EW.match.phase === 'fight') EW.events.emit('menu', { action: 'pause', player: 0, device: 'system' }); } });
    void S;
  }

  /** compile shaders of a sample fighter early to avoid a hitch on the first match */
  function warmUp() {
    try {
      const f = EW.combat.createFighter(EW.roster.ids[0], { team: 0 });
      f.pos.set(0, -50, 0); f.rig.root.position.copy(f.pos);
      EW.engine.renderer.compile(EW.engine.scene, EW.engine.camera);
      EW.combat.removeFighter(f);
    } catch (e) { console.warn('[main] warm-up skipped', e); }
  }

  /** if the UI/flow module is missing, start a CPU demo so the game is still visible */
  function fallbackStart() { if (EW.preview) EW.preview.menu(); }

  const _focus = new THREE.Vector3();
  function frame(dt) {
    const E = EW.engine, CB = EW.combat;
    EW.input.poll(dt);
    let simDt = 0;
    const cineBefore = EW.cine && EW.cine.active;
    if (EW.match && EW.match.running) EW.match.update(dt);
    else if (EW.explore && EW.explore.running) EW.explore.update(dt);
    else if (EW.preview && EW.preview.running) EW.preview.update(dt);
    const paused = (EW.match && EW.match.paused) || (EW.explore && EW.explore.paused);
    simDt = paused ? 0 : (cineBefore || (EW.cine && EW.cine.active)) ? dt : (CB.freezeT > 0 ? dt * 0.15 : dt * CB.timeScale);
    CB.frame(dt, simDt);
    if (EW.vfx && EW.vfx.update) { try { EW.vfx.update(simDt); } catch (e) { if (!frame._vfxErr) { frame._vfxErr = true; console.error('[main] vfx.update', e); } } }
    // focus point for the world ambience & shadows
    const fs = CB.fighters;
    if (fs.length) { _focus.set(0, 0, 0); let n = 0; for (const f of fs) { if (f.dormant) continue; _focus.add(f.pos); n++; } if (n) _focus.multiplyScalar(1 / n); else _focus.copy(EW.cam.look); }
    else _focus.copy(EW.cam.look);
    if (EW.explore && EW.explore.running && EW.explore.player) _focus.copy(EW.explore.player.pos);
    EW.world.update(simDt || dt * 0.2, E.time, E.camera, _focus);
    EW.cam.update(dt);
    if (EW.audio) { try { EW.audio.setListener(E.camera); EW.audio.update(dt); } catch (e) { /* */ } }
    E.render(dt);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
