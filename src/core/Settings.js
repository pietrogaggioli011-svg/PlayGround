// Impostazioni utente persistenti (qualità grafica, sensibilità, volumi).
import { EventBus, Events } from './EventBus.js';
import { QUALITY } from './Constants.js';

const KEY = 'aoc-settings-v1';
const DEFAULTS = { hero: 'ironman', quality: 'medium', sensitivity: 1, invertY: false, shake: 1, master: 0.8, music: 0.42, sfx: 0.9 };

function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}

export const Settings = {
  values: load(),
  get(key) { return this.values[key]; },
  set(key, value) {
    this.values[key] = value;
    try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch { /* storage non disponibile */ }
    EventBus.emit(Events.SETTINGS_CHANGED, { key, value });
  },
  quality() { return QUALITY[this.values.quality] || QUALITY.medium; },
};
