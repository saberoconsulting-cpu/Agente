import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { PublicRoute } from '../../security/public.decorator';
import { CurrentUser, TenantId } from '../../security/current-user.decorator';
import { Roles } from '../../security/roles.decorator';
import { AuthTokenPayload } from '../../auth/token';
import { TikTokMarketingService } from './tiktok-marketing.service';

@Controller('integrations/tiktok')
export class TikTokMarketingController {
  constructor(private readonly tiktok: TikTokMarketingService) {}

  @Get('auth-url') @Roles('owner') authUrl(@CurrentUser() user: AuthTokenPayload) { return this.tiktok.authUrl(user); }
  @Get('status') status(@TenantId() companyId: string) { return this.tiktok.status(companyId); }
  @Post('accounts') @Roles('owner') selectAccounts(@TenantId() companyId: string, @CurrentUser() user: AuthTokenPayload, @Body() body: { advertiser_ids: string[] }) {
    return this.tiktok.selectAdvertisers(companyId, user.sub, body?.advertiser_ids);
  }
  @Get('campaigns') campaigns(@TenantId() companyId: string, @Query('advertiser_id') advertiserId: string, @Query('page') page?: string) {
    return this.tiktok.campaigns(companyId, advertiserId, page ? Number(page) : 1);
  }
  @Get('whatsapp-destinations') whatsappDestinations(@TenantId() companyId: string) {
    return this.tiktok.whatsappDestinations(companyId);
  }
  @Get('ctm-event-sets') ctmEventSets(@TenantId() companyId: string, @Query('advertiser_id') advertiserId: string,
    @Query('phone_number_id') phoneNumberId: string) {
    return this.tiktok.whatsappMessageEventSets(companyId, advertiserId, phoneNumberId);
  }
  @Get('whatsapp-ads') whatsappAds(@TenantId() companyId: string) { return this.tiktok.whatsappAdDrafts(companyId); }
  @Post('whatsapp-ads/draft') @Roles('owner') createWhatsappAdDraft(@TenantId() companyId: string,
    @CurrentUser() user: AuthTokenPayload, @Body() body: Parameters<TikTokMarketingService['createWhatsappAdDraft']>[2]) {
    return this.tiktok.createWhatsappAdDraft(companyId, user.sub, body);
  }
  @Post('whatsapp-ads/publish') @Roles('owner') publishWhatsappAd(@TenantId() companyId: string,
    @CurrentUser() user: AuthTokenPayload, @Body() body: { id: string; confirmation: string }) {
    return this.tiktok.publishWhatsappAd(companyId, user.sub, body?.id, body?.confirmation);
  }
  @Get('comments') comments(@TenantId() companyId: string, @Query('advertiser_id') advertiserId: string,
    @Query('adgroup_id') adgroupId: string, @Query('start') start: string, @Query('end') end: string, @Query('page') page?: string) {
    return this.tiktok.comments(companyId, advertiserId, adgroupId, start, end, page ? Number(page) : 1);
  }
  @Post('disconnect') @Roles('owner') disconnect(@TenantId() companyId: string, @CurrentUser() user: AuthTokenPayload) {
    return this.tiktok.disconnect(companyId, user.sub);
  }
}

@Controller('auth/tiktok')
export class TikTokCallbackController {
  constructor(private readonly tiktok: TikTokMarketingService) {}

  @PublicRoute()
  @Get('callback')
  async callback(@Res() response: Response, @Query('auth_code') authCode?: string, @Query('state') state?: string, @Query('error') error?: string) {
    if (error || !authCode || !state) return response.redirect('/tiktok/complete?status=error');
    try {
      await this.tiktok.callback(authCode, state);
      return response.redirect('/tiktok/complete?status=connected');
    } catch {
      return response.redirect('/tiktok/complete?status=error');
    }
  }
}
