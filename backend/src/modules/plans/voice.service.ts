import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { VisionService } from '../ai-providers/vision.service';
import { DatabaseService } from '../database/database.service';
import { PlatformService } from '../platform/platform.service';
import { MessageStore } from '../platform/message-store.service';
import type { AuthTokenPayload } from '../auth/token';

const maxBytes = 16 * 1024 * 1024;

@Injectable()
export class VoiceService {
  constructor(private db: DatabaseService, private config: ConfigService, private vision: VisionService,
    private platform: PlatformService, private messages: MessageStore) {}

  private get token() { return this.config.get<string>('VOICE_TOKEN') || ''; }
  private get url() { return this.config.get<string>('VOICE_URL'); }

  private async rules(company: string) {
    this.platform.assertCompany(company);
    const { plan: assigned, period } = await this.vision.planPeriod(company);
    // The protected platform account is not enrolled in commercial checkout.
    const plan = assigned === 'none' && company === this.config.get<string>('PLATFORM_ADMIN_COMPANY_ID')
      ? 'unlimited' : assigned;
    const row = await this.platform.audioPlan(plan);
    const ready = !!this.url && this.token.length >= 32;
    return { plan, period, enabled: ready && row?.audio_enabled === true,
      manual: ready && row?.audio_manual === true, limit: Number(row?.audio_count ?? 0),
      minutes: Number(row?.audio_minutes ?? 0), seconds: Number(row?.audio_seconds || 300) };
  }

  async usage(company: string) {
    const policy = await this.rules(company);
    const { rows } = await this.db.sharedQuery(
      `select count(*)::int as used, coalesce(sum(duration_ms),0)::float8 as ms
       from voice_jobs where company_id=$1 and period=$2 and state='done'`, [company, policy.period]);
    const { used, ms } = rows[0];
    const percent = Math.min(100, Math.floor(Math.max(policy.limit ? used / policy.limit : 1,
      policy.minutes ? ms / (60000 * policy.minutes) : 0) * 100));
    const renew = policy.period === 'trial' ? null : new Date(policy.period + '-01T00:00:00Z');
    if (renew) renew.setUTCMonth(renew.getUTCMonth() + 1);
    return { ...policy, used, ms, percent, renew: renew?.toISOString() ?? null };
  }

  private async request(operation: 'decode' | 'encode' | 'transcribe' | 'metrics', data?: Buffer) {
    if (!this.url || this.token.length < 32 || (data && (!data.length || data.length > maxBytes)))
      throw new BadRequestException('Audio no disponible o demasiado grande.');
    const options = {
      url: this.url + '/' + operation, method: data ? 'POST' : 'GET', data, proxy: false as const,
      headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/octet-stream' },
      timeout: operation === 'transcribe' ? 95000 : operation === 'metrics' ? 3000 : 30000,
      maxRedirects: 0, maxContentLength: maxBytes, maxBodyLength: maxBytes,
      responseType: operation === 'encode' || operation === 'decode' ? 'arraybuffer' as const : 'json' as const,
    };
    for (let i = 0; ; i++) {
      try { return (await axios.request(options)).data; }
      catch (error) {
        const status = axios.isAxiosError(error) ? error.response?.status : 0;
        if (status === 429 && !i) { await new Promise(resolve => setTimeout(resolve, 600)); continue; }
        if (status === 422 || status === 415 || status === 413)
          throw new BadRequestException('Formato o duración de audio no admitidos.');
        throw new ServiceUnavailableException('El servicio de audio no está disponible.');
      }
    }
  }

  async allowManual(company: string) {
    if (!(await this.rules(company)).manual) throw new ForbiddenException('Envío de audio desactivado.');
  }

  async encode(company: string, buffer: Buffer) {
    await this.allowManual(company);
    const ogg = await this.request('encode', buffer);
    if (!Buffer.isBuffer(ogg) || ogg.toString('ascii',0,4) !== 'OggS') throw new BadRequestException('Grabación inválida.');
    return ogg;
  }

  private active = 0;

  async transcribe(company: string, id: string, direction: 'inbound' | 'outbound', load: () => Promise<Buffer>) {
    // Bound media downloads and PCM buffers in this worker independently of text traffic.
    if (this.active >= 4) {
      const { plan, period } = await this.rules(company);
      await this.db.sharedQuery(`insert into voice_jobs(company_id,message_id,period,plan,direction,state)
        values($1,$2,$3,$4,$5,'error') on conflict do nothing`, [company,id,period,plan,direction]);
      return '';
    }
    this.active++;
    try { return await this.processAudio(company,id,direction,load); }
    finally { this.active--; }
  }

  private async processAudio(company: string, id: string, direction: 'inbound' | 'outbound', load: () => Promise<Buffer>) {
    const start = Date.now();
    const policy = await this.usage(company);
    const keys = [company, id, policy.period, policy.plan, direction];
    let duration = 0;
    const skip = async (state: string) => {
      await this.db.sharedQuery(`insert into voice_jobs(company_id,message_id,period,plan,direction,duration_ms,state,elapsed_ms)
        values($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing`, [...keys,duration,state,Date.now()-start]);
      return '';
    };
    if (!policy.enabled || policy.percent >= 100) return skip(policy.enabled ? 'limit' : 'disabled');
    let reserved = false;
    let text = '';
    try {
      const pcm = await this.request('decode', await load());
      if (!Buffer.isBuffer(pcm) || pcm.length === 0) throw Error();
      duration = Math.ceil(pcm.length / 32);
      if (duration > policy.seconds * 1000) return skip('too_long');
      const { rows } = await this.db.sharedQuery('select reserve_voice($1,$2,$3,$4,$5,$6,$7,$8) as state',
        [...keys,duration,policy.limit,policy.minutes]);
      if (rows[0].state !== 'processing') return '';
      reserved = true;
      const result = await this.request('transcribe', pcm);
      const transcript = typeof result?.text === 'string' ? result.text.trim().slice(0,8000) : '';
      if (transcript && await this.messages.amend(company, id, transcript)) text = transcript;
    } catch {
      if (!reserved) return skip('error');
    } finally {
      if (reserved) await this.db.sharedQuery(`update voice_jobs set state=$3,elapsed_ms=$4
        where company_id=$1 and message_id=$2 and state='processing'`,
        [company,id,text ? 'done' : 'error',Date.now()-start]);
    }
    return text;
  }

  async metrics(user: AuthTokenPayload) {
    if (!this.platform.isAdministrator(user)) throw new ForbiddenException();
    const hourly = Number(this.config.get('VOICE_USD_HOUR'));
    const [jobs, queue, runtime] = await Promise.all([
      this.db.sharedQuery(`select plan,company_id,count(*) filter(where state='done')::int as total,
        round(coalesce(sum(duration_ms) filter(where state='done'),0)/60000.0,2) as minutes,
        round(avg(elapsed_ms) filter(where state='done')) as avg_ms,
        count(*) filter(where state in ('error','expired'))::int as errors,
        sum(elapsed_ms) filter(where state in ('done','error','expired')) as elapsed
        from voice_jobs where created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC'
        group by grouping sets ((plan,company_id),(plan)) order by plan,company_id`),
      this.db.sharedQuery(`select count(*)::int as pending from whatsapp_event_queue
        where status='pending' and payload #>> '{value,messages,0,type}'='audio'`),
      this.request('metrics').catch(() => null),
    ]);
    return {runtime, pending: queue.rows[0].pending, rows: jobs.rows.map(row => ({
      ...row, cost: hourly > 0 ? Number(row.elapsed || 0) * hourly / 3600000 : null,
    }))};
  }
}
