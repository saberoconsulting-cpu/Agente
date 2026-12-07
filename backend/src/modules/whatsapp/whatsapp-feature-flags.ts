import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Behaviour that depends on Meta features we could verify only partly. Each flag has the default that matches what the
 * official documentation supports today; set the environment variable to "true"/"false" to override.
 */
export const WHATSAPP_FLAGS = {
  /** POST /{phone}/smb_app_data contact + history sync (documented for Coexistence). */
  COEXISTENCE_SYNC: { env: 'WHATSAPP_COEXISTENCE_SYNC_ENABLED', default: true },
  /** POST /{waba}/phone_numbers with migrate_phone_number=true. Meta does not document its preconditions and says phone migration is unsupported in the new account model, so it stays off until tested. */
  PHONE_MIGRATION: { env: 'WHATSAPP_PHONE_MIGRATION_ENABLED', default: false },
} as const;

export type WhatsappFlag = keyof typeof WHATSAPP_FLAGS;

@Injectable()
export class WhatsappFeatureFlags {
  constructor(private readonly config: ConfigService) {}

  enabled(flag: WhatsappFlag): boolean {
    const { env, default: fallback } = WHATSAPP_FLAGS[flag];
    const value = this.config.get<string>(env);
    return value === undefined || value === '' ? fallback : value === 'true';
  }
}
