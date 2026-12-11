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
];
