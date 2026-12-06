import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '../security/current-user.decorator';
import { Roles } from '../security/roles.decorator';
import { AuthTokenPayload } from '../auth/token';
import { CatalogService } from './catalog.service';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(@CurrentUser() user: AuthTokenPayload) { return this.catalog.list(user.company_id); }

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
