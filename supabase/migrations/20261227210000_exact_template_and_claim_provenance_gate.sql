-- Resolve the exact historical template revision and require section-level provenance.
CREATE OR REPLACE FUNCTION public.require_report_pdf_before_issue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $body$
DECLARE
  v_file public.report_files;
  v_report public.reports;
  v_job public.jobs;
  v_property public.properties;
  v_client public.clients;
  v_calc public.calculations;
  v_template public.report_templates;
  v_template_sections jsonb;
  v_historical_template jsonb;
  v_sample_count integer := 0;
  v_findings_count integer := 0;
  v_photos_count integer := 0;
  v_invalid_sections boolean := false;
  v_missing_template_sections boolean := false;
  v_missing_provenance boolean := false;
BEGIN
  SELECT * INTO v_file
  FROM public.report_files rf
  WHERE rf.organization_id = NEW.organization_id
    AND rf.report_id = NEW.report_id
    AND rf.report_version = NEW.version_number
    AND rf.format = 'pdf'
    AND rf.storage_path IS NOT NULL
    AND rf.sha256 IS NOT NULL
    AND rf.input_sha256 IS NOT NULL
    AND rf.engine_version IS NOT NULL
  LIMIT 1;

  IF v_file.id IS NULL THEN
    RAISE EXCEPTION 'A versão do laudo exige PDF original armazenado, hash de saída e proveniência de entrada antes da emissão.';
  END IF;

  IF jsonb_typeof(v_file.generation_metadata->'claimLedger') <> 'array' THEN
    RAISE EXCEPTION 'A emissão exige um registro de proveniência por seção do laudo.';
  END IF;

  SELECT * INTO v_report
  FROM public.reports
  WHERE id = NEW.report_id AND organization_id = NEW.organization_id
  FOR UPDATE;

  IF v_report.id IS NULL THEN
    RAISE EXCEPTION 'Relatório não encontrado para validação técnica.';
  END IF;

  SELECT * INTO v_job
  FROM public.jobs
  WHERE id = NEW.job_id AND organization_id = NEW.organization_id;

  IF v_job.id IS NULL OR v_job.property_id IS NULL OR v_job.client_id IS NULL THEN
    RAISE EXCEPTION 'O trabalho precisa estar vinculado a um cliente e a um imóvel.';
  END IF;

  SELECT * INTO v_property FROM public.properties
  WHERE id = v_job.property_id AND organization_id = NEW.organization_id;
  SELECT * INTO v_client FROM public.clients
  WHERE id = v_job.client_id AND organization_id = NEW.organization_id;

  IF v_property.id IS NULL OR v_client.id IS NULL THEN
    RAISE EXCEPTION 'Cliente ou imóvel vinculado não foi encontrado.';
  END IF;

  IF COALESCE(v_job.is_demo, false) OR COALESCE(v_property.is_demo, false) OR COALESCE(v_client.is_demo, false) THEN
    RAISE EXCEPTION 'Registros demonstrativos não podem originar laudo técnico emitido.';
  END IF;

  IF NULLIF(trim(v_client.name), '') IS NULL
     OR NULLIF(trim(v_job.objective), '') IS NULL
     OR NULLIF(trim(v_job.purpose), '') IS NULL
     OR v_job.reference_date IS NULL THEN
    RAISE EXCEPTION 'Contratante, objetivo, finalidade e data de referência são obrigatórios.';
  END IF;

  IF NULLIF(trim(v_report.responsible_name), '') IS NULL
     OR NULLIF(trim(v_report.responsible_council), '') IS NULL
     OR NULLIF(trim(COALESCE(v_report.art_rrt_number, v_job.art_rrt_number, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Responsável técnico, registro profissional e ART/RRT são obrigatórios.';
  END IF;

  IF NULLIF(trim(v_property.city), '') IS NULL
     OR NULLIF(trim(v_property.state), '') IS NULL
     OR (COALESCE(v_property.private_area, 0) <= 0
        AND COALESCE(v_property.built_area, 0) <= 0
        AND COALESCE(v_property.land_area, 0) <= 0
        AND COALESCE(v_property.rural_area_ha, 0) <= 0) THEN
    RAISE EXCEPTION 'Caracterização locacional e ao menos uma área técnica válida são obrigatórias.';
  END IF;

  SELECT * INTO v_template
  FROM public.report_templates
  WHERE organization_id = NEW.organization_id
    AND (
      id = v_report.template_id
      OR (source_type = 'nativo' AND modality = v_job.modality)
    )
  ORDER BY CASE WHEN id = v_report.template_id THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_template.id IS NULL THEN
    RAISE EXCEPTION 'Modelo documental versionado não encontrado para este trabalho.';
  END IF;

  IF v_template.version = v_report.template_version THEN
    v_template_sections := v_template.sections;
  ELSE
    SELECT snapshot INTO v_historical_template
    FROM public.report_template_versions
    WHERE organization_id = NEW.organization_id
      AND template_id = v_template.id
      AND template_version = v_report.template_version
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_historical_template IS NULL THEN
      RAISE EXCEPTION 'A versão histórica do modelo documental não está preservada.';
    END IF;
    v_template_sections := v_historical_template->'sections';
  END IF;

  IF jsonb_typeof(v_report.sections) <> 'array' OR jsonb_array_length(v_report.sections) = 0 THEN
    RAISE EXCEPTION 'O laudo precisa conter seções técnicas estruturadas.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_report.sections) AS section
    LEFT JOIN LATERAL (
      SELECT template_section->>'content' AS guidance
      FROM jsonb_array_elements(COALESCE(v_template_sections, '[]'::jsonb)) AS template_section
      WHERE template_section->>'id' = section->>'id'
      LIMIT 1
    ) AS template_match ON true
    WHERE COALESCE((section->>'required')::boolean, true)
      AND (
        NULLIF(trim(section->>'content'), '') IS NULL
        OR (template_match.guidance IS NOT NULL AND trim(section->>'content') = trim(template_match.guidance))
        OR lower(trim(section->>'content')) ~ '^(conteúdo em elaboração|preencher|descrever|informar)\y'
      )
  ) INTO v_invalid_sections;

  IF v_invalid_sections THEN
    RAISE EXCEPTION 'Há seções obrigatórias vazias ou ainda preenchidas apenas com orientações do modelo.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_template_sections, '[]'::jsonb)) AS template_section
    WHERE COALESCE((template_section->>'required')::boolean, true)
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_report.sections) AS section
        WHERE section->>'id' = template_section->>'id'
      )
  ) INTO v_missing_template_sections;

  IF v_missing_template_sections THEN
    RAISE EXCEPTION 'O laudo não contém todas as seções obrigatórias da versão do modelo selecionado.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_report.sections) AS section
    WHERE NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_file.generation_metadata->'claimLedger') AS ledger
      WHERE ledger->>'sectionId' = section->>'id'
    )
  ) INTO v_missing_provenance;

  IF v_missing_provenance THEN
    RAISE EXCEPTION 'Há seções sem rastreabilidade de origem no registro de proveniência.';
  END IF;

  IF v_job.modality LIKE 'avaliacao%' THEN
    IF NULLIF(trim(v_job.valuation_method), '') IS NULL THEN
      RAISE EXCEPTION 'Método de avaliação não definido.';
    END IF;

    SELECT * INTO v_calc
    FROM public.calculations
    WHERE organization_id = NEW.organization_id AND job_id = NEW.job_id
    ORDER BY version_number DESC
    LIMIT 1;

    IF v_calc.id IS NULL
       OR v_calc.method <> v_job.valuation_method
       OR COALESCE(v_calc.estimated_value, 0) <= 0 THEN
      RAISE EXCEPTION 'A avaliação exige memória de cálculo versionada, válida e compatível com o método do trabalho.';
    END IF;

    IF v_job.valuation_method = 'comparativo_direto' THEN
      IF COALESCE(v_calc.estimated_unit_value, 0) <= 0 THEN
        RAISE EXCEPTION 'A memória do método comparativo exige valor unitário calculado válido.';
      END IF;

      SELECT count(DISTINCT COALESCE(
        NULLIF(lower(trim(listing_url)), ''),
        CASE
          WHEN NULLIF(trim(external_id), '') IS NOT NULL
            THEN lower(COALESCE(NULLIF(trim(provider_id), ''), source) || ':' || trim(external_id))
          ELSE lower(concat_ws('|', source, address, latitude::text, longitude::text, total_price::text, area::text))
        END
      ))
      INTO v_sample_count
      FROM public.market_samples
      WHERE organization_id = NEW.organization_id
        AND job_id = NEW.job_id
        AND COALESCE(excluded, false) = false
        AND COALESCE(is_demo, false) = false
        AND total_price > 0
        AND area > 0
        AND NULLIF(trim(source), '') IS NOT NULL;

      IF v_sample_count < 3 THEN
        RAISE EXCEPTION 'O método comparativo direto exige ao menos três amostras independentes, reais e identificáveis.';
      END IF;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.market_samples
      WHERE organization_id = NEW.organization_id
        AND job_id = NEW.job_id
        AND COALESCE(excluded, false) = false
        AND COALESCE(is_demo, false) = true
    ) THEN
      RAISE EXCEPTION 'A pesquisa contém amostras demonstrativas ativas; substitua-as por referências reais.';
    END IF;
  ELSE
    SELECT count(*) INTO v_findings_count
    FROM public.inspection_findings
    WHERE organization_id = NEW.organization_id AND job_id = NEW.job_id;

    SELECT count(*) INTO v_photos_count
    FROM public.job_photos
    WHERE organization_id = NEW.organization_id
      AND job_id = NEW.job_id
      AND storage_path IS NOT NULL
      AND sha256 IS NOT NULL
      AND storage_backend <> 'metadata_only';

    IF v_findings_count < 1 OR v_photos_count < 1 THEN
      RAISE EXCEPTION 'Vistorias e perícias exigem ao menos uma constatação e uma fotografia com arquivo original armazenado.';
    END IF;
  END IF;

  NEW.engine_version := v_file.engine_version;
  NEW.input_sha256 := v_file.input_sha256;
  NEW.output_sha256 := v_file.sha256;
  NEW.generation_metadata := v_file.generation_metadata;
  NEW.generated_at := now();
  RETURN NEW;
END;
$body$;
