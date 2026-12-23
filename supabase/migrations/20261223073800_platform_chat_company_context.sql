alter table public.platform_conversations
  add column if not exists context_organization_id text
  references public.organizations(id) on delete set null;
create index if not exists platform_conversations_context_org_idx
  on public.platform_conversations (context_organization_id, updated_at desc)
  where context_organization_id is not null;
