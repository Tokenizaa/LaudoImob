create or replace function public.save_market_sample_from_approved_candidate(
  p_org_id text,p_job_id text,p_sample jsonb
) returns text
language plpgsql security definer set search_path=public,pg_temp
as $$
declare
  v_uid uuid:=auth.uid();
  v_sample public.market_samples;
  v_candidate public.property_research_candidates;
  v_property_id text;
begin
  if v_uid is null then raise exception 'Sessão autenticada obrigatória.' using errcode='42501'; end if;
  if not public.has_org_permission(p_org_id,'valuation.execute') or not public.has_org_permission(p_org_id,'properties.write') then
    raise exception 'Sem permissão para revisar e incorporar amostras neste trabalho.' using errcode='42501';
  end if;
  select j.property_id into v_property_id from public.jobs j where j.id=p_job_id and j.organization_id=p_org_id and j.deleted_at is null;
  if v_property_id is null then raise exception 'Trabalho técnico não encontrado.' using errcode='23503'; end if;
  v_sample:=jsonb_populate_record(null::public.market_samples,p_sample||jsonb_build_object(
    'organization_id',p_org_id,'job_id',p_job_id,'created_by',v_uid,
    'created_at',coalesce(p_sample->>'created_at',now()::text),'updated_at',now(),'is_demo',false,
    'excluded',coalesce((p_sample->>'excluded')::boolean,false),
    'update_history',coalesce(p_sample->'update_history','[]'::jsonb),
    'images',coalesce(p_sample->'images','[]'::jsonb),
    'factor_applications',coalesce(p_sample->'factor_applications','{}'::jsonb)));
  if coalesce(v_sample.id,'')='' or coalesce(v_sample.source_candidate_id,'')='' then
    raise exception 'Amostra sem vínculo a candidato de pesquisa: incorporação manual não permitida.' using errcode='22023';
  end if;
  select c.* into v_candidate from public.property_research_candidates c
  where c.id=v_sample.source_candidate_id and c.organization_id=p_org_id and c.property_id=v_property_id for update;
  if not found then raise exception 'Candidato de origem não pertence ao imóvel e trabalho informados.' using errcode='23503'; end if;
  if v_candidate.review_status not in ('pendente','incorporado') then
    raise exception 'Candidatos descartados, duplicados ou incompletos não podem ser incorporados.' using errcode='23514';
  end if;
  if v_candidate.incorporated_sample_id is not null and v_candidate.incorporated_sample_id<>v_sample.id then
    raise exception 'Este candidato já está vinculado a outra amostra.' using errcode='23505';
  end if;
  if v_candidate.is_demo or v_sample.is_demo then raise exception 'Evidências demonstrativas não podem ser incorporadas a amostras de cálculo.' using errcode='23514'; end if;
  if v_candidate.transaction_type not in ('oferta','transacao') or v_candidate.data_nature not in ('anuncio','transacao')
    or v_candidate.area_type is null or v_candidate.area_type='nao_identificada'
    or (v_candidate.canonical_url is null and v_candidate.external_id is null) or v_candidate.is_duplicate then
    raise exception 'Candidato não representa anúncio/transação individual válido, único e com tipo de área e identificador de origem.' using errcode='23514';
  end if;
  if v_sample.transaction_type is distinct from v_candidate.transaction_type
    or v_sample.snapshot_sha256 is distinct from v_candidate.snapshot_sha256
    or v_sample.source_snapshot is distinct from v_candidate.source_snapshot
    or v_sample.area_type is distinct from v_candidate.area_type
    or v_sample.total_price is distinct from v_candidate.total_price
    or v_sample.area is distinct from v_candidate.area
    or v_sample.unit_price is distinct from v_candidate.unit_price
    or v_sample.source is distinct from v_candidate.source_name
    or v_sample.provider_id is distinct from v_candidate.provider_id
    or v_sample.external_id is distinct from v_candidate.external_id
    or v_sample.listing_url is distinct from v_candidate.canonical_url
    or v_sample.search_id is distinct from v_candidate.search_id
    or v_sample.collection_date is distinct from nullif(left(v_candidate.collected_at,10),'')::date then
    raise exception 'Amostra diverge dos dados extraídos, classificação, área ou snapshot/hash do candidato aprovado.' using errcode='23514';
  end if;
  if v_sample.total_price<=0 or v_sample.area<=0 then raise exception 'Preço e área devem ser positivos.' using errcode='22023'; end if;
  update public.property_research_candidates set review_status='incorporado',incorporated_sample_id=v_sample.id,updated_at=now()
  where id=v_candidate.id and organization_id=p_org_id and property_id=v_property_id;
  insert into public.market_samples select (v_sample).*
  on conflict(id) do update set
    code=excluded.code,source=excluded.source,collection_date=excluded.collection_date,address=excluded.address,
    latitude=excluded.latitude,longitude=excluded.longitude,transaction_type=excluded.transaction_type,
    total_price=excluded.total_price,area=excluded.area,unit_price=excluded.unit_price,standard=excluded.standard,
    conservation=excluded.conservation,location_index=excluded.location_index,age_years=excluded.age_years,
    factor_offer=excluded.factor_offer,factor_location=excluded.factor_location,
    factor_conservation=excluded.factor_conservation,factor_area=excluded.factor_area,
    homogenized_unit_price=excluded.homogenized_unit_price,notes=excluded.notes,excluded=excluded.excluded,
    exclusion_reason=excluded.exclusion_reason,external_id=excluded.external_id,listing_url=excluded.listing_url,
    published_at=excluded.published_at,collected_at=excluded.collected_at,search_id=excluded.search_id,
    provider_id=excluded.provider_id,property_category=excluded.property_category,property_type=excluded.property_type,
    neighborhood=excluded.neighborhood,city=excluded.city,state=excluded.state,bedrooms=excluded.bedrooms,
    bathrooms=excluded.bathrooms,parking_spaces=excluded.parking_spaces,distance_km=excluded.distance_km,
    comparability_score=excluded.comparability_score,factor_offer_justification=excluded.factor_offer_justification,
    snapshot_sha256=excluded.snapshot_sha256,source_candidate_id=excluded.source_candidate_id,
    source_snapshot=excluded.source_snapshot,images=excluded.images,region_code=excluded.region_code,
    factor_study_id=excluded.factor_study_id,factor_applications=excluded.factor_applications,
    factor_offer_source_reference_id=excluded.factor_offer_source_reference_id,area_type=excluded.area_type,updated_at=now()
  where market_samples.organization_id=excluded.organization_id and market_samples.job_id=excluded.job_id;
  return v_sample.id;
end;
$$;
revoke all on function public.save_market_sample_from_approved_candidate(text,text,jsonb) from public,anon;
grant execute on function public.save_market_sample_from_approved_candidate(text,text,jsonb) to authenticated;
