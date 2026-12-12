// Audio con Web Audio API: effetti sintetizzati (con variazioni casuali), loop continui
// (propulsori, raggi), ambiente cittadino e musica cinematografica procedurale.
// Se in public/audio esistono file (vedi AUDIO.FILES) vengono usati al posto della sintesi.
import * as THREE from 'three';
import { AUDIO } from '../core/Constants.js';
import { EventBus, Events } from '../core/EventBus.js';
import { Settings } from '../core/Settings.js';
import { GameState } from '../core/GameState.js';
import { rand, clamp, pick } from '../core/MathUtils.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
// Progressione epica in Re minore: Dm - Bb - F - C
const CHORDS = [[50, 53, 57], [46, 50, 53], [41, 45, 48], [48, 52, 55]];

export class AudioSystem {
  constructor(game) {
    this.game = game;
    this.ctx = null;
    this.ready = false;
    this.buffers = {};
    this.throttle = {};
    this.listener = { pos: new THREE.Vector3(), right: new THREE.Vector3(1, 0, 0) };
    this.musicIntensity = 0.3;
    this.musicTarget = 0.3;
    this.loops = {};
    this.bindEvents();
  }

  // Va chiamato da un gesto dell'utente (click su "Gioca").
  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.master.connect(this.comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.music = ctx.createGain();
    this.amb = ctx.createGain();
    this.sfx.connect(this.master);
    this.music.connect(this.master);
    this.amb.connect(this.master);
    this.applyVolumes();
    this.noise = this.makeNoise(2, false);
    this.brown = this.makeNoise(3, true);
    this.ready = true;
    this.loadFiles();
    this.startAmbient();
    this.startMusic();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = Settings.get('master') ?? AUDIO.MASTER;
    this.music.gain.value = Settings.get('music') ?? AUDIO.MUSIC;
    this.sfx.gain.value = Settings.get('sfx') ?? AUDIO.SFX;
    this.amb.gain.value = AUDIO.AMBIENT;
  }

  makeNoise(seconds, brown) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  async loadFiles() {
    for (const [name, url] of Object.entries(AUDIO.FILES)) {
      try {
        const res = await fetch(url);
        if (!res.ok || !(res.headers.get('content-type') || '').startsWith('audio')) continue;
        this.buffers[name] = await this.ctx.decodeAudioData(await res.arrayBuffer());
        if (name === 'music') this.startFileMusic();
      } catch { /* file opzionale assente: si usa la sintesi */ }
    }
  }

  // ---------- Utilità ----------
  canPlay(key, interval) {
    const now = this.ctx.currentTime;
    if ((this.throttle[key] || 0) > now) return false;
    this.throttle[key] = now + interval;
    return true;
  }

  // Volume e panning in base alla posizione rispetto alla camera.
  spatial(pos, range = 60) {
    if (!pos) return { gain: 1, pan: 0 };
    const d = this.listener.pos.distanceTo(pos);
    const gain = clamp(1 / (1 + Math.pow(d / range, 2) * 4), 0.02, 1);
    const dir = new THREE.Vector3().subVectors(pos, this.listener.pos).normalize();
    return { gain, pan: clamp(dir.dot(this.listener.right) * 0.8, -0.9, 0.9) };
  }

  out(pos, range, volume = 1) {
    const ctx = this.ctx;
    const { gain, pan } = this.spatial(pos, range);
    const g = ctx.createGain();
    g.gain.value = gain * volume;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(this.sfx);
    setTimeout(() => { try { p.disconnect(); } catch { /* già scollegato */ } }, 4000);
    return g;
  }

  osc(type, freq, t0, dur, dest, { endFreq, gain = 0.5, attack = 0.005, curve = 'exp' } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (endFreq) {
      if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
      else o.frequency.linearRampToValueAtTime(endFreq, t0 + dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(dest);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
    return o;
  }

  noiseBurst(t0, dur, dest, { type = 'lowpass', freq = 1000, endFreq, q = 0.8, gain = 0.5, attack = 0.003, brown = false, rate = 1 } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = brown ? this.brown : this.noise;
    src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t0);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.05);
  }

  playBuffer(name, pos, range, volume = 1, rate = 1) {
    const b = this.buffers[name];
    if (!b) return false;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate * rand(0.94, 1.06);
    s.connect(this.out(pos, range, volume));
    s.start();
    return true;
  }

  // ---------- Effetti ----------
  play(name, pos, opts = {}) {
    if (!this.ready) return;
    const fn = this[`sfx_${name}`];
    if (fn) fn.call(this, pos, opts);
  }

  sfx_repulsor(pos, { big = false } = {}) {
    if (!this.canPlay('rep', 0.04)) return;
    if (this.playBuffer('repulsor', pos, 70, big ? 1 : 0.7, big ? 0.7 : 1)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 70, big ? 0.9 : 0.55);
    const p = rand(0.9, 1.12);
    this.osc('sine', (big ? 700 : 1500) * p, t, big ? 0.35 : 0.16, o, { endFreq: (big ? 90 : 260) * p, gain: 0.5 });
    this.osc('triangle', (big ? 350 : 2400) * p, t, 0.1, o, { endFreq: 400 * p, gain: 0.18 });
    this.noiseBurst(t, big ? 0.45 : 0.14, o, { type: 'bandpass', freq: big ? 900 : 3200, endFreq: 500, q: 1.2, gain: big ? 0.8 : 0.35 });
    if (big) this.osc('sine', 120, t, 0.5, o, { endFreq: 40, gain: 0.7 });
  }

  sfx_punch(pos, { heavy = false } = {}) {
    if (!this.canPlay('punch', 0.03)) return;
    if (this.playBuffer('punch', pos, 50, heavy ? 1 : 0.7, heavy ? 0.8 : 1)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 50, heavy ? 1 : 0.75);
    const p = rand(0.85, 1.15);
    this.osc('sine', (heavy ? 140 : 190) * p, t, heavy ? 0.28 : 0.16, o, { endFreq: 42, gain: 0.9 });
    this.noiseBurst(t, 0.07, o, { type: 'lowpass', freq: 2400 * p, endFreq: 300, gain: 0.7 });
    this.noiseBurst(t, heavy ? 0.25 : 0.12, o, { type: 'bandpass', freq: 380 * p, q: 1.5, gain: 0.45 });
  }

  sfx_metal(pos, { pitch = 1 } = {}) {
    if (!this.canPlay('metal', 0.03)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 55, 0.5);
    const base = rand(420, 680) * pitch;
    for (const r of [1, 2.76, 5.4, 8.93]) this.osc('sine', base * r, t, rand(0.25, 0.7) / Math.sqrt(r), o, { gain: 0.22 / r });
    this.noiseBurst(t, 0.05, o, { type: 'highpass', freq: 3000, gain: 0.5 });
  }

  sfx_explosion(pos, { size = 1 } = {}) {
    if (!this.canPlay('expl', 0.05)) return;
    if (this.playBuffer('explosion', pos, 140, Math.min(1.2, 0.6 + size * 0.4), rand(0.85, 1.1) / Math.sqrt(size))) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 140, Math.min(1.3, 0.7 + size * 0.3));
    const p = rand(0.85, 1.15) / Math.sqrt(size);
    this.osc('sine', 90 * p, t, 0.9 * size, o, { endFreq: 28, gain: 1 });
    this.noiseBurst(t, 1.4 * size, o, { type: 'lowpass', freq: 2600 * p, endFreq: 140, gain: 1, brown: false });
    this.noiseBurst(t, 2.2 * size, o, { type: 'lowpass', freq: 500, endFreq: 60, gain: 0.9, brown: true, attack: 0.02 });
    for (let k = 0; k < 6; k++) this.noiseBurst(t + 0.15 + Math.random() * 0.8, 0.05, o, { type: 'highpass', freq: 1800, gain: 0.25 });
  }

  sfx_whoosh(pos, { pitch = 1 } = {}) {
    if (!this.canPlay('whoosh', 0.05)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 40, 0.6);
    this.noiseBurst(t, 0.42, o, { type: 'bandpass', freq: 400 * pitch, endFreq: 2600 * pitch, q: 2, gain: 0.7, attack: 0.08 });
    this.osc('sine', 220 * pitch, t, 0.35, o, { endFreq: 520 * pitch, gain: 0.15, attack: 0.05 });
  }

  sfx_takeoff(pos) {
    const t = this.ctx.currentTime;
    const o = this.out(pos, 60, 0.9);
    this.noiseBurst(t, 0.9, o, { type: 'lowpass', freq: 300, endFreq: 3000, gain: 0.8, attack: 0.05 });
    this.osc('sawtooth', 80, t, 0.8, o, { endFreq: 320, gain: 0.12, attack: 0.05 });
  }

  sfx_landing(pos, { hard = false } = {}) {
    const t = this.ctx.currentTime;
    const o = this.out(pos, 80, hard ? 1.2 : 0.5);
    this.osc('sine', hard ? 110 : 160, t, hard ? 0.9 : 0.25, o, { endFreq: 30, gain: 1 });
    this.noiseBurst(t, hard ? 1.2 : 0.3, o, { type: 'lowpass', freq: hard ? 1600 : 900, endFreq: 100, gain: hard ? 0.9 : 0.4 });
    if (hard) for (let k = 0; k < 8; k++) this.noiseBurst(t + 0.1 + Math.random() * 0.7, 0.06, o, { type: 'bandpass', freq: rand(600, 2000), q: 3, gain: 0.25 });
  }

  sfx_footstep(pos, { kind = 'metal' } = {}) {
    if (!this.canPlay('step', 0.08)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 30, 0.45);
    const p = rand(0.9, 1.1);
    if (kind === 'metal') {
      this.osc('sine', 120 * p, t, 0.12, o, { endFreq: 50, gain: 0.6 });
      for (const r of [1, 3.1]) this.osc('sine', 900 * p * r, t, 0.08, o, { gain: 0.06 });
      this.noiseBurst(t, 0.05, o, { type: 'highpass', freq: 2500, gain: 0.15 });
    } else if (kind === 'heavy') {
      this.osc('sine', 70 * p, t, 0.35, o, { endFreq: 30, gain: 1 });
      this.noiseBurst(t, 0.3, o, { type: 'lowpass', freq: 500, endFreq: 80, gain: 0.7 });
    } else {
      this.noiseBurst(t, 0.06, o, { type: 'bandpass', freq: 1200 * p, q: 1, gain: 0.3 });
    }
  }

  sfx_missile(pos) {
    const t = this.ctx.currentTime;
    const o = this.out(pos, 60, 0.5);
    this.noiseBurst(t, 0.5, o, { type: 'bandpass', freq: 1200, endFreq: 4000, q: 1.5, gain: 0.6, attack: 0.01 });
    this.osc('square', 300 * rand(0.9, 1.1), t, 0.25, o, { endFreq: 900, gain: 0.06 });
  }

  sfx_charge(pos) {
    const t = this.ctx.currentTime;
    const o = this.out(pos, 40, 0.4);
    this.osc('sine', 300, t, 0.9, o, { endFreq: 1400, gain: 0.25, attack: 0.3, curve: 'lin' });
  }

  sfx_plasma(pos) {
    if (!this.canPlay('plasma', 0.05)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 60, 0.5);
    const p = rand(0.9, 1.1);
    this.osc('square', 900 * p, t, 0.22, o, { endFreq: 180 * p, gain: 0.12 });
    this.osc('sawtooth', 450 * p, t, 0.18, o, { endFreq: 90, gain: 0.1 });
  }

  sfx_alienHurt(pos, { pitch = 1 } = {}) {
    if (!this.canPlay('alien', 0.08)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, pitch < 0.8 ? 90 : 40, pitch < 0.8 ? 0.6 : 0.35);
    const p = rand(0.8, 1.3) * pitch;
    this.osc('sawtooth', 380 * p, t, 0.25, o, { endFreq: 160 * p, gain: 0.18 });
    this.noiseBurst(t, 0.2, o, { type: 'bandpass', freq: 1500 * p, q: 6, gain: 0.25 });
  }

  sfx_alienDeath(pos) {
    if (!this.canPlay('alienDeath', 0.06)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 60, 0.5);
    const p = rand(0.8, 1.2);
    this.osc('sawtooth', 520 * p, t, 0.6, o, { endFreq: 70, gain: 0.2 });
    this.osc('square', 260 * p, t + 0.05, 0.5, o, { endFreq: 40, gain: 0.08 });
    this.noiseBurst(t, 0.4, o, { type: 'bandpass', freq: 900, endFreq: 200, q: 4, gain: 0.3 });
  }

  sfx_portal(pos) {
    const t = this.ctx.currentTime;
    const o = this.out(pos, 160, 0.8);
    this.osc('sawtooth', 60, t, 2.2, o, { endFreq: 30, gain: 0.25, attack: 0.4 });
    this.noiseBurst(t, 2, o, { type: 'bandpass', freq: 300, endFreq: 1800, q: 3, gain: 0.5, attack: 0.5 });
  }

  sfx_perfect() {
    const t = this.ctx.currentTime;
    const o = this.out(null, 1, 0.4);
    this.osc('sine', 1760, t, 0.6, o, { endFreq: 880, gain: 0.25 });
    this.osc('sine', 2640, t + 0.04, 0.5, o, { endFreq: 1320, gain: 0.12 });
  }

  sfx_thunder(pos, { big = false } = {}) {
    if (!this.canPlay('thunder', 0.08)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, big ? 220 : 120, big ? 1.3 : 0.9);
    this.noiseBurst(t, 0.12, o, { type: 'highpass', freq: 2200, gain: 0.9 });
    this.osc('sine', 80, t, big ? 1.6 : 0.8, o, { endFreq: 26, gain: 0.9 });
    this.noiseBurst(t + 0.03, big ? 2.6 : 1.2, o, { type: 'lowpass', freq: 900, endFreq: 70, gain: 1, brown: true, attack: 0.04 });
    for (let k = 0; k < (big ? 7 : 3); k++) this.noiseBurst(t + 0.1 + Math.random() * (big ? 1.4 : 0.6), 0.25, o, { type: 'lowpass', freq: 500, endFreq: 90, gain: 0.5, brown: true });
  }

  sfx_zap(pos) {
    if (!this.canPlay('zap', 0.04)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 70, 0.6);
    const p = rand(0.85, 1.2);
    this.osc('sawtooth', 2200 * p, t, 0.18, o, { endFreq: 300 * p, gain: 0.15 });
    this.noiseBurst(t, 0.22, o, { type: 'bandpass', freq: 3800 * p, q: 0.8, gain: 0.7 });
    for (let k = 0; k < 4; k++) this.noiseBurst(t + k * 0.035, 0.03, o, { type: 'highpass', freq: 4000, gain: 0.5 });
  }

  sfx_clang(pos, { pitch = 1 } = {}) {
    if (!this.canPlay('clang', 0.04)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 70, 0.8);
    const base = 520 * pitch * rand(0.95, 1.05);
    for (const r of [1, 1.51, 2.32, 3.67, 5.1]) this.osc('sine', base * r, t, 0.9 / Math.sqrt(r), o, { gain: 0.3 / r });
    this.noiseBurst(t, 0.06, o, { type: 'highpass', freq: 2500, gain: 0.7 });
    this.osc('sine', 160 * pitch, t, 0.2, o, { endFreq: 60, gain: 0.6 });
  }

  sfx_roar(pos, { big = false, boss = false } = {}) {
    if (!this.canPlay('roar', 0.6)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, boss ? 250 : 120, boss ? 1.5 : big ? 1.2 : 0.8);
    const dur = boss ? 2.2 : big ? 1.5 : 0.9;
    const f = boss ? 0.62 : 1;
    this.osc('sawtooth', 95 * f, t, dur, o, { endFreq: 70 * f, gain: 0.35, attack: 0.12 });
    this.osc('sawtooth', 142 * f, t, dur, o, { endFreq: 96 * f, gain: 0.2, attack: 0.15 });
    if (boss) this.osc('square', 47, t, dur, o, { endFreq: 38, gain: 0.18, attack: 0.2 });
    this.noiseBurst(t, dur, o, { type: 'bandpass', freq: 520, endFreq: 260, q: 2, gain: 0.8, attack: 0.1 });
    this.noiseBurst(t, dur * 0.8, o, { type: 'lowpass', freq: 380, gain: 0.6, brown: true, attack: 0.1 });
  }

  sfx_swing(pos, { heavy = false } = {}) {
    if (!this.canPlay('swing', 0.05)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 35, heavy ? 0.75 : 0.5);
    const p = rand(0.9, 1.15) * (heavy ? 0.6 : 1);
    this.noiseBurst(t, heavy ? 0.32 : 0.2, o, { type: 'bandpass', freq: 600 * p, endFreq: 2200 * p, q: 1.6, gain: 0.8, attack: 0.04 });
  }

  sfx_block(pos) {
    if (!this.canPlay('block', 0.05)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 50, 0.7);
    this.osc('sine', 180, t, 0.18, o, { endFreq: 70, gain: 0.8 });
    this.noiseBurst(t, 0.1, o, { type: 'bandpass', freq: 1400, q: 1.2, gain: 0.6 });
  }

  sfx_parry(pos) {
    const t = this.ctx.currentTime;
    const o = this.out(pos, 80, 0.9);
    for (const r of [1, 2.01, 3.03]) this.osc('sine', 1180 * r, t, 0.9 / r, o, { gain: 0.25 / r });
    this.noiseBurst(t, 0.08, o, { type: 'highpass', freq: 3000, gain: 0.8 });
    this.osc('sine', 140, t, 0.3, o, { endFreq: 50, gain: 0.7 });
  }

  sfx_jump(pos, { heavy = false } = {}) {
    if (!this.canPlay('jump', 0.1)) return;
    const t = this.ctx.currentTime;
    const o = this.out(pos, 40, heavy ? 0.9 : 0.4);
    if (heavy) {
      this.osc('sine', 90, t, 0.5, o, { endFreq: 35, gain: 0.9 });
      this.noiseBurst(t, 0.5, o, { type: 'lowpass', freq: 800, endFreq: 100, gain: 0.7 });
    } else this.noiseBurst(t, 0.15, o, { type: 'bandpass', freq: 900, endFreq: 1800, q: 1, gain: 0.4 });
  }

  sfx_ui() {
    const t = this.ctx.currentTime;
    this.osc('sine', 880, t, 0.12, this.sfx, { endFreq: 1320, gain: 0.15 });
  }

  // ---------- Loop continui ----------
  loop(key, build) {
    if (!this.ready) return null;
    if (!this.loops[key]) this.loops[key] = build();
    return this.loops[key];
  }

  // Propulsori: rumore filtrato con intensità e brillantezza controllabili.
  setThruster(level, boost, pos) {
    const L = this.loop('thruster', () => {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noise; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.7; f.frequency.value = 600;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2000;
      const g = ctx.createGain(); g.gain.value = 0;
      const whine = ctx.createOscillator(); whine.type = 'sawtooth'; whine.frequency.value = 220;
      const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 900;
      const wg = ctx.createGain(); wg.gain.value = 0;
      const pan = ctx.createStereoPanner();
      src.connect(f).connect(lp).connect(g).connect(pan);
      whine.connect(wf).connect(wg).connect(pan);
      pan.connect(this.sfx);
      src.start(); whine.start();
      return { f, lp, g, whine, wg, pan };
    });
    if (!L) return;
    const t = this.ctx.currentTime;
    const sp = this.spatial(pos, 50);
    L.g.gain.setTargetAtTime(level * 0.42 * sp.gain, t, 0.08);
    L.f.frequency.setTargetAtTime(380 + level * 900 + boost * 900, t, 0.1);
    L.lp.frequency.setTargetAtTime(1200 + level * 2500 + boost * 3000, t, 0.1);
    L.whine.frequency.setTargetAtTime(160 + level * 260 + boost * 420, t, 0.15);
    L.wg.gain.setTargetAtTime((0.02 + boost * 0.06) * level * sp.gain, t, 0.1);
    L.pan.pan.setTargetAtTime(sp.pan, t, 0.05);
  }

  // Raggio continuo (Unibeam): ronzio pulsante.
  setBeam(on, pos) {
    const L = this.loop('beam', () => {
      const ctx = this.ctx;
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 72;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 145;
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2500; nf.Q.value = 0.8;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 13;
      const lfoG = ctx.createGain(); lfoG.gain.value = 0.25;
      const g = ctx.createGain(); g.gain.value = 0;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
      lfo.connect(lfoG).connect(g.gain);
      o1.connect(f); o2.connect(f); src.connect(nf).connect(f);
      f.connect(g).connect(this.sfx);
      o1.start(); o2.start(); src.start(); lfo.start();
      return { g };
    });
    if (!L) return;
    L.g.gain.setTargetAtTime(on ? 0.35 * this.spatial(pos, 60).gain : 0, this.ctx.currentTime, on ? 0.05 : 0.15);
  }

  setCharge(level, pos) {
    const L = this.loop('charge', () => {
      const ctx = this.ctx;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 300;
      const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 603;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(g); o2.connect(g); g.connect(this.sfx);
      o.start(); o2.start();
      return { o, o2, g };
    });
    if (!L) return;
    const t = this.ctx.currentTime;
    L.o.frequency.setTargetAtTime(300 + level * 1300, t, 0.05);
    L.o2.frequency.setTargetAtTime(603 + level * 2600, t, 0.05);
    L.g.gain.setTargetAtTime(level > 0 ? 0.05 + level * 0.12 : 0, t, 0.04);
  }

  // ---------- Ambiente ----------
  startAmbient() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.brown; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const g = ctx.createGain(); g.gain.value = 0.35;
    src.connect(f).connect(g).connect(this.amb);
    src.start();
    const wind = ctx.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 700; wf.Q.value = 0.6;
    const wg = ctx.createGain(); wg.gain.value = 0.05;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
    const lg = ctx.createGain(); lg.gain.value = 0.04;
    lfo.connect(lg).connect(wg.gain);
    wind.connect(wf).connect(wg).connect(this.amb);
    wind.start(); lfo.start();
    this.windFilter = wf;
    this.ambientTimer = setInterval(() => this.ambientEvent(), 4000);
  }

  ambientEvent() {
    if (!this.ready || GameState.mode !== 'playing') return;
    const r = Math.random();
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.value = 0.06 + Math.random() * 0.05;
    const pan = this.ctx.createStereoPanner(); pan.pan.value = rand(-0.8, 0.8);
    g.connect(pan).connect(this.amb);
    if (r < 0.35) {
      // sirena lontana a due toni
      const o = this.ctx.createOscillator(); o.type = 'triangle';
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
      for (let k = 0; k < 8; k++) o.frequency.setValueAtTime(k % 2 ? 660 : 880, t + k * 0.45);
      o.connect(lp).connect(g);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6);
      o.start(t); o.stop(t + 3.7);
    } else if (r < 0.55) {
      // clacson
      this.osc('sawtooth', pick([392, 415, 440]), t, 0.5, g, { gain: 0.05, attack: 0.02 });
    } else if (r < 0.75 && GameState.enemiesAlive > 0) {
      // esplosione lontana
      this.noiseBurst(t, 1.6, g, { type: 'lowpass', freq: 300, endFreq: 50, gain: 0.8, brown: true, attack: 0.03 });
    }
    setTimeout(() => { try { pan.disconnect(); } catch { /* ok */ } }, 5000);
  }

  // ---------- Musica cinematografica procedurale ----------
  startMusic() {
    if (this.musicTimer) return;
    this.bpm = 92;
    this.beat = 0;
    this.nextTime = this.ctx.currentTime + 0.2;
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.9;
    this.musicLP = this.ctx.createBiquadFilter();
    this.musicLP.type = 'lowpass';
    this.musicLP.frequency.value = 1400;
    this.musicBus.connect(this.musicLP).connect(this.music);
    this.musicTimer = setInterval(() => this.scheduleMusic(), 50);
  }

  startFileMusic() {
    clearInterval(this.musicTimer);
    this.musicTimer = 1;
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffers.music; s.loop = true;
    s.connect(this.music);
    s.start();
  }

  scheduleMusic() {
    if (!this.ready || this.ctx.state !== 'running') return;
    const spb = 60 / this.bpm / 2; // croma
    const playing = GameState.mode === 'playing';
    this.musicTarget = !playing ? 0.15 : this.bossMode ? 1.25 : GameState.enemiesAlive > 0 ? 1 : 0.35;
    while (this.nextTime < this.ctx.currentTime + 0.15) {
      this.musicIntensity += (this.musicTarget - this.musicIntensity) * 0.02;
      this.playStep(this.beat, this.nextTime, spb);
      this.nextTime += spb;
      this.beat++;
    }
    this.musicLP.frequency.setTargetAtTime(700 + this.musicIntensity * 2600, this.ctx.currentTime, 0.5);
  }

  playStep(step, t, spb) {
    const I = this.musicIntensity;
    const bar = Math.floor(step / 8);
    const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length];
    const inBar = step % 8;
    const out = this.musicBus;
    // pad d'archi: un accordo ogni 2 battute
    if (step % 16 === 0) {
      for (const n of chord) {
        for (const det of [-6, 5]) {
          const o = this.ctx.createOscillator(); o.type = 'sawtooth';
          o.frequency.value = NOTE(n - 12); o.detune.value = det;
          const g = this.ctx.createGain();
          const dur = spb * 16;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.022, t + spb * 4);
          g.gain.setValueAtTime(0.022, t + dur - spb * 3);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
        }
      }
      // basso profondo
      this.osc('sine', NOTE(chord[0] - 24), t, spb * 15, out, { gain: 0.16, attack: 0.3 });
    }
    // ostinato d'archi (staccato) in combattimento
    if (I > 0.45) {
      const n = chord[[0, 0, 2, 0, 1, 0, 2, 1][inBar]];
      this.osc('sawtooth', NOTE(n), t, spb * 0.8, out, { gain: 0.03 * I, attack: 0.01 });
    }
    // percussioni tipo taiko
    const kick = [1, 0, 0, 1, 0, 0, 1, 0][inBar];
    if (kick && I > 0.25) {
      this.osc('sine', 95, t, 0.4, out, { endFreq: 38, gain: 0.32 * I });
      this.noiseBurst(t, 0.12, out, { type: 'lowpass', freq: 600, gain: 0.12 * I });
    }
    if (inBar === 4 && I > 0.6) this.noiseBurst(t, 0.22, out, { type: 'bandpass', freq: 1800, q: 0.7, gain: 0.14 * I });
    if (step % 64 === 60 && I > 0.6) for (let k = 0; k < 4; k++) this.osc('sine', 110, t + k * spb * 0.5, 0.3, out, { endFreq: 45, gain: 0.25 * I });
    // scontro col boss: ottoni gravi sugli accenti e rullo di timpani a fine frase
    if (this.bossMode && I > 1) {
      if (inBar === 0 || inBar === 3) for (const n of [chord[0] - 12, chord[2] - 12]) this.osc('sawtooth', NOTE(n), t, spb * (inBar === 0 ? 1.6 : 0.8), out, { gain: 0.045, attack: 0.03 });
      if (step % 16 >= 12) this.osc('sine', 72, t, 0.25, out, { endFreq: 40, gain: 0.22 });
    }
  }

  // Accordo di ottoni per momenti epici (inizio ondata, vittoria).
  stinger(major = false) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const notes = major ? [50, 54, 57, 62] : [50, 53, 57, 62];
    for (const n of notes) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = NOTE(n);
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.5);
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      o.connect(f).connect(g).connect(this.music); o.start(t); o.stop(t + 2.3);
    }
    this.osc('sine', 70, t, 1.4, this.music, { endFreq: 35, gain: 0.5 });
  }

  // ---------- Eventi ----------
  bindEvents() {
    const on = (e, fn) => EventBus.on(e, (d) => { if (this.ready) fn(d || {}); });
    EventBus.on(Events.GAME_START, () => this.init());
    EventBus.on(Events.SETTINGS_CHANGED, () => this.applyVolumes());
    on(Events.HERO_TAKEOFF, (d) => { if (d.sound !== false) this.play(d.sound || 'takeoff', d.pos); });
    on(Events.HERO_LANDED, (d) => this.play('landing', d.pos, { hard: d.hard }));
    on(Events.HERO_DASH, (d) => this.play('whoosh', d.hero.pos, { pitch: d.air ? 1.2 : 0.9 }));
    on(Events.HERO_PERFECT_DODGE, () => this.play('perfect'));
    on(Events.HERO_DAMAGED, (d) => this.play(d.hero.hurtSound || 'metal', d.hero.pos, { pitch: 0.8 + Math.random() * 0.3 }));
    on(Events.EXPLOSION, (d) => this.play('explosion', d.pos, { size: d.size || 1 }));
    on(Events.WAVE_START, () => this.stinger(false));
    on(Events.GAME_VICTORY, () => this.stinger(true));
    on(Events.BOSS_INTRO, () => this.stinger(false));
    on(Events.BOSS_DEFEATED, () => { this.stinger(true); this.bossMode = false; });
    on(Events.BOSS_BAR, (d) => { this.bossMode = !!d.boss; if (d.boss) this.bpm = 104; else this.bpm = 92; });
    on('hero:footstep', (d) => this.play('footstep', d.hero.pos, { kind: d.kind || (d.heavy ? 'metal' : 'light') }));
    on(Events.HERO_PARRY, (d) => this.play('parry', d.hero.pos));
    on(Events.HERO_BLOCK, (d) => this.play(d.shield ? 'clang' : 'block', d.hero.pos, { pitch: 0.9 + Math.random() * 0.2 }));
    on(Events.GAME_PAUSE, () => this.ctx.suspend());
    on(Events.GAME_RESUME, () => this.ctx.resume());
    EventBus.on(Events.GAME_OVER, () => { if (this.ready) { this.setThruster(0, 0, null); this.setBeam(false); this.setCharge(0); } });
  }

  update(dt, realDt) {
    if (!this.ready) return;
    const cam = this.game.camera;
    this.listener.pos.copy(cam.position);
    this.listener.right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    // rallentamento: la musica si ovatta
    const slow = GameState.timeScale < 0.6;
    this.musicLP.frequency.setTargetAtTime(slow ? 500 : 700 + this.musicIntensity * 2600, this.ctx.currentTime, 0.1);
  }

  idleUpdate() {
    if (this.ready && this.loops.thruster) this.setThruster(0, 0, null);
  }

  reset() {
    this.bossMode = false;
    this.bpm = 92;
    if (!this.ready) return;
    this.setThruster(0, 0, null);
    this.setBeam(false);
    this.setCharge(0);
  }
}
