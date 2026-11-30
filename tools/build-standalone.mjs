// Crea dist/iron-protocol.html: un unico file HTML autosufficiente (Three.js, codice, stile inclusi)
// che si apre con un doppio clic, senza server.
// Uso (dalla cartella del progetto):
//   npm install --no-save esbuild
//   node tools/build-standalone.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(process.cwd(), 'noop.js'));
const esbuild = require('esbuild');

const threePlugin = {
  name: 'three-vendor',
  setup(build) {
    build.onResolve({ filter: /^three$/ }, () => ({ path: path.join(root, 'vendor/three/three.module.min.js') }));
    build.onResolve({ filter: /^three\/addons\// }, (a) => ({ path: path.join(root, 'vendor/three/addons', a.path.slice('three/addons/'.length)) }));
  },
};

const result = await esbuild.build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  write: false,
  legalComments: 'none',
  plugins: [threePlugin],
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '');
html = html.replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}\n</style>`);
html = html.replace('<script type="module" src="src/main.js"></script>', () => `<script>\n/* Three.js (MIT) © 2010-2024 three.js authors */\n${js}\n</script>`);
// Incorpora gli asset del manifest (es. l'armatura HD generata con Higgsfield) come base64.
const manifestPath = path.join(root, 'assets/manifest.json');
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const files = {};
  for (const v of Object.values(manifest)) {
    if (typeof v === 'string' && /\.(glb|gltf)$/i.test(v) && fs.existsSync(path.join(root, v))) {
      files[v] = 'data:model/gltf-binary;base64,' + fs.readFileSync(path.join(root, v)).toString('base64');
    }
  }
  const payload = JSON.stringify({ manifest, files }).replace(/</g, '\\u003c');
  html = html.replace('<script>\n/* Three.js', () => `<script>window.__IRON_ASSETS = ${payload};</script>\n<script>\n/* Three.js`);
}
const out = path.join(root, 'dist/iron-protocol.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`Creato ${path.relative(root, out)} (${(html.length / 1024 / 1024).toFixed(2)} MB)`);
