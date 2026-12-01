/* ELEMENTAL WARS — engine (EW.engine)
   Owner: core. Renderer, scene, main camera, render loop, quality settings (shadows, resolution, dynamic resolution). */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};

  const E = EW.engine = {
    renderer: null, scene: null, camera: null, ready: false,
    fps: 60, frameMs: 16.7, dynScale: 1, time: 0,
    _frameFns: [],
  };

  E.init = function (container) {
    const S = EW.settings;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !S.lowEnd, powerPreference: 'high-performance', stencil: false });
    } catch (e) {
      const d = document.createElement('div'); d.className = 'ew-boot-error';
      d.textContent = 'Impossibile avviare WebGL su questo dispositivo/browser. Elemental Wars richiede WebGL.';
      document.body.appendChild(d); throw e;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, S.lowEnd ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = S.get('gfx.shadows') !== 'off';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);
    renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); if (EW.ui && EW.ui.toast) EW.ui.toast('Contesto grafico perso: ricarica la pagina.', 6); });

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xe9b994, 90, 430);
    const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1400);
    camera.position.set(0, 30, 80);
    Object.assign(E, { renderer, scene, camera, canvas: renderer.domElement });

    window.addEventListener('resize', E.resize);
    S.on((k, v) => E.applySetting(k, v));
    E.ready = true;
    return E;
  };

  E.resize = function () {
    const w = window.innerWidth, h = window.innerHeight;
    E.renderer.setSize(w, h);
    E.camera.aspect = w / h; E.camera.updateProjectionMatrix();
    if (EW.post && EW.post.setSize) EW.post.setSize(w, h);
    E.applyResolution();
  };

  /** resolution scale = setting × dynamic scale; handled by post when enabled, else by renderer pixel ratio */
  E.applyResolution = function () {
    const S = EW.settings;
    const scale = Math.max(0.4, S.get('gfx.resolution') * E.dynScale);
    const base = Math.min(window.devicePixelRatio || 1, S.lowEnd ? 1.5 : 2);
    const postOn = EW.post && EW.post.info && EW.post.info.enabled;
    if (postOn) { E.renderer.setPixelRatio(base); if (EW.post.setQuality) EW.post.setQuality({ resolutionScale: scale }); }
    else E.renderer.setPixelRatio(base * scale);
  };

  const SHADOW_SIZE = { low: 1024, high: 2048, ultra: 4096 };
  E.applyShadows = function () {
    const q = EW.settings.get('gfx.shadows');
    const on = q !== 'off';
    const sun = EW.world && EW.world.sun;
    if (E.renderer.shadowMap.enabled !== on) {
      E.renderer.shadowMap.enabled = on;
      E.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
    }
    if (sun && on) {
      const n = SHADOW_SIZE[q] || 2048;
      if (sun.shadow.mapSize.x !== n) { sun.shadow.mapSize.set(n, n); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
      E.renderer.shadowMap.type = q === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    }
  };

  E.applySetting = function (k) {
    if (k === 'gfx.shadows') E.applyShadows();
    if (k === 'gfx.resolution' || k === 'gfx.post' || k === 'gfx.dynamicRes') { if (k === 'gfx.dynamicRes') E.dynScale = 1; setTimeout(E.applyResolution, 0); }
  };

  /** Register a per-frame callback fn(realDt). Order = registration order. */
  E.onFrame = function (fn) { E._frameFns.push(fn); };

  let last = 0, accMs = 0, accN = 0, slowFor = 0, fastFor = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (!last) last = now;
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.1) dt = 0.1; // tab switch / hitch
    if (dt <= 0) return;
    E.time += dt;
    E.frameMs = E.frameMs * 0.92 + dt * 1000 * 0.08;
    accMs += dt * 1000; accN++;
    if (accMs >= 1000) {
      E.fps = Math.round(accN * 1000 / accMs);
      dynamicResolution(accMs / accN);
      accMs = 0; accN = 0;
      if (EW.ui && EW.ui.fps) EW.ui.fps(EW.settings.get('gfx.showFps') ? E.fps : null);
    }
    for (const fn of E._frameFns) {
      try { fn(dt); } catch (e) { console.error('[engine] frame callback error', e); }
    }
  }

  function dynamicResolution(avgMs) {
    if (!EW.settings.get('gfx.dynamicRes')) return;
    if (avgMs > 21) { slowFor++; fastFor = 0; } else if (avgMs < 13.5) { fastFor++; slowFor = 0; } else { slowFor = 0; fastFor = 0; }
    if (slowFor >= 2 && E.dynScale > 0.6) { E.dynScale = Math.max(0.6, E.dynScale - 0.1); slowFor = 0; E.applyResolution(); }
    if (fastFor >= 4 && E.dynScale < 1) { E.dynScale = Math.min(1, E.dynScale + 0.05); fastFor = 0; E.applyResolution(); }
  }

  E.start = function () { requestAnimationFrame(loop); };

  /** Render the frame (post-processing when available). */
  E.render = function (realDt) {
    if (EW.post && EW.post.render && EW.post.info && EW.post.info.enabled) EW.post.render(realDt);
    else E.renderer.render(E.scene, E.camera);
  };
})();
