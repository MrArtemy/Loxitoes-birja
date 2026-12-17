#!/bin/zsh
set -eu
cd "${0:A:h}"
if ! command -v python3 >/dev/null; then
  echo "Установите Python 3.13 или 3.14 с python.org"
  exit 1
fi
if [[ ! -x .venv/bin/python ]]; then
  python3 -m venv .venv
fi
if ! cmp -s backend/requirements.txt .venv/installed.txt; then
  .venv/bin/python -m pip install -r backend/requirements.txt || NO_PROXY='*' no_proxy='*' .venv/bin/python -m pip install -r backend/requirements.txt
  cp backend/requirements.txt .venv/installed.txt
fi
export LOXITO_DEMO=${LOXITO_DEMO:-0}
if ! command -v node > /dev/null; then
  export PATH="/Applications/ChatGPT.app/Contents/Resources:/opt/homebrew/bin:/usr/local/bin:$PATH"
fi
if ! node -e "require('node:sqlite');process.exit(Number(process.versions.node.split('.')[0])<24?1:0)" 2>/dev/null; then
  echo "Установите Node.js 24 для общих правил сделок"
  exit 1
fi
default_port=8020
if [[ "$LOXITO_DEMO" == 1 ]]; then default_port=8050; fi
port=${LOXITO_PORT:-$default_port}
url="http://loxito.localhost:$port"
echo "Сайт  $url"
echo "Администрирование  http://admin.loxito.localhost:$port"
echo "Для остановки нажмите Control+C"
if curl --noproxy '*' -fsS "http://127.0.0.1:$port/logo.svg" 2>/dev/null | cmp -s - frontend/logo.svg; then
  open "$url"
  exit 0
fi
(
 for n in {1..60}; do
   if curl --noproxy '*' -fsS "http://127.0.0.1:$port/logo.svg" 2>/dev/null | cmp -s - frontend/logo.svg; then
     open "$url"
     break
   fi
   sleep 0.25
 done
) &
exec .venv/bin/python -m uvicorn app:app --app-dir backend --host 127.0.0.1 --port "$port"
