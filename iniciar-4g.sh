#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Erro: Node.js não encontrado. Instale Node.js 18+ em https://nodejs.org"
  exit 1
fi

echo "Iniciando Karaokê C.Maki (Modo 4G / Internet)..."
if ! command -v cloudflared >/dev/null 2>&1 && [ ! -x "./cloudflared" ]; then
  echo "[AVISO] cloudflared não encontrado — o QR Code ficará só no Wi-Fi local."
  echo "        Para instalar: veja https://github.com/cloudflare/cloudflared/releases/latest"
fi

URL="http://localhost:${PORT:-3456}"
if command -v xdg-open >/dev/null 2>&1; then
  (sleep 1 && xdg-open "$URL" >/dev/null 2>&1 || true) &
elif command -v open >/dev/null 2>&1; then
  (sleep 1 && open "$URL" >/dev/null 2>&1 || true) &
fi

exec node server.js --tunnel
