import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';

export type QueuedEvent = {
  id: string;
  event_key: string;
  field: string;
  waba_id: string | null;
  phone_number_id: string | null;
  event_time: string | null;
  payload: Record<string, any>;
  attempts: number;
};

export type NewEvent = Pick<QueuedEvent, 'event_key' | 'field' | 'payload'> & { waba_id?: string | null; phone_number_id?: string | null; event_time?: number | null };

const MAX_ATTEMPTS = 6;
const LEASE_MINUTES = 5;
/** Delay before attempt n+1, in seconds: 10 s, 30 s, 2 min, 10 min, 1 h. */
const BACKOFF = [10, 30, 120, 600, 3600];

/**
 * Durable queue in the shared database. Many workers can poll it at once (FOR UPDATE SKIP LOCKED); an unfinished lease
 * expires, so a crashed worker never loses an event. event_key is unique, which makes delivery idempotent.
 */
@Injectable()
export class WhatsappEventQueue {
  constructor(private readonly db: DatabaseService) {}

  /** Inserts a batch in one statement. Events already known (retries from Meta) are ignored. Returns how many were new. */
  async enqueue(events: NewEvent[]): Promise<number> {
    if (!events.length) return 0;
    const params: unknown[] = [];
    const rows = events.map(event => {
      const base = params.length;
      params.push(event.event_key, event.field, event.waba_id ?? null, event.phone_number_id ?? null, event.event_time ?? null, JSON.stringify(event.payload));
      return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6}::jsonb)`;
    });
    const result = await this.db.sharedQuery(
      `insert into whatsapp_event_queue (event_key, field, waba_id, phone_number_id, event_time, payload)
       values ${rows.join(',')} on conflict (event_key) do nothing`, params);
    return result.rowCount ?? 0;
  }

  async claim(limit: number, audioOnly?: boolean): Promise<QueuedEvent[]> {
    const result = await this.db.sharedQuery<QueuedEvent>(
      `with next as (
         select id from whatsapp_event_queue candidate
         where ((status = 'pending' and run_at <= now()) or (status = 'processing' and locked_until < now()))
           and ($3::boolean is null or (coalesce(payload #>> '{value,messages,0,type}', '')='audio')=$3)
           and not exists (
             select 1 from whatsapp_event_queue earlier
             where candidate.field='messages' and earlier.field='messages'
               and earlier.status in ('pending','processing') and earlier.id<candidate.id
               and earlier.phone_number_id=candidate.phone_number_id
               and (candidate.payload #>> '{value,messages,0,type}'='audio' or earlier.payload #>> '{value,messages,0,type}'='audio')
               and earlier.payload #>> '{value,messages,0,from}' = candidate.payload #>> '{value,messages,0,from}'
           )
         order by run_at, id limit $1 for update skip locked)
       update whatsapp_event_queue q set status = 'processing', attempts = q.attempts + 1,
         locked_until = now() + make_interval(mins => $2)
       from next where q.id = next.id
       returning q.id::text, q.event_key, q.field, q.waba_id, q.phone_number_id, q.event_time::text, q.payload, q.attempts`,
      [Math.min(Math.max(limit, 1), 200), LEASE_MINUTES, audioOnly ?? null]);
    return result.rows;
  }

  /** Done: the payload (message text, contacts) is wiped; only the key stays to recognise repeated deliveries. */
  async complete(id: string) {
    await this.db.sharedQuery(`update whatsapp_event_queue set status = 'done', payload = '{}'::jsonb, locked_until = null, processed_at = now(), last_error = null where id = $1::bigint`, [id]);
  }

  async fail(id: string, attempts: number, error: string) {
    const dead = attempts >= MAX_ATTEMPTS;
    const delay = BACKOFF[Math.min(attempts - 1, BACKOFF.length - 1)];
    await this.db.sharedQuery(
      `update whatsapp_event_queue set status = $2, locked_until = null, last_error = $3,
         run_at = now() + make_interval(secs => $4), processed_at = case when $2 = 'dead' then now() else null end,
         payload = case when $2 = 'dead' then '{}'::jsonb else payload end
       where id = $1::bigint`, [id, dead ? 'dead' : 'pending', error.slice(0, 500), delay]);
  }

  /** Retention: finished rows older than a few days are removed. Returns the number removed. */
  async purge(doneDays = 3, deadDays = 14) {
    const result = await this.db.sharedQuery(
      `delete from whatsapp_event_queue where (status = 'done' and processed_at < now() - make_interval(days => $1))
         or (status = 'dead' and processed_at < now() - make_interval(days => $2))`, [doneDays, deadDays]);
    return result.rowCount ?? 0;
  }
}
