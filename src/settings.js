// Impostazioni del giocatore: qualità grafica, controlli e audio.
// Salvate in localStorage; applicate al renderer, alla camera e all'audio.

const KEY = 'fulgor_settings';

export const QUALITY = {
  bassa: { pr: 0.75, shadows: false, shadowSize: 1024, bloom: false, msaa: 0, hint: 'Niente ombre né bagliore: per portatili e GPU integrate.' },
  media: { pr: 1.0, shadows: true, shadowSize: 1024, bloom: true, msaa: 0, hint: 'Ombre e bagliore a risoluzione standard.' },
  alta: { pr: 1.25, shadows: true, shadowSize: 2048, bloom: true, msaa: 4, hint: 'Ombre nitide e antialiasing: consigliata.' },
  ultra: { pr: 2.0, shadows: true, shadowSize: 4096, bloom: true, msaa: 4, hint: 'Risoluzione piena su schermi ad alta densità.' },
};

const DEFAULTS = { quality: 'alta', dynamic: true, sens: 1, fov: 70, invertY: false, volume: 0.8, fps: false };

export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { s = {}; }
  const out = { ...DEFAULTS, ...s };
  if (!QUALITY[out.quality]) out.quality = DEFAULTS.quality;
  return out;
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* modalità privata */ }
}

/**
 * Risoluzione dinamica: abbassa la scala dei pixel se i frame superano il budget
 * e la rialza quando c'è margine. Cambi rari (riallocare i buffer costa).
 */
export class DynamicResolution {
  constructor(apply) {
    this.apply = apply;      // (scala) => void
    this.scale = 1;
    this.enabled = true;
    this.acc = 0;
    this.n = 0;
    this.cool = 2;
    this.good = 0;
  }

  reset() { this.scale = 1; this.acc = 0; this.n = 0; this.cool = 2; this.good = 0; this.apply(1); }

  sample(frameMs, dt) {
    if (!this.enabled) return;
    this.acc += frameMs;
    this.n++;
    this.cool -= dt;
    if (this.cool > 0 || this.n < 30) return;
    const avg = this.acc / this.n;
    this.acc = 0; this.n = 0;
    let next = this.scale;
    if (avg > 21) { next = Math.max(0.55, this.scale - (avg > 30 ? 0.15 : 0.08)); this.good = 0; }
    else if (avg < 17.5) { if (++this.good >= 3) { next = Math.min(1, this.scale + 0.05); this.good = 0; } }
    else this.good = 0;
    this.cool = 1;
    if (Math.abs(next - this.scale) > 1e-3) {
      this.scale = next;
      this.cool = 2.5;
      this.apply(next);
    }
  }
}
