#!/usr/bin/env bash
# One-off cleanup of the VPS (via limpiar-servidor.bat). Touches only disposable things:
# Docker build cache, old env backups in /tmp, old helper scripts, and the system journal beyond 200 MB.
# Never touches running containers, images in use, volumes, databases or /opt/sabero*.
set -u
echo "== Antes =="; df -h / | tail -1; docker system df | sed -n '1p;5p'

echo; echo "== Cache de compilacion de Docker =="
docker builder prune -af

echo; echo "== Copias de .env de despliegues viejos en /tmp =="
count=0
for d in /tmp/tmp.*; do
  [ -d "$d" ] || continue
  if [ -f "$d/backend/.env.production" ] || [ -f "$d/platform/.env.runtime" ]; then rm -rf "$d"; count=$((count+1)); fi
done
echo "Borradas: $count"

echo; echo "== Scripts viejos en /tmp =="
rm -fv /tmp/diagnostico-picker.sh /tmp/logs-ia.sh /tmp/revisar-servidor.sh /tmp/revision-servidor.txt

echo; echo "== Diario del sistema (se deja 200 MB) =="
journalctl --vacuum-size=200M 2>&1 | tail -1

echo; echo "== Despues =="; df -h / | tail -1; docker system df | sed -n '1p;5p'
echo; echo "Contenedores en marcha:"; docker ps --format "{{.Names}}: {{.Status}}"
echo "Limpieza terminada."
