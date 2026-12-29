-- Keep the knowledge-library timestamp columns aligned with their own schema.
-- The generic set_updated_at() trigger writes updated_at, while these tables
-- intentionally use atualizado_em.

create or replace function public.set_knowledge_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists trg_knowledge_documents_updated_at on public.knowledge_documents;
create trigger trg_knowledge_documents_updated_at
before update on public.knowledge_documents
for each row execute function public.set_knowledge_updated_at();

drop trigger if exists trg_knowledge_sources_updated_at on public.knowledge_sources;
create trigger trg_knowledge_sources_updated_at
before update on public.knowledge_sources
for each row execute function public.set_knowledge_updated_at();

revoke all on function public.set_knowledge_updated_at() from public, anon, authenticated;
