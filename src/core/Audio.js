// Audio interamente sintetizzato con WebAudio: nessun file esterno.
// Bus: master -> limiter -> uscita; sfx e music separati. Gli slider sono elevati al quadrato
// (risposta percettiva) come suggerito dalla skill audio-design.
import { settings } from './Settings.js';
import { clamp } from './MathUtil.js';

class AudioSystem {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.listenerPos = { x: 0, y: 0, z: 0 };
    this.voices = 0;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -10;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.25;
    this.master.connect(this.limiter).connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.music = c.createGain(); this.music.connect(this.master);

    // Riverbero corto per dare spazio alle esplosioni (impulso sintetico).
    this.reverb = c.createConvolver();
    const len = c.sampleRate * 2.2;
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    this.reverb.buffer = ir;
    this.reverbGain = c.createGain(); this.reverbGain.gain.value = 0.25;
    this.reverb.connect(this.reverbGain).connect(this.sfx);

    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    this._makeLoops();
    this.applyVolumes();
    settings.onChange((k) => { if (['master', 'sfx', 'music'].includes(k)) this.applyVolumes(); });
    this.ready = true;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const sq = (v) => v * v;
    this.master.gain.setTargetAtTime(sq(settings.get('master')), t, 0.05);
    this.sfx.gain.setTargetAtTime(sq(settings.get('sfx')), t, 0.05);
    this.music.gain.setTargetAtTime(sq(settings.get('music')) * 0.6, t, 0.05);
  }

  _noiseSource() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = true;
    return s;
  }

  _makeLoops() {
    const c = this.ctx;
    // Propulsori: rumore filtrato passa-banda + ronzio a bassa frequenza.
    this.thr = { src: this._noiseSource(), filter: c.createBiquadFilter(), gain: c.createGain(), hum: c.createOscillator(), humGain: c.createGain() };
    this.thr.filter.type = 'bandpass'; this.thr.filter.frequency.value = 600; this.thr.filter.Q.value = 0.7;
    this.thr.gain.gain.value = 0;
    this.thr.src.connect(this.thr.filter).connect(this.thr.gain).connect(this.sfx);
    this.thr.hum.type = 'sawtooth'; this.thr.hum.frequency.value = 55;
    const humF = c.createBiquadFilter(); humF.type = 'lowpass'; humF.frequency.value = 220;
    this.thr.humGain.gain.value = 0;
    this.thr.hum.connect(humF).connect(this.thr.humGain).connect(this.sfx);
    this.thr.src.start(); this.thr.hum.start();
    // Vento proporzionale alla velocità.
    this.wind = { src: this._noiseSource(), filter: c.createBiquadFilter(), gain: c.createGain() };
    this.wind.filter.type = 'lowpass'; this.wind.filter.frequency.value = 400;
    this.wind.gain.gain.value = 0;
    this.wind.src.connect(this.wind.filter).connect(this.wind.gain).connect(this.sfx);
    this.wind.src.start();
    // Pioggia.
    this.rain = { src: this._noiseSource(), filter: c.createBiquadFilter(), gain: c.createGain() };
    this.rain.filter.type = 'highpass'; this.rain.filter.frequency.value = 2500;
    this.rain.gain.gain.value = 0;
    this.rain.src.connect(this.rain.filter).connect(this.rain.gain).connect(this.sfx);
    this.rain.src.start();
    // Raggio.
    this.beamOsc = c.createOscillator(); this.beamOsc.type = 'sawtooth'; this.beamOsc.frequency.value = 90;
    this.beamOsc2 = c.createOscillator(); this.beamOsc2.type = 'square'; this.beamOsc2.frequency.value = 181;
    this.beamGain = c.createGain(); this.beamGain.gain.value = 0;
    const bf = c.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 1400;
    this.beamOsc.connect(bf); this.beamOsc2.connect(bf); bf.connect(this.beamGain).connect(this.sfx);
    this.beamOsc.start(); this.beamOsc2.start();
    this._music();
  }

  // Musica ambient generativa: pad su progressione minore + pulsazione che cresce in combattimento.
  _music() {
    const c = this.ctx;
    this.musicIntensity = 0;
    this.padFilter = c.createBiquadFilter(); this.padFilter.type = 'lowpass'; this.padFilter.frequency.value = 900; this.padFilter.Q.value = 2;
    this.padGain = c.createGain(); this.padGain.gain.value = 0.12;
    this.padFilter.connect(this.padGain).connect(this.music);
    this.padGain.connect(this.reverb);
    this.padOsc = [];
    for (let i = 0; i < 4; i++) {
      const o = c.createOscillator(); o.type = i % 2 ? 'sawtooth' : 'triangle';
      const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.detune.value = 9;
      const g = c.createGain(); g.gain.value = 0.18;
      o.connect(g); o2.connect(g); g.connect(this.padFilter);
      o.start(); o2.start();
      this.padOsc.push([o, o2]);
    }
    this.pulseGain = c.createGain(); this.pulseGain.gain.value = 0;
    this.pulseGain.connect(this.music);
    const chords = [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [40, 47, 52, 55]];
    let ci = 0;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const setChord = () => {
      const t = c.currentTime;
      chords[ci].forEach((m, i) => {
        this.padOsc[i][0].frequency.setTargetAtTime(mtof(m), t, 0.8);
        this.padOsc[i][1].frequency.setTargetAtTime(mtof(m), t, 0.8);
      });
      this.root = mtof(chords[ci][0] - 12);
      ci = (ci + 1) % chords.length;
    };
    setChord();
    setInterval(setChord, 8000);
    // Pulsazione ritmica (basso) programmata a 120 bpm.
    let next = c.currentTime + 0.1;
    const step = 0.25;
    let n = 0;
    const sched = () => {
      while (next < c.currentTime + 0.3) {
        const amp = this.musicIntensity;
        if (amp > 0.02) {
          const o = c.createOscillator(); o.type = 'sawtooth';
          o.frequency.value = this.root * (n % 8 === 6 ? 1.5 : 1);
          const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300 + 900 * amp;
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, next);
          g.gain.exponentialRampToValueAtTime(0.25 * amp, next + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, next + step * 0.9);
          o.connect(f).connect(g).connect(this.pulseGain);
          o.start(next); o.stop(next + step);
          if (n % 4 === 0) this._kick(next, amp);
        }
        next += step; n++;
      }
    };
    this.pulseGain.gain.value = 1;
    setInterval(sched, 100);
  }

  _kick(t, amp) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const g = c.createGain();
    g.gain.setValueAtTime(0.5 * amp, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(this.pulseGain); o.start(t); o.stop(t + 0.3);
  }

  setMusicIntensity(v) { this.musicIntensity = clamp(v, 0, 1); }
  setMusicMood(menu) {
    if (!this.ctx) return;
    this.padFilter.frequency.setTargetAtTime(menu ? 700 : 1100, this.ctx.currentTime, 1);
  }

  // Aggiorna i loop continui (chiamato ogni frame).
  updateLoops({ thrust = 0, speed = 0, boost = 0, beam = 0, rain = 0 } = {}) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.thr.gain.gain.setTargetAtTime(0.05 + thrust * 0.22 + boost * 0.25, t, 0.08);
    this.thr.filter.frequency.setTargetAtTime(400 + thrust * 600 + boost * 900, t, 0.1);
    this.thr.humGain.gain.setTargetAtTime(thrust * 0.12 + boost * 0.1, t, 0.1);
    this.thr.hum.frequency.setTargetAtTime(48 + thrust * 20 + boost * 30, t, 0.1);
    const w = clamp(speed / 160, 0, 1);
    this.wind.gain.gain.setTargetAtTime(w * w * 0.5, t, 0.15);
    this.wind.filter.frequency.setTargetAtTime(300 + w * 2200, t, 0.15);
    this.beamGain.gain.setTargetAtTime(beam * 0.2, t, 0.05);
    this.rain.gain.gain.setTargetAtTime(rain * 0.12, t, 0.5);
  }
  silenceLoops() { this.updateLoops({ thrust: -0.25 }); }

  setListener(p) { this.listenerPos = p; }
  _att(pos) {
    if (!pos) return 1;
    const dx = pos.x - this.listenerPos.x, dy = pos.y - this.listenerPos.y, dz = pos.z - this.listenerPos.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return clamp(1 / (1 + d / 60), 0, 1);
  }

  _tone({ freq = 440, end = null, dur = 0.2, type = 'sine', vol = 0.2, delay = 0, filter = null, reverb = false }) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (end) o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) { const f = c.createBiquadFilter(); f.type = filter.type; f.frequency.value = filter.freq; node.connect(f); node = f; }
    node.connect(g).connect(this.sfx);
    if (reverb) g.connect(this.reverb);
    o.start(t); o.stop(t + dur + 0.05);
  }
  _noise({ dur = 0.3, vol = 0.3, type = 'lowpass', freq = 1200, end = null, delay = 0, reverb = false }) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (end) f.frequency.exponentialRampToValueAtTime(end, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfx);
    if (reverb) g.connect(this.reverb);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  play(name, pos = null, scale = 1) {
    if (!this.ready) return;
    const a = this._att(pos) * scale;
    if (a < 0.02) return;
    switch (name) {
      case 'repulsor':
        this._tone({ freq: 1400, end: 300, dur: 0.16, type: 'sawtooth', vol: 0.09 * a, filter: { type: 'lowpass', freq: 3000 } });
        this._noise({ dur: 0.12, vol: 0.12 * a, type: 'bandpass', freq: 2400, end: 600 });
        break;
      case 'enemyShot':
        this._tone({ freq: 520, end: 160, dur: 0.22, type: 'square', vol: 0.06 * a, filter: { type: 'lowpass', freq: 1800 } });
        break;
      case 'hit':
        this._noise({ dur: 0.08, vol: 0.18 * a, type: 'highpass', freq: 1800 });
        this._tone({ freq: 220, end: 90, dur: 0.1, type: 'square', vol: 0.06 * a });
        break;
      case 'hurt':
        this._noise({ dur: 0.25, vol: 0.3, type: 'lowpass', freq: 900, end: 200 });
        this._tone({ freq: 140, end: 60, dur: 0.3, type: 'sawtooth', vol: 0.12 });
        break;
      case 'explosion': {
        const big = scale > 1.5;
        this._noise({ dur: big ? 2.4 : 1.2, vol: Math.min(0.9, 0.55 * a), type: 'lowpass', freq: big ? 900 : 1400, end: 60, reverb: true });
        this._tone({ freq: big ? 70 : 110, end: 28, dur: big ? 1.6 : 0.8, type: 'sine', vol: Math.min(0.8, 0.45 * a) });
        break;
      }
      case 'missileLaunch':
        this._noise({ dur: 0.7, vol: 0.2 * a, type: 'bandpass', freq: 900, end: 3000 });
        this._tone({ freq: 300, end: 900, dur: 0.3, type: 'triangle', vol: 0.05 * a });
        break;
      case 'lock':
        this._tone({ freq: 1320, dur: 0.06, type: 'square', vol: 0.05 });
        break;
      case 'locked':
        this._tone({ freq: 1760, dur: 0.12, type: 'square', vol: 0.06 });
        this._tone({ freq: 1760, dur: 0.12, type: 'square', vol: 0.06, delay: 0.14 });
        break;
      case 'beamStart':
        this._tone({ freq: 80, end: 600, dur: 0.6, type: 'sawtooth', vol: 0.15, filter: { type: 'lowpass', freq: 2000 } });
        this._noise({ dur: 0.8, vol: 0.25, type: 'bandpass', freq: 600, end: 3000 });
        break;
      case 'takeoff':
        this._noise({ dur: 1.4, vol: 0.45, type: 'lowpass', freq: 400, end: 2400, reverb: true });
        this._tone({ freq: 60, end: 140, dur: 1.2, type: 'sawtooth', vol: 0.15, filter: { type: 'lowpass', freq: 400 } });
        break;
      case 'boom':
        this._noise({ dur: 1.6, vol: 0.6, type: 'lowpass', freq: 500, end: 40, reverb: true });
        this._tone({ freq: 55, end: 25, dur: 1.2, type: 'sine', vol: 0.6 });
        break;
      case 'land':
        this._noise({ dur: 0.5, vol: 0.4 * a, type: 'lowpass', freq: 600, end: 80 });
        this._tone({ freq: 90, end: 40, dur: 0.4, type: 'sine', vol: 0.4 * a });
        break;
      case 'impact':
        this._noise({ dur: 0.35, vol: 0.4 * a, type: 'lowpass', freq: 1200, end: 150 });
        this._tone({ freq: 180, end: 60, dur: 0.25, type: 'square', vol: 0.12 * a });
        break;
      case 'servo':
        this._tone({ freq: 380, end: 620, dur: 0.35, type: 'sawtooth', vol: 0.05, filter: { type: 'lowpass', freq: 1200 } });
        this._noise({ dur: 0.2, vol: 0.06, type: 'bandpass', freq: 3000, delay: 0.3 });
        this._tone({ freq: 140, dur: 0.08, type: 'square', vol: 0.08, delay: 0.32 });
        break;
      case 'powerup':
        [523, 659, 784, 1046].forEach((f, i) => this._tone({ freq: f, dur: 0.35, type: 'triangle', vol: 0.06, delay: i * 0.08, reverb: true }));
        break;
      case 'step':
        // Passo dell'armatura: tonfo metallico con servo.
        this._tone({ freq: 70, end: 45, dur: 0.16, type: 'sine', vol: 0.22 * a });
        this._noise({ dur: 0.09, vol: 0.1 * a, type: 'bandpass', freq: 2200, end: 900 });
        this._tone({ freq: 520 + Math.random() * 80, end: 380, dur: 0.07, type: 'square', vol: 0.025 * a, filter: { type: 'lowpass', freq: 1600 } });
        break;
      case 'boostStart':
        this._noise({ dur: 0.9, vol: 0.35, type: 'bandpass', freq: 500, end: 3500, reverb: true });
        this._tone({ freq: 90, end: 220, dur: 0.6, type: 'sawtooth', vol: 0.12, filter: { type: 'lowpass', freq: 600 } });
        break;
      case 'whoosh':
        this._noise({ dur: 0.5, vol: 0.3, type: 'bandpass', freq: 1800, end: 500 });
        break;
      case 'spool':
        this._tone({ freq: 120, end: 900, dur: 0.35, type: 'sawtooth', vol: 0.06, filter: { type: 'lowpass', freq: 1500 } });
        this._noise({ dur: 0.35, vol: 0.12, type: 'bandpass', freq: 400, end: 2000 });
        break;
      case 'comm':
        this._tone({ freq: 1760, dur: 0.05, type: 'sine', vol: 0.05 });
        this._tone({ freq: 2350, dur: 0.07, type: 'sine', vol: 0.04, delay: 0.06 });
        this._noise({ dur: 0.12, vol: 0.03, type: 'bandpass', freq: 3000, delay: 0.02 });
        break;
      case 'ui':
        this._tone({ freq: 1250, dur: 0.05, type: 'triangle', vol: 0.05 });
        break;
      case 'uiSelect':
        this._tone({ freq: 880, dur: 0.08, type: 'triangle', vol: 0.06 });
        this._tone({ freq: 1320, dur: 0.12, type: 'triangle', vol: 0.06, delay: 0.06 });
        break;
      case 'ring':
        this._tone({ freq: 990, dur: 0.25, type: 'sine', vol: 0.12, reverb: true });
        this._tone({ freq: 1480, dur: 0.3, type: 'sine', vol: 0.08, delay: 0.05, reverb: true });
        break;
      case 'objective':
        [660, 880, 1320].forEach((f, i) => this._tone({ freq: f, dur: 0.25, type: 'sine', vol: 0.08, delay: i * 0.1, reverb: true }));
        break;
      case 'warning':
        this._tone({ freq: 880, dur: 0.12, type: 'square', vol: 0.05 });
        this._tone({ freq: 660, dur: 0.12, type: 'square', vol: 0.05, delay: 0.15 });
        break;
      case 'thunder':
        this._noise({ dur: 3.5, vol: 0.5 * scale, type: 'lowpass', freq: 300, end: 40, reverb: true });
        this._tone({ freq: 45, end: 25, dur: 2.5, type: 'sine', vol: 0.25 * scale });
        break;
      case 'rescue':
        [784, 988, 1175].forEach((f, i) => this._tone({ freq: f, dur: 0.3, type: 'triangle', vol: 0.07, delay: i * 0.09 }));
        break;
      case 'bossRoar':
        this._tone({ freq: 70, end: 40, dur: 2.2, type: 'sawtooth', vol: 0.3, filter: { type: 'lowpass', freq: 500 } });
        this._noise({ dur: 2.2, vol: 0.3, type: 'bandpass', freq: 300, end: 120, reverb: true });
        break;
    }
  }
}

export const audio = new AudioSystem();
