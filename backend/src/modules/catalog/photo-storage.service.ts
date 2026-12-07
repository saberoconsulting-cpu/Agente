import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_PHOTO_BYTES = 1_500_000;

/** Catalog photos live in a private Cloudflare R2 bucket. The key is the only thing stored; screens get short-lived signed links. */
@Injectable()
export class PhotoStorageService {
  private readonly logger = new Logger(PhotoStorageService.name);
  private client: S3Client | null = null;
  constructor(private readonly config: ConfigService) {}

  private value(name: string) { return (this.config.get<string>(name) || '').trim(); }
  private get bucket() { return this.value('R2_BUCKET_NAME'); }
  private get endpoint() {
    const account = this.value('R2_ACCOUNT_ID');
    return this.value('R2_ENDPOINT') || (account ? `https://${account}.r2.cloudflarestorage.com` : '');
  }
  get enabled() { return Boolean(this.bucket && this.endpoint && this.value('R2_ACCESS_KEY_ID') && this.value('R2_SECRET_ACCESS_KEY')); }

  private s3() {
    if (!this.client) {
      this.client = new S3Client({
        region: this.value('R2_REGION') || 'auto', endpoint: this.endpoint,
        credentials: { accessKeyId: this.value('R2_ACCESS_KEY_ID'), secretAccessKey: this.value('R2_SECRET_ACCESS_KEY') },
      });
    }
    return this.client;
  }

  prefix(companyId: string) { return `${companyId}/catalogo/`; }

  /** Stores one photo under the company's own prefix and returns its key. */
  async put(companyId: string, data: Buffer, mime: string) {
    if (!this.enabled) throw new ServiceUnavailableException('Las fotos del catálogo aún no están disponibles.');
    const extension = TYPES[mime];
    if (!extension) throw new BadRequestException('Sube la foto en JPG, PNG o WebP.');
    if (!data?.length || data.length > MAX_PHOTO_BYTES) throw new BadRequestException('La foto es demasiado pesada. Usa una de menos de 1.5 MB.');
    const key = `${this.prefix(companyId)}${randomUUID()}.${extension}`;
    try {
      await this.s3().send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: mime, CacheControl: 'private, max-age=31536000' }));
    } catch (error) {
      this.logger.error(`R2 upload failed: ${error instanceof Error ? error.message : 'unknown'}`);
      throw new ServiceUnavailableException('No pudimos guardar la foto. Inténtalo de nuevo.');
    }
    return key;
  }

  /** True only for a key this company created under its own prefix. */
  isOwnKey(companyId: string, key: unknown): key is string {
    return this.enabled && typeof key === 'string' && key.startsWith(this.prefix(companyId)) && /^[A-Za-z0-9_\-]+\/catalogo\/[A-Za-z0-9\-]+\.(jpg|png|webp)$/.test(key);
  }

  /** The stored photo, for the AI to look at. */
  async read(key: string) {
    const result = await this.s3().send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const bytes = await result.Body!.transformToByteArray();
    return { data: Buffer.from(bytes), mime: result.ContentType || 'image/jpeg' };
  }

  /** Link the browser can show for a while; null when there is no photo or storage is off. */
  async link(key: string | null | undefined) {
    if (!this.enabled || !key) return null;
    try { return await getSignedUrl(this.s3(), new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn: 3600 }); } catch { return null; }
  }

  /**
   * Deletes every object a company owns (everything under `<companyId>/`). Unlike destroy(), a failure is raised so the caller does not
   * report the company as erased while files remain. Returns how many objects were removed.
   */
  async destroyCompany(companyId: string) {
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(companyId)) throw new BadRequestException('Empresa inválida.');
    if (!this.enabled) return 0;
    const prefix = `${companyId}/`;
    let removed = 0;
    let token: string | undefined;
    try {
      do {
        const page = await this.s3().send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }));
        const keys = (page.Contents || []).map(item => item.Key).filter((key): key is string => Boolean(key) && key!.startsWith(prefix));
        if (keys.length) {
          const result = await this.s3().send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys.map(Key => ({ Key })), Quiet: true } }));
          if (result.Errors?.length) throw new Error(`${result.Errors.length} objects not deleted`);
          removed += keys.length;
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
    } catch (error) {
      this.logger.error(`R2 cleanup failed for a company: ${error instanceof Error ? error.message : 'unknown'}`);
      throw new ServiceUnavailableException('No pudimos borrar las fotos de la empresa. Vuelve a intentarlo.');
    }
    return removed;
  }

  /** Best effort: a photo that cannot be deleted now must not block removing the product. */
  async destroy(key: string | null | undefined) {
    if (!this.enabled || !key) return;
    try { await this.s3().send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })); } catch { this.logger.warn('Catalog photo could not be deleted from R2'); }
  }
}
