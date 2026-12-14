#!/bin/bash
set -Eeuo pipefail
umask 077
src=$(dirname "$(readlink -f "$0")")
cd /opt/sabero
exec 9>/run/sabero-audio.lock
flock -n 9
backup=$(mktemp -d /opt/sabero-services-release.XXXXXXXX)
files=(backend/src/modules/agent-settings/agent-settings.service.ts backend/src/modules/agent-settings/agent-settings.controller.ts frontend/src/features/agent-settings/agent-config.tsx frontend/src/components/dashboard.tsx)
tar -czf "$backup/original.tgz" "${files[@]}"
for service in backend worker frontend; do
  docker inspect -f '{{.Image}} {{.Config.Image}}' "$(docker compose -f docker-compose.production.yml ps -q "$service")" >> "$backup/images"
done
changed=0
restore(){
  trap - ERR
  set +e
  tar -xzf "$backup/original.tgz"
  while read -r id tag; do docker tag "$id" "$tag"; done < "$backup/images"
  if (( changed )); then docker compose -f docker-compose.production.yml up -d --no-build --no-deps --force-recreate backend worker frontend; fi
  exit 1
}
trap restore ERR
tar -xzf "$src/services-release.tgz" --no-same-owner
export BUILDKIT_PROGRESS=plain
docker compose -f docker-compose.production.yml build backend worker frontend
changed=1
docker compose -f docker-compose.production.yml up -d --no-build --no-deps backend worker frontend
for i in {1..30}; do
  if docker compose -f docker-compose.production.yml exec -T backend node -e 'fetch("http://127.0.0.1:3001/api/v1/health/ready").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'; then break; fi
  sleep 3
done
docker compose -f docker-compose.production.yml exec -T backend node -e 'Promise.all(["http://127.0.0.1:3001/api/v1/health/ready","http://frontend:3000/"].map(u=>fetch(u).then(r=>{if(!r.ok)throw Error(u)}))).catch(()=>process.exit(1))'
docker compose -f docker-compose.production.yml restart nginx
echo SERVICES_RELEASE_OK
