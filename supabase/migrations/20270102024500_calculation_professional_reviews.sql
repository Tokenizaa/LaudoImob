-- Append-only professional review ledger for immutable deterministic calculation snapshots.
create table if not exists public.calculation_reviews (
  id text primary key,
  organization_id text not null,
  job_id text not null,
  calculation_id text not null references public.calculations(id) on delete restrict,
  decision text not null check (decision in ('approved','rejected','returned_for_correction')),
  rationale text not null check (char_length(btrim(rationale)) >= 20),
  reviewer_name text not null check (char_length(btrim(reviewer_name)) >= 3),
  reviewer_council text not null check (char_length(btrim(reviewer_council)) >= 2),
  reviewer_registration text not null check (char_length(btrim(reviewer_registration)) >= 2),
  input_fingerprint text not null check (input_fingerprint ~ '^sha256:[0-9a-f]{64}$'),
  output_fingerprint text not null check (output_fingerprint ~ '^sha256:[0-9a-f]{64}$'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists calculation_reviews_latest_idx
  on public.calculation_reviews (organization_id, job_id, calculation_id, created_at desc, id desc);

alter table public.calculation_reviews enable row level security;

create policy calculation_reviews_select_org
  on public.calculation_reviews for select to authenticated
  using (public.is_active_org_member(organization_id));

create policy calculation_reviews_insert_authorized
  on public.calculation_reviews for insert to authenticated
  with check (
    public.has_org_permission(organization_id, 'valuation.execute')
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.professionals p
      where p.organization_id = calculation_reviews.organization_id
        and p.linked_user_id = (select auth.uid())
        and p.deleted_at is null
        and lower(trim(p.name)) = lower(trim(calculation_reviews.reviewer_name))
        and p.council_type = calculation_reviews.reviewer_council
        and trim(p.registration_number) = trim(calculation_reviews.reviewer_registration)
    )
    and exists (
      select 1 from public.calculations c
      where c.id = calculation_id
        and c.organization_id = calculation_reviews.organization_id
        and c.job_id = calculation_reviews.job_id
        and c.input_snapshot is not null
        and c.run_status = 'pending_review'
        and c.input_fingerprint = calculation_reviews.input_fingerprint
        and c.output_fingerprint = calculation_reviews.output_fingerprint
    )
  );

revoke all on public.calculation_reviews from anon, authenticated, service_role;
grant select, insert on public.calculation_reviews to authenticated;
grant select on public.calculation_reviews to service_role;

create or replace function public.reject_calculation_review_mutation()
returns trigger
language plpgsql
set search_path = ''
as $review$
begin
  raise exception 'Professional calculation reviews are append-only.';
end;
$review$;

drop trigger if exists trg_calculation_reviews_append_only on public.calculation_reviews;
create trigger trg_calculation_reviews_append_only
  before update or delete on public.calculation_reviews
  for each row execute function public.reject_calculation_review_mutation();

-- Keep the immutable calculation row untouched; the latest signed review is a separate append-only event.
create or replace function public.require_current_calculation_snapshot_before_issue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs;
  v_calc public.calculations;
  v_review public.calculation_reviews;
  v_property public.properties;
  v_decision public.methodology_decisions;
  v_report public.reports;
  v_report_file public.report_files;
  v_report_updated_at timestamptz;
  v_report_id text;
  v_version_number integer;
  v_invalidated_at timestamptz;
  v_revalidated_at timestamptz;
begin
  if new.status not in ('emitido', 'retificado') then return new; end if;
  if tg_table_name = 'reports' then
    v_report_id := to_jsonb(new)->>'id';
    v_version_number := nullif(to_jsonb(new)->>'active_version', '')::integer;
  else
    v_report_id := to_jsonb(new)->>'report_id';
    v_version_number := nullif(to_jsonb(new)->>'version_number', '')::integer;
  end if;
  if v_report_id is null or v_version_number is null then raise exception 'A emissão exige versão de laudo identificável.'; end if;
  if tg_table_name = 'reports' then
    if tg_op = 'UPDATE' then v_report_updated_at := old.updated_at; else v_report_updated_at := new.updated_at; end if;
  else
    select * into v_report from public.reports where id = v_report_id and organization_id = new.organization_id;
    v_report_updated_at := v_report.updated_at;
  end if;
  if v_report_updated_at is null then raise exception 'A emissão exige timestamp verificável da versão do laudo.'; end if;
  select * into v_job from public.jobs
    where id = new.job_id and organization_id = new.organization_id;
  if v_job.id is null then raise exception 'O trabalho técnico vinculado ao laudo não existe na organização.'; end if;
  if v_job.valuation_method is null then raise exception 'A emissão exige método de avaliação formalmente definido no trabalho técnico.'; end if;

  select * into v_calc from public.calculations
    where organization_id = new.organization_id and job_id = new.job_id
    order by version_number desc limit 1;
  if v_calc.id is null then raise exception 'A emissão exige memória de cálculo.'; end if;
  if v_job.valuation_method is distinct from v_calc.method
    or v_job.reference_date is distinct from v_calc.reference_date then
    raise exception 'O método ou a data-base do trabalho mudou após a memória de cálculo.';
  end if;
  if v_calc.methodology_decision_id is null then
    raise exception 'A emissão exige decisão metodológica profissional vinculada.';
  end if;
  select * into v_decision from public.methodology_decisions
    where id = v_calc.methodology_decision_id
      and organization_id = new.organization_id
      and job_id = new.job_id;
  if v_decision.id is null or v_decision.decision_status <> 'confirmed'
    or v_decision.method_id is distinct from v_calc.method then
    raise exception 'A decisão metodológica vinculada não está confirmada ou não corresponde ao método calculado.';
  end if;
  select max(created_at) filter (where event_type = 'invalidated'),
         max(created_at) filter (where event_type = 'revalidated')
    into v_invalidated_at, v_revalidated_at
    from public.methodology_decision_events
    where decision_id = v_decision.id;
  if v_invalidated_at is not null
    and (v_revalidated_at is null or v_invalidated_at > v_revalidated_at) then
    raise exception 'A decisão metodológica foi invalidada após a execução do cálculo.';
  end if;
  if v_job.property_id is null then raise exception 'A emissão exige imóvel vinculado ao trabalho.'; end if;
  select * into v_property from public.properties
    where id = v_job.property_id and organization_id = new.organization_id;
  if v_property.id is null
    or v_calc.input_snapshot->'input'->'propertySnapshot'->>'id' is distinct from v_property.id
    or nullif(v_calc.input_snapshot->'input'->'propertySnapshot'->>'updatedAt', '')::timestamptz is distinct from v_property.updated_at then
    raise exception 'O imóvel foi alterado após a memória de cálculo. Gere nova versão e solicite nova revisão.';
  end if;
  if v_calc.input_snapshot is null
    or v_calc.run_status <> 'pending_review'
    or v_calc.input_fingerprint !~ '^sha256:[0-9a-f]{64}$'
    or v_calc.output_fingerprint !~ '^sha256:[0-9a-f]{64}$'
    or v_calc.input_snapshot->>'methodId' is distinct from v_calc.method
    or v_calc.input_snapshot->>'engineId' is distinct from v_calc.engine_id
    or v_calc.input_snapshot->>'engineVersion' is distinct from v_calc.engine_version
    then raise exception 'A emissão exige snapshot determinístico íntegro do motor ativo.'; end if;

  select * into v_review from public.calculation_reviews
    where organization_id = new.organization_id and job_id = new.job_id and calculation_id = v_calc.id
    order by created_at desc, id desc limit 1;
  if v_review.id is null or v_review.decision <> 'approved'
    or v_review.input_fingerprint is distinct from v_calc.input_fingerprint
    or v_review.output_fingerprint is distinct from v_calc.output_fingerprint then
    raise exception 'A emissão exige aprovação profissional vigente vinculada aos fingerprints da memória atual.'; end if;

  if v_calc.method = 'comparativo_direto' then
    if jsonb_typeof(v_calc.input_snapshot->'input'->'marketSampleSnapshots') is distinct from 'array' then
      raise exception 'A memória comparativa não preservou os snapshots integrais das amostras utilizadas.';
    end if;
    if jsonb_array_length(v_calc.input_snapshot->'input'->'marketSampleSnapshots') = 0 then
      raise exception 'A memória comparativa não possui amostras vinculadas.';
    end if;
    if exists (
      select 1
      from jsonb_array_elements(v_calc.input_snapshot->'input'->'marketSampleSnapshots') as saved(item)
      left join public.market_samples current_sample
        on current_sample.id = saved.item->>'id'
        and current_sample.organization_id = new.organization_id
        and current_sample.job_id = new.job_id
      where current_sample.id is null
        or current_sample.snapshot_sha256 is distinct from saved.item->>'snapshotSha256'
        or current_sample.area_type is distinct from saved.item->>'areaType'
        or current_sample.transaction_type is distinct from saved.item->>'transactionType'
        or current_sample.total_price is distinct from (saved.item->>'totalPrice')::numeric
        or current_sample.area is distinct from (saved.item->>'area')::numeric
        or current_sample.factor_offer is distinct from (saved.item->>'factorOffer')::numeric
        or current_sample.factor_offer_justification is distinct from saved.item->>'factorOfferJustification'
        or current_sample.factor_offer_source_reference_id is distinct from saved.item->>'factorOfferSourceReferenceId'
        or current_sample.factor_study_id is distinct from saved.item->>'factorStudyId'
        or current_sample.region_code is distinct from saved.item->>'regionCode'
        or current_sample.property_category is distinct from saved.item->>'propertyCategory'
        or current_sample.property_type is distinct from saved.item->>'propertyType'
        or current_sample.excluded is distinct from coalesce((saved.item->>'excluded')::boolean, false)
        or current_sample.factor_applications is distinct from coalesce(saved.item->'factorApplications', '{}'::jsonb)
    ) then
      raise exception 'Uma amostra, evidência ou aplicação de fatores foi alterada após a memória. Gere nova versão e solicite nova revisão.';
    end if;
  end if;

  if v_calc.warnings is not null and cardinality(v_calc.warnings) > 0 then
    raise exception 'A memória de cálculo possui alertas técnicos não resolvidos.'; end if;

  select * into v_report_file from public.report_files
    where organization_id = new.organization_id and report_id = v_report_id
      and report_version = v_version_number and format = 'pdf'
    limit 1;
  if v_report_file.id is null
    or v_report_file.generation_metadata->>'calculationId' is distinct from v_calc.id
    or v_report_file.generation_metadata->>'inputFingerprint' is distinct from v_calc.input_fingerprint
    or v_report_file.generation_metadata->>'outputFingerprint' is distinct from v_calc.output_fingerprint
    or nullif(v_report_file.generation_metadata->>'reportUpdatedAt', '')::timestamptz is distinct from v_report_updated_at then
    raise exception 'O PDF foi gerado a partir de memória diferente da última memória determinística revisada.';
  end if;

  return new;
end;
$$;

comment on table public.calculation_reviews is
  'Livro append-only de revisão profissional, separado da memória determinística imutável.';


revoke all on function public.reject_calculation_review_mutation() from public, anon, authenticated;
revoke all on function public.require_current_calculation_snapshot_before_issue() from public, anon, authenticated;

-- Only the atomic RPC may create version-ledger entries; the report row cannot advance without its matching version.
revoke insert, update, delete on public.report_versions from anon, authenticated;
grant select on public.report_versions to authenticated;

create or replace function public.require_report_version_ledger_before_report_status_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $report_ledger$
declare
  v_version public.report_versions;
begin
  if new.status not in ('emitido', 'retificado') then return new; end if;
  if tg_op = 'UPDATE' and new.status = old.status and new.active_version = old.active_version then return new; end if;
  select * into v_version from public.report_versions
    where organization_id = new.organization_id and job_id = new.job_id
      and report_id = new.id and version_number = new.active_version and status = new.status
    limit 1;
  if v_version.id is null or v_version.issued_by is distinct from auth.uid() then
    raise exception 'O status do laudo só pode avançar pela RPC atômica com versão correspondente emitida pelo profissional autenticado.';
  end if;
  return new;
end;
$report_ledger$;

revoke all on function public.require_report_version_ledger_before_report_status_update() from public, anon, authenticated;
drop trigger if exists trg_require_report_version_ledger_before_report_status_update on public.reports;
create trigger trg_require_report_version_ledger_before_report_status_update
  before insert or update of status, active_version on public.reports
  for each row execute function public.require_report_version_ledger_before_report_status_update();

-- The same gate protects both the version ledger and the report's visible status.
drop trigger if exists trg_require_current_calculation_snapshot_before_issue on public.report_versions;
create trigger trg_require_current_calculation_snapshot_before_issue
  before insert or update of status on public.report_versions
  for each row execute function public.require_current_calculation_snapshot_before_issue();

drop trigger if exists trg_require_current_calculation_snapshot_before_issue on public.reports;
create trigger trg_require_current_calculation_snapshot_before_issue
  before insert or update of status on public.reports
  for each row execute function public.require_current_calculation_snapshot_before_issue();


-- The private Storage object must exist at the exact provenance path before a version can be issued.
create or replace function public.require_report_pdf_storage_object_before_issue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $pdf_storage$
declare
  v_file public.report_files;
  v_report_id text;
  v_version_number integer;
  v_org_id text := to_jsonb(new)->>'organization_id';
begin
  if new.status not in ('emitido', 'retificado') then return new; end if;
  if tg_table_name = 'reports' then
    v_report_id := to_jsonb(new)->>'id';
    v_version_number := nullif(to_jsonb(new)->>'active_version', '')::integer;
  else
    v_report_id := to_jsonb(new)->>'report_id';
    v_version_number := nullif(to_jsonb(new)->>'version_number', '')::integer;
  end if;
  if v_report_id is null or v_version_number is null then
    raise exception 'A emissão exige identificador e número de versão válidos.';
  end if;
  select * into v_file from public.report_files
    where organization_id = v_org_id and report_id = v_report_id
      and report_version = v_version_number and format = 'pdf'
    limit 1;
  if v_file.id is null or v_file.storage_bucket <> 'reports' or v_file.storage_path is null
    or v_file.sha256 is null or v_file.input_sha256 is null or v_file.engine_version is null then
    raise exception 'A emissão exige PDF original com proveniência completa no bucket privado de relatórios.';
  end if;
  if not exists (
    select 1 from storage.objects object
    where object.bucket_id = v_file.storage_bucket and object.name = v_file.storage_path
      and public.storage_org_id(object.name) = v_org_id
  ) then
    raise exception 'O objeto PDF original não existe no Storage privado da organização.';
  end if;
  return new;
end;
$pdf_storage$;

revoke all on function public.require_report_pdf_storage_object_before_issue() from public, anon, authenticated;
drop trigger if exists trg_require_report_pdf_storage_object_before_issue on public.report_versions;
create trigger trg_require_report_pdf_storage_object_before_issue
  before insert or update of status on public.report_versions
  for each row execute function public.require_report_pdf_storage_object_before_issue();

drop trigger if exists trg_require_report_pdf_storage_object_before_issue on public.reports;
create trigger trg_require_report_pdf_storage_object_before_issue
  before insert or update of status on public.reports
  for each row execute function public.require_report_pdf_storage_object_before_issue();

-- Only the registered responsible professional for this job may issue or rectify its report.
create or replace function public.require_linked_responsible_professional_before_issue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $responsible$
declare
  v_job public.jobs;
  v_professional public.professionals;
  v_report public.reports;
  v_report_id text;
  v_responsible_name text;
  v_responsible_council text;
begin
  if new.status not in ('emitido', 'retificado') then return new; end if;
  if tg_table_name = 'reports' then
    v_report_id := to_jsonb(new)->>'id';
    v_responsible_name := to_jsonb(new)->>'responsible_name';
    v_responsible_council := to_jsonb(new)->>'responsible_council';
  else
    v_report_id := to_jsonb(new)->>'report_id';
    select * into v_report from public.reports
      where id = v_report_id and organization_id = new.organization_id;
    v_responsible_name := v_report.responsible_name;
    v_responsible_council := v_report.responsible_council;
  end if;
  select * into v_job from public.jobs
    where id = new.job_id and organization_id = new.organization_id;
  if v_job.id is null or v_job.responsible_prof_id is null then
    raise exception 'A emissão exige profissional responsável formalmente vinculado ao trabalho técnico.';
  end if;
  select * into v_professional from public.professionals
    where id = v_job.responsible_prof_id
      and organization_id = new.organization_id
      and linked_user_id = auth.uid()
      and deleted_at is null;
  if v_professional.id is null then
    raise exception 'Somente o profissional responsável vinculado à conta autenticada pode emitir ou retificar este laudo.';
  end if;
  if nullif(btrim(v_responsible_name), '') is null or nullif(btrim(v_professional.name), '') is null
    or position(lower(btrim(v_professional.name)) in lower(btrim(v_responsible_name))) = 0 then
    raise exception 'O nome do responsável no laudo deve corresponder ao profissional responsável cadastrado.';
  end if;
  if nullif(btrim(v_responsible_council), '') is null or nullif(btrim(v_professional.council_type), '') is null
    or position(lower(btrim(v_professional.council_type)) in lower(btrim(v_responsible_council))) = 0 then
    raise exception 'O conselho profissional informado no laudo deve corresponder ao cadastro do responsável.';
  end if;
  if tg_table_name = 'report_versions' and (to_jsonb(new)->>'issued_by') is distinct from auth.uid()::text then
    raise exception 'O emissor da versão deve corresponder ao profissional responsável autenticado.';
  end if;
  return new;
end;
$responsible$;

revoke all on function public.require_linked_responsible_professional_before_issue() from public, anon, authenticated;

drop trigger if exists trg_require_linked_responsible_professional_before_issue on public.report_versions;
create trigger trg_require_linked_responsible_professional_before_issue
  before insert or update of status on public.report_versions
  for each row execute function public.require_linked_responsible_professional_before_issue();

drop trigger if exists trg_require_linked_responsible_professional_before_issue on public.reports;
create trigger trg_require_linked_responsible_professional_before_issue
  before insert or update of status on public.reports
  for each row execute function public.require_linked_responsible_professional_before_issue();

-- Cost methods are supported by the active engine and the methodology catalog.
alter table public.jobs drop constraint if exists jobs_valuation_method_check;
alter table public.jobs add constraint jobs_valuation_method_check
  check (valuation_method is null or valuation_method = any (array[
    'comparativo_direto',
    'evolutivo',
    'involutivo',
    'capitalizacao_renda',
    'comparacao_direta_custo',
    'quantificacao_custo'
  ]::text[]));
