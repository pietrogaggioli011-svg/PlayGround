// Input unificato: tastiera + mouse (pointer lock) + gamepad standard.
// Le azioni sono lette come stato (held) o fronte di salita (pressed) per frame.
import { settings } from './Settings.js';

const DEADZONE = 0.16;
const dz = (v) => (Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE));

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressedKeys = new Set();
    this.mouseButtons = new Set();
    this.pressedMouse = new Set();
    this.releasedMouse = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.locked = false;
    this.wantLock = false;
    this.gamepad = null;
    this.padPrev = [];
    this.padPressed = new Set();
    this.lastDevice = 'kbm';

    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
        if (e.code !== 'Escape') return;
      }
      if (!this.keys.has(e.code)) this.pressedKeys.add(e.code);
      this.keys.add(e.code);
      this.lastDevice = 'kbm';
      if (this.wantLock && ['Space', 'Tab', 'ControlLeft', 'KeyF'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseButtons.clear(); });

    canvas.addEventListener('mousedown', (e) => {
      if (this.wantLock && !this.locked) { this.requestLock(); return; }
      this.mouseButtons.add(e.button);
      this.pressedMouse.add(e.button);
      this.lastDevice = 'kbm';
    });
    addEventListener('mouseup', (e) => {
      if (this.mouseButtons.has(e.button)) this.releasedMouse.add(e.button);
      this.mouseButtons.delete(e.button);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (this.locked) { this.mouseDX += e.movementX; this.mouseDY += e.movementY; }
    });
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) this.mouseButtons.clear();
      this.onLockChange?.(this.locked);
    });
    addEventListener('gamepadconnected', () => { this.lastDevice = 'pad'; });
  }

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock?.({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock(); } catch { /* ignora */ } });
    } catch { /* ignora */ }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    this.gamepad = null;
    for (const p of pads) if (p && p.connected && p.mapping === 'standard') { this.gamepad = p; break; }
    if (!this.gamepad) for (const p of pads) if (p && p.connected) { this.gamepad = p; break; }
    this.padPressed.clear();
    if (this.gamepad) {
      const b = this.gamepad.buttons;
      for (let i = 0; i < b.length; i++) {
        const down = b[i].pressed || b[i].value > 0.5;
        if (down && !this.padPrev[i]) { this.padPressed.add(i); this.lastDevice = 'pad'; }
        this.padPrev[i] = down;
      }
      const a = this.gamepad.axes;
      if (a.some((v) => Math.abs(v) > 0.4)) this.lastDevice = 'pad';
    }
  }

  padBtn(i) { const b = this.gamepad?.buttons[i]; return !!b && (b.pressed || b.value > 0.5); }
  padVal(i) { return this.gamepad?.buttons[i]?.value ?? 0; }
  padAxis(i) { return dz(this.gamepad?.axes[i] ?? 0); }
  key(...codes) { return codes.some((c) => this.keys.has(c)); }
  keyPressed(...codes) { return codes.some((c) => this.pressedKeys.has(c)); }

  // Stato delle azioni di gioco per questo frame.
  get actions() {
    const k = (...c) => (this.key(...c) ? 1 : 0);
    const inv = settings.get('invertY') ? -1 : 1;
    const sens = settings.get('sensitivity');
    return {
      forward: Math.max(-1, Math.min(1, k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - this.padAxis(1))),
      right: Math.max(-1, Math.min(1, k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.padAxis(0))),
      up: Math.max(-1, Math.min(1, k('Space') - k('ControlLeft', 'ControlRight', 'KeyC') + (this.padBtn(0) ? 1 : 0) - (this.padBtn(1) ? 1 : 0))),
      boost: this.key('ShiftLeft', 'ShiftRight') || this.padBtn(4) || this.padBtn(10),
      brake: this.key('KeyX') || this.padBtn(5),
      fire: this.mouseButtons.has(0) || this.padVal(7) > 0.35,
      missile: this.mouseButtons.has(2) || this.padVal(6) > 0.35,
      beam: this.keyPressed('KeyF') || this.padPressed.has(3),
      camera: this.keyPressed('KeyV') || this.padPressed.has(11),
      // Schivata a tonneau: Q/E, oppure X del controller nella direzione dello stick.
      dodge: this.keyPressed('KeyQ') ? -1 : this.keyPressed('KeyE') ? 1 : this.padPressed.has(2) ? (this.padAxis(0) < -0.2 ? -1 : 1) : 0,
      takeoff: this.keyPressed('Space') || this.padPressed.has(0),
      lookX: this.mouseDX * 0.0022 * sens,
      lookY: this.mouseDY * 0.0022 * sens * inv,
      padLookX: this.padAxis(2) * sens,
      padLookY: this.padAxis(3) * sens * inv,
    };
  }

  pausePressed() { return this.keyPressed('Escape', 'KeyP') || this.padPressed.has(9); }

  vibrate(strong, weak, ms) {
    if (!settings.get('vibration')) return;
    const act = this.gamepad?.vibrationActuator;
    if (act?.playEffect) act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
  }

  endFrame() {
    this.pressedKeys.clear();
    this.pressedMouse.clear();
    this.releasedMouse.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
}
