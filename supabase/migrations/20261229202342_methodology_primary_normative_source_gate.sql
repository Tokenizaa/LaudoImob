create or replace function public.enforce_methodology_primary_normative_source()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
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
    and jsonb_typeof(c.source_references) = 'array'
    and jsonb_array_length(c.source_references) > 0
    and not exists (
      select 1
      from jsonb_array_elements(c.source_references) source_ref(value)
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
      from jsonb_array_elements(coalesce(new.evaluation_snapshot -> 'criteriaEvaluations', '[]'::jsonb)) criterion_eval(value)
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
          from jsonb_array_elements(c.source_references) source_ref(value)
          where not (
            coalesce(criterion_eval.value -> 'sourceIds', '[]'::jsonb)
            ? (source_ref.value ->> 'sourceId')
          )
        )
    )
  limit 1;

  if v_normative_criterion_id is null then
    raise exception 'Decisão metodológica bloqueada: é obrigatório haver critério normativo aprovado, fonte primária verificada, licença liberada e referência rastreável no snapshot.';
  end if;

  return new;
end;
$$;

drop trigger if exists methodology_decisions_require_primary_normative_source
  on public.methodology_decisions;

create trigger methodology_decisions_require_primary_normative_source
before insert on public.methodology_decisions
for each row execute function public.enforce_methodology_primary_normative_source();

comment on function public.enforce_methodology_primary_normative_source() is
  'Impede confirmação profissional sem ao menos um critério normativo aprovado sustentado por fonte primária licenciada e citada no snapshot.';
