create or replace function public.reject_market_sample_with_field_conflicts()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_source_snapshot jsonb;
  v_field_evidence jsonb;
begin
  if new.source_candidate_id is null or new.source_candidate_id = '' then
    raise exception 'Amostra sem candidato de pesquisa não é permitida.' using errcode = '23514';
  end if;

  select c.source_snapshot
    into v_source_snapshot
  from public.property_research_candidates c
  where c.id = new.source_candidate_id
    and c.organization_id = new.organization_id;

  if not found then
    raise exception 'Candidato de origem não encontrado para validar proveniência.' using errcode = '23503';
  end if;

  v_field_evidence := v_source_snapshot #> '{extracted,fieldEvidence}';
  if jsonb_typeof(v_field_evidence) = 'object' and exists (
    select 1
    from jsonb_each(v_field_evidence) as evidence(field_name, details)
    where evidence.details ->> 'status' = 'conflict'
  ) then
    raise exception 'Amostra bloqueada: existem conflitos entre a busca e a página individual que exigem resolução profissional.' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.reject_market_sample_with_field_conflicts() from public, anon, authenticated;

drop trigger if exists trg_market_sample_reject_field_conflicts on public.market_samples;
create trigger trg_market_sample_reject_field_conflicts
before insert or update on public.market_samples
for each row execute function public.reject_market_sample_with_field_conflicts();

comment on function public.reject_market_sample_with_field_conflicts() is 'Impede incorporar candidato com conflitos de proveniência por campo, mesmo por caminhos que não passam pelo cliente web.';
