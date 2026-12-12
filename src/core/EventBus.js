// Pub/sub singleton: i moduli comunicano solo tramite eventi "dominio:azione".
class EventBusImpl {
  constructor() { this.listeners = new Map(); }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.off(event, fn);
  }

  once(event, fn) {
    const off = this.on(event, (...args) => { off(); fn(...args); });
    return off;
  }

  off(event, fn) { this.listeners.get(event)?.delete(fn); }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch (err) { console.error(`[EventBus] ${event}`, err); }
    }
  }

  clear() { this.listeners.clear(); }
}

export const EventBus = new EventBusImpl();

export const Events = {
  GAME_START: 'game:start',
  GAME_MENU: 'game:menu',
  GAME_PAUSE: 'game:pause',
  GAME_RESUME: 'game:resume',
  GAME_OVER: 'game:over',
  GAME_VICTORY: 'game:victory',
  HERO_SPAWN: 'hero:spawn',
  HERO_DAMAGED: 'hero:damaged',
  HERO_DIED: 'hero:died',
  HERO_LANDED: 'hero:landed',
  HERO_TAKEOFF: 'hero:takeoff',
  HERO_DASH: 'hero:dash',
  HERO_PERFECT_DODGE: 'hero:perfectDodge',
  HERO_ABILITY: 'hero:ability',
  HERO_PARRY: 'hero:parry',
  HERO_BLOCK: 'hero:block',
  HIT: 'combat:hit',
  ENEMY_SPAWNED: 'enemy:spawned',
  ENEMY_KILLED: 'enemy:killed',
  COMBO_CHANGED: 'combo:changed',
  WAVE_START: 'wave:start',
  WAVE_CLEARED: 'wave:cleared',
  PROP_DESTROYED: 'prop:destroyed',
  EXPLOSION: 'world:explosion',
  CAMERA_SHAKE: 'camera:shake',
  CAMERA_ZOOM: 'camera:zoom',
  TIME_SLOW: 'time:slow',
  HITSTOP: 'time:hitstop',
  SETTINGS_CHANGED: 'settings:changed',
  UI_TOAST: 'ui:toast',
  UI_OBJECTIVE: 'ui:objective',
  UI_WAYPOINT: 'ui:waypoint',
  BOSS_INTRO: 'boss:intro',
  BOSS_TITLE: 'boss:title',
  BOSS_BAR: 'boss:bar',
  BOSS_PHASE: 'boss:phase',
  BOSS_DEFEATED: 'boss:defeated',
  STYLE_RANK: 'style:rank',
};
