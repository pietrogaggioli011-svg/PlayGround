/* ELEMENTAL WARS — settings (EW.settings)
   Owner: core. Schema-driven so the UI can render the settings screen generically.
   Modules read EW.settings.get(key) at init and subscribe with EW.settings.on((key, value) => ...). */
(function () {
  'use strict';
  const EW = window.EW = window.EW || {};
  const isTouch = matchMedia('(pointer:coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
  const lowEnd = isTouch || (navigator.hardwareConcurrency || 8) <= 4;

  const Q4 = [['low', 'Bassa'], ['medium', 'Media'], ['high', 'Alta'], ['ultra', 'Ultra']];
  const schema = [
    // ---- Audio
    { key: 'audio.master', section: 'audio', label: 'Volume generale', type: 'slider', min: 0, max: 1, step: 0.05, def: 0.8 },
    { key: 'audio.music', section: 'audio', label: 'Musica', type: 'slider', min: 0, max: 1, step: 0.05, def: 0.55 },
    { key: 'audio.sfx', section: 'audio', label: 'Effetti sonori', type: 'slider', min: 0, max: 1, step: 0.05, def: 0.9 },
    { key: 'audio.voice', section: 'audio', label: 'Voci', type: 'slider', min: 0, max: 1, step: 0.05, def: 0.8 },
    { key: 'audio.ambient', section: 'audio', label: 'Ambiente', type: 'slider', min: 0, max: 1, step: 0.05, def: 0.5 },
    { key: 'audio.announcer', section: 'audio', label: 'Annunciatore vocale', type: 'toggle', def: true },
    // ---- Graphics
    { key: 'gfx.preset', section: 'graphics', label: 'Preset qualità', type: 'select', options: Q4, def: lowEnd ? 'medium' : 'high' },
    { key: 'gfx.resolution', section: 'graphics', label: 'Scala risoluzione', type: 'slider', min: 0.5, max: 1, step: 0.05, def: 1 },
    { key: 'gfx.dynamicRes', section: 'graphics', label: 'Risoluzione dinamica (FPS stabili)', type: 'toggle', def: true },
    { key: 'gfx.shadows', section: 'graphics', label: 'Ombre', type: 'select', options: [['off', 'Disattivate'], ['low', 'Basse'], ['high', 'Alte'], ['ultra', 'Ultra']], def: lowEnd ? 'low' : 'high' },
    { key: 'gfx.vfx', section: 'graphics', label: 'Qualità effetti visivi', type: 'select', options: Q4, def: lowEnd ? 'medium' : 'high' },
    { key: 'gfx.particles', section: 'graphics', label: 'Densità particelle', type: 'slider', min: 0.25, max: 1.5, step: 0.05, def: lowEnd ? 0.6 : 1 },
    { key: 'gfx.post', section: 'graphics', label: 'Post-processing', type: 'toggle', def: true },
    { key: 'gfx.bloom', section: 'graphics', label: 'Bloom', type: 'toggle', def: true },
    { key: 'gfx.motionBlur', section: 'graphics', label: 'Motion blur', type: 'toggle', def: !lowEnd },
    { key: 'gfx.dof', section: 'graphics', label: 'Profondità di campo (cinematiche)', type: 'toggle', def: !lowEnd },
    { key: 'gfx.chromatic', section: 'graphics', label: 'Aberrazione cromatica', type: 'toggle', def: true },
    { key: 'gfx.godrays', section: 'graphics', label: 'Luce volumetrica e lens flare', type: 'toggle', def: !lowEnd },
    { key: 'gfx.outlines', section: 'graphics', label: 'Contorni dei personaggi', type: 'toggle', def: true },
    { key: 'gfx.details', section: 'graphics', label: 'Dettagli ambiente (pubblico, petali)', type: 'toggle', def: true },
    { key: 'gfx.shake', section: 'graphics', label: 'Intensità scossa telecamera', type: 'slider', min: 0, max: 1.5, step: 0.1, def: 1 },
    { key: 'gfx.showFps', section: 'graphics', label: 'Mostra FPS', type: 'toggle', def: false },
    // ---- Gameplay
    { key: 'game.difficulty', section: 'gameplay', label: 'Difficoltà CPU predefinita', type: 'select', options: [['easy', 'Facile'], ['normal', 'Normale'], ['hard', 'Difficile'], ['expert', 'Esperto']], def: 'normal' },
    { key: 'game.rounds', section: 'gameplay', label: 'Round per incontro', type: 'select', options: [[1, '1 round'], [3, 'Al meglio di 3'], [5, 'Al meglio di 5']], def: 3 },
    { key: 'game.timer', section: 'gameplay', label: 'Tempo per round', type: 'select', options: [[60, '60 secondi'], [99, '99 secondi'], [0, 'Infinito']], def: 99 },
    { key: 'game.damageNumbers', section: 'gameplay', label: 'Numeri del danno', type: 'toggle', def: true },
    { key: 'game.cinematicUltimates', section: 'gameplay', label: 'Ultimate cinematografiche', type: 'toggle', def: true },
    { key: 'game.vibration', section: 'gameplay', label: 'Vibrazione gamepad', type: 'toggle', def: true },
    { key: 'game.intros', section: 'gameplay', label: 'Presentazione dei combattenti', type: 'toggle', def: true },
  ];

  const PRESETS = {
    low: { 'gfx.resolution': 0.7, 'gfx.shadows': 'off', 'gfx.vfx': 'low', 'gfx.particles': 0.45, 'gfx.post': false, 'gfx.bloom': false, 'gfx.motionBlur': false, 'gfx.dof': false, 'gfx.chromatic': false, 'gfx.godrays': false, 'gfx.outlines': false, 'gfx.details': false },
    medium: { 'gfx.resolution': 0.85, 'gfx.shadows': 'low', 'gfx.vfx': 'medium', 'gfx.particles': 0.7, 'gfx.post': true, 'gfx.bloom': true, 'gfx.motionBlur': false, 'gfx.dof': false, 'gfx.chromatic': true, 'gfx.godrays': false, 'gfx.outlines': true, 'gfx.details': true },
    high: { 'gfx.resolution': 1, 'gfx.shadows': 'high', 'gfx.vfx': 'high', 'gfx.particles': 1, 'gfx.post': true, 'gfx.bloom': true, 'gfx.motionBlur': true, 'gfx.dof': true, 'gfx.chromatic': true, 'gfx.godrays': true, 'gfx.outlines': true, 'gfx.details': true },
    ultra: { 'gfx.resolution': 1, 'gfx.shadows': 'ultra', 'gfx.vfx': 'ultra', 'gfx.particles': 1.35, 'gfx.post': true, 'gfx.bloom': true, 'gfx.motionBlur': true, 'gfx.dof': true, 'gfx.chromatic': true, 'gfx.godrays': true, 'gfx.outlines': true, 'gfx.details': true },
  };

  const STORE_KEY = 'ew.settings.v1';
  const values = {};
  for (const s of schema) values[s.key] = s.def;
  const stored = EW.util.storage.get(STORE_KEY, null);
  if (stored && typeof stored === 'object') for (const k in stored) if (k in values) values[k] = stored[k];

  const listeners = new Set();
  const settings = {
    schema, PRESETS, values, isTouch, lowEnd,
    get(k) { return values[k]; },
    /** set(key, value, {save=true, silent=false}) — applying a preset also sets its keys */
    set(k, v, opts = {}) {
      if (!(k in values)) { console.warn('[settings] unknown key', k); return; }
      values[k] = v;
      if (k === 'gfx.preset' && PRESETS[v]) for (const pk in PRESETS[v]) { values[pk] = PRESETS[v][pk]; if (!opts.silent) settings._emit(pk, values[pk]); }
      if (!opts.silent) settings._emit(k, v);
      if (opts.save !== false) settings.save();
    },
    reset() { for (const s of schema) { values[s.key] = s.def; settings._emit(s.key, s.def); } settings.save(); },
    save() { EW.util.storage.set(STORE_KEY, values); },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    _emit(k, v) { for (const fn of Array.from(listeners)) { try { fn(k, v); } catch (e) { console.error('[settings] listener error', e); } } EW.events.emit('settings:change', { key: k, value: v }); },
    section(name) { return schema.filter(s => s.section === name); },
  };
  EW.settings = settings;
})();
