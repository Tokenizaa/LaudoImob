-- Fase 3.1: estudos de fatores versionados e aplicações rastreáveis por amostra.
-- Registros legados permanecem válidos: novas colunas são nullable/JSONB vazio e não
-- fabricam proveniência para fatores já gravados.

create table if not exists public.valuation_factor_studies (
  id text primary key,
  organization_id text not null,
  job_id text not null,
  version text not null,
  status text not null default 'draft'
    check (status in ('draft', 'confirmed')),
  study_snapshot jsonb not null
    check (jsonb_typeof(study_snapshot) = 'object')
    check (jsonb_typeof(study_snapshot -> 'factors') = 'array')
    check (jsonb_typeof(study_snapshot -> 'regionCodes') = 'array')
    check (study_snapshot ?& array['id','version','sourceReferenceId','policyReferenceId','propertyCategory','propertyType','regionCodes','validFrom','validUntil','aggregationRule','centralTendency','minimumIncludedSamples','factors']),
  source_reference_id text not null check (length(trim(source_reference_id)) > 0),
  policy_reference_id text not null check (length(trim(policy_reference_id)) > 0),
  property_category text not null
    check (property_category in ('urbano', 'rural')),
  property_type text not null check (length(trim(property_type)) > 0),
  region_codes text[] not null
    check (cardinality(region_codes) > 0)
    check (array_position(region_codes, '') is null),
  valid_from date not null,
  valid_until date not null,
  aggregation_rule text not null
    check (aggregation_rule in ('multiplicative', 'sum_of_deviations')),
  central_tendency text not null
    check (central_tendency in ('arithmetic_mean', 'median')),
  minimum_included_samples integer not null
    check (minimum_included_samples >= 2),
  snapshot_sha256 text not null
    check (snapshot_sha256 ~ '^sha256:[0-9a-f]{64}$'),
  created_by uuid not null default auth.uid(),
  confirmed_by uuid,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint valuation_factor_studies_validity_check
    check (valid_until >= valid_from),
  constraint valuation_factor_studies_confirmed_fields_check
    check (
      (status = 'draft' and confirmed_by is null and confirmed_at is null)
      or
      (status = 'confirmed' and confirmed_by is not null and confirmed_at is not null)
    ),
  constraint valuation_factor_studies_snapshot_identity_check
    check (
      study_snapshot ->> 'id' = id
      and study_snapshot ->> 'version' = version
      and study_snapshot ->> 'sourceReferenceId' = source_reference_id
      and study_snapshot ->> 'policyReferenceId' = policy_reference_id
      and study_snapshot ->> 'propertyCategory' = property_category
      and study_snapshot ->> 'propertyType' = property_type
      and study_snapshot ->> 'validFrom' = valid_from::text
      and study_snapshot ->> 'validUntil' = valid_until::text
      and study_snapshot ->> 'aggregationRule' = aggregation_rule
      and study_snapshot ->> 'centralTendency' = central_tendency
      and study_snapshot ->> 'minimumIncludedSamples' = minimum_included_samples::text
      and study_snapshot -> 'regionCodes' = to_jsonb(region_codes)
    )
);

create index if not exists valuation_factor_studies_org_job_status_idx
  on public.valuation_factor_studies (organization_id, job_id, status, created_at desc);

alter table public.valuation_factor_studies enable row level security;

drop policy if exists valuation_factor_studies_select on public.valuation_factor_studies;
create policy valuation_factor_studies_select
  on public.valuation_factor_studies
  for select to authenticated
  using (is_active_org_member(organization_id));

drop policy if exists valuation_factor_studies_insert on public.valuation_factor_studies;
create policy valuation_factor_studies_insert
  on public.valuation_factor_studies
  for insert to authenticated
  with check (
    has_org_permission(organization_id, 'valuation.execute')
    and created_by = (select auth.uid())
    and status = 'draft'
    and exists (
      select 1 from public.jobs j
      where j.id = valuation_factor_studies.job_id and j.organization_id = valuation_factor_studies.organization_id
    )
  );

drop policy if exists valuation_factor_studies_update on public.valuation_factor_studies;
create policy valuation_factor_studies_update
  on public.valuation_factor_studies
  for update to authenticated
  using (
    status = 'draft'
    and has_org_permission(organization_id, 'valuation.execute')
  )
  with check (
    has_org_permission(organization_id, 'valuation.execute')
    and exists (
      select 1 from public.jobs j
      where j.id = valuation_factor_studies.job_id and j.organization_id = valuation_factor_studies.organization_id
    )
  );

revoke all on public.valuation_factor_studies from anon;
grant select, insert, update on public.valuation_factor_studies to authenticated;

create or replace function public.enforce_valuation_factor_study_lifecycle()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_factor jsonb;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Estudo de fatores deve ser criado como rascunho e confirmado em operação separada.';
    end if;
    if new.created_by is distinct from auth.uid() then
      raise exception 'O autor do estudo deve corresponder ao usuário autenticado.';
    end if;
    if new.confirmed_by is not null or new.confirmed_at is not null then
      raise exception 'Rascunho não pode iniciar com confirmação profissional.';
    end if;
    if not exists (
      select 1 from public.jobs j
      where j.id = new.job_id and j.organization_id = new.organization_id
    ) then
      raise exception 'Trabalho técnico não pertence à organização informada.';
    end if;
    return new;
  end if;

  if old.status <> 'draft' then
    raise exception 'Estudo de fatores confirmado é imutável; crie uma nova versão.';
  end if;
  if new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.job_id is distinct from old.job_id
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Identidade, vínculo e autoria do estudo não podem ser alterados.';
  end if;

  if new.status = 'confirmed' then
    if new.confirmed_by is distinct from auth.uid() or new.confirmed_at is null then
      raise exception 'A confirmação exige o profissional autenticado e sua data.';
    end if;
    if new.snapshot_sha256 !~ '^sha256:[0-9a-f]{64}$'
      or new.study_snapshot ->> 'id' is distinct from new.id
      or new.study_snapshot ->> 'version' is distinct from new.version
      or new.study_snapshot ->> 'sourceReferenceId' is distinct from new.source_reference_id
      or new.study_snapshot ->> 'policyReferenceId' is distinct from new.policy_reference_id
      or new.study_snapshot ->> 'propertyCategory' is distinct from new.property_category
      or new.study_snapshot ->> 'propertyType' is distinct from new.property_type
      or new.study_snapshot ->> 'validFrom' is distinct from new.valid_from::text
      or new.study_snapshot ->> 'validUntil' is distinct from new.valid_until::text
      or new.study_snapshot ->> 'aggregationRule' is distinct from new.aggregation_rule
      or new.study_snapshot ->> 'centralTendency' is distinct from new.central_tendency
      or new.study_snapshot ->> 'minimumIncludedSamples' is distinct from new.minimum_included_samples::text
      or new.study_snapshot -> 'regionCodes' is distinct from to_jsonb(new.region_codes)
      or jsonb_typeof(new.study_snapshot -> 'factors') is distinct from 'array' then
      raise exception 'Snapshot do estudo não corresponde aos metadados versionados.';
    end if;
    for v_factor in select value from jsonb_array_elements(new.study_snapshot -> 'factors')
    loop
      if jsonb_typeof(v_factor) is distinct from 'object'
        or nullif(trim(v_factor ->> 'id'), '') is null
        or nullif(trim(v_factor ->> 'label'), '') is null
        or nullif(trim(v_factor ->> 'unit'), '') is null
        or nullif(trim(v_factor ->> 'applicability'), '') is null
        or jsonb_typeof(v_factor -> 'required') is distinct from 'boolean' then
        raise exception 'Definição de fator incompleta ou inválida no estudo confirmado.';
      end if;
    end loop;
  elsif new.confirmed_by is not null or new.confirmed_at is not null then
    raise exception 'Rascunho não pode conter dados de confirmação.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_enforce_valuation_factor_study_lifecycle on public.valuation_factor_studies;
create trigger trg_enforce_valuation_factor_study_lifecycle
  before insert or update on public.valuation_factor_studies
  for each row execute function public.enforce_valuation_factor_study_lifecycle();

alter table public.market_samples
  add column if not exists region_code text,
  add column if not exists factor_study_id text references public.valuation_factor_studies(id) on delete restrict,
  add column if not exists factor_applications jsonb not null default '{}'::jsonb,
  add column if not exists factor_offer_source_reference_id text;

alter table public.market_samples
  drop constraint if exists market_samples_factor_applications_object_check;
alter table public.market_samples
  add constraint market_samples_factor_applications_object_check
  check (jsonb_typeof(factor_applications) = 'object');

create index if not exists market_samples_factor_study_idx
  on public.market_samples (organization_id, job_id, factor_study_id)
  where factor_study_id is not null;

create or replace function public.validate_market_sample_factor_applications()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_study public.valuation_factor_studies%rowtype;
  v_factor jsonb;
  v_application jsonb;
  v_factor_id text;
  v_status text;
begin
  if new.factor_study_id is null then
    if new.factor_applications <> '{}'::jsonb or new.factor_offer_source_reference_id is not null then
      raise exception 'Aplicações de fatores exigem estudo confirmado vinculado.';
    end if;
    return new;
  end if;

  select * into v_study
  from public.valuation_factor_studies
  where id = new.factor_study_id;

  if not found or v_study.status <> 'confirmed' then
    raise exception 'Amostra só pode usar estudo de fatores confirmado.';
  end if;
  if v_study.organization_id <> new.organization_id or v_study.job_id <> new.job_id then
    raise exception 'Estudo de fatores não pertence à mesma organização e trabalho da amostra.';
  end if;
  if new.property_category is distinct from v_study.property_category
    or new.property_type is distinct from v_study.property_type
    or new.region_code is null
    or not (v_study.region_codes @> array[new.region_code]) then
    raise exception 'Amostra fora da tipologia ou abrangência regional do estudo de fatores.';
  end if;
  if new.collection_date is null then
    raise exception 'Amostra vinculada a estudo de fatores precisa de data de coleta.';
  end if;
  if jsonb_typeof(new.factor_applications) is distinct from 'object' then
    raise exception 'Aplicações de fatores devem ser um objeto JSON.';
  end if;

  for v_factor_id in select jsonb_object_keys(new.factor_applications)
  loop
    if not exists (
      select 1 from jsonb_array_elements(v_study.study_snapshot -> 'factors') f
      where f ->> 'id' = v_factor_id
    ) then
      raise exception 'Amostra contém fator não definido no estudo: %.', v_factor_id;
    end if;
  end loop;

  for v_factor in select value from jsonb_array_elements(v_study.study_snapshot -> 'factors')
  loop
    v_factor_id := v_factor ->> 'id';
    v_application := new.factor_applications -> v_factor_id;
    if v_application is null then
      raise exception 'Amostra não declarou aplicação ou não aplicabilidade do fator: %.', v_factor_id;
    end if;
    v_status := v_application ->> 'status';

    if v_status = 'applied' then
      if jsonb_typeof(v_application -> 'value') is distinct from 'number'
        or (v_application ->> 'value')::numeric <= 0
        or nullif(trim(v_application ->> 'justification'), '') is null
        or nullif(trim(v_application ->> 'sourceReferenceId'), '') is null then
        raise exception 'Aplicação do fator % exige valor positivo, justificativa e referência.', v_factor_id;
      end if;
    elsif v_status = 'not_applicable' then
      if coalesce((v_factor ->> 'required')::boolean, true)
        or nullif(trim(v_application ->> 'reason'), '') is null then
        raise exception 'Fator % não pode ser omitido sem justificativa ou quando obrigatório.', v_factor_id;
      end if;
    else
      raise exception 'Status de aplicação inválido para o fator %.', v_factor_id;
    end if;
  end loop;

  if new.transaction_type = 'oferta' then
    if new.factor_offer is null or new.factor_offer <= 0
      or nullif(trim(new.factor_offer_justification), '') is null
      or nullif(trim(new.factor_offer_source_reference_id), '') is null then
      raise exception 'Oferta exige fator positivo, justificativa e referência da fonte do ajuste.';
    end if;
  elsif new.transaction_type = 'transacao' then
    if new.factor_offer_source_reference_id is not null
      or (new.factor_offer is not null and abs(new.factor_offer - 1.0) > 0.0000001) then
      raise exception 'Transação confirmada não pode receber fator de oferta.';
    end if;
  else
    raise exception 'Natureza da amostra deve ser oferta ou transação confirmada.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_validate_market_sample_factor_applications on public.market_samples;
create trigger trg_validate_market_sample_factor_applications
  before insert or update of factor_study_id, factor_applications, factor_offer,
    factor_offer_justification, factor_offer_source_reference_id, transaction_type,
    property_category, property_type, region_code, collection_date
  on public.market_samples
  for each row execute function public.validate_market_sample_factor_applications();

comment on table public.valuation_factor_studies is
  'Estudos de fatores versionados. Após confirmação profissional, snapshot e metadados são imutáveis.';
comment on column public.market_samples.factor_applications is
  'Aplicações de fatores por amostra, com status, valor, justificativa e referência; {} preserva linhas legadas.';
comment on column public.market_samples.factor_offer_source_reference_id is
  'Referência rastreável que fundamenta o fator de oferta da amostra.';

      or new.study_snapshot ->> 'id' is distinct from new.id
      or new.study_snapshot ->> 'version' is distinct from new.version
      or new.study_snapshot ->> 'sourceReferenceId' is distinct from new.source_reference_id
      or new.study_snapshot ->> 'policyReferenceId' is distinct from new.policy_reference_id
      or new.study_snapshot ->> 'propertyCategory' is distinct from new.property_category
      or new.study_snapshot ->> 'propertyType' is distinct from new.property_type
      or new.study_snapshot ->> 'validFrom' is distinct from new.valid_from::text
      or new.study_snapshot ->> 'validUntil' is distinct from new.valid_until::text
      or new.study_snapshot ->> 'aggregationRule' is distinct from new.aggregation_rule
      or new.study_snapshot ->> 'centralTendency' is distinct from new.central_tendency
      or new.study_snapshot ->> 'minimumIncludedSamples' is distinct from new.minimum_included_samples::text
      or new.study_snapshot -> 'regionCodes' is distinct from to_jsonb(new.region_codes)
      or jsonb_typeof(new.study_snapshot -> 'factors') is distinct from 'array' then
      raise exception 'Snapshot do estudo não corresponde aos metadados versionados.';
    end if;
  elsif new.confirmed_by is not null or new.confirmed_at is not null then
    raise exception 'Rascunho não pode conter dados de confirmação.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_enforce_valuation_factor_study_lifecycle on public.valuation_factor_studies;
create trigger trg_enforce_valuation_factor_study_lifecycle
  before insert or update on public.valuation_factor_studies
  for each row execute function public.enforce_valuation_factor_study_lifecycle();

alter table public.market_samples
  add column if not exists region_code text,
  add column if not exists factor_study_id text references public.valuation_factor_studies(id) on delete restrict,
  add column if not exists factor_applications jsonb not null default '{}'::jsonb,
  add column if not exists factor_offer_source_reference_id text;

alter table public.market_samples
  drop constraint if exists market_samples_factor_applications_object_check;
alter table public.market_samples
  add constraint market_samples_factor_applications_object_check
  check (jsonb_typeof(factor_applications) = 'object');

create index if not exists market_samples_factor_study_idx
  on public.market_samples (organization_id, job_id, factor_study_id)
  where factor_study_id is not null;

create or replace function public.validate_market_sample_factor_applications()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_study public.valuation_factor_studies%rowtype;
  v_factor jsonb;
  v_application jsonb;
  v_factor_id text;
  v_status text;
begin
  if new.factor_study_id is null then
    if new.factor_applications <> '{}'::jsonb or new.factor_offer_source_reference_id is not null then
      raise exception 'Aplicações de fatores exigem estudo confirmado vinculado.';
    end if;
    return new;
  end if;

  select * into v_study
  from public.valuation_factor_studies
  where id = new.factor_study_id;

  if not found or v_study.status <> 'confirmed' then
    raise exception 'Amostra só pode usar estudo de fatores confirmado.';
  end if;
  if v_study.organization_id <> new.organization_id or v_study.job_id <> new.job_id then
    raise exception 'Estudo de fatores não pertence à mesma organização e trabalho da amostra.';
  end if;
  if new.property_category is distinct from v_study.property_category
    or new.property_type is distinct from v_study.property_type
    or new.region_code is null
    or not (v_study.region_codes @> array[new.region_code]) then
    raise exception 'Amostra fora da tipologia ou abrangência regional do estudo de fatores.';
  end if;
  if new.collection_date is null then
    raise exception 'Amostra vinculada a estudo de fatores precisa de data de coleta.';
  end if;
  if jsonb_typeof(new.factor_applications) is distinct from 'object' then
    raise exception 'Aplicações de fatores devem ser um objeto JSON.';
  end if;

  for v_factor_id in select jsonb_object_keys(new.factor_applications)
  loop
    if not exists (
      select 1 from jsonb_array_elements(v_study.study_snapshot -> 'factors') f
      where f ->> 'id' = v_factor_id
    ) then
      raise exception 'Amostra contém fator não definido no estudo: %.', v_factor_id;
    end if;
  end loop;

  for v_factor in select value from jsonb_array_elements(v_study.study_snapshot -> 'factors')
  loop
    v_factor_id := v_factor ->> 'id';
    v_application := new.factor_applications -> v_factor_id;
    if v_application is null then
      raise exception 'Amostra não declarou aplicação ou não aplicabilidade do fator: %.', v_factor_id;
    end if;
    v_status := v_application ->> 'status';

    if v_status = 'applied' then
      if jsonb_typeof(v_application -> 'value') is distinct from 'number'
        or (v_application ->> 'value')::numeric <= 0
        or nullif(trim(v_application ->> 'justification'), '') is null
        or nullif(trim(v_application ->> 'sourceReferenceId'), '') is null then
        raise exception 'Aplicação do fator % exige valor positivo, justificativa e referência.', v_factor_id;
      end if;
    elsif v_status = 'not_applicable' then
      if coalesce((v_factor ->> 'required')::boolean, true)
        or nullif(trim(v_application ->> 'reason'), '') is null then
        raise exception 'Fator % não pode ser omitido sem justificativa ou quando obrigatório.', v_factor_id;
      end if;
    else
      raise exception 'Status de aplicação inválido para o fator %.', v_factor_id;
    end if;
  end loop;

  if new.transaction_type = 'oferta' then
    if new.factor_offer is null or new.factor_offer <= 0
      or nullif(trim(new.factor_offer_justification), '') is null
      or nullif(trim(new.factor_offer_source_reference_id), '') is null then
      raise exception 'Oferta exige fator positivo, justificativa e referência da fonte do ajuste.';
    end if;
  elsif new.transaction_type = 'transacao' then
    if new.factor_offer_source_reference_id is not null
      or (new.factor_offer is not null and abs(new.factor_offer - 1.0) > 0.0000001) then
      raise exception 'Transação confirmada não pode receber fator de oferta.';
    end if;
  else
    raise exception 'Natureza da amostra deve ser oferta ou transação confirmada.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_validate_market_sample_factor_applications on public.market_samples;
create trigger trg_validate_market_sample_factor_applications
  before insert or update of factor_study_id, factor_applications, factor_offer,
    factor_offer_justification, factor_offer_source_reference_id, transaction_type,
    property_category, property_type, region_code, collection_date
  on public.market_samples
  for each row execute function public.validate_market_sample_factor_applications();

comment on table public.valuation_factor_studies is
  'Estudos de fatores versionados. Após confirmação profissional, snapshot e metadados são imutáveis.';
comment on column public.market_samples.factor_applications is
  'Aplicações de fatores por amostra, com status, valor, justificativa e referência; {} preserva linhas legadas.';
comment on column public.market_samples.factor_offer_source_reference_id is
  'Referência rastreável que fundamenta o fator de oferta da amostra.';

      or new.study_snapshot ->> 'id' is distinct from new.id
      or new.study_snapshot ->> 'version' is distinct from new.version
      or new.study_snapshot ->> 'sourceReferenceId' is distinct from new.source_reference_id
      or new.study_snapshot ->> 'policyReferenceId' is distinct from new.policy_reference_id
      or new.study_snapshot ->> 'propertyCategory' is distinct from new.property_category
      or new.study_snapshot ->> 'propertyType' is distinct from new.property_type
      or new.study_snapshot ->> 'validFrom' is distinct from new.valid_from::text
      or new.study_snapshot ->> 'validUntil' is distinct from new.valid_until::text
      or new.study_snapshot ->> 'aggregationRule' is distinct from new.aggregation_rule
      or new.study_snapshot ->> 'centralTendency' is distinct from new.central_tendency
      or new.study_snapshot ->> 'minimumIncludedSamples' is distinct from new.minimum_included_samples::text
      or new.study_snapshot -> 'regionCodes' is distinct from to_jsonb(new.region_codes)
      or jsonb_typeof(new.study_snapshot -> 'factors') is distinct from 'array' then
      raise exception 'Snapshot do estudo não corresponde aos metadados versionados.';
    end if;
    for v_factor in select value from jsonb_array_elements(new.study_snapshot -> 'factors')
    loop
      if jsonb_typeof(v_factor) is distinct from 'object'
        or nullif(trim(v_factor ->> 'id'), '') is null
        or nullif(trim(v_factor ->> 'label'), '') is null
        or nullif(trim(v_factor ->> 'unit'), '') is null
        or nullif(trim(v_factor ->> 'applicability'), '') is null
        or jsonb_typeof(v_factor -> 'required') is distinct from 'boolean' then
        raise exception 'Definição de fator incompleta ou inválida no estudo confirmado.';
      end if;
    end loop;
  elsif new.confirmed_by is not null or new.confirmed_at is not null then
    raise exception 'Rascunho não pode conter dados de confirmação.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_enforce_valuation_factor_study_lifecycle on public.valuation_factor_studies;
create trigger trg_enforce_valuation_factor_study_lifecycle
  before insert or update on public.valuation_factor_studies
  for each row execute function public.enforce_valuation_factor_study_lifecycle();

alter table public.market_samples
  add column if not exists region_code text,
  add column if not exists factor_study_id text references public.valuation_factor_studies(id) on delete restrict,
  add column if not exists factor_applications jsonb not null default '{}'::jsonb,
  add column if not exists factor_offer_source_reference_id text;

alter table public.market_samples
  drop constraint if exists market_samples_factor_applications_object_check;
alter table public.market_samples
  add constraint market_samples_factor_applications_object_check
  check (jsonb_typeof(factor_applications) = 'object');

create index if not exists market_samples_factor_study_idx
  on public.market_samples (organization_id, job_id, factor_study_id)
  where factor_study_id is not null;

create or replace function public.validate_market_sample_factor_applications()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_study public.valuation_factor_studies%rowtype;
  v_factor jsonb;
  v_application jsonb;
  v_factor_id text;
  v_status text;
begin
  if new.factor_study_id is null then
    if new.factor_applications <> '{}'::jsonb or new.factor_offer_source_reference_id is not null then
      raise exception 'Aplicações de fatores exigem estudo confirmado vinculado.';
    end if;
    return new;
  end if;

  select * into v_study
  from public.valuation_factor_studies
  where id = new.factor_study_id;

  if not found or v_study.status <> 'confirmed' then
    raise exception 'Amostra só pode usar estudo de fatores confirmado.';
  end if;
  if v_study.organization_id <> new.organization_id or v_study.job_id <> new.job_id then
    raise exception 'Estudo de fatores não pertence à mesma organização e trabalho da amostra.';
  end if;
  if new.property_category is distinct from v_study.property_category
    or new.property_type is distinct from v_study.property_type
    or new.region_code is null
    or not (v_study.region_codes @> array[new.region_code]) then
    raise exception 'Amostra fora da tipologia ou abrangência regional do estudo de fatores.';
  end if;
  if new.collection_date is null then
    raise exception 'Amostra vinculada a estudo de fatores precisa de data de coleta.';
  end if;
  if jsonb_typeof(new.factor_applications) is distinct from 'object' then
    raise exception 'Aplicações de fatores devem ser um objeto JSON.';
  end if;

  for v_factor_id in select jsonb_object_keys(new.factor_applications)
  loop
    if not exists (
      select 1 from jsonb_array_elements(v_study.study_snapshot -> 'factors') f
      where f ->> 'id' = v_factor_id
    ) then
      raise exception 'Amostra contém fator não definido no estudo: %.', v_factor_id;
    end if;
  end loop;

  for v_factor in select value from jsonb_array_elements(v_study.study_snapshot -> 'factors')
  loop
    v_factor_id := v_factor ->> 'id';
    v_application := new.factor_applications -> v_factor_id;
    if v_application is null then
      raise exception 'Amostra não declarou aplicação ou não aplicabilidade do fator: %.', v_factor_id;
    end if;
    v_status := v_application ->> 'status';

    if v_status = 'applied' then
      if jsonb_typeof(v_application -> 'value') is distinct from 'number'
        or (v_application ->> 'value')::numeric <= 0
        or nullif(trim(v_application ->> 'justification'), '') is null
        or nullif(trim(v_application ->> 'sourceReferenceId'), '') is null then
        raise exception 'Aplicação do fator % exige valor positivo, justificativa e referência.', v_factor_id;
      end if;
    elsif v_status = 'not_applicable' then
      if coalesce((v_factor ->> 'required')::boolean, true)
        or nullif(trim(v_application ->> 'reason'), '') is null then
        raise exception 'Fator % não pode ser omitido sem justificativa ou quando obrigatório.', v_factor_id;
      end if;
    else
      raise exception 'Status de aplicação inválido para o fator %.', v_factor_id;
    end if;
  end loop;

  if new.transaction_type = 'oferta' then
    if new.factor_offer is null or new.factor_offer <= 0
      or nullif(trim(new.factor_offer_justification), '') is null
      or nullif(trim(new.factor_offer_source_reference_id), '') is null then
      raise exception 'Oferta exige fator positivo, justificativa e referência da fonte do ajuste.';
    end if;
  elsif new.transaction_type = 'transacao' then
    if new.factor_offer_source_reference_id is not null
      or (new.factor_offer is not null and abs(new.factor_offer - 1.0) > 0.0000001) then
      raise exception 'Transação confirmada não pode receber fator de oferta.';
    end if;
  else
    raise exception 'Natureza da amostra deve ser oferta ou transação confirmada.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_validate_market_sample_factor_applications on public.market_samples;
create trigger trg_validate_market_sample_factor_applications
  before insert or update of factor_study_id, factor_applications, factor_offer,
    factor_offer_justification, factor_offer_source_reference_id, transaction_type,
    property_category, property_type, region_code, collection_date
  on public.market_samples
  for each row execute function public.validate_market_sample_factor_applications();

comment on table public.valuation_factor_studies is
  'Estudos de fatores versionados. Após confirmação profissional, snapshot e metadados são imutáveis.';
comment on column public.market_samples.factor_applications is
  'Aplicações de fatores por amostra, com status, valor, justificativa e referência; {} preserva linhas legadas.';
comment on column public.market_samples.factor_offer_source_reference_id is
  'Referência rastreável que fundamenta o fator de oferta da amostra.';

      or new.study_snapshot ->> 'id' is distinct from new.id
      or new.study_snapshot ->> 'version' is distinct from new.version
      or new.study_snapshot ->> 'sourceReferenceId' is distinct from new.source_reference_id
      or new.study_snapshot ->> 'policyReferenceId' is distinct from new.policy_reference_id
      or new.study_snapshot ->> 'propertyCategory' is distinct from new.property_category
      or new.study_snapshot ->> 'propertyType' is distinct from new.property_type
      or new.study_snapshot ->> 'validFrom' is distinct from new.valid_from::text
      or new.study_snapshot ->> 'validUntil' is distinct from new.valid_until::text
      or new.study_snapshot ->> 'aggregationRule' is distinct from new.aggregation_rule
      or new.study_snapshot ->> 'centralTendency' is distinct from new.central_tendency
      or new.study_snapshot ->> 'minimumIncludedSamples' is distinct from new.minimum_included_samples::text
      or new.study_snapshot -> 'regionCodes' is distinct from to_jsonb(new.region_codes)
      or jsonb_typeof(new.study_snapshot -> 'factors') is distinct from 'array' then
      raise exception 'Snapshot do estudo não corresponde aos metadados versionados.';
    end if;
  elsif new.confirmed_by is not null or new.confirmed_at is not null then
    raise exception 'Rascunho não pode conter dados de confirmação.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_enforce_valuation_factor_study_lifecycle on public.valuation_factor_studies;
create trigger trg_enforce_valuation_factor_study_lifecycle
  before insert or update on public.valuation_factor_studies
  for each row execute function public.enforce_valuation_factor_study_lifecycle();

alter table public.market_samples
  add column if not exists region_code text,
  add column if not exists factor_study_id text references public.valuation_factor_studies(id) on delete restrict,
  add column if not exists factor_applications jsonb not null default '{}'::jsonb,
  add column if not exists factor_offer_source_reference_id text;

alter table public.market_samples
  drop constraint if exists market_samples_factor_applications_object_check;
alter table public.market_samples
  add constraint market_samples_factor_applications_object_check
  check (jsonb_typeof(factor_applications) = 'object');

create index if not exists market_samples_factor_study_idx
  on public.market_samples (organization_id, job_id, factor_study_id)
  where factor_study_id is not null;

create or replace function public.validate_market_sample_factor_applications()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_study public.valuation_factor_studies%rowtype;
  v_factor jsonb;
  v_application jsonb;
  v_factor_id text;
  v_status text;
begin
  if new.factor_study_id is null then
    if new.factor_applications <> '{}'::jsonb or new.factor_offer_source_reference_id is not null then
      raise exception 'Aplicações de fatores exigem estudo confirmado vinculado.';
    end if;
    return new;
  end if;

  select * into v_study
  from public.valuation_factor_studies
  where id = new.factor_study_id;

  if not found or v_study.status <> 'confirmed' then
    raise exception 'Amostra só pode usar estudo de fatores confirmado.';
  end if;
  if v_study.organization_id <> new.organization_id or v_study.job_id <> new.job_id then
    raise exception 'Estudo de fatores não pertence à mesma organização e trabalho da amostra.';
  end if;
  if new.property_category is distinct from v_study.property_category
    or new.property_type is distinct from v_study.property_type
    or new.region_code is null
    or not (v_study.region_codes @> array[new.region_code]) then
    raise exception 'Amostra fora da tipologia ou abrangência regional do estudo de fatores.';
  end if;
  if new.collection_date is null then
    raise exception 'Amostra vinculada a estudo de fatores precisa de data de coleta.';
  end if;
  if jsonb_typeof(new.factor_applications) is distinct from 'object' then
    raise exception 'Aplicações de fatores devem ser um objeto JSON.';
  end if;

  for v_factor_id in select jsonb_object_keys(new.factor_applications)
  loop
    if not exists (
      select 1 from jsonb_array_elements(v_study.study_snapshot -> 'factors') f
      where f ->> 'id' = v_factor_id
    ) then
      raise exception 'Amostra contém fator não definido no estudo: %.', v_factor_id;
    end if;
  end loop;

  for v_factor in select value from jsonb_array_elements(v_study.study_snapshot -> 'factors')
  loop
    v_factor_id := v_factor ->> 'id';
    v_application := new.factor_applications -> v_factor_id;
    if v_application is null then
      raise exception 'Amostra não declarou aplicação ou não aplicabilidade do fator: %.', v_factor_id;
    end if;
    v_status := v_application ->> 'status';

    if v_status = 'applied' then
      if jsonb_typeof(v_application -> 'value') is distinct from 'number'
        or (v_application ->> 'value')::numeric <= 0
        or nullif(trim(v_application ->> 'justification'), '') is null
        or nullif(trim(v_application ->> 'sourceReferenceId'), '') is null then
        raise exception 'Aplicação do fator % exige valor positivo, justificativa e referência.', v_factor_id;
      end if;
    elsif v_status = 'not_applicable' then
      if coalesce((v_factor ->> 'required')::boolean, true)
        or nullif(trim(v_application ->> 'reason'), '') is null then
        raise exception 'Fator % não pode ser omitido sem justificativa ou quando obrigatório.', v_factor_id;
      end if;
    else
      raise exception 'Status de aplicação inválido para o fator %.', v_factor_id;
    end if;
  end loop;

  if new.transaction_type = 'oferta' then
    if new.factor_offer is null or new.factor_offer <= 0
      or nullif(trim(new.factor_offer_justification), '') is null
      or nullif(trim(new.factor_offer_source_reference_id), '') is null then
      raise exception 'Oferta exige fator positivo, justificativa e referência da fonte do ajuste.';
    end if;
  elsif new.transaction_type = 'transacao' then
    if new.factor_offer_source_reference_id is not null
      or (new.factor_offer is not null and abs(new.factor_offer - 1.0) > 0.0000001) then
      raise exception 'Transação confirmada não pode receber fator de oferta.';
    end if;
  else
    raise exception 'Natureza da amostra deve ser oferta ou transação confirmada.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_validate_market_sample_factor_applications on public.market_samples;
create trigger trg_validate_market_sample_factor_applications
  before insert or update of factor_study_id, factor_applications, factor_offer,
    factor_offer_justification, factor_offer_source_reference_id, transaction_type,
    property_category, property_type, region_code, collection_date
  on public.market_samples
  for each row execute function public.validate_market_sample_factor_applications();

comment on table public.valuation_factor_studies is
  'Estudos de fatores versionados. Após confirmação profissional, snapshot e metadados são imutáveis.';
comment on column public.market_samples.factor_applications is
  'Aplicações de fatores por amostra, com status, valor, justificativa e referência; {} preserva linhas legadas.';
comment on column public.market_samples.factor_offer_source_reference_id is
  'Referência rastreável que fundamenta o fator de oferta da amostra.';
