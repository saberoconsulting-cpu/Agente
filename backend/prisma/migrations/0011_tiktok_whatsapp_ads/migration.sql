create table if not exists tiktok_whatsapp_ads (
  id uuid primary key default gen_random_uuid(),
  company_id text not null references companies(id),
  request_id uuid not null,
  payload_hash text not null,
  advertiser_id text not null,
  phone_number_id text not null,
  campaign_id text,
  adgroup_id text,
  ad_id text,
  status text not null default 'creating',
  created_by uuid not null references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(company_id,request_id),
  constraint tiktok_whatsapp_ads_status check (status in ('creating','draft','active','failed','uncertain'))
);
create index if not exists tiktok_whatsapp_ads_company_idx on tiktok_whatsapp_ads(company_id,created_at desc);
