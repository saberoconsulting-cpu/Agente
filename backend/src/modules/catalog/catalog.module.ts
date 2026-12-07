import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { PhotoStorageService } from './photo-storage.service';
import { AiProvidersModule } from '../ai-providers/ai-providers.module';

@Module({ imports: [AiProvidersModule], controllers: [CatalogController], providers: [CatalogService, PhotoStorageService], exports: [CatalogService] })
export class CatalogModule {}
