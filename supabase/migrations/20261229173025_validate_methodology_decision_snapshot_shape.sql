create or replace function public.validate_methodology_decision_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_objective text;
begin
  if jsonb_typeof(new.evaluation_snapshot) is distinct from 'object' then
    raise exception 'Decisão metodológica bloqueada: snapshot deve ser um objeto estruturado.';
  end if;

  if new.evaluation_snapshot->>'methodId' is distinct from new.method_id
     or new.evaluation_snapshot->>'catalogVersion' is distinct from new.catalog_version
     or new.evaluation_snapshot->>'decisionStatus' is distinct from new.candidate_status
     or new.evaluation_snapshot->>'contextFingerprint' is distinct from new.context_fingerprint
     or length(btrim(new.context_fingerprint)) = 0 then
    raise exception 'Decisão metodológica bloqueada: snapshot, método, versão, estado e fingerprint não correspondem.';
  end if;

  select m.objective into v_objective
  from public.methodology_catalog_methods m
  where m.catalog_version = new.catalog_version
    and m.method_id = new.method_id;

  if not found or new.evaluation_snapshot->>'objective' is distinct from v_objective then
    raise exception 'Decisão metodológica bloqueada: objetivo do snapshot não corresponde ao catálogo publicado.';
  end if;

  if jsonb_typeof(new.evaluation_snapshot->'criteriaEvaluations') is distinct from 'array'
     or jsonb_array_length(new.evaluation_snapshot->'criteriaEvaluations') = 0 then
    raise exception 'Decisão metodológica bloqueada: avaliações de critérios aprovados são obrigatórias.';
  end if;

  if jsonb_typeof(new.evaluation_snapshot->'missingContext') is distinct from 'array'
     or jsonb_array_length(new.evaluation_snapshot->'missingContext') <> 0
     or jsonb_typeof(new.evaluation_snapshot->'missingEvidence') is distinct from 'array'
     or jsonb_array_length(new.evaluation_snapshot->'missingEvidence') <> 0
     or jsonb_typeof(new.evaluation_snapshot->'unknownEvidence') is distinct from 'array'
     or jsonb_array_length(new.evaluation_snapshot->'unknownEvidence') <> 0
     or jsonb_typeof(new.evaluation_snapshot->'unverifiedEvidence') is distinct from 'array'
     or jsonb_array_length(new.evaluation_snapshot->'unverifiedEvidence') <> 0
     or jsonb_typeof(new.evaluation_snapshot->'conflictingEvidence') is distinct from 'array'
     or jsonb_array_length(new.evaluation_snapshot->'conflictingEvidence') <> 0
     or jsonb_typeof(new.evaluation_snapshot->'pendingEvidence') is distinct from 'array'
     or jsonb_array_length(new.evaluation_snapshot->'pendingEvidence') <> 0
     or jsonb_typeof(new.evaluation_snapshot->'conflicts') is distinct from 'array'
     or jsonb_array_length(new.evaluation_snapshot->'conflicts') <> 0 then
    raise exception 'Decisão metodológica bloqueada: snapshot possui lacunas, conflitos ou evidências pendentes.';
  end if;

  return new;
end;
$$;

drop trigger if exists methodology_decisions_validate_snapshot on public.methodology_decisions;
create trigger methodology_decisions_validate_snapshot
before insert on public.methodology_decisions
for each row execute function public.validate_methodology_decision_snapshot();
