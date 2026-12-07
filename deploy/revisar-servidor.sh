#!/usr/bin/env bash
# Read-only health review of the VPS (via revisar-servidor.bat): disk, RAM, Docker leftovers, old deploy copies,
# orphan company databases. Changes nothing.
cd /opt/sabero 2>/dev/null || { echo "No existe /opt/sabero"; exit 1; }
section() { echo; echo "== $* =="; }

section "1. Memoria y carga"
uptime; free -h; swapon --show 2>/dev/null

section "2. Disco"
df -h / /var/lib/docker 2>/dev/null | awk '!seen[$0]++'

section "3. Uso de Docker (imagenes, contenedores, volumenes, cache de build)"
docker system df

section "4. Consumo por contenedor ahora mismo"
docker stats --no-stream --format "table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.CPUPerc}}"

section "5. Contenedores detenidos o sobrantes"
docker ps -a --filter status=exited --filter status=created --filter status=dead --format "table {{.Names}}\t{{.Status}}\t{{.Size}}"

section "6. Imagenes (las <none> son versiones viejas sin uso)"
docker images --format "table {{.Repository}}:{{.Tag}}\t{{.ID}}\t{{.CreatedSince}}\t{{.Size}}"
echo "Imagenes colgantes (<none>): $(docker images -qf dangling=true | wc -l)"

section "7. Volumenes sin usar"
docker volume ls -qf dangling=true

section "8. Logs de contenedores grandes (>20 MB)"
find /var/lib/docker/containers -name '*-json.log' -size +20M -exec du -h {} + 2>/dev/null | sort -h | tail -10
echo "Total logs de contenedores: $(du -ch /var/lib/docker/containers/*/*-json.log 2>/dev/null | tail -1 | cut -f1)"

section "9. Copias de despliegues anteriores en /opt"
du -sh /opt/sabero /opt/sabero.prev-* /opt/sabero.failed-* 2>/dev/null
echo "Copias anteriores: $(ls -d /opt/sabero.prev-* 2>/dev/null | wc -l)"

section "10. Restos en /tmp"
du -sh /tmp 2>/dev/null
ls -la /tmp/*.tar.gz /tmp/*.sh 2>/dev/null
echo "Carpetas temporales de despliegue (tmp.*): $(ls -d /tmp/tmp.* 2>/dev/null | wc -l)"

section "11. Diario del sistema"
journalctl --disk-usage 2>/dev/null

section "12. Procesos que mas RAM usan"
ps -eo pid,comm,%mem,rss --sort=-rss | head -12

section "13. Bases de datos de empresas"
docker compose -f platform/compose.yml exec -T postgres psql -U postgres -d sabero_control -At -F ' | ' -c "
  SELECT d.datname, pg_size_pretty(pg_database_size(d.datname)),
    coalesce((SELECT c.id||' ('||CASE WHEN c.purged_at IS NOT NULL THEN 'BORRADA' WHEN c.deleted_at IS NOT NULL THEN 'eliminada' ELSE c.status END||')'
      FROM platform_companies c WHERE c.database_name=d.datname),'SIN EMPRESA (huerfana)')
  FROM pg_database d WHERE d.datname LIKE 'tenant_%' ORDER BY pg_database_size(d.datname) DESC;" 2>&1
echo "Tamano de la base de control: $(docker compose -f platform/compose.yml exec -T postgres psql -U postgres -At -c "SELECT pg_size_pretty(pg_database_size('sabero_control'))" 2>/dev/null)"

section "14. Empresas por estado"
docker compose -f platform/compose.yml exec -T postgres psql -U postgres -d sabero_control -c "
  SELECT CASE WHEN purged_at IS NOT NULL THEN 'borrada' WHEN deleted_at IS NOT NULL THEN 'eliminada (datos guardados)' ELSE status END AS estado, count(*)
  FROM platform_companies GROUP BY 1 ORDER BY 2 DESC;" 2>&1

section "15. Bases de Mongo"
MONGO_PASS="$(grep -E '^MONGO_PASSWORD=' platform/.env | cut -d= -f2-)"
docker compose -f platform/compose.yml exec -T mongo mongosh --quiet -u platform -p "$MONGO_PASS" --authenticationDatabase admin --eval \
  'db.adminCommand({listDatabases:1}).databases.forEach(d=>print(d.name+" | "+(d.sizeOnDisk/1048576).toFixed(1)+" MB"))' 2>&1 | grep -v -i password

echo; echo "Revision terminada. No se cambio nada."
