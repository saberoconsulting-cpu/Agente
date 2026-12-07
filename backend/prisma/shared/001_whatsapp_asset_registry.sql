-- SHARED DATABASE ONLY. Applied by `npm run db:migrate:shared`, never by `prisma migrate` (which also runs on every tenant database).
-- Platform-level ledger of WhatsApp numbers. Lives in the shared database with NO foreign key to companies,
-- so deleting a company never deletes the record of its numbers. Holds no tokens, messages or contacts.
create table if not exists whatsapp_asset_registry (
  id uuid primary key default gen_random_uuid(),
  phone_number_id text not null,
  waba_id text not null,
  owner_company_id text,
  status text not null default 'active' check (status in ('active', 'released', 'orphaned')),
  display_phone_number text,
  verified_name text,
  signup_mode text,
  previous_company_ids text[] not null default '{}',
  claimed_at timestamptz,
  released_at timestamptz,
  orphaned_at timestamptz,
  retention_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists whatsapp_asset_registry_phone_unique on whatsapp_asset_registry (phone_number_id);
create index if not exists whatsapp_asset_registry_owner_idx on whatsapp_asset_registry (owner_company_id, status);
create index if not exists whatsapp_asset_registry_retention_idx on whatsapp_asset_registry (retention_until) where retention_until is not null;

-- Backfill the ledger from connections that already exist in the shared database.
insert into whatsapp_asset_registry (phone_number_id, waba_id, owner_company_id, status, display_phone_number, verified_name, claimed_at)
select distinct on (phone_number_id) phone_number_id, waba_id, company_id, 'active', display_phone_number, verified_name, connected_at
from whatsapp_connections
where revoked_at is null and status in ('pending', 'connected', 'disabled')
order by phone_number_id, updated_at desc
on conflict (phone_number_id) do nothing;
