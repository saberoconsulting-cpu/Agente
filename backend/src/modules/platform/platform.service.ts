import { WhatsappAssetRegistry } from '../whatsapp/whatsapp-asset-registry.service';
import { BadRequestException, ForbiddenException, Injectable, Logger, OnModuleDestroy, OnModuleInit, ServiceUnavailableException, HttpException, Optional } from '@nestjs/common';
import {accessRequestPhone} from './access-request-phone';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { DatabaseService } from '../database/database.service';
import { AuthTokenPayload } from '../auth/token';
import { applyPlanCatalog } from '../ai-providers/vision.service';
import { PhotoStorageService } from '../catalog/photo-storage.service';
import { TenantService } from '../tenancy/tenant.service';

@Injectable()
export class PlatformService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlatformService.name);
  private timer?: ReturnType<typeof setInterval>;
  private syncing = false;
  constructor(private readonly config: ConfigService, private readonly db: DatabaseService, @Optional() private readonly photos?: PhotoStorageService, @Optional() private readonly tenants?: TenantService, @Optional() private readonly waRegistry?: WhatsappAssetRegistry) {}
  get managed() { return this.config.get<string>('PLATFORM_MANAGED') === 'true'; }
  get mongo() { return this.config.get<string>('MESSAGING_STORE') === 'mongo'; }

  isAdministrator(user: AuthTokenPayload) {
    const emails = (this.config.get<string>('PLATFORM_ADMIN_EMAILS') || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
    return user.company_id === this.config.get<string>('PLATFORM_ADMIN_COMPANY_ID')
      && user.role === 'owner' && emails.includes(user.email.toLowerCase());
  }

  async trialCheckout(user: AuthTokenPayload, plan: unknown) {
    if (user.role !== 'owner') throw new ForbiddenException('Solo el propietario puede contratar un plan.');
    if (typeof plan !== 'string' || !['basic','standard','pro','business'].includes(plan)) throw new BadRequestException('Elige un plan válido.');
    try {
      const {data} = await axios.post('/v1/admin/tenants/trial-checkout', {company_id:user.company_id,email:user.email,plan}, {
        baseURL:this.config.get<string>('PLATFORM_API_URL'), timeout:10000,
        headers:{Authorization:`Bearer ${this.config.get<string>('PLATFORM_ADMIN_TOKEN')}`},
      });
      return data;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 409) throw new HttpException(error.response.data?.error || 'No se pudo abrir el pago.', 409);
      throw new ServiceUnavailableException('Izipay no pudo abrir el checkout. Inténtalo de nuevo.');
    }
  }

  /** Plan in force and its end date, so the dashboard can show the countdown. No end date means no expiry. */
  async plan(user: AuthTokenPayload) {
    const none = {plan: null, expires_at: null};
    // Not tied to PLATFORM_MANAGED: tenant routing already needs these two settings in production.
    if (!this.config.get<string>('PLATFORM_API_URL') || !this.config.get<string>('PLATFORM_ADMIN_TOKEN')
      || user.company_id === this.config.get<string>('PLATFORM_ADMIN_COMPANY_ID')) return none;
    try {
      const {data} = await axios.get(`${this.config.get<string>('PLATFORM_API_URL')}/v1/admin/tenants/${encodeURIComponent(user.company_id)}/plan`, {
        headers: {Authorization: `Bearer ${this.config.get<string>('PLATFORM_ADMIN_TOKEN')}`}, timeout: 10000,
      });
      return {plan: typeof data?.plan === 'string' ? data.plan : null, expires_at: data?.expires_at ?? null};
    } catch { throw new ServiceUnavailableException('No pudimos consultar tu plan. Inténtalo de nuevo.'); }
  }

  private planRows: Record<string, unknown>[] | null = null;
  private planRowsAt = 0;

  /** Plans as the administrator last saved them; cached for a minute and applied to every limit in this app. */
  private async loadPlans(force = false) {
    const url = this.config.get<string>('PLATFORM_API_URL');
    const token = this.config.get<string>('PLATFORM_ADMIN_TOKEN');
    if (!url || !token || token.length < 32) return this.planRows;
    if (!force && this.planRows && Date.now() - this.planRowsAt < 60000) return this.planRows;
    try {
      const {data} = await axios.get(`${url}/v1/admin/plans`, {headers: {Authorization: `Bearer ${token}`}, timeout: 8000});
      if (Array.isArray(data?.plans)) { this.planRows = data.plans; this.planRowsAt = Date.now(); applyPlanCatalog(this.planRows); }
    } catch { this.logger.warn('Plan catalogue could not be refreshed; keeping the last one'); }
    return this.planRows;
  }

  /** Plans that can be shown and bought now. `plans: null` means the app has no catalogue and uses its built-in one. */
  async audioPlan(id: string) {
    const plans = await this.loadPlans();
    return plans?.find(row => row.id === id);
  }

  async publicPlans() {
    const rows = await this.loadPlans();
    const ready = !!this.config.get('VOICE_URL') && (this.config.get<string>('VOICE_TOKEN') || '').length >= 32;
    return {plans: rows ? rows.filter(row => row.active === true && row.id !== 'unlimited')
      .map(row => ready ? row : {...row, audio_enabled:false, audio_manual:false}) : null};
  }

  async adminPlans(user: AuthTokenPayload) {
    if (!this.isAdministrator(user)) throw new ForbiddenException('Platform administrator required');
    const rows = await this.loadPlans(true);
    if (!rows) throw new ServiceUnavailableException('No se pudieron leer los planes desde la plataforma. Revisa que el servicio de plataforma esté actualizado y vuelve a intentarlo.');
    return {plans: rows};
  }

  async savePlan(user: AuthTokenPayload, id: string, body: Record<string, unknown>) {
    if (!this.isAdministrator(user)) throw new ForbiddenException('Platform administrator required');
    if (!/^[a-z]{3,20}$/.test(id)) throw new BadRequestException('Plan no válido.');
    const token = this.config.get<string>('PLATFORM_ADMIN_TOKEN');
    if (!token || token.length < 32) throw new ServiceUnavailableException('La administración de planes no está configurada.');
    try {
      const {data} = await axios.post(`${this.config.get<string>('PLATFORM_API_URL')}/v1/admin/plans/${id}`, {...body, actor: user.email}, {headers: {Authorization: `Bearer ${token}`}, timeout: 10000});
      await this.loadPlans(true);
      return data;
    } catch (error) {
      if (axios.isAxiosError(error) && [400, 404].includes(error.response?.status || 0)) throw new BadRequestException(error.response?.data?.error || 'Revisa los datos del plan.');
      throw new ServiceUnavailableException('No se pudo guardar el plan. Vuelve a intentarlo.');
    }
  }

  async companies(user: AuthTokenPayload) {
    if (!this.isAdministrator(user)) throw new ForbiddenException('Platform administrator required');
    const token = this.config.get<string>('PLATFORM_ADMIN_TOKEN');
    if (!token || token.length < 32) throw new ServiceUnavailableException('Platform administration is not configured');
    try {
      return (await axios.get(`${this.config.get<string>('PLATFORM_API_URL')}/v1/admin/companies`, {
        headers: { Authorization: `Bearer ${token}` }, timeout: 30000,
      })).data;
    } catch { throw new ServiceUnavailableException('Company overview temporarily unavailable'); }
  }

  async companyAccess(user:AuthTokenPayload,id:string,body:Record<string,unknown>){
    if(!this.isAdministrator(user))throw new ForbiddenException('Platform administrator required');
    if(id===this.config.get<string>('PLATFORM_ADMIN_COMPANY_ID'))throw new ForbiddenException('La cuenta administradora está protegida.');
    if(!/^[a-z0-9][a-z0-9-]{0,62}$/.test(id)||!['enable','suspend'].includes(String(body.action))||body.confirmed!==true)throw new BadRequestException('Confirma la acción para esta empresa.');
    const token=this.config.get<string>('PLATFORM_ADMIN_TOKEN');
    if(!token||token.length<32)throw new ServiceUnavailableException('Platform administration is not configured');
    try{return(await axios.post(`${this.config.get<string>('PLATFORM_API_URL')}/v1/admin/companies/${id}/access`,{action:body.action,confirmed:true},{headers:{Authorization:`Bearer ${token}`},timeout:15000})).data;}
    catch(error){if(axios.isAxiosError(error)&&[400,403,404,409].includes(error.response?.status||0))throw new HttpException('No se pudo cambiar el acceso. Actualiza la ficha y verifica que la empresa tenga agente y propietario habilitados.',error.response!.status);throw new ServiceUnavailableException('No se pudo actualizar el acceso. Vuelve a intentarlo.');}
  }

  /**
   * Permanently deletes a company: its photos in R2 first, then (in the platform) its database, messages and personal data.
   * Only the payments are kept, for audit. Safe to repeat if a step failed.
   */
  async purgeCompany(user: AuthTokenPayload, id: string, body: Record<string, unknown>) {
    if (!this.isAdministrator(user)) throw new ForbiddenException('Platform administrator required');
    if (id === this.config.get<string>('PLATFORM_ADMIN_COMPANY_ID') || id === user.company_id) throw new ForbiddenException('La cuenta administradora está protegida.');
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(id) || body?.confirm !== id) throw new BadRequestException('Escribe el identificador de la empresa para confirmar.');
    const token = this.config.get<string>('PLATFORM_ADMIN_TOKEN');
    if (!token || token.length < 32) throw new ServiceUnavailableException('Platform administration is not configured');
    // Photos first: if this fails nothing else was touched, and the company can be retried.
    const photos = this.photos ? await this.photos.destroyCompany(id) : 0;
    try {
      const { data } = await axios.post(`${this.config.get<string>('PLATFORM_API_URL')}/v1/admin/companies/${id}/purge`, { confirm: id }, { headers: { Authorization: `Bearer ${token}` }, timeout: 60000 });
      await this.tenants?.forget(id);
      // Meta numbers are never deleted with the company: they stay recoverable in the shared ledger.
      await this.waRegistry?.orphanCompany(id).catch(() => this.logger.warn('Could not mark WhatsApp numbers as recoverable'));
      return { ...data, photos };
    } catch (error) {
      if (axios.isAxiosError(error) && [400, 403, 404, 409, 503].includes(error.response?.status || 0)) {
        throw new HttpException(error.response?.data?.error || 'No se pudo borrar la empresa.', error.response!.status);
      }
      this.logger.error('Company purge failed in the platform service');
      throw new ServiceUnavailableException('El borrado quedó incompleto. Vuelve a intentarlo: es seguro repetirlo.');
    }
  }

  async removeRecord(user: AuthTokenPayload, resource: string, id: string) {
    if (!this.isAdministrator(user)) throw new ForbiddenException('Platform administrator required');
    if (resource === 'companies' && id === user.company_id) throw new BadRequestException('No puedes eliminar la empresa administradora.');
    if (!(resource === 'companies' ? /^[a-z0-9][a-z0-9-]{0,62}$/ : /^[a-f0-9-]{36}$/i).test(id)) throw new BadRequestException('Registro inválido.');
    const token = this.config.get<string>('PLATFORM_ADMIN_TOKEN');
    if (!token || token.length < 32) throw new ServiceUnavailableException('Platform administration is not configured');
    try {
      return (await axios.delete(`${this.config.get<string>('PLATFORM_API_URL')}/v1/admin/${resource === 'companies' ? 'companies' : 'access-requests'}/${id}`, {headers: {Authorization: `Bearer ${token}`}, timeout: 15000})).data;
    } catch (error) {
      if (axios.isAxiosError(error) && [400,403,404,409].includes(error.response?.status || 0)) throw new HttpException('No se pudo eliminar el registro. Puede estar protegido o ya no existir.', error.response!.status);
      throw new ServiceUnavailableException('No se pudo completar la eliminación. Vuelve a intentarlo.');
    }
  }

  async accessRequest(body: Record<string, unknown>) {
    if (this.config.get<string>('PUBLIC_ACCESS_REQUESTS_ENABLED') !== 'true' || this.config.get<string>('COMPANY_ID') !== this.config.get<string>('PLATFORM_ADMIN_COMPANY_ID')) throw new ServiceUnavailableException('Las solicitudes no están disponibles en este momento.');
    const input: Record<string,string> = {};
    for (const [key,max] of [['business_name',150],['contact_name',120],['email',254],['phone',40]] as const) {
      if (typeof body[key] !== 'string' || !(body[key] as string).trim() || (body[key] as string).length > max) throw new BadRequestException('Completa empresa, nombre, correo y teléfono.');
      input[key] = (body[key] as string).trim();
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) throw new BadRequestException('Revisa el correo.');
    if (/[\r\n#$=]/.test(input.business_name)) throw new BadRequestException('Escribe el nombre de la empresa en una sola línea y sin los símbolos #, $ o =.');
    try {Object.assign(input,accessRequestPhone(input.phone,body.phone_country));}
    catch {throw new BadRequestException('Revisa el número de teléfono y el país elegido.');}
    if(typeof body.plan!=='string'||!['trial','basic','standard','pro','business'].includes(body.plan))throw new BadRequestException('Elige un plan válido.');
    input.plan=body.plan;
    if(typeof body.password!=='string'||body.password.length<12||body.password.length>128)throw new BadRequestException('Elige una contraseña de entre 12 y 128 caracteres.');
    return this.request('POST','/v1/access-requests',{...input,password:body.password});
  }

  private reviewsEnabled() {
    if (this.config.get<string>('PUBLIC_ACCESS_REQUESTS_ENABLED') !== 'true' || this.config.get<string>('COMPANY_ID') !== this.config.get<string>('PLATFORM_ADMIN_COMPANY_ID')) throw new ServiceUnavailableException('Las reseñas no están disponibles en este momento.');
  }

  async reviews() {
    this.reviewsEnabled();
    return this.request('GET', '/v1/reviews');
  }

  async submitReview(body: Record<string, unknown>) {
    this.reviewsEnabled();
    const text = (key: string, max: number, required = true) => {
      const value = typeof body[key] === 'string' ? (body[key] as string).trim().replace(/\s+/g, ' ') : '';
      if ((required && !value) || value.length > max) throw new BadRequestException('Revisa nombre, país y comentario.');
      return value;
    };
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new BadRequestException('Elige de 1 a 5 estrellas.');
    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
    if (comment.length < 10 || comment.length > 500) throw new BadRequestException('Escribe un comentario de 10 a 500 caracteres.');
    return this.request('POST', '/v1/reviews', { name: text('name', 60), country: text('country', 60), business: text('business', 80, false), rating, comment });
  }

  async izipayNotification(body: Record<string,unknown>, browserResult = false) {
    if (this.config.get<string>('PUBLIC_ACCESS_REQUESTS_ENABLED') !== 'true' ||
        this.config.get<string>('COMPANY_ID') !== this.config.get<string>('PLATFORM_ADMIN_COMPANY_ID')) {
      throw new ServiceUnavailableException();
    }
    try {
      const baseURL = this.config.get<string>('PLATFORM_API_URL');
      return (await axios.post(browserResult ? '/v1/izipay/result' : '/v1/izipay/notification', body, {baseURL, timeout: 10000})).data;
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (status && [400,403,409].includes(status)) throw new HttpException('Invalid Izipay notification', status);
      throw new ServiceUnavailableException('Izipay notification temporarily unavailable');
    }
  }

  async accessRequests(user: AuthTokenPayload, id?: string, body?: Record<string,unknown>) {
    if (!this.isAdministrator(user)) throw new ForbiddenException('Platform administrator required');
    const token=this.config.get<string>('PLATFORM_ADMIN_TOKEN');
    if (!token || token.length<32) throw new ServiceUnavailableException('Platform administration is not configured');
    let data: Record<string,unknown> | undefined;
    if (id) {
      if (!/^[a-f0-9-]{36}$/i.test(id) || !['reject','activate','retry_notification'].includes(String(body?.action))) throw new BadRequestException('Solicitud o acción inválida.');
      data={ action: body!.action, actor:user.email, company_id:body!.target_company_id, rejection_reason:body!.rejection_reason };
    }
    try {
      return (await axios.request({ method:id?'POST':'GET', url:`${this.config.get<string>('PLATFORM_API_URL')}/v1/admin/access-requests${id?`/${id}`:''}`, headers:{Authorization:`Bearer ${token}`}, data, timeout:15000 })).data;
    } catch(error) {
      if (axios.isAxiosError(error) && [400,404,409].includes(error.response?.status || 0)) throw new HttpException('No se pudo completar la acción. Verifica el pago, la empresa preparada y que el correo no tenga un acceso previo.',error.response!.status);
      throw new ServiceUnavailableException('No se pudo consultar la plataforma. Vuelve a intentarlo.');
    }
  }

  async onModuleInit() {
    if (this.config.get<string>('PLATFORM_API_URL') && this.config.get<string>('PLATFORM_ADMIN_TOKEN')) {
      void this.loadPlans(true);
      setInterval(() => void this.loadPlans(true), 60000).unref();
    }
    if (!this.managed && !this.mongo) return;
    for (const key of ['COMPANY_ID', 'PLATFORM_API_URL', 'PLATFORM_SERVICE_TOKEN']) {
      if (!this.config.get<string>(key)) throw new Error(`${key} is required for platform integration`);
    }
    if (this.managed && !this.mongo) throw new Error('Managed agent requires MESSAGING_STORE=mongo');
    await this.company();
    if (this.managed) {
      this.timer = setInterval(() => void this.reconcile().catch(() => this.logger.warn('Contact sync pending; retrying next interval')), 60000);
      this.timer.unref();
      void this.reconcile().catch(() => this.logger.warn('Initial contact sync pending'));
    }
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  assertCompany(companyId: string) {
    if ((this.managed || this.mongo) && companyId !== this.config.get<string>('COMPANY_ID')) {
      throw new ForbiddenException('Company does not belong to this service');
    }
  }

  async request<T = any>(method: 'GET' | 'POST', path: string, data?: unknown): Promise<T> {
    const baseURL = this.config.get<string>('PLATFORM_API_URL');
    if (!baseURL) throw new Error('PLATFORM_API_URL is required');
    try {
      const response = await axios.request<T>({ method, baseURL, url: path, data, timeout: 10000,
        headers: { Authorization: `Bearer ${this.config.get<string>('PLATFORM_SERVICE_TOKEN')}`,
          'X-Company-Id': this.config.get<string>('COMPANY_ID') } });
      return response.data;
    } catch (error) {
      // Do not propagate Axios config: it contains internal service credentials.
      if (axios.isAxiosError(error) && error.response?.status === 403) throw new ForbiddenException('Company or product is disabled');
      throw new ServiceUnavailableException('Platform temporarily unavailable');
    }
  }

  async company() {
    const company = await this.request<{ id: string; products: string[] }>('GET', '/v1/company');
    if (company.id !== this.config.get<string>('COMPANY_ID') || !company.products.includes('agent')) throw new ForbiddenException('Agent is not enabled');
    return company;
  }

  async contact(companyId: string, externalId: string, phone: string, name?: string | null) {
    if (!this.managed) return;
    this.assertCompany(companyId);
    return this.request('POST', '/v1/contacts', { externalId, phone, name });
  }

  async reconcile() {
    if (!this.managed || this.syncing) return;
    this.syncing = true;
    try {
      await this.company();
      const companyId = this.config.get<string>('COMPANY_ID')!;
      const result = await this.db.query<{ id: string; whatsapp_number: string; name: string | null; version: string }>(
        `select l.id,l.whatsapp_number,l.name,o.version from platform.contact_outbox o join leads l on l.id::text=o.external_id
        where o.product='agent' and l.company_id=$1 order by l.id limit 100`, [companyId]);
      for (const lead of result.rows) {
        try {
          await this.contact(companyId, lead.id, lead.whatsapp_number, lead.name);
          await this.db.query("delete from platform.contact_outbox where product='agent' and external_id=$1 and version=$2", [lead.id, lead.version]);
        } catch { this.logger.warn('Contact publication pending; check contact identity and platform availability'); }
      }
      const page = await this.request<{ items: { id: string; version: string; phone?: string; name?: string; links?: { agent?: string } }[] }>('GET', '/v1/contact-inbox');
      for (const contact of page.items) {
        try {
          if (contact.phone) {
            if (contact.links?.agent) {
              await this.db.query(`update leads set whatsapp_number=$3,name=$4 where id=$1::uuid and company_id=$2
                and (whatsapp_number is distinct from $3 or name is distinct from $4)`, [contact.links.agent, companyId, contact.phone, contact.name || null]);
            } else {
              const result = await this.db.query<{ id: string }>(`insert into leads(company_id,whatsapp_number,name) values($1,$2,$3)
                on conflict(company_id,whatsapp_number) do update set name=excluded.name where leads.name is distinct from excluded.name returning id`, [companyId, contact.phone, contact.name || null]);
              const id = result.rows[0]?.id || (await this.db.query<{ id: string }>('select id from leads where company_id=$1 and whatsapp_number=$2', [companyId, contact.phone])).rows[0].id;
              await this.contact(companyId, id, contact.phone, contact.name);
            }
          }
          await this.request('POST', '/v1/contact-inbox/ack', { id: contact.id, version: contact.version });
        } catch { this.logger.warn('Contact import pending; check contact identity and platform availability'); }
      }
    } finally { this.syncing = false; }
  }
}
