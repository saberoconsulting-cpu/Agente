create table if not exists tiktok_oauth_states (
  state_hash text primary key,
  company_id text not null references companies(id),
  user_id uuid not null references admin_users(id),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tiktok_oauth_states_pending_idx on tiktok_oauth_states(expires_at) where used_at is null;

create table if not exists tiktok_marketing_connections (
  id uuid primary key default gen_random_uuid(),
  company_id text not null references companies(id),
  connected_by uuid not null references admin_users(id),
  encrypted_token text not null,
  advertiser_ids jsonb not null default '[]'::jsonb,
  selected_advertiser_ids jsonb not null default '[]'::jsonb,
  scopes jsonb not null default '[]'::jsonb,
  connected_at timestamptz not null default now(),
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint tiktok_advertisers_array check (jsonb_typeof(advertiser_ids)='array' and jsonb_typeof(selected_advertiser_ids)='array')
);
create unique index if not exists tiktok_marketing_active_company_idx on tiktok_marketing_connections(company_id) where revoked_at is null;
create index if not exists tiktok_marketing_company_idx on tiktok_marketing_connections(company_id,connected_at desc);
