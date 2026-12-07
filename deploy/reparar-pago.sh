#!/usr/bin/env bash
# One-off repair: an Izipay payment (Visa, 06/12/2026 01:21 Lima, confirmed in the Izipay back office) was never applied because
# the checkout order was overwritten. Registers it manually as a paid Basic plan so the normal provisioner activates it.
# Safe to run twice: it only acts on a request that is still active on the trial with no payment recorded.
set -u
cd /opt/sabero/platform || exit 1
PSQL="docker compose exec -T postgres psql -U postgres -d sabero_control -v ON_ERROR_STOP=1"
EMAIL="saberosabero72@gmail.com"
COMPANY="tiyuy-3"

echo "== Antes =="
$PSQL -c "SELECT r.email, r.status, r.plan, r.payment_reference, c.id AS empresa, to_char(c.trial_expires_at AT TIME ZONE 'America/Lima','DD/MM/YYYY HH24:MI') AS vence
  FROM platform_access_requests r JOIN platform_companies c ON c.id=r.company_id WHERE lower(r.email)='$EMAIL' AND r.company_id='$COMPANY' AND r.deleted_at IS NULL;"

echo "== Registrando el pago =="
$PSQL <<SQL
BEGIN;
WITH target AS (
  SELECT id FROM platform_access_requests
  WHERE lower(email)='$EMAIL' AND company_id='$COMPANY' AND status='active' AND plan='trial'
    AND payment_reference IS NULL AND deleted_at IS NULL FOR UPDATE
), approved AS (
  UPDATE platform_access_requests r SET status='approved', plan='basic', payment_reference='MANUAL-IZIPAY-20261206-0121',
    reviewed_by='izipay', reviewed_at=now(), updated_at=now(),
    izipay_attempt=jsonb_set(coalesce(r.izipay_attempt,'{}'::jsonb),'{paid}','true')
  FROM target WHERE r.id=target.id RETURNING r.id
), queued AS (
  INSERT INTO platform_access_provisioning(request_id) SELECT id FROM approved
  ON CONFLICT(request_id) DO UPDATE SET status='pending', error=NULL, updated_at=now() RETURNING request_id
) SELECT (SELECT count(*) FROM approved) AS pagos_registrados, (SELECT count(*) FROM queued) AS activaciones_en_cola;
COMMIT;
SQL

echo "== Esperando al activador (hasta 60 s) =="
for i in $(seq 1 12); do
  sleep 5
  state="$($PSQL -At -c "SELECT p.status FROM platform_access_provisioning p JOIN platform_access_requests r ON r.id=p.request_id WHERE lower(r.email)='$EMAIL' AND r.company_id='$COMPANY'" 2>/dev/null)"
  echo "  estado: ${state:-sin_dato}"
  [ "$state" = "done" ] || [ "$state" = "failed" ] && break
done

echo "== Despues =="
$PSQL -c "SELECT r.email, r.status AS solicitud, r.plan, r.payment_reference, p.status AS activacion, left(p.error,200) AS error,
  to_char(c.trial_expires_at AT TIME ZONE 'America/Lima','DD/MM/YYYY HH24:MI') AS plan_vence
  FROM platform_access_requests r JOIN platform_companies c ON c.id=r.company_id LEFT JOIN platform_access_provisioning p ON p.request_id=r.id
  WHERE lower(r.email)='$EMAIL' AND r.company_id='$COMPANY' AND r.deleted_at IS NULL;"
echo "Reparacion terminada."
