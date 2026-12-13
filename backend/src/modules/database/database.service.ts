import { Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { AsyncLocalStorage } from 'async_hooks';
import { readFileSync } from 'fs';
import { TenantService } from '../tenancy/tenant.service';
import { currentTenantId } from '../tenancy/tenant-context';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;
  private readonly context = new AsyncLocalStorage<{ pool: Pool; client: PoolClient; shared: boolean }>();

  constructor(private readonly config: ConfigService, private readonly tenants: TenantService) {
    const connectionString = this.config.get<string>('DATABASE_URL');
    if (!connectionString) {
      throw new Error('DATABASE_URL is required');
    }

    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    const caFile = this.config.get<string>('DATABASE_SSL_CA_FILE');
    const ca = this.config.get<string>('DATABASE_SSL_CA') || (caFile ? readFileSync(caFile, 'utf8') : undefined);
    const sslEnabled = this.config.get<string>('DATABASE_SSL') !== 'false';
    this.pool = new Pool({
      connectionString,
      ...(this.config.get<string>('DATABASE_SCHEMA') === 'agent' ? { options: '-c search_path=agent,public' } : {}),
      max: Number(this.config.get<string>('DATABASE_POOL_MAX') || 5),
      ssl: sslEnabled ? { rejectUnauthorized: isProduction, ...(ca ? { ca } : {}) } : false,
    });
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    const locked = this.context.getStore();
    if (locked && !locked.shared) return locked.client.query<T>(text, params);
    const pool = this.poolFor(currentTenantId());
    return (locked?.pool === pool ? locked.client : pool).query<T>(text, params);
  }

  /** Query against the shared (default) database, regardless of the current tenant. For platform-level ledgers only. */
  async sharedQuery<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  private poolFor(companyId?: string) {
    if (!this.tenants.isRouted(companyId)) return this.pool;
    const pool = this.tenants.poolFor(companyId);
    if (!pool) throw new ServiceUnavailableException(`Tenant ${companyId} is not initialized`);
    return pool;
  }

  async conversationLock<T>(companyId: string, conversationId: string, work: () => Promise<T>): Promise<T> {
    return this.advisoryLock(this.poolFor(companyId), `${companyId}:${conversationId}`, work);
  }

  async tenantLock<T>(companyId: string, key: string, work: () => Promise<T>): Promise<T> {
    return this.advisoryLock(this.poolFor(companyId), `${companyId}:tenant:${key}`, work);
  }

  async sharedLock<T>(key: string, work: () => Promise<T>): Promise<T> {
    return this.advisoryLock(this.pool, key, work, true);
  }

  private async advisoryLock<T>(pool: Pool, key: string, work: () => Promise<T>, shared = false): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('select pg_advisory_lock(hashtextextended($1,0))', [key]);
      return await this.context.run({ pool, client, shared }, work);
    } finally {
      try { await client.query('select pg_advisory_unlock(hashtextextended($1,0))', [key]); }
      finally { client.release(); }
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
