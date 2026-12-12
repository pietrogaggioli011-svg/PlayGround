// Interfaccia: menu iniziale, HUD minimalista, pausa, schermate di vittoria/sconfitta.
import * as THREE from 'three';
import { EventBus, Events } from '../core/EventBus.js';
import { GameState } from '../core/GameState.js';
import { Settings } from '../core/Settings.js';
import { QUALITY, HEROES, HERO_ORDER, COMMON_CONTROLS, COMBAT } from '../core/Constants.js';
import { icon } from './icons.js';

// Colore ed emblema di ogni eroe nella schermata di selezione.
const HERO_LOOK = {
  ironman: { color: '#d03a32', icon: 'unibeam' },
  hulk: { color: '#5aa838', icon: 'smash' },
  thor: { color: '#8fb4ff', icon: 'lightning' },
  captain: { color: '#3d6be0', icon: 'shield' },
};

// Aggiorna un testo solo se cambia: evita di creare nodi nuovi a ogni fotogramma.
const setText = (el, txt) => { if (el.textContent !== txt) el.textContent = txt; };

const controlsHTML = (heroId) => [...(HEROES[heroId]?.controls || []), ...COMMON_CONTROLS].map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('');

function qualityOptions() {
  return Object.entries(QUALITY).map(([k, q]) => `<option value="${k}">${q.label}</option>`).join('');
}

export class UI {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    root.innerHTML = `
      <div id="hud" class="hidden">
        <div class="speedlines"></div>
        <div class="vignette"></div>
        <div class="objective hidden"><span class="tag">OBIETTIVO</span><span class="obj-text"></span></div>
        <div class="top-right"><div class="wave-label"></div><div class="enemy-count"></div><div class="score"></div></div>
        <div class="indicators"></div>
        <div class="ebars"></div>
        <div class="dmg-dir"></div>
        <div class="lock hidden"></div>
        <div class="finisher-prompt hidden">F · FINISHER</div>
        <div class="crosshair"><div class="dot"></div></div>
        <div class="combo"><div class="n">0</div><div class="t">COMBO</div></div>
        <div class="style-rank"><div class="sr-letter">D</div><div class="sr-label"></div><div class="sr-meter"><div class="fill"></div></div></div>
        <div class="waypoint hidden"><div class="wp-icon"></div><div class="wp-dist"></div></div>
        <div class="boss-bar hidden">
          <div class="bb-head"><span class="bb-name"></span><span class="bb-title"></span><span class="bb-state"></span></div>
          <div class="bb-track"><div class="ghost"></div><div class="fill"></div><div class="tick" style="left:66%"></div><div class="tick" style="left:33%"></div></div>
          <div class="bb-phase"></div>
        </div>
        <div class="boss-card"></div>
        <div class="toast"></div>
        <div class="hero-panel">
          <div class="hero-name"></div>
          <div class="bar health"><div class="ghost"></div><div class="fill"></div></div>
          <div class="bar energy"><div class="fill"></div></div>
        </div>
        <div class="abilities"></div>
        <div class="hint"></div>
        <div class="fps hidden"></div>
      </div>
      <div id="screen-title" class="screen">
        <div class="title">
          <div class="kicker">Fan game · Prototipo giocabile</div>
          <h1>AVENGERS</h1>
          <h2>AGE OF CHAOS</h2>
        </div>
        <div class="menu-card interactive">
          <div class="hero-select">${HERO_ORDER.map((id, i) => `<button class="hero-card" data-hero="${id}" style="--hc:${HERO_LOOK[id].color}"><span class="num">${i + 1}</span><div class="emb">${icon(HERO_LOOK[id].icon)}</div><div class="hn">${HEROES[id].name}</div><div class="ht">${HEROES[id].tagline}</div></button>`).join('')}</div>
          <button class="btn" data-action="play">Gioca · Iron Man</button>
          <div class="row">Qualità grafica <select data-setting="quality">${qualityOptions()}</select></div>
          <div class="controls title-controls"></div>
        </div>
        <div class="disclaimer">Fan game non ufficiale e senza scopo di lucro: non affiliato né approvato da Marvel o Disney. Modelli, suoni e musica sono generati via codice.</div>
      </div>
      <div id="screen-pause" class="screen hidden">
        <div class="title"><h2>PAUSA</h2></div>
        <div class="menu-card interactive">
          <button class="btn" data-action="resume">Riprendi</button>
          <div class="row">Qualità grafica <select data-setting="quality">${qualityOptions()}</select></div>
          <div class="row">Sensibilità mouse <input type="range" min="0.3" max="2.5" step="0.05" data-setting="sensitivity"></div>
          <div class="row">Tremolio camera <input type="range" min="0" max="1.5" step="0.05" data-setting="shake"></div>
          <div class="row">Volume generale <input type="range" min="0" max="1" step="0.02" data-setting="master"></div>
          <div class="row">Musica <input type="range" min="0" max="1" step="0.02" data-setting="music"></div>
          <div class="row">Inverti asse Y <input type="checkbox" data-setting="invertY"></div>
          <button class="btn secondary" data-action="restart">Ricomincia</button>
          <button class="btn secondary" data-action="menu">Menu principale</button>
          <div class="controls pause-controls"></div>
        </div>
      </div>
      <div id="screen-end" class="screen hidden">
        <div class="title"><h1 class="end-title"></h1><h2 class="end-sub"></h2></div>
        <div class="menu-card interactive">
          <div class="end-stats"></div>
          <button class="btn" data-action="restart">Gioca ancora</button>
          <button class="btn secondary" data-action="menu">Menu principale</button>
        </div>
      </div>`;

    const $ = (s) => root.querySelector(s);
    this.el = {
      hud: $('#hud'), title: $('#screen-title'), pause: $('#screen-pause'), end: $('#screen-end'),
      heroName: $('.hero-name'), health: $('.bar.health .fill'), ghost: $('.bar.health .ghost'), energy: $('.bar.energy .fill'),
      abilities: $('.abilities'), combo: $('.combo'), comboN: $('.combo .n'), toast: $('.toast'), vignette: $('.vignette'),
      speed: $('.speedlines'), wave: $('.wave-label'), enemies: $('.enemy-count'), score: $('.score'),
      objective: $('.objective'), objText: $('.obj-text'), lock: $('.lock'), finisher: $('.finisher-prompt'),
      indicators: $('.indicators'), ebars: $('.ebars'), dmgDir: $('.dmg-dir'), crosshair: $('.crosshair'), hint: $('.hint'), fps: $('.fps'),
      endTitle: $('.end-title'), endSub: $('.end-sub'), endStats: $('.end-stats'),
      style: $('.style-rank'), styleLetter: $('.sr-letter'), styleLabel: $('.sr-label'), styleMeter: $('.sr-meter .fill'),
      waypoint: $('.waypoint'), wpDist: $('.wp-dist'),
      bossBar: $('.boss-bar'), bossName: $('.bb-name'), bossTitle: $('.bb-title'), bossState: $('.bb-state'), bossPhase: $('.bb-phase'),
      bossFill: $('.bb-track .fill'), bossGhost: $('.bb-track .ghost'), bossCard: $('.boss-card'),
    };
    this.boss = null;
    this.waypoint = null;
    this.styleShown = '';
    this.abilityEls = [];
    this.indicatorEls = [];
    this.ebarEls = [];
    this.dmgDirs = [];
    this.vignetteT = 0;
    this.hitT = 0;
    this.v = new THREE.Vector3();

    root.querySelectorAll('[data-action]').forEach((b) => b.addEventListener('click', () => this.action(b.dataset.action)));
    root.querySelectorAll('[data-hero]').forEach((b) => b.addEventListener('click', () => { this.selectHero(b.dataset.hero); this.game.audio?.play('ui'); }));
    this.selectHero(Settings.get('hero'));
    root.querySelectorAll('[data-setting]').forEach((inp) => {
      const key = inp.dataset.setting;
      if (inp.type === 'checkbox') inp.checked = !!Settings.get(key); else inp.value = Settings.get(key);
      inp.addEventListener('change', () => {
        const val = inp.type === 'checkbox' ? inp.checked : inp.tagName === 'SELECT' ? inp.value : Number(inp.value);
        Settings.set(key, val);
        root.querySelectorAll(`[data-setting="${key}"]`).forEach((o) => { if (o !== inp) { if (o.type === 'checkbox') o.checked = val; else o.value = val; } });
      });
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') { e.preventDefault(); this.el.fps.classList.toggle('hidden'); }
      if (GameState.mode === 'menu' && /^Digit[1-4]$/.test(e.code)) this.selectHero(HERO_ORDER[Number(e.code.slice(5)) - 1]);
      if ((e.code === 'Escape' || e.code === 'KeyP') && GameState.mode === 'paused' && this.pausedAt && performance.now() - this.pausedAt > 250) this.action('resume');
    });

    EventBus.on(Events.GAME_START, () => this.onStart());
    EventBus.on(Events.GAME_MENU, () => this.show('title'));
    EventBus.on(Events.GAME_PAUSE, () => { this.pausedAt = performance.now(); this.show('pause'); });
    EventBus.on(Events.GAME_RESUME, () => this.show('hud'));
    EventBus.on(Events.GAME_OVER, (d) => this.onEnd(false, d));
    EventBus.on(Events.GAME_VICTORY, (d) => this.onEnd(true, d));
    EventBus.on(Events.UI_TOAST, ({ title, subtitle }) => this.toast(title, subtitle));
    EventBus.on(Events.UI_OBJECTIVE, ({ text }) => this.objective(text));
    EventBus.on(Events.HERO_DAMAGED, ({ amount, from }) => {
      this.vignetteT = Math.min(1, this.vignetteT + amount / 40);
      if (from) this.damageFrom(from);
    });
    EventBus.on(Events.COMBO_CHANGED, ({ combo }) => this.setCombo(combo));
    EventBus.on(Events.HIT, ({ source }) => { if (source === 'hero') { this.hitT = 0.12; } });
    EventBus.on(Events.BOSS_BAR, ({ boss }) => this.setBoss(boss));
    EventBus.on(Events.BOSS_TITLE, ({ name, title }) => this.bossTitleCard(name, title));
    EventBus.on(Events.UI_WAYPOINT, ({ pos }) => { this.waypoint = pos ? pos.clone() : null; });
    EventBus.on(Events.STYLE_RANK, ({ rank, up }) => { if (up) this.bumpStyle(rank); });
  }

  action(a) {
    const g = this.game;
    if (a === 'play') g.start(this.selectedHero);
    if (a === 'resume') g.resume();
    if (a === 'restart') { g.toMenu(); g.start(GameState.heroId); }
    if (a === 'menu') g.toMenu();
  }

  selectHero(id) {
    if (!HEROES[id]) id = 'ironman';
    this.selectedHero = id;
    if (Settings.get('hero') !== id) Settings.set('hero', id);
    this.root.querySelectorAll('[data-hero]').forEach((b) => b.classList.toggle('selected', b.dataset.hero === id));
    this.root.querySelector('[data-action="play"]').textContent = `Gioca · ${HEROES[id].name}`;
    this.root.querySelector('.title-controls').innerHTML = controlsHTML(id);
  }

  show(which) {
    this.el.hud.classList.toggle('hidden', which === 'title');
    this.el.title.classList.toggle('hidden', which !== 'title');
    this.el.pause.classList.toggle('hidden', which !== 'pause');
    this.el.end.classList.toggle('hidden', which !== 'end');
  }

  onStart() {
    this.show('hud');
    this.setBoss(null);
    this.waypoint = null;
    this.el.bossCard.innerHTML = '';
    this.styleShown = '';
    const hero = this.game.hero;
    this.el.heroName.innerHTML = `${hero.def.name}<small>${hero.def.tagline || ''}</small>`;
    this.buildAbilities(hero);
    this.setCombo(0);
    this.root.querySelector('.pause-controls').innerHTML = controlsHTML(hero.id);
    this.el.hint.textContent = `Clicca sullo schermo per catturare il mouse · ${hero.def.hint || ''}`;
    this.el.hint.style.opacity = 1;
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => { this.el.hint.style.opacity = 0; }, 9000);
  }

  buildAbilities(hero) {
    this.el.abilities.innerHTML = '';
    this.abilityEls = (hero.abilities || []).map((ab) => {
      const d = document.createElement('div');
      d.className = 'ability';
      d.innerHTML = `<div class="icon">${icon(ab.icon)}</div><div class="label">${ab.label}</div><div class="k">${ab.key}</div><div class="cd"></div><div class="cdt"></div>`;
      this.el.abilities.appendChild(d);
      return { el: d, cd: d.querySelector('.cd'), cdt: d.querySelector('.cdt'), ab, wasReady: true };
    });
  }

  onEnd(victory, d) {
    this.show('end');
    this.el.end.classList.toggle('victory', victory);
    this.el.end.classList.toggle('defeat', !victory);
    this.el.endTitle.textContent = victory ? 'VITTORIA' : 'SCONFITTA';
    this.el.endSub.textContent = victory ? 'LA CITTÀ È SALVA' : 'GLI INVASORI AVANZANO';
    const s = GameState;
    this.el.endStats.innerHTML = `<span>Punteggio</span><span>${s.score}</span><span>Nemici sconfitti</span><span>${s.kills}</span>
      <span>Combo massima</span><span>${s.bestCombo}</span><span>Rango di stile migliore</span><span>${s.bestRank || 'D'}</span>
      <span>Ondate</span><span>${s.wave}/${s.totalWaves || '-'}</span>`;
  }

  toast(title, subtitle = '') {
    this.el.toast.innerHTML = `<div class="show"><div class="big">${title}</div><div class="small">${subtitle}</div></div>`;
  }

  objective(text) {
    this.el.objective.classList.toggle('hidden', !text);
    this.el.objText.textContent = text || '';
  }

  setCombo(n) {
    this.el.combo.classList.toggle('on', n >= 2);
    this.el.comboN.textContent = n;
    this.el.comboN.classList.remove('bump');
    void this.el.comboN.offsetWidth;
    this.el.comboN.classList.add('bump');
  }

  // ---------------------------------------------------------------- boss
  setBoss(boss) {
    this.boss = boss || null;
    this.el.bossBar.classList.toggle('hidden', !this.boss);
    if (!this.boss) return;
    this.el.bossName.textContent = boss.def.name;
    this.el.bossTitle.textContent = boss.def.title || '';
    this.el.bossBar.classList.remove('enter');
    void this.el.bossBar.offsetWidth;
    this.el.bossBar.classList.add('enter');
  }

  bossTitleCard(name, title) {
    this.el.bossCard.innerHTML = `<div class="show"><div class="bc-line"></div><div class="bc-name">${name}</div><div class="bc-title">${title || ''}</div><div class="bc-line"></div></div>`;
  }

  updateBossBar() {
    const b = this.boss;
    if (!b) return;
    if (!b.alive && b.state !== 'dying') { this.setBoss(null); return; }
    const k = Math.max(0, b.hp / b.maxHpNow);
    this.el.bossFill.style.transform = `scaleX(${k})`;
    this.el.bossGhost.style.transform = `scaleX(${k})`;
    const st = b.state === 'dying' ? 'SCONFITTO' : b.shielded ? 'SCUDO ATTIVO' : b.state === 'stun' ? 'STORDITO' : b.state === 'kneel' ? 'IN GINOCCHIO · F' : b.enraged ? 'INFURIATO' : '';
    setText(this.el.bossState, st);
    this.el.bossBar.classList.toggle('shielded', !!b.shielded);
    this.el.bossBar.classList.toggle('stunned', b.state === 'stun' || b.state === 'kneel');
    this.el.bossBar.classList.toggle('enraged', !!b.enraged);
    setText(this.el.bossPhase, `FASE ${b.phaseN || 1}/3`);
  }

  // Indicatore dell'obiettivo: segue il punto nel mondo e resta sui bordi quando è fuori schermo.
  updateWaypoint() {
    const wp = this.waypoint;
    const hero = this.game.hero;
    this.el.waypoint.classList.toggle('hidden', !wp || !hero);
    if (!wp || !hero) return;
    const v = this.v.copy(wp).project(this.game.camera);
    const W = window.innerWidth;
    const H = window.innerHeight;
    let x = v.x;
    let y = v.y;
    const behind = v.z > 1;
    if (behind) { x = -x; y = -y; }
    const m = 0.86;
    const off = behind || Math.abs(x) > m || Math.abs(y) > m;
    if (off) {
      const s = m / Math.max(Math.abs(x), Math.abs(y), 1e-3);
      x *= s;
      y *= s;
      if (behind && Math.abs(y) < m) y = -m; // dietro la camera: mostra l'indicatore in basso
    }
    this.el.waypoint.classList.toggle('edge', off);
    this.el.waypoint.style.left = `${(x * 0.5 + 0.5) * W}px`;
    this.el.waypoint.style.top = `${(-y * 0.5 + 0.5) * H}px`;
    const d = Math.round(Math.hypot(wp.x - hero.pos.x, wp.z - hero.pos.z));
    setText(this.el.wpDist, `${d} m`);
  }

  // ---------------------------------------------------------------- rango di stile
  bumpStyle(rank) {
    this.el.styleLetter.classList.remove('bump');
    void this.el.styleLetter.offsetWidth;
    this.el.styleLetter.classList.add('bump');
    if (rank === 'S' || rank === 'A') this.game.audio?.play('ui');
  }

  updateStyle() {
    const ranks = COMBAT.STYLE_RANKS;
    const style = GameState.style || 0;
    let i = 0;
    while (i < ranks.length - 1 && style >= ranks[i + 1].min) i++;
    const r = ranks[i];
    const next = ranks[i + 1];
    const frac = next ? (style - r.min) / (next.min - r.min) : Math.min(1, (style - r.min) / (COMBAT.STYLE_MAX - r.min));
    this.el.style.classList.toggle('on', style > 15);
    if (this.styleShown !== r.rank) {
      this.styleShown = r.rank;
      this.el.styleLetter.textContent = r.rank;
      this.el.styleLabel.textContent = r.label;
      this.el.style.style.setProperty('--sc', r.color);
    }
    this.el.styleMeter.style.transform = `scaleX(${Math.max(0, Math.min(1, frac))})`;
  }

  project(worldPos) {
    const v = this.v.copy(worldPos).project(this.game.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, behind: v.z > 1 };
  }

  idleUpdate() {}

  update(dt, realDt) {
    const hero = this.game.hero;
    if (!hero) return;
    const hf = hero.healthFrac();
    this.el.health.style.transform = `scaleX(${hf})`;
    this.el.ghost.style.transform = `scaleX(${hf})`;
    this.el.energy.style.transform = `scaleX(${hero.energyFrac()})`;

    for (const a of this.abilityEls) {
      const cd = a.ab.cooldown ? a.ab.cooldown() : 0;
      const max = a.ab.max || 1;
      const k = Math.min(1, cd / max);
      a.cd.style.transform = `scaleY(${k})`;
      setText(a.cdt, cd > 0.05 ? String(Math.ceil(cd)) : '');
      const avail = a.ab.available ? a.ab.available() : true;
      a.el.classList.toggle('unavailable', !avail);
      const ready = cd <= 0.05 && avail;
      a.el.classList.toggle('ready', ready);
      a.el.classList.toggle('noenergy', (a.ab.cost || 0) > hero.energy);
      if (ready && !a.wasReady) { a.el.classList.remove('flash'); void a.el.offsetWidth; a.el.classList.add('flash'); }
      a.wasReady = ready;
    }

    this.vignetteT = Math.max(0, this.vignetteT - realDt * 1.2);
    const low = hf < 0.3 ? 0.35 + Math.sin(performance.now() / 180) * 0.12 : 0;
    this.el.vignette.style.opacity = Math.max(this.vignetteT, low);
    const prof = hero.cameraProfile();
    this.el.speed.style.opacity = (prof.boost || 0) * 0.9;
    this.hitT = Math.max(0, this.hitT - realDt);
    this.el.crosshair.classList.toggle('hit', this.hitT > 0);

    setText(this.el.wave, GameState.totalWaves ? `Ondata ${GameState.wave}/${GameState.totalWaves}` : '');
    setText(this.el.enemies, GameState.enemiesAlive ? `Nemici: ${GameState.enemiesAlive}` : '');
    setText(this.el.score, `Punti ${GameState.score}`);

    // Bersaglio agganciato e prompt finisher
    const combat = this.game.combat;
    const lock = combat?.lockTarget;
    if (lock && lock.alive) {
      const p = this.project(lock.aimPoint(this.v.clone()));
      this.el.lock.classList.toggle('hidden', p.behind);
      this.el.lock.style.left = `${p.x}px`;
      this.el.lock.style.top = `${p.y}px`;
    } else this.el.lock.classList.add('hidden');
    const fin = combat?.finisherCandidate;
    if (fin && fin.alive) {
      const p = this.project(fin.aimPoint(this.v.clone()).add(new THREE.Vector3(0, 1.2, 0)));
      this.el.finisher.classList.toggle('hidden', p.behind);
      this.el.finisher.style.left = `${p.x}px`;
      this.el.finisher.style.top = `${p.y}px`;
    } else this.el.finisher.classList.add('hidden');

    this.updateIndicators(combat);
    this.updateEnemyBars();
    this.updateBossBar();
    this.updateWaypoint();
    this.updateStyle();
    this.updateDamageDirs(realDt);
    if (!this.el.fps.classList.contains('hidden')) setText(this.el.fps, `${Math.round(this.game.fps)} fps`);
  }

  // Barre della vita sopra i nemici feriti (vicini e inquadrati); il Bruto ha una barra grande.
  updateEnemyBars() {
    const list = this.game.enemies ? this.game.enemies.list : [];
    const cam = this.game.camera.position;
    const shown = [];
    for (const e of list) {
      if (!e.alive || e.state === 'spawn' || e.isBoss) continue;
      if (e.hp >= e.maxHpNow && e.type !== 'brute') continue;
      if (e.position.distanceToSquared(cam) > 70 * 70) continue;
      shown.push(e);
      if (shown.length >= 12) break;
    }
    while (this.ebarEls.length < shown.length) {
      const d = document.createElement('div');
      d.className = 'ebar';
      d.innerHTML = '<div class="name"></div><div class="track"><div class="fill"></div></div>';
      this.el.ebars.appendChild(d);
      this.ebarEls.push({ d, fill: d.querySelector('.fill'), name: d.querySelector('.name') });
    }
    this.ebarEls.forEach((b, i) => {
      const e = shown[i];
      if (!e) { b.d.style.display = 'none'; return; }
      const p = this.project(this.v.set(e.position.x, e.position.y + e.height + 0.45, e.position.z));
      if (p.behind) { b.d.style.display = 'none'; return; }
      b.d.style.display = 'block';
      b.d.classList.toggle('big', e.type === 'brute');
      setText(b.name, e.type === 'brute' ? e.def.name : '');
      b.d.style.left = `${p.x}px`;
      b.d.style.top = `${p.y}px`;
      b.fill.style.transform = `scaleX(${Math.max(0, e.hp / e.maxHpNow)})`;
    });
  }

  // Indicatore direzionale del danno subito (arco rosso attorno al mirino).
  damageFrom(from) {
    const h = this.game.hero;
    if (!h) return;
    let d = this.dmgDirs.find((x) => x.t <= 0);
    if (!d) {
      if (this.dmgDirs.length >= 4) d = this.dmgDirs[0];
      else {
        const el = document.createElement('div');
        el.className = 'dmg-arc';
        this.el.dmgDir.appendChild(el);
        d = { el, t: 0, from: new THREE.Vector3() };
        this.dmgDirs.push(d);
      }
    }
    d.t = 1.1;
    d.from.copy(from);
  }

  updateDamageDirs(dt) {
    const h = this.game.hero;
    const cam = this.game.cameraRig;
    for (const d of this.dmgDirs) {
      d.t -= dt;
      if (d.t <= 0 || !h) { d.el.style.opacity = 0; continue; }
      const a = Math.atan2(d.from.x - h.pos.x, d.from.z - h.pos.z);
      const rel = a - cam.yawFacing();
      d.el.style.opacity = Math.min(1, d.t * 1.5);
      d.el.style.transform = `translate(-50%, -50%) rotate(${-rel}rad)`;
    }
  }

  // Frecce ai bordi per i nemici fuori schermo.
  updateIndicators(combat) {
    const list = combat ? combat.offscreenTargets(8) : [];
    while (this.indicatorEls.length < list.length) {
      const d = document.createElement('div');
      d.className = 'indicator';
      this.el.indicators.appendChild(d);
      this.indicatorEls.push(d);
    }
    const W = window.innerWidth;
    const H = window.innerHeight;
    this.indicatorEls.forEach((d, i) => {
      const e = list[i];
      if (!e) { d.style.display = 'none'; return; }
      d.style.display = 'block';
      d.classList.toggle('boss', !!e.isBoss);
      const v = this.v.copy(e.position).project(this.game.camera);
      let x = v.x;
      let y = v.y;
      if (v.z > 1) { x = -x; y = -y; }
      const a = Math.atan2(y, x);
      const r = 0.9;
      const k = Math.min(r / Math.abs(Math.cos(a)), r / Math.abs(Math.sin(a)));
      const px = (Math.cos(a) * k * 0.5 + 0.5) * W;
      const py = (-Math.sin(a) * k * 0.5 + 0.5) * H;
      d.style.left = `${px}px`;
      d.style.top = `${py}px`;
      d.style.transform = `rotate(${-a + Math.PI / 2}rad)`;
    });
  }
}
