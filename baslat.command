#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js bulunamadı. Önce https://nodejs.org adresinden kur, sonra bu dosyayı tekrar aç."
  read -n 1 -s -r -p "Kapatmak için bir tuşa bas..."
  exit 1
fi
node server.js
echo
read -n 1 -s -r -p "Sunucu durdu. Kapatmak için bir tuşa bas..."
