import { Module } from '@nestjs/common';
import { AiProvidersModule } from '../ai-providers/ai-providers.module';
import { PlanLimitsService } from './plan-limits.service';
import { PlanUsageController } from './plan-usage.controller';

@Module({ imports: [AiProvidersModule], controllers: [PlanUsageController], providers: [PlanLimitsService], exports: [PlanLimitsService] })
export class PlansModule {}
