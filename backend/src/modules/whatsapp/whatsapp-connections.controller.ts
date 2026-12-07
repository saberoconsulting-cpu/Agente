import { Body, Controller, Delete, Get, Logger, Param, Post } from '@nestjs/common';
import { WhatsappCoexistenceService } from './whatsapp-coexistence.service';
import { WhatsappConnectionsService, WhatsappSignupMode } from './whatsapp-connections.service';
import { Roles } from '../security/roles.decorator';
import { CurrentUser } from '../security/current-user.decorator';
import { AuthTokenPayload } from '../auth/token';
import { WhatsappRecoveryService } from './whatsapp-recovery.service';
import { WhatsappHealthService } from './whatsapp-health.service';
import { WhatsappMigrationService } from './whatsapp-migration.service';

@Controller('whatsapp/connections')
export class WhatsappConnectionsController {
  constructor(
    private readonly connections: WhatsappConnectionsService,
    private readonly recovery: WhatsappRecoveryService,
    private readonly health: WhatsappHealthService,
    private readonly coexistence: WhatsappCoexistenceService,
    private readonly migration: WhatsappMigrationService,
  ) {}

  private readonly logger = new Logger(WhatsappConnectionsController.name);

  /** One button for every customer: Sabero works out whether the number is new, from the WhatsApp Business app, a previous Sabero number or from another provider. */
  @Post('connect')
  @Roles('owner')
  connect(@CurrentUser() user: AuthTokenPayload, @Body() body: { code?: string; session?: Record<string, unknown>; pin?: string }) {
    return this.recovery.connect(user, body);
  }

  /** Step 1 of recovery / provider migration: Meta authorization -> numbers the customer can take back. */
  @Post('recovery/discover')
  @Roles('owner')
  discover(@CurrentUser() user: AuthTokenPayload, @Body() body: { code?: string }) {
    return this.recovery.discover(user, body.code);
  }

  /** Step 2: take back (or migrate) one of the discovered numbers. */
  @Post('recovery/claim')
  @Roles('owner')
  claim(@CurrentUser() user: AuthTokenPayload, @Body() body: { ticket?: string; phone_number_id?: string; pin?: string }) {
    return this.recovery.claim(user, body);
  }

  /** Feature-flagged (off by default): see WhatsappMigrationService. */
  @Post('migrate-number')
  @Roles('owner')
  migrateNumber(@CurrentUser() user: AuthTokenPayload, @Body() body: { ticket?: string; waba_id?: string; cc?: string; phone_number?: string; verified_name?: string }) {
    return this.migration.migrate(user, body);
  }

  @Post(':id/diagnose')
  @Roles('owner')
  diagnose(@CurrentUser() user: AuthTokenPayload, @Param('id') id: string) {
    return this.health.diagnose(user, id);
  }

  @Get('embedded-signup/config')
  @Roles('owner')
  embeddedSignupConfig(@CurrentUser() user: AuthTokenPayload) {
    return this.connections.getEmbeddedSignupConfig(user);
  }

  @Post('embedded-signup/complete')
  @Roles('owner')
  async completeEmbeddedSignup(
    @CurrentUser() user: AuthTokenPayload,
    @Body() body: { code?: string; mode?: WhatsappSignupMode; waba_id?: string; messaging_account_id?: string; phone_number_id?: string },
  ) {
    const connection = await this.connections.completeEmbeddedSignup({
      authorization: user,
      code: body.code || '',
      mode: body.mode,
      messagingAccountId: body.messaging_account_id,
      wabaId: body.waba_id,
      phoneNumberId: body.phone_number_id,
    });
    // WhatsApp Business app numbers: start the contact/history sync inside Meta's 24 h window. Failures are retried from /diagnose.
    if (connection.signup_mode === 'coexistence' && connection.status === 'connected') {
      await this.coexistence.startSync(user.company_id, connection.id).catch(() => this.logger.warn('Coexistence sync could not start; it will be retried from diagnose'));
    }
    return connection;
  }

  @Get()
  @Roles('owner')
  list(@CurrentUser() user: AuthTokenPayload) {
    return this.connections.listForAuthorization(user);
  }

  @Get(':id/routing')
  @Roles('owner')
  routing(@CurrentUser() user: AuthTokenPayload, @Param('id') id: string) {
    return this.connections.checkRouting(user, id);
  }

  @Post(':id/register')
  @Roles('owner')
  register(@CurrentUser() user: AuthTokenPayload, @Param('id') id: string, @Body() body: { pin?: unknown }) {
    return this.connections.registerPhone(user, id, body.pin);
  }

  @Delete(':id')
  @Roles('owner')
  revoke(
    @CurrentUser() user: AuthTokenPayload,
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    return this.connections.revoke(user, id, body.reason);
  }
}
