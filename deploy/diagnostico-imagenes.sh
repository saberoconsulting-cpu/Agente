#!/usr/bin/env bash
# Solo lectura: por que la IA no lee imagenes de WhatsApp. No imprime claves.
cd /opt/sabero || exit 1
C="docker compose -f docker-compose.production.yml"
echo "== Config (claves ocultas) =="
$C exec -T backend sh -c 'echo "VISION_PROVIDER=${VISION_PROVIDER:-<vacio>}"; echo "VISION_API_KEY=$( [ -n "$VISION_API_KEY" ] && echo "presente (${#VISION_API_KEY} caracteres, empieza por $(echo $VISION_API_KEY | cut -c1-7))" || echo "VACIA")"; echo "VISION_MODEL=${VISION_MODEL:-<por defecto>}"; echo "VISION_MODEL_OPENAI=${VISION_MODEL_OPENAI:-<por defecto>}"' 2>&1
echo "== Planes de imagenes por empresa =="
docker compose -f platform/compose.yml exec -T postgres sh -c 'for d in $(psql -U postgres -Atc "select datname from pg_database where not datistemplate"); do r=$(psql -U postgres -d "$d" -Atc "select company_id||\" plan=\"||plan||\" limite=\"||monthly_limit||\" claveprop=\"||(api_key_encrypted is not null) from vision_settings" 2>/dev/null); [ -n "$r" ] && echo "[$d] $r"; done' 2>&1 | head -20
echo "== Uso del mes =="
docker compose -f platform/compose.yml exec -T postgres sh -c 'for d in $(psql -U postgres -Atc "select datname from pg_database where not datistemplate"); do r=$(psql -U postgres -d "$d" -Atc "select company_id||\" \"||month||\" plataforma=\"||platform_count from vision_usage order by month desc limit 3" 2>/dev/null); [ -n "$r" ] && echo "[$d] $r"; done' 2>&1 | head -20
echo "== Errores de imagen en logs =="
$C logs --tail 3000 backend worker 2>&1 | grep -iE "Image could not|Customer image|Catalog photo" | tail -15
