create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id text not null,
  user_id uuid not null references admin_users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_company_idx on push_subscriptions(company_id);

create table if not exists push_notification_events (
  company_id text not null,
  conversation_id uuid not null,
  kind text not null,
  created_at timestamptz not null default now(),
  primary key (company_id, conversation_id, kind)
);
