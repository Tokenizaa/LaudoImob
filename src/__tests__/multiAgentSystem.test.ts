import { describe, expect, it } from 'vitest';
import {
  AGENT_TALENT_CATALOG,
  CHIEF_OF_STAFF_ID,
  HUMAN_AUTHORITY_ID,
  PERMANENT_DEPARTMENTS,
  TECHNICAL_DIRECTOR_ID,
  buildInitialOrgAgents,
  canAgentUseTool,
  canDelegateTask,
  evaluateTalentFit,
  getAgentDefinition,
  searchTalentCatalog,
  validateIndependentAudit,
} from '../agents/catalog';
import {
  buildWorkflowPlan,
  canTransitionTaskStatus,
  computeIdempotencyKey,
  detectExpiredLeases,
  detectWorkflowTypeFromPrompt,
  findRunnableTasks,
  promoteWaitingDependencies,
  verifyAgentTaskAuthorization,
} from '../agents/orchestratorEngine';
import { DESKTOP_SIDEBAR_ITEMS, MOBILE_BOTTOM_ITEMS } from '../lib/navigation';
import { callNvidiaAgentModel, getNvidiaProviderInfo } from '../server/agentNvidiaClient';
import { classifyPriceNature, runAuthorizedAgentTool } from '../server/agentTools';
import type { AgentTaskRecord } from '../types/agents';
import type { MarketSample, Property } from '../types/domain';

function makeTask(partial: Partial<AgentTaskRecord> & { taskId: string; agentId: string }): AgentTaskRecord {
  return {
    organizationId: 'org_test',
    projectId: 'proj_1',
    createdBy: 'uid_1',
    title: partial.taskId,
    description: 'Teste',
    priority: 'media',
    status: 'queued',
    input: {},
    dependencies: [],
    attempts: 0,
    maxAttempts: 3,
    idempotencyKey: `idem_${partial.taskId}`,
    approvalRequired: false,
    approvalStatus: 'not_required',
    toolsPlanned: [],
    ...partial,
  };
}

describe('Multi-Agent Organization & Hierarchy', () => {
  it('registers executive tier + 7 permanent departments with unique leads', () => {
    expect(PERMANENT_DEPARTMENTS).toHaveLength(8);
    const deptIds = PERMANENT_DEPARTMENTS.map((d) => d.id);
    expect(deptIds).toContain('executive');
    expect(deptIds).toContain('market_research');
    expect(deptIds).toContain('valuation_engineering');
    expect(deptIds).toContain('documentation');
    expect(deptIds).toContain('compliance');
    expect(deptIds).toContain('inspection');
    expect(deptIds).toContain('technical_reports');
    expect(deptIds).toContain('quality_audit');

    for (const dept of PERMANENT_DEPARTMENTS) {
      expect(getAgentDefinition(dept.leadAgentId)).toBeDefined();
    }
  });

  it('maintains valid hierarchy chain from Human Authority to departments', () => {
    const director = getAgentDefinition(TECHNICAL_DIRECTOR_ID)!;
    const cos = getAgentDefinition(CHIEF_OF_STAFF_ID)!;
    expect(director.reportsTo).toBe(HUMAN_AUTHORITY_ID);
    expect(cos.reportsTo).toBe(HUMAN_AUTHORITY_ID);
    expect(director.defaultStatus).toBe('hired');
    expect(cos.defaultStatus).toBe('hired');

    const initialAgents = buildInitialOrgAgents();
    expect(initialAgents.length).toBe(AGENT_TALENT_CATALOG.length);
    expect(initialAgents.some((a) => a.status === 'available')).toBe(true);
    expect(initialAgents.some((a) => a.status === 'hired')).toBe(true);
  });

  it('supports Talent Bank search and keyword fit evaluation', () => {
    const initialAgents = buildInitialOrgAgents();
    const statResults = searchTalentCatalog(initialAgents, { query: 'regressão' });
    expect(statResults.length).toBeGreaterThan(0);

    const def = getAgentDefinition(statResults[0].id)!;
    const fit = evaluateTalentFit(def, ['regressão']);
    expect(fit.score).toBeGreaterThan(0);
    expect(fit.matchedKeywords.length).toBeGreaterThan(0);
  });
});

describe('Security, Permissions & Independent Audit', () => {
  it('blocks unauthorized tools and inactive/disabled agents', () => {
    const initial = buildInitialOrgAgents();
    const researcher = initial.find((a) => a.id === 'property_market_researcher')!;
    expect(canAgentUseTool(researcher, 'searchMarketEvidence')).toBe(true);
    expect(canAgentUseTool(researcher, 'calculateValuation')).toBe(false);

    const disabled = { ...researcher, status: 'disabled' as const };
    expect(canAgentUseTool(disabled, 'searchMarketEvidence')).toBe(false);

    const available = initial.find((a) => a.status === 'available')!;
    expect(verifyAgentTaskAuthorization({ agent: available, toolsToUse: available.authorizedTools }).allowed).toBe(false);
  });

  it('enforces delegation hierarchy and independent audit rule (D07)', () => {
    const initial = buildInitialOrgAgents();
    const cos = initial.find((a) => a.id === CHIEF_OF_STAFF_ID)!;
    const researcher = initial.find((a) => a.id === 'property_market_researcher')!;
    expect(canDelegateTask(cos, TECHNICAL_DIRECTOR_ID)).toBe(true);
    expect(canDelegateTask(researcher, TECHNICAL_DIRECTOR_ID)).toBe(false);

    // Self-audit MUST be blocked
    const selfAudit = validateIndependentAudit('quality_audit_lead', 'quality_audit_lead');
    expect(selfAudit.allowed).toBe(false);

    // Non-auditor department cannot act as independent auditor
    const wrongDept = validateIndependentAudit('comparative_method_specialist', 'documentation_lead');
    expect(wrongDept.allowed).toBe(false);

    // D07 auditor auditing another department MUST be allowed
    const valid = validateIndependentAudit('technical_reports_lead', 'quality_audit_lead');
    expect(valid.allowed).toBe(true);
  });
});

describe('Global Orchestrator Runtime (DAG, Parallelism, Lease Recovery)', () => {
  it('detects full valuation prompt and creates parallel independent branches', () => {
    expect(detectWorkflowTypeFromPrompt('Realize uma avaliação completa deste imóvel.')).toBe('full_valuation');
    expect(detectWorkflowTypeFromPrompt('Pesquise imóveis comparáveis')).toBe('market_research');
    expect(detectWorkflowTypeFromPrompt('Revise os cálculos estatísticos')).toBe('calculation_review');

    const plan = buildWorkflowPlan({
      workflowType: 'full_valuation',
      propertyId: 'prop_1',
      propertyTitle: 'Apto Jardins',
      userPrompt: 'Realize uma avaliação completa deste imóvel.',
    });

    const docsStep = plan.find((p) => p.localKey === 'step_03_documentation')!;
    const marketStep = plan.find((p) => p.localKey === 'step_04_market_research')!;
    const inspStep = plan.find((p) => p.localKey === 'step_05_inspection')!;
    expect(docsStep.dependencies).toEqual(['step_02_director_plan']);
    expect(marketStep.dependencies).toEqual(['step_02_director_plan']);
    expect(inspStep.dependencies).toEqual(['step_02_director_plan']);

    const valuationStep = plan.find((p) => p.localKey === 'step_06_valuation')!;
    expect(valuationStep.approvalRequired).toBe(true);
    expect(valuationStep.approvalActionType).toBe('final_calculation');

    const auditStep = plan.find((p) => p.localKey === 'step_09_independent_audit')!;
    expect(auditStep.approvalRequired).toBe(true);
    expect(auditStep.approvalActionType).toBe('report_emission');
  });

  it('promotes waiting dependencies and propagates failures', () => {
    const tasks = [
      makeTask({ taskId: 'a', agentId: 'chief_of_staff', status: 'completed' }),
      makeTask({ taskId: 'b', agentId: 'technical_director', status: 'waiting_dependency', dependencies: ['a'] }),
      makeTask({ taskId: 'c', agentId: 'documentation_lead', status: 'failed' }),
      makeTask({ taskId: 'd', agentId: 'valuation_engineering_lead', status: 'waiting_dependency', dependencies: ['a', 'c'] }),
    ];
    const promoted = promoteWaitingDependencies(tasks);
    expect(promoted.toQueue).toEqual(['b']);
    expect(promoted.toBlockFailed).toEqual([{ taskId: 'd', failedDepId: 'c' }]);
  });

  it('obeys maxConcurrency and priority ordering in runnable selection', () => {
    const tasks = [
      makeTask({ taskId: 'r1', agentId: 'chief_of_staff', status: 'running' }),
      makeTask({ taskId: 'q_low', agentId: 'documentation_lead', status: 'queued', priority: 'baixa' }),
      makeTask({ taskId: 'q_crit', agentId: 'market_research_lead', status: 'queued', priority: 'critica' }),
      makeTask({ taskId: 'q_high', agentId: 'inspection_lead', status: 'queued', priority: 'alta' }),
    ];
    const picked = findRunnableTasks(tasks, 3);
    expect(picked.map((t) => t.taskId)).toEqual(['q_crit', 'q_high']);
  });

  it('recovers expired leases up to maxAttempts and fails beyond limit', () => {
    const pastIso = new Date(Date.now() - 10_000).toISOString();
    const tasks = [
      makeTask({ taskId: 't1', agentId: 'chief_of_staff', status: 'running', attempts: 1, maxAttempts: 3, leaseExpiresAt: pastIso }),
      makeTask({ taskId: 't2', agentId: 'chief_of_staff', status: 'running', attempts: 3, maxAttempts: 3, leaseExpiresAt: pastIso }),
    ];
    const recovered = detectExpiredLeases(tasks);
    expect(recovered).toEqual([
      expect.objectContaining({ taskId: 't1', action: 'retry' }),
      expect.objectContaining({ taskId: 't2', action: 'fail' }),
    ]);
  });

  it('computes deterministic idempotency keys and validates state transitions', () => {
    expect(computeIdempotencyKey(['org', 'proj', 'step1'])).toBe(computeIdempotencyKey(['org', 'proj', 'step1']));
    expect(computeIdempotencyKey(['org', 'proj', 'step1'])).not.toBe(computeIdempotencyKey(['org', 'proj', 'step2']));
    expect(canTransitionTaskStatus('queued', 'running')).toBe(true);
    expect(canTransitionTaskStatus('completed', 'running')).toBe(false);
    expect(canTransitionTaskStatus('cancelled', 'queued')).toBe(false);
  });
});

describe('Domain Tool Integration & NVIDIA-Only Guarantee', () => {
  it('segregates all 5 market price natures explicitly', () => {
    expect(classifyPriceNature({ dataNature: 'oferta', transactionType: 'oferta' })).toBe('preco_anunciado');
    expect(classifyPriceNature({ dataNature: 'transacao', transactionType: 'transacao' })).toBe('valor_transacionado');
    expect(classifyPriceNature({ dataNature: 'cadastro_imobiliario' })).toBe('valor_fiscal_cadastral');
    expect(classifyPriceNature({ dataNature: 'estatistica_agregada' })).toBe('estimativa');
    expect(classifyPriceNature({ isUserProvided: true })).toBe('informacao_usuario');
  });

  it('routes active deterministic calculation tool and denies missing data honestly', async () => {
    const property = {
      id: 'prop_1',
      code: 'IMV-01',
      title: 'Apto Teste',
      category: 'urbano',
      propertyType: 'Apartamento',
      address: 'Rua A, 10',
      city: 'São Paulo',
      state: 'SP',
      privateArea: 100,
    } as Property;

    const insufficient = await runAuthorizedAgentTool('calculateValuation', { property, samples: [] });
    expect(insufficient.ok).toBe(false);

    const samples = ([
      { id: 's1', code: 'A1', totalPrice: 800000, area: 100, unitPrice: 8000, source: 'Portal', excluded: false, createdBy: 'u1' },
      { id: 's2', code: 'A2', totalPrice: 820000, area: 100, unitPrice: 8200, source: 'Portal', excluded: false, createdBy: 'u1' },
      { id: 's3', code: 'A3', totalPrice: 780000, area: 100, unitPrice: 7800, source: 'Portal', excluded: false, createdBy: 'u1' },
    ] satisfies MarketSample[]).map((sample, index) => ({
      ...sample,
      transactionType: 'oferta' as const,
      sourceCandidateId: `agent_candidate_${index + 1}`,
      snapshotSha256: 'c'.repeat(64),
      sourceSnapshot: {
        schemaVersion: 'laudoimob.market-evidence/1.0.0',
        source: { providerId: 'fixture', canonicalUrl: `https://fixture.example/agent/${index + 1}` },
        classification: { dataNature: 'anuncio', areaType: 'privativa' },
      },
      areaType: 'privativa' as const,
    }));

    const blocked = await runAuthorizedAgentTool('calculateValuation', { property, samples });
    expect(blocked.ok).toBe(false);
    expect(blocked.data.reason).toBe('METHODOLOGY_DECISION_REQUIRED');

    const calc = await runAuthorizedAgentTool('calculateValuation', { property, samples, methodologyDecisionVerified: true });
    expect(calc.ok).toBe(false);
    expect(calc.data.reason).toBe('UNSUPPORTED_METHOD');
    expect(calc.limitations.join(' ')).toContain('Nenhum fallback');

    const unsupportedCost = await runAuthorizedAgentTool('calculateValuation', {
      property, samples, methodologyDecisionVerified: true,
    }, { method: 'quantificacao_custo' });
    expect(unsupportedCost.ok).toBe(false);
    expect(unsupportedCost.data).toMatchObject({
      blocked: true,
      reason: 'METHOD_ENGINE_NOT_ACTIVE',
      requestedMethod: 'quantificacao_custo',
      engineId: 'explicit-financial-engine',
    });
    expect(unsupportedCost.limitations.join(' ')).toContain('Nenhuma operação matemática, consulta de dados ou gravação');
    expect(unsupportedCost.limitations.join(' ')).toContain('Não existe fallback para o legado');
  });

  it('enforces NVIDIA NIM only with zero Gemini fallback', async () => {
    const info = getNvidiaProviderInfo({} as NodeJS.ProcessEnv);
    expect(info.provider).toBe('nvidia_nim');
    expect(info.configured).toBe(false);
    expect(info.geminiFallbackEnabled).toBe(false);

    const res = await callNvidiaAgentModel({
      systemInstruction: 'test',
      userPrompt: 'hello',
      env: {} as NodeJS.ProcessEnv,
    });
    expect(res.status).toBe('not_configured');
  });

  it('preserves 5 mobile bottom tabs and integrates Central de Inteligência in desktop sidebar', () => {
    expect(MOBILE_BOTTOM_ITEMS).toHaveLength(5);
    expect(DESKTOP_SIDEBAR_ITEMS.some((i) => i.key === 'intelligence')).toBe(true);
  });
});
