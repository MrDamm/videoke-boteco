#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Erro: Node.js não encontrado. Instale Node.js 18+ em https://nodejs.org"
  exit 1
fi

echo "Iniciando Videokê de Boteco..."
URL="http://localhost:${PORT:-3456}"
if command -v xdg-open >/dev/null 2>&1; then
  (sleep 1 && xdg-open "$URL" >/dev/null 2>&1 || true) &
elif command -v open >/dev/null 2>&1; then
  (sleep 1 && open "$URL" >/dev/null 2>&1 || true) &
fi

exec node server.js
