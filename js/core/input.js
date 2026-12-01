/* ELEMENTAL WARS — input (EW.input)
   Owner: core. Keyboard (2 layouts), gamepads (standard mapping), touch (state written by the UI).
   Produces per-slot camera-relative input; combat converts it to a world-space intent.
   Menu navigation events: EW.events.emit('menu', { action, player, device }). */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};

  const ACTIONS = ['light', 'heavy', 'special1', 'special2', 'defensive', 'grab', 'dodge', 'dash', 'jump', 'ultimate', 'block', 'pause'];

  // keyboard layouts: code → action. Movement codes handled separately.
  const KB = [
    { // P1
      move: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] },
      keys: { KeyJ: 'light', KeyK: 'heavy', KeyL: 'special1', KeyI: 'special2', KeyO: 'defensive', KeyU: 'grab', KeyQ: 'dodge',
        KeyE: 'block', ShiftLeft: 'dash', Space: 'jump', KeyF: 'ultimate' },
    },
    { // P2
      move: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] },
      keys: { Numpad1: 'light', Comma: 'light', Numpad2: 'heavy', Period: 'heavy', Numpad3: 'special1', Slash: 'special1',
        Numpad6: 'special2', Semicolon: 'special2', Numpad4: 'defensive', BracketLeft: 'defensive', Numpad5: 'grab', Quote: 'grab',
        Numpad0: 'jump', BracketRight: 'jump', Enter: 'block', NumpadEnter: 'block', NumpadDecimal: 'dodge', Backslash: 'dodge',
        ShiftRight: 'dash', NumpadAdd: 'ultimate', Equal: 'ultimate' },
    },
  ];
  // gamepad standard mapping
  const PAD = { 0: 'jump', 2: 'light', 3: 'heavy', 1: 'special1', 7: 'special2', 6: 'defensive', 5: 'block', 4: 'dodge', 10: 'dash', 11: 'ultimate', 9: 'pause' };

  const held = new Set();               // keyboard codes held
  const slots = [0, 1].map(() => ({ pressed: {}, padPrev: {}, padHeld: {}, padMove: { x: 0, y: 0 }, touchPrev: {} }));
  const I = EW.input = {
    ACTIONS,
    touch: { moveX: 0, moveY: 0, buttons: {} },
    gameplay: false,                     // true while a match/exploration is running and not paused (set by match/explore)
    assign: { kbd: [0, 1], pad: [0, 1], touch: 0 },   // kbd layout i → slot assign.kbd[i]; pad index i → slot assign.pad[i]
    lastDevice: 'keyboard',
    mouse: { dx: 0, dy: 0, locked: false, buttons: 0, wheel: 0 },
  };

  function slotOfKbd(layout) { return I.assign.kbd[layout]; }
  function press(slot, action) { if (slot == null || slot < 0) return; slots[slot].pressed[action] = true; }

  function menuEvent(action, player, device) { EW.events.emit('menu', { action, player, device }); }

  // ---------------------------------------------------------------- keyboard
  const MENU_KEYS = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Enter: 'confirm', NumpadEnter: 'confirm', Space: 'confirm', KeyJ: 'confirm', Backspace: 'back', KeyK: 'back', KeyQ: 'tabPrev', KeyE: 'tabNext',
  };
  window.addEventListener('keydown', e => {
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Slash', 'Quote', 'Backspace'].includes(code)) e.preventDefault();
    I.lastDevice = 'keyboard';
    if (EW.audio && EW.audio.init) { try { EW.audio.init(); } catch (err) { /* ignore */ } }
    if (e.repeat) return;
    held.add(code);
    // pause / back
    if (code === 'Escape' || code === 'KeyP') { menuEvent(I.gameplay ? 'pause' : (code === 'Escape' ? 'back' : 'pause'), 0, 'keyboard'); }
    else if (!I.gameplay && MENU_KEYS[code]) menuEvent(MENU_KEYS[code], 0, 'keyboard');
    else if (I.gameplay) {
      if (code === 'KeyR') EW.events.emit('input:reset', { player: 0 });
      if (code === 'Tab') EW.events.emit('input:lock', { player: 0 });
    }
    for (let l = 0; l < 2; l++) { const a = KB[l].keys[code]; if (a) press(slotOfKbd(l), a); }
  });
  window.addEventListener('keyup', e => { held.delete(e.code); });
  window.addEventListener('blur', () => { held.clear(); });

  // ---------------------------------------------------------------- mouse (exploration camera + attacks)
  window.addEventListener('mousemove', e => { if (I.mouse.locked || I.mouse.buttons) { I.mouse.dx += e.movementX || 0; I.mouse.dy += e.movementY || 0; } });
  window.addEventListener('mousedown', e => { I.mouse.buttons |= (1 << e.button); if (EW.audio && EW.audio.init) { try { EW.audio.init(); } catch (err) { /* ignore */ } } });
  window.addEventListener('mouseup', e => { I.mouse.buttons &= ~(1 << e.button); });
  window.addEventListener('wheel', e => { I.mouse.wheel += e.deltaY; }, { passive: true });
  document.addEventListener('pointerlockchange', () => { I.mouse.locked = !!document.pointerLockElement; });
  window.addEventListener('touchstart', () => { I.lastDevice = 'touch'; if (EW.audio && EW.audio.init) { try { EW.audio.init(); } catch (err) { /* ignore */ } } }, { passive: true });

  // ---------------------------------------------------------------- gamepads (polled every frame)
  const padMenuPrev = {};
  let padRepeat = {};
  function pollPads(realDt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let s = 0; s < 2; s++) { slots[s].padMove.x = 0; slots[s].padMove.y = 0; slots[s].padHeld = {}; }
    for (let i = 0; i < (pads ? pads.length : 0); i++) {
      const p = pads[i]; if (!p || !p.connected) continue;
      const slot = I.assign.pad[i]; if (slot == null || slot < 0 || slot > 1) continue;
      const S = slots[slot];
      let x = p.axes[0] || 0, y = p.axes[1] || 0;
      if (p.buttons[14] && p.buttons[14].pressed) x = -1; if (p.buttons[15] && p.buttons[15].pressed) x = 1;
      if (p.buttons[12] && p.buttons[12].pressed) y = -1; if (p.buttons[13] && p.buttons[13].pressed) y = 1;
      const m = Math.hypot(x, y);
      if (m > 0.22) { S.padMove.x = x; S.padMove.y = -y; I.lastDevice = 'gamepad'; }
      const prev = S.padPrev; const now = {};
      p.buttons.forEach((b, bi) => { now[bi] = b.pressed || b.value > 0.5; });
      for (const bi in PAD) {
        const a = PAD[bi];
        if (now[bi]) S.padHeld[a] = true;
        if (now[bi] && !prev[bi]) { press(slot, a); I.lastDevice = 'gamepad'; if (a === 'pause' && I.gameplay) menuEvent('pause', slot, 'gamepad'); }
      }
      if (now[6] && now[7] && !(prev[6] && prev[7])) press(slot, 'ultimate');   // LT+RT
      S.padPrev = now;
      // menu navigation from pads
      if (!I.gameplay) {
        const key = 'p' + i; const pm = padMenuPrev[key] || {};
        const dir = Math.abs(x) > Math.abs(y) ? (x > .5 ? 'right' : x < -.5 ? 'left' : null) : (y > .5 ? 'down' : y < -.5 ? 'up' : null);
        padRepeat[key] = padRepeat[key] || 0;
        if (dir) { if (pm.dir !== dir || (padRepeat[key] -= realDt) <= 0) { menuEvent(dir, slot, 'gamepad'); padRepeat[key] = pm.dir === dir ? 0.12 : 0.35; } }
        const edge = bi => now[bi] && !(pm.b && pm.b[bi]);
        if (edge(0)) menuEvent('confirm', slot, 'gamepad');
        if (edge(1)) menuEvent('back', slot, 'gamepad');
        if (edge(9)) menuEvent('confirm', slot, 'gamepad');
        if (edge(4)) menuEvent('tabPrev', slot, 'gamepad');
        if (edge(5)) menuEvent('tabNext', slot, 'gamepad');
        padMenuPrev[key] = { dir, b: now };
      } else padMenuPrev['p' + i] = { dir: null, b: now };
      if (I.gameplay && now[8] && !(prev[8])) EW.events.emit('input:reset', { player: slot });
    }
  }

  // ---------------------------------------------------------------- touch (UI writes EW.input.touch)
  function pollTouch() {
    const t = I.touch, slot = I.assign.touch; if (slot == null) return;
    const S = slots[slot], prev = S.touchPrev, b = t.buttons || {};
    for (const a of ACTIONS) { if (b[a] && !prev[a]) press(slot, a); }
    S.touchPrev = Object.assign({}, b);
  }

  /** Called once per frame by the main loop (before simulation ticks). */
  I.poll = function (realDt) { pollPads(realDt); pollTouch(); };

  /**
   * read(slot) → raw camera-relative input since the last read:
   * { x (right), y (forward), run, block, pressed: {action: true} }. Pressed flags are consumed.
   */
  const OUT = [0, 1].map(() => ({ x: 0, y: 0, run: false, block: false, pressed: {} }));
  I.read = function (slot) {
    const o = OUT[slot], S = slots[slot];
    let x = 0, y = 0;
    for (let l = 0; l < 2; l++) {
      if (slotOfKbd(l) !== slot) continue;
      const mv = KB[l].move;
      if (mv.right.some(c => held.has(c))) x += 1; if (mv.left.some(c => held.has(c))) x -= 1;
      if (mv.up.some(c => held.has(c))) y += 1; if (mv.down.some(c => held.has(c))) y -= 1;
    }
    x += S.padMove.x; y += S.padMove.y;
    if (I.assign.touch === slot) { x += I.touch.moveX || 0; y += I.touch.moveY || 0; }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    o.x = x; o.y = y;
    const heldAction = a => {
      for (let l = 0; l < 2; l++) { if (slotOfKbd(l) !== slot) continue; for (const c in KB[l].keys) if (KB[l].keys[c] === a && held.has(c)) return true; }
      if (S.padHeld[a]) return true;
      if (I.assign.touch === slot && I.touch.buttons && I.touch.buttons[a]) return true;
      return false;
    };
    o.block = heldAction('block');
    o.run = heldAction('dash') || (S.padMove.x * S.padMove.x + S.padMove.y * S.padMove.y > 0.92 && I.lastDevice === 'gamepad' && false);
    const p = o.pressed; for (const k in p) delete p[k];
    Object.assign(p, S.pressed);
    // grab = block + light
    if (p.light && o.block) { p.grab = true; delete p.light; }
    for (const k in S.pressed) delete S.pressed[k];
    return o;
  };
  I.clear = function () { for (const s of slots) for (const k in s.pressed) delete s.pressed[k]; };
  /** any action pressed this frame by a human (used to skip cinematics) — does not consume */
  I.anyPressed = function (slot) { const p = slots[slot].pressed; return !!(p.light || p.heavy || p.special1 || p.special2 || p.jump || p.ultimate || p.pause); };

  /** Auto-assign devices for N human players. With 2 humans and a single gamepad, P2 gets the pad. */
  I.autoAssign = function (humans) {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(p => p && p.connected) : [];
    if (humans >= 2 && pads.length === 1) I.assign = { kbd: [0, 1], pad: [1, 0], touch: 0 };
    else I.assign = { kbd: [0, 1], pad: [0, 1], touch: 0 };
  };

  I.vibrate = function (slot, strength = 0.5, ms = 120) {
    if (!EW.settings.get('game.vibration')) return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < (pads ? pads.length : 0); i++) {
      const p = pads[i]; if (!p || I.assign.pad[i] !== slot) continue;
      try { if (p.vibrationActuator && p.vibrationActuator.playEffect) p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }); } catch (e) { /* unsupported */ }
    }
  };

  I.describe = function () {
    return [
      { action: 'move', label: 'Movimento', p1: 'W A S D', p2: 'Frecce', pad: 'Levetta sinistra / Croce' },
      { action: 'light', label: 'Attacco leggero', p1: 'J', p2: 'Num1 / ,', pad: 'X' },
      { action: 'heavy', label: 'Attacco pesante', p1: 'K', p2: 'Num2 / .', pad: 'Y' },
      { action: 'special1', label: 'Speciale 1', p1: 'L', p2: 'Num3 / /', pad: 'B' },
      { action: 'special2', label: 'Speciale 2', p1: 'I', p2: 'Num6 / ;', pad: 'RT' },
      { action: 'defensive', label: 'Abilità difensiva', p1: 'O', p2: 'Num4 / [', pad: 'LT' },
      { action: 'block', label: 'Parata (tieni) · parata perfetta (al momento giusto)', p1: 'E', p2: 'Invio', pad: 'RB' },
      { action: 'dodge', label: 'Schivata (+ direzione)', p1: 'Q', p2: 'Num. / \\', pad: 'LB' },
      { action: 'dash', label: 'Scatto (tieni per correre)', p1: 'Shift sinistro', p2: 'Shift destro', pad: 'L3' },
      { action: 'jump', label: 'Salto / doppio salto', p1: 'Spazio', p2: 'Num0 / ]', pad: 'A' },
      { action: 'grab', label: 'Presa', p1: 'U oppure E + J', p2: 'Num5 / \'', pad: 'RB + X' },
      { action: 'ultimate', label: 'Ultimate (barra piena)', p1: 'F', p2: 'Num+ / =', pad: 'R3 oppure LT + RT' },
      { action: 'counter', label: 'Contrattacco: attacca subito dopo una parata perfetta', p1: 'E poi J/K', p2: 'Invio poi 1/2', pad: 'RB poi X/Y' },
      { action: 'pause', label: 'Pausa', p1: 'Esc / P', p2: '—', pad: 'Start' },
      { action: 'reset', label: 'Reset posizioni (allenamento)', p1: 'R', p2: '—', pad: 'Select' },
    ];
  };
})();
