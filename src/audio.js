// Effetti sonori sintetizzati con WebAudio: nessun file audio esterno.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.8;   // 0..1, dalle impostazioni
  }

  get level() { return this.muted ? 0 : 0.7 * this.volume; }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.05);
  }

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.level;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(ctx.destination);

    // buffer di rumore bianco condiviso
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // propulsori: rumore filtrato in loop + rombo basso
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.thrFilter = ctx.createBiquadFilter();
    this.thrFilter.type = 'bandpass';
    this.thrFilter.frequency.value = 500;
    this.thrFilter.Q.value = 0.7;
    this.thrGain = ctx.createGain();
    this.thrGain.gain.value = 0;
    src.connect(this.thrFilter).connect(this.thrGain).connect(this.master);
    src.start();
    const rumble = ctx.createOscillator();
    rumble.type = 'sawtooth';
    rumble.frequency.value = 48;
    const rf = ctx.createBiquadFilter();
    rf.type = 'lowpass';
    rf.frequency.value = 160;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    rumble.connect(rf).connect(this.rumbleGain).connect(this.master);
    rumble.start();
    this.rumble = rumble;

    // raggio pettorale
    const beam = ctx.createOscillator();
    beam.type = 'sawtooth';
    beam.frequency.value = 110;
    const beam2 = ctx.createOscillator();
    beam2.type = 'square';
    beam2.frequency.value = 221;
    const bf = ctx.createBiquadFilter();
    bf.type = 'lowpass';
    bf.frequency.value = 1400;
    this.beamGain = ctx.createGain();
    this.beamGain.gain.value = 0;
    beam.connect(bf);
    beam2.connect(bf);
    bf.connect(this.beamGain).connect(this.master);
    beam.start();
    beam2.start();
    this.beamOsc = beam;

    // vento ad alta velocità
    const wsrc = ctx.createBufferSource();
    wsrc.buffer = this.noise;
    wsrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 300;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wsrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wsrc.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  suspend() { if (this.ctx) this.ctx.suspend(); }
  resume() { if (this.ctx) this.ctx.resume(); }

  setLoops(thrust, boost, speed, beam) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.thrGain.gain.setTargetAtTime(0.05 + thrust * 0.16 + boost * 0.12, t, 0.08);
    this.thrFilter.frequency.setTargetAtTime(380 + thrust * 500 + boost * 900, t, 0.1);
    this.rumbleGain.gain.setTargetAtTime(thrust * 0.12 + boost * 0.18, t, 0.1);
    this.rumble.frequency.setTargetAtTime(42 + boost * 22, t, 0.2);
    const w = Math.min(1, Math.max(0, (speed - 20) / 120));
    this.windGain.gain.setTargetAtTime(w * 0.22, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(250 + w * 1500, t, 0.15);
    this.beamGain.gain.setTargetAtTime(beam ? 0.09 : 0, t, 0.04);
    if (beam) this.beamOsc.frequency.setTargetAtTime(105 + Math.random() * 12, t, 0.02);
  }

  _env(node, peak, attack, decay, t0) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
    node.connect(g).connect(this.master);
    return g;
  }

  _noise(t0, dur) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.start(t0, Math.random() * 1.5, dur + 0.1);
    return s;
  }

  _vol(dist) { return Math.max(0, 1 - dist / 700); }

  repulsor() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(1500, t);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.2);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2600;
    o.connect(f);
    this._env(f, 0.16, 0.005, 0.22, t);
    o.start(t);
    o.stop(t + 0.3);
    const n = this._noise(t, 0.08);
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'highpass';
    nf.frequency.value = 3000;
    n.connect(nf);
    this._env(nf, 0.08, 0.002, 0.07, t);
  }

  missile() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const n = this._noise(t, 0.6);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.5);
    n.connect(f);
    this._env(f, 0.35, 0.02, 0.55, t);
  }

  explosion(dist = 0, big = false) {
    if (!this.ctx) return;
    const v = this._vol(dist) * (big ? 1.0 : 0.75);
    if (v <= 0.01) return;
    const t = this.ctx.currentTime;
    const dur = big ? 1.6 : 1.0;
    const n = this._noise(t, dur);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1800, t);
    f.frequency.exponentialRampToValueAtTime(90, t + dur);
    n.connect(f);
    this._env(f, 0.9 * v, 0.005, dur, t);
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.6);
    this._env(o, 0.7 * v, 0.005, 0.7, t);
    o.start(t);
    o.stop(t + 0.8);
  }

  enemyShot(dist) {
    if (!this.ctx) return;
    const v = this._vol(dist);
    if (v <= 0.02) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(720, t);
    o.frequency.exponentialRampToValueAtTime(240, t + 0.12);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    o.connect(f);
    this._env(f, 0.07 * v, 0.003, 0.13, t);
    o.start(t);
    o.stop(t + 0.2);
  }

  hurt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(140, t);
    o.frequency.linearRampToValueAtTime(90, t + 0.15);
    this._env(o, 0.18, 0.003, 0.18, t);
    o.start(t);
    o.stop(t + 0.25);
  }

  hitConfirm() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1900, t);
    this._env(o, 0.06, 0.002, 0.05, t);
    o.start(t);
    o.stop(t + 0.1);
  }

  chime(notes = [660, 880, 1320], step = 0.07, vol = 0.12) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    notes.forEach((fr, i) => {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = fr;
      this._env(o, vol, 0.005, 0.35, t + i * step);
      o.start(t + i * step);
      o.stop(t + i * step + 0.45);
    });
  }

  pickup() { this.chime([660, 990, 1320]); }
  ring() { this.chime([880, 1175], 0.06, 0.14); }
  fanfare() { this.chime([523, 659, 784, 1046, 1318], 0.11, 0.15); }
  alert() { this.chime([440, 330, 440, 330], 0.14, 0.1); }

  boom() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(80, t);
    o.frequency.exponentialRampToValueAtTime(30, t + 0.5);
    this._env(o, 0.6, 0.005, 0.6, t);
    o.start(t);
    o.stop(t + 0.7);
    const n = this._noise(t, 0.4);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    n.connect(f);
    this._env(f, 0.5, 0.005, 0.4, t);
  }
}
