// Headless gameplay test: boots index.html, runs CPU-vs-CPU matches by stepping EW.match.update(1/60)
// directly (no waiting for real-time frames), reports results and page errors.
// Usage: node tools/sim-test.js [pairs=ignis:frost,thunder:terra] [maxSeconds=120] [shotDir]
const { launch } = require('./browser.js');
(async () => {
  const pairs = (process.argv[2] || 'ignis:frost').split(',').map(p => p.split(':'));
  const maxSec = +(process.argv[3] || 120);
  const shotDir = process.argv[4] || null;
  const { browser, page, errors } = await launch({ url: 'index.html', width: 640, height: 360 });
  await page.waitForFunction(() => window.EW && EW.ready, null, { timeout: 120000 });
  console.log('boot ok; modules:', await page.evaluate(() => ['post', 'vfx', 'audio', 'anim', 'rig', 'ui', 'modes', 'ai'].map(k => k + ':' + (EW[k] ? 'y' : 'n')).join(' ')));
  for (const [a, b] of pairs) {
    const t0 = Date.now();
    const res = await page.evaluate(([a, b, maxSec]) => {
      let result = null; const errs = [];
      EW.match.start({ mode: 'versus', arena: 'dragon', rounds: 1, timer: 60, skipIntro: true,
        fighters: [{ charId: a, control: 'ai', difficulty: 'expert' }, { charId: b, control: 'ai', difficulty: 'expert' }], onEnd: r => { result = r; } });
      const counts = {};
      const off = EW.events.on('hit', e => { counts.hits = (counts.hits || 0) + 1; });
      const offs = ['parry', 'perfectDodge', 'guardBreak', 'grabTech', 'wallSplat', 'counter', 'ultimate:start'].map(k => EW.events.on(k, () => { counts[k] = (counts[k] || 0) + 1; }));
      let frames = 0;
      try { while (!result && frames < maxSec * 60) { EW.match.update(1 / 60); frames++; } } catch (e) { errs.push(String(e.stack || e)); }
      off(); offs.forEach(o => o());
      const f = EW.match.fighters.map(x => ({ id: x.id, hp: Math.round(x.hp), state: x.state }));
      return { result, frames, counts, f, errs };
    }, [a, b, maxSec]);
    console.log(`${a} vs ${b}: ${res.result ? 'winner=' + res.result.winner + ' stats=' + JSON.stringify(res.result.stats) : 'NO RESULT'} frames=${res.frames} events=${JSON.stringify(res.counts)} fighters=${JSON.stringify(res.f)} ${(Date.now() - t0)}ms`);
    if (res.errs.length) console.log('  errors:', res.errs.join('\n'));
    if (shotDir) { await page.waitForTimeout(500); await page.screenshot({ path: `${shotDir}/sim-${a}-${b}.jpg`, quality: 60 }); }
  }
  const uniq = [...new Set(errors.filter(e => !/ERR_FILE_NOT_FOUND|Failed to load resource/.test(e)))];
  console.log('page errors:', uniq.length ? uniq.slice(0, 15).join('\n') : 'none');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
