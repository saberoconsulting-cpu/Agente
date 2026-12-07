import pg from 'pg';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const quote = name => `"${name.replaceAll('"', '""')}"`;
// Only databases this platform created itself (see createTenant) may be dropped.
export const PURGEABLE = /^tenant_[a-f0-9]{24}$/;

function urlFor(base, database) {
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
}

/** Superuser connections used only to drop a company: the postgres database, and the control database for cleanup. */
export function purgeConnections(env) {
  if (!env.PURGE_ADMIN_URL) fail('El borrado definitivo no está configurado en el servidor.', 503);
  const controlName = new URL(env.CONTROL_DATABASE_URL).pathname.slice(1) || 'sabero_control';
  return {
    admin: new pg.Pool({ connectionString: urlFor(env.PURGE_ADMIN_URL, 'postgres'), max: 1 }),
    control: new pg.Pool({ connectionString: urlFor(env.PURGE_ADMIN_URL, controlName), max: 1 }),
  };
}

/**
 * Permanently removes everything a company owns except its payments (kept for audit):
 * its Postgres database and role, its Mongo message database, and its control-registry rows.
 * Every step tolerates "already gone", so a failed run can simply be repeated.
 */
export async function purgeCompany(registry, mongo, id, body, connections) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(id)) fail('Empresa inválida.');
  if (body?.confirm !== id) fail('Escribe el identificador de la empresa para confirmar.');
  if (!registry.env.PLATFORM_ADMIN_COMPANY_ID || id === registry.env.PLATFORM_ADMIN_COMPANY_ID) fail('La cuenta administradora está protegida.', 403);
  const company = (await registry.control.query('SELECT * FROM platform_companies WHERE id=$1', [id])).rows[0];
  if (!company) fail('Empresa no encontrada.', 404);
  if (company.purged_at) return { purged: true, already: true };
  if (!PURGEABLE.test(company.database_name) || company.mongo_database !== company.database_name) fail('Esta empresa no fue creada por la plataforma y no se puede borrar desde aquí.', 409);

  // 1. Nobody can log in or be served from now on, even if a later step fails.
  await registry.control.query("UPDATE platform_companies SET status='suspended',deleted_at=coalesce(deleted_at,now()) WHERE id=$1", [id]);
  const pool = registry.pools.get(id);
  if (pool) { registry.pools.delete(id); await pool.end().catch(() => {}); }

  // 2. Messages, then the company database and its login role.
  await mongo.db(company.mongo_database).dropDatabase();
  await connections.admin.query(`DROP DATABASE IF EXISTS ${quote(company.database_name)} WITH (FORCE)`);
  await connections.admin.query(`DROP ROLE IF EXISTS ${quote(company.database_name)}`);

  // 3. Registry: drop credentials and personal data, keep only the payment rows and a tombstone for them to point at.
  const client = await connections.control.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM platform_plan_reminders WHERE company_id=$1', [id]);
    await client.query('DELETE FROM platform_access_provisioning WHERE request_id IN (SELECT id FROM platform_access_requests WHERE company_id=$1)', [id]);
    await client.query('DELETE FROM platform_access_notifications WHERE request_id IN (SELECT id FROM platform_access_requests WHERE company_id=$1)', [id]);
    await client.query('DELETE FROM platform_access_requests WHERE company_id=$1 AND payment_reference IS NULL', [id]);
    await client.query('UPDATE platform_access_requests SET password_hash=NULL,deleted_at=coalesce(deleted_at,now()),updated_at=now() WHERE company_id=$1', [id]);
    await client.query('DELETE FROM platform_service_credentials WHERE company_id=$1', [id]);
    await client.query('DELETE FROM platform_products WHERE company_id=$1', [id]);
    await client.query("UPDATE platform_companies SET status='suspended',deleted_at=coalesce(deleted_at,now()),encrypted_connection='',purged_at=now() WHERE id=$1", [id]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
  return { purged: true };
}
