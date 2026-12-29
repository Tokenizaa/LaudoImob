alter table public.calculations
  add column if not exists calculation_contract_version text,
  add column if not exists canonicalization_version text,
  add column if not exists hash_algorithm text,
  add column if not exists engine_id text,
  add column if not exists engine_version text,
  add column if not exists model_id text,
  add column if not exists model_version text,
  add column if not exists methodology_catalog_version text,
  add column if not exists reference_date date,
  add column if not exists executed_at timestamptz,
  add column if not exists run_status text,
  add column if not exists input_fingerprint text,
  add column if not exists output_fingerprint text,
  add column if not exists input_snapshot jsonb,
  add column if not exists input_references jsonb not null default '[]'::jsonb,
  add column if not exists human_decisions jsonb not null default '[]'::jsonb,
  add column if not exists calculation_steps jsonb not null default '[]'::jsonb;

alter table public.calculations
  drop constraint if exists calculations_run_status_check;
alter table public.calculations
  add constraint calculations_run_status_check
  check (run_status is null or run_status in ('calculated','pending_review','reviewed','invalidated','superseded'));

alter table public.calculations
  drop constraint if exists calculations_deterministic_snapshot_shape_check;
alter table public.calculations
  add constraint calculations_deterministic_snapshot_shape_check
  check (
    input_snapshot is null
    or (
      jsonb_typeof(input_snapshot) = 'object'
      and calculation_contract_version is not null
      and canonicalization_version is not null
      and hash_algorithm = 'SHA-256'
      and engine_id is not null and char_length(btrim(engine_id)) > 0
      and engine_version is not null and char_length(btrim(engine_version)) > 0
      and model_id is not null and char_length(btrim(model_id)) > 0
      and model_version is not null and char_length(btrim(model_version)) > 0
      and methodology_catalog_version is not null
      and reference_date is not null
      and executed_at is not null
      and run_status is not null
      and input_fingerprint ~ '^sha256:[0-9a-f]{64}$'
      and output_fingerprint ~ '^sha256:[0-9a-f]{64}$'
      and jsonb_typeof(input_references) = 'array'
      and jsonb_typeof(human_decisions) = 'array'
      and jsonb_typeof(calculation_steps) = 'array'
      and input_snapshot->>'contractVersion' = calculation_contract_version
      and input_snapshot->>'canonicalizationVersion' = canonicalization_version
      and input_snapshot->>'hashAlgorithm' = hash_algorithm
      and input_snapshot->>'engineId' = engine_id
      and input_snapshot->>'engineVersion' = engine_version
      and input_snapshot->>'modelId' = model_id
      and input_snapshot->>'modelVersion' = model_version
      and input_snapshot->>'methodId' = method
      and input_snapshot->>'methodologyCatalogVersion' = methodology_catalog_version
      and input_snapshot->>'referenceDate' = reference_date::text
      and input_snapshot->'references' = input_references
      and input_snapshot->'humanDecisions' = human_decisions
    )
  );

create or replace function public.prevent_calculation_snapshot_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.input_snapshot is not null and (
    new.input_snapshot is distinct from old.input_snapshot
    or new.input_references is distinct from old.input_references
    or new.human_decisions is distinct from old.human_decisions
    or new.calculation_steps is distinct from old.calculation_steps
    or new.input_fingerprint is distinct from old.input_fingerprint
    or new.output_fingerprint is distinct from old.output_fingerprint
    or new.calculation_contract_version is distinct from old.calculation_contract_version
    or new.canonicalization_version is distinct from old.canonicalization_version
    or new.hash_algorithm is distinct from old.hash_algorithm
    or new.engine_id is distinct from old.engine_id
    or new.engine_version is distinct from old.engine_version
    or new.model_id is distinct from old.model_id
    or new.model_version is distinct from old.model_version
    or new.methodology_catalog_version is distinct from old.methodology_catalog_version
    or new.reference_date is distinct from old.reference_date
    or new.executed_at is distinct from old.executed_at
    or new.run_status is distinct from old.run_status
  ) then
    raise exception 'Snapshot determinístico é imutável. Registre uma nova versão de cálculo.';
  end if;
  return new;
end;
$$;

drop trigger if exists calculations_snapshot_immutable on public.calculations;
create trigger calculations_snapshot_immutable
before update on public.calculations
for each row execute function public.prevent_calculation_snapshot_mutation();

comment on column public.calculations.input_snapshot is 'Snapshot integral e canônico das entradas que originaram esta versão de cálculo.';
comment on column public.calculations.input_fingerprint is 'SHA-256 do snapshot de entrada canonizado (prefixo sha256:).';
comment on column public.calculations.output_fingerprint is 'SHA-256 dos resultados persistidos em results.';
comment on column public.calculations.calculation_steps is 'Memória de cálculo ordenada, com expressões, valores, unidades e referências de origem.';
comment on column public.calculations.methodology_catalog_version is 'Versão imutável do catálogo metodológico utilizada na decisão que autorizou o cálculo.';
