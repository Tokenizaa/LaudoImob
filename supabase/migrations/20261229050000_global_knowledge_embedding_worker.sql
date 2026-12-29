-- Global, platform-native embedding worker lease.
-- The unembedded chunks are the durable work queue; this singleton lease prevents overlap.
create table if not exists public.knowledge_embedding_worker_state (
  id smallint primary key default 1 check (id = 1),
  lease_token uuid,
  lease_expires_at timestamptz,
  last_started_at timestamptz,
  last_finished_at timestamptz,
  last_error text,
  processed_chunks bigint not null default 0
);

insert into public.knowledge_embedding_worker_state (id)
values (1)
on conflict (id) do nothing;

alter table public.knowledge_embedding_worker_state enable row level security;
revoke all on public.knowledge_embedding_worker_state from anon, authenticated;
grant all on public.knowledge_embedding_worker_state to service_role;

create or replace function public.acquire_knowledge_embedding_worker_lease(
  p_token uuid,
  p_lease_seconds integer default 90
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  acquired boolean := false;
begin
  update public.knowledge_embedding_worker_state
  set lease_token = p_token,
      lease_expires_at = now() + make_interval(secs => greatest(30, least(p_lease_seconds, 300))),
      last_started_at = now(),
      last_error = null
  where id = 1
    and (lease_expires_at is null or lease_expires_at < now())
  returning true into acquired;
  return coalesce(acquired, false);
end;
$$;

create or replace function public.release_knowledge_embedding_worker_lease(
  p_token uuid,
  p_error text default null,
  p_processed integer default 0
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.knowledge_embedding_worker_state
  set lease_token = null,
      lease_expires_at = null,
      last_finished_at = now(),
      last_error = left(p_error, 2000),
      processed_chunks = processed_chunks + greatest(p_processed, 0)
  where id = 1 and lease_token = p_token;
end;
$$;

revoke all on function public.acquire_knowledge_embedding_worker_lease(uuid, integer) from public, anon, authenticated;
revoke all on function public.release_knowledge_embedding_worker_lease(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.acquire_knowledge_embedding_worker_lease(uuid, integer) to service_role;
grant execute on function public.release_knowledge_embedding_worker_lease(uuid, text, integer) to service_role;
