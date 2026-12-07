import { Global, Module } from '@nestjs/common';
import { WhatsappAssetRegistry } from './whatsapp-asset-registry.service';

/** Global so company deletion and retention can reach the number ledger without importing the whole WhatsApp module. */
@Global()
@Module({ providers: [WhatsappAssetRegistry], exports: [WhatsappAssetRegistry] })
export class WhatsappRegistryModule {}
