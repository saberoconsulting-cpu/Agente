import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

export type StateValue = Record<string, unknown> & { event_key: string; event_time: number };

/**
 * Account-level facts Meta reports (limits, restrictions, payments...) are kept per connection under
 * metadata.account_state.<key>. One statement applies a change only if it is new and not older than what we hold, so
 * redelivered or out-of-order events cannot overwrite newer state and are reported as "not applied".
 */
@Injectable()
export class WhatsappAccountStateRepository {
  constructor(private readonly db: DatabaseService) {}

  async apply(companyId: string, connectionId: string, key: string, value: StateValue): Promise<boolean> {
    const result = await this.db.query(
      `update whatsapp_connections
       set metadata = jsonb_set(metadata, '{account_state}', coalesce(metadata->'account_state', '{}'::jsonb) || jsonb_build_object($3::text, $4::jsonb)),
           updated_at = now()
       where id = $1 and company_id = $2
         and coalesce(metadata->'account_state'->$3->>'event_key', '') <> $5
         and coalesce((metadata->'account_state'->$3->>'event_time')::bigint, 0) <= $6::bigint`,
      [connectionId, companyId, key, JSON.stringify(value), value.event_key, value.event_time]);
    return (result.rowCount ?? 0) > 0;
  }
}
