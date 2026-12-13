import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

export const MAX_AGENT_VIDEO_BYTES = 16 * 1024 * 1024;

@Injectable()
export class AgentVideoStorageService {
  private readonly logger = new Logger(AgentVideoStorageService.name);
  private client: S3Client | null = null;

  constructor(private readonly config: ConfigService) {}

  private value(name: string) { return (this.config.get<string>(name) || '').trim(); }
  private get bucket() { return this.value('R2_BUCKET_NAME'); }
  private get endpoint() {
    const account = this.value('R2_ACCOUNT_ID');
    return this.value('R2_ENDPOINT') || (account ? `https://${account}.r2.cloudflarestorage.com` : '');
  }
  get enabled() {
    return Boolean(this.bucket && this.endpoint && this.value('R2_ACCESS_KEY_ID') && this.value('R2_SECRET_ACCESS_KEY'));
  }

  private s3() {
    if (!this.client) {
      this.client = new S3Client({
        region: this.value('R2_REGION') || 'auto',
        endpoint: this.endpoint,
        credentials: { accessKeyId: this.value('R2_ACCESS_KEY_ID'), secretAccessKey: this.value('R2_SECRET_ACCESS_KEY') },
      });
    }
    return this.client;
  }

  private prefix(companyId: string) { return `${companyId}/agent-videos/`; }

  isOwnKey(companyId: string, key: unknown): key is string {
    return this.enabled
      && /^[a-z0-9][a-z0-9-]{0,62}$/.test(companyId)
      && typeof key === 'string'
      && key.startsWith(this.prefix(companyId))
      && /^[a-z0-9][a-z0-9-]{0,62}\/agent-videos\/[a-f0-9-]{36}\.mp4$/i.test(key);
  }

  async put(companyId: string, file: { buffer: Buffer; mimetype: string }) {
    if (!this.enabled) throw new ServiceUnavailableException('La biblioteca de videos aún no está disponible.');
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(companyId)) throw new BadRequestException('Empresa inválida.');
    if (file.mimetype !== 'video/mp4') throw new BadRequestException('Sube un archivo MP4.');
    if (!file.buffer?.length || file.buffer.length > MAX_AGENT_VIDEO_BYTES) {
      throw new BadRequestException('El video debe pesar como máximo 16 MB.');
    }
    if (file.buffer.length < 12 || file.buffer.toString('ascii', 4, 8) !== 'ftyp') {
      throw new BadRequestException('El archivo no parece ser un video MP4 válido.');
    }

    const key = `${this.prefix(companyId)}${randomUUID()}.mp4`;
    try {
      await this.s3().send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: 'video/mp4',
        CacheControl: 'private, max-age=31536000',
      }));
    } catch (error) {
      this.logger.error(`R2 video upload failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw new ServiceUnavailableException('No pudimos guardar el video. Inténtalo de nuevo.');
    }
    return key;
  }

  async read(companyId: string, key: string) {
    if (!this.enabled) throw new ServiceUnavailableException('La biblioteca de videos aún no está disponible.');
    if (!this.isOwnKey(companyId, key)) throw new BadRequestException('Video no válido para esta empresa.');
    try {
      const result = await this.s3().send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!result.Body) throw new Error('Empty R2 object body');
      return Buffer.from(await result.Body.transformToByteArray());
    } catch (error) {
      this.logger.error(`R2 video read failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw new ServiceUnavailableException('No pudimos leer el video guardado. Inténtalo de nuevo.');
    }
  }

  async previewUrl(companyId: string, key: string) {
    if (!this.enabled) throw new ServiceUnavailableException('La biblioteca de videos aún no está disponible.');
    if (!this.isOwnKey(companyId, key)) throw new BadRequestException('Video no válido para esta empresa.');
    try {
      return await getSignedUrl(this.s3(), new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn: 3600 });
    } catch (error) {
      this.logger.error(`R2 video preview signing failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw new ServiceUnavailableException('No pudimos preparar la vista previa del video.');
    }
  }

  async remove(companyId: string, key: string) {
    if (!this.enabled) throw new ServiceUnavailableException('La biblioteca de videos aún no está disponible.');
    if (!this.isOwnKey(companyId, key)) throw new BadRequestException('Video no válido para esta empresa.');
    try {
      await this.s3().send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      this.logger.error(`R2 video deletion failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw new ServiceUnavailableException('No pudimos borrar el archivo de video.');
    }
  }
}
