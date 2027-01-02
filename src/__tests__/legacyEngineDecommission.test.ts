import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { runAuthorizedAgentTool } from '../server/agentTools';
import { isActiveCalculationEngine } from '../engine/calculationCore';

describe('desmobilização do motor legado', () => {
  it('blocks methods when explicit financial inputs and sources are absent', async () => {
    for (const method of ['involutivo', 'capitalizacao_renda', 'quantificacao_custo', 'comparacao_direta_custo']) {
      const result = await runAuthorizedAgentTool('calculateValuation', { methodologyDecisionVerified: true }, { method });
      expect(result.ok).toBe(false);
      expect(result.data).toMatchObject({
        blocked: true,
        reason: 'METHOD_ENGINE_NOT_ACTIVE',
        requestedMethod: method,
        engineId: 'explicit-financial-engine',
      });
      expect(result.limitations.join(' ')).toContain('Nenhuma operação matemática, consulta de dados ou gravação');
      expect(result.limitations.join(' ')).toContain('Não existe fallback para o legado');
    }
  });



  it('allows only the two homologated new calculation engines and their auxiliary OLS engine', () => {
    expect(isActiveCalculationEngine('comparativo_direto', 'comparative-factor-engine')).toBe(true);
    expect(isActiveCalculationEngine('comparativo_direto', 'statistical-regression-engine')).toBe(true);
    expect(isActiveCalculationEngine('evolutivo', 'evolutive-calculation-engine')).toBe(true);
    for (const method of ['involutivo','capitalizacao_renda','comparacao_direta_custo','quantificacao_custo']) {
      expect(isActiveCalculationEngine(method, 'explicit-financial-engine')).toBe(false);
    }
    expect(isActiveCalculationEngine('comparativo_direto', 'valuationEngine')).toBe(false);
  });

  it('physically removes the legacy motor and its direct test suite', () => {
    expect(existsSync(join(process.cwd(), 'src/engine/valuationEngine.ts'))).toBe(false);
    expect(existsSync(join(process.cwd(), 'src/__tests__/valuationEngine.test.ts'))).toBe(false);
  });

  it('contains no imports or executable references to the removed legacy motor or persistence API', () => {
    const sourceRoot = join(process.cwd(), 'src');
    const forbidden = [
      'valuation' + 'Engine',
      'LEGACY_VALUATION_METHOD',
      'valuation' + 'Engine.ts',
      'runFactor' + 'Homogenization',
      'runMultiple' + 'LinearRegression',
      'runCapitalizacao' + 'Renda',
      'runInvolutivo',
      'classify' + 'Precision',
      'compute' + 'InputHash',
      'save' + 'Calculation(',
    ];
    const files: string[] = [];
    const walk = (directory: string) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const fullPath = join(directory, entry.name);
        if (entry.isDirectory()) walk(fullPath);
        else if (/\.(ts|tsx)$/.test(entry.name) && !fullPath.endsWith('legacyEngineDecommission.test.ts')) files.push(fullPath);
      }
    };
    walk(sourceRoot);
    expect(files.length).toBeGreaterThan(0);
    const violations = files.flatMap((file) => {
      const content = readFileSync(file, 'utf8');
      return forbidden.filter((symbol) => content.includes(symbol)).map((symbol) => `${relative(sourceRoot, file)}: ${symbol}`);
    });
    expect(violations).toEqual([]);
  });


  it('allows only one deterministic calculation persistence entry point', () => {
    const sourceRoot = join(process.cwd(), 'src');
    const sourceFiles: string[] = [];
    const walk = (directory: string) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const fullPath = join(directory, entry.name);
        if (entry.isDirectory()) walk(fullPath);
        else if (/\.(ts|tsx)$/.test(entry.name) && !fullPath.endsWith('legacyEngineDecommission.test.ts')) sourceFiles.push(fullPath);
      }
    };
    walk(sourceRoot);
    const writes = sourceFiles.flatMap((file) => {
      const content = readFileSync(file, 'utf8');
      return Array.from(content.matchAll(/\.from\(['"]calculations['"]\)\s*\.insert\s*\(/g))
        .map(() => relative(sourceRoot, file));
    });
    expect(writes).toEqual(['lib/dataService.ts']);
    const versionWrites = sourceFiles.flatMap((file) => {
      const content = readFileSync(file, 'utf8');
      return Array.from(content.matchAll(/\.from\(['"]report_versions['"]\)\s*\.insert\s*\(/g))
        .map(() => relative(sourceRoot, file));
    });
    expect(versionWrites).toEqual([]);

    const persistence = readFileSync(join(sourceRoot, 'lib/dataService.ts'), 'utf8');
    expect(persistence).toContain('export async function saveDeterministicCalculation(');
    expect(persistence).not.toContain('export async function saveCalculation(');
  });

  it('keeps the server-side issuance trigger fail-closed for missing valuation methods', () => {
    const migration = readFileSync(join(process.cwd(), 'supabase/migrations/20270102024500_calculation_professional_reviews.sql'), 'utf8');
    expect(migration).toContain("as $review$\nbegin\n  raise exception 'Professional calculation reviews are append-only.';\nend;\n$review$;");
    expect(migration).toContain("if v_job.valuation_method is null then raise exception");
    expect(migration).not.toContain("v_job.valuation_method is null then return new");
    expect(migration).toContain("as $responsible$");
    expect(migration).toContain("$responsible$;");
    expect(migration).toContain('linked_user_id = auth.uid()');
    expect(migration).toContain('position(lower(btrim(v_professional.name)) in lower(btrim(v_responsible_name))) = 0');
    expect(migration).toContain('position(lower(btrim(v_professional.council_type)) in lower(btrim(v_responsible_council))) = 0');
    expect(migration).toContain('revoke all on function public.require_linked_responsible_professional_before_issue() from public, anon, authenticated;');
  });

  it('stages the official PDF before the atomic report-version issuance RPC', () => {
    const toolsSource = readFileSync(join(process.cwd(), 'src/server/agentTools.ts'), 'utf8');
    const start = toolsSource.indexOf("case 'issueReportVersion': {");
    const end = toolsSource.indexOf("case 'analyzeInspectionEvidence': {", start);
    const issuance = toolsSource.slice(start, end);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(issuance.indexOf('storeIssuedReportPdf')).toBeGreaterThanOrEqual(0);
    expect(issuance.indexOf('storeIssuedReportPdf')).toBeLessThan(issuance.indexOf('persistReportIssue'));
    expect(issuance.indexOf('getPendingIssuedReportPdf')).toBeLessThan(issuance.indexOf('persistReportIssue'));
  });

  it('requires the actual private Storage object before creating an issued report version', () => {
    const migration = readFileSync(join(process.cwd(), 'supabase/migrations/20270102024500_calculation_professional_reviews.sql'), 'utf8');
    expect(migration).toContain('public.require_report_pdf_storage_object_before_issue()');
    expect(migration).toContain('storage.objects object');
    expect(migration).toContain('public.storage_org_id(object.name) = v_org_id');
    expect(migration).toContain('before insert or update of status on public.report_versions');
    expect(migration).toContain('before insert or update of status on public.reports');
    expect(migration).toContain('revoke all on function public.require_report_pdf_storage_object_before_issue() from public, anon, authenticated;');
    expect(migration).toContain('revoke insert, update, delete on public.report_versions from anon, authenticated;');
    expect(migration).toContain('public.require_report_version_ledger_before_report_status_update()');
    expect(migration).toContain('v_version.issued_by is distinct from auth.uid()');
    expect(migration).toContain("v_report_file.generation_metadata->>'calculationId' is distinct from v_calc.id");
    expect(migration).toContain("v_report_file.generation_metadata->>'inputFingerprint' is distinct from v_calc.input_fingerprint");
    expect(migration).toContain("v_report_file.generation_metadata->>'outputFingerprint' is distinct from v_calc.output_fingerprint");
    expect(migration).toContain("v_report_file.generation_metadata->>'reportUpdatedAt'");

  });

  it('blocks inactive financial engines before parsing inputs or performing any database work', async () => {
    for (const method of ['involutivo', 'capitalizacao_renda', 'quantificacao_custo', 'comparacao_direta_custo']) {
      const result = await runAuthorizedAgentTool('calculateValuation', {
        organizationId: 'org-1',
        job: { id: 'job-1', valuationMethod: method, referenceDate: '2027-01-02' } as never,
        methodologyDecisionVerified: true,
      }, { method });
      expect(result.ok).toBe(false);
      expect(result.data).toMatchObject({
        blocked: true,
        reason: 'METHOD_ENGINE_NOT_ACTIVE',
        requestedMethod: method,
        engineId: 'explicit-financial-engine',
      });
      expect(result.limitations.join(' ')).toContain('Nenhuma operação matemática, consulta de dados ou gravação');
    }
  });

  it('does not accept model-supplied professionalConfirmation as calculation authorization', async () => {
    const result = await runAuthorizedAgentTool('calculateValuation', {
      organizationId: 'org-1',
      job: { id: 'job-1', valuationMethod: 'capitalizacao_renda', referenceDate: '2027-01-02' } as never,
      methodologyDecisionVerified: true,
    }, {
      method: 'capitalizacao_renda',
      technique: 'capitalizacao_direta',
      financialInput: {
        netOperatingIncome: { value: 100000, sourceRef: 'noi-source', label: 'Renda líquida anual', unit: 'BRL/year' },
        capitalizationRate: { value: 0.08, sourceRef: 'rate-source', label: 'Taxa anual', unit: '1/year' },
        incomePeriod: 'year',
      },
      professionalConfirmation: true,
      premisesRationale: 'O responsável técnico confirmou todas as premissas apresentadas.',
    });
    expect(result.ok).toBe(false);
    expect(result.data).toMatchObject({
      blocked: true,
      reason: 'METHOD_ENGINE_NOT_ACTIVE',
      requestedMethod: 'capitalizacao_renda',
      engineId: 'explicit-financial-engine',
    });
    expect(result.limitations.join(' ')).toContain('Nenhuma operação matemática, consulta de dados ou gravação');
  });

  it('does not trust model-supplied authorization flags for report issuance', async () => {
    const result = await runAuthorizedAgentTool('issueReportVersion', {}, {
      nextStatus: 'emitido', reason: 'Autorização de emissão pelo responsável técnico.',
      professionalConfirmation: true,
    });
    expect(result.ok).toBe(false);
    expect(result.data).toMatchObject({ blocked: true, reason: 'EXPLICIT_REPORT_ISSUANCE_CONFIRMATION_REQUIRED' });
    expect(result.limitations.join(' ')).toContain('nunca emite laudo autonomamente');
  });

  it('requires explicit evolutive premises and never inserts defaults', async () => {
    const result = await runAuthorizedAgentTool('calculateValuation', {
      organizationId: 'org-1', job: { id: 'job-1' } as never, methodologyDecisionVerified: true,
    }, { method: 'evolutivo' });
    expect(result.ok).toBe(false);
    expect(result.data).toMatchObject({ blocked: true, reason: 'EVOLUTIVE_INPUT_REQUIRED' });
  });

  it('requires explicit comparative inputs and never guesses the sample set or adopted area', async () => {
    const result = await runAuthorizedAgentTool('calculateValuation', {
      organizationId: 'org-1',
      job: { id: 'job-1', referenceDate: '2026-12-01' } as never,
      methodologyDecisionVerified: true,
    }, { method: 'comparativo_direto' });
    expect(result.ok).toBe(false);
    expect(result.data).toMatchObject({ blocked: true, reason: 'COMPARATIVE_INPUT_REQUIRED' });
  });

  it('never allows an agent to approve a calculation without explicit professional confirmation', async () => {
    const result = await runAuthorizedAgentTool('reviewCalculation', { organizationId: 'org-1', job: { id: 'job-1' } as never }, { calculationId: 'calc-1', decision: 'approved', professionalConfirmation: true, reviewerName: 'Profissional', reviewerCouncil: 'CREA', reviewerRegistration: '12345' });
    expect(result.ok).toBe(false);
    expect(result.data).toMatchObject({ blocked: true, reason: 'EXPLICIT_PROFESSIONAL_REVIEW_REQUIRED' });
  });
});
