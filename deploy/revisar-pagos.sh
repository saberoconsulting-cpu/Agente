#!/usr/bin/env bash
# Read-only: recent Izipay payments as the platform recorded them, plus payment lines from the platform log.
# Shows no keys and no card data (Izipay never sends full card numbers). Changes nothing.
cd /opt/sabero/platform || exit 1
PSQL="docker compose exec -T postgres psql -U postgres -d sabero_control"

echo "== 1. Ultimos intentos de pago (de mas nuevo a mas viejo) =="
$PSQL -c "
SELECT to_char(r.updated_at AT TIME ZONE 'America/Lima','DD/MM HH24:MI') AS actualizado,
  r.business_name AS empresa, r.email, r.company_id AS empresa_id, r.status AS estado_solicitud, r.plan,
  r.izipay_attempt->>'mode' AS modo, (r.izipay_attempt->>'amount')::numeric/100 AS monto_usd,
  coalesce(r.izipay_attempt->>'paid','false') AS pagado, r.payment_reference AS referencia_izipay,
  r.izipay_attempt->>'retryable' AS rechazado_reintentable, r.reviewed_by AS aprobado_por,
  to_char(c.trial_expires_at AT TIME ZONE 'America/Lima','DD/MM/YYYY') AS plan_vence, c.status AS estado_empresa
FROM platform_access_requests r LEFT JOIN platform_companies c ON c.id=r.company_id
WHERE r.izipay_attempt IS NOT NULL ORDER BY r.updated_at DESC LIMIT 8;"

echo "== 1b. Activacion del plan tras el pago (aprovisionamiento) =="
$PSQL -c "
SELECT r.email, r.status AS estado_solicitud, r.plan, p.status AS activacion, p.company_id, left(p.error,300) AS error,
  to_char(p.updated_at AT TIME ZONE 'America/Lima','DD/MM HH24:MI') AS actualizado,
  (r.password_hash IS NOT NULL) AS tiene_clave
FROM platform_access_requests r LEFT JOIN platform_access_provisioning p ON p.request_id=r.id
WHERE r.izipay_attempt IS NOT NULL ORDER BY r.updated_at DESC LIMIT 5;"

echo "== 1c. Respuesta de Izipay guardada en el intento (sin claves) =="
$PSQL -At -c "
SELECT r.email||' | plan intento: '||coalesce(r.izipay_attempt->>'plan','-')||' | pagado: '||coalesce(r.izipay_attempt->>'paid','no')
  ||' | renovacion: '||coalesce(r.izipay_attempt->>'renewal','no')||' | pedido: '||coalesce(r.izipay_attempt->>'orderId','-')
FROM platform_access_requests r WHERE r.izipay_attempt IS NOT NULL ORDER BY r.updated_at DESC LIMIT 5;"

echo "== 2. Lo que dijo la plataforma sobre pagos (ultimos 3 dias) =="
docker compose logs --since 72h platform provisioner 2>&1 | grep -iE "izipay|payment|pago|signature|checkout|provision" | tail -30

echo "== 3. Lo que dijo el backend sobre pagos (ultimos 3 dias) =="
cd /opt/sabero && docker compose -f docker-compose.production.yml logs --since 72h backend 2>&1 | grep -iE "izipay|payment|checkout" | tail -20
echo "Revision de pagos terminada. No se cambio nada."
