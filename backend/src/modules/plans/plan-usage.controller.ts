import { VoiceService } from './voice.service';
import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../security/current-user.decorator';
import { AuthTokenPayload } from '../auth/token';
import { PlanLimitsService } from './plan-limits.service';

@Controller('plan-usage')
export class PlanUsageController {
  constructor(private readonly limits: PlanLimitsService, private readonly voice: VoiceService) {}

  @Get('voice-metrics')
  metrics(@CurrentUser() user: AuthTokenPayload) { return this.voice.metrics(user); }

  @Get()
  async usage(@CurrentUser() user: AuthTokenPayload) {
    const base = await this.limits.usage(user.company_id);
    const audio = await this.voice.usage(user.company_id).catch(() => null);
    return { ...base, audio };
  }
}
