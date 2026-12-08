import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();

export class HUD {
  constructor() {
    this.el = {
      hud: $('hud'), armorBar: $('armorBar'), armorTxt: $('armorTxt'), energyBar: $('energyBar'), energyTxt: $('energyTxt'),
      pips: $('missilePips'), speed: $('speedTxt'), alt: $('altTxt'), mode: $('modeTxt'), score: $('score'),
      wave: $('objWave'), cores: $('objCores'), race: $('objRace'), msg: $('message'), cross: $('crosshair'),
      hit: $('hitmarker'), locks: $('locks'), damage: $('damage'), speedlines: $('speedlines'), compass: $('compassStrip'),
      help: $('help'),
    };
    this.radar = $('radar').getContext('2d');
    this.lockDivs = [];
    this.msgTimer = 0;
    this.hitTimer = 0;
    this.dmgTimer = 0;
    this.pipsN = -1;
    this.cache = new Map();
    this.slowT = 0;
    this.radarT = 0;
    for (let i = 0; i < 8; i++) this.el.pips.appendChild(document.createElement('i'));
    // bussola
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
    let html = '';
    for (let d = -360; d <= 720; d += 15) {
      const n = ((d % 360) + 360) % 360;
      html += `<span>${names[n] || (n % 45 === 0 ? '' : '·')}</span>`;
    }
    this.el.compass.innerHTML = html;
  }

  show(v) { this.el.hud.classList.toggle('hidden', !v); }
  toggleHelp() { this.el.help.classList.toggle('hidden'); }

  message(text, sub = '', time = 2.6) {
    this.el.msg.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
    this.el.msg.style.opacity = 1;
    this.msgTimer = time;
  }

  hitmarker() { this.hitTimer = 0.18; }
  hurt() { this.dmgTimer = 0.5; }

  // scrive nel DOM solo se il valore è cambiato (niente ricalcoli di layout inutili)
  set(el, key, v) {
    const k = el.id + key;
    if (this.cache.get(k) === v) return;
    this.cache.set(k, v);
    if (key === 'text') el.textContent = v;
    else if (key === 'html') el.innerHTML = v;
    else el.style[key] = v;
  }

  update(dt, g) {
    const { player, rig, enemies, missions, camera } = g;
    const e = this.el;
    const arm = Math.round(player.armor), en = Math.round(player.energy);
    this.set(e.armorBar, 'width', arm + '%');
    e.armorBar.classList.toggle('low', arm < 30);
    this.set(e.armorTxt, 'text', arm);
    this.set(e.energyBar, 'width', en + '%');
    this.set(e.energyTxt, 'text', en);
    if (this.pipsN !== player.missiles) {
      this.pipsN = player.missiles;
      [...e.pips.children].forEach((p, i) => p.classList.toggle('on', i < player.missiles));
    }
    this.set(e.speed, 'text', Math.round(player.speed * 3.6));
    this.set(e.alt, 'text', Math.max(0, Math.round(player.pos.y - 1)));
    this.set(e.mode, 'text', player.mode === 'ground' ? (player.landTimer > 0 ? 'ATTERRAGGIO' : 'A TERRA')
      : player.boosting ? (player.supersonic ? 'BOOST · SUPERSONICO' : 'BOOST') : 'HOVER');

    // obiettivi: 5 volte al secondo bastano
    this.slowT -= dt;
    if (this.slowT <= 0) {
      this.slowT = 0.2;
      this.set(e.score, 'text', g.score.toLocaleString('it-IT'));
      const alive = enemies.list.length;
      this.set(e.wave, 'html', alive > 0 ? `▸ Ondata ${enemies.wave}: abbatti i droni <b>(${alive})</b>`
        : `▸ Ondata ${enemies.wave + 1} in arrivo… <b>${Math.max(0, Math.ceil(enemies.waveTimer))}s</b>`);
      this.set(e.cores, 'html', `▸ Nuclei energetici: <b>${missions.coresTaken}/${missions.cores.length}</b>`);
      e.cores.classList.toggle('done', missions.coresTaken === missions.cores.length);
      const r = missions.race;
      const best = r.best ? ` · record ${r.best.toFixed(1)}s` : '';
      this.set(e.race, 'html', r.state === 'running'
        ? `▸ Corsa: anello <b>${r.idx + 1}/${missions.rings.length}</b> · <b>${r.time.toFixed(1)}s</b>${best}`
        : `▸ Corsa ad anelli: vola nell'anello d'oro${best}`);
    }

    // messaggi, hitmarker, danni
    if (this.msgTimer > 0) { this.msgTimer -= dt; if (this.msgTimer <= 0) e.msg.style.opacity = 0; }
    this.hitTimer -= dt;
    this.set(e.hit, 'opacity', this.hitTimer > 0 ? '1' : '0');
    this.dmgTimer = Math.max(0, this.dmgTimer - dt);
    const dmg = Math.max(this.dmgTimer * 1.6, player.armor < 25 ? 0.35 + 0.15 * Math.sin(performance.now() / 150) : 0);
    this.set(e.damage, 'opacity', dmg.toFixed(2));
    this.set(e.speedlines, 'opacity', Math.max(0, Math.min(0.9, (player.speed - 45) / 80)).toFixed(2));
    e.cross.classList.toggle('enemy', !!g.aimDrone);

    // bussola (rotta in gradi, 0 = nord = -Z)
    const heading = ((-rig.yaw * 180 / Math.PI) % 360 + 360) % 360;
    this.set(e.compass, 'transform', `translateX(${(180 - 15 - ((heading + 360) / 15) * 30).toFixed(1)}px)`);

    this._locks(g, camera);
    this.radarT -= dt;
    if (this.radarT <= 0) { this.radarT = 1 / 24; this._radar(player, rig, enemies, missions); }
  }

  _locks(g, camera) {
    const w = innerWidth, h = innerHeight;
    let n = 0;
    for (const d of g.enemies.list) {
      if (!d.alive) continue;
      const dist = d.pos.distanceTo(g.player.pos);
      if (dist > 900) continue;
      _v.copy(d.pos).project(camera);
      if (_v.z > 1 || Math.abs(_v.x) > 1.05 || Math.abs(_v.y) > 1.05) continue;
      let div = this.lockDivs[n];
      if (!div) {
        div = document.createElement('div');
        div.className = 'lock';
        div.appendChild(document.createElement('span'));
        this.el.locks.appendChild(div);
        this.lockDivs.push(div);
      }
      div.style.display = 'block';
      div.style.left = ((_v.x * 0.5 + 0.5) * w).toFixed(1) + 'px';
      div.style.top = ((-_v.y * 0.5 + 0.5) * h).toFixed(1) + 'px';
      const locked = g.locked.includes(d);
      div.classList.toggle('locked', locked);
      div.style.opacity = locked ? 1 : 0.35 + 0.65 * Math.min(1, d.lock / 0.45);
      div.firstChild.textContent = (locked ? 'AGGANCIATO ' : '') + Math.round(dist) + 'm';
      n++;
    }
    for (let i = n; i < this.lockDivs.length; i++) this.lockDivs[i].style.display = 'none';
  }

  _radar(player, rig, enemies, missions) {
    const c = this.radar, S = 200, C = S / 2, R = 92, RANGE = 650;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath();
    c.arc(C, C, R + 6, 0, Math.PI * 2);
    c.fillStyle = 'rgba(2, 16, 26, 0.55)';
    c.fill();
    c.strokeStyle = 'rgba(95, 242, 255, 0.45)';
    c.lineWidth = 1.5;
    c.stroke();
    c.strokeStyle = 'rgba(95, 242, 255, 0.16)';
    for (const rr of [R / 3, (2 * R) / 3]) { c.beginPath(); c.arc(C, C, rr, 0, Math.PI * 2); c.stroke(); }
    c.beginPath(); c.moveTo(C - R, C); c.lineTo(C + R, C); c.moveTo(C, C - R); c.lineTo(C, C + R); c.stroke();
    // cono visivo
    c.fillStyle = 'rgba(95, 242, 255, 0.08)';
    c.beginPath(); c.moveTo(C, C); c.arc(C, C, R, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6); c.closePath(); c.fill();

    const fy = rig.yaw;
    const fx = -Math.sin(fy), fz = -Math.cos(fy), rx = Math.cos(fy), rz = -Math.sin(fy);
    const k = R / RANGE;
    const plot = (x, z, clampEdge) => {
      const dx = x - player.pos.x, dz = z - player.pos.z;
      let sx = (dx * rx + dz * rz) * k, sy = -(dx * fx + dz * fz) * k;
      const l = Math.hypot(sx, sy);
      if (l > R) { if (!clampEdge) return null; sx *= R / l; sy *= R / l; }
      return [C + sx, C + sy, l > R];
    };
    // torre FULGOR
    const hq = plot(0, 0, true);
    c.fillStyle = '#e8fbff';
    c.fillRect(hq[0] - 3, hq[1] - 3, 6, 6);
    // nuclei
    c.fillStyle = '#5ff2ff';
    for (const core of missions.cores) {
      if (core.taken) continue;
      const p = plot(core.pos.x, core.pos.z, false);
      if (!p) continue;
      c.beginPath(); c.moveTo(p[0], p[1] - 4); c.lineTo(p[0] + 3, p[1]); c.lineTo(p[0], p[1] + 4); c.lineTo(p[0] - 3, p[1]); c.fill();
    }
    // prossimo anello
    const ring = missions.nextRing;
    const rp = plot(ring.pos.x, ring.pos.z, true);
    c.strokeStyle = '#ffb347';
    c.lineWidth = 2;
    c.beginPath(); c.arc(rp[0], rp[1], rp[2] ? 3 : 5, 0, Math.PI * 2); c.stroke();
    // droni
    for (const d of enemies.list) {
      if (!d.alive) continue;
      const p = plot(d.pos.x, d.pos.z, true);
      c.fillStyle = p[2] ? 'rgba(255, 77, 58, 0.55)' : '#ff4d3a';
      const s = d.heavy ? 4.5 : 3;
      c.beginPath(); c.arc(p[0], p[1], p[2] ? 2 : s, 0, Math.PI * 2); c.fill();
    }
    // giocatore
    c.fillStyle = '#ffffff';
    const py = player.yaw - fy;
    c.translate(C, C);
    c.rotate(-py);
    c.beginPath(); c.moveTo(0, -7); c.lineTo(5, 5); c.lineTo(0, 2); c.lineTo(-5, 5); c.closePath(); c.fill();
    c.restore();
  }
}
