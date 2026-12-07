-- Shared (default) database only. One row per inbound WhatsApp message whose automatic reply has been started.
-- It makes "reply at most once" hold across workers, retries and redelivered webhooks. No message text is stored.
create table if not exists whatsapp_reply_claims (
  provider_message_id text primary key,
  company_id text not null,
  claimed_at timestamptz not null default now()
);
create index if not exists whatsapp_reply_claims_claimed_idx on whatsapp_reply_claims (claimed_at);
