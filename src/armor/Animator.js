// Animatore a strati dell'armatura.
//  1. Posa base con dissolvenza incrociata (easing in-out) tra stati di volo.
//  2. Clip cinematografiche a keyframe (anticipazione, azione, recupero) con easing per segmento.
//  3. Moto secondario procedurale: gli arti "trascinano" in base ad accelerazioni e virate,
//     vibrazione da spinta, respiro e oscillazione in hovering.
//  4. Molle del secondo ordine su ogni giunto (risposta con leggero overshoot = follow-through),
//     indipendenti dal framerate. Gli impulsi (rinculo, colpi subiti) agiscono sulla velocità delle molle.
import { POSES } from './Poses.js';
import { CLIPS, EASE } from './Clips.js';

// Parametri delle molle per gruppo di giunti: f = frequenza (Hz), z = smorzamento, r = risposta iniziale.
const SPRING = {
  pelvis: { f: 2.6, z: 0.85, r: 0 },
  spine: { f: 2.8, z: 0.8, r: 0 },
  chest: { f: 2.8, z: 0.8, r: 0 },
  neck: { f: 3.4, z: 0.9, r: 0.2 },
  head: { f: 3.4, z: 0.9, r: 0.2 },
  shoulder: { f: 2.4, z: 0.58, r: 0 },
  elbow: { f: 2.8, z: 0.55, r: 0 },
  wrist: { f: 3.2, z: 0.6, r: 0 },
  hip: { f: 2.2, z: 0.65, r: 0 },
  knee: { f: 2.4, z: 0.62, r: 0 },
  ankle: { f: 2.8, z: 0.7, r: 0 },
};
const ANIMATED = ['pelvis', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR'];
const group = (n) => n.replace(/[LR]$/, '');
const ZERO = [0, 0, 0];

export class Animator {
  constructor(armor) {
    this.armor = armor;
    this.base = 'idle';
    this.prevPose = POSES.idle;
    this.blend = 1;
    this.blendTime = 0.3;
    this.clips = [];
    this.rootY = 0;          // offset verticale del corpo richiesto dalle clip (accovacciarsi, atterrare)
    this.rootPitch = 0;      // inclinazione aggiuntiva richiesta dalle clip
    this.motion = { ax: 0, ay: 0, az: 0, yawRate: 0, thrust: 0, boost: 0, air: false, speed: 0 };
    this.t = 0;
    this.state = {};
    for (const n of ANIMATED) {
      const p = POSES.idle[n] || ZERO;
      this.state[n] = { y: [...p], yd: [0, 0, 0], xp: [...p], s: SPRING[group(n)] };
    }
    this._target = {};
    for (const n of ANIMATED) this._target[n] = [0, 0, 0];
  }

  /** Cambia la posa base con dissolvenza (blendTime in secondi). */
  setBase(name, blendTime = 0.3) {
    if (!POSES[name] || name === this.base) return;
    // Se una dissolvenza è in corso, riparte dalla posa attualmente "visibile".
    this.prevPose = this.blend < 1 ? this._snapshot() : POSES[this.base];
    this.base = name;
    this.blend = 0;
    this.blendTime = Math.max(0.01, blendTime);
  }

  _snapshot() {
    const a = this.prevPose, b = POSES[this.base] || POSES.idle, w = EASE.inOutCubic(this.blend), snap = {};
    for (const n of ANIMATED) {
      const pa = a[n] || ZERO, pb = b[n] || ZERO;
      snap[n] = [0, 1, 2].map((k) => pa[k] + (pb[k] - pa[k]) * w);
    }
    return snap;
  }

  /** Avvia una clip. opts: { hold: resta sull'ultimo keyframe finché non viene fermata, speed } */
  play(name, opts = {}) {
    const def = CLIPS[name];
    if (!def) return null;
    // Una clip dello stesso "canale" sostituisce la precedente con una breve dissolvenza.
    for (const c of this.clips) if (c.def.channel === def.channel && !c.stopping) this._fade(c, 0.12);
    const c = { name, def, t: 0, weight: 0, hold: !!opts.hold, speed: opts.speed || 1, stopping: false, fade: 0 };
    this.clips.push(c);
    return c;
  }
  stop(name, fade = 0.2) { for (const c of this.clips) if (c.name === name) this._fade(c, fade); }
  isPlaying(name) { return this.clips.some((c) => c.name === name && !c.stopping); }
  _fade(c, t) { if (c.stopping) return; c.stopping = true; c.fadeOut = t; c.fade = t; c.stopW = c.weight; }

  /** Impulso su un giunto (rad/s): rinculo, colpo subito, contraccolpo. */
  impulse(name, v) {
    const s = this.state[name];
    if (!s) return;
    s.yd[0] += v[0]; s.yd[1] += v[1]; s.yd[2] += v[2];
  }

  _sampleClip(c, name, baseVal, out) {
    const keys = c.def.keys;
    const t = c.t;
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
    const span = b.t - a.t || 1;
    let u = Math.min(1, Math.max(0, (t - a.t) / span));
    u = (EASE[b.ease || 'inOutSine'])(u);
    const pa = (typeof a.pose === 'string' ? POSES[a.pose] : a.pose)?.[name];
    const pb = (typeof b.pose === 'string' ? POSES[b.pose] : b.pose)?.[name];
    if (!pa && !pb) return false;
    const va = pa || baseVal, vb = pb || baseVal;
    for (let k = 0; k < 3; k++) out[k] = va[k] + (vb[k] - va[k]) * u;
    return true;
  }
  _sampleRoot(c, field) {
    const keys = c.def.keys;
    let i = 0;
    while (i < keys.length - 2 && c.t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
    const u = (EASE[b.ease || 'inOutSine'])(Math.min(1, Math.max(0, (c.t - a.t) / (b.t - a.t || 1))));
    const va = a[field] || 0, vb = b[field] || 0;
    return va + (vb - va) * u;
  }

  update(dt) {
    if (dt <= 0) return;
    this.t += dt;
    // Dissolvenza della posa base (ease in-out).
    this.blend = Math.min(1, this.blend + dt / this.blendTime);
    const bw = EASE.inOutCubic(this.blend);
    const P0 = this.prevPose || POSES.idle, P1 = POSES[this.base] || POSES.idle;

    // Avanzamento delle clip e pesi.
    let freqBoost = 1;
    this.rootY = 0; this.rootPitch = 0;
    for (const c of this.clips) {
      c.t += dt * c.speed;
      if (c.hold) c.t = Math.min(c.t, c.def.dur);
      const fin = c.def.fadeIn ?? 0.08;
      if (c.stopping) c.fade -= dt;
      else c.weight = Math.min(1, c.t / Math.max(0.001, fin));
      if (!c.hold && !c.stopping && c.t >= c.def.dur) this._fade(c, c.def.fadeOut ?? 0.25);
    }
    this.clips = this.clips.filter((c) => !(c.stopping && c.fade <= 0));
    for (const c of this.clips) {
      const w = c.stopping ? c.stopW * EASE.inOutSine(Math.max(0, c.fade / c.fadeOut)) : c.weight;
      c.w = w;
      freqBoost = Math.max(freqBoost, 1 + ((c.def.snap || 1) - 1) * w);
      this.rootY += this._sampleRoot(c, 'rootY') * w;
      this.rootPitch += this._sampleRoot(c, 'rootPitch') * w;
    }

    const m = this.motion;
    const tmp = [0, 0, 0];
    for (const n of ANIMATED) {
      const tg = this._target[n];
      const a = P0[n] || ZERO, b = P1[n] || ZERO;
      for (let k = 0; k < 3; k++) tg[k] = a[k] + (b[k] - a[k]) * bw;
      for (const c of this.clips) {
        if (c.w <= 0.001) continue;
        if (this._sampleClip(c, n, tg, tmp)) for (let k = 0; k < 3; k++) tg[k] += (tmp[k] - tg[k]) * c.w;
      }
    }
    this._secondary(m);

    // Molle del secondo ordine (Euler per asse), stabili a qualsiasi dt.
    for (const n of ANIMATED) {
      const st = this.state[n], tg = this._target[n];
      const f = st.s.f * freqBoost, z = st.s.z, r = st.s.r;
      const w = 2 * Math.PI * f;
      const k1 = z / (Math.PI * f), k2 = 1 / (w * w), k3 = (r * z) / w;
      const k2s = Math.max(k2, (dt * dt) / 2 + (dt * k1) / 2, dt * k1);
      for (let k = 0; k < 3; k++) {
        const xd = (tg[k] - st.xp[k]) / dt;
        st.xp[k] = tg[k];
        st.y[k] += dt * st.yd[k];
        st.yd[k] += (dt * (tg[k] + k3 * xd - st.y[k] - k1 * st.yd[k])) / k2s;
      }
      this.armor.joints[n].rotation.set(st.y[0], st.y[1], st.y[2]);
    }
  }

  // Moto secondario: tutto si somma ai target, le molle lo rendono morbido.
  _secondary(m) {
    const T = this._target, t = this.t;
    const ax = Math.max(-1, Math.min(1, m.ax / 40)), az = Math.max(-1, Math.min(1, m.az / 40)), ay = Math.max(-1, Math.min(1, m.ay / 30));
    const turn = Math.max(-1, Math.min(1, m.yawRate / 2.5));
    if (m.air) {
      // Accelerando in avanti gambe e braccia restano indietro; frenando oscillano in avanti.
      for (const s of ['L', 'R']) {
        const sx = s === 'L' ? 1 : -1;
        T['hip' + s][0] += az * 0.22;
        T['knee' + s][0] += Math.max(0, az) * 0.25 + Math.max(0, -ay) * 0.2;
        T['shoulder' + s][0] += az * 0.18;
        T['shoulder' + s][2] += sx * (-ax * 0.12 + Math.abs(turn) * 0.08);
        // Nelle virate le gambe si aprono verso l'esterno della curva.
        T['hip' + s][2] += turn * 0.14;
        T['elbow' + s][0] -= Math.abs(turn) * 0.12;
      }
      T.spine[2] += -turn * 0.08;
      T.chest[1] += turn * 0.06;
      // Vibrazione da spinta (rumore a seni incommensurabili, mai random per frame).
      const vib = (0.004 + m.boost * 0.012) * m.thrust;
      const nz = (a, b) => Math.sin(t * a + b) * 0.6 + Math.sin(t * a * 1.73 + b * 2.1) * 0.4;
      for (const n of ['shoulderL', 'shoulderR', 'hipL', 'hipR', 'neck']) { T[n][0] += nz(37, n.length) * vib; T[n][2] += nz(29, n.length * 1.3) * vib; }
      // Oscillazione in hovering: le gambe "pedalano" pigramente per mantenere l'assetto.
      const hov = Math.max(0, 1 - m.speed / 25);
      T.hipL[0] += Math.sin(t * 1.3) * 0.05 * hov; T.hipR[0] += Math.sin(t * 1.3 + 2.2) * 0.05 * hov;
      T.kneeL[0] += (Math.sin(t * 1.3 + 0.6) * 0.5 + 0.5) * 0.08 * hov; T.kneeR[0] += (Math.sin(t * 1.3 + 2.8) * 0.5 + 0.5) * 0.08 * hov;
      T.shoulderL[2] += Math.sin(t * 0.9) * 0.03 * hov; T.shoulderR[2] -= Math.sin(t * 0.9 + 1) * 0.03 * hov;
    } else {
      // A terra: piccolo spostamento del peso.
      const sw = Math.sin(t * 0.5);
      T.pelvis[2] += sw * 0.02; T.spine[2] -= sw * 0.015;
      T.hipL[2] -= sw * 0.015; T.hipR[2] -= sw * 0.015;
    }
    // Respiro.
    const br = Math.sin(t * 1.6);
    T.chest[0] += br * 0.012; T.neck[0] -= br * 0.008;
    T.shoulderL[2] += br * 0.01; T.shoulderR[2] -= br * 0.01;
  }
}
