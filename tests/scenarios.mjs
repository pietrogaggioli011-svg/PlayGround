// Scenari di gioco eseguiti dallo smoke test. Ogni fase aggiunge i suoi.
export default [
  {
    name: 'Fase 1 — città, camera, movimento a terra e volo',
    tags: ['phase1'],
    async run({ page, state, adv, shot, hold, evalGame, check }) {
      await page.click('[data-action="play"]');
      await adv(500);
      let s = await state();
      check(s.mode === 'playing', 'partita avviata');
      check(s.hero && s.hero.grounded, 'eroe a terra');
      await shot('10-ground-start');
      const start = s.hero.pos;
      await hold(['KeyW'], 1200);
      s = await state();
      const moved = Math.hypot(s.hero.pos[0] - start[0], s.hero.pos[2] - start[2]);
      check(moved > 5, `corsa a terra (${moved.toFixed(1)} m)`);
      await shot('11-running');
      await page.keyboard.press('Space');
      await adv(600);
      s = await state();
      check(s.hero.mode === 'flight' && s.hero.pos[1] > 3, `decollo verticale (quota ${s.hero.pos[1]})`);
      await hold(['Space'], 1200);
      await hold(['KeyW'], 2500);
      s = await state();
      check(s.hero.speed > 15, `volo in avanti (${s.hero.speed} m/s)`);
      await shot('12-flying');
      await evalGame(() => { const g = window.__game; g.hero.pos.set(25, 30, 170); g.hero.vel.set(0, 0, -20); g.cameraRig.yaw = 0; g.cameraRig.pitch = 0.05; });
      await page.keyboard.down('KeyW');
      await page.keyboard.down('ShiftLeft');
      await adv(1500);
      s = await state();
      check(s.hero.boosting && s.hero.speed > 35, `boost (${s.hero.speed} m/s)`);
      await shot('13-boost');
      await page.keyboard.up('ShiftLeft');
      await page.keyboard.up('KeyW');
      await hold(['KeyS'], 900);
      s = await state();
      check(s.hero.speed < 20, `frenata aerea (${s.hero.speed} m/s)`);
      await hold(['KeyC'], 4000);
      await adv(800);
      s = await state();
      check(s.hero.mode !== 'flight', `atterraggio (${s.hero.mode}, quota ${s.hero.pos[1]})`);
      await shot('14-landed');
      await evalGame(() => { const g = window.__game; g.hero.pos.set(0, 40, 25); g.hero.vel.set(0, -15, 0); g.hero.mode = 'flight'; });
      await hold(['KeyC'], 2900);
      await adv(60);
      await shot('15-hard-landing');
      s = await state();
      check(s.hero.grounded, 'atterraggio cinematografico');
      await evalGame(() => { window.__game.sky.hour = 22.5; });
      await adv(300);
      await shot('16-night');
      await evalGame(() => { window.__game.sky.hour = 12.5; });
      await adv(300);
      await shot('17-noon');
    },
  },
  {
    name: 'Fase 2 — Iron Man: repulsori, corpo a corpo, raggio, missili, Unibeam, finisher, VFX',
    tags: ['phase2'],
    async run({ page, state, adv, shot, hold, evalGame, check }) {
      const fresh = await evalGame(() => window.__game.dirty);
      if (!fresh) await page.click('[data-action="play"]');
      else await evalGame(() => { const g = window.__game; g.toMenu(); g.start('ironman'); });
      // il mouse si sposta al centro prima di tutto: con il pointer lock ruoterebbe la camera
      await page.mouse.move(640, 360);
      await adv(400);
      // Bersaglio olografico davanti all'eroe (camera rivolta verso -Z)
      const setup = (x, z, hp = 5000) => evalGame(([x, z, hp]) => {
        const g = window.__game;
        g.dummies.reset();
        g.hero.spawn(new g.hero.pos.constructor(0, 0, 25), Math.PI);
        g.cameraRig.yaw = 0; g.cameraRig.pitch = 0.12;
        g.cameraRig.snapTo(g.hero);
        window.__dummy = g.debug.spawnDummy(x, 0, z, hp);
      }, [x, z, hp]);
      const dummy = () => evalGame(() => { const d = window.__dummy; return { hp: d.hp, hits: d.hits, alive: d.alive, pos: d.position.toArray(), peak: d.peakY }; });

      // 1) Repulsori a raffica (tasto sinistro tenuto)
      await setup(0, 10);
      await adv(200);
      await page.mouse.down({ button: 'left' });
      await adv(450);
      await shot('20-repulsors');
      await adv(700);
      await page.mouse.up({ button: 'left' });
      await adv(100);
      let d = await dummy();
      check(d.hits >= 5, `repulsori a segno (${d.hits} colpi)`);
      let s = await state();
      check(s.combo >= 5, `combo HUD (${s.combo})`);

      // 2) Raggio caricato (tasto destro tenuto e rilasciato)
      const hpBefore = d.hp;
      const enBefore = s.hero.energy;
      await page.mouse.down({ button: 'right' });
      await adv(1300);
      await shot('21-charging');
      await page.mouse.up({ button: 'right' });
      await adv(50);
      await shot('22-charged-blast');
      d = await dummy();
      s = await state();
      check(hpBefore - d.hp >= 80, `raggio caricato (${Math.round(hpBefore - d.hp)} danni)`);
      check(s.hero.energy < enBefore, 'il raggio consuma energia');

      // 3) Micro-missili (Q)
      await setup(0, 10);
      await adv(100);
      await page.keyboard.press('KeyQ');
      await adv(500);
      await shot('23-missiles');
      await adv(1500);
      d = await dummy();
      check(d.hits >= 4, `micro-missili a ricerca (${d.hits} impatti)`);
      const cd = await evalGame(() => window.__game.hero.cooldowns.missiles);
      check(cd > 0, `cooldown missili (${cd.toFixed(1)} s)`);

      // 4) Unibeam (E)
      await setup(0, 6);
      await adv(100);
      await page.keyboard.press('KeyE');
      await adv(900);
      await shot('24-unibeam');
      await adv(2400);
      d = await dummy();
      check(5000 - d.hp >= 200, `Unibeam (${Math.round(5000 - d.hp)} danni)`);
      const act = await evalGame(() => window.__game.hero.action);
      check(!act, 'Unibeam terminato correttamente');

      // 5) Combo corpo a corpo (3 colpi, l'ultimo lancia in aria)
      await setup(0, 22.2);
      await adv(100);
      for (let i = 0; i < 3; i++) {
        await page.mouse.down({ button: 'left' });
        await adv(40);
        await page.mouse.up({ button: 'left' });
        await adv(200);
      }
      await adv(250);
      await shot('25-uppercut');
      await adv(500);
      d = await dummy();
      check(d.hits >= 3, `combo corpo a corpo (${d.hits} colpi)`);
      check(d.peak > 1, `montante lancia in aria (quota max ${d.peak.toFixed(2)} m)`);

      // 6) Aggancio bersaglio (Tab) e finisher (F)
      await setup(0, 21, 100);
      await adv(100);
      await page.keyboard.press('Tab');
      await adv(50);
      const locked = await evalGame(() => window.__game.combat.lockTarget === window.__dummy);
      check(locked, 'aggancio bersaglio');
      await evalGame(() => { window.__dummy.hp = 20; });
      await adv(50);
      const cand = await evalGame(() => window.__game.combat.finisherCandidate === window.__dummy);
      check(cand, 'finisher disponibile');
      await page.keyboard.press('KeyF');
      await adv(300);
      await shot('26-finisher');
      await adv(900);
      d = await dummy();
      check(!d.alive, 'finisher elimina il bersaglio');

      // 7) Auto distruttibile colpita dai repulsori (eroe allineato alla corsia dell'auto)
      const car = await evalGame(() => {
        const g = window.__game;
        g.dummies.reset();
        const V = g.hero.pos.constructor;
        let best = null; let bd = 1e9;
        for (const c of g.props.cars) { if (!c.alive) continue; const p = c.group.position; const dd = Math.hypot(p.x, p.z - 25); if (dd < bd) { bd = dd; best = c; } }
        const p = best.group.position;
        const h = best.group.rotation.y;
        const nx = p.x - Math.sin(h) * 12; const nz = p.z - Math.cos(h) * 12;
        g.hero.spawn(new V(nx, 0, nz), h);
        g.cameraRig.snapTo(g.hero);
        g.cameraRig.pitch = 0.06;
        window.__carsAlive = () => g.props.cars.filter((c) => c.alive).length;
        window.__carsBefore = window.__carsAlive();
        return { x: p.x, z: p.z };
      });
      check(!!car, 'auto trovata');
      await adv(150);
      await shot('27a-car-aim');
      await page.mouse.down({ button: 'left' });
      await adv(1800);
      await page.mouse.up({ button: 'left' });
      await adv(250);
      await shot('27-car-explosion');
      const carDead = await evalGame(() => window.__carsAlive() < window.__carsBefore);
      check(carDead, 'auto esplosa');
      await adv(1600);
      await shot('28-car-burning');

      // 8) Volo con scie dei propulsori e atterraggio con onda d'urto
      await evalGame(() => { const g = window.__game; g.hero.spawn(new g.hero.pos.constructor(25, 0, 150), 0); g.cameraRig.yaw = 0; g.cameraRig.pitch = 0.1; g.cameraRig.snapTo(g.hero); });
      await page.keyboard.press('Space');
      await adv(400);
      await page.keyboard.down('KeyW');
      await page.keyboard.down('ShiftLeft');
      await adv(1600);
      await shot('29-boost-trails');
      await page.keyboard.up('ShiftLeft');
      await page.keyboard.up('KeyW');
      const trails = await evalGame(() => window.__game.vfx.trails.filter((t) => t.active).length);
      check(trails >= 4, `scie dei propulsori (${trails})`);
      await evalGame(() => { const g = window.__game; g.hero.pos.y = 30; g.hero.vel.set(0, -20, 0); });
      await hold(['KeyC'], 2400);
      await adv(30);
      await shot('30-landing-shockwave');
      s = await state();
      check(s.hero.grounded, 'atterraggio con onda d\'urto');
      const parts = await evalGame(() => window.__game.vfx.add.alive + window.__game.vfx.smoke.alive);
      check(parts > 0, `particelle attive (${parts})`);
    },
  },
  {
    name: 'Fase 3 — nemici, IA, danni, ondate, vittoria e sconfitta',
    tags: ['phase3'],
    async run({ page, state, adv, shot, hold, evalGame, check }) {
      await page.mouse.move(640, 360);
      // Ondate ridotte per il test (stessa logica del gioco completo)
      await evalGame(() => {
        const g = window.__game;
        g.enemies.enabled = true;
        g.enemies.customWaves = [
          { title: 'Test fanteria', spawns: { grunt: 2, gunner: 1, drone: 1 } },
          { title: 'Test Bruto', spawns: { brute: 1 } },
        ];
      });
      // pagina nuova: si parte dal menu; dopo altre fasi si riavvia direttamente
      const used = await evalGame(() => window.__game.dirty);
      if (!used) await page.click('[data-action="play"]');
      else await evalGame(() => { const g = window.__game; g.toMenu(); g.start('ironman'); });
      await page.mouse.move(640, 360);
      await adv(300);
      await evalGame(() => { const g = window.__game; g.cameraRig.pitch = 0.15; });
      await adv(3400);
      let s = await state();
      check(s.wave === 1 && s.totalWaves === 2, `ondata 1 avviata (${s.wave}/${s.totalWaves})`);
      await adv(2500);
      s = await state();
      check(s.enemies >= 2, `nemici arrivati dai portali (${s.enemies})`);
      // inquadra i nemici
      const aimNearest = () => evalGame(() => {
        const g = window.__game;
        const h = g.hero.pos;
        let best = null; let bd = 1e9;
        for (const e of g.enemies.list) { if (!e.alive || e.state === 'spawn') continue; const d = e.position.distanceTo(h); if (d < bd) { bd = d; best = e; } }
        if (!best) return null;
        g.cameraRig.yaw = Math.atan2(-(best.position.x - h.x), -(best.position.z - h.z));
        g.cameraRig.pitch = 0.12;
        return best.type;
      });
      await aimNearest();
      await adv(200);
      await shot('40-enemies-arrive');

      // L'eroe resta fermo: i nemici devono avvicinarsi e attaccare
      const hp0 = s.hero.health;
      let sawAttack = false;
      for (let i = 0; i < 16 && !sawAttack; i++) {
        await adv(500);
        sawAttack = await evalGame(() => window.__game.enemies.list.some((e) => e.state === 'attack'));
      }
      check(sawAttack, 'i nemici attaccano (anticipazione visibile)');
      await aimNearest();
      await adv(250);
      await shot('41-enemy-attack');
      await adv(2500);
      s = await state();
      check(s.hero.health < hp0, `l'eroe subisce danni (${hp0} → ${s.hero.health})`);
      const tokensOk = await evalGame(() => window.__game.enemies.tokens <= window.__game.enemies.maxTokens);
      check(tokensOk, 'turni d\'attacco rispettati');

      // Combattimento: aggancio + repulsori + missili finché l'ondata è finita
      const fight = async (maxSteps, stopWave = 99) => {
        for (let i = 0; i < maxSteps; i++) {
          const st = await state();
          if (st.mode !== 'playing' || st.wave >= stopWave) return st;
          await evalGame(() => { const g = window.__game; g.hero.health = g.hero.def.maxHealth; g.hero.energy = g.hero.def.maxEnergy; });
          const t = await aimNearest();
          if (!t) { await adv(600); continue; }
          await evalGame(() => { const g = window.__game; g.combat.lockTarget = null; });
          await page.keyboard.press('Tab');
          if (i % 3 === 0) await page.keyboard.press('KeyQ');
          await page.mouse.down({ button: 'left' });
          await adv(900);
          await page.mouse.up({ button: 'left' });
          await adv(100);
        }
        return state();
      };
      let killsBefore = s.kills;
      s = await fight(30, 2);
      check(s.kills > killsBefore, `nemici sconfitti (${s.kills})`);
      for (let i = 0; i < 12 && s.wave < 2; i++) { await adv(500); s = await state(); }
      check(s.wave === 2, `seconda ondata (${s.wave})`);
      await adv(2500);
      const bruteIn = await evalGame(() => window.__game.enemies.list.some((e) => e.type === 'brute' && e.alive));
      check(bruteIn, 'arriva il Bruto');
      // aspetta un attacco telegrafato del Bruto
      await aimNearest();
      let bruteAtk = null;
      for (let i = 0; i < 30 && !bruteAtk; i++) {
        await evalGame(() => { const g = window.__game; g.hero.health = g.hero.def.maxHealth; });
        await adv(300);
        bruteAtk = await evalGame(() => { const b = window.__game.enemies.list.find((e) => e.type === 'brute'); return b && b.state === 'attack' ? b.attack.name : null; });
      }
      check(!!bruteAtk, `attacco telegrafato del Bruto (${bruteAtk})`);
      await aimNearest();
      await adv(300);
      await shot('42-brute-attack');
      s = await fight(40);
      for (let i = 0; i < 14 && s.mode === 'playing'; i++) { await adv(500); s = await state(); }
      check(s.mode === 'victory', `vittoria dopo l'ultima ondata (${s.mode})`);
      const endVisible = await evalGame(() => !document.querySelector('#screen-end').classList.contains('hidden'));
      check(endVisible, 'schermata di vittoria');
      await shot('43-victory');

      // Sconfitta: l'eroe con pochi punti vita viene colpito
      await evalGame(() => {
        const g = window.__game;
        g.enemies.customWaves = [{ title: 'Test sconfitta', spawns: { grunt: 1 } }];
        g.toMenu();
        g.start('ironman');
      });
      await page.mouse.move(640, 360);
      await adv(200);
      await evalGame(() => {
        const g = window.__game;
        g.enemies.state = 'done';
        const p = g.hero.pos.clone(); p.z -= 2.2;
        const e = g.enemies.spawn('grunt', p, { spawnDur: 0.1 });
        e.cooldown = 0;
        g.hero.health = 5;
      });
      for (let i = 0; i < 12; i++) { await adv(400); s = await state(); if (s.mode === 'defeat') break; }
      check(s.mode === 'defeat', `sconfitta quando l'eroe cade (${s.mode})`);
      await shot('44-defeat');
    },
  },
  {
    name: 'Fase 4 — Hulk, Thor, Captain America: combo, abilità, parata, armi da lancio, finisher',
    tags: ['phase4'],
    async run({ page, state, adv, shot, hold, evalGame, check }) {
      const click = async (button = 'left', ms = 40) => { await page.mouse.down({ button }); await adv(ms); await page.mouse.up({ button }); };
      const tap = async (key, ms = 50) => { await page.keyboard.down(key); await adv(ms); await page.keyboard.up(key); };
      const setup = (z = 22, hp = 5000) => evalGame(([z, hp]) => {
        const g = window.__game;
        g.dummies.reset();
        for (const e of g.enemies.list) e.deactivate();
        const h = g.hero;
        h.health = h.def.maxHealth; h.energy = h.def.energy; h.cooldowns = {};
        h.spawn(new h.pos.constructor(0, 0, 25), Math.PI);
        g.cameraRig.yaw = 0; g.cameraRig.pitch = 0.12;
        g.cameraRig.snapTo(h);
        g.combat.lockTarget = null;
        window.__dummy = g.debug.spawnDummy(0, 0, z, hp);
      }, [z, hp]);
      const dummy = () => evalGame(() => { const d = window.__dummy; return { hp: d.hp, hits: d.hits, alive: d.alive, peak: d.peakY }; });
      const until = async (fn, arg, steps = 30, ms = 100) => { for (let i = 0; i < steps; i++) { if (await evalGame(fn, arg)) return true; await adv(ms); } return false; };

      // Menu: selezione dell'eroe con le schede (tasti 1-4)
      await evalGame(() => { const g = window.__game; if (g.dirty) g.toMenu(); g.enemies.enabled = false; });
      await adv(100);
      await page.keyboard.press('Digit2');
      const sel = await evalGame(() => ({ card: document.querySelector('.hero-card.selected')?.dataset.hero, play: document.querySelector('[data-action="play"]').textContent }));
      check(sel.card === 'hulk' && /Hulk/.test(sel.play), `selezione eroe dal menu (${sel.card}, "${sel.play.trim()}")`);
      await shot('50-hero-select');
      await page.click('[data-action="play"]');
      await page.mouse.move(640, 360);
      await adv(300);
      let s = await state();
      check(s.hero.id === 'hulk' && s.mode === 'playing', `partita con Hulk (${s.hero.id})`);

      for (const id of ['hulk', 'thor', 'captain']) {
        console.log(`  — ${id}`);
        if (id !== 'hulk') {
          await evalGame((id) => { const g = window.__game; g.toMenu(); g.enemies.enabled = false; g.start(id); }, id);
          await page.mouse.move(640, 360);
          await adv(300);
        }

        // 1) Combo base a 4 colpi
        await setup(22);
        await adv(150);
        for (let i = 0; i < 4; i++) { await click(); await adv(180); }
        await adv(150);
        await shot(`5-${id}-combo`);
        await adv(600);
        let d = await dummy();
        check(d.hits >= 3, `${id}: combo corpo a corpo (${d.hits} colpi)`);

        // 2) Attacco pesante / arma da lancio (tasto destro)
        if (id === 'hulk') {
          await setup(22);
          await adv(100);
          await page.mouse.down({ button: 'right' }); await adv(750); await page.mouse.up({ button: 'right' });
          await adv(700);
          d = await dummy();
          check(5000 - d.hp >= 40, `hulk: pugno caricato (${Math.round(5000 - d.hp)} danni)`);
        } else {
          await setup(14);
          await adv(100);
          await click('right');
          await adv(250);
          s = await state();
          const out = s.hero.weapon !== 'hand' && s.hero.weapon !== 'arm';
          check(out, `${id}: arma lanciata (${s.hero.weapon})`);
          await shot(`5-${id}-throw`);
          await adv(500);
          if (id === 'thor') { await click('right'); await adv(100); } // richiamo del martello
          const back = await until(() => { const h = window.__game.hero; return (h.hammerState || h.shieldState) === (h.hammerState ? 'hand' : 'arm'); }, null, 40, 100);
          d = await dummy();
          check(d.hits >= 1, `${id}: l'arma colpisce il bersaglio (${d.hits} colpi)`);
          check(back, `${id}: l'arma torna in mano`);
        }

        // 3) Abilità Q ed E
        for (const [key, label, wait] of [['KeyQ', 'Q', 1300], ['KeyE', 'E', 2600]]) {
          await setup(id === 'captain' && key === 'KeyQ' ? 17 : 20.5);
          await adv(150);
          await tap(key);
          await adv(Math.min(450, wait));
          await shot(`5-${id}-${label.toLowerCase()}`);
          await adv(wait - 450);
          d = await dummy();
          s = await state();
          check(5000 - d.hp > 0, `${id}: abilità ${label} (${Math.round(5000 - d.hp)} danni)`);
          check(s.hero.action === null || s.hero.action === undefined, `${id}: abilità ${label} conclusa (${s.hero.action})`);
          await adv(400);
        }

        // 4) Parata perfetta (R al momento giusto) e contrattacco
        await setup(40);
        await evalGame(() => {
          const g = window.__game;
          const p = g.hero.pos.clone(); p.z -= 2.0;
          window.__grunt = g.enemies.spawn('grunt', p, { spawnDur: 0.05 });
          window.__grunt.cooldown = 99;
        });
        await adv(200);
        await evalGame(() => { const e = window.__grunt; if (e.state !== 'attack') e.slash(); });
        const ready = await until(() => { const a = window.__grunt.attack; return a && a.phase === 'windup' && a.t >= a.windup - 0.1; }, null, 40, 30);
        const hp0 = (await state()).hero.health;
        await tap('KeyR', 40);
        await adv(250);
        const parry = await evalGame(() => ({ st: window.__grunt.state, counter: window.__game.hero.counterT > 0 }));
        s = await state();
        check(ready && parry.st === 'stagger' && parry.counter, `${id}: parata perfetta (${parry.st}, contrattacco ${parry.counter})`);
        check(s.hero.health === hp0, `${id}: nessun danno con la parata (${hp0} → ${s.hero.health})`);
        await shot(`5-${id}-parry`);
        const gHp = await evalGame(() => window.__grunt.hp);
        await click();
        await adv(700);
        const gAfter = await evalGame(() => ({ hp: window.__grunt.hp, alive: window.__grunt.alive }));
        check(!gAfter.alive || gAfter.hp < gHp, `${id}: contrattacco (${Math.round(gHp)} → ${Math.round(gAfter.hp)})`);

        // 5) Guardia: il colpo viene ridotto
        await setup(40);
        await evalGame(() => {
          const g = window.__game;
          const p = g.hero.pos.clone(); p.z -= 2.0;
          window.__grunt = g.enemies.spawn('grunt', p, { spawnDur: 0.05 });
          window.__grunt.cooldown = 99; // attacca solo quando lo decide il test
        });
        await adv(150);
        await page.keyboard.down('KeyR');
        await adv(300);
        const hpG = (await state()).hero.health;
        await evalGame(() => {
          const e = window.__grunt; const h = window.__game.hero;
          e.position.set(h.pos.x, e.position.y, h.pos.z - 2.0); e.vel.set(0, 0, 0);
          if (e.state !== 'attack') e.slash();
        });
        await adv(900);
        s = await state();
        await page.keyboard.up('KeyR');
        const loss = hpG - s.hero.health;
        check(loss >= 1 && loss < 14 * 0.6, `${id}: guardia riduce il danno (−${loss} invece di −14)`);

        // 6) Movimento speciale
        await setup(40);
        await adv(100);
        if (id === 'hulk') {
          await page.keyboard.down('Space'); await adv(800); await page.keyboard.up('Space');
          let peak = 0;
          for (let i = 0; i < 8; i++) { await adv(100); peak = Math.max(peak, (await state()).hero.pos[1]); }
          check(peak > 6, `hulk: super salto caricato (quota ${peak.toFixed(1)} m)`);
          await shot('5-hulk-leap');
          const landed = await until(() => window.__game.hero.grounded, null, 40, 100);
          check(landed, 'hulk: atterraggio pesante');
        } else if (id === 'thor') {
          await tap('Space'); await adv(180); await tap('Space'); await adv(300);
          await page.keyboard.down('KeyW'); await adv(1000);
          s = await state();
          await page.keyboard.up('KeyW');
          check(s.hero.mode === 'flight' && s.hero.speed > 15, `thor: volo (${s.hero.mode}, ${s.hero.speed} m/s)`);
          await shot('5-thor-flight');
          await page.keyboard.down('KeyC');
          const landed = await until(() => window.__game.hero.grounded, null, 50, 100);
          await page.keyboard.up('KeyC');
          check(landed, 'thor: atterraggio dal volo');
        } else {
          await tap('Space'); await adv(250);
          const y1 = (await state()).hero.pos[1];
          await tap('Space');
          let peak = 0; let flip = false;
          for (let i = 0; i < 6; i++) { await adv(80); peak = Math.max(peak, (await state()).hero.pos[1]); flip = flip || await evalGame(() => window.__game.hero.spinX > 0); }
          check(peak > y1 + 0.8 && flip, `captain: doppio salto con capriola (quota ${peak.toFixed(1)} m)`);
          await until(() => window.__game.hero.grounded, null, 40, 100);
        }

        // 7) Finisher su un bersaglio indebolito
        await setup(22, 100);
        await adv(100);
        await page.keyboard.press('Tab');
        await evalGame(() => { window.__dummy.hp = 15; });
        await adv(60);
        const cand = await evalGame(() => window.__game.combat.finisherCandidate === window.__dummy);
        check(cand, `${id}: finisher disponibile`);
        await page.keyboard.press('KeyF');
        await adv(450);
        await shot(`5-${id}-finisher`);
        await adv(1600);
        d = await dummy();
        s = await state();
        check(!d.alive, `${id}: il finisher elimina il bersaglio`);
        check(!s.hero.action, `${id}: finisher concluso (${s.hero.action})`);
      }
      await evalGame(() => { const g = window.__game; g.dummies.reset(); for (const e of g.enemies.list) e.deactivate(); });
    },
  },
];
