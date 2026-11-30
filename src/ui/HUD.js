// HUD olografico del casco. Le parti numeriche si aggiornano a 15 Hz; marker, mirino e radar ogni frame.
import * as THREE from 'three';
import { bus } from '../core/Events.js';
import { settings } from '../core/Settings.js';
import { save } from '../core/Save.js';
import { clamp, lerp } from '../core/MathUtil.js';
import { voice } from '../core/Voice.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();

export class HUD {
  constructor(game) {
    this.g = game;
    this.el = $('hud');
    this.compass = $('compass-canvas').getContext('2d');
    this.gauge = $('gauge-canvas').getContext('2d');
    this.radar = $('radar-canvas').getContext('2d');
    this.reticle = $('reticle');
    this.lockRing = $('lock-ring');
    this.markersEl = $('markers');
    this.markerPool = [];
    this.textTimer = 0;
    this.sweep = 0;
    this.hitTimer = 0;
    this.dmgTimer = 0;
    this.subQueue = [];
    this.subTimer = 0;
    this.fpsAcc = 0; this.fpsN = 0;
    this.warnings = new Map();
    this.objectiveMarkers = [];
    bus.on('hitConfirm', () => { this.hitTimer = 0.15; });
    bus.on('playerHit', ({ fromPos }) => this._damageDir(fromPos));
  }

  show(v) { this.el.classList.toggle('hidden', !v); }

  setObjective(title, text, progress = null) {
    $('obj-title').textContent = title || '';
    $('obj-text').textContent = text || '';
    $('obj-progress').parentElement.style.display = progress === null ? 'none' : 'block';
    if (progress !== null) $('obj-progress').style.width = `${clamp(progress, 0, 1) * 100}%`;
  }

  /**
   * Fa parlare A.U.R.A. opts: { emotion, prio } — prio 0 = chiacchiera (scartata se è già occupata),
   * 1 = normale, 2 = importante (passa davanti), 3 = critica (interrompe la frase in corso).
   */
  say(text, dur = 4, opts = {}) {
    const prio = opts.prio ?? 1, item = { text, dur, emotion: opts.emotion || 'neutral', prio };
    if (prio === 0 && (this.subQueue.length || this.subTimer > 0)) return false;
    if (prio >= 2) {
      this.subQueue = this.subQueue.filter((q) => q.prio >= prio);
      const i = this.subQueue.findIndex((q) => q.prio < prio);
      this.subQueue.splice(i < 0 ? this.subQueue.length : i, 0, item);
      if (prio >= 3 && this.subTimer > 0) { voice.stop(); this.subTimer = 0; }
    } else {
      if (this.subQueue.length > 3) this.subQueue.shift();
      this.subQueue.push(item);
    }
    return true;
  }
  get busy() { return this.subTimer > 0 || this.subQueue.length > 0; }
  toast(text) {
    const d = document.createElement('div');
    d.className = 'toast'; d.textContent = text;
    $('toasts').appendChild(d);
    setTimeout(() => d.remove(), 1400);
  }
  warn(key, text, on, amber = false) {
    const ex = this.warnings.get(key);
    if (on && !ex) {
      const d = document.createElement('div');
      d.className = 'warning' + (amber ? ' amber' : '');
      d.textContent = text;
      $('warnings').appendChild(d);
      this.warnings.set(key, d);
    } else if (!on && ex) { ex.remove(); this.warnings.delete(key); }
  }
  clearAll() {
    for (const k of [...this.warnings.keys()]) this.warn(k, '', false);
    this.subQueue = []; this.subTimer = 0;
    voice.stop();
    $('subtitles').style.opacity = 0;
    this.objectiveMarkers = [];
    $('toasts').innerHTML = '';
  }

  _damageDir(fromPos) {
    this.dmgTimer = 0.9;
    if (!fromPos) { this.dmgAngle = null; return; }
    const g = this.g;
    _v.copy(fromPos).sub(g.player.pos);
    const ang = Math.atan2(_v.x, _v.z);
    // Angolo rispetto alla direzione della camera.
    this.dmgAngle = -(ang - (g.rig.yaw + Math.PI));
  }

  _marker(i) {
    if (!this.markerPool[i]) {
      const m = document.createElement('div');
      m.className = 'marker';
      m.innerHTML = '<div class="box"></div><div class="arrow"></div><div class="diamond"></div><div class="info"></div><div class="hpbar"><div></div></div>';
      this.markersEl.appendChild(m);
      this.markerPool[i] = { el: m, box: m.querySelector('.box'), info: m.querySelector('.info'), hp: m.querySelector('.hpbar div'), hpWrap: m.querySelector('.hpbar'), arrow: m.querySelector('.arrow'), diamond: m.querySelector('.diamond'), last: '' };
    }
    return this.markerPool[i];
  }

  update(dt) {
    const g = this.g, p = g.player, cam = g.camera, w = innerWidth, h = innerHeight;
    this.textTimer -= dt;
    this.sweep = (this.sweep + dt * 2.2) % (Math.PI * 2);

    // FPS.
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc > 0.5) {
      $('fps').textContent = settings.get('showFps') ? `${Math.round(this.fpsN / this.fpsAcc)} FPS · ${g.renderSys.internalResolution().join('×')}` : '';
      this.fpsAcc = 0; this.fpsN = 0;
    }

    if (this.textTimer <= 0) {
      this.textTimer = 1 / 15;
      const kmh = p.speed * 3.6;
      $('speed-val').textContent = String(Math.round(kmh)).padStart(4, '0');
      $('mach-val').textContent = `MACH ${(p.speed / 343).toFixed(2)}`;
      $('mode-val').textContent = !p.alive ? 'GUASTO' : p.state === 'ground' ? 'A TERRA' : p.braking ? 'FRENATA' : p.boosting ? 'BOOST' : p.speed > 28 ? 'VOLO' : 'STAZIONARIO';
      $('alt-val').textContent = String(Math.max(0, Math.round(p.altitude))).padStart(4, '0');
      $('vs-val').textContent = `V/S ${p.vel.y >= 0 ? '+' : ''}${p.vel.y.toFixed(1)} m/s`;
      const hpF = p.hp / p.maxHp;
      $('hp-val').textContent = `${Math.round(hpF * 100)}%`;
      const col = hpF > 0.6 ? 'rgba(127,233,255,0.25)' : hpF > 0.3 ? 'rgba(242,193,78,0.45)' : 'rgba(255,77,77,0.55)';
      const stroke = hpF > 0.6 ? '#7fe9ff' : hpF > 0.3 ? '#f2c14e' : '#ff4d4d';
      for (const id of ['suit-head', 'suit-torso', 'suit-arml', 'suit-armr', 'suit-legl', 'suit-legr']) {
        const e = $(id); e.style.fill = col; e.style.stroke = stroke;
      }
      const W = g.weapons;
      this._sys('sys-rep', p.energy < 1.2 ? 'bad' : '', p.energy < 1.2 ? 'NO ENERGIA' : 'OK');
      this._sys('sys-thr', p.overheated ? 'bad' : p.heat > 70 ? 'warn' : '', p.overheated ? 'SURRISC.' : `${Math.round(p.heat)}%`);
      this._sys('sys-mis', W.missiles === 0 ? 'warn' : '', `${W.missiles}/${p.stats.missileCap}`);
      this._sys('sys-beam', W.beamActive ? 'warn' : W.beamReady ? '' : 'warn', W.beamActive ? 'ATTIVO' : W.beamReady ? 'PRONTO' : `${Math.ceil(W.beamCd)} s`);
      this._sys('sys-cr', '', String(save.data.credits + (g.mission?.earned || 0)));
      this.warn('heat', 'SURRISCALDAMENTO PROPULSORI', p.overheated);
      this.warn('energy', 'ENERGIA REATTORE BASSA', p.energy < p.maxEnergy * 0.15, true);
      this.warn('hp', 'INTEGRITÀ CRITICA', p.alive && hpF < 0.25);
      const incoming = g.projectiles.missiles.some((m) => m.alive && m.enemy && m.pos.distanceTo(p.pos) < 220);
      this.warn('missile', 'MISSILE IN ARRIVO', incoming);
      this.warn('alt', 'QUOTA MASSIMA', p.pos.y > 2500, true);
      this.warn('bounds', 'LIMITE AREA OPERATIVA', Math.max(Math.abs(p.pos.x), Math.abs(p.pos.z)) > 3900, true);
    }

    // I canvas 2D si ridisegnano a 30 Hz: risparmio di CPU senza differenze visibili.
    this.canvasT = (this.canvasT || 0) - dt;
    if (this.canvasT <= 0) {
      this.canvasT = 1 / 30;
      this._drawCompass(g.rig.yaw);
      this._drawGauges(p);
      this._drawRadar(p, g.rig.yaw);
    }
    this._updateMarkers(cam, w, h);

    // Mirino.
    this.hitTimer -= dt;
    this.reticle.classList.toggle('hit', this.hitTimer > 0);
    const W = g.weapons;
    const locking = W.locking;
    this.reticle.classList.toggle('locking', locking);
    if (locking) {
      const f = W.locks.length / Math.max(1, W.missiles);
      const c = 2 * Math.PI * 28;
      this.lockRing.style.strokeDasharray = `${c * f} ${c}`;
    }
    // Indicatore direzione danno.
    this.dmgTimer -= dt;
    const dd = $('damage-dir');
    if (this.dmgTimer > 0 && this.dmgAngle != null) {
      dd.style.opacity = Math.min(1, this.dmgTimer * 2);
      dd.style.transform = `rotate(${this.dmgAngle}rad)`;
    } else dd.style.opacity = 0;
    // Sottotitoli dell'assistente.
    this.subTimer -= dt;
    const sub = $('subtitles');
    if (this.subTimer <= 0) {
      if (this.subQueue.length) {
        const s = this.subQueue.shift();
        sub.innerHTML = `<b>A.U.R.A.</b><span class="wave"><i></i><i></i><i></i><i></i><i></i></span> ${s.text}`;
        sub.className = 'speaking emo-' + s.emotion;
        sub.style.opacity = 1;
        // Con la voce attiva il sottotitolo resta finché A.U.R.A. non ha finito di parlare.
        const id = (this.subId = (this.subId || 0) + 1);
        const spoken = voice.speak(s.text, { emotion: s.emotion, onend: () => { if (this.subId === id) { this.subTimer = Math.min(this.subTimer, 0.6); sub.classList.remove('speaking'); } } });
        this.subTimer = spoken ? Math.max(s.dur, 30) : s.dur;
      } else sub.style.opacity = 0;
    }
  }

  _sys(id, cls, text) {
    const e = $(id);
    e.className = 'sys ' + cls;
    const b = e.querySelector('b');
    if (b.textContent !== text) b.textContent = text;
  }

  _drawCompass(yaw) {
    const c = this.compass, W = 640, H = 44;
    c.clearRect(0, 0, W, H);
    // Heading: 0° = nord (-Z).
    let hdg = (-yaw * 180) / Math.PI;
    hdg = ((hdg % 360) + 360) % 360;
    c.strokeStyle = 'rgba(127,233,255,0.8)';
    c.fillStyle = 'rgba(190,245,255,0.95)';
    c.font = '600 15px Rajdhani, sans-serif';
    c.textAlign = 'center';
    const pxPerDeg = 4;
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
    for (let d = Math.floor(hdg - 80); d <= hdg + 80; d++) {
      if (d % 5) continue;
      const x = W / 2 + (d - hdg) * pxPerDeg;
      const dn = ((d % 360) + 360) % 360;
      const alpha = 1 - Math.abs(x - W / 2) / (W / 2);
      c.globalAlpha = alpha;
      const major = dn % 15 === 0;
      c.beginPath(); c.moveTo(x, H - 4); c.lineTo(x, H - (major ? 16 : 10)); c.stroke();
      if (names[dn] !== undefined) c.fillText(names[dn], x, 16);
      else if (major) { c.globalAlpha = alpha * 0.7; c.fillText(String(dn).padStart(3, '0'), x, 16); }
    }
    c.globalAlpha = 1;
    c.fillStyle = '#f2c14e';
    c.beginPath(); c.moveTo(W / 2 - 6, H); c.lineTo(W / 2 + 6, H); c.lineTo(W / 2, H - 9); c.fill();
    // Obiettivi sulla bussola.
    for (const o of this.objectiveMarkers) {
      const p = this.g.player.pos;
      const ang = Math.atan2(o.pos.x - p.x, -(o.pos.z - p.z)) * 180 / Math.PI;
      let rel = ((ang - hdg + 540) % 360) - 180;
      if (Math.abs(rel) > 80) rel = Math.sign(rel) * 80;
      const x = W / 2 + rel * pxPerDeg;
      c.fillStyle = '#f2c14e';
      c.beginPath(); c.moveTo(x, 22); c.lineTo(x + 5, 27); c.lineTo(x, 32); c.lineTo(x - 5, 27); c.fill();
    }
  }

  _arc(c, cx, cy, r, f, col, start, span, width = 8) {
    c.lineWidth = width;
    c.strokeStyle = 'rgba(127,233,255,0.15)';
    c.beginPath(); c.arc(cx, cy, r, start, start + span); c.stroke();
    c.strokeStyle = col;
    c.shadowColor = col; c.shadowBlur = 8;
    c.beginPath(); c.arc(cx, cy, r, start, start + span * clamp(f, 0, 1)); c.stroke();
    c.shadowBlur = 0;
  }

  _drawGauges(p) {
    const c = this.gauge;
    c.clearRect(0, 0, 300, 170);
    const ef = p.energy / p.maxEnergy;
    const hf = p.heat / 100;
    this._arc(c, 85, 95, 62, ef, ef < 0.2 ? '#ff4d4d' : '#7fe9ff', Math.PI * 0.8, Math.PI * 1.4, 9);
    this._arc(c, 215, 95, 62, hf, p.overheated ? '#ff4d4d' : hf > 0.7 ? '#f2c14e' : '#ffb070', Math.PI * 0.8, Math.PI * 1.4, 9);
    c.textAlign = 'center';
    c.fillStyle = '#eafaff';
    c.font = '700 26px Orbitron, sans-serif';
    c.fillText(Math.round(ef * 100), 85, 104);
    c.fillText(Math.round(p.heat), 215, 104);
    c.font = '600 13px Rajdhani, sans-serif';
    c.fillStyle = 'rgba(190,245,255,0.85)';
    c.fillText('ENERGIA %', 85, 126);
    c.fillText('TEMP. PROPULSORI', 215, 126);
    c.fillText('REATTORE ARC', 85, 150);
    c.fillText(p.overheated ? 'RAFFREDDAMENTO' : 'NOMINALE', 215, 150);
  }

  _drawRadar(p, yaw) {
    const c = this.radar, S = 360, R = 170, cx = S / 2, cy = S / 2;
    const range = 900;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fillStyle = 'rgba(4,18,28,0.55)'; c.fill();
    c.strokeStyle = 'rgba(127,233,255,0.35)'; c.lineWidth = 2;
    for (const f of [1, 0.66, 0.33]) { c.beginPath(); c.arc(cx, cy, R * f, 0, Math.PI * 2); c.stroke(); }
    c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
    // Fascio rotante.
    const grd = c.createConicGradient ? c.createConicGradient(this.sweep, cx, cy) : null;
    if (grd) {
      grd.addColorStop(0, 'rgba(127,233,255,0.35)'); grd.addColorStop(0.08, 'rgba(127,233,255,0)'); grd.addColorStop(1, 'rgba(127,233,255,0)');
      c.fillStyle = grd; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    }
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.clip();
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const toRadar = (x, z) => {
      const dx = x - p.pos.x, dz = z - p.pos.z;
      // Ruota in modo che "avanti" (direzione camera) sia in alto.
      const rx = dx * cos - dz * sin;
      const rz = dx * sin + dz * cos;
      return [cx + (rx / range) * R, cy + (rz / range) * R];
    };
    const blip = (x, z, col, size, shape = 'dot', dy = 0) => {
      let [bx, by] = toRadar(x, z);
      const d = Math.hypot(bx - cx, by - cy);
      if (d > R - 6) { bx = cx + ((bx - cx) / d) * (R - 6); by = cy + ((by - cy) / d) * (R - 6); }
      c.fillStyle = col; c.shadowColor = col; c.shadowBlur = 10;
      c.beginPath();
      if (shape === 'diamond') { c.moveTo(bx, by - size); c.lineTo(bx + size, by); c.lineTo(bx, by + size); c.lineTo(bx - size, by); }
      else if (shape === 'tri') { const up = dy > 0; c.moveTo(bx, by + (up ? -size : size)); c.lineTo(bx + size, by + (up ? size : -size)); c.lineTo(bx - size, by + (up ? size : -size)); }
      else c.arc(bx, by, size, 0, Math.PI * 2);
      c.fill();
    };
    for (const e of this.g.enemies.list) {
      if (!e.alive) continue;
      const dy = e.pos.y - p.pos.y;
      blip(e.pos.x, e.pos.z, '#ff4d4d', e.type === 'titan' ? 11 : e.type === 'drone' ? 6 : 8, Math.abs(dy) > 25 ? 'tri' : 'dot', dy);
    }
    for (const m of this.g.projectiles.missiles) if (m.alive && m.enemy) blip(m.pos.x, m.pos.z, '#ffb070', 4);
    for (const o of this.objectiveMarkers) blip(o.pos.x, o.pos.z, o.friendly ? '#6dffa8' : '#f2c14e', 8, 'diamond');
    c.shadowBlur = 0;
    c.restore();
    c.fillStyle = '#eafaff';
    c.beginPath(); c.moveTo(cx, cy - 9); c.lineTo(cx + 7, cy + 7); c.lineTo(cx, cy + 3); c.lineTo(cx - 7, cy + 7); c.fill();
  }

  _updateMarkers(cam, w, h) {
    const g = this.g;
    let i = 0;
    const camPos = cam.position;
    const W = g.weapons;
    const place = (m, worldPos, cls, label, hpF, size) => {
      _v.copy(worldPos).project(cam);
      const behind = _v.z > 1;
      let x = (_v.x * 0.5 + 0.5) * w, y = (-_v.y * 0.5 + 0.5) * h;
      let off = behind || x < 0 || x > w || y < 0 || y > h;
      let rot = 0;
      if (off) {
        // Indicatore a bordo schermo.
        let dx = x - w / 2, dy = y - h / 2;
        if (behind) { dx = -dx; dy = -dy; }
        const ang = Math.atan2(dy, dx);
        const r = Math.min(w, h) * 0.42;
        x = w / 2 + Math.cos(ang) * r; y = h / 2 + Math.sin(ang) * r;
        rot = ang + Math.PI / 2;
      }
      const cl = 'marker ' + cls + (off ? ' offscreen' : '');
      if (m.el.className !== cl) m.el.className = cl;
      m.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      m.arrow.style.transform = `rotate(${rot}rad)`;
      if (m.last !== label) { m.info.textContent = label; m.last = label; }
      m.box.style.width = m.box.style.height = `${size}px`;
      m.info.style.top = `${size / 2 + 4}px`;
      m.hpWrap.style.top = `${-size / 2 - 8}px`;
      m.hpWrap.style.display = hpF == null ? 'none' : 'block';
      if (hpF != null) m.hp.style.width = `${clamp(hpF, 0, 1) * 100}%`;
      m.el.style.display = 'block';
    };
    for (const e of g.enemies.list) {
      if (!e.alive || i >= 40) continue;
      const d = e.pos.distanceTo(camPos);
      if (d > 1300) continue;
      const m = this._marker(i++);
      const center = e.proxies ? e.proxies[0].pos : e.pos;
      const locked = W.locks.includes(e) || (e.proxies && W.locks.includes(e.proxies[0]));
      const screenR = clamp((e.radius / Math.max(1, d)) * (h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)))) * 2.4, 22, 220);
      place(m, center, 'enemy' + (locked ? ' locked' : ''), `${e.type === 'titan' ? e.name + ' · ' : ''}${Math.round(d)} m`, e.hp / e.maxHp, screenR);
    }
    for (const o of this.objectiveMarkers) {
      if (i >= 48) break;
      const m = this._marker(i++);
      const d = o.pos.distanceTo(g.player.pos);
      place(m, o.pos, 'objective' + (o.friendly ? ' friendly' : ''), `${o.label || ''} ${Math.round(d)} m`, o.hp ?? null, 16);
    }
    for (let k = i; k < this.markerPool.length; k++) this.markerPool[k].el.style.display = 'none';
  }
}
