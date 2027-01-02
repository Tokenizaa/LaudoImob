-- Keep application and database source-validity rules aligned for retrospective appraisals.
-- A superseded primary norm may be used only for a reference date inside its recorded validity period.

create or replace function public.enforce_methodology_primary_normative_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_normative_criterion_id text;
  v_reference_date date;
begin
  begin
    v_reference_date := left(coalesce(new.evaluation_snapshot #>> '{context,referenceDate}', ''), 10)::date;
  exception when others then
    v_reference_date := null;
  end;

  if v_reference_date is null then
    raise exception 'Decisão metodológica bloqueada: data-base válida é obrigatória para verificar a vigência das fontes normativas.';
  end if;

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
        or not (
          coalesce(source_ref.value ->> 'verificationStatus', '') = 'verified'
          or (
            coalesce(source_ref.value ->> 'verificationStatus', '') = 'superseded'
            and coalesce(source_ref.value ->> 'effectiveTo', '') <> ''
          )
        )
        or coalesce(source_ref.value ->> 'licenseStatus', '') <> 'cleared'
        or coalesce(source_ref.value ->> 'documentId', '') = ''
        or coalesce(source_ref.value ->> 'excerptId', '') = ''
        or coalesce(source_ref.value ->> 'edition', '') = ''
        or coalesce(source_ref.value ->> 'clauseOrItem', '') = ''
        or coalesce(source_ref.value ->> 'page', '') = ''
        or coalesce(source_ref.value ->> 'verifiedAt', '') = ''
        or (
          coalesce(source_ref.value ->> 'effectiveFrom', source_ref.value ->> 'publishedAt', '') <> ''
          and left(coalesce(source_ref.value ->> 'effectiveFrom', source_ref.value ->> 'publishedAt'), 10)::date > v_reference_date
        )
        or (
          coalesce(source_ref.value ->> 'effectiveTo', '') <> ''
          and left(source_ref.value ->> 'effectiveTo', 10)::date < v_reference_date
        )
    )
    and exists (
      select 1
      from pg_catalog.jsonb_array_elements(
        coalesce(new.evaluation_snapshot -> 'criteriaEvaluations', '[]'::jsonb)
      ) criterion_eval(value)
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
      from pg_catalog.jsonb_array_elements(
        coalesce(new.evaluation_snapshot -> 'criteria', '[]'::jsonb)
      ) snapshot_criterion(value)
      where snapshot_criterion.value ->> 'criterionId' = c.id
        and snapshot_criterion.value ->> 'version' = c.criterion_version
        and snapshot_criterion.value ->> 'methodId' = c.method_id
        and snapshot_criterion.value ->> 'kind' = 'normative'
        and snapshot_criterion.value ->> 'lifecycle' = 'approved'
        and snapshot_criterion.value -> 'sources' = c.source_references
    )
  limit 1;

  if v_normative_criterion_id is null then
    raise exception 'Decisão metodológica bloqueada: exige critério normativo aprovado, fonte primária técnica verificada, licenciada e vigente na data-base.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_methodology_primary_normative_source() from public, anon, authenticated;

comment on function public.enforce_methodology_primary_normative_source() is
  'Gate fail-closed com validade temporal: decisão profissional exige critério normativo aprovado, fonte primária técnica verificada/licenciada, proveniência e vigência compatível com a data-base; fontes superadas só servem para datas históricas dentro da vigência documentada.';
