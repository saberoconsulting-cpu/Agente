import { BadRequestException, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AgentVideosService } from './agent-videos.service';

export type UpdateAgentSettingsInput = {
  agent_name?: string;
  tone?: string;
  language?: string;
  llm_provider?: string;
  llm_model?: string;
  system_rules?: string;
  scheduling_enabled?: boolean;
  catalog_enabled?: boolean;
};

export type UpsertServiceInput = {
  id?: string;
  name: string;
  description: string;
  active?: boolean;
  metadata?: Record<string, unknown>;
};

export type UpsertPolicyInput = {
  id?: string;
  policy_key: string;
  policy_text: string;
  active?: boolean;
};

@Injectable()
export class AgentSettingsService {
  constructor(private readonly db: DatabaseService, @Optional() private readonly videos?: AgentVideosService) {}

  async replaceDetectedServices(companyId: string, input: { name: string; description: string }[]) {
    if (!Array.isArray(input) || input.length < 1 || input.length > 20 || input.some(item =>
      !item || typeof item.name !== 'string' || typeof item.description !== 'string' ||
      !item.name.trim() || item.name.length > 100 || !item.description.trim() || item.description.length > 1000))
      throw new BadRequestException('Revisa los servicios detectados.');
    const names = input.map(item => item.name.trim().toLocaleLowerCase('es'));
    if (new Set(names).size !== names.length) throw new BadRequestException('Hay servicios repetidos.');
    return this.db.tenantLock(companyId, 'replace-services', async () => {
      await this.db.query('begin');
      try {
        await this.db.query('delete from company_services where company_id=$1', [companyId]);
        for (const item of input) await this.db.query(
          'insert into company_services(company_id,name,description,active) values($1,$2,$3,true)',
          [companyId,item.name.trim(),item.description.trim()]);
        await this.db.query('commit');
        return {saved:input.length};
      } catch (error) { await this.db.query('rollback'); throw error; }
    });
  }

  async get(companyId: string) {
    const [settings, policies, services] = await Promise.all([
      this.db.query(
        `select *
         from company_agent_settings
         where company_id = $1`,
        [companyId],
      ),
      this.db.query(
        `select id, policy_key, policy_text, active, created_at, updated_at
         from negotiation_policies
         where company_id = $1
         order by policy_key`,
        [companyId],
      ),
      this.db.query(
        `select id, name, description, active, metadata, created_at, updated_at
         from company_services
         where company_id = $1
         order by name`,
        [companyId],
      ),
    ]);

    let settingsRows: Record<string, unknown>[] = settings.rows;
    if (!settingsRows[0]) {
      // Tenants provisioned before settings seeding existed get defaults on first read.
      await this.db.query('insert into companies(id,name) values($1,$2) on conflict(id) do nothing', [companyId, companyId]);
      await this.db.query(
        `insert into company_agent_settings(company_id,agent_name,system_rules) values($1,$2,$3) on conflict(company_id) do nothing`,
        [companyId, `Asistente virtual de ${companyId}`, 'Identificarse como asistente virtual. No inventar precios, descuentos, plazos ni capacidades. Usar exclusivamente el conocimiento autorizado de esta empresa.'],
      );
      settingsRows = (await this.db.query<Record<string, unknown>>('select * from company_agent_settings where company_id = $1', [companyId])).rows;
    }

    return {
      company_id: companyId,
      settings: settingsRows[0] ? { ...settingsRows[0], scheduling_enabled: policies.rows.some(policy => policy.policy_key === 'scheduling_enabled' && policy.active && policy.policy_text === 'true'), catalog_enabled: policies.rows.some(policy => policy.policy_key === 'catalog_enabled' && policy.active && policy.policy_text === 'true') } : null,
      policies: policies.rows.map(policy => policy.policy_key === 'agent_videos' ? { ...policy, policy_text: '[]' } : policy),
      services: services.rows,
    };
  }

  async update(companyId: string, input: UpdateAgentSettingsInput) {
    if (input.scheduling_enabled !== undefined && typeof input.scheduling_enabled !== 'boolean') throw new BadRequestException('scheduling_enabled must be boolean');
    if (input.catalog_enabled !== undefined && typeof input.catalog_enabled !== 'boolean') throw new BadRequestException('catalog_enabled must be boolean');
    const result = await this.db.query(
      `update company_agent_settings
       set agent_name = coalesce($2, agent_name),
           tone = coalesce($3, tone),
           language = coalesce($4, language),
           llm_provider = coalesce($5, llm_provider),
           llm_model = coalesce($6, llm_model),
           system_rules = coalesce($7, system_rules),
           updated_at = now()
       where company_id = $1
       returning *`,
      [
        companyId,
        input.agent_name || null,
        input.tone || null,
        input.language || null,
        input.llm_provider || null,
        input.llm_model || null,
        input.system_rules || null,
      ],
    );
    if (result.rows[0] && input.scheduling_enabled !== undefined) {
      await this.upsertPolicy(companyId, { policy_key: 'scheduling_enabled', policy_text: String(input.scheduling_enabled), active: true });
    }
    if (result.rows[0] && input.catalog_enabled !== undefined) {
      await this.upsertPolicy(companyId, { policy_key: 'catalog_enabled', policy_text: String(input.catalog_enabled), active: true });
    }
    return result.rows[0] || null;
  }

  async upsertService(companyId: string, input: UpsertServiceInput) {
    if (input.id) {
      const result = await this.db.query(
        `update company_services
         set name = $3,
             description = $4,
             active = coalesce($5, active),
             metadata = coalesce($6::jsonb, metadata),
             updated_at = now()
         where company_id = $1 and id = $2
         returning *`,
        [
          companyId,
          input.id,
          input.name,
          input.description,
          input.active ?? null,
          input.metadata ? JSON.stringify(input.metadata) : null,
        ],
      );
      return result.rows[0] || null;
    }

    const result = await this.db.query(
      `insert into company_services (company_id, name, description, active, metadata)
       values ($1, $2, $3, coalesce($4, true), coalesce($5::jsonb, '{}'::jsonb))
       returning *`,
      [
        companyId,
        input.name,
        input.description,
        input.active ?? null,
        input.metadata ? JSON.stringify(input.metadata) : null,
      ],
    );
    return result.rows[0];
  }

  async setServiceActive(companyId: string, id: string, active: boolean) {
    const result = await this.db.query(
      `update company_services
       set active = $3, updated_at = now()
       where company_id = $1 and id = $2
       returning *`,
      [companyId, id, active],
    );
    return result.rows[0] || null;
  }

  async deleteService(companyId: string, id: string) {
    const result = await this.db.query(
      `delete from company_services
       where company_id = $1 and id = $2
       returning id`,
      [companyId, id],
    );

    return { deleted: (result.rowCount || 0) > 0, id };
  }

  async upsertPolicy(companyId: string, input: UpsertPolicyInput) {
    if (input.policy_key === 'agent_videos') {
      if (!this.videos) throw new ServiceUnavailableException('La biblioteca de videos no está disponible.');
      return this.videos.replacePolicy(companyId, input.policy_text, input.active ?? true);
    }
    if (input.id) {
      const result = await this.db.query(
        `update negotiation_policies
         set policy_key = $3,
             policy_text = $4,
             active = coalesce($5, active),
             updated_at = now()
         where company_id = $1 and id = $2
         returning *`,
        [companyId, input.id, input.policy_key, input.policy_text, input.active ?? null],
      );
      return result.rows[0] || null;
    }

    const result = await this.db.query(
      `insert into negotiation_policies (company_id, policy_key, policy_text, active)
       values ($1, $2, $3, coalesce($4, true))
       on conflict (company_id, policy_key)
       do update set policy_text = excluded.policy_text,
                     active = excluded.active,
                     updated_at = now()
       returning *`,
      [companyId, input.policy_key, input.policy_text, input.active ?? null],
    );
    return result.rows[0];
  }

  async setPolicyActive(companyId: string, id: string, active: boolean) {
    const result = await this.db.query(
      `update negotiation_policies
       set active = $3, updated_at = now()
       where company_id = $1 and id = $2
       returning *`,
      [companyId, id, active],
    );
    return result.rows[0] || null;
  }
}
