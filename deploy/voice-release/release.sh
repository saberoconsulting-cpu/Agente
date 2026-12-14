#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
src=$(dirname "$(readlink -f "$0")")
cd /opt/sabero
exec 9>/run/sabero-audio.lock
flock -n 9
sha256sum -c "$src/base.sha256"
mapfile -t added < "$src/nuevos.txt"
for f in "${added[@]}" .env.voice; do
  if [[ -e "$f" ]]; then echo "Archivo ya existente: $f. Sin cambios."; exit 1; fi
done
a=(docker compose -f docker-compose.production.yml)
p=(docker compose --project-directory /opt/sabero/platform -f platform/compose.yml)
backup=$(mktemp -d /opt/sabero-audio-backup.XXXXXXXX)
echo "Respaldo: $backup"
awk '{print $2}' "$src/base.sha256" > "$backup/files"
tar -czf "$backup/source.tgz" -T "$backup/files"
for svc in backend worker frontend platform provisioner; do
  cmd=("${a[@]}")
  if [[ "$svc" = platform || "$svc" = provisioner ]]; then cmd=("${p[@]}"); fi
  id=$("${cmd[@]}" ps -q "$svc")
  test -n "$id"
  docker inspect -f '{{.Image}} {{.Config.Image}}' "$id" >> "$backup/images"
done
sql() { "${p[@]}" exec -T postgres psql -U postgres -d sabero_control -v ON_ERROR_STOP=1 "$@"; }
prices() { sql -Atc 'select id,price,active from platform_plans order by id'; }
prices > "$backup/prices"
test -s "$backup/prices"
"${p[@]}" exec -T postgres pg_dump -U postgres -d sabero_control -t platform_plans > "$backup/plans.sql"
test -s "$backup/plans.sql"
switched=0
rollback() {
  rc=$?
  trap - ERR HUP INT TERM
  set +e
  echo "Fallo en linea $1. Revirtiendo con $backup"
  "${a[@]}" stop voice
  "${a[@]}" rm -f voice
  tar -xzf "$backup/source.tgz"
  for f in "${added[@]}" .env.voice; do
    if [[ -f "$f" ]]; then mkdir -p "$backup/failed/$(dirname "$f")"; mv "$f" "$backup/failed/$f"; fi
  done
  while read -r image tag; do docker tag "$image" "$tag"; done < "$backup/images"
  if [[ "$switched" = 1 ]]; then
    "${p[@]}" up -d --no-build --no-deps --force-recreate platform provisioner
    "${a[@]}" up -d --no-build --no-deps --force-recreate backend worker frontend
    "${a[@]}" restart nginx
  fi
  exit "$rc"
}
trap 'rollback $LINENO' ERR
trap 'false' HUP INT TERM
export BUILDKIT_PROGRESS=plain
tar -xzf "$src/audio.tgz" --no-same-owner
printf 'VOICE_TOKEN=%s\nVOICE_URL=http://voice:8080\n' "$(openssl rand -hex 32)" > .env.voice
chmod 600 .env.voice
"${a[@]}" config --quiet
echo '1/5 Construyendo servicio de voz'
"${a[@]}" build voice
"${a[@]}" up -d --no-deps voice
for i in {1..15}; do
 if "${a[@]}" exec -T voice python -c "import socket; socket.create_connection(('127.0.0.1',8080),2).close()" 2>/dev/null; then break; fi
 sleep 2
done
"${a[@]}" exec -T voice python - <<'PY'
import urllib.request as http,os,json
url="http://127.0.0.1:8080/"
headers={"Authorization":"Bearer "+os.environ["VOICE_TOKEN"]}
data=json.load(http.urlopen(http.Request(url+"transcribe",data=bytes(64000),headers=headers),timeout=90))
assert data["text"]==""
print(http.urlopen(http.Request(url+"metrics",headers=headers),timeout=5).read().decode())
PY
echo '2/5 Construyendo sin detener el agente'
export COMPOSE_PARALLEL_LIMIT=1
"${a[@]}" build backend worker
"${a[@]}" build frontend
"${p[@]}" build platform provisioner
echo '3/5 Migraciones aditivas'
sql < "$src/planes.sql"
prices | cmp "$backup/prices" -
"${a[@]}" run --rm --no-deps -T backend npm run db:migrate:shared
echo '4/5 Actualizando servicios'
switched=1
"${p[@]}" up -d --no-build --no-deps platform provisioner
"${a[@]}" up -d --no-build --no-deps backend worker frontend
ready=0
for i in {1..40}; do
 if "${a[@]}" exec -T backend node -e '
 const auth={Authorization:"Bearer "+process.env.VOICE_TOKEN};
 Promise.all(["http://127.0.0.1:3001/api/v1/health/ready","http://frontend:3000/","http://platform:3010/health",process.env.VOICE_URL+"/metrics"].map(async (url,i)=>{
 const r=await fetch(url,{signal:AbortSignal.timeout(4000),headers:i===3?auth:{}});
 if(!r.ok)throw Error("http "+r.status);
 })).catch(()=>process.exit(1))'; then ready=1; break; fi
 sleep 3
done
test "$ready" = 1
"${a[@]}" exec -T worker node -e 'fetch(process.env.VOICE_URL+"/metrics",{headers:{Authorization:"Bearer "+process.env.VOICE_TOKEN}}).then(r=>process.exit(r.ok?0:1))'
"${a[@]}" exec -T nginx nginx -t
"${a[@]}" restart nginx
echo '5/5 Comprobaciones'
sleep 5
"${a[@]}" exec -T backend node -e 'fetch("http://127.0.0.1:3001/api/v1/platform/plans").then(r=>r.json()).then(x=>{if(!x.plans?.some(p=>p.audio_enabled && p.audio_count>0))process.exit(1); console.log(x.plans.map(p=>[p.id,p.audio_count]))})'
prices | cmp "$backup/prices" -
"${a[@]}" ps
trap - ERR HUP INT TERM
echo "AUDIO OK. Respaldo $backup"
