// Test end-to-end: avvia il server, apre il gioco in Chromium headless (WebGL software),
// esegue scenari con input simulati, salva screenshot e fallisce se ci sono errori in console.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 4173 + Math.floor(Math.random() * 500);
const OUT = new URL('./screens/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || 'all';

const server = spawn(process.execPath, ['serve.mjs', 'dist'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await sleep(400);

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
// Chrome headless concede subito il pointer lock e poi genera di continuo movimenti del mouse
// sintetici, accumulati in eventi "coalesced" sempre più grandi (oltre un milione in pochi secondi):
// negli scenari lunghi (boss) la pagina esaurisce la memoria. Nei test la telecamera si orienta
// via codice, quindi il lock non serve: il gioco usa il trascinamento come nei browser che lo rifiutano.
await page.addInitScript(() => { Element.prototype.requestPointerLock = function () { return Promise.resolve(); }; });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

const state = async () => JSON.parse(await page.evaluate(() => window.render_game_to_text()));
const adv = (ms) => page.evaluate((t) => window.advanceTime(t), ms);
const shot = async (name) => { await page.screenshot({ path: `${OUT}${name}.jpg`, type: 'jpeg', quality: 72 }); console.log(`  📸 ${name}.jpg`); };
const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await adv(ms); for (const k of keys) await page.keyboard.up(k); };
const evalGame = (fn, arg) => page.evaluate(fn, arg);
let failures = 0;
const check = (cond, msg) => { console.log(`  ${cond ? '✔' : '✘'} ${msg}`); if (!cond) failures++; };

try {
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => window.__game && window.render_game_to_text, null, { timeout: 30000 });
  // modalità manuale; le ondate di nemici si attivano solo negli scenari che le testano
  await evalGame(() => { window.__game.manual = true; window.__game.enemies.enabled = false; });
  await adv(400);
  await shot('00-title');

  const scenarios = (await import('./scenarios.mjs')).default;
  for (const sc of scenarios) {
    if (only !== 'all' && !sc.tags.includes(only)) continue;
    console.log(`\n▶ ${sc.name}`);
    await sc.run({ page, state, adv, shot, hold, evalGame, check });
  }
} catch (err) {
  console.error(err);
  failures++;
} finally {
  const real = errors.filter((e) => !/pointer ?lock|requestPointerLock|WebGL: INVALID|GPU stall|GL Driver Message/i.test(e));
  console.log(`\nErrori console: ${real.length}`);
  real.slice(0, 15).forEach((e) => console.log('  ! ' + e));
  await browser.close();
  server.kill();
  if (real.length || failures) { console.log(`\nFALLITO (${failures} controlli, ${real.length} errori)`); process.exit(1); }
  console.log('\nOK');
}
