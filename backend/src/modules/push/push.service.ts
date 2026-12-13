import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webPush from 'web-push';
import { DatabaseService } from '../database/database.service';

type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  constructor(private readonly db: DatabaseService, private readonly config: ConfigService) {}

  publicKey() {
    return this.config.get<string>('VAPID_PUBLIC_KEY') || '';
  }

  private configure() {
    const publicKey = this.publicKey();
    const privateKey = this.config.get<string>('VAPID_PRIVATE_KEY');
    const subject = this.config.get<string>('VAPID_SUBJECT');
    if (!publicKey || !privateKey || !subject) throw new ServiceUnavailableException('Notificaciones móviles aún no configuradas.');
    webPush.setVapidDetails(subject, publicKey, privateKey);
  }

  async subscribe(companyId: string, userId: string, subscription: Subscription) {
    this.configure();
    if (!subscription || typeof subscription.endpoint !== 'string' || !subscription.endpoint.startsWith('https://') || subscription.endpoint.length > 2048 ||
      typeof subscription.keys?.p256dh !== 'string' || typeof subscription.keys?.auth !== 'string' ||
      subscription.keys.p256dh.length > 512 || subscription.keys.auth.length > 512) throw new BadRequestException('Suscripción inválida.');
    await this.db.query(`insert into push_subscriptions(company_id,user_id,endpoint,p256dh,auth) values($1,$2,$3,$4,$5)
      on conflict(endpoint) do update set company_id=excluded.company_id,user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth`,
      [companyId, userId, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth]);
    return { enabled: true };
  }

  async unsubscribe(companyId: string, userId: string, endpoint: string) {
    await this.db.query('delete from push_subscriptions where company_id=$1 and user_id=$2 and endpoint=$3', [companyId, userId, endpoint]);
    return { enabled: false };
  }

  async notifyMeetingRequest(companyId: string, conversationId: string, leadId?: string) {
    if (!this.publicKey()) return;
    try {
      this.configure();
      const subscriptions = await this.db.query<{ endpoint: string; p256dh: string; auth: string }>(
        `select s.endpoint,s.p256dh,s.auth from push_subscriptions s join admin_users u on u.id=s.user_id
         where s.company_id=$1 and u.company_id=$1 and u.active=true and u.role in ('owner','admin')`, [companyId]);
      if (!subscriptions.rows.length) return;
      const event = await this.db.query(`insert into push_notification_events(company_id,conversation_id,kind) values($1,$2,'meeting_request')
        on conflict do nothing returning conversation_id`, [companyId, conversationId]);
      if (!event.rowCount) return;
      const lead = leadId ? await this.db.query<{ name: string | null; whatsapp_number: string }>(
        'select name,whatsapp_number from leads where company_id=$1 and id=$2', [companyId, leadId]) : null;
      const contact = lead?.rows[0];
      const payload = JSON.stringify({ title: 'Nueva solicitud de llamada o reunión',
        body: `${contact?.name || contact?.whatsapp_number || 'Un contacto'} quiere coordinar con tu equipo.`,
        url: '/?view=opportunities' });
      await Promise.all(subscriptions.rows.map(async row => {
        try {
          await webPush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, { TTL: 86400 });
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await this.db.query('delete from push_subscriptions where endpoint=$1', [row.endpoint]);
          else this.logger.warn(`No se pudo enviar una notificación móvil: ${status || 'error de red'}`);
        }
      }));
    } catch (error) {
      this.logger.warn(`Aviso móvil pendiente: ${error instanceof Error ? error.message : 'error desconocido'}`);
    }
  }
}
