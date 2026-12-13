import { Body, Controller, Delete, Get, Post } from '@nestjs/common';
import { CurrentUser, TenantId } from '../security/current-user.decorator';
import { Roles } from '../security/roles.decorator';
import { AuthTokenPayload } from '../auth/token';
import { PushService } from './push.service';

@Controller('push')
@Roles('owner', 'admin')
export class PushController {
  constructor(private readonly push: PushService) {}
  @Get('public-key') publicKey() { return { publicKey: this.push.publicKey() }; }
  @Post('subscriptions') subscribe(@TenantId() companyId: string, @CurrentUser() user: AuthTokenPayload,
    @Body() body: { endpoint: string; keys: { p256dh: string; auth: string } }) {
    return this.push.subscribe(companyId, user.sub, body);
  }
  @Delete('subscriptions') unsubscribe(@TenantId() companyId: string, @CurrentUser() user: AuthTokenPayload,
    @Body() body: { endpoint: string }) { return this.push.unsubscribe(companyId, user.sub, body.endpoint); }
}
