-- No audio or transcripts in shared storage.
create table if not exists voice_jobs (
 company_id text not null, message_id text not null, period text not null, plan text not null,
 direction text not null, state text not null, duration_ms integer not null default 0,
 elapsed_ms integer, created_at timestamptz not null default now(),
 primary key(company_id,message_id)
);
create index if not exists voice_period on voice_jobs(company_id,period,state);
create index if not exists whatsapp_contact_fifo on whatsapp_event_queue
 (phone_number_id,(payload #>> '{value,messages,0,from}'),id)
 where status in ('pending','processing') and field='messages';

create or replace function reserve_voice(tenant text, msg text, bucket text, tier text, side text,
 duration integer, max_count integer, max_minutes integer) returns text language plpgsql as $$
declare used_count bigint; used_ms bigint; result text;
begin
 perform pg_advisory_xact_lock(hashtextextended('voice:'||tenant,0));
 update voice_jobs set state='expired' where company_id=tenant and state='processing'
   and created_at < now()-interval '3 minutes';
 if exists(select 1 from voice_jobs where company_id=tenant and message_id=msg) then return 'duplicate'; end if;
 select count(*),coalesce(sum(duration_ms),0) into used_count,used_ms from voice_jobs
   where company_id=tenant and period=bucket and state in ('done','processing');
 result := case when used_count>=max_count or (max_minutes>0 and used_ms+duration>max_minutes::bigint*60000)
   then 'limit' else 'processing' end;
 insert into voice_jobs(company_id,message_id,period,plan,direction,state,duration_ms)
 values(tenant,msg,bucket,tier,side,result,duration);
 return result;
end $$;
