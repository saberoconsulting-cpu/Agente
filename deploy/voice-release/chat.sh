#!/bin/bash
set -Eeuo pipefail
umask 077
src=$(dirname "$(readlink -f "$0")")
cd /opt/sabero
exec 9>/run/sabero-audio.lock
flock -n 9
a=(docker compose -f docker-compose.production.yml)
p=(docker compose --project-directory /opt/sabero/platform -f platform/compose.yml)
b=$(mktemp -d /opt/sabero-chat.XXXXXXXX)
echo "Respaldo $b"
mkdir "$b/new"
tar -xzf "$src/chat.tgz" -C "$b/new" --no-same-owner
ok=1
while read -r hash f; do
 actual=$(sed 's/\r$//' "$f" | sha256sum | cut -d' ' -f1)
 if [[ "$actual" != "$hash" ]] && ! cmp -s "$f" "$b/new/$f"; then echo "Diferencia $f $actual"; ok=0; fi
 echo "$f" >> "$b/files"
done < "$src/chat.base"
while read -r f; do
 if [[ -e "$f" ]]; then cmp -s "$f" "$b/new/$f" || ok=0; echo "$f" >> "$b/files"; else echo "$f" >> "$b/added"; fi
done < "$src/chat.new"
test "$ok" = 1
tar -czf "$b/old.tgz" -T "$b/files"
for svc in backend worker frontend platform provisioner; do
 cmd=("${a[@]}")
 if [[ "$svc" = platform || "$svc" = provisioner ]]; then cmd=("${p[@]}"); fi
 docker inspect -f '{{.Image}} {{.Config.Image}}' "$("${cmd[@]}" ps -q "$svc")" >> "$b/images"
done
changed=0
rollback(){
 trap - ERR HUP TERM INT
 set +e
 echo "Restaurando linea $1"
 tar -xzf "$b/old.tgz"
 if [[ -f "$b/added" ]]; then while read -r f; do mv "$f" "$b/new/$f"; done < "$b/added"; fi
 while read -r id tag; do docker tag "$id" "$tag"; done < "$b/images"
 if [[ "$changed" = 1 ]]; then
 "${p[@]}" up -d --no-build --no-deps --force-recreate platform provisioner
 "${a[@]}" up -d --no-build --no-deps --force-recreate backend worker frontend
 "${a[@]}" restart nginx
 fi
 exit 1
}
trap 'rollback $LINENO' ERR
trap 'false' HUP TERM INT
tar -xzf "$src/chat.tgz" --no-same-owner
export BUILDKIT_PROGRESS=plain
"${a[@]}" build backend worker
"${a[@]}" build frontend
"${p[@]}" build platform provisioner
changed=1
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
sleep 6
"${a[@]}" exec -T backend node -e 'fetch("http://frontend:3000/").then(r=>process.exit(r.ok?0:1))'
echo CHAT_OK
