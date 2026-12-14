#!/bin/bash
set -Eeuo pipefail
umask 077
src=$(dirname "$(readlink -f "$0")")
cd /opt/sabero
exec 9>/run/sabero-audio.lock
flock -n 9
file=backend/src/modules/plans/voice.service.ts
echo "650b2d98422fd957571a08298fcc6dff569d4d686276b0b57c35573d01fabd82  $file" | sha256sum -c -
a=(docker compose -f docker-compose.production.yml)
b=$(mktemp -d /opt/sabero-voice-fix.XXXXXXXX)
echo "Respaldo $b"
cp -p "$file" "$b/old.ts"
for svc in backend worker; do
 docker inspect -f '{{.Image}} {{.Config.Image}}' "$("${a[@]}" ps -q "$svc")" >> "$b/images"
done
changed=0
rollback(){
 rc=$?
 trap - ERR HUP INT TERM
 set +e
 echo "Restaurando linea $1"
 cp -p "$b/old.ts" "$file"
 while read -r id tag; do docker tag "$id" "$tag"; done < "$b/images"
 if [[ "$changed" = 1 ]]; then
  "${a[@]}" up -d --no-deps --no-build --force-recreate backend worker
  "${a[@]}" restart nginx
 fi
 exit "$rc"
}
trap 'rollback $LINENO' ERR
trap 'false' HUP INT TERM
tar -xzf "$src/fix.tgz" --no-same-owner "$file"
export BUILDKIT_PROGRESS=plain
"${a[@]}" build backend worker
check(){
 "${a[@]}" "$@" node <<'JS'
const {ConfigService}=require('@nestjs/config');
const {DatabaseService}=require('./dist/src/modules/database/database.service');
const {PlatformService}=require('./dist/src/modules/platform/platform.service');
const {VoiceService}=require('./dist/src/modules/plans/voice.service');
const {VisionService}=require('./dist/src/modules/ai-providers/vision.service');
const config=new ConfigService();
const db=new DatabaseService(config,{isRouted:()=>false});
const platform=new PlatformService(config,db);
const company=config.get('PLATFORM_ADMIN_COMPANY_ID');
const vision=new VisionService(config,db);
const service=new VoiceService(db,config,vision,platform);
(async()=>{
 if(!company) throw Error();
 const status=await service.usage(company);
 console.log('audio',JSON.stringify(status));
 if(!status.enabled||!status.manual||status.percent>=100)throw Error();
 const headers={Authorization:'Bearer '+process.env.VOICE_TOKEN};
 const r=await fetch(process.env.VOICE_URL+'/metrics',{headers});
 if(!r.ok) throw Error();
 console.log('voice',r.status);
})().catch(e=>{console.log('check failed',e.name,e.code);process.exitCode=1}).finally(()=>db.onModuleDestroy());
JS
}
check run --rm -T --no-deps backend
changed=1
"${a[@]}" up -d --no-deps --no-build backend worker
ready=0
for i in {1..30}; do
 if "${a[@]}" exec -T backend node -e 'fetch("http://localhost:3001/api/v1/health/ready".replace("localhost","127.0.0.1")).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'; then ready=1; break; fi
 sleep 2
done
test "$ready" = 1
"${a[@]}" exec -T nginx nginx -s reload
check exec -T worker
trap - ERR HUP INT TERM
echo 'FIX OK'

