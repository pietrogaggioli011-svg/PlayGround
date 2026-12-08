#!/usr/bin/env python3
"""Crea dist/fulgor.html: il gioco intero in UN solo file HTML.

Incorpora moduli JS (gioco + three.js), CSS e modelli .glb (base64).
Al caricamento uno script classico trasforma ogni modulo in un blob URL,
inserisce una import map che punta ai blob e avvia main.js, quindi il file
si apre anche con doppio clic (file://) senza server.

Uso:  python3 tools/build_single_html.py [--out dist/fulgor.html]
"""
import argparse
import base64
import json
import posixpath
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS = ['fulgor', 'drone', 'city_kit', 'props']

# import/export ... from '<spec>'  e  import '<spec>'
SPEC_RE = re.compile(r"""(\bfrom\s*|\bimport\s*)(['"])([^'"\n]+)\2""")


def key_for(path):
    """Percorso relativo al repo -> specificatore usato nella import map."""
    if path == 'vendor/three/three.module.js':
        return 'three'
    if path == 'vendor/three/three.core.js':
        return 'three-core'
    if path.startswith('vendor/three/addons/'):
        return 'three/addons/' + path[len('vendor/three/addons/'):]
    if path.startswith('src/'):
        return 'app/' + path[len('src/'):]
    raise ValueError(f'modulo inatteso: {path}')


def path_for(spec, importer):
    """Specificatore -> percorso relativo al repo (None se non è un modulo locale)."""
    if spec.startswith('./') or spec.startswith('../'):
        return posixpath.normpath(posixpath.join(posixpath.dirname(importer), spec))
    if spec == 'three':
        return 'vendor/three/three.module.js'
    if spec.startswith('three/addons/'):
        return 'vendor/three/addons/' + spec[len('three/addons/'):]
    return None  # URL d'esempio nei commenti di GLTFLoader, ecc.


def collect(entry):
    """Visita il grafo degli import partendo da entry; ritorna {path: sorgente riscritta}."""
    out, todo = {}, [entry]
    while todo:
        path = todo.pop()
        if path in out:
            continue
        src = (ROOT / path).read_text(encoding='utf-8')

        def repl(m):
            target = path_for(m.group(3), path)
            if target is None or not (ROOT / target).is_file():
                return m.group(0)
            todo.append(target)
            return f'{m.group(1)}{m.group(2)}{key_for(target)}{m.group(2)}'

        out[path] = SPEC_RE.sub(repl, src)
    return out


def js_string(text):
    """Stringa JS sicura dentro <script>: niente </script, <!-- o U+2028/9 nudi."""
    s = json.dumps(text, ensure_ascii=False)
    return (s.replace('</', '<\\/').replace('<!--', '\\u003C!--')
             .replace('\u2028', '\\u2028').replace('\u2029', '\\u2029'))


BOOT = r"""
(function () {
  var M = window.__FULGOR_MODULES, A = window.__FULGOR_GLB;
  var imports = {};
  Object.keys(M).forEach(function (k) {
    imports[k] = URL.createObjectURL(new Blob([M[k]], { type: 'text/javascript' }));
  });
  var assets = {};
  Object.keys(A).forEach(function (k) {
    var bin = atob(A[k]), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    assets[k] = URL.createObjectURL(new Blob([u8], { type: 'model/gltf-binary' }));
  });
  window.FULGOR_ASSETS = assets;
  delete window.__FULGOR_MODULES; delete window.__FULGOR_GLB;
  var map = document.createElement('script');
  map.type = 'importmap';
  map.textContent = JSON.stringify({ imports: imports });
  document.head.appendChild(map);
  var main = document.createElement('script');
  main.type = 'module';
  main.textContent = "import 'app/main.js';";
  document.body.appendChild(main);
})();
"""


def build(out_path):
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    css = (ROOT / 'src/style.css').read_text(encoding='utf-8')
    mods = collect('src/main.js')

    # CSS inline (l'unico url() è la keyart opzionale, inattiva senza immagine)
    html, n = re.subn(r'<link rel="stylesheet" href="src/style.css">',
                      lambda _: '<style>\n' + css.replace('</style', '<\\/style') + '\n</style>', html)
    assert n == 1, 'link al CSS non trovato'
    html, n = re.subn(r'<script type="importmap">.*?</script>\n', '', html, flags=re.S)
    assert n == 1, 'import map non trovata'

    parts = ['<script>\nwindow.__FULGOR_MODULES = {\n']
    parts += [f'{js_string(key_for(p))}: {js_string(src)},\n' for p, src in sorted(mods.items())]
    parts.append('};\nwindow.__FULGOR_GLB = {\n')
    for name in MODELS:
        b64 = base64.b64encode((ROOT / f'assets/models/{name}.glb').read_bytes()).decode('ascii')
        parts.append(f'"{name}": "{b64}",\n')
    parts.append('};\n</script>\n<script>' + BOOT + '</script>')
    payload = ''.join(parts)

    html, n = re.subn(r'<script type="module" src="src/main.js"></script>', lambda _: payload, html)
    assert n == 1, 'script main.js non trovato'

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html, encoding='utf-8')
    print(f'{out_path}  {out_path.stat().st_size / 1e6:.2f} MB  ({len(mods)} moduli, {len(MODELS)} modelli)')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=str(ROOT / 'dist/fulgor.html'))
    build(Path(ap.parse_args().out).resolve())
