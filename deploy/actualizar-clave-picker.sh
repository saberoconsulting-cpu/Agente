#!/usr/bin/env bash
# Replaces only GOOGLE_PICKER_API_KEY in the server env file and recreates the backend. Never prints the key.
set -eu
APP_DIR=/opt/sabero
SRC=/tmp/picker.env.tmp
ENVF="$APP_DIR/backend/.env.production"
[ -s "$SRC" ] || { echo "ERROR: falta $SRC"; exit 1; }
VAL="$(grep -E '^GOOGLE_PICKER_API_KEY=' "$SRC" | head -1 | cut -d= -f2- | tr -d '"\r')"
case "$VAL" in AIza*) ;; *) echo "ERROR: la clave no parece valida (debe empezar por AIza)"; rm -f "$SRC"; exit 1;; esac
cp -a "$ENVF" "$ENVF.bak-picker"
TMP="$(mktemp "$APP_DIR/backend/.env.production.picker.XXXXXX")"
KEY=GOOGLE_PICKER_API_KEY VAL="$VAL" awk 'BEGIN{k=ENVIRON["KEY"];v=ENVIRON["VAL"];d=0} index($0,k"=")==1{print k"=\""v"\"";d=1;next} {print} END{if(!d)print k"=\""v"\""}' "$ENVF" > "$TMP"
chmod --reference="$ENVF" "$TMP"; chown --reference="$ENVF" "$TMP"
mv "$TMP" "$ENVF"
rm -f "$SRC"
cd "$APP_DIR"
docker compose -f docker-compose.production.yml up -d --force-recreate backend
sleep 12
docker compose -f docker-compose.production.yml ps backend
docker compose -f docker-compose.production.yml exec -T backend node -e '
const k=(process.env.GOOGLE_PICKER_API_KEY||"").trim(),c=(process.env.GOOGLE_CLIENT_ID||"").trim(),a=(process.env.GOOGLE_APP_ID||"").trim();
console.log("Clave del selector configurada:",k.startsWith("AIza")&&k.length===39);
console.log("App ID coincide con el proyecto OAuth:",Boolean(a&&c.match(/^(\d+)-/)?.[1]===a));
'
echo "Listo. Copia de seguridad: $ENVF.bak-picker"
