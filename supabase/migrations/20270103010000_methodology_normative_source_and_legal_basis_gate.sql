-- Reestablish a fail-closed normative source gate for professional methodology decisions.
-- Legal criteria may be evaluated independently or combined with technical criteria,
-- but cannot replace the primary technical normative basis required by valuation methods.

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
    raise exception 'Decisão metodológica bloqueada: exige critério normativo aprovado, fonte primária técnica verificada, licença liberada e proveniência rastreável na Biblioteca.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_methodology_primary_normative_source() from public, anon, authenticated;

drop trigger if exists methodology_decisions_require_primary_normative_source
  on public.methodology_decisions;

create trigger methodology_decisions_require_primary_normative_source
before insert on public.methodology_decisions
for each row execute function public.enforce_methodology_primary_normative_source();

comment on function public.enforce_methodology_primary_normative_source() is
  'Gate fail-closed: impede decisão profissional sem critério normativo aprovado e fonte primária técnica verificada, licenciada e citada no snapshot. Reconhecimento de ressalva não substitui fonte normativa.';

insert into public.methodology_catalog_versions(version, status, catalog_snapshot)
values (
  'methodology-catalog/1.3.2',
  'draft',
  jsonb_build_object(
    'version', 'methodology-catalog/1.3.2',
    'source', 'src/catalog/methodologyCatalog.ts',
    'engineRegistryVersion', 'active-calculation-engines/1.0.2',
    'sourceComposition', jsonb_build_array('technical_only', 'legal_only', 'combined'),
    'legalOnlyMayAuthorizeValuationCalculation', false,
    'normativeDecisionPolicy', 'fail_closed',
    'professionalCaveatCannotReplacePrimarySource', true
  )
)
on conflict(version) do nothing;

insert into public.methodology_catalog_methods(catalog_version, method_id, label, objective, definition)
select
  'methodology-catalog/1.3.2',
  method_id,
  label,
  objective,
  definition
from public.methodology_catalog_methods
where catalog_version = 'methodology-catalog/1.3.1'
on conflict(catalog_version, method_id) do nothing;

do $$
declare
  v_method_count integer;
begin
  select count(*) into v_method_count
  from public.methodology_catalog_methods
  where catalog_version = 'methodology-catalog/1.3.2';

  if v_method_count <> 6 then
    raise exception 'Catálogo 1.3.2 inválido: esperados 6 métodos, encontrados %.', v_method_count;
  end if;
end;
$$;

update public.methodology_catalog_versions
set status = 'published', published_at = now()
where version = 'methodology-catalog/1.3.2'
  and status = 'draft';
