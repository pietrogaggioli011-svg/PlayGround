#!/usr/bin/env bash
# Avvio ripetibile: installa le dipendenze, compila con Vite e serve dist/ su PORT (default 3000).
set -euo pipefail
cd "$(dirname "$0")"
PORT="${PORT:-3000}"
export PORT
if [[ ! -d node_modules/vite || ! -d node_modules/three ]]; then
  /usr/bin/time -p npm ci --no-audit --no-fund
fi
/usr/bin/time -p npx vite build --base ./
if [[ -n "${OPENCODE_WEB_DIR:-}" ]]; then
  /usr/bin/time -p node -e 'require("fs").writeFileSync(process.env.OPENCODE_WEB_DIR+"/deployment-output.json",JSON.stringify({project:process.cwd(),directory:require("path").resolve("dist")}))'
fi
exec node serve.mjs dist
