#!/usr/bin/env bash
# Production deploy for AGENT-AI (agent stack + platform multi-tenant).
# Usage: bash deploy-production.sh [/tmp/agente-plataforma.tar.gz] [/tmp/agente-plataforma.tar.gz.sha256]
# Run on the VPS as a user with docker permissions and sudo-free docker access.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/sabero}"
PKG="${1:-/tmp/agente-plataforma.tar.gz}"
SHA="${2:-/tmp/agente-plataforma.tar.gz.sha256}"
DOMAIN_SUFFIX="${DOMAIN_SUFFIX:-saberoconsulting.com}"

die() { echo "ERROR: $*" >&2; exit 1; }
step() { echo; echo "=== $* ==="; }
agent_compose() {
  docker compose --env-file "$APP_DIR/.env.voice" \
    -f "$APP_DIR/docker-compose.production.yml" \
    -f "$APP_DIR/docker-compose.voice.yml" "$@"
}

[ -f "$PKG" ] || die "Package not found: $PKG"
[ -f "$SHA" ] || die "Checksum file not found: $SHA"

step "1/8 Verifying package"
EXPECTED="$(awk '{print $1}' "$SHA" | head -1)"
ACTUAL="$(sha256sum "$PKG" | awk '{print $1}')"
[ "$EXPECTED" = "$ACTUAL" ] || die "SHA256 mismatch (expected $EXPECTED, got $ACTUAL)"
echo "Checksum OK"

step "2/8 Preserving secrets and backing up"
mkdir -p "$APP_DIR"
BACKUP_ENV="$(mktemp -d)"
# The copy holds secrets: remove it however the script ends.
trap 'rm -rf "$BACKUP_ENV"' EXIT
for f in .env.voice backend/.env.production backend/.env frontend/.env.production frontend/.env.local \
         platform/.env platform/.env.runtime platform/.env.provisioner; do
  if [ -f "$APP_DIR/$f" ]; then mkdir -p "$BACKUP_ENV/$(dirname "$f")"; cp -a "$APP_DIR/$f" "$BACKUP_ENV/$f"; fi
done
[ -f "$APP_DIR/docker-compose.production.yml" ] && cp -a "$APP_DIR" "/opt/sabero.prev-$(date +%Y%m%d%H%M%S)" || true

step "3/8 Extracting code"
tar -xzf "$PKG" -C "$APP_DIR"
MISSING_MIGRATION_DIR="$APP_DIR/backend/prisma/migrations/0008_crm_message_view"
if [ -d "$MISSING_MIGRATION_DIR" ] && [ ! -f "$MISSING_MIGRATION_DIR/migration.sql" ]; then
  rmdir "$MISSING_MIGRATION_DIR" 2>/dev/null || die "Invalid 0008_crm_message_view migration directory contains unexpected files"
fi
cp -a "$BACKUP_ENV/." "$APP_DIR/" 2>/dev/null || true
chmod +x "$APP_DIR/deploy/"*.sh 2>/dev/null || true

# The voice token is isolated from Meta credentials and is never included in the package.
if [ ! -f "$APP_DIR/.env.voice" ]; then
  printf 'VOICE_TOKEN=%s\nWHISPER_MODEL=small\n' "$(openssl rand -hex 32)" > "$APP_DIR/.env.voice"
  chmod 600 "$APP_DIR/.env.voice"
fi
VOICE_TOKEN_VALUE="$(sed -n 's/^VOICE_TOKEN=//p' "$APP_DIR/.env.voice" | head -1 | tr -d '\015')"
[[ "$VOICE_TOKEN_VALUE" =~ ^[A-Za-z0-9_-]{32,}$ ]] || die "VOICE_TOKEN missing or invalid in .env.voice"
if ! grep -q '^WHISPER_MODEL=' "$APP_DIR/.env.voice"; then
  printf '\nWHISPER_MODEL=small\n' >> "$APP_DIR/.env.voice"
fi
chmod 600 "$APP_DIR/.env.voice"
WHISPER_MODEL_VALUE="$(sed -n 's/^WHISPER_MODEL=//p' "$APP_DIR/.env.voice" | head -1 | tr -d '\015')"
case "$WHISPER_MODEL_VALUE" in tiny|base|small) ;; *) die "WHISPER_MODEL must be tiny, base, or small" ;; esac

# The agent env file lives outside the tarball (secrets). Accept it from /tmp on first deploy.
if [ ! -f "$APP_DIR/backend/.env.production" ] && [ -f /tmp/backend.env.production ]; then
  cp /tmp/backend.env.production "$APP_DIR/backend/.env.production"; chmod 600 "$APP_DIR/backend/.env.production"
fi
[ -f "$APP_DIR/backend/.env.production" ] || die "backend/.env.production missing — scp your local backend/.env.production to /tmp/backend.env.production first"
# This public configuration ID belongs to the approved Sabero WhatsApp setup.
# Preserve every other production setting, including all server-only secrets.
ENV_TMP="$(mktemp "$APP_DIR/backend/.env.production.whatsapp.XXXXXX")"
awk '!/^WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID=/' "$APP_DIR/backend/.env.production" > "$ENV_TMP"
printf '\nWHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID=1813565349855807\n' >> "$ENV_TMP"
chmod --reference="$APP_DIR/backend/.env.production" "$ENV_TMP"
chown --reference="$APP_DIR/backend/.env.production" "$ENV_TMP"
mv "$ENV_TMP" "$APP_DIR/backend/.env.production"
# Catalog photos (Cloudflare R2): make sure the keys exist so the values can be filled in once, here on the server.
for key in R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET_NAME R2_ENDPOINT R2_REGION; do
  grep -q "^${key}=" "$APP_DIR/backend/.env.production" || echo "${key}=" >> "$APP_DIR/backend/.env.production"
done
if [ -s /tmp/r2.env.tmp ]; then die "Refusing to import R2 credentials; configure them directly on the server"; fi
rm -f /tmp/r2.env.tmp
env_value() {
  local value
  value="$(sed -n "s/^$1=//p" "$APP_DIR/backend/.env.production" | head -1 | tr -d '\015')"
  value="${value#\"}"; value="${value%\"}"
  value="${value#\'}"; value="${value%\'}"
  printf '%s' "$value"
}
[ -n "$(env_value R2_BUCKET_NAME)" ] || die "R2_BUCKET_NAME is required for video uploads"
[ -n "$(env_value R2_ACCESS_KEY_ID)" ] || die "R2_ACCESS_KEY_ID is required for video uploads"
[ -n "$(env_value R2_SECRET_ACCESS_KEY)" ] || die "R2_SECRET_ACCESS_KEY is required for video uploads"
if [ -z "$(env_value R2_ENDPOINT)" ] && [ -z "$(env_value R2_ACCOUNT_ID)" ]; then
  die "R2_ENDPOINT or R2_ACCOUNT_ID is required for video uploads"
fi
# Frontend runtime env (proxy target is baked at build via compose args; this file satisfies env_file).
[ -f "$APP_DIR/frontend/.env.production" ] || printf 'NEXT_PUBLIC_API_PROXY_TARGET=http://backend:3001\n' > "$APP_DIR/frontend/.env.production"

step "4/8 Platform infrastructure (Postgres + Mongo + API + provisioner)"
cd "$APP_DIR/platform"

# First run: generate secrets and env files (existing files are preserved).
if [ ! -f .env.provisioner ]; then
  PG_PASS="$(openssl rand -hex 24)"; MG_PASS="$(openssl rand -hex 24)"
  ENC_KEY="$(openssl rand -hex 32)"; ADM_TOKEN="$(openssl rand -hex 32)"
  RT_PASS="$(openssl rand -hex 24)"
  cat > .env <<EOF
POSTGRES_USER=postgres
POSTGRES_PASSWORD=$PG_PASS
POSTGRES_DB=sabero_control
MONGO_USER=platform
MONGO_PASSWORD=$MG_PASS
EOF
  cat > .env.provisioner <<EOF
CONTROL_DATABASE_URL=postgresql://postgres:$PG_PASS@postgres:5432/sabero_control
PROVISION_DATABASE_URL=postgresql://postgres:$PG_PASS@postgres:5432/postgres
MONGODB_URI=mongodb://platform:$MG_PASS@mongo:27017/?authSource=admin
PLATFORM_ENCRYPTION_KEY=$ENC_KEY
TENANT_POSTGRES_HOST=postgres
TENANT_POSTGRES_PORT=5432
TENANT_DOMAIN_SUFFIX=$DOMAIN_SUFFIX
EOF
  # Brevo settings for access-request emails (copied from the agent env when present).
  BREVO_KEY="$(grep -E '^BREVO_API_KEY=' ../backend/.env.production | cut -d= -f2- | tr -d '"' || true)"
  BREVO_FROM="$(grep -E '^BREVO_SENDER_EMAIL=' ../backend/.env.production | cut -d= -f2- | tr -d '"' || true)"
  BREVO_NAME="$(grep -E '^BREVO_SENDER_NAME=' ../backend/.env.production | cut -d= -f2- | tr -d '"' || true)"
  BREVO_REPLY="$(grep -E '^BREVO_REPLY_TO=' ../backend/.env.production | cut -d= -f2- | tr -d '"' || true)"
  cat > .env.runtime <<EOF
CONTROL_DATABASE_URL=postgresql://sabero_platform_runtime:$RT_PASS@postgres:5432/sabero_control
MONGODB_URI=mongodb://platform:$MG_PASS@mongo:27017/?authSource=admin
PLATFORM_ENCRYPTION_KEY=$ENC_KEY
PLATFORM_ADMIN_TOKEN=$ADM_TOKEN
PLATFORM_ADMIN_COMPANY_ID=sabero
PORT=3010
HOST=0.0.0.0
ACCESS_NOTIFICATIONS_ENABLED=true
BREVO_API_KEY=$BREVO_KEY
BREVO_SENDER_EMAIL=$BREVO_FROM
BREVO_SENDER_NAME=${BREVO_NAME:-SABERO Consulting}
BREVO_REPLY_TO=${BREVO_REPLY:-$BREVO_FROM}
EOF
  echo "Runtime DB password: $RT_PASS" > .env.runtime.password
  echo "Generated platform secrets (first run)."
else
  echo "Platform env files already exist — keeping them."
fi

if ! grep -q '^IZIPAY_MODE=' .env.runtime; then
  printf '\n# Izipay Mi Cuenta Web - hosted USD checkout\nIZIPAY_MODE=PRODUCTION\n' >> .env.runtime
fi
for key in IZIPAY_SITE_ID IZIPAY_SIGNING_KEY; do
  grep -q "^${key}=" .env.runtime || printf '%s=\n' "$key" >> .env.runtime
done
grep -q '^IZIPAY_RETURN_URL=' .env.runtime ||
  printf 'IZIPAY_RETURN_URL=https://agent.%s/?pago=izipay\n' "$DOMAIN_SUFFIX" >> .env.runtime

# Permanent company deletion (admin only) must DROP the company database, which the least-privilege runtime role cannot do.
# The same Postgres credentials the provisioner already uses are made available to it, and only the purge route uses them.
if ! grep -q '^PURGE_ADMIN_URL=' .env.runtime; then
  PURGE_URL="$(grep -E '^PROVISION_DATABASE_URL=' .env.provisioner | cut -d= -f2-)"
  [ -n "$PURGE_URL" ] && echo "PURGE_ADMIN_URL=$PURGE_URL" >> .env.runtime
fi

# Load the payment credentials from the private deploy file when provided.
PAYMENT_SOURCE="${IZIPAY_DEPLOY_ENV:-../backend/.env.production}"
[ -r "$PAYMENT_SOURCE" ] || die "Izipay environment file unavailable"
PAYMENT_ENV_TMP="$(mktemp .env.runtime.izipay.XXXXXX)"
awk '
  FNR==NR {
    if ($0 ~ /^IZIPAY_(SITE_ID|SIGNING_KEY|MODE|RETURN_URL|USERNAME|PASSWORD_PROD|PUBLIC_KEY_PROD|HMAC_KEY_PROD)=/) {
      line=$0
      sub(/\r$/, "", line)
      key=substr(line, 1, index(line, "=")-1)
      value=substr(line, index(line, "=")+1)
      if (value !~ /^[[:space:]]*$/ && value != "\"\"" && value != "\047\047") settings[key]=line
    }
    next
  }
  FNR==1 {
    ready=(("IZIPAY_SITE_ID" in settings && "IZIPAY_SIGNING_KEY" in settings) ||
      ("IZIPAY_USERNAME" in settings && "IZIPAY_PASSWORD_PROD" in settings &&
       "IZIPAY_PUBLIC_KEY_PROD" in settings && "IZIPAY_HMAC_KEY_PROD" in settings))
  }
  {
    key=substr($0, 1, index($0, "=")-1)
    if (!(ready && key in settings)) print
  }
  END {
    if (ready) {
      for (key in settings) print settings[key]
    }
  }
' "$PAYMENT_SOURCE" .env.runtime > "$PAYMENT_ENV_TMP"
chmod --reference=.env.runtime "$PAYMENT_ENV_TMP"
chown --reference=.env.runtime "$PAYMENT_ENV_TMP"
mv "$PAYMENT_ENV_TMP" .env.runtime

docker compose up -d postgres mongo
sleep 5

# Control schema + runtime role + grants (idempotent).
docker compose run --rm --build provisioner node src/admin.mjs init
RT_PASS="$(cat .env.runtime.password 2>/dev/null | awk '{print $4}')"
[ -n "$RT_PASS" ] || RT_PASS="$(grep -oP 'sabero_platform_runtime:\K[^@]+' .env.runtime | head -1)"
docker compose exec -T postgres psql -U postgres -d sabero_control <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='sabero_platform_runtime') THEN
    CREATE ROLE sabero_platform_runtime LOGIN PASSWORD '$RT_PASS' NOSUPERUSER NOCREATEDB NOCREATEROLE;
  ELSE
    ALTER ROLE sabero_platform_runtime PASSWORD '$RT_PASS';
  END IF;
END \$\$;
GRANT CONNECT ON DATABASE sabero_control TO sabero_platform_runtime;
GRANT USAGE ON SCHEMA public TO sabero_platform_runtime;
GRANT SELECT ON platform_companies,platform_products,platform_service_credentials TO sabero_platform_runtime;
GRANT SELECT,INSERT,UPDATE ON platform_access_requests,platform_access_notifications,platform_access_provisioning TO sabero_platform_runtime;
GRANT UPDATE(status,deleted_at) ON platform_companies TO sabero_platform_runtime;
-- Public reviews expire after 7 days, so the API also deletes them.
GRANT SELECT,INSERT,DELETE ON platform_reviews TO sabero_platform_runtime;
-- Plans edited by the administrator: the runtime role reads and edits them (and seeds the defaults on first use).
CREATE TABLE IF NOT EXISTS platform_plans (
 id text PRIMARY KEY, name text NOT NULL, price numeric(10,2) NOT NULL DEFAULT 0, tagline text NOT NULL DEFAULT '',
 description text NOT NULL DEFAULT '', images int NOT NULL DEFAULT 0, contacts int NOT NULL DEFAULT 0, catalog_photos int NOT NULL DEFAULT 0,
 support_title text NOT NULL DEFAULT '', support_detail text NOT NULL DEFAULT '', highlight boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT true, sort int NOT NULL DEFAULT 0, updated_by text, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE ON platform_plans TO sabero_platform_runtime;
-- One time: paid companies activated before plans had an end date get 30 calendar days from this deploy.
CREATE TABLE IF NOT EXISTS platform_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
WITH done AS (INSERT INTO platform_migrations(name) VALUES('paid-plan-dates-2026-12') ON CONFLICT DO NOTHING RETURNING 1)
UPDATE platform_companies c SET trial_expires_at=now()+interval '30 days'
WHERE EXISTS (SELECT 1 FROM done) AND c.trial_expires_at IS NULL AND c.deleted_at IS NULL AND c.status='active' AND c.id<>'sabero'
  AND EXISTS (SELECT 1 FROM platform_access_requests r WHERE r.company_id=c.id AND r.status='active' AND r.deleted_at IS NULL
    AND r.plan IN ('basic','standard','pro','business','unlimited'));
-- Correct excess days on first paid periods that inherited up to seven trial days.
WITH first_paid_period AS (
  SELECT DISTINCT ON (r.company_id)
    r.company_id, r.reviewed_at + interval '720 hours' AS expires_at,
    r.izipay_attempt
  FROM platform_access_requests r
  WHERE r.status='active' AND r.deleted_at IS NULL AND r.reviewed_by='izipay'
    AND r.payment_reference IS NOT NULL AND r.reviewed_at IS NOT NULL
    AND r.plan IN ('basic','standard','pro','business','unlimited')
  ORDER BY r.company_id, r.reviewed_at DESC, r.id
)
UPDATE platform_companies c SET trial_expires_at=p.expires_at
FROM first_paid_period p
WHERE p.company_id=c.id AND c.deleted_at IS NULL AND c.status='active' AND c.id<>'sabero'
  AND c.trial_expires_at>p.expires_at AND c.trial_expires_at<=p.expires_at+interval '168 hours'
  AND p.izipay_attempt @> '{"renewal":true,"paid":true}'::jsonb
  AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(p.izipay_attempt->'history','[]'::jsonb)) AS previous(attempt)
    WHERE previous.attempt @> '{"paid":true}'::jsonb
  );
SQL

docker compose up -d --build
sleep 3
docker compose ps

step "5/8 Registering sabero company in the platform registry"
# Points the admin company at its existing database (Supabase or VPS Postgres).
DBURL="$(grep -E '^DIRECT_DATABASE_URL=' ../backend/.env.production | cut -d= -f2- | tr -d '"' || true)"
[ -n "$DBURL" ] || DBURL="$(grep -E '^DATABASE_URL=' ../backend/.env.production | cut -d= -f2- | tr -d '"')"
DBNAME="$(echo "$DBURL" | sed -E 's|.*/([^/?]+).*|\1|')"
if [ "${SKIP_ATTACH:-0}" = "1" ]; then
  echo "SKIP_ATTACH=1 — skipping company registration (sabero is already registered)."
elif [ -n "$DBURL" ]; then
  # A stuck database connection must not block the whole deploy: give up after 60s (sabero is already registered on re-deploys).
  timeout 60 docker compose run --rm -T provisioner node src/attach-company.mjs sabero "SABERO" real-estate "$DBURL" sabero agent || \
    echo "WARN: could not attach sabero automatically (timeout or error) — continuing; register it manually with attach-company.mjs if it is new"
  docker ps -aq --filter "name=provisioner-run" | xargs -r docker rm -f >/dev/null 2>&1 || true
else
  echo "WARN: no DATABASE_URL found in backend/.env.production — sabero not registered in platform"
fi

step "6/8 Agent stack"
cd "$APP_DIR"
# Bootstrap: without TLS certificates the production nginx conf fails. Use the HTTP-only dev conf until certbot runs.
mkdir -p certbot/www certbot/conf certbot/work certbot/logs
# nginx.conf references these Lets Encrypt helper files inside the container's /etc/letsencrypt mount.
[ -f certbot/conf/options-ssl-nginx.conf ] || cat > certbot/conf/options-ssl-nginx.conf <<'EOF'
ssl_session_cache shared:le_nginx_SSL:10m;
ssl_session_timeout 1440m;
ssl_session_tickets off;
ssl_protocols TLSv1.2 TLSv1.3;
ssl_prefer_server_ciphers off;
EOF
[ -f certbot/conf/ssl-dhparams.pem ] || openssl dhparam -out certbot/conf/ssl-dhparams.pem 2048 2>/dev/null || true
DOMAIN_LIVE="$(grep -oP 'server_name \K[\w.-]+' nginx/default.conf | head -1)"
if [ ! -f "certbot/conf/live/$DOMAIN_LIVE/fullchain.pem" ]; then
  [ -f nginx/default.conf.prod ] || cp nginx/default.conf nginx/default.conf.prod
  cp nginx/default.dev.conf nginx/default.conf
  echo "No TLS certs yet — nginx running HTTP-only. Run certbot, then: cp nginx/default.conf.prod nginx/default.conf && docker compose -f docker-compose.production.yml exec nginx nginx -s reload"
fi
# Build first, apply additive migrations, then start the new application code.
agent_compose config --quiet
agent_compose build backend worker frontend voice
agent_compose run --rm --no-deps backend npm run db:migrate:prod
# Platform ledger tables (WhatsApp numbers) exist only in the shared default database, never in tenant databases.
agent_compose run --rm --no-deps backend npm run db:migrate:shared
docker compose -f platform/compose.yml run --rm --no-deps provisioner node src/migrate-agent-tenants.mjs sabero
agent_compose up -d voice
voice_ready=0
for i in {1..30}; do
  if agent_compose exec -T voice python -c "import os,urllib.request; r=urllib.request.Request('http://127.0.0.1:8080/metrics',headers={'Authorization':'Bearer '+os.environ['VOICE_TOKEN']}); urllib.request.urlopen(r,timeout=3).read()" 2>/dev/null; then
    voice_ready=1
    break
  fi
  sleep 2
done
[ "$voice_ready" = 1 ] || die "voice service did not become ready"
agent_compose up -d

step "7/8 Wiring backend to the platform API"
# Adds PLATFORM_* vars to backend/.env.production without touching existing values.
ENVPROD="$APP_DIR/backend/.env.production"
ADMIN_TOKEN="$(grep -oP 'PLATFORM_ADMIN_TOKEN=\K.*' platform/.env.runtime | tr -d '"' | head -1)"
ADMIN_EMAIL="$(grep -E '^ADMIN_EMAIL=' "$ENVPROD" | cut -d= -f2- | tr -d '"' | head -1)"
upsert() { grep -q "^$1=" "$ENVPROD" || echo "$1=$2" >> "$ENVPROD"; }
upsert PLATFORM_API_URL "http://platform:3010"
upsert PLATFORM_ADMIN_TOKEN "$ADMIN_TOKEN"
upsert PLATFORM_ADMIN_COMPANY_ID "sabero"
upsert PLATFORM_ADMIN_EMAILS "$ADMIN_EMAIL"
upsert PUBLIC_ACCESS_REQUESTS_ENABLED "true"
# Recreate backend/worker so they pick up the new PLATFORM_* variables.
agent_compose up -d backend worker
# nginx resolves upstream addresses at start; recreated containers get new IPs, so reload it or the site answers 502.
sleep 8
agent_compose restart nginx

step "8/8 Health checks"
sleep 10
docker compose -f platform/compose.yml exec -T platform node -e 'fetch("http://127.0.0.1:3010/health", {signal: AbortSignal.timeout(10000)}).then(r => {if (!r.ok) process.exit(1); console.log("platform OK");}).catch(() => process.exit(1))' || die "platform health failed"
agent_compose exec -T backend node -e 'fetch("http://127.0.0.1:3001/api/v1/health", {signal: AbortSignal.timeout(10000)}).then(r => {if (!r.ok) process.exit(1); console.log("agent OK");}).catch(() => process.exit(1))' || die "agent health failed"
agent_compose exec -T backend node -e 'fetch(process.env.VOICE_URL+"/metrics",{headers:{Authorization:"Bearer "+process.env.VOICE_TOKEN},signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)process.exit(1);console.log("voice OK")}).catch(()=>process.exit(1))' || die "voice health failed"

if [ "${VERIFY_KNOWLEDGE_DELETION:-0}" = "1" ]; then
  agent_compose exec -T backend node scripts/verify-knowledge-deletion.cjs
fi

step "Housekeeping"
# Only after a healthy deploy: keep the 3 newest copies for rollback, drop the image layers of replaced builds
# (dangling only; images in use are never touched) and build cache older than a week, and the uploaded package.
ls -dt /opt/sabero.prev-* 2>/dev/null | tail -n +4 | xargs -r rm -rf
docker image prune -f >/dev/null && echo "Old image layers removed"
# Build cache: keep at most ~3 GB (enough for fast rebuilds); it grew to 20 GB when only age was used.
{ docker builder prune -f --reserved-space 3gb >/dev/null 2>&1 || docker builder prune -f --keep-storage 3gb >/dev/null 2>&1 \
  || docker builder prune -f --filter until=24h >/dev/null; } && echo "Build cache trimmed"
# Env backups left in /tmp by older deploys (they hold secrets).
find /tmp -maxdepth 1 -type d -name 'tmp.*' -mmin +60 -exec test -f '{}/backend/.env.production' ';' -exec rm -rf '{}' + 2>/dev/null || true
rm -f "$PKG" "$SHA"

echo
echo "=== Deploy finished ==="
echo "Platform admin token: see $APP_DIR/platform/.env.runtime"
echo "Next: verify https://agente.$DOMAIN_SUFFIX and the access-request panel."
