// Impostazioni persistenti (localStorage protetto da try/catch: funziona anche senza storage).
const KEY = 'ironprotocol.settings.v1';

export const DEFAULTS = {
  quality: 'high',
  resolution: 'auto',
  renderScale: 1,
  fov: 72,
  showFps: false,
  sensitivity: 1,
  invertY: false,
  vibration: true,
  master: 0.8,
  sfx: 0.9,
  music: 0.45,
  shake: 1,
  reduceFlash: false,
  dynamicRes: true,
  armorModel: 'hd',
  voice: true,
  voiceVol: 0.9,
  voiceName: '',
};

export const QUALITY = {
  low: { shadows: false, shadowSize: 1024, bloom: false, msaa: 0, pixelCap: 1, traffic: 90, clouds: 1, lamps: 0.4, particles: 0.5 },
  medium: { shadows: true, shadowSize: 1024, bloom: true, msaa: 0, pixelCap: 1, traffic: 160, clouds: 1, lamps: 0.6, particles: 0.7 },
  high: { shadows: true, shadowSize: 2048, bloom: true, msaa: 2, pixelCap: 1.5, traffic: 260, clouds: 2, lamps: 1, particles: 1 },
  ultra: { shadows: true, shadowSize: 4096, bloom: true, msaa: 4, pixelCap: 3, traffic: 380, clouds: 2, lamps: 1, particles: 1 },
};

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}

class Settings {
  constructor() {
    this.data = { ...DEFAULTS, ...load() };
    if (!QUALITY[this.data.quality]) this.data.quality = DEFAULTS.quality;
    this.listeners = new Set();
  }
  get(k) { return this.data[k]; }
  get q() { return QUALITY[this.data.quality]; }
  set(k, v) {
    if (this.data[k] === v) return;
    this.data[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* storage non disponibile */ }
    for (const fn of this.listeners) fn(k, v);
  }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
}
export const settings = new Settings();
