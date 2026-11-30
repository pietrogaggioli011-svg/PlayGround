// Armatura d'Acciaio — sparatutto a scorrimento con un eroe in armatura rossa e oro.
(() => {
  'use strict';

  const W = 960, H = 540;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);

  // ---------- Utilità ----------
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const hit = (a, b) => dist2(a, b) < (a.r + b.r) ** 2;

  function loadBest() {
    try { return Number(localStorage.getItem('armatura-best')) || 0; } catch { return 0; }
  }
  function saveBest(v) {
    try { localStorage.setItem('armatura-best', String(v)); } catch { /* ignora */ }
  }

  // ---------- Audio sintetizzato ----------
  let actx = null;
  function audio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { actx = null; }
    }
    if (actx && actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(freq, dur, type = 'square', vol = 0.08, slide = 0) {
    const a = actx; if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, a.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), a.currentTime + dur);
    g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination);
    o.start(); o.stop(a.currentTime + dur);
  }
  function noise(dur, vol = 0.15) {
    const a = actx; if (!a) return;
    const len = Math.floor(a.sampleRate * dur);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = a.createBufferSource(), g = a.createGain();
    s.buffer = buf; g.gain.value = vol;
    s.connect(g).connect(a.destination); s.start();
  }
  const sfx = {
    shoot: () => tone(880, 0.08, 'sawtooth', 0.04, 600),
    hit: () => tone(200, 0.08, 'square', 0.05, -100),
    boom: () => { noise(0.35, 0.18); tone(120, 0.3, 'triangle', 0.12, -80); },
    pickup: () => { tone(660, 0.08, 'sine', 0.08); setTimeout(() => tone(990, 0.12, 'sine', 0.08), 70); },
    hurt: () => { tone(160, 0.2, 'sawtooth', 0.1, -100); noise(0.15, 0.1); },
    beam: () => { tone(220, 1.0, 'sawtooth', 0.07, 600); tone(110, 1.0, 'sine', 0.1, 300); },
    boss: () => { tone(90, 0.6, 'sawtooth', 0.12, -40); },
  };

  // ---------- Input ----------
  const keys = {};
  const pointer = { active: false, x: 0, y: 0, mouseDown: false };
  let beamRequest = false;

  addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.code === 'KeyK' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') beamRequest = true;
    if ((e.code === 'KeyP' || e.code === 'Escape') && state === 'play') setPause(true);
    else if ((e.code === 'KeyP' || e.code === 'Escape') && state === 'pause') setPause(false);
    if (e.code === 'Enter' && (state === 'menu' || state === 'over')) startGame();
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; });

  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }
  canvas.addEventListener('pointerdown', (e) => {
    audio();
    const p = toCanvas(e);
    if (e.pointerType === 'mouse') { pointer.mouseDown = true; return; }
    pointer.active = true; pointer.x = p.x; pointer.y = p.y;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') return;
    if (!pointer.active) return;
    const p = toCanvas(e); pointer.x = p.x; pointer.y = p.y;
  });
  const endPtr = (e) => {
    if (e.pointerType === 'mouse') pointer.mouseDown = false; else pointer.active = false;
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  $('beamBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); beamRequest = true; });

  // ---------- Stato di gioco ----------
  let state = 'menu';
  let best = loadBest();
  let player, bullets, enemyBullets, enemies, pickups, particles, texts;
  let score, wave, waveTimer, spawnTimer, time, shake, boss, bossDue, beam, flash;

  // Sfondo parallasse
  const stars = Array.from({ length: 90 }, () => ({ x: rand(0, W), y: rand(0, H * 0.7), s: rand(0.5, 2), v: rand(10, 40) }));
  function makeSkyline(n, minH, maxH, wMin, wMax) {
    const out = []; let x = 0;
    while (x < W * 2 + 200) {
      const w = rand(wMin, wMax);
      out.push({ x, w, h: rand(minH, maxH), lit: Array.from({ length: 12 }, () => Math.random() < 0.35) });
      x += w + rand(2, 14);
    }
    return { list: out, width: x };
  }
  const farCity = makeSkyline(0, 60, 170, 30, 70);
  const nearCity = makeSkyline(0, 90, 240, 50, 110);
  let farOff = 0, nearOff = 0;

  function resetGame() {
    player = {
      x: 160, y: H / 2, r: 18, vx: 0, vy: 0,
      hp: 100, energy: 100, fireCd: 0, inv: 0, triple: 0, shield: 0, tilt: 0,
    };
    bullets = []; enemyBullets = []; enemies = []; pickups = []; particles = []; texts = [];
    score = 0; wave = 1; waveTimer = 0; spawnTimer = 1; time = 0; shake = 0;
    boss = null; bossDue = 45; beam = null; flash = 0;
  }

  function startGame() {
    audio();
    resetGame();
    state = 'play';
    $('menu').classList.add('hidden');
    $('over').classList.add('hidden');
    $('pause').classList.add('hidden');
  }
  function setPause(p) {
    state = p ? 'pause' : 'play';
    $('pause').classList.toggle('hidden', !p);
  }
  function gameOver() {
    state = 'over';
    if (score > best) { best = score; saveBest(best); }
    $('finalScore').textContent = score;
    $('finalWave').textContent = wave;
    $('bestOver').textContent = best;
    $('bestMenu').textContent = best;
    setTimeout(() => $('over').classList.remove('hidden'), 900);
  }

  $('startBtn').addEventListener('click', startGame);
  $('retryBtn').addEventListener('click', startGame);
  $('resumeBtn').addEventListener('click', () => setPause(false));
  $('bestMenu').textContent = best;

  // ---------- Effetti ----------
  function burst(x, y, n, colors, speed = 220, life = 0.6, size = 3) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(speed * 0.2, speed);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(life * 0.5, life), max: life, c: colors[i % colors.length], s: rand(size * 0.5, size * 1.5) });
    }
  }
  function floatText(x, y, t, c = '#f5c542') { texts.push({ x, y, t, c, life: 1 }); }

  // ---------- Nemici ----------
  function spawnEnemy() {
    const roll = Math.random();
    const lvl = wave;
    if (roll < 0.5) {
      enemies.push({ type: 'drone', x: W + 30, y: rand(50, H - 90), r: 16, hp: 2 + Math.floor(lvl / 3), vx: -rand(110, 160) - lvl * 6, t: rand(0, 6), amp: rand(30, 80), baseY: 0, fire: rand(1.2, 3), pts: 100 });
    } else if (roll < 0.75) {
      const y = rand(40, H - 80);
      enemies.push({ type: 'missile', x: W + 30, y, r: 10, hp: 1, vx: -rand(260, 340) - lvl * 10, vy: 0, t: 0, pts: 60 });
    } else if (roll < 0.92 || lvl < 3) {
      enemies.push({ type: 'heavy', x: W + 50, y: rand(80, H - 120), r: 26, hp: 7 + lvl, vx: -rand(60, 85), t: 0, fire: rand(0.8, 1.6), pts: 300 });
    } else {
      // Formazione a V di droni
      const cy = rand(120, H - 160);
      for (let i = 0; i < 5; i++) {
        enemies.push({ type: 'drone', x: W + 30 + Math.abs(i - 2) * 40, y: cy + (i - 2) * 40, r: 16, hp: 2, vx: -150, t: 0, amp: 0, baseY: 0, fire: rand(2, 4), pts: 120 });
      }
    }
    const e = enemies[enemies.length - 1];
    if (e.baseY === 0) e.baseY = e.y;
  }

  function spawnBoss() {
    const hp = 120 + wave * 25;
    boss = { type: 'boss', x: W + 120, y: H / 2 - 20, r: 60, hp, max: hp, t: 0, fire: 2, phase: 0, entering: true, pts: 5000 };
    enemies.push(boss);
    sfx.boss();
    floatText(W / 2, H / 2 - 60, 'ATTENZIONE: MECH CORAZZATO!', '#ff4b4b');
  }

  function enemyShoot(e, speed = 260, spread = 0) {
    const ang = Math.atan2(player.y - e.y, player.x - e.x) + spread;
    enemyBullets.push({ x: e.x - e.r, y: e.y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r: 5 });
  }

  function dropPickup(x, y, chance = 0.14) {
    if (Math.random() > chance) return;
    const r = Math.random();
    const type = r < 0.45 ? 'energy' : r < 0.8 ? 'armor' : r < 0.93 ? 'triple' : 'shield';
    pickups.push({ x, y, r: 13, type, vx: -90, t: 0 });
  }

  function killEnemy(e) {
    e.dead = true;
    score += e.pts;
    floatText(e.x, e.y - 10, '+' + e.pts);
    const big = e.type === 'boss';
    burst(e.x, e.y, big ? 120 : 26, ['#ffcf4a', '#ff7a1a', '#ff3b2f', '#ffffff'], big ? 420 : 240, big ? 1.4 : 0.7, big ? 5 : 3);
    shake = Math.max(shake, big ? 22 : 6);
    sfx.boom();
    if (big) {
      boss = null; bossDue = time + 50; flash = 1;
      for (let i = 0; i < 4; i++) dropPickup(e.x + rand(-40, 40), e.y + rand(-40, 40), 1);
      wave++;
      floatText(W / 2, H / 2, 'MECH ABBATTUTO! ONDATA ' + wave, '#6ee0ff');
    } else dropPickup(e.x, e.y, e.type === 'heavy' ? 0.5 : 0.12);
  }

  function damagePlayer(n) {
    if (player.inv > 0 || player.hp <= 0) return;
    if (player.shield > 0) { sfx.hit(); burst(player.x, player.y, 10, ['#6ee0ff', '#ffffff'], 160); return; }
    player.hp -= n; player.inv = 1.0; shake = Math.max(shake, 10);
    sfx.hurt();
    burst(player.x, player.y, 18, ['#ff3b2f', '#f5c542', '#ffffff'], 200);
    if (player.hp <= 0) {
      player.hp = 0;
      burst(player.x, player.y, 120, ['#ff3b2f', '#f5c542', '#ffffff', '#6ee0ff'], 380, 1.4, 5);
      shake = 25; sfx.boom();
      gameOver();
    }
  }

  // ---------- Aggiornamento ----------
  function update(dt) {
    time += dt;
    farOff = (farOff + dt * 25) % (farCity.width - W);
    nearOff = (nearOff + dt * 70) % (nearCity.width - W);
    for (const s of stars) { s.x -= s.v * dt; if (s.x < 0) { s.x = W; s.y = rand(0, H * 0.7); } }

    if (state !== 'play') { updateFx(dt); return; }

    const p = player;
    // Movimento
    let ax = 0, ay = 0;
    if (keys.ArrowLeft || keys.KeyA) ax -= 1;
    if (keys.ArrowRight || keys.KeyD) ax += 1;
    if (keys.ArrowUp || keys.KeyW) ay -= 1;
    if (keys.ArrowDown || keys.KeyS) ay += 1;
    const speed = 340;
    if (pointer.active) {
      const tx = pointer.x + 60, ty = pointer.y; // l'eroe resta davanti al dito
      p.vx = clamp((tx - p.x) * 8, -speed * 1.4, speed * 1.4);
      p.vy = clamp((ty - p.y) * 8, -speed * 1.4, speed * 1.4);
    } else {
      const len = Math.hypot(ax, ay) || 1;
      p.vx += ((ax / len) * speed - p.vx) * Math.min(1, dt * 10);
      p.vy += ((ay / len) * speed - p.vy) * Math.min(1, dt * 10);
    }
    p.x = clamp(p.x + p.vx * dt, 30, W - 60);
    p.y = clamp(p.y + p.vy * dt, 30, H - 40);
    p.tilt += (clamp(p.vy / 600, -0.35, 0.35) - p.tilt) * Math.min(1, dt * 8);

    // Energia del reattore
    p.energy = Math.min(100, p.energy + dt * (beam ? 0 : 20));
    p.fireCd -= dt; p.inv -= dt; p.triple -= dt; p.shield -= dt;

    // Repulsori
    const firing = keys.Space || keys.KeyJ || pointer.mouseDown || pointer.active;
    if (firing && p.fireCd <= 0 && p.energy >= 3 && !beam) {
      p.fireCd = 0.14; p.energy -= 3;
      const shots = p.triple > 0 ? [-0.18, 0, 0.18] : [0];
      for (const a of shots) bullets.push({ x: p.x + 30, y: p.y + 2, vx: Math.cos(a) * 720, vy: Math.sin(a) * 720, r: 6, dmg: 1 });
      sfx.shoot();
    }

    // Uniraggio
    if (beamRequest) {
      beamRequest = false;
      if (!beam && p.energy >= 99) {
        p.energy = 0; beam = { t: 1.1 }; sfx.beam(); shake = Math.max(shake, 8);
      } else if (!beam) {
        floatText(p.x, p.y - 34, 'ENERGIA INSUFFICIENTE', '#6ee0ff');
      }
    }
    if (beam) {
      beam.t -= dt;
      shake = Math.max(shake, 3);
      for (const e of enemies) {
        if (e.dead || e.entering) continue;
        if (e.x > p.x && Math.abs(e.y - p.y) < e.r + 26) {
          e.hp -= dt * (e.type === 'boss' ? 40 : 30);
          if (Math.random() < 0.4) burst(e.x - e.r, e.y + rand(-10, 10), 2, ['#bff4ff', '#ffffff'], 160, 0.3);
          if (e.hp <= 0) killEnemy(e);
        }
      }
      for (const b of enemyBullets) if (b.x > p.x && Math.abs(b.y - p.y) < 30) b.dead = true;
      if (beam.t <= 0) beam = null;
    }

    // Ondate e spawn
    waveTimer += dt;
    if (!boss && waveTimer > 20) { waveTimer = 0; wave++; floatText(W / 2, 80, 'ONDATA ' + wave, '#6ee0ff'); }
    if (!boss && time >= bossDue) spawnBoss();
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTimer = Math.max(0.35, (boss ? 2.6 : 1.3) - wave * 0.08) * rand(0.7, 1.2);
      spawnEnemy();
    }

    // Proiettili
    for (const b of bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x > W + 20 || b.y < -20 || b.y > H + 20) b.dead = true;
    }
    for (const b of enemyBullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) b.dead = true;
      if (!b.dead && hit(b, { x: p.x, y: p.y, r: p.r - 4 })) { b.dead = true; damagePlayer(10); }
    }

    // Nemici
    for (const e of enemies) {
      if (e.dead) continue;
      e.t += dt;
      if (e.type === 'drone') {
        e.x += e.vx * dt;
        e.y = e.baseY + Math.sin(e.t * 2.5) * e.amp;
        e.fire -= dt;
        if (e.fire <= 0 && e.x < W - 40) { e.fire = rand(1.8, 3.5) - wave * 0.05; enemyShoot(e, 240); }
      } else if (e.type === 'missile') {
        e.x += e.vx * dt;
        e.vy += clamp(p.y - e.y, -1, 1) * 260 * dt;
        e.vy = clamp(e.vy, -140, 140);
        e.y += e.vy * dt;
        if (Math.random() < 0.6) particles.push({ x: e.x + 12, y: e.y, vx: rand(40, 90), vy: rand(-20, 20), life: 0.35, max: 0.35, c: '#ffae3b', s: 3 });
      } else if (e.type === 'heavy') {
        if (e.x > W - 160) e.x += e.vx * dt * 1.5; else e.x += e.vx * dt * 0.5;
        e.y += Math.sin(e.t) * 30 * dt;
        e.fire -= dt;
        if (e.fire <= 0) { e.fire = rand(1.2, 2) ; for (const s of [-0.2, 0, 0.2]) enemyShoot(e, 220, s); }
      } else if (e.type === 'boss') {
        if (e.entering) {
          e.x -= 90 * dt;
          if (e.x <= W - 150) e.entering = false;
        } else {
          e.y = H / 2 - 20 + Math.sin(e.t * 0.9) * (H / 2 - 110);
          e.fire -= dt;
          const rage = e.hp < e.max / 2;
          if (e.fire <= 0) {
            e.phase = (e.phase + 1) % 3;
            if (e.phase === 0) {
              e.fire = rage ? 0.9 : 1.4;
              for (let i = -3; i <= 3; i++) enemyShoot(e, 230, i * 0.16);
            } else if (e.phase === 1) {
              e.fire = rage ? 0.8 : 1.2;
              for (let i = 0; i < 2; i++) enemies.push({ type: 'missile', x: e.x - 50, y: e.y + (i ? 40 : -40), r: 10, hp: 1, vx: -260, vy: 0, t: 0, pts: 60 });
            } else {
              e.fire = rage ? 0.7 : 1.1;
              let k = 0;
              const id = setInterval(() => { if (state === 'play' && boss) enemyShoot(boss, 360); if (++k >= 5) clearInterval(id); }, 110);
            }
          }
        }
      }
      if (e.x < -80) { e.dead = true; continue; }
      if (!e.entering && hit(e, p)) {
        damagePlayer(e.type === 'boss' ? 30 : e.type === 'missile' ? 18 : 15);
        if (e.type !== 'boss') { e.hp = 0; killEnemy(e); }
      }
    }

    // Collisioni repulsori → nemici
    for (const b of bullets) {
      if (b.dead) continue;
      for (const e of enemies) {
        if (e.dead || e.entering) continue;
        if (hit(b, e)) {
          b.dead = true; e.hp -= b.dmg; e.flash = 0.08;
          burst(b.x, b.y, 5, ['#bff4ff', '#6ee0ff'], 140, 0.3, 2);
          if (e.hp <= 0) killEnemy(e); else sfx.hit();
          break;
        }
      }
    }

    // Potenziamenti
    for (const k of pickups) {
      k.t += dt; k.x += k.vx * dt; k.y += Math.sin(k.t * 3) * 20 * dt;
      if (k.x < -20) k.dead = true;
      if (hit(k, { x: p.x, y: p.y, r: p.r + 8 })) {
        k.dead = true; sfx.pickup();
        if (k.type === 'energy') { p.energy = 100; floatText(p.x, p.y - 30, 'ENERGIA PIENA', '#6ee0ff'); }
        if (k.type === 'armor') { p.hp = Math.min(100, p.hp + 30); floatText(p.x, p.y - 30, '+30 ARMATURA', '#5dff8a'); }
        if (k.type === 'triple') { p.triple = 10; floatText(p.x, p.y - 30, 'TRIPLO REPULSORE!', '#f5c542'); }
        if (k.type === 'shield') { p.shield = 7; floatText(p.x, p.y - 30, 'SCUDO ENERGETICO!', '#bff4ff'); }
        score += 50;
      }
    }

    // Particelle del propulsore
    for (let i = 0; i < 2; i++) {
      particles.push({ x: p.x - 34, y: p.y + rand(-6, 6) + p.tilt * 20, vx: rand(-260, -160), vy: rand(-30, 30), life: 0.25, max: 0.25, c: Math.random() < 0.5 ? '#bff4ff' : '#ffd36b', s: rand(2, 4) });
    }

    bullets = bullets.filter((b) => !b.dead);
    enemyBullets = enemyBullets.filter((b) => !b.dead);
    enemies = enemies.filter((e) => !e.dead);
    pickups = pickups.filter((k) => !k.dead);
    updateFx(dt);
  }

  function updateFx(dt) {
    for (const q of particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.96; q.vy *= 0.96; q.life -= dt; }
    particles = (particles || []).filter((q) => q.life > 0);
    if (particles.length > 900) particles.splice(0, particles.length - 900);
    for (const t of texts) { t.y -= 30 * dt; t.life -= dt * 0.8; }
    texts = (texts || []).filter((t) => t.life > 0);
    for (const e of enemies || []) if (e.flash) e.flash -= dt;
    shake = Math.max(0, shake - dt * 40);
    flash = Math.max(0, flash - dt * 1.5);
  }

  // ---------- Disegno ----------
  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#060a1a'); g.addColorStop(0.6, '#1a1236'); g.addColorStop(1, '#3a1626');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const s of stars) { ctx.globalAlpha = 0.5 + Math.sin(time * 3 + s.x) * 0.3; ctx.fillStyle = '#fff'; ctx.fillRect(s.x, s.y, s.s, s.s); }
    ctx.globalAlpha = 1;
    // Luna
    ctx.fillStyle = 'rgba(255,230,200,0.12)'; ctx.beginPath(); ctx.arc(780, 110, 70, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,220,0.5)'; ctx.beginPath(); ctx.arc(780, 110, 40, 0, Math.PI * 2); ctx.fill();
    drawCity(farCity, farOff, '#140f26', 'rgba(255,200,120,0.25)', 0);
    drawCity(nearCity, nearOff, '#0b0817', 'rgba(255,210,130,0.55)', 1);
    // foschia al suolo
    const f = ctx.createLinearGradient(0, H - 80, 0, H);
    f.addColorStop(0, 'rgba(255,80,60,0)'); f.addColorStop(1, 'rgba(255,80,60,0.18)');
    ctx.fillStyle = f; ctx.fillRect(0, H - 80, W, 80);
  }
  function drawCity(city, off, color, lit, near) {
    for (const b of city.list) {
      const x = b.x - off;
      if (x + b.w < 0 || x > W) continue;
      ctx.fillStyle = color; ctx.fillRect(x, H - b.h, b.w, b.h);
      ctx.fillStyle = lit;
      const cols = Math.floor(b.w / 12), rows = Math.floor(b.h / 18);
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        if (b.lit[(c * 7 + r * 3) % 12]) ctx.fillRect(x + 4 + c * 12, H - b.h + 8 + r * 18, 5, 7);
      }
      if (near && b.h > 200) { // antenna
        ctx.fillStyle = color; ctx.fillRect(x + b.w / 2 - 1, H - b.h - 24, 2, 24);
        ctx.fillStyle = Math.sin(time * 4 + b.x) > 0 ? '#ff3b2f' : '#551010';
        ctx.fillRect(x + b.w / 2 - 2, H - b.h - 27, 4, 4);
      }
    }
  }

  function drawHero(p) {
    if (p.hp <= 0) return;
    if (p.inv > 0 && Math.floor(p.inv * 20) % 2 === 0) return;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.tilt);
    const red = '#c8161f', dark = '#7a0b12', gold = '#e9b739', goldD = '#a87a14';

    // Fiamme dei propulsori (stivali)
    const fl = 26 + Math.sin(time * 50) * 6;
    const fg = ctx.createLinearGradient(-40, 0, -40 - fl, 0);
    fg.addColorStop(0, '#ffffff'); fg.addColorStop(0.3, '#bff4ff'); fg.addColorStop(1, 'rgba(110,224,255,0)');
    ctx.fillStyle = fg;
    for (const oy of [-5, 6]) {
      ctx.beginPath(); ctx.moveTo(-38, oy - 5); ctx.lineTo(-38 - fl, oy); ctx.lineTo(-38, oy + 5); ctx.fill();
    }
    // Gambe
    ctx.fillStyle = red;
    roundRect(-40, -10, 26, 9, 3); roundRect(-40, 2, 26, 9, 3);
    ctx.fillStyle = gold; ctx.fillRect(-26, -10, 4, 9); ctx.fillRect(-26, 2, 4, 9);
    // Torso
    ctx.fillStyle = red; roundRect(-16, -13, 30, 26, 6);
    ctx.fillStyle = dark; ctx.fillRect(-16, 8, 30, 5);
    ctx.fillStyle = gold; ctx.fillRect(-4, -13, 4, 26);
    // Braccio teso in avanti (repulsore)
    ctx.fillStyle = red; roundRect(6, 6, 24, 8, 3);
    ctx.fillStyle = gold; ctx.fillRect(18, 6, 5, 8);
    // Palmo luminoso
    ctx.shadowColor = '#6ee0ff'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#d6f7ff'; ctx.beginPath(); ctx.arc(31, 10, 3.5, 0, Math.PI * 2); ctx.fill();
    // Reattore sul petto
    const pulse = 0.7 + Math.sin(time * 6) * 0.3;
    ctx.shadowBlur = 18 * pulse;
    ctx.fillStyle = '#e8fbff'; ctx.beginPath(); ctx.arc(4, -2, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6ee0ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(4, -2, 7.5, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    // Testa / elmo
    ctx.fillStyle = red; roundRect(14, -16, 18, 18, 6);
    ctx.fillStyle = gold; roundRect(20, -13, 12, 13, 4);
    ctx.fillStyle = goldD; ctx.fillRect(26, -4, 6, 1.5);
    // Occhi
    ctx.shadowColor = '#bff4ff'; ctx.shadowBlur = 10; ctx.fillStyle = '#f2fdff';
    ctx.fillRect(25, -10, 6, 2.5);
    ctx.shadowBlur = 0;
    // Spalla
    ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(8, 8, 5, 0, Math.PI * 2); ctx.fill();

    // Scudo
    if (p.shield > 0) {
      ctx.globalAlpha = 0.35 + Math.sin(time * 10) * 0.1;
      ctx.strokeStyle = '#bff4ff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(110,224,255,0.12)'; ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fill();
  }

  function drawEnemy(e) {
    ctx.save(); ctx.translate(e.x, e.y);
    const fl = e.flash > 0;
    if (e.type === 'drone') {
      ctx.rotate(Math.sin(e.t * 3) * 0.1);
      ctx.fillStyle = fl ? '#fff' : '#5b6478';
      ctx.beginPath(); ctx.ellipse(0, 0, 18, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = fl ? '#fff' : '#3a4152';
      ctx.fillRect(-22, -14, 44, 4); // rotori
      ctx.fillStyle = 'rgba(200,220,255,0.35)';
      const s = Math.sin(e.t * 40) * 12;
      ctx.fillRect(-22 - s / 2, -17, 14 + s, 2); ctx.fillRect(8 - s / 2, -17, 14 + s, 2);
      ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 10; ctx.fillStyle = '#ff3b3b';
      ctx.beginPath(); ctx.arc(-8, 1, 4, 0, Math.PI * 2); ctx.fill();
    } else if (e.type === 'missile') {
      ctx.rotate(Math.atan2(e.vy, e.vx) + Math.PI);
      ctx.fillStyle = fl ? '#fff' : '#d0d4dc'; roundRect(-14, -5, 26, 10, 4);
      ctx.fillStyle = '#ff3b2f'; ctx.beginPath(); ctx.moveTo(-14, -5); ctx.lineTo(-22, 0); ctx.lineTo(-14, 5); ctx.fill();
      ctx.fillStyle = '#6b7280'; ctx.fillRect(8, -9, 5, 18);
    } else if (e.type === 'heavy') {
      ctx.fillStyle = fl ? '#fff' : '#4a3f5c'; roundRect(-28, -22, 56, 44, 10);
      ctx.fillStyle = fl ? '#fff' : '#2c2438'; ctx.fillRect(-38, -6, 14, 12);
      ctx.fillStyle = '#7c6a96'; ctx.fillRect(-20, -22, 40, 6);
      ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 14; ctx.fillStyle = '#ff4040';
      ctx.fillRect(-18, -6, 22, 6);
      ctx.shadowBlur = 0;
      drawHpBar(e, 7 + wave, 44, -34);
    } else if (e.type === 'boss') {
      const c = fl ? '#fff' : '#39424f';
      ctx.fillStyle = c; roundRect(-55, -60, 110, 120, 18);
      ctx.fillStyle = fl ? '#fff' : '#262c35';
      roundRect(-80, -30, 36, 22, 6); roundRect(-80, 14, 36, 22, 6); // cannoni
      ctx.fillStyle = '#5c6675'; ctx.fillRect(-40, -78, 70, 22);
      ctx.fillStyle = '#14181e'; ctx.fillRect(-30, -72, 50, 10);
      ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 16; ctx.fillStyle = e.hp < e.max / 2 ? '#ff7a1a' : '#ff3b3b';
      ctx.fillRect(-26, -70, 40, 6);
      ctx.beginPath(); ctx.arc(-10, 0, 16 + Math.sin(time * 8) * 2, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#5c6675'; ctx.fillRect(-20, 60, 14, 26); ctx.fillRect(10, 60, 14, 26);
      // fiamme sotto
      ctx.fillStyle = 'rgba(255,170,60,0.8)';
      ctx.beginPath(); ctx.moveTo(-20, 86); ctx.lineTo(-13, 100 + Math.random() * 10); ctx.lineTo(-6, 86); ctx.fill();
      ctx.beginPath(); ctx.moveTo(10, 86); ctx.lineTo(17, 100 + Math.random() * 10); ctx.lineTo(24, 86); ctx.fill();
    }
    ctx.restore();
  }

  function drawHpBar(e, max, w, oy) {
    if (e.hp >= max) return;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(-w / 2, oy, w, 4);
    ctx.fillStyle = '#ff4b4b'; ctx.fillRect(-w / 2, oy, w * clamp(e.hp / max, 0, 1), 4);
  }

  function drawPickup(k) {
    const colors = { energy: '#6ee0ff', armor: '#5dff8a', triple: '#f5c542', shield: '#bff4ff' };
    const label = { energy: 'E', armor: '+', triple: '3', shield: 'S' };
    ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(Math.sin(k.t * 2) * 0.3);
    ctx.shadowColor = colors[k.type]; ctx.shadowBlur = 16;
    ctx.strokeStyle = colors[k.type]; ctx.lineWidth = 3;
    ctx.fillStyle = 'rgba(10,20,40,0.8)';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx.lineTo(Math.cos(a) * 14, Math.sin(a) * 14); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.fillStyle = colors[k.type];
    ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label[k.type], 0, 1);
    ctx.restore();
  }

  function drawBeam(p) {
    const w = 18 + Math.sin(time * 60) * 4;
    const y = p.y - 2;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, y - w * 1.6, 0, y + w * 1.6);
    g.addColorStop(0, 'rgba(110,224,255,0)'); g.addColorStop(0.5, 'rgba(110,224,255,0.8)'); g.addColorStop(1, 'rgba(110,224,255,0)');
    ctx.fillStyle = g; ctx.fillRect(p.x + 4, y - w * 1.6, W, w * 3.2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(p.x + 4, y - w * 0.3, W, w * 0.6);
    ctx.beginPath(); ctx.arc(p.x + 4, y, w, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawHUD() {
    const p = player;
    ctx.save();
    // Pannello
    ctx.fillStyle = 'rgba(5,10,20,0.6)'; ctx.fillRect(12, 12, 260, 62);
    ctx.strokeStyle = 'rgba(110,224,255,0.4)'; ctx.strokeRect(12, 12, 260, 62);
    ctx.font = 'bold 12px sans-serif'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ff8a8a'; ctx.fillText('ARMATURA', 22, 28);
    bar(100, 22, 160, 12, p.hp / 100, p.hp > 30 ? '#e8202a' : (Math.sin(time * 12) > 0 ? '#ff6b6b' : '#7a0b12'));
    ctx.fillStyle = '#6ee0ff'; ctx.fillText('REATTORE', 22, 52);
    bar(100, 46, 160, 12, p.energy / 100, p.energy >= 99 ? (Math.sin(time * 8) > 0 ? '#bff4ff' : '#6ee0ff') : '#2aa8d6');
    if (p.energy >= 99) { ctx.fillStyle = '#bff4ff'; ctx.font = 'bold 10px sans-serif'; ctx.fillText('UNIRAGGIO PRONTO', 22, 66); }
    // Punteggio
    ctx.textAlign = 'right'; ctx.font = 'bold 26px sans-serif'; ctx.fillStyle = '#f5c542';
    ctx.fillText(String(score).padStart(7, '0'), W - 18, 30);
    ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#9fb0cc';
    ctx.fillText('ONDATA ' + wave + '   RECORD ' + best, W - 18, 56);
    // Power-up attivi
    ctx.textAlign = 'left'; ctx.font = 'bold 12px sans-serif';
    let y = 92;
    if (p.triple > 0) { ctx.fillStyle = '#f5c542'; ctx.fillText('TRIPLO REPULSORE ' + p.triple.toFixed(1) + 's', 16, y); y += 16; }
    if (p.shield > 0) { ctx.fillStyle = '#bff4ff'; ctx.fillText('SCUDO ' + p.shield.toFixed(1) + 's', 16, y); }
    // Barra boss
    if (boss) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(W / 2 - 200, H - 34, 400, 18);
      bar(W / 2 - 196, H - 30, 392, 10, boss.hp / boss.max, '#ff3b2f');
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffd0d0'; ctx.font = 'bold 11px sans-serif';
      ctx.fillText('MECH CORAZZATO', W / 2, H - 42);
    }
    ctx.restore();
  }
  function bar(x, y, w, h, f, c) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = c; ctx.fillRect(x, y, w * clamp(f, 0, 1), h);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.strokeRect(x, y, w, h);
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake) * 0.5, rand(-shake, shake) * 0.5);
    drawBackground();
    if (state === 'menu') {
      // Eroe dimostrativo che fluttua nel menu
      drawHero({ x: W / 2, y: H - 110 + Math.sin(time * 2) * 10, tilt: 0, hp: 1, inv: 0, shield: 0 });
      ctx.restore(); return;
    }
    for (const k of pickups) drawPickup(k);
    for (const e of enemies) drawEnemy(e);
    // Proiettili repulsori
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const b of bullets) {
      ctx.fillStyle = 'rgba(110,224,255,0.4)'; ctx.beginPath(); ctx.ellipse(b.x - 8, b.y, 16, 6, Math.atan2(b.vy, b.vx), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2fdff'; ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    for (const b of enemyBullets) {
      ctx.fillStyle = 'rgba(255,60,40,0.45)'; ctx.beginPath(); ctx.arc(b.x, b.y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd0c0'; ctx.beginPath(); ctx.arc(b.x, b.y, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (beam) drawBeam(player);
    drawHero(player);
    for (const q of particles) {
      ctx.globalAlpha = clamp(q.life / q.max, 0, 1); ctx.fillStyle = q.c; ctx.fillRect(q.x - q.s / 2, q.y - q.s / 2, q.s, q.s);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.font = 'bold 16px sans-serif';
    for (const t of texts) { ctx.globalAlpha = clamp(t.life, 0, 1); ctx.fillStyle = t.c; ctx.fillText(t.t, t.x, t.y); }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.6})`; ctx.fillRect(0, 0, W, H); }
    drawHUD();
  }

  // ---------- Loop ----------
  resetGame();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    if (state !== 'pause') update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
