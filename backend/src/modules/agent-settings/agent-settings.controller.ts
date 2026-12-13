import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  AgentSettingsService,
  UpdateAgentSettingsInput,
  UpsertPolicyInput,
  UpsertServiceInput,
} from './agent-settings.service';
import { AgentVideoUpload, AgentVideosService } from './agent-videos.service';
import { Roles } from '../security/roles.decorator';
import { TenantId } from '../security/current-user.decorator';

@Controller('agent-settings')
export class AgentSettingsController {
  constructor(private readonly settings: AgentSettingsService, private readonly videos: AgentVideosService) {}

  @Get('videos')
  @Roles('owner', 'admin')
  listVideos(@TenantId() companyId: string) {
    return this.videos.list(companyId);
  }

  @Post('videos')
  @Roles('owner', 'admin')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 16 * 1024 * 1024, files: 1 } }))
  uploadVideo(
    @TenantId() companyId: string,
    @Body() body: AgentVideoUpload,
    @UploadedFile() file?: { buffer: Buffer; mimetype: string },
  ) {
    return this.videos.upload(companyId, body, file);
  }

  @Patch('videos')
  @Roles('owner', 'admin')
  updateVideos(@TenantId() companyId: string, @Body() body: { videos?: unknown }) {
    return this.videos.update(companyId, body.videos);
  }

  @Delete('videos/:id')
  @Roles('owner', 'admin')
  deleteVideo(@TenantId() companyId: string, @Param('id') id: string) {
    return this.videos.remove(companyId, id);
  }

  @Get()
  get(@Query('company_id') companyId = 'sabero') {
    return this.settings.get(companyId);
  }

  @Patch()
  @Roles('owner')
  update(@Body() body: UpdateAgentSettingsInput & { company_id?: string }) {
    return this.settings.update(body.company_id || 'sabero', body);
  }

  @Post('services')
  @Roles('owner')
  upsertService(@Body() body: UpsertServiceInput & { company_id?: string }) {
    return this.settings.upsertService(body.company_id || 'sabero', body);
  }

  @Post('services/replace-detected')
  @Roles('owner')
  replaceDetected(@TenantId() companyId: string, @Body() body: { services: {name:string;description:string}[] }) {
    return this.settings.replaceDetectedServices(companyId, body.services);
  }

  @Patch('services/:id/active')
  @Roles('owner')
  setServiceActive(
    @Param('id') id: string,
    @Body() body: { company_id?: string; active: boolean },
  ) {
    return this.settings.setServiceActive(body.company_id || 'sabero', id, body.active);
  }

  @Delete('services/:id')
  @Roles('owner')
  deleteService(@Param('id') id: string, @Query('company_id') companyId = 'sabero') {
    return this.settings.deleteService(companyId, id);
  }

  @Post('policies')
  @Roles('owner')
  upsertPolicy(@Body() body: UpsertPolicyInput & { company_id?: string }) {
    return this.settings.upsertPolicy(body.company_id || 'sabero', body);
  }

  @Patch('policies/:id/active')
  @Roles('owner')
  setPolicyActive(
    @Param('id') id: string,
    @Body() body: { company_id?: string; active: boolean },
  ) {
    return this.settings.setPolicyActive(body.company_id || 'sabero', id, body.active);
  }
}
