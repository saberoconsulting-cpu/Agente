import { Module } from '@nestjs/common';
import { AiProvidersModule } from '../ai-providers/ai-providers.module';
import { SalesPipelineService } from './sales-pipeline.service';
import { PushModule } from '../push/push.module';

@Module({ imports: [AiProvidersModule, PushModule], providers: [SalesPipelineService], exports: [SalesPipelineService] })
export class SalesPipelineModule {}
