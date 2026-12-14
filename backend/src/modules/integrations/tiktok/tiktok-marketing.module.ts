import { Module } from '@nestjs/common';
import { OAuthTokenCryptoService } from '../../security/oauth-token-crypto.service';
import { TikTokMarketingController, TikTokCallbackController } from './tiktok-marketing.controller';
import { TikTokMarketingService } from './tiktok-marketing.service';

@Module({ controllers: [TikTokMarketingController, TikTokCallbackController], providers: [TikTokMarketingService, OAuthTokenCryptoService] })
export class TikTokMarketingModule {}
