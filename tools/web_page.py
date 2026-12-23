"""Assembla la pagina Web giocabile: python web_page.py <export_web> <copertina.png> <uscita>"""
import sys, os, gzip, shutil
from PIL import Image
src, cover, out = sys.argv[1:4]
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "cenere")
os.makedirs(out, exist_ok=True)
for f in ("index.js", "index.audio.worklet.js", "index.audio.position.worklet.js"):
    shutil.copy(os.path.join(src, f), out)
for a, b in (("cinzel-latin-400-normal", "cinzel"), ("eb-garamond-latin-400-normal", "garamond")):
    shutil.copy(f"{here}/assets/fonts/{a}.woff2", f"{out}/{b}.woff2")
Image.open(cover).convert("RGB").save(f"{out}/copertina.jpg", quality=86)
pck = open(f"{src}/index.pck", "rb").read()
n = -(-len(pck) // 3)
tot = 0
for i in range(3):
    open(f"{out}/dati{i}.bin", "wb").write(pck[i * n:(i + 1) * n]); tot += len(pck[i * n:(i + 1) * n])
w = gzip.compress(open(f"{src}/index.wasm", "rb").read(), 9, mtime=0)
open(f"{out}/motore.bin", "wb").write(w); tot += len(w)
html = open(f"{here}/web/index.html", encoding="utf-8").read().replace("__TOT__", str(tot))
open(f"{out}/index.html", "w", encoding="utf-8").write(html)
print(tot)
