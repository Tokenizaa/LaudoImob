import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { runAuthorizedAgentTool } from '../server/agentTools';

describe('desmobilização do motor legado', () => {
  it('blocks methods when explicit financial inputs and sources are absent', async () => {
    for (const method of ['involutivo', 'capitalizacao_renda', 'quantificacao_custo', 'comparacao_direta_custo']) {
      const result = await runAuthorizedAgentTool('calculateValuation', { methodologyDecisionVerified: true }, { method });
      expect(result.ok).toBe(false);
      expect(result.data).toMatchObject({ blocked: true, reason: 'EXPLICIT_FINANCIAL_INPUT_REQUIRED', requestedMethod: method });
      expect(result.limitations.join(' ')).toContain('Nenhuma taxa, custo, receita');
    }
  });



  it('physically removes the legacy motor and its direct test suite', () => {
    expect(existsSync(join(process.cwd(), 'src/engine/valuationEngine.ts'))).toBe(false);
    expect(existsSync(join(process.cwd(), 'src/__tests__/valuationEngine.test.ts'))).toBe(false);
  });

  it('contains no imports or executable references to the removed legacy motor or persistence API', () => {
    const sourceRoot = join(process.cwd(), 'src');
    const forbidden = [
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
    expect(migration).toContain('revoke all on function public.require_linked_responsible_professional_before_issue() from public, anon, authenticated;');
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
    expect(result.data).toMatchObject({ blocked: true, reason: 'EXPLICIT_HUMAN_CALCULATION_CONFIRMATION_REQUIRED' });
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
);
    expect(migration).toContain('$responsible$;');
    expect(migration).toContain('v_job.responsible_prof_id');
    expect(migration).toContain('linked_user_id = auth.uid()');
    expect(migration).toContain('revoke all on function public.require_linked_responsible_professional_before_issue() from public, anon, authenticated;');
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
    expect(result.data).toMatchObject({ blocked: true, reason: 'EXPLICIT_HUMAN_CALCULATION_CONFIRMATION_REQUIRED' });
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
