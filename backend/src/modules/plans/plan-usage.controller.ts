import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../security/current-user.decorator';
import { AuthTokenPayload } from '../auth/token';
import { PlanLimitsService } from './plan-limits.service';

@Controller('plan-usage')
export class PlanUsageController {
  constructor(private readonly limits: PlanLimitsService) {}

  @Get()
  usage(@CurrentUser() user: AuthTokenPayload) { return this.limits.usage(user.company_id); }
}
