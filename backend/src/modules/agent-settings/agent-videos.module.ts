import { Module } from '@nestjs/common';
import { AgentVideoStorageService } from './agent-video-storage.service';
import { AgentVideosService } from './agent-videos.service';

@Module({
  providers: [AgentVideoStorageService, AgentVideosService],
  exports: [AgentVideoStorageService, AgentVideosService],
})
export class AgentVideosModule {}
