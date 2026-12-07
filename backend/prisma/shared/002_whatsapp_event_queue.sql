-- SHARED DATABASE ONLY (see 001). Durable queue for Meta webhook events of every tenant.
-- One table and one poller serve thousands of companies; the tenant is resolved when the event is processed.
-- Processed rows keep only their key (payload is wiped) so a repeated delivery from Meta is recognised and dropped.
create table if not exists whatsapp_event_queue (
  id bigserial primary key,
  event_key text not null,
  field text not null,
  waba_id text,
  phone_number_id text,
  event_time bigint,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'dead')),
  attempts integer not null default 0,
  run_at timestamptz not null default now(),
  locked_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create unique index if not exists whatsapp_event_queue_key_unique on whatsapp_event_queue (event_key);
create index if not exists whatsapp_event_queue_ready_idx on whatsapp_event_queue (run_at, id) where status in ('pending', 'processing');
create index if not exists whatsapp_event_queue_finished_idx on whatsapp_event_queue (processed_at) where status in ('done', 'dead');

-- Webhooks and recovery look numbers up by phone number id and by WABA id.
create index if not exists whatsapp_asset_registry_waba_idx on whatsapp_asset_registry (waba_id) where status = 'active';
