#!/usr/bin/env bash
# Avvio ripetibile: installa le dipendenze, compila con Vite e serve dist/ su PORT (default 3000).
set -euo pipefail
cd "$(dirname "$0")"
PORT="${PORT:-3000}"
export PORT

# Tempo di ogni comando: /usr/bin/time se presente, altrimenti misura interna di bash.
timed() {
  if [[ -x /usr/bin/time ]]; then
    /usr/bin/time -p "$@"
  else
    local start=$SECONDS
    "$@"
    echo "real $((SECONDS - start))s  ($*)" >&2
  fi
}

if [[ ! -d node_modules/vite || ! -d node_modules/three ]]; then
  timed npm ci --no-audit --no-fund
fi
timed npx vite build --base ./
if [[ -n "${OPENCODE_WEB_DIR:-}" ]]; then
  timed node -e 'require("fs").writeFileSync(process.env.OPENCODE_WEB_DIR+"/deployment-output.json",JSON.stringify({project:process.cwd(),directory:require("path").resolve("dist")}))'
fi
exec node serve.mjs dist
