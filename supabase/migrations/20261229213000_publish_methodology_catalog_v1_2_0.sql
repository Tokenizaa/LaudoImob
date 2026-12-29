-- Publish the methodology catalog contract that reflects professional acknowledgement.
-- The prior published version remains immutable and available for historical decisions.
insert into public.methodology_catalog_versions(version,status,catalog_snapshot)
values (
  'methodology-catalog/1.2.0',
  'draft',
  jsonb_build_object(
    'version','methodology-catalog/1.2.0',
    'source','src/catalog/methodologyCatalog.ts',
    'normativeApproval','professional_acknowledgement',
    'normativeConformity','requires_verified_primary_source',
    'professionalDecision','allowed_with_explicit_caveat',
    'methodCount',6
  )
)
on conflict(version) do nothing;

insert into public.methodology_catalog_methods(catalog_version,method_id,label,objective,definition)
select
  'methodology-catalog/1.2.0',
  method_id,
  label,
  objective,
  definition
from public.methodology_catalog_methods
where catalog_version = 'methodology-catalog/1.1.0'
on conflict(catalog_version,method_id) do nothing;

do $$
declare
  v_method_count integer;
begin
  select count(*) into v_method_count
  from public.methodology_catalog_methods
  where catalog_version = 'methodology-catalog/1.2.0';

  if v_method_count <> 6 then
    raise exception 'Catálogo 1.2.0 não publicado: esperados 6 métodos, encontrados %.', v_method_count;
  end if;
end;
$$;

update public.methodology_catalog_versions
set status = 'published', published_at = now()
where version = 'methodology-catalog/1.2.0'
  and status = 'draft';
