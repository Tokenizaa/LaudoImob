-- LaudoImob: business project hierarchy and isolated Super Admin conversations.
-- Existing business records are intentionally left with project_id NULL: no project
-- can be inferred safely from the current schema.
create table if not exists public.business_projects (
  id text primary key default ('bpr_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 180),
  code text,
  description text,
  status text not null default 'active'
    check (status in ('planning','active','on_hold','completed','cancelled','archived')),
  start_date date,
  target_date date,
  owner_uid uuid references auth.users(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);

create index if not exists business_projects_org_updated_idx
  on public.business_projects (organization_id, updated_at desc);
create index if not exists business_projects_status_idx
  on public.business_projects (status, updated_at desc);

create unique index if not exists clients_id_organization_unique
  on public.clients (id, organization_id);

create table if not exists public.business_project_clients (
  organization_id text not null references public.organizations(id) on delete cascade,
  project_id text not null,
  client_id text not null,
  relationship text not null default 'cliente',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (project_id, client_id),
  constraint business_project_clients_project_org_fk
    foreign key (project_id, organization_id)
    references public.business_projects(id, organization_id) on delete cascade,
  constraint business_project_clients_client_org_fk
    foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete cascade
);

create index if not exists business_project_clients_client_idx
  on public.business_project_clients (client_id, organization_id);

-- Optional project context on existing operational roots. NULL preserves legacy records.
alter table public.jobs add column if not exists project_id text;
alter table public.properties add column if not exists project_id text;
alter table public.documents add column if not exists project_id text;
alter table public.property_evidence add column if not exists project_id text;
alter table public.property_history_events add column if not exists project_id text;
alter table public.reports add column if not exists project_id text;

do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('jobs', 'jobs_business_project_org_fk'),
      ('properties', 'properties_business_project_org_fk'),
      ('documents', 'documents_business_project_org_fk'),
      ('property_evidence', 'property_evidence_business_project_org_fk'),
      ('property_history_events', 'property_history_events_business_project_org_fk'),
      ('reports', 'reports_business_project_org_fk')
    ) as t(table_name, constraint_name)
  loop
    if not exists (
      select 1 from pg_constraint
      where conname = item.constraint_name
        and conrelid = format('public.%I', item.table_name)::regclass
    ) then
      execute format(
        'alter table public.%I add constraint %I foreign key (project_id, organization_id) references public.business_projects(id, organization_id)',
        item.table_name,
        item.constraint_name
      );
    end if;
  end loop;
end $$;

create index if not exists jobs_project_idx on public.jobs (project_id) where project_id is not null;
create index if not exists properties_project_idx on public.properties (project_id) where project_id is not null;
create index if not exists documents_project_idx on public.documents (project_id) where project_id is not null;
create index if not exists property_evidence_project_idx on public.property_evidence (project_id) where project_id is not null;
create index if not exists property_history_project_idx on public.property_history_events (project_id) where project_id is not null;
create index if not exists reports_project_idx on public.reports (project_id) where project_id is not null;

-- Platform conversations are separate from organization conversations. Each Super Admin
-- owns their own history; there is no synthetic organization_id and no cross-tenant leakage.
create table if not exists public.platform_conversations (
  id text primary key default ('pcv_' || replace(gen_random_uuid()::text, '-', '')),
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Nova conversa',
  last_message_preview text,
  last_message_at timestamptz,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists platform_conversations_owner_updated_idx
  on public.platform_conversations (created_by, updated_at desc);

create table if not exists public.platform_messages (
  id text primary key default ('pmsg_' || replace(gen_random_uuid()::text, '-', '')),
  conversation_id text not null references public.platform_conversations(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  sender_type text not null check (sender_type in ('human','assistant','system')),
  sender_name text not null,
  content text not null check (char_length(content) <= 20000),
  model_version text,
  status text not null default 'sent' check (status in ('sent','error')),
  created_at timestamptz not null default now()
);

create index if not exists platform_messages_conversation_created_idx
  on public.platform_messages (conversation_id, created_at asc);

alter table public.business_projects enable row level security;
alter table public.business_project_clients enable row level security;
alter table public.platform_conversations enable row level security;
alter table public.platform_messages enable row level security;

grant select, insert, update, delete on public.business_projects to authenticated;
grant select, insert, update, delete on public.business_project_clients to authenticated;
grant select, insert, update, delete on public.platform_conversations to authenticated;
grant select, insert, update, delete on public.platform_messages to authenticated;

drop policy if exists business_projects_select on public.business_projects;
create policy business_projects_select on public.business_projects
for select to authenticated
using (
  (select public.is_superadmin())
  or (select public.is_active_org_member(organization_id))
);

drop policy if exists business_projects_insert on public.business_projects;
create policy business_projects_insert on public.business_projects
for insert to authenticated
with check (
  (select public.is_superadmin())
  or (select public.has_org_role(organization_id, array['owner','admin','gestor']::text[]))
);

drop policy if exists business_projects_update on public.business_projects;
create policy business_projects_update on public.business_projects
for update to authenticated
using (
  (select public.is_superadmin())
  or (select public.has_org_role(organization_id, array['owner','admin','gestor']::text[]))
)
with check (
  (select public.is_superadmin())
  or (select public.has_org_role(organization_id, array['owner','admin','gestor']::text[]))
);

drop policy if exists business_projects_delete on public.business_projects;
create policy business_projects_delete on public.business_projects
for delete to authenticated
using (
  (select public.is_superadmin())
  or (select public.has_org_role(organization_id, array['owner','admin']::text[]))
);

drop policy if exists business_project_clients_select on public.business_project_clients;
create policy business_project_clients_select on public.business_project_clients
for select to authenticated
using (
  (select public.is_superadmin())
  or (select public.is_active_org_member(organization_id))
);

drop policy if exists business_project_clients_insert on public.business_project_clients;
create policy business_project_clients_insert on public.business_project_clients
for insert to authenticated
with check (
  (select public.is_superadmin())
  or (select public.has_org_role(organization_id, array['owner','admin','gestor']::text[]))
);

drop policy if exists business_project_clients_delete on public.business_project_clients;
create policy business_project_clients_delete on public.business_project_clients
for delete to authenticated
using (
  (select public.is_superadmin())
  or (select public.has_org_role(organization_id, array['owner','admin','gestor']::text[]))
);

drop policy if exists platform_conversations_owner_all on public.platform_conversations;
create policy platform_conversations_owner_all on public.platform_conversations
for all to authenticated
using ((select public.is_superadmin()) and created_by = (select auth.uid()))
with check ((select public.is_superadmin()) and created_by = (select auth.uid()));

drop policy if exists platform_messages_owner_all on public.platform_messages;
create policy platform_messages_owner_all on public.platform_messages
for all to authenticated
using (
  (select public.is_superadmin())
  and created_by = (select auth.uid())
  and exists (
    select 1 from public.platform_conversations c
    where c.id = conversation_id and c.created_by = (select auth.uid())
  )
)
with check (
  (select public.is_superadmin())
  and created_by = (select auth.uid())
  and exists (
    select 1 from public.platform_conversations c
    where c.id = conversation_id and c.created_by = (select auth.uid())
  )
);
