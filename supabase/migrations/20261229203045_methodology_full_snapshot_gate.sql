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
     or length(btrim(new.context_fingerprint)) = 0 then
    raise exception 'Decisão metodológica bloqueada: snapshot, método, versão, estado e fingerprint não correspondem.';
  end if;

  if pg_catalog.jsonb_typeof(new.evaluation_snapshot->'context') is distinct from 'object'
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'evidence') is distinct from 'array'
     or pg_catalog.jsonb_typeof(new.evaluation_snapshot->'criteria') is distinct from 'array' then
    raise exception 'Decisão metodológica bloqueada: snapshot integral de contexto, evidências e critérios é obrigatório.';
  end if;

  select m.objective into v_objective
  from public.methodology_catalog_methods m
  where m.catalog_version = new.catalog_version
    and m.method_id = new.method_id;

  if not found or new.evaluation_snapshot->>'objective' is distinct from v_objective then
    raise exception 'Decisão metodológica bloqueada: objetivo do snapshot não corresponde ao catálogo publicado.';
  end if;

  if pg_catalog.jsonb_typeof(new.evaluation_snapshot->'criteriaEvaluations') is distinct from 'array'
     or pg_catalog.jsonb_array_length(new.evaluation_snapshot->'criteriaEvaluations') = 0 then
    raise exception 'Decisão metodológica bloqueada: avaliações de critérios aprovados são obrigatórias.';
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
    raise exception 'Decisão metodológica bloqueada: snapshot possui lacunas, conflitos ou evidências pendentes.';
  end if;

  return new;
end;
$$;

create or replace function public.enforce_methodology_primary_normative_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_normative_criterion_id text;
begin
  select c.id
    into v_normative_criterion_id
  from public.methodology_catalog_criteria c
  where c.catalog_version = new.catalog_version
    and c.method_id = new.method_id
    and c.lifecycle = 'approved'
    and c.criterion ->> 'kind' = 'normative'
    and pg_catalog.jsonb_typeof(c.source_references) = 'array'
    and pg_catalog.jsonb_array_length(c.source_references) > 0
    and not exists (
      select 1
      from pg_catalog.jsonb_array_elements(c.source_references) source_ref(value)
      where coalesce(source_ref.value ->> 'authority', '') <> 'primary_normative'
        or coalesce(source_ref.value ->> 'verificationStatus', '') <> 'verified'
        or coalesce(source_ref.value ->> 'licenseStatus', '') <> 'cleared'
        or coalesce(source_ref.value ->> 'documentId', '') = ''
        or coalesce(source_ref.value ->> 'excerptId', '') = ''
        or coalesce(source_ref.value ->> 'edition', '') = ''
        or coalesce(source_ref.value ->> 'clauseOrItem', '') = ''
        or coalesce(source_ref.value ->> 'page', '') = ''
        or coalesce(source_ref.value ->> 'verifiedAt', '') = ''
    )
    and exists (
      select 1
      from pg_catalog.jsonb_array_elements(coalesce(new.evaluation_snapshot -> 'criteriaEvaluations', '[]'::jsonb)) criterion_eval(value)
      where criterion_eval.value ->> 'criterionId' = c.id
        and (
          criterion_eval.value ->> 'status' = 'satisfied'
          or (
            new.candidate_status = 'eligible_with_conditions'
            and new.conditions_reviewed
            and c.severity = 'condition'
            and criterion_eval.value ->> 'status' = 'not_satisfied'
          )
        )
        and not exists (
          select 1
          from pg_catalog.jsonb_array_elements(c.source_references) source_ref(value)
          where not (
            coalesce(criterion_eval.value -> 'sourceIds', '[]'::jsonb)
            ? (source_ref.value ->> 'sourceId')
          )
        )
    )
    and exists (
      select 1
      from pg_catalog.jsonb_array_elements(coalesce(new.evaluation_snapshot -> 'criteria', '[]'::jsonb)) snapshot_criterion(value)
      where snapshot_criterion.value ->> 'criterionId' = c.id
        and snapshot_criterion.value ->> 'version' = c.criterion_version
        and snapshot_criterion.value ->> 'methodId' = c.method_id
        and snapshot_criterion.value ->> 'kind' = 'normative'
        and snapshot_criterion.value ->> 'lifecycle' = 'approved'
        and snapshot_criterion.value -> 'sources' = c.source_references
    )
  limit 1;

  if v_normative_criterion_id is null then
    raise exception 'Decisão metodológica bloqueada: é obrigatório haver critério normativo aprovado, fonte primária verificada, licença liberada e referência rastreável no snapshot.';
  end if;

  return new;
end;
$$;
