-- The research persistence RPC is callable only from the trusted server runtime.
-- The route verifies the user JWT and properties.write permission before invoking it.
create or replace function public.persist_property_research_result(
  p_actor_id uuid,
  p_run jsonb,
  p_candidates jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := p_actor_id;
  v_org text := p_run->>'organization_id';
  v_property text := p_run->>'property_id';
  v_run public.property_research_runs;
  v_candidate public.property_research_candidates;
  v_item jsonb;
  v_count integer := 0;
  v_observations integer := 0;
begin
  if v_uid is null then raise exception 'Identidade do operador não informada.' using errcode='42501'; end if;
  perform set_config('request.jwt.claim.sub',v_uid::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_uid::text,'role','authenticated')::text,true);
  if coalesce(v_org,'')='' or coalesce(v_property,'')='' or coalesce(p_run->>'id','')='' then
    raise exception 'Organização, imóvel e identificador da pesquisa são obrigatórios.' using errcode='22023';
  end if;
  if not public.has_org_permission(v_org,'properties.write') then
    raise exception 'Sem permissão para persistir pesquisa deste imóvel.' using errcode='42501';
  end if;
  if not exists(select 1 from public.properties p where p.id=v_property and p.organization_id=v_org and p.deleted_at is null) then
    raise exception 'Imóvel avaliando não encontrado na organização.' using errcode='23503';
  end if;
  if jsonb_typeof(coalesce(p_candidates,'[]'::jsonb)) <> 'array' then
    raise exception 'A lista de candidatos deve ser um array JSON.' using errcode='22023';
  end if;
  v_run := jsonb_populate_record(null::public.property_research_runs,
    p_run || jsonb_build_object(
      'created_by',v_uid,'updated_at',now(),'created_at',coalesce(p_run->>'created_at',now()::text),
      'attempt_number',coalesce((p_run->>'attempt_number')::integer,1),
      'adjustments_applied',coalesce(p_run->'adjustments_applied','[]'::jsonb),
      'providers_queried',coalesce(p_run->'providers_queried','[]'::jsonb),
      'counts',coalesce(p_run->'counts','{}'::jsonb),'warnings',coalesce(p_run->'warnings','[]'::jsonb),
      'criteria',coalesce(p_run->'criteria','{}'::jsonb)
    ));
  insert into public.property_research_runs select (v_run).*
  on conflict (id) do update set
    status=excluded.status,property_fingerprint=excluded.property_fingerprint,
    finished_at_iso=excluded.finished_at_iso,criteria=excluded.criteria,
    adjustments_applied=excluded.adjustments_applied,providers_queried=excluded.providers_queried,
    counts=excluded.counts,warnings=excluded.warnings,coverage_note=excluded.coverage_note,
    error_message=excluded.error_message,attempt_number=excluded.attempt_number,updated_at=now()
  where property_research_runs.organization_id=excluded.organization_id
    and property_research_runs.property_id=excluded.property_id;
  for v_item in select value from jsonb_array_elements(coalesce(p_candidates,'[]'::jsonb))
  loop
    if coalesce(v_item->>'id','')='' or coalesce(v_item->>'provider_id','')=''
      or coalesce(v_item->>'source_name','')='' or coalesce(v_item->>'transaction_type','')=''
      or coalesce(v_item->>'search_id','')='' then
      raise exception 'Candidato sem identidade, fonte, natureza de transação ou pesquisa.' using errcode='22023';
    end if;
    if coalesce(v_item->>'snapshot_sha256','') !~ '^[0-9a-f]{64}$'
      or jsonb_typeof(v_item->'source_snapshot') <> 'object' then
      raise exception 'Candidato sem snapshot estruturado e SHA-256 válido.' using errcode='22023';
    end if;
    v_candidate := jsonb_populate_record(null::public.property_research_candidates,
      v_item || jsonb_build_object(
        'organization_id',v_org,'property_id',v_property,'created_by',v_uid,
        'created_at',now(),'updated_at',now(),'images',coalesce(v_item->'images','[]'::jsonb),
        'validation_issues',coalesce(v_item->'validation_issues','[]'::jsonb),
        'is_duplicate',coalesce((v_item->>'is_duplicate')::boolean,false),
        'review_status',coalesce(v_item->>'review_status','pendente'),
        'is_demo',coalesce((v_item->>'is_demo')::boolean,false)
      ));
    insert into public.property_research_candidates select (v_candidate).*
    on conflict (id) do update set
      search_id=excluded.search_id,provider_id=excluded.provider_id,source_name=excluded.source_name,
      external_id=excluded.external_id,canonical_url=excluded.canonical_url,listing_url=excluded.listing_url,
      title=excluded.title,description=excluded.description,property_category=excluded.property_category,
      property_type=excluded.property_type,transaction_type=excluded.transaction_type,data_nature=excluded.data_nature,
      usage_terms=excluded.usage_terms,confidence_level=excluded.confidence_level,limitations=excluded.limitations,
      total_price=excluded.total_price,area=excluded.area,unit_price=excluded.unit_price,address=excluded.address,
      neighborhood=excluded.neighborhood,city=excluded.city,state=excluded.state,latitude=excluded.latitude,
      longitude=excluded.longitude,distance_km=excluded.distance_km,bedrooms=excluded.bedrooms,
      bathrooms=excluded.bathrooms,parking_spaces=excluded.parking_spaces,age_years=excluded.age_years,
      standard=excluded.standard,conservation=excluded.conservation,published_at=excluded.published_at,
      collected_at=excluded.collected_at,images=excluded.images,comparability_score=excluded.comparability_score,
      validation_issues=excluded.validation_issues,duplicate_group_id=excluded.duplicate_group_id,
      is_duplicate=excluded.is_duplicate,snapshot_sha256=excluded.snapshot_sha256,area_type=excluded.area_type,
      source_snapshot=excluded.source_snapshot,updated_at=now()
    where property_research_candidates.organization_id=excluded.organization_id
      and property_research_candidates.property_id=excluded.property_id;
    insert into public.property_research_candidate_observations
      (organization_id,property_id,candidate_id,search_id,snapshot_sha256,source_snapshot,collected_at,is_demo,created_by)
    values (v_org,v_property,v_candidate.id,v_candidate.search_id,v_candidate.snapshot_sha256,
      v_candidate.source_snapshot,coalesce(v_candidate.collected_at::timestamptz,now()),v_candidate.is_demo,v_uid)
    on conflict (candidate_id,snapshot_sha256) do nothing;
    if found then v_observations:=v_observations+1; end if;
    v_count:=v_count+1;
  end loop;
  return jsonb_build_object('run_id',v_run.id,'candidate_count',v_count,'observation_count',v_observations);
end;
$$;
revoke all on function public.persist_property_research_result(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.persist_property_research_result(uuid,jsonb,jsonb) to service_role;
