// Controller delle schermate (stack), navigazione da tastiera/controller con focus sempre valido,
// lista missioni, personalizzazione, impostazioni, pausa e risultati.
import { settings } from '../core/Settings.js';
import { save, UPGRADES, MAX_LEVEL, upgradeCost } from '../core/Save.js';
import { audio } from '../core/Audio.js';
import { SCHEMES } from '../armor/ArmorModel.js';
import { MISSIONS } from '../game/Missions.js';
import { voice } from '../core/Voice.js';

const $ = (id) => document.getElementById(id);

export class Menu {
  constructor(app) {
    this.app = app;
    this.stack = [];
    this.focusIdx = 0;
    this.navCd = 0;
    this._bind();
    this._bindSettings();
    save.onChange(() => this.refreshCredits());
    voice.onVoices(() => { if (this.current === 'settings') this._fillVoices(); });
    $('voice-test').addEventListener('click', () => voice.speak('Buonasera. Sono Aura, l\'intelligenza artificiale della tua armatura. Tutti i sistemi sono operativi.', { interrupt: true }));
    this.refreshCredits();
  }

  get current() { return this.stack[this.stack.length - 1] || null; }

  show(id, replace = false) {
    if (replace) this.stack = [];
    this.stack.push(id);
    this._render();
  }
  back() {
    const cur = this.current;
    if (cur === 'main' || cur === 'boot' || cur === 'result') return;
    if (cur === 'pause') { this.app.resume(); return; }
    this.stack.pop();
    audio.play('ui');
    this._render();
  }
  hideAll() { this.stack = []; this._render(); }

  _render() {
    const cur = this.current;
    for (const s of document.querySelectorAll('#ui .screen')) s.classList.toggle('hidden', s.id !== 'scr-' + cur);
    // A.U.R.A. commenta la prima visita di ogni sezione.
    this._visited ||= new Set();
    const aCat = { missions: 'menuMissions', custom: 'menuCustom', free: 'menuFree' }[cur];
    if (aCat && !this._visited.has(cur)) { this._visited.add(cur); this.app.auraMenu?.(aCat, cur === 'custom' ? 'sarcastic' : 'warm'); }
    if (cur === 'missions') this._buildMissions();
    if (cur === 'custom') { this._buildSchemes(); this._buildUpgrades(); this._buildStats(); }
    if (cur === 'settings') this._syncSettings();
    this.app.onScreen?.(cur);
    this.focusIdx = 0;
    this._focus();
  }

  _navItems() {
    const scr = this.current && $('scr-' + this.current);
    if (!scr) return [];
    return [...scr.querySelectorAll('[data-nav]')].filter((e) => e.offsetParent !== null && !e.disabled);
  }
  _focus() {
    const items = this._navItems();
    document.querySelectorAll('.focus').forEach((e) => e.classList.remove('focus'));
    if (!items.length) return;
    this.focusIdx = Math.max(0, Math.min(this.focusIdx, items.length - 1));
    const el = items[this.focusIdx];
    el.classList.add('focus');
    if (this.app.input.lastDevice === 'pad') el.scrollIntoView?.({ block: 'nearest' });
  }

  // Navigazione: frecce/D-pad/stick per spostarsi, Invio/A per confermare, Esc/B per tornare indietro.
  update(dt, input) {
    if (!this.current || this.current === 'boot') return;
    this.navCd -= dt;
    const items = this._navItems();
    const pad = input.gamepad;
    const ay = pad ? input.padAxis(1) : 0, ax = pad ? input.padAxis(0) : 0;
    let dy = 0, dx = 0;
    if (input.keyPressed('ArrowDown') || input.padPressed.has(13)) dy = 1;
    if (input.keyPressed('ArrowUp') || input.padPressed.has(12)) dy = -1;
    if (input.keyPressed('ArrowRight') || input.padPressed.has(15)) dx = 1;
    if (input.keyPressed('ArrowLeft') || input.padPressed.has(14)) dx = -1;
    if (this.navCd <= 0 && Math.abs(ay) > 0.6) { dy = Math.sign(ay); this.navCd = 0.22; }
    if (this.navCd <= 0 && Math.abs(ax) > 0.6) { dx = Math.sign(ax); this.navCd = 0.18; }
    const el = items[this.focusIdx];
    if (dy && items.length) { this.focusIdx = (this.focusIdx + dy + items.length) % items.length; this._focus(); audio.play('ui'); }
    if (dx && el) {
      if (el.type === 'range') { const st = Number(el.step) || 0.05; el.value = Math.min(Number(el.max), Math.max(Number(el.min), Number(el.value) + dx * st)); el.dispatchEvent(new Event('input', { bubbles: true })); }
      else if (el.tagName === 'SELECT') { el.selectedIndex = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + dx)); el.dispatchEvent(new Event('change', { bubbles: true })); }
      else { this.focusIdx = (this.focusIdx + dx + items.length) % items.length; this._focus(); }
      audio.play('ui');
    }
    const confirm = input.keyPressed('Enter') || input.padPressed.has(0);
    if (confirm && el) {
      if (el.type === 'checkbox') { el.checked = !el.checked; el.dispatchEvent(new Event('change', { bubbles: true })); }
      else if (el.tagName === 'BUTTON') el.click();
    }
    if (input.keyPressed('Escape', 'Backspace') || input.padPressed.has(1)) this.back();
  }

  _bind() {
    document.addEventListener('mouseover', (e) => {
      const t = e.target.closest?.('[data-nav]');
      if (!t) return;
      const items = this._navItems();
      const i = items.indexOf(t);
      if (i >= 0 && i !== this.focusIdx) { this.focusIdx = i; this._focus(); audio.play('ui'); }
    });
    document.addEventListener('click', (e) => {
      const b = e.target.closest?.('button');
      if (!b) return;
      if (b.hasAttribute('data-back')) { this.back(); return; }
      audio.play('uiSelect');
    });
    for (const b of document.querySelectorAll('.main-nav [data-action]')) {
      b.addEventListener('click', () => {
        const a = b.dataset.action;
        if (a === 'play') this.show('missions');
        if (a === 'freeroam') this.show('free');
        if (a === 'custom') this.show('custom');
        if (a === 'settings') this.show('settings');
      });
    }
    $('fr-start').addEventListener('click', () => this.app.startGame({
      mode: 'free', time: Number($('fr-time').value), weather: $('fr-weather').value,
      enemies: $('fr-enemies').value === 'on', cycle: $('fr-cycle').value === 'on',
    }));
    for (const t of document.querySelectorAll('.tab')) {
      t.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
        for (const k of ['colors', 'upgrades', 'diag']) $('tab-' + k).classList.toggle('hidden', k !== t.dataset.tab);
        this._focus();
      });
    }
    $('diag-face').addEventListener('click', () => this.app.lab.toggleFace());
    $('diag-thr').addEventListener('click', () => this.app.lab.testThrusters());
    $('diag-pose').addEventListener('click', () => this.app.lab.cyclePose());
    $('diag-pods').addEventListener('click', () => this.app.lab.testPods());
    $('pz-resume').addEventListener('click', () => this.app.resume());
    $('pz-restart').addEventListener('click', () => this.app.restart());
    $('pz-settings').addEventListener('click', () => this.show('settings'));
    $('pz-quit').addEventListener('click', () => this.app.quitToMenu());
    $('pz-time').addEventListener('change', (e) => this.app.game.env.setTime(Number(e.target.value)));
    $('pz-weather').addEventListener('change', (e) => this.app.game.env.setWeather(e.target.value));
    $('res-menu').addEventListener('click', () => this.app.quitToMenu());
    $('res-retry').addEventListener('click', () => this.app.restart());
    $('res-next').addEventListener('click', () => this.app.nextMission());
  }

  refreshCredits() {
    for (const e of document.querySelectorAll('.credits-val')) e.textContent = save.data.credits.toLocaleString('it-IT');
  }

  _missionUnlocked(i) { return i === 0 || save.missionDone(MISSIONS[i - 1].id) || save.missionDone(MISSIONS[i].id); }

  _buildMissions() {
    const list = $('mission-list');
    list.innerHTML = '';
    MISSIONS.forEach((m, i) => {
      const unlocked = this._missionUnlocked(i);
      const done = save.missionDone(m.id);
      const best = save.data.missions[m.id]?.best;
      const b = document.createElement('button');
      b.className = 'mission' + (done ? ' done' : '') + (unlocked ? '' : ' locked');
      b.setAttribute('data-nav', '');
      b.disabled = !unlocked;
      b.innerHTML = `<span class="mtag">${m.tag}</span><span class="mname">${m.name}</span><span class="mdesc">${m.desc}</span>
        <span class="mfoot"><span>${done ? '✔ COMPLETATA' + (best ? ' · ' + fmtTime(best) : '') : unlocked ? 'DISPONIBILE' : '🔒 BLOCCATA'}</span><span>${m.reward.toLocaleString('it-IT')} CR</span></span>`;
      b.addEventListener('click', () => this.app.startGame({ mode: 'mission', missionId: m.id, time: [19, 13, 22.5, 19.1, 18.3][i], weather: ['clear', 'cloudy', 'clear', 'storm', 'cloudy'][i] }));
      list.appendChild(b);
    });
  }

  _buildSchemes() {
    // Scelta del modello: HD (generato con Higgsfield) oppure procedurale (colori personalizzabili).
    const mc = $('model-choice');
    mc.innerHTML = '';
    if (this.app.assets?.hasArmor) {
      const hd = settings.get('armorModel') === 'hd';
      for (const [id, label, sub] of [['hd', 'Armatura HD', 'Modello 3D Higgsfield'], ['procedural', 'Armatura procedurale', 'Colori personalizzabili']]) {
        const b = document.createElement('button');
        b.setAttribute('data-nav', '');
        b.className = (id === 'hd') === hd ? 'active' : '';
        b.innerHTML = `${label}<small>${sub}</small>`;
        b.addEventListener('click', () => { settings.set('armorModel', id); this._buildSchemes(); this._focus(); });
        mc.appendChild(b);
      }
      if (hd) mc.insertAdjacentHTML('beforeend', '<div class="model-note">Il modello HD ha i colori originali: scegli uno schema per passare all\'armatura procedurale.</div>');
    }
    const list = $('scheme-list');
    list.innerHTML = '';
    for (const [id, s] of Object.entries(SCHEMES)) {
      const b = document.createElement('button');
      b.className = 'scheme' + (save.data.scheme === id ? ' active' : '');
      b.setAttribute('data-nav', '');
      const hex = (c) => '#' + c.toString(16).padStart(6, '0');
      b.innerHTML = `<span class="sw"><i style="background:${hex(s.primary)}"></i><i style="background:${hex(s.secondary)}"></i><i style="background:${hex(s.glow)}"></i></span>${s.name}`;
      b.addEventListener('click', () => { save.setScheme(id); this.app.lab.setScheme(id); this.app.auraMenu?.('menuScheme', 'warm'); if (settings.get('armorModel') === 'hd') settings.set('armorModel', 'procedural'); this._buildSchemes(); this._focus(); });
      list.appendChild(b);
    }
  }

  _buildUpgrades() {
    const list = $('upgrade-list');
    list.innerHTML = '';
    for (const [key, u] of Object.entries(UPGRADES)) {
      const lvl = save.data.upgrades[key];
      const max = lvl >= MAX_LEVEL;
      const cost = upgradeCost(lvl);
      const d = document.createElement('div');
      d.className = 'upgrade';
      d.innerHTML = `<div class="uname">${u.name}</div><div class="udesc">${u.desc}</div><div class="pips">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>`;
      const b = document.createElement('button');
      b.setAttribute('data-nav', '');
      b.textContent = max ? 'MASSIMO' : `${cost.toLocaleString('it-IT')} CR`;
      b.disabled = max || save.data.credits < cost;
      b.addEventListener('click', () => {
        if (save.buy(key)) { audio.play('powerup'); this.app.lab.testPods(); this.app.auraMenu?.('menuUpgrade', 'proud'); }
        this._buildUpgrades(); this._buildStats(); this._focus();
      });
      d.appendChild(b);
      list.appendChild(d);
    }
  }

  _buildStats() {
    const s = save.stats;
    $('stats-box').innerHTML = [
      ['Danno repulsori', s.repulsorDmg.toFixed(1)], ['Integrità massima', s.maxHp], ['Energia massima', s.maxEnergy],
      ['Ricarica energia', `${s.energyRegen}/s`], ['Raffreddamento', `${s.coolRate}/s`], ['Missili per salva', s.missileCap],
      ['Danno uniraggio', `${Math.round(s.beamDps)}/s`], ['Ricarica uniraggio', `${s.beamCooldown} s`],
    ].map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('');
  }

  _bindSettings() {
    for (const el of document.querySelectorAll('[data-set]')) {
      const key = el.dataset.set;
      const ev = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
        settings.set(key, v);
        this._syncOutputs();
      });
    }
  }
  _fillVoices() {
    const sel = $('voice-select');
    const cur = settings.get('voiceName');
    const it = voice.italian();
    const list = it.length ? it : voice.voices;
    sel.innerHTML = '<option value="">Automatica (italiano)</option>' + list.map((v) => `<option value="${v.name.replace(/"/g, '&quot;')}">${v.name} · ${v.lang}</option>`).join('');
    sel.value = list.some((v) => v.name === cur) ? cur : '';
    const auto = voice.pick();
    $('voice-info').textContent = !voice.supported ? 'Sintesi vocale non supportata da questo browser: restano i sottotitoli.'
      : !it.length ? 'Nessuna voce italiana trovata: installa la lingua italiana nella sintesi vocale del sistema (Chrome ed Edge ne includono una online).'
      : `Voce automatica: ${auto ? auto.name : '—'}`;
  }

  _syncSettings() {
    this._fillVoices();
    for (const el of document.querySelectorAll('[data-set]')) {
      const v = settings.get(el.dataset.set);
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
    }
    this._syncOutputs();
  }
  _syncOutputs() {
    for (const o of document.querySelectorAll('[data-out]')) {
      const k = o.dataset.out, v = settings.get(k);
      o.textContent = k === 'voiceVol' ? `${Math.round(v * 100)}%` : k === 'fov' ? `${v}°` : ['renderScale', 'sensitivity'].includes(k) ? `${Number(v).toFixed(2)}×` : `${Math.round(v * 100)}%`;
    }
    const [w, h] = this.app.renderSys.internalResolution();
    $('res-info').textContent = `Risoluzione interna: ${w} × ${h}`;
  }

  showResult(win, r) {
    $('res-title').textContent = win ? 'MISSIONE COMPLETATA' : 'MISSIONE FALLITA';
    $('res-title').style.color = win ? '' : '#ff6b6b';
    const rows = win
      ? [['Missione', r.def.name], ['Tempo', fmtTime(r.time)], ['Nemici abbattuti', r.kills], ['Precisione', `${r.accuracy}%`], ['Danni subiti', r.damage],
        ['Ricompensa', `${r.reward} CR`], ['Bonus abbattimenti', `${r.earned} CR`], ['Bonus tempo', `${r.timeBonus} CR`], ['Totale', `${r.total.toLocaleString('it-IT')} CR`]]
      : [['Missione', r.def.name], ['Causa', r.reason], ['Tempo', fmtTime(r.time)], ['Nemici abbattuti', r.kills]];
    $('res-body').innerHTML = rows.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('');
    const idx = MISSIONS.findIndex((m) => m.id === r.def.id);
    $('res-next').classList.toggle('hidden', !win || idx >= MISSIONS.length - 1);
    $('res-retry').textContent = win ? 'RIGIOCA' : 'RIPROVA';
    this.show('result', true);
  }
}

function fmtTime(s) {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return `${m}:${String(ss).padStart(2, '0')}`;
}
