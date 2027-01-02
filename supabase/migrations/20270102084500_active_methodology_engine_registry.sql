-- Publish a new active engine registry. Historical catalog versions remain immutable.
insert into public.methodology_catalog_versions(version,status,catalog_snapshot)
values (
  'methodology-catalog/1.3.0',
  'draft',
  jsonb_build_object(
    'version','methodology-catalog/1.3.0',
    'source','src/catalog/methodologyCatalog.ts',
    'engineRegistryVersion','active-calculation-engines/1.0.0',
    'legacyEngine','removed_from_active_runtime',
    'activeMethods',jsonb_build_array('comparativo_direto','evolutivo'),
    'blockedMethods',jsonb_build_array('involutivo','capitalizacao_renda','comparacao_direta_custo','quantificacao_custo'),
    'blockReason','Métodos bloqueados até que modelo de evidências, premissas normativas e homologação profissional estejam completos.'
  )
)
on conflict(version) do nothing;

insert into public.methodology_catalog_methods(catalog_version,method_id,label,objective,definition)
select
  'methodology-catalog/1.3.0',
  method_id,
  label,
  objective,
  case method_id
    when 'comparativo_direto' then jsonb_build_object(
      'engineId','comparative-factor-engine','engineVersion','comparative-factors/2.1.0',
      'available',true,'legacyEngineRemoved',true,
      'supportedTreatments',jsonb_build_array('tratamento_por_fatores','inferencia_estatistica')
    )
    when 'evolutivo' then jsonb_build_object(
      'engineId','evolutive-calculation-engine','available',true,'legacyEngineRemoved',true,
      'supportedTreatments',jsonb_build_array('ross_heidecke')
    )
    else jsonb_build_object(
      'engineId','explicit-financial-engine','available',false,'legacyEngineRemoved',true,
      'blockedReason','Motor ativo ainda não homologado para o conjunto integral de evidências e premissas normativas deste método.'
    )
  end
from public.methodology_catalog_methods
where catalog_version = 'methodology-catalog/1.2.0'
on conflict(catalog_version,method_id) do nothing;

do $$
declare
  v_method_count integer;
  v_legacy_count integer;
begin
  select count(*) into v_method_count from public.methodology_catalog_methods where catalog_version = 'methodology-catalog/1.3.0';
  select count(*) into v_legacy_count from public.methodology_catalog_methods
    where catalog_version = 'methodology-catalog/1.3.0' and definition::text ilike '%valuationEngine%';
  if v_method_count <> 6 or v_legacy_count <> 0 then
    raise exception 'Catálogo 1.3.0 inválido: métodos %, referências legadas %.', v_method_count, v_legacy_count;
  end if;
end;
$$;

update public.methodology_catalog_versions set status = 'published', published_at = now()
where version = 'methodology-catalog/1.3.0' and status = 'draft';

drop policy if exists calculation_reviews_insert_authorized on public.calculation_reviews;
create policy calculation_reviews_insert_authorized on public.calculation_reviews for insert to authenticated
with check (
  public.has_org_permission(organization_id, 'valuation.execute')
  and created_by = (select auth.uid())
  and exists (
    select 1 from public.professionals p
    where p.organization_id = calculation_reviews.organization_id and p.linked_user_id = (select auth.uid())
      and p.deleted_at is null and lower(trim(p.name)) = lower(trim(calculation_reviews.reviewer_name))
      and p.council_type = calculation_reviews.reviewer_council
      and trim(p.registration_number) = trim(calculation_reviews.reviewer_registration)
  )
  and exists (
    select 1 from public.calculations c
    where c.id = calculation_id and c.organization_id = calculation_reviews.organization_id
      and c.job_id = calculation_reviews.job_id and c.input_snapshot is not null
      and c.run_status = 'pending_review' and c.input_fingerprint = calculation_reviews.input_fingerprint
      and c.output_fingerprint = calculation_reviews.output_fingerprint
      and ((c.method = 'comparativo_direto' and c.engine_id in ('comparative-factor-engine','statistical-regression-engine'))
        or (c.method = 'evolutivo' and c.engine_id = 'evolutive-calculation-engine'))
  )
);

create or replace function public.require_active_calculation_engine_before_issue()
returns trigger language plpgsql security definer set search_path = ''
as $active_engine$
declare v_calc public.calculations;
begin
  if new.status not in ('emitido', 'retificado') then return new; end if;
  select * into v_calc from public.calculations
    where organization_id = new.organization_id and job_id = new.job_id
    order by version_number desc limit 1;
  if v_calc.id is null or not (
    (v_calc.method = 'comparativo_direto' and v_calc.engine_id in ('comparative-factor-engine','statistical-regression-engine'))
    or (v_calc.method = 'evolutivo' and v_calc.engine_id = 'evolutive-calculation-engine')
  ) then raise exception 'Emissão bloqueada: a memória mais recente não pertence a um motor ativo homologado. Cálculos históricos não podem ser revisados ou emitidos.'; end if;
  return new;
end;
$active_engine$;

revoke all on function public.require_active_calculation_engine_before_issue() from public, anon, authenticated;
drop trigger if exists trg_require_active_calculation_engine_before_issue on public.report_versions;
create trigger trg_require_active_calculation_engine_before_issue before insert or update of status on public.report_versions
for each row execute function public.require_active_calculation_engine_before_issue();
drop trigger if exists trg_require_active_calculation_engine_before_issue on public.reports;
create trigger trg_require_active_calculation_engine_before_issue before insert or update of status on public.reports
for each row execute function public.require_active_calculation_engine_before_issue();
