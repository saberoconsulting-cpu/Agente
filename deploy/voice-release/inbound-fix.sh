#!/bin/bash
set -Eeuo pipefail
cd /opt/sabero
exec 9>/run/sabero-audio.lock
flock -n 9
file=backend/src/modules/whatsapp/whatsapp.service.ts
backup=$(mktemp -d /opt/sabero-inbound.XXXXXXXX)
cp -p "$file" "$backup/original.ts"
old_backend=$(docker inspect -f '{{.Image}} {{.Config.Image}}' "$(docker compose -f docker-compose.production.yml ps -q backend)")
old_worker=$(docker inspect -f '{{.Image}} {{.Config.Image}}' "$(docker compose -f docker-compose.production.yml ps -q worker)")
changed=0
restore(){
  trap - ERR
  cp -p "$backup/original.ts" "$file"
  read -r id tag <<< "$old_backend"; docker tag "$id" "$tag"
  read -r id tag <<< "$old_worker"; docker tag "$id" "$tag"
  if (( changed )); then docker compose -f docker-compose.production.yml up -d --no-build --no-deps --force-recreate backend worker; fi
  exit 1
}
trap restore ERR
python3 - "$file" <<'PY'
import sys
path=sys.argv[1]
with open(path,encoding='utf8') as f: source=f.read()
old='rawPayload: message, inboundEventId: this.platform?.mongo ? eventId : undefined,'
new='rawPayload: message, inboundEventId: undefined,'
if source.count(old)!=1: raise SystemExit('El código del servidor difiere. No se aplicó el cambio.')
with open(path,'w',encoding='utf8') as f: f.write(source.replace(old,new))
PY
docker compose -f docker-compose.production.yml build backend worker
changed=1
docker compose -f docker-compose.production.yml up -d --no-build --no-deps backend worker
for i in {1..25}; do
  if docker compose -f docker-compose.production.yml exec -T backend node -e 'fetch("http://127.0.0.1:3001/api/v1/health/ready").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'; then break; fi
  sleep 3
done
docker compose -f docker-compose.production.yml exec -T backend node -e 'fetch("http://127.0.0.1:3001/api/v1/health/ready").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'
docker compose -f docker-compose.production.yml restart nginx
echo INBOUND_FIX_OK
