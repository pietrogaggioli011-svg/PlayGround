/* ELEMENTAL WARS — previews (EW.preview) and portraits (EW.portraits)
   Owner: core. Main-menu attract mode (camera fly-over + CPU demo fight in the Dragon Arena), 3D character preview
   on the arena platform for character select, arena preview shots, and portrait rendering for the UI. */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const U = EW.util;
  const C = () => EW.combat;

  const P = EW.preview = { running: false, mode: null, fighters: [null, null], demo: null };

  function clearFighters() {
    const CB = C();
    CB.clear();
    P.fighters = [null, null]; P.demo = null;
  }

  // ---------------------------------------------------------------- main menu attract mode
  P.menu = function () {
    if (EW.match && EW.match.running) return;
    clearFighters();
    P.mode = 'menu'; P.running = true;
    const arena = EW.arenaById('dragon');
    EW.world.setArena(null); C().setArena(arena);
    startDemo(arena);
    EW.cam.setOrbit(new THREE.Vector3(0, 3, 0), 26, 9, 0.07);
  };
  function startDemo(arena) {
    const CB = C();
    const ids = U.shuffle(EW.roster.ids.slice()).slice(0, 2);
    const c = new THREE.Vector3(arena.center[0], arena.center[1], arena.center[2]);
    const fs = ids.map((id, i) => {
      const f = CB.createFighter(id, { team: i, slot: i });
      f.controller = EW.controllers.ai(f, { difficulty: 'hard', demo: true });
      return f;
    });
    fs[0].target = fs[1]; fs[1].target = fs[0];
    CB.resetFighter(fs[0], c.clone().add(new THREE.Vector3(-3, 0, 0)), Math.PI / 2, { energy: 100 });
    CB.resetFighter(fs[1], c.clone().add(new THREE.Vector3(3, 0, 0)), -Math.PI / 2, { energy: 100 });
    for (const f of fs) f.ult = 60;
    P.demo = { fighters: fs, t: 0, koT: 0 };
  }

  // ---------------------------------------------------------------- character select preview
  const PODIUM = { center: new THREE.Vector3(0, 1.2, 4.5), sep: 1.35 };
  P.characters = function (ids, opts = {}) {
    const CB = C();
    if (P.mode !== 'chars') { clearFighters(); P.mode = 'chars'; P.running = true; EW.world.setArena(null); CB.setArena(null); }
    for (let i = 0; i < 2; i++) {
      const id = ids[i] || null, cur = P.fighters[i];
      if (cur && cur.id === id) continue;
      if (cur) { CB.removeFighter(cur); P.fighters[i] = null; }
      if (!id) continue;
      const f = CB.createFighter(id, { team: i, slot: i });
      const two = ids.filter(Boolean).length > 1;
      const x = two ? (i === 0 ? -PODIUM.sep : PODIUM.sep) : 0;
      const pos = PODIUM.center.clone().add(new THREE.Vector3(x, 0, 0));
      CB.resetFighter(f, pos, two ? (i === 0 ? 0.35 : -0.35) : 0, {});
      CB.setState(f, 'intro');
      CB.api.animPlay(f, 'intro', { fade: 0.1 });
      CB.fx('cast', f.point(0, 1.1, 0.3), f.element, 1.2);
      CB.fx('shockwave', f.pos, { element: f.element, radius: 2.2, dur: 0.5 });
      CB.sfx('voice', f.def.voice, 'intro', { pos: f.pos });
      CB.sfx('element', f.element, 'cast', { pos: f.pos });
      f.previewT = 0;
      P.fighters[i] = f;
    }
    // re-layout when the number of shown fighters changes
    const shown = P.fighters.filter(Boolean);
    shown.forEach(f => { const two = shown.length > 1; const x = two ? (f === P.fighters[0] ? -PODIUM.sep : PODIUM.sep) : 0; f.pos.set(PODIUM.center.x + x, PODIUM.center.y, PODIUM.center.z); f.yaw = two ? (f === P.fighters[0] ? 0.35 : -0.35) : 0; });
    const focus = opts.focus;
    let look, pos;
    if (focus != null && P.fighters[focus] && shown.length > 1) { const f = P.fighters[focus]; look = f.point(0, 1.15, 0); pos = f.point(0, 1.55, 3.6); }
    else { look = PODIUM.center.clone().add(new THREE.Vector3(0, 1.1, 0)); pos = PODIUM.center.clone().add(new THREE.Vector3(0, 1.6, shown.length > 1 ? 5.6 : 4.2)); }
    EW.cam.setStatic(pos, look, 40, 0.9);
  };

  // ---------------------------------------------------------------- arena preview
  P.arena = function (id) {
    const a = EW.arenaById(id);
    if (P.mode === 'menu') clearFighters();
    P.mode = 'arena'; P.running = true;
    EW.world.setArena(a.id);
    const pv = a.preview;
    EW.cam.setStatic(new THREE.Vector3(pv.pos[0], pv.pos[1], pv.pos[2]), new THREE.Vector3(pv.look[0], pv.look[1], pv.look[2]), 50, 1.4);
    if (EW.audio && EW.audio.ambient) { try { EW.audio.ambient(a.ambient); } catch (e) { /* */ } }
  };

  P.stop = function () { if (!P.running) return; clearFighters(); P.running = false; P.mode = null; };

  P.update = function (dt) {
    if (!P.running) return;
    const CB = C();
    if (P.mode === 'menu' && P.demo) {
      CB.advance(dt, f => f.controller ? f.controller.think(f) : null);
      const d = P.demo; d.t += dt;
      for (const f of d.fighters) { f.energy = Math.max(f.energy, 40); if (d.t > 6) f.ult = Math.min(100, f.ult + dt * 4); }
      if (EW.cine && EW.cine.active) EW.cine.update(dt);
      if (d.fighters.some(f => f.dead)) { d.koT += dt; if (d.koT > 3.5) { clearFighters(); startDemo(EW.arenaById('dragon')); } }
      // orbit follows the action
      const mid = d.fighters[0].pos.clone().add(d.fighters[1].pos).multiplyScalar(0.5);
      EW.cam.orbit.center.lerp(mid.setY(mid.y + 1.2), 1 - Math.exp(-dt * 1.5));
    } else {
      for (const f of P.fighters) {
        if (!f) continue;
        f.previewT += dt;
        if (f.previewT > 3.2 && f.state === 'intro') { CB.setState(f, 'idle'); try { f.anim.stop(0.4); } catch (e) { /* */ } }
        CB.animOnly(f, dt);
      }
    }
  };

  // ---------------------------------------------------------------- portraits
  const portraits = {};
  EW.portraits = {
    get: id => portraits[id] || null,
    all: () => Object.assign({}, portraits),
    /** Render all portraits progressively (one per frame). */
    generate(onDone) {
      const ids = EW.roster.ids.slice();
      const r = EW.engine.renderer, W = 256, Hh = 256;
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xfff2e0, 0x30243a, 1.2));
      const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(1.5, 2.5, 3); scene.add(key);
      const rim = new THREE.DirectionalLight(0xffffff, 3.2); rim.position.set(-2, 2, -2.5); scene.add(rim);
      const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
      const rt = new THREE.WebGLRenderTarget(W, Hh, { type: THREE.UnsignedByteType, samples: r.capabilities.isWebGL2 ? 4 : 0 });
      const buf = new Uint8Array(W * Hh * 4);
      const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = Hh;
      const ctx = canvas.getContext('2d'); const img = ctx.createImageData(W, Hh);
      const aces = x => { x *= 1.05 / 0.6; const a = x * (x + 0.0245786) - 0.000090537, b = x * (0.983729 * x + 0.4329510) + 0.238081; return Math.max(0, a / b); };
      const enc = x => { x = Math.min(1, Math.max(0, x)); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)); };
      let i = 0;
      function step() {
        if (i >= ids.length) { rt.dispose(); EW.events.emit('portraits:ready', {}); if (onDone) onDone(); return; }
        const id = ids[i++];
        try {
          const rig = EW.rig && EW.rig.build ? EW.rig.build(id, { outlines: false }) : null;
          if (rig) {
            let anim = null; try { anim = EW.anim && EW.anim.create(rig, { style: id }); if (anim) { anim.play('intro', { fade: 0 }); for (let k = 0; k < 60; k++) anim.update(1 / 60); } } catch (e) { /* idle pose */ }
            rig.root.rotation.y = 0.32; scene.add(rig.root); rig.root.updateMatrixWorld(true);
            const head = new THREE.Vector3(); rig.joints.head.getWorldPosition(head);
            const def = EW.roster.get(id); rim.color.setHex(EW.ELEMENTS[def.element].glow);
            cam.position.set(head.x + 0.35, head.y + 0.02, head.z + 1.55); cam.lookAt(head.x, head.y - 0.12, head.z); cam.updateProjectionMatrix();
            const prevTarget = r.getRenderTarget(), prevTM = r.toneMapping;
            r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam);
            r.readRenderTargetPixels(rt, 0, 0, W, Hh, buf);
            r.setRenderTarget(prevTarget); r.toneMapping = prevTM; r.setClearColor(0x000000, 1);
            for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
              const s = ((Hh - 1 - y) * W + x) * 4, d = (y * W + x) * 4;
              img.data[d] = enc(aces(buf[s] / 255)); img.data[d + 1] = enc(aces(buf[s + 1] / 255)); img.data[d + 2] = enc(aces(buf[s + 2] / 255)); img.data[d + 3] = buf[s + 3];
            }
            ctx.putImageData(img, 0, 0);
            portraits[id] = canvas.toDataURL('image/png');
            scene.remove(rig.root); rig.dispose();
          }
        } catch (e) { console.warn('[portraits] failed for', id, e); }
        requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    },
  };
})();
