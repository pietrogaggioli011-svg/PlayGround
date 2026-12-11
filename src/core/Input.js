// Tastiera + mouse con pointer lock. Gli stati "pressed" valgono un solo frame.
const ACTIONS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['Space'],
  down: ['KeyC'],
  dash: ['ShiftLeft', 'ShiftRight'],
  special1: ['KeyQ'],
  special2: ['KeyE'],
  finisher: ['KeyF'],
  guard: ['KeyR'],
  lock: ['Tab', 'KeyT'],
  pause: ['Escape', 'KeyP'],
  sprint: ['KeyV'],
};
const MOUSE = { light: 0, lock: 1, heavy: 2 };
const BLOCKED = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class Input {
  constructor(element) {
    this.element = element;
    this.down = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.mouseDown = new Set();
    this.mousePressed = new Set();
    this.mouseReleased = new Set();
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.locked = false;
    this.enabled = true;
    this.dragLook = false; // fallback senza pointer lock: trascina per guardare

    window.addEventListener('keydown', (e) => {
      if (BLOCKED.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      this.pressed.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      this.released.add(e.code);
    });
    window.addEventListener('blur', () => this.releaseAll());
    element.addEventListener('mousedown', (e) => {
      this.mouseDown.add(e.button);
      this.mousePressed.add(e.button);
      if (!this.locked) this.dragLook = true;
    });
    window.addEventListener('mouseup', (e) => {
      this.mouseDown.delete(e.button);
      this.mouseReleased.add(e.button);
      this.dragLook = false;
    });
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (this.locked || this.dragLook) {
        const mx = e.movementX || 0;
        const my = e.movementY || 0;
        // Chrome con pointer lock a volte genera salti enormi e fasulli: si scartano.
        if (Math.abs(mx) > 280 || Math.abs(my) > 280) return;
        this.dx += mx;
        this.dy += my;
      }
    });
    window.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.element;
      this.onLockChange?.(this.locked);
    });
  }

  requestLock() {
    if (this.locked || !this.element.requestPointerLock) return;
    try {
      const p = this.element.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch { /* il browser può rifiutare: si usa il trascinamento */ }
  }

  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  // Un'azione può avere sia tasti sia un pulsante del mouse (es. aggancio: Tab/T o rotella).
  isDown(action) {
    if (!this.enabled) return false;
    if (action in MOUSE && this.mouseDown.has(MOUSE[action])) return true;
    return !!ACTIONS[action]?.some((c) => this.down.has(c));
  }

  wasPressed(action) {
    if (!this.enabled) return false;
    if (action in MOUSE && this.mousePressed.has(MOUSE[action])) return true;
    return !!ACTIONS[action]?.some((c) => this.pressed.has(c));
  }

  wasReleased(action) {
    if (action in MOUSE && this.mouseReleased.has(MOUSE[action])) return true;
    return !!ACTIONS[action]?.some((c) => this.released.has(c));
  }

  axis(neg, pos) { return (this.isDown(pos) ? 1 : 0) - (this.isDown(neg) ? 1 : 0); }

  consumeLook() {
    const d = { x: this.dx, y: this.dy };
    this.dx = 0;
    this.dy = 0;
    return d;
  }

  releaseAll() {
    for (const c of this.down) this.released.add(c);
    this.down.clear();
    for (const b of this.mouseDown) this.mouseReleased.add(b);
    this.mouseDown.clear();
    this.dragLook = false;
  }

  endFrame() {
    this.pressed.clear();
    this.released.clear();
    this.mousePressed.clear();
    this.mouseReleased.clear();
    this.wheel = 0;
  }
}
