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
];
