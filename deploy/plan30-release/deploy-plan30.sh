#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd /opt/sabero
release="$(dirname "$(readlink -f "$0")")"
files=(platform/src/provisioner.mjs platform/src/access-notifications.mjs frontend/src/features/dashboard/my-plan.tsx)
agent=(docker compose -f docker-compose.production.yml)
platform=(docker compose --project-directory /opt/sabero/platform -f platform/compose.yml)
python3 "$release/aplicar.py" "$PWD" --check
old_frontend="$("${agent[@]}" ps -q frontend)"
old_provisioner="$("${platform[@]}" ps -q provisioner)"
test -n "$old_frontend" && test -n "$old_provisioner"
frontend_image="$(docker inspect --format '{{.Image}}' "$old_frontend")"
frontend_tag="$(docker inspect --format '{{.Config.Image}}' "$old_frontend")"
provisioner_image="$(docker inspect --format '{{.Image}}' "$old_provisioner")"
provisioner_tag="$(docker inspect --format '{{.Config.Image}}' "$old_provisioner")"
backup="$(mktemp -d /opt/sabero-plan30-backup.XXXXXXXX)"
tar -czf "$backup/source.tar.gz" "${files[@]}"
rollback() {
  code=$?
  trap - ERR
  echo "Error durante la publicación. Restaurando los servicios anteriores." >&2
  tar -xzf "$backup/source.tar.gz" -C /opt/sabero
  docker tag "$frontend_image" "$frontend_tag"
  docker tag "$provisioner_image" "$provisioner_tag"
  "${agent[@]}" up -d --no-build --no-deps --force-recreate frontend || true
  "${platform[@]}" up -d --no-build --no-deps --force-recreate provisioner || true
  exit "$code"
}
trap rollback ERR
python3 "$release/aplicar.py" "$PWD"
"${platform[@]}" build provisioner
"${agent[@]}" build frontend
"${platform[@]}" up -d --no-build --no-deps --force-recreate provisioner
"${agent[@]}" up -d --no-build --no-deps --force-recreate frontend
ready=false
for attempt in {1..25}; do
  if "${agent[@]}" exec -T frontend node -e 'fetch("http://127.0.0.1:3000/",{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' &&
     tail_logs="$("${platform[@]}" logs --no-color provisioner 2>&1)" && [[ "$tail_logs" == *'Provisioner running'* ]]; then
    ready=true
    break
  fi
  sleep 2
done
if [ "$ready" != true ]; then
  echo 'Los servicios nuevos no quedaron listos.' >&2
  false
fi
if test -n "$("${agent[@]}" ps -q nginx)"; then "${agent[@]}" restart nginx; fi
"${platform[@]}" exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d sabero_control < "$release/repair.sql"
trap - ERR
echo "Planes de 30 días publicados. Copia anterior: $backup"
