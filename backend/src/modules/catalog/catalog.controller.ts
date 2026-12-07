import { Body, Controller, Delete, Get, Param, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../security/current-user.decorator';
import { Roles } from '../security/roles.decorator';
import { AuthTokenPayload } from '../auth/token';
import { CatalogService } from './catalog.service';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(@CurrentUser() user: AuthTokenPayload) { return this.catalog.list(user.company_id); }

  @Put('settings')
  @Roles('owner', 'admin')
  saveSettings(@CurrentUser() user: AuthTokenPayload, @Body() body: { business_type?: unknown; country?: unknown }) { return this.catalog.saveSettings(user.company_id, body); }

  @Post('photo')
  @Roles('owner', 'admin')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 1_600_000, files: 1 } }))
  photo(@CurrentUser() user: AuthTokenPayload, @UploadedFile() file?: { buffer: Buffer; mimetype: string }) { return this.catalog.uploadPhoto(user.company_id, file); }

  @Post()
  @Roles('owner', 'admin')
  create(@CurrentUser() user: AuthTokenPayload, @Body() body: Record<string, unknown>) { return this.catalog.create(user.company_id, body); }

  @Post('import')
  @Roles('owner', 'admin')
  import(@CurrentUser() user: AuthTokenPayload, @Body() body: { rows?: unknown }) { return this.catalog.importRows(user.company_id, body.rows); }

  @Patch(':id')
  @Roles('owner', 'admin')
  update(@CurrentUser() user: AuthTokenPayload, @Param('id') id: string, @Body() body: Record<string, unknown>) { return this.catalog.update(user.company_id, id, body); }

  @Delete(':id')
  @Roles('owner', 'admin')
  remove(@CurrentUser() user: AuthTokenPayload, @Param('id') id: string) { return this.catalog.remove(user.company_id, id); }
}
