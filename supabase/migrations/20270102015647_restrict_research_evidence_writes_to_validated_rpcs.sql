-- Lock direct research writes behind validated RPCs and retain append-only evidence.
CREATE OR REPLACE FUNCTION public.enforce_market_sample_approved_provenance()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    or new.source is distinct from v_candidate.source_name
    or new.provider_id is distinct from v_candidate.provider_id
    or new.external_id is distinct from v_candidate.external_id
    or new.listing_url is distinct from v_candidate.canonical_url then
    raise exception 'Procedência da amostra não corresponde a candidato aprovado e snapshot íntegro.' using errcode='23514';
  end if;
  if new.is_demo then raise exception 'Amostra demonstrativa não pode integrar a base de cálculo.' using errcode='23514'; end if;
  return new;
end;
$function$

CREATE OR REPLACE FUNCTION public.persist_property_research_result(p_run jsonb, p_candidates jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_org text := p_run->>'organization_id';
  v_property text := p_run->>'property_id';
  v_run public.property_research_runs;
  v_candidate public.property_research_candidates;
  v_item jsonb;
  v_count integer := 0;
  v_observations integer := 0;
begin
  if v_uid is null then raise exception 'Sessão autenticada obrigatória.' using errcode='42501'; end if;
  if coalesce(v_org,'') = '' or coalesce(v_property,'') = '' or coalesce(p_run->>'id','') = '' then
    raise exception 'Organização, imóvel e identificador da pesquisa são obrigatórios.' using errcode='22023';
  end if;
  if not public.has_org_permission(v_org, 'properties.write') then
    raise exception 'Sem permissão para persistir pesquisa deste imóvel.' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.properties p
    where p.id=v_property and p.organization_id=v_org and p.deleted_at is null
  ) then raise exception 'Imóvel avaliando não encontrado na organização.' using errcode='23503'; end if;
  if jsonb_typeof(coalesce(p_candidates,'[]'::jsonb)) <> 'array' then
    raise exception 'A lista de candidatos deve ser um array JSON.' using errcode='22023';
  end if;

  v_run := jsonb_populate_record(null::public.property_research_runs,
    p_run || jsonb_build_object(
      'created_by', v_uid,
      'updated_at', now(),
      'created_at', coalesce(p_run->>'created_at', now()::text),
      'attempt_number', coalesce((p_run->>'attempt_number')::integer, 1),
      'adjustments_applied', coalesce(p_run->'adjustments_applied','[]'::jsonb),
      'providers_queried', coalesce(p_run->'providers_queried','[]'::jsonb),
      'counts', coalesce(p_run->'counts','{}'::jsonb),
      'warnings', coalesce(p_run->'warnings','[]'::jsonb),
      'criteria', coalesce(p_run->'criteria','{}'::jsonb)
    ));
  insert into public.property_research_runs
  select (v_run).*
  on conflict (id) do update set
    status=excluded.status,
    property_fingerprint=excluded.property_fingerprint,
    finished_at_iso=excluded.finished_at_iso,
    criteria=excluded.criteria,
    adjustments_applied=excluded.adjustments_applied,
    providers_queried=excluded.providers_queried,
    counts=excluded.counts,
    warnings=excluded.warnings,
    coverage_note=excluded.coverage_note,
    error_message=excluded.error_message,
    attempt_number=excluded.attempt_number,
    updated_at=now()
  where property_research_runs.organization_id=excluded.organization_id
    and property_research_runs.property_id=excluded.property_id;

  for v_item in select value from jsonb_array_elements(coalesce(p_candidates,'[]'::jsonb))
  loop
    if coalesce(v_item->>'id','') = '' or coalesce(v_item->>'provider_id','') = ''
      or coalesce(v_item->>'source_name','') = '' or coalesce(v_item->>'transaction_type','') = ''
      or coalesce(v_item->>'search_id','') = '' then
      raise exception 'Candidato sem identidade, fonte, natureza de transação ou pesquisa.' using errcode='22023';
    end if;
    if coalesce(v_item->>'snapshot_sha256','') !~ '^[0-9a-f]{64}$'
      or jsonb_typeof(v_item->'source_snapshot') <> 'object' then
      raise exception 'Candidato sem snapshot estruturado e SHA-256 válido.' using errcode='22023';
    end if;

    v_candidate := jsonb_populate_record(null::public.property_research_candidates,
      v_item || jsonb_build_object(
        'organization_id', v_org,
        'property_id', v_property,
        'created_by', v_uid,
        'created_at', now(),
        'updated_at', now(),
        'images', coalesce(v_item->'images','[]'::jsonb),
        'validation_issues', coalesce(v_item->'validation_issues','[]'::jsonb),
        'is_duplicate', coalesce((v_item->>'is_duplicate')::boolean,false),
        'review_status', coalesce(v_item->>'review_status','pendente'),
        'is_demo', coalesce((v_item->>'is_demo')::boolean,false)
      ));
    insert into public.property_research_candidates
    select (v_candidate).*
    on conflict (id) do update set
      search_id=excluded.search_id,
      provider_id=excluded.provider_id,
      source_name=excluded.source_name,
      external_id=excluded.external_id,
      canonical_url=excluded.canonical_url,
      listing_url=excluded.listing_url,
      title=excluded.title,
      description=excluded.description,
      property_category=excluded.property_category,
      property_type=excluded.property_type,
      transaction_type=excluded.transaction_type,
      data_nature=excluded.data_nature,
      usage_terms=excluded.usage_terms,
      confidence_level=excluded.confidence_level,
      limitations=excluded.limitations,
      total_price=excluded.total_price,
      area=excluded.area,
      unit_price=excluded.unit_price,
      address=excluded.address,
      neighborhood=excluded.neighborhood,
      city=excluded.city,
      state=excluded.state,
      latitude=excluded.latitude,
      longitude=excluded.longitude,
      distance_km=excluded.distance_km,
      bedrooms=excluded.bedrooms,
      bathrooms=excluded.bathrooms,
      parking_spaces=excluded.parking_spaces,
      age_years=excluded.age_years,
      standard=excluded.standard,
      conservation=excluded.conservation,
      published_at=excluded.published_at,
      collected_at=excluded.collected_at,
      images=excluded.images,
      comparability_score=excluded.comparability_score,
      validation_issues=excluded.validation_issues,
      duplicate_group_id=excluded.duplicate_group_id,
      is_duplicate=excluded.is_duplicate,
      snapshot_sha256=excluded.snapshot_sha256,
      area_type=excluded.area_type,
      source_snapshot=excluded.source_snapshot,
      updated_at=now()
    where property_research_candidates.organization_id=excluded.organization_id
      and property_research_candidates.property_id=excluded.property_id;

    insert into public.property_research_candidate_observations
      (organization_id,property_id,candidate_id,search_id,snapshot_sha256,source_snapshot,collected_at,is_demo,created_by)
    values
      (v_org,v_property,v_candidate.id,v_candidate.search_id,v_candidate.snapshot_sha256,
       v_candidate.source_snapshot,coalesce(v_candidate.collected_at::timestamptz,now()),
       v_candidate.is_demo,v_uid)
    on conflict (candidate_id,snapshot_sha256) do nothing;
    if found then v_observations := v_observations + 1; end if;
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('run_id',v_run.id,'candidate_count',v_count,'observation_count',v_observations);
end;
$function$

CREATE OR REPLACE FUNCTION public.review_property_research_candidate(p_org_id text, p_property_id text, p_candidate_id text, p_review_status text, p_exclusion_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if auth.uid() is null then raise exception 'Sessão autenticada obrigatória.' using errcode='42501'; end if;
  if not public.has_org_permission(p_org_id,'properties.write') then
    raise exception 'Sem permissão para revisar candidatos desta pesquisa.' using errcode='42501';
  end if;
  if p_review_status not in ('pendente','descartado','duplicado','incompleto') then
    raise exception 'A incorporação só pode ocorrer junto à gravação transacional da amostra.' using errcode='23514';
  end if;
  update public.property_research_candidates
  set review_status=p_review_status,
      exclusion_reason=left(nullif(trim(p_exclusion_reason),''),300),
      updated_at=now()
  where id=p_candidate_id and organization_id=p_org_id and property_id=p_property_id
    and incorporated_sample_id is null;
  if not found then raise exception 'Candidato não encontrado ou já incorporado a uma amostra.' using errcode='23503'; end if;
end;
$function$

CREATE OR REPLACE FUNCTION public.save_market_sample_from_approved_candidate(p_org_id text, p_job_id text, p_sample jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_sample public.market_samples;
  v_candidate public.property_research_candidates;
  v_property_id text;
begin
  if v_uid is null then raise exception 'Sessão autenticada obrigatória.' using errcode='42501'; end if;
  if not public.has_org_permission(p_org_id,'valuation.execute')
    or not public.has_org_permission(p_org_id,'properties.write') then
    raise exception 'Sem permissão para revisar e incorporar amostras neste trabalho.' using errcode='42501';
  end if;
  select j.property_id into v_property_id from public.jobs j
  where j.id=p_job_id and j.organization_id=p_org_id and j.deleted_at is null;
  if v_property_id is null then raise exception 'Trabalho técnico não encontrado.' using errcode='23503'; end if;
  v_sample := jsonb_populate_record(null::public.market_samples,
    p_sample || jsonb_build_object(
      'organization_id',p_org_id,'job_id',p_job_id,'created_by',v_uid,
      'created_at',coalesce(p_sample->>'created_at',now()::text),'updated_at',now(),'is_demo',false,
      'excluded',coalesce((p_sample->>'excluded')::boolean,false),
      'update_history',coalesce(p_sample->'update_history','[]'::jsonb),
      'images',coalesce(p_sample->'images','[]'::jsonb),
      'factor_applications',coalesce(p_sample->'factor_applications','{}'::jsonb)
    ));
  if coalesce(v_sample.id,'')='' or coalesce(v_sample.source_candidate_id,'')='' then
    raise exception 'Amostra sem vínculo a candidato de pesquisa: incorporação manual não permitida.' using errcode='22023';
  end if;
  select c.* into v_candidate from public.property_research_candidates c
  where c.id=v_sample.source_candidate_id and c.organization_id=p_org_id and c.property_id=v_property_id
  for update;
  if not found then raise exception 'Candidato de origem não pertence ao imóvel e trabalho informados.' using errcode='23503'; end if;
  if v_candidate.review_status not in ('pendente','incorporado') then
    raise exception 'Candidatos descartados, duplicados ou incompletos não podem ser incorporados.' using errcode='23514';
  end if;
  if v_candidate.incorporated_sample_id is not null and v_candidate.incorporated_sample_id <> v_sample.id then
    raise exception 'Este candidato já está vinculado a outra amostra.' using errcode='23505';
  end if;
  if v_candidate.is_demo or v_sample.is_demo then raise exception 'Evidências demonstrativas não podem ser incorporadas a amostras de cálculo.' using errcode='23514'; end if;
  if v_candidate.transaction_type not in ('oferta','transacao')
    or v_candidate.data_nature not in ('anuncio','transacao')
    or v_candidate.area_type is null or v_candidate.area_type='nao_identificada'
    or v_candidate.canonical_url is null or v_candidate.is_duplicate then
    raise exception 'Candidato não representa anúncio/transação individual válido, único e com tipo de área e URL identificados.' using errcode='23514';
  end if;
  if v_sample.transaction_type <> v_candidate.transaction_type
    or v_sample.snapshot_sha256 is distinct from v_candidate.snapshot_sha256
    or v_sample.source_snapshot is distinct from v_candidate.source_snapshot
    or v_sample.area_type is distinct from v_candidate.area_type
    or v_sample.total_price is distinct from v_candidate.total_price
    or v_sample.area is distinct from v_candidate.area
    or v_sample.source is distinct from v_candidate.source_name
    or v_sample.provider_id is distinct from v_candidate.provider_id
    or v_sample.external_id is distinct from v_candidate.external_id
    or v_sample.listing_url is distinct from v_candidate.canonical_url then
    raise exception 'Amostra diverge dos dados extraídos, classificação, área ou snapshot/hash do candidato aprovado.' using errcode='23514';
  end if;
  if v_sample.total_price <= 0 or v_sample.area <= 0 then raise exception 'Preço e área devem ser positivos.' using errcode='22023'; end if;
  update public.property_research_candidates set review_status='incorporado',incorporated_sample_id=v_sample.id,updated_at=now()
  where id=v_candidate.id and organization_id=p_org_id and property_id=v_property_id;
  insert into public.market_samples select (v_sample).*
  on conflict (id) do update set
    code=excluded.code,source=excluded.source,collection_date=excluded.collection_date,
    address=excluded.address,latitude=excluded.latitude,longitude=excluded.longitude,
    transaction_type=excluded.transaction_type,total_price=excluded.total_price,area=excluded.area,
    unit_price=excluded.unit_price,standard=excluded.standard,conservation=excluded.conservation,
    location_index=excluded.location_index,age_years=excluded.age_years,factor_offer=excluded.factor_offer,
    factor_location=excluded.factor_location,factor_conservation=excluded.factor_conservation,
    factor_area=excluded.factor_area,homogenized_unit_price=excluded.homogenized_unit_price,
    notes=excluded.notes,excluded=excluded.excluded,exclusion_reason=excluded.exclusion_reason,
    external_id=excluded.external_id,listing_url=excluded.listing_url,published_at=excluded.published_at,
    collected_at=excluded.collected_at,search_id=excluded.search_id,provider_id=excluded.provider_id,
    property_category=excluded.property_category,property_type=excluded.property_type,
    neighborhood=excluded.neighborhood,city=excluded.city,state=excluded.state,
    bedrooms=excluded.bedrooms,bathrooms=excluded.bathrooms,parking_spaces=excluded.parking_spaces,
    distance_km=excluded.distance_km,comparability_score=excluded.comparability_score,
    factor_offer_justification=excluded.factor_offer_justification,
    snapshot_sha256=excluded.snapshot_sha256,source_candidate_id=excluded.source_candidate_id,
    source_snapshot=excluded.source_snapshot,images=excluded.images,region_code=excluded.region_code,
    factor_study_id=excluded.factor_study_id,factor_applications=excluded.factor_applications,
    factor_offer_source_reference_id=excluded.factor_offer_source_reference_id,
    area_type=excluded.area_type,updated_at=now()
  where market_samples.organization_id=excluded.organization_id and market_samples.job_id=excluded.job_id;
  return v_sample.id;
end;
$function$

CREATE OR REPLACE FUNCTION public.save_market_samples_from_approved_candidates(p_org_id text, p_job_id text, p_samples jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_item jsonb;
  v_ids text[] := '{}';
begin
  if jsonb_typeof(p_samples) <> 'array' then raise exception 'Amostras devem ser enviadas como array JSON.' using errcode='22023'; end if;
  for v_item in select value from jsonb_array_elements(p_samples)
  loop
    v_ids := array_append(v_ids, public.save_market_sample_from_approved_candidate(p_org_id,p_job_id,v_item));
  end loop;
  return v_ids;
end;
$function$

revoke all on function public.persist_property_research_result(jsonb,jsonb) from public, anon;
grant execute on function public.persist_property_research_result(jsonb,jsonb) to authenticated;
revoke all on function public.save_market_sample_from_approved_candidate(text,text,jsonb) from public, anon;
grant execute on function public.save_market_sample_from_approved_candidate(text,text,jsonb) to authenticated;
revoke all on function public.save_market_samples_from_approved_candidates(text,text,jsonb) from public, anon;
grant execute on function public.save_market_samples_from_approved_candidates(text,text,jsonb) to authenticated;
revoke all on function public.review_property_research_candidate(text,text,text,text,text) from public, anon;
grant execute on function public.review_property_research_candidate(text,text,text,text,text) to authenticated;

revoke insert, update, delete, truncate on public.property_research_runs from anon, authenticated;
revoke insert, update, delete, truncate on public.property_research_candidates from anon, authenticated;
revoke insert, update, delete, truncate on public.property_research_candidate_observations from anon, authenticated;
revoke insert, delete, truncate on public.market_samples from anon, authenticated;
grant select on public.property_research_runs, public.property_research_candidates,
  public.property_research_candidate_observations, public.market_samples to authenticated;
grant update on public.market_samples to authenticated;

drop trigger if exists market_samples_approved_provenance_guard on public.market_samples;
create trigger market_samples_approved_provenance_guard
before insert or update on public.market_samples
for each row execute function public.enforce_market_sample_approved_provenance();

create unique index if not exists market_samples_org_job_candidate_uidx
on public.market_samples(organization_id,job_id,source_candidate_id)
where source_candidate_id is not null;
