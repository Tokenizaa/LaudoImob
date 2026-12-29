-- O aceite do responsável pelo produto autoriza a execução do catálogo.
-- A falta de uma fonte normativa primária não paralisa a análise metodológica:
-- fica registrada como ressalva e exige reconhecimento explícito do responsável técnico.
drop trigger if exists methodology_decisions_require_primary_normative_source
  on public.methodology_decisions;

create or replace function public.validate_methodology_decision_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_objective text;
begin
  if pg_catalog.jsonb_typeof(new.evaluation_snapshot) is distinct from 'object' then
    raise exception 'Decisão metodológica bloqueada: snapshot deve ser um objeto estruturado.';
  end if;

  if new.evaluation_snapshot->>'methodId' is distinct from new.method_id
     or new.evaluation_snapshot->>'catalogVersion' is distinct from new.catalog_version
     or new.evaluation_snapshot->>'decisionStatus' is distinct from new.candidate_status
     or new.evaluation_snapshot->>'contextFingerprint' is distinct from new.context_fingerprint
     or pg_catalog.length(pg_catalog.btrim(new.context_fingerprint)) = 0 then
    raise exception 'Decisão metodológica bloqueada: snapshot, método, versão, estado e fingerprint não correspondem.';
  end if;

  if pg_catalog.jsonb_typeof(new.evaluation_snapshot->'context') is distinct from 'object'
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'evidence') is distinct from 'array'
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'criteria') is distinct from 'array'
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'criteriaEvaluations') is distinct from 'array' then
    raise exception 'Decisão metodológica bloqueada: snapshot integral de contexto, evidências, critérios e avaliações é obrigatório.';
  end if;

  if coalesce((new.evaluation_snapshot->>'normativeBasisAcknowledged')::boolean, false) is not true then
    raise exception 'Decisão metodológica bloqueada: reconhecimento da ressalva normativa pelo responsável técnico é obrigatório.';
  end if;

  select m.objective into v_objective
  from public.methodology_catalog_methods m
  where m.catalog_version = new.catalog_version
    and m.method_id = new.method_id;

  if not found or new.evaluation_snapshot->>'objective' is distinct from v_objective then
    raise exception 'Decisão metodológica bloqueada: objetivo do snapshot não corresponde ao catálogo publicado.';
  end if;

  if pg_catalog.jsonb_typeof(new.evaluation_snapshot->'missingContext') is distinct from 'array'
     or pg_catalog.jsonb_array_length(new.evaluation_snapshot->'missingContext') <> 0
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'missingEvidence') is distinct from 'array'
     or pg_catalog.jsonb_array_length(new.evaluation_snapshot->'missingEvidence') <> 0
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'unknownEvidence') is distinct from 'array'
     or pg_catalog.jsonb_array_length(new.evaluation_snapshot->'unknownEvidence') <> 0
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'unverifiedEvidence') is distinct from 'array'
     or pg_catalog.jsonb_array_length(new.evaluation_snapshot->'unverifiedEvidence') <> 0
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'conflictingEvidence') is distinct from 'array'
     or pg_catalog.jsonb_array_length(new.evaluation_snapshot->'conflictingEvidence') <> 0
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'pendingEvidence') is distinct from 'array'
     or pg_catalog.jsonb_array_length(new.evaluation_snapshot->'pendingEvidence') <> 0
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'conflicts') is distinct from 'array'
     or pg_catalog.jsonb_array_length(new.evaluation_snapshot->'conflicts') <> 0 then
    raise exception 'Decisão metodológica bloqueada: snapshot possui lacunas, conflitos ou critérios com fonte pendente.';
  end if;

  if new.candidate_status = 'eligible_with_conditions' and not new.conditions_reviewed then
    raise exception 'Decisão metodológica bloqueada: as condições precisam ser revisadas pelo responsável técnico.';
  end if;

  return new;
end;
$$;

drop policy if exists methodology_decisions_insert_org on public.methodology_decisions;
create policy methodology_decisions_insert_org
on public.methodology_decisions
for insert to authenticated
with check (
  public.has_org_permission(organization_id, 'valuation.execute')
  and confirmed_by = (select auth.uid())
  and exists (
    select 1 from public.jobs j
    where j.id = job_id and j.organization_id = methodology_decisions.organization_id
  )
  and exists (
    select 1 from public.methodology_catalog_versions v
    where v.version = catalog_version and v.status = 'published'
  )
  and (
    professional_id is null
    or exists (
      select 1 from public.professionals p
      where p.id = professional_id
        and p.organization_id = methodology_decisions.organization_id
        and p.registration_number = professional_registration
        and p.name = professional_name
        and p.deleted_at is null
    )
  )
  and evaluation_snapshot->>'methodId' = method_id
  and evaluation_snapshot->>'catalogVersion' = catalog_version
  and evaluation_snapshot->>'decisionStatus' = candidate_status
  and evaluation_snapshot->>'contextFingerprint' = context_fingerprint
  and evaluation_snapshot->>'normativeBasisAcknowledged' = 'true'
  and pg_catalog.jsonb_typeof(evaluation_snapshot->'context') = 'object'
  and pg_catalog.jsonb_typeof(evaluation_snapshot->'evidence') = 'array'
  and pg_catalog.jsonb_typeof(evaluation_snapshot->'criteria') = 'array'
  and pg_catalog.jsonb_typeof(evaluation_snapshot->'criteriaEvaluations') = 'array'
  and coalesce(pg_catalog.jsonb_array_length(evaluation_snapshot->'missingContext'), 0) = 0
  and coalesce(pg_catalog.jsonb_array_length(evaluation_snapshot->'missingEvidence'), 0) = 0
  and coalesce(pg_catalog.jsonb_array_length(evaluation_snapshot->'unknownEvidence'), 0) = 0
  and coalesce(pg_catalog.jsonb_array_length(evaluation_snapshot->'unverifiedEvidence'), 0) = 0
  and coalesce(pg_catalog.jsonb_array_length(evaluation_snapshot->'conflictingEvidence'), 0) = 0
  and coalesce(pg_catalog.jsonb_array_length(evaluation_snapshot->'pendingEvidence'), 0) = 0
  and coalesce(pg_catalog.jsonb_array_length(evaluation_snapshot->'conflicts'), 0) = 0
  and (candidate_status <> 'eligible_with_conditions' or conditions_reviewed)
);

revoke all on function public.enforce_methodology_primary_normative_source() from public, anon, authenticated;
comment on function public.enforce_methodology_primary_normative_source() is
  'Validador legado preservado para auditoria; não é acionado no fluxo de decisão. A ressalva normativa é reconhecida pelo responsável técnico e registrada no snapshot.';
