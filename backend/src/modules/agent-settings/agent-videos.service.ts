import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { readVideos, Video } from '../sales-agent/videos';
import { AgentVideoStorageService, MAX_AGENT_VIDEO_BYTES } from './agent-video-storage.service';
import { MAX_AGENT_VIDEO_DURATION_SECONDS, mp4DurationSeconds } from './mp4-duration';

const MAX_COMPANY_VIDEOS = 4;
const MAX_TITLE = 80;
const MAX_DESCRIPTION = 300;
const MAX_WHEN = 240;

export type AgentVideoInput = { id: string; title: string; description: string; when: string };
export type AgentVideoUpload = { title: string; description?: string; when: string };

@Injectable()
export class AgentVideosService {
  private readonly logger = new Logger(AgentVideosService.name);

  constructor(private readonly db: DatabaseService, private readonly storage: AgentVideoStorageService) {}

  private async policy(companyId: string) {
    const result = await this.db.query<{ policy_text: string; active: boolean }>(
      `select policy_text, active from negotiation_policies where company_id=$1 and policy_key='agent_videos'`,
      [companyId],
    );
    const row = result.rows[0];
    if (!row) return { rows: [] as Video[], active: true };
    const rows = readVideos(row.policy_text);
    if (!rows) throw new ServiceUnavailableException('La configuración de videos no es válida; no se modificó.');
    if (rows.some(video => video.storage_key && !this.storage.isOwnKey(companyId, video.storage_key))) {
      throw new ServiceUnavailableException('La configuración contiene un video que no pertenece a esta empresa.');
    }
    return { rows, active: row.active };
  }

  private safe(video: Video) {
    return {
      id: video.id,
      title: video.title,
      description: video.description,
      when: video.when,
      ...(video.url ? { url: video.url } : {}),
      uploaded: Boolean(video.storage_key),
    };
  }

  async list(companyId: string) {
    const { rows, active } = await this.policy(companyId);
    const videos = await Promise.all(rows.map(async video => ({
      ...this.safe(video),
      ...(video.storage_key ? { preview_url: await this.storage.previewUrl(companyId, video.storage_key) } : {}),
    })));
    return { videos, limit: MAX_COMPANY_VIDEOS, active };
  }

  async byId(companyId: string, id: string) {
    const { rows } = await this.policy(companyId);
    const video = rows.find(row => row.id === id);
    if (!video) throw new NotFoundException('Video no encontrado.');
    return video;
  }

  async readForSend(companyId: string, video: Video) {
    if (video.storage_key) {
      return { buffer: await this.storage.read(companyId, video.storage_key), url: undefined };
    }
    if (video.url) return { buffer: undefined, url: video.url };
    throw new ServiceUnavailableException('El video no tiene un archivo disponible.');
  }

  async upload(companyId: string, input: AgentVideoUpload, file?: { buffer: Buffer; mimetype: string }) {
    this.validateMetadata(input);
    if (!file) throw new BadRequestException('Selecciona un video MP4.');
    if (file.mimetype !== 'video/mp4') throw new BadRequestException('Sube un archivo MP4.');
    if (!file.buffer?.length || file.buffer.length > MAX_AGENT_VIDEO_BYTES) {
      throw new BadRequestException('El video debe pesar como máximo 16 MB.');
    }
    const duration = mp4DurationSeconds(file.buffer);
    if (duration === null) throw new BadRequestException('No pudimos leer la duración del MP4. Usa un archivo MP4 válido.');
    if (duration > MAX_AGENT_VIDEO_DURATION_SECONDS) {
      throw new BadRequestException('Cada video puede durar como máximo 1 minuto y 30 segundos.');
    }

    return this.db.tenantLock(companyId, 'agent-videos', async () => {
      const { rows } = await this.policy(companyId);
      if (rows.length >= MAX_COMPANY_VIDEOS) throw new ConflictException('Cada empresa puede guardar hasta 4 videos.');
      const key = await this.storage.put(companyId, file);
      const video: Video = {
        id: randomUUID(),
        title: input.title.trim(),
        description: (input.description || '').trim(),
        when: input.when.trim(),
        storage_key: key,
      };
      try {
        await this.save(companyId, [...rows, video], true);
      } catch (error) {
        try {
          await this.storage.remove(companyId, key);
        } catch (cleanupError) {
          this.logger.error(`Uploaded video cleanup failed: ${cleanupError instanceof Error ? cleanupError.message : 'unknown error'}`);
        }
        throw error;
      }
      return this.list(companyId);
    });
  }

  async update(companyId: string, input: unknown) {
    if (!Array.isArray(input) || input.length > MAX_COMPANY_VIDEOS) {
      throw new BadRequestException('La biblioteca admite hasta 4 videos.');
    }
    return this.db.tenantLock(companyId, 'agent-videos', async () => {
      const { rows } = await this.policy(companyId);
      const existing = new Map(rows.map(video => [video.id, video]));
      const seen = new Set<string>();
      const next = input.map((value: unknown) => {
        if (!value || typeof value !== 'object') throw new BadRequestException('Video no válido.');
        const item = value as Partial<AgentVideoInput>;
        if (typeof item.id !== 'string' || seen.has(item.id)) throw new BadRequestException('Identificador de video no válido.');
        seen.add(item.id);
        const current = existing.get(item.id);
        if (!current) throw new NotFoundException('Video no encontrado.');
        this.validateMetadata(item);
        return { ...current, title: item.title!.trim(), description: (item.description || '').trim(), when: item.when!.trim() };
      });
      await this.save(companyId, next, true);
      return this.list(companyId);
    });
  }

  async remove(companyId: string, id: string) {
    return this.db.tenantLock(companyId, 'agent-videos', async () => {
      const { rows, active } = await this.policy(companyId);
      const video = rows.find(row => row.id === id);
      if (!video) throw new NotFoundException('Video no encontrado.');
      await this.save(companyId, rows.filter(row => row.id !== id), active);
      let cleanup_pending = false;
      if (video.storage_key) {
        try {
          await this.storage.remove(companyId, video.storage_key);
        } catch (error) {
          cleanup_pending = true;
          this.logger.error(`Video removed from library but R2 cleanup is pending: ${error instanceof Error ? error.message : 'unknown error'}`);
        }
      }
      return { deleted: true, cleanup_pending, ...(await this.list(companyId)) };
    });
  }

  async replacePolicy(companyId: string, raw: string, active: boolean) {
    const rows = readVideos(raw);
    if (!rows) throw new BadRequestException('Revisa los videos configurados.');
    if (rows.length > MAX_COMPANY_VIDEOS) throw new BadRequestException('La biblioteca admite hasta 4 videos.');
    if (rows.some(video => video.storage_key && !this.storage.isOwnKey(companyId, video.storage_key))) {
      throw new BadRequestException('El video no pertenece a esta empresa.');
    }
    return this.db.tenantLock(companyId, 'agent-videos', async () => {
      await this.save(companyId, rows, active);
      return this.list(companyId);
    });
  }

  private async save(companyId: string, rows: Video[], active: boolean) {
    await this.db.query(
      `insert into negotiation_policies (company_id, policy_key, policy_text, active)
       values ($1, 'agent_videos', $2, $3)
       on conflict (company_id, policy_key)
       do update set policy_text=excluded.policy_text, active=excluded.active, updated_at=now()`,
      [companyId, JSON.stringify(rows), active],
    );
  }

  private validateMetadata(value?: Partial<AgentVideoUpload>) {
    if (!value || typeof value.title !== 'string' || !value.title.trim() || value.title.trim().length > MAX_TITLE
      || (value.description !== undefined && (typeof value.description !== 'string' || value.description.length > MAX_DESCRIPTION))
      || typeof value.when !== 'string' || !value.when.trim() || value.when.trim().length > MAX_WHEN
      || /[\r\n]/.test(`${value.title}${value.when}`)) {
      throw new BadRequestException('Completa el título, la descripción (máximo 300 caracteres) y cuándo enviarlo.');
    }
  }
}
