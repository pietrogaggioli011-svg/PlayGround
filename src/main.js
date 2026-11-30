// Punto di ingresso: avvio progressivo, menu nel laboratorio 3D, transizioni cinematografiche,
// gestione pausa/pointer lock e ciclo principale.
import * as THREE from 'three';
import { RenderSystem } from './core/Renderer.js';
import { Input } from './core/Input.js';
import { audio } from './core/Audio.js';
import { settings } from './core/Settings.js';
import { save } from './core/Save.js';
import { LabScene } from './ui/LabScene.js';
import { Menu } from './ui/Menu.js';
import { MISSIONS } from './game/Missions.js';
import { AssetRegistry } from './assets/AssetRegistry.js';
import { voice } from './core/Voice.js';
import { LineBag, LINES } from './game/Aura.js';

const $ = (id) => document.getElementById(id);
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

class App {
  constructor() {
    this.canvas = $('view');
    this.mode = 'boot';
    this.paused = false;
    this.lastOpts = null;
  }

  async boot() {
    const prog = (p, t) => { $('boot-progress').style.width = `${p}%`; $('boot-text').textContent = t; };
    prog(5, 'Inizializzazione renderer…');
    await frame();
    this.renderSys = new RenderSystem(this.canvas);
    this.input = new Input(this.canvas);
    prog(20, 'Assemblaggio armatura Mk-VII…');
    await frame();
    this.lab = new LabScene(this.renderSys.renderer);
    this.assets = new AssetRegistry();
    await this.assets.load();
    this.assets.applyArmor(this.lab.armor);
    prog(40, 'Generazione di Nova Meridian…');
    await frame();
    const { Game } = await import('./game/Game.js');
    this.game = new Game(this.renderSys, this.input);
    this.assets.applyArmor(this.game.player.armor);
    this.game.onMissionEnd = (win, r) => this._missionEnd(win, r);
    prog(80, 'Compilazione shader…');
    await frame();
    this.renderSys.setView(this.lab.scene, this.lab.camera);
    this.renderSys.renderer.compile(this.lab.scene, this.lab.camera);
    this.renderSys.renderer.compile(this.game.scene, this.game.camera);
    prog(100, 'Sistemi online.');
    await frame();
    this.menu = new Menu(this);
    this.input.onLockChange = (locked) => {
      if (!locked && this.mode === 'game' && !this.paused && this.game.state === 'playing') this.pause();
    };
    $('click-to-play').addEventListener('click', () => this.input.requestLock());
    const unlockAudio = () => {
      audio.init();
      audio.setMusicMood(this.mode !== 'game');
      // Saluto di A.U.R.A. alla prima interazione (i browser richiedono un gesto dell'utente per parlare).
      if (!this.greeted && this.mode === 'menu') {
        this.greeted = true;
        const h = new Date().getHours();
        setTimeout(() => this.auraMenu(h >= 5 && h < 17 ? 'menuGreetDay' : h >= 17 && h < 23 ? 'menuGreetEvening' : 'menuGreetNight', 'warm'), 300);
      }
    };
    addEventListener('pointerdown', unlockAudio);
    addEventListener('keydown', unlockAudio);
    settings.onChange((k) => { if (k === 'fov' && this.game) this.game.rig.fov = settings.get('fov'); });
    this.toMenu(true);
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
    window.__app = this;
  }

  /** A.U.R.A. nel menu: sottotitolo + voce, con frasi a rotazione. */
  auraMenu(cat, emotion = 'warm', interrupt = false) {
    this._menuBag ||= new LineBag();
    const text = this._menuBag.pick(cat);
    if (!text) return;
    const el = $('menu-aura');
    el.innerHTML = `<b>A.U.R.A.</b>${text}`;
    el.style.opacity = 1;
    clearTimeout(this._menuAuraT);
    const hide = () => { el.style.opacity = 0; };
    const spoken = voice.speak(text, { emotion, interrupt, onend: () => { this._menuAuraT = setTimeout(hide, 600); } });
    if (!spoken) this._menuAuraT = setTimeout(hide, Math.max(2500, text.length * 70));
  }

  fade(on, white = false) {
    const f = $('fader');
    f.classList.toggle('white', white);
    f.style.opacity = on ? 1 : 0;
  }

  toMenu(first = false) {
    this.mode = 'menu';
    this.paused = false;
    this.input.wantLock = false;
    this.input.exitLock();
    this.lab.sequence = null;
    this.lab.armor.root.position.y = 1.25;
    this.lab.armor.setFaceplate(true);
    this.lab.armor.setEyes(false);
    this.lab.setScheme(save.data.scheme);
    this.renderSys.setView(this.lab.scene, this.lab.camera);
    this.renderSys.cine.uniforms.uSpeed.value = 0;
    this.renderSys.cine.uniforms.uDamage.value = 0;
    this.renderSys.cine.uniforms.uFlash.value = 0;
    this.renderSys.renderer.toneMappingExposure = 1.05;
    this.menu.show('main', true);
    audio.setMusicMood(true);
    setTimeout(() => this.fade(false), first ? 300 : 100);
  }

  onScreen(id) {
    if (this.mode !== 'menu') return;
    this.lab.setView(id === 'custom' ? 'custom' : id === 'settings' || id === 'missions' || id === 'free' ? 'settings' : 'main');
  }

  /** Transizione: vestizione nel laboratorio, flash, poi caricamento del mondo. */
  startGame(opts) {
    if (this.mode === 'transition') return;
    this.lastOpts = opts;
    this.mode = 'transition';
    this.menu.hideAll();
    this.input.wantLock = true;
    this.input.requestLock();
    this.lab.setView('main');
    this.auraMenu('menuSuitUp', 'excited', true);
    this.lab.suitUp(() => {
      this.fade(true, true);
      setTimeout(() => this._enterGame(opts), 650);
    });
  }

  _enterGame(opts) {
    this.game.start(opts);
    this.game.weapons.shots = 0; this.game.weapons.hits = 0;
    this.mode = 'game';
    this.paused = false;
    this.input.wantLock = true;
    if (!this.input.locked) this.input.requestLock();
    setTimeout(() => this.fade(false), 120);
  }

  pause() {
    if (this.mode !== 'game' || this.paused) return;
    this.paused = true;
    this.input.exitLock();
    $('pause-free').classList.toggle('hidden', this.game.mode !== 'free');
    $('pz-time').value = String(this.game.env.time.toFixed(1)).replace(/\.0$/, '');
    $('pz-weather').value = this.game.env.weatherName;
    $('pz-restart').classList.toggle('hidden', this.game.mode !== 'mission');
    this.menu.show('pause', true);
    audio.silenceLoops();
    voice.pause();
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.menu.hideAll();
    voice.resume();
    this.input.wantLock = true;
    this.input.requestLock();
  }
  restart() {
    this.menu.hideAll();
    this.fade(true);
    setTimeout(() => this._enterGame(this.lastOpts), 450);
  }
  nextMission() {
    const i = MISSIONS.findIndex((m) => m.id === this.lastOpts?.missionId);
    const next = MISSIONS[i + 1];
    if (!next) { this.quitToMenu(); return; }
    const o = { ...this.lastOpts, missionId: next.id, time: [19, 13, 22.5, 19.1, 18.3][i + 1], weather: ['clear', 'cloudy', 'clear', 'storm', 'cloudy'][i + 1] };
    this.lastOpts = o;
    this.restart();
  }
  quitToMenu() {
    this.fade(true);
    voice.stop();
    setTimeout(() => { this.game.stop(); this.toMenu(); }, 450);
  }
  _missionEnd(win, r) {
    if (this.mode !== 'game') return;
    this.paused = true;
    this.input.exitLock();
    audio.silenceLoops();
    this.menu.showResult(win, r);
  }

  loop(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    this.input.poll();
    if (this.mode === 'menu' || this.mode === 'transition') {
      this.menu.update(dt, this.input);
      this.lab.update(dt, this.labInput());
      this.lab.camera.aspect = innerWidth / innerHeight;
      this.lab.camera.updateProjectionMatrix();
      audio.updateLoops({ thrust: this.lab.sequence ? Math.min(1, this.lab.sequence.t / 2) : this.lab.thrTest > 0 ? 0.7 : -0.25 });
    } else if (this.mode === 'game') {
      if (this.paused) this.menu.update(dt, this.input);
      else {
        if (this.input.pausePressed()) this.pause();
        else this.game.update(dt);
        $('click-to-play').classList.toggle('hidden', this.input.locked || this.input.lastDevice === 'pad' || this.paused);
      }
    }
    this.renderSys.render(dt);
    this.input.endFrame();
    requestAnimationFrame((tt) => this.loop(tt));
  }

  // Trascinamento del mouse per ruotare l'armatura nella personalizzazione.
  labInput() {
    if (!this._drag) {
      this._drag = { dragging: false, dragDX: 0, lastX: 0 };
      this.canvas.addEventListener('pointerdown', (e) => { if (this.mode === 'menu') { this._drag.dragging = true; this._drag.lastX = e.clientX; } });
      addEventListener('pointerup', () => { this._drag.dragging = false; });
      addEventListener('pointermove', (e) => { if (this._drag.dragging) { this._drag.dragDX += e.clientX - this._drag.lastX; this._drag.lastX = e.clientX; } });
    }
    const out = { dragging: this._drag.dragging, dragDX: this._drag.dragDX, wheel: this.input.wheel, padAxis: (i) => this.input.padAxis(i) };
    this._drag.dragDX = 0;
    return out;
  }
}

const app = new App();
app.boot().catch((e) => {
  console.error(e);
  $('boot-text').textContent = 'Errore di avvio: ' + e.message + ' (serve un browser con WebGL2)';
});
