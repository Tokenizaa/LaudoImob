create or replace function public.enforce_market_sample_approved_provenance()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare v_candidate public.property_research_candidates;
begin
  if new.source_candidate_id is null or new.source_candidate_id='' then
    raise exception 'Amostra sem candidato de pesquisa aprovado não é permitida.' using errcode='23514';
  end if;
  select c.* into v_candidate from public.property_research_candidates c
  where c.id=new.source_candidate_id and c.organization_id=new.organization_id for share;
  if not found or v_candidate.review_status <> 'incorporado' or v_candidate.is_demo
    or v_candidate.incorporated_sample_id is distinct from new.id
    or v_candidate.snapshot_sha256 is null or v_candidate.source_snapshot is null
    or new.snapshot_sha256 is distinct from v_candidate.snapshot_sha256
    or new.source_snapshot is distinct from v_candidate.source_snapshot
    or new.area_type is distinct from v_candidate.area_type
    or new.transaction_type is distinct from v_candidate.transaction_type
    or new.total_price is distinct from v_candidate.total_price
    or new.area is distinct from v_candidate.area
    or new.unit_price is distinct from v_candidate.unit_price
    or new.source is distinct from v_candidate.source_name
    or new.provider_id is distinct from v_candidate.provider_id
    or new.external_id is distinct from v_candidate.external_id
    or new.listing_url is distinct from v_candidate.canonical_url
    or new.search_id is distinct from v_candidate.search_id
    or new.collection_date is distinct from nullif(left(v_candidate.collected_at,10),'')::date
    or new.address is distinct from v_candidate.address
    or new.latitude is distinct from v_candidate.latitude
    or new.longitude is distinct from v_candidate.longitude
    or new.standard is distinct from v_candidate.standard
    or new.conservation is distinct from v_candidate.conservation
    or new.age_years is distinct from v_candidate.age_years
    or new.published_at is distinct from v_candidate.published_at
    or new.collected_at is distinct from v_candidate.collected_at
    or new.property_category is distinct from v_candidate.property_category
    or new.property_type is distinct from v_candidate.property_type
    or new.neighborhood is distinct from v_candidate.neighborhood
    or new.city is distinct from v_candidate.city
    or new.state is distinct from v_candidate.state
    or new.bedrooms is distinct from v_candidate.bedrooms
    or new.bathrooms is distinct from v_candidate.bathrooms
    or new.parking_spaces is distinct from v_candidate.parking_spaces
    or new.distance_km is distinct from v_candidate.distance_km
    or new.comparability_score is distinct from v_candidate.comparability_score
    or new.images is distinct from v_candidate.images
    or not exists (select 1 from public.jobs j where j.id=new.job_id
      and j.organization_id=new.organization_id and j.property_id=v_candidate.property_id and j.deleted_at is null) then
    raise exception 'Amostra diverge dos campos originais do candidato aprovado, do trabalho ou do snapshot/hash.' using errcode='23514';
  end if;
  if new.is_demo then raise exception 'Amostra demonstrativa não pode integrar a base de cálculo.' using errcode='23514'; end if;
  return new;
end;
$$;
revoke all on function public.enforce_market_sample_approved_provenance() from public, anon, authenticated;
