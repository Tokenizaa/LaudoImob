alter table public.calculations
  drop constraint if exists calculations_deterministic_snapshot_shape_check;
alter table public.calculations
  add constraint calculations_deterministic_snapshot_shape_check
  check (
    input_snapshot is null
    or (
      jsonb_typeof(input_snapshot) = 'object'
      and input_snapshot ?& array[
        'contractVersion','canonicalizationVersion','hashAlgorithm','engineId','engineVersion',
        'modelId','modelVersion','methodId','methodologyCatalogVersion','referenceDate',
        'input','references','humanDecisions'
      ]
      and jsonb_typeof(input_snapshot->'input') <> 'null'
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
      and input_fingerprint is not null and input_fingerprint ~ '^sha256:[0-9a-f]{64}$'
      and output_fingerprint is not null and output_fingerprint ~ '^sha256:[0-9a-f]{64}$'
      and jsonb_typeof(input_references) = 'array'
      and jsonb_typeof(human_decisions) = 'array'
      and jsonb_typeof(calculation_steps) = 'array'
      and jsonb_typeof(input_snapshot->'references') = 'array'
      and jsonb_typeof(input_snapshot->'humanDecisions') = 'array'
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
