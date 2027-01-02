-- Correct the evolutive treatment label: the active engine accepts explicit professional depreciation,
-- not an automatic Ross-Heidecke table. Historical catalog versions remain immutable.
insert into public.methodology_catalog_versions(version,status,catalog_snapshot)
values ('methodology-catalog/1.3.1','draft',jsonb_build_object(
  'version','methodology-catalog/1.3.1','source','src/catalog/methodologyCatalog.ts',
  'engineRegistryVersion','active-calculation-engines/1.0.1',
  'activeMethods',jsonb_build_array('comparativo_direto','evolutivo'),
  'blockedMethods',jsonb_build_array('involutivo','capitalizacao_renda','comparacao_direta_custo','quantificacao_custo'),
  'depreciationTreatment','explicit_professional_input_only'
)) on conflict(version) do nothing;

insert into public.methodology_catalog_methods(catalog_version,method_id,label,objective,definition)
select 'methodology-catalog/1.3.1',method_id,label,objective,
case method_id
 when 'comparativo_direto' then jsonb_build_object('engineId','comparative-factor-engine','engineVersion','comparative-factors/2.1.0','available',true,'legacyEngineRemoved',true,'supportedTreatments',jsonb_build_array('tratamento_por_fatores','inferencia_estatistica'))
 when 'evolutivo' then jsonb_build_object('engineId','evolutive-calculation-engine','engineVersion','3.3.0','available',true,'legacyEngineRemoved',true,'supportedTreatments',jsonb_build_array('depreciation_explicit'))
 else jsonb_build_object('engineId','explicit-financial-engine','available',false,'legacyEngineRemoved',true,'blockedReason','Motor ativo ainda não homologado para o conjunto integral de evidências e premissas normativas deste método.')
end
from public.methodology_catalog_methods where catalog_version='methodology-catalog/1.3.0'
on conflict(catalog_version,method_id) do nothing;

do $$ declare v_count integer; begin
 select count(*) into v_count from public.methodology_catalog_methods where catalog_version='methodology-catalog/1.3.1';
 if v_count<>6 then raise exception 'Catálogo 1.3.1 inválido: esperados 6 métodos, encontrados %.',v_count; end if;
end $$;

update public.methodology_catalog_versions set status='published',published_at=now()
where version='methodology-catalog/1.3.1' and status='draft';
