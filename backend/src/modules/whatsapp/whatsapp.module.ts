import { PlansModule } from '../plans/plans.module';
import { AiProvidersModule } from '../ai-providers/ai-providers.module';
import { Module } from '@nestjs/common';
import { OAuthTokenCryptoService } from '../security/oauth-token-crypto.service';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappConnectionsController } from './whatsapp-connections.controller';
import { MetaGraphClient } from './meta-graph.client';
import { WhatsappCoexistenceService } from './whatsapp-coexistence.service';
import { RecoveryTickets } from './whatsapp-recovery-ticket';
import { WhatsappMigrationService } from './whatsapp-migration.service';
import { WhatsappFeatureFlags } from './whatsapp-feature-flags';
import { WHATSAPP_EVENT_HANDLERS } from './events/whatsapp-event';
import { WhatsappEventQueue } from './events/whatsapp-event-queue';
import { WhatsappEventsService } from './events/whatsapp-events.service';
import { WhatsappAccountStateRepository } from './events/account-state.repository';
import { MirroredMessageWriter } from './events/mirrored-message.writer';
import { InboundMessageHandler } from './events/inbound-message.handler';
import { WhatsappReplyGuard } from './events/whatsapp-reply-guard';
import { ContactSyncHandler, HistoryHandler, MessageEchoHandler } from './events/coexistence.handlers';
import { AccountStateRecorder, AccountUpdateHandler, BusinessCapabilityHandler, PaymentConfigurationHandler, TemplateCategoryHandler, UndocumentedEventHandler } from './events/account.handlers';

const EVENT_HANDLERS = [InboundMessageHandler, MessageEchoHandler, HistoryHandler, ContactSyncHandler, AccountUpdateHandler, BusinessCapabilityHandler,
  PaymentConfigurationHandler, TemplateCategoryHandler, UndocumentedEventHandler];
import { WhatsappRecoveryService } from './whatsapp-recovery.service';
import { WhatsappHealthService } from './whatsapp-health.service';
import { WhatsappConnectionsService } from './whatsapp-connections.service';
import { WhatsappService } from './whatsapp.service';
import { WhatsappTemplatesController } from './whatsapp-templates.controller';
import { WhatsappTemplatesService } from './whatsapp-templates.service';
import { SalesAgentModule } from '../sales-agent/sales-agent.module';
import { ConversationControlModule } from '../conversations/conversation-control.module';
import { AgentVideosModule } from '../agent-settings/agent-videos.module';

@Module({
  imports: [PlansModule, AiProvidersModule, SalesAgentModule, ConversationControlModule, AgentVideosModule],
  controllers: [WhatsappController, WhatsappConnectionsController, WhatsappTemplatesController],
  providers: [WhatsappService, WhatsappConnectionsService, MetaGraphClient, WhatsappRecoveryService, WhatsappHealthService, WhatsappCoexistenceService, WhatsappFeatureFlags, RecoveryTickets, WhatsappMigrationService,
    WhatsappEventQueue, WhatsappReplyGuard, WhatsappEventsService, WhatsappAccountStateRepository, MirroredMessageWriter, AccountStateRecorder, ...EVENT_HANDLERS,
    { provide: WHATSAPP_EVENT_HANDLERS, useFactory: (...handlers: unknown[]) => handlers, inject: EVENT_HANDLERS }, WhatsappTemplatesService, OAuthTokenCryptoService],
  exports: [WhatsappService, WhatsappConnectionsService, WhatsappEventsService],
})
export class WhatsappModule {}
