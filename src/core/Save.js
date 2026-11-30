// Progressi del giocatore: crediti, potenziamenti, schema colori, missioni completate. Versionato.
const KEY = 'ironprotocol.save';
const VERSION = 1;

export const UPGRADES = {
  repulsor: { name: 'Repulsori', desc: 'Danno dei colpi repulsori +20% per livello' },
  armor: { name: 'Corazza in lega', desc: 'Integrità massima +25 per livello' },
  reactor: { name: 'Reattore ARC', desc: 'Energia massima +20 e ricarica più rapida' },
  cooling: { name: 'Raffreddamento', desc: 'I propulsori si raffreddano più in fretta' },
  missiles: { name: 'Micro-missili', desc: '+2 missili per salva e ricarica più rapida' },
  beam: { name: 'Uniraggio', desc: 'Danno del raggio +25% e ricarica più breve' },
};
export const MAX_LEVEL = 5;
export const upgradeCost = (level) => Math.round((600 * Math.pow(level + 1, 1.45)) / 50) * 50;

function fresh() {
  return {
    version: VERSION,
    credits: 0,
    scheme: 'classic',
    upgrades: { repulsor: 0, armor: 0, reactor: 0, cooling: 0, missiles: 0, beam: 0 },
    missions: {},
  };
}

function migrate(d) {
  const base = fresh();
  if (!d || typeof d !== 'object') return base;
  return { ...base, ...d, version: VERSION, upgrades: { ...base.upgrades, ...(d.upgrades || {}) }, missions: { ...(d.missions || {}) } };
}

class SaveData {
  constructor() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { raw = null; }
    this.data = migrate(raw);
    this.listeners = new Set();
  }
  persist() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* ignora */ }
    for (const fn of this.listeners) fn(this.data);
  }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  addCredits(n) { this.data.credits = Math.max(0, Math.round(this.data.credits + n)); this.persist(); }
  buy(key) {
    const lvl = this.data.upgrades[key];
    if (lvl >= MAX_LEVEL) return false;
    const cost = upgradeCost(lvl);
    if (this.data.credits < cost) return false;
    this.data.credits -= cost;
    this.data.upgrades[key] = lvl + 1;
    this.persist();
    return true;
  }
  setScheme(id) { this.data.scheme = id; this.persist(); }
  missionDone(id) { return !!this.data.missions[id]?.done; }
  completeMission(id, timeSec) {
    const prev = this.data.missions[id];
    const best = prev?.best ? Math.min(prev.best, timeSec) : timeSec;
    this.data.missions[id] = { done: true, best };
    this.persist();
  }
  get stats() {
    const u = this.data.upgrades;
    return {
      repulsorDmg: 16 * (1 + 0.2 * u.repulsor),
      maxHp: 100 + 25 * u.armor,
      maxEnergy: 100 + 20 * u.reactor,
      energyRegen: 12 + 3 * u.reactor,
      coolRate: 20 + 6 * u.cooling,
      missileCap: 4 + 2 * u.missiles,
      missileRegen: 3.2 - 0.35 * u.missiles,
      beamDps: 260 * (1 + 0.25 * u.beam),
      beamCooldown: 9 - u.beam,
    };
  }
}
export const save = new SaveData();
