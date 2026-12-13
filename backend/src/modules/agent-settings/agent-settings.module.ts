import { Module } from '@nestjs/common';
import { AgentSettingsController } from './agent-settings.controller';
import { AgentSettingsService } from './agent-settings.service';
import { AgentVideosModule } from './agent-videos.module';

@Module({
  imports: [AgentVideosModule],
  controllers: [AgentSettingsController],
  providers: [AgentSettingsService],
})
export class AgentSettingsModule {}
