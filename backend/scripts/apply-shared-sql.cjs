// Applies prisma/shared/*.sql to the SHARED (default) database only, once each, in name order.
// Tenant databases are migrated by Prisma and never see these files.
const { Pool } = require('pg');
const { readdirSync, readFileSync } = require('fs');
const { join } = require('path');

// The SSL policy is set explicitly below; sslmode/sslrootcert in the URL would override it (and drop the CA).
function cleanUrl(url) {
  const [base, query = ''] = url.split('?');
  const kept = query.split('&').filter(part => part && !/^(schema|sslmode|sslrootcert|sslcert|sslkey|uselibpqcompat)=/.test(part));
  return kept.length ? `${base}?${kept.join('&')}` : base;
}

async function main() {
  const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  // Same trust settings as the application (DatabaseService): optional CA from DATABASE_SSL_CA or DATABASE_SSL_CA_FILE.
  const caFile = process.env.DATABASE_SSL_CA_FILE;
  const ca = process.env.DATABASE_SSL_CA || (caFile ? readFileSync(caFile, 'utf8') : undefined);
  const ssl = process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: process.env.NODE_ENV === 'production', ...(ca ? { ca } : {}) };
  const pool = new Pool({ connectionString: cleanUrl(url), ssl, max: 1,
    ...(process.env.DATABASE_SCHEMA === 'agent' ? { options: '-c search_path=agent,public' } : {}) });
  const dir = join(__dirname, '..', 'prisma', 'shared');
  try {
    await pool.query('create table if not exists shared_sql_migrations (name text primary key, applied_at timestamptz not null default now())');
    for (const file of readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
      const done = await pool.query('select 1 from shared_sql_migrations where name = $1', [file]);
      if (done.rowCount) { console.log(`shared sql already applied: ${file}`); continue; }
      const client = await pool.connect();
      try {
        await client.query('begin');
        await client.query(readFileSync(join(dir, file), 'utf8'));
        await client.query('insert into shared_sql_migrations(name) values($1)', [file]);
        await client.query('commit');
        console.log(`shared sql applied: ${file}`);
      } catch (error) { await client.query('rollback'); throw error; } finally { client.release(); }
    }
  } finally { await pool.end(); }
}
main().catch(error => { console.error('shared sql failed:', String(error.message).replace(/postgres(?:ql)?:\/\/\S+/g, '[redacted]')); process.exit(1); });
