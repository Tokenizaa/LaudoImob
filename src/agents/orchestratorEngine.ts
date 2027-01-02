import type {
  AgentProject,
  AgentRecord,
  AgentTaskRecord,
  AgentTaskStatus,
  AgentToolId,
  PlannedTaskSpec,
} from '../types/agents.ts';
import {
  CHIEF_OF_STAFF_ID,
  TECHNICAL_DIRECTOR_ID,
  canAgentUseTool,
  validateIndependentAudit,
} from './catalog.ts';

export const DEFAULT_MAX_CONCURRENCY = 3;
export const DEFAULT_LEASE_DURATION_MS = 90_000;
export const DEFAULT_MAX_ATTEMPTS = 3;

export const ALLOWED_TASK_TRANSITIONS: Readonly<Record<AgentTaskStatus, ReadonlyArray<AgentTaskStatus>>> = {
  waiting_dependency: ['queued', 'cancelled', 'failed'],
  queued: ['assigned', 'running', 'cancelled', 'waiting_dependency'],
  assigned: ['running', 'queued', 'cancelled', 'waiting_approval'],
  running: ['completed', 'failed', 'retrying', 'waiting_approval', 'cancelled'],
  retrying: ['queued', 'running', 'failed', 'cancelled'],
  waiting_approval: ['completed', 'cancelled', 'queued', 'failed'],
  completed: [],
  failed: ['retrying', 'queued', 'cancelled'],
  cancelled: [],
};

export function canTransitionTaskStatus(from: AgentTaskStatus, to: AgentTaskStatus): boolean {
  if (from === to) return true;
  return ALLOWED_TASK_TRANSITIONS[from]?.includes(to) ?? false;
}

export function computeIdempotencyKey(parts: ReadonlyArray<string | undefined | null>): string {
  const raw = parts.map((p) => (p ?? '').trim()).join('|');
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `idem_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function detectWorkflowTypeFromPrompt(
  prompt: string,
): AgentProject['workflowType'] {
  const lower = prompt.toLowerCase();
  if (
    lower.includes('avaliação completa') ||
    lower.includes('avaliacao completa') ||
    lower.includes('fluxo completo') ||
    lower.includes('inicie uma avaliação') ||
    lower.includes('realize uma avaliação')
  ) {
    return 'full_valuation';
  }
  if (lower.includes('comparáv') || lower.includes('comparav') || lower.includes('mercado') || lower.includes('pesquis')) {
    return 'market_research';
  }
  if (lower.includes('cálcul') || lower.includes('calcul') || lower.includes('estatíst') || lower.includes('homogene')) {
    return 'calculation_review';
  }
  if (lower.includes('document') || lower.includes('matrícula') || lower.includes('matricula') || lower.includes('dossiê') || lower.includes('dossie')) {
    return 'document_check';
  }
  if (lower.includes('audit') || lower.includes('laudo') || lower.includes('emissão') || lower.includes('emissao')) {
    return 'report_audit';
  }
  if (lower.includes('pendente') || lower.includes('bloque') || lower.includes('por que') || lower.includes('status')) {
    return 'pending_explanation';
  }
  return 'full_valuation';
}

export function buildWorkflowPlan(params: {
  workflowType: AgentProject['workflowType'];
  propertyId?: string;
  propertyTitle?: string;
  userPrompt: string;
}): PlannedTaskSpec[] {
  const label = params.propertyTitle ? ` — ${params.propertyTitle}` : '';

  if (params.workflowType === 'market_research') {
    return [
      {
        localKey: 'cos_intake',
        title: `Triagem de pesquisa de mercado${label}`,
        description: 'Chief of Staff interpreta objetivo e encaminha pesquisa ao Departamento 01.',
        agentId: CHIEF_OF_STAFF_ID,
        priority: 'alta',
        dependencies: [],
        toolsPlanned: ['listMarketProviders', 'inspectDossierCompleteness'],
        input: { prompt: params.userPrompt, propertyId: params.propertyId },
      },
      {
        localKey: 'geo_normalize',
        title: `Geocodificação e validação espacial${label}`,
        description: 'Normaliza endereço e verifica coordenadas antes da coleta de comparáveis.',
        agentId: 'geospatial_analyst',
        parentLocalKey: 'cos_intake',
        priority: 'alta',
        dependencies: ['cos_intake'],
        toolsPlanned: ['geocodeProperty'],
        input: { propertyId: params.propertyId },
      },
      {
        localKey: 'market_search',
        title: `Coleta de evidências reais de mercado${label}`,
        description: 'Executa adaptadores autorizados diferenciando oferta, transação, cadastro e estimativa.',
        agentId: 'property_market_researcher',
        parentLocalKey: 'cos_intake',
        priority: 'alta',
        dependencies: ['geo_normalize'],
        toolsPlanned: ['searchMarketEvidence', 'listMarketProviders'],
        input: { propertyId: params.propertyId },
      },
      {
        localKey: 'comparable_normalize',
        title: `Normalização e deduplicação de comparáveis${label}`,
        description: 'Normaliza, deduplica e pontua aderência tipológica usando o motor oficial.',
        agentId: 'comparable_data_analyst',
        parentLocalKey: 'market_search',
        priority: 'alta',
        dependencies: ['market_search'],
        toolsPlanned: ['normalizeMarketData', 'analyzeComparable'],
        input: { propertyId: params.propertyId },
      },
      {
        localKey: 'audit_sources',
        title: `Auditoria independente das fontes${label}`,
        description: 'Verifica origem, datas e segregação da natureza dos preços coletados.',
        agentId: 'source_auditor',
        parentLocalKey: 'comparable_normalize',
        priority: 'alta',
        dependencies: ['comparable_normalize'],
        toolsPlanned: ['auditValuation', 'retrieveGroundedEvidence'],
        input: { propertyId: params.propertyId, producedBy: 'comparable_data_analyst' },
      },
    ];
  }

  if (params.workflowType === 'calculation_review') {
    return [
      {
        localKey: 'val_recalc',
        title: `Cálculo / conferência pelo motor oficial${label}`,
        description: 'Reexecuta método avaliatório e gera hash de entrada reproduzível.',
        agentId: 'comparative_method_specialist',
        priority: 'alta',
        dependencies: [],
        toolsPlanned: ['calculateValuation'],
        input: { propertyId: params.propertyId },
      },
      {
        localKey: 'val_stats',
        title: `Revisão estatística e premissas${label}`,
        description: 'Verifica dispersão, R², precisão e adequação das amostras.',
        agentId: 'statistical_analyst',
        parentLocalKey: 'val_recalc',
        priority: 'alta',
        dependencies: ['val_recalc'],
        toolsPlanned: ['reviewCalculation'],
        input: { propertyId: params.propertyId },
      },
      {
        localKey: 'audit_calc',
        title: `Auditoria independente de cálculos${label}`,
        description: 'Conferência independente pelo Departamento 07.',
        agentId: 'calculation_auditor',
        parentLocalKey: 'val_stats',
        priority: 'critica',
        dependencies: ['val_stats'],
        toolsPlanned: ['auditValuation', 'reviewCalculation'],
        approvalRequired: true,
        approvalActionType: 'final_calculation',
        input: { propertyId: params.propertyId, producedBy: 'comparative_method_specialist' },
      },
    ];
  }

  if (params.workflowType === 'document_check') {
    return [
      {
        localKey: 'doc_inventory',
        title: `Inventário e verificação documental${label}`,
        description: 'Confere documentos, categorias, hashes e pendências do dossiê.',
        agentId: 'documentation_lead',
        priority: 'alta',
        dependencies: [],
        toolsPlanned: ['analyzePropertyDocument', 'inspectDossierCompleteness'],
        input: { propertyId: params.propertyId },
      },
      {
        localKey: 'doc_compliance',
        title: `Checklist de requisitos documentais${label}`,
        description: 'Avalia prontidão e exigências ausentes com base nos registros persistidos.',
        agentId: 'technical_compliance_reviewer',
        parentLocalKey: 'doc_inventory',
        priority: 'alta',
        dependencies: ['doc_inventory'],
        toolsPlanned: ['checkTechnicalCompliance'],
        input: { propertyId: params.propertyId },
      },
    ];
  }

  if (params.workflowType === 'report_audit') {
    return [
      {
        localKey: 'audit_sources',
        title: `Auditoria independente de fontes e evidências${label}`,
        description: 'Valida procedência, datas e natureza dos dados.',
        agentId: 'source_auditor',
        priority: 'alta',
        dependencies: [],
        toolsPlanned: ['auditValuation', 'retrieveGroundedEvidence'],
        input: { propertyId: params.propertyId },
      },
      {
        localKey: 'audit_calc',
        title: `Auditoria independente de cálculos${label}`,
        description: 'Confere reprodutibilidade e estatísticas.',
        agentId: 'calculation_auditor',
        priority: 'alta',
        dependencies: [],
        toolsPlanned: ['reviewCalculation', 'auditValuation'],
        input: { propertyId: params.propertyId },
      },
      {
        localKey: 'audit_consistency',
        title: `Auditoria de consistência técnica${label}`,
        description: 'Cruza imóvel, documentos, amostra e conclusões antes da emissão.',
        agentId: 'technical_consistency_auditor',
        priority: 'critica',
        dependencies: ['audit_sources', 'audit_calc'],
        toolsPlanned: ['auditValuation', 'checkTechnicalCompliance', 'inspectDossierCompleteness'],
        approvalRequired: true,
        approvalActionType: 'report_emission',
        input: { propertyId: params.propertyId },
      },
    ];
  }

  if (params.workflowType === 'pending_explanation') {
    return [
      {
        localKey: 'cos_diag',
        title: `Diagnóstico de pendências${label}`,
        description: 'Consolida lacunas do dossiê, prontidão normativa e bloqueios ativos.',
        agentId: CHIEF_OF_STAFF_ID,
        priority: 'media',
        dependencies: [],
        toolsPlanned: ['inspectDossierCompleteness', 'retrieveGroundedEvidence'],
        input: { propertyId: params.propertyId, prompt: params.userPrompt },
      },
    ];
  }

  // FLUXO OPERACIONAL COMPLETO (Seção 13 — 14 etapas com paralelismo real)
  return [
    {
      localKey: 'step_01_cos_intake',
      title: `Recepção e triagem executiva${label}`,
      description: 'Chief of Staff identifica o imóvel, dossiê e objetivo da avaliação completa.',
      agentId: CHIEF_OF_STAFF_ID,
      priority: 'critica',
      dependencies: [],
      toolsPlanned: ['inspectDossierCompleteness'],
      input: { prompt: params.userPrompt, propertyId: params.propertyId },
    },
    {
      localKey: 'step_02_director_plan',
      title: `Diretrizes técnicas e plano de trabalho${label}`,
      description: 'Diretor Técnico define prioridades, critérios e dispara frentes paralelas departamentais.',
      agentId: TECHNICAL_DIRECTOR_ID,
      parentLocalKey: 'step_01_cos_intake',
      priority: 'critica',
      dependencies: ['step_01_cos_intake'],
      toolsPlanned: ['inspectDossierCompleteness', 'listMarketProviders'],
      input: { propertyId: params.propertyId },
    },
    // --- FRENTES PARALELAS INDEPENDENTES ---
    {
      localKey: 'step_03_documentation',
      title: `Verificação documental e evidências${label}`,
      description: 'Departamento 03 audita documentos, metadados, lacunas e procedência.',
      agentId: 'documentation_lead',
      parentLocalKey: 'step_02_director_plan',
      priority: 'alta',
      dependencies: ['step_02_director_plan'],
      toolsPlanned: ['analyzePropertyDocument', 'inspectDossierCompleteness'],
      input: { propertyId: params.propertyId },
    },
    {
      localKey: 'step_04_market_research',
      title: `Pesquisa e classificação de mercado${label}`,
      description: 'Departamento 01 geocodifica, consulta fontes reais e normaliza/deduplica comparáveis.',
      agentId: 'market_research_lead',
      parentLocalKey: 'step_02_director_plan',
      priority: 'alta',
      dependencies: ['step_02_director_plan'],
      toolsPlanned: ['geocodeProperty', 'searchMarketEvidence', 'normalizeMarketData', 'analyzeComparable'],
      input: { propertyId: params.propertyId },
    },
    {
      localKey: 'step_05_inspection',
      title: `Análise de vistorias e evidências físicas${label}`,
      description: 'Departamento 05 organiza achados e fotos sem alegar vistoria física não realizada.',
      agentId: 'inspection_lead',
      parentLocalKey: 'step_02_director_plan',
      priority: 'alta',
      dependencies: ['step_02_director_plan'],
      toolsPlanned: ['analyzeInspectionEvidence', 'inspectDossierCompleteness'],
      input: { propertyId: params.propertyId },
    },
    // --- ETAPAS DEPENDENTES ---
    {
      localKey: 'step_06_valuation',
      title: `Engenharia de avaliações e cálculos${label}`,
      description: 'Departamento 02 executa cálculos exclusivamente pelos motores determinísticos versionados e registra memórias imutáveis para revisão profissional.',
      agentId: 'valuation_engineering_lead',
      parentLocalKey: 'step_02_director_plan',
      priority: 'critica',
      dependencies: ['step_03_documentation', 'step_04_market_research'],
      toolsPlanned: ['calculateValuation', 'reviewCalculation'],
      approvalRequired: true,
      approvalActionType: 'final_calculation',
      input: { propertyId: params.propertyId },
    },
    {
      localKey: 'step_07_compliance',
      title: `Verificação normativa e prontidão${label}`,
      description: 'Departamento 04 confere requisitos e aponta limitações normativas sem inventar cláusulas.',
      agentId: 'compliance_lead',
      parentLocalKey: 'step_02_director_plan',
      priority: 'alta',
      dependencies: ['step_03_documentation', 'step_06_valuation'],
      toolsPlanned: ['checkTechnicalCompliance', 'inspectDossierCompleteness'],
      input: { propertyId: params.propertyId },
    },
    {
      localKey: 'step_08_report_draft',
      title: `Preparação da minuta técnica e anexos${label}`,
      description: 'Departamento 06 estrutura minuta revisável e memória de cálculo (sem emissão autônoma).',
      agentId: 'technical_reports_lead',
      parentLocalKey: 'step_02_director_plan',
      priority: 'alta',
      dependencies: ['step_05_inspection', 'step_06_valuation', 'step_07_compliance'],
      toolsPlanned: ['prepareTechnicalReport'],
      input: { propertyId: params.propertyId },
    },
    {
      localKey: 'step_09_independent_audit',
      title: `Auditoria independente de qualidade${label}`,
      description: 'Departamento 07 audita fontes, cálculos, consistência e prontidão independentemente.',
      agentId: 'quality_audit_lead',
      parentLocalKey: 'step_02_director_plan',
      priority: 'critica',
      dependencies: ['step_04_market_research', 'step_06_valuation', 'step_07_compliance', 'step_08_report_draft'],
      toolsPlanned: ['auditValuation', 'reviewCalculation', 'checkTechnicalCompliance', 'retrieveGroundedEvidence'],
      approvalRequired: true,
      approvalActionType: 'report_emission',
      input: {
        propertyId: params.propertyId,
        producedBy: 'technical_reports_lead',
      },
    },
    {
      localKey: 'step_10_director_consolidation',
      title: `Consolidação técnica de pendências${label}`,
      description: 'Diretor Técnico consolida conclusões, limitações e recomendações para o responsável humano.',
      agentId: TECHNICAL_DIRECTOR_ID,
      parentLocalKey: 'step_01_cos_intake',
      priority: 'critica',
      dependencies: ['step_09_independent_audit'],
      toolsPlanned: ['inspectDossierCompleteness', 'checkTechnicalCompliance'],
      input: { propertyId: params.propertyId },
    },
    {
      localKey: 'step_11_cos_final_report',
      title: `Apresentação executiva ao responsável humano${label}`,
      description: 'Chief of Staff apresenta resumo final, pendências e aprovações necessárias.',
      agentId: CHIEF_OF_STAFF_ID,
      parentLocalKey: 'step_01_cos_intake',
      priority: 'alta',
      dependencies: ['step_10_director_consolidation'],
      toolsPlanned: ['retrieveGroundedEvidence'],
      input: { propertyId: params.propertyId },
    },
  ];
}

export function promoteWaitingDependencies(tasks: ReadonlyArray<AgentTaskRecord>): {
  toQueue: string[];
  toBlockFailed: Array<{ taskId: string; failedDepId: string }>;
} {
  const byId = new Map(tasks.map((t) => [t.taskId, t]));
  const toQueue: string[] = [];
  const toBlockFailed: Array<{ taskId: string; failedDepId: string }> = [];

  for (const task of tasks) {
    if (task.status !== 'waiting_dependency') continue;
    const failedDep = task.dependencies.find((depId) => {
      const dep = byId.get(depId);
      return dep && (dep.status === 'failed' || dep.status === 'cancelled');
    });
    if (failedDep) {
      toBlockFailed.push({ taskId: task.taskId, failedDepId: failedDep });
      continue;
    }
    const allCompleted = task.dependencies.every((depId) => byId.get(depId)?.status === 'completed');
    if (allCompleted) {
      toQueue.push(task.taskId);
    }
  }
  return { toQueue, toBlockFailed };
}

export function findRunnableTasks(
  tasks: ReadonlyArray<AgentTaskRecord>,
  maxConcurrency = DEFAULT_MAX_CONCURRENCY,
): AgentTaskRecord[] {
  const activeRunningCount = tasks.filter((t) => t.status === 'running').length;
  const availableSlots = Math.max(0, maxConcurrency - activeRunningCount);
  if (availableSlots === 0) return [];

  const byId = new Map(tasks.map((t) => [t.taskId, t]));
  const priorityWeight: Record<AgentTaskRecord['priority'], number> = {
    critica: 4,
    alta: 3,
    media: 2,
    baixa: 1,
  };

  return tasks
    .filter((task) => {
      if (!['queued', 'assigned', 'retrying'].includes(task.status)) return false;
      return task.dependencies.every((depId) => byId.get(depId)?.status === 'completed');
    })
    .sort((a, b) => priorityWeight[b.priority] - priorityWeight[a.priority])
    .slice(0, availableSlots);
}

export function detectExpiredLeases(
  tasks: ReadonlyArray<AgentTaskRecord>,
  nowMs = Date.now(),
): Array<{ taskId: string; action: 'retry' | 'fail'; reason: string }> {
  const results: Array<{ taskId: string; action: 'retry' | 'fail'; reason: string }> = [];
  for (const task of tasks) {
    if (task.status !== 'running' || !task.leaseExpiresAt) continue;
    const expiresMs = Date.parse(task.leaseExpiresAt);
    if (!Number.isFinite(expiresMs) || expiresMs > nowMs) continue;
    if (task.attempts < task.maxAttempts) {
      results.push({
        taskId: task.taskId,
        action: 'retry',
        reason: `Lease expirado (${task.leaseOwner || 'worker desconhecido'}). Tarefa recolocada para retomada automática (${task.attempts}/${task.maxAttempts}).`,
      });
    } else {
      results.push({
        taskId: task.taskId,
        action: 'fail',
        reason: `Lease expirado após atingir o limite de tentativas (${task.attempts}/${task.maxAttempts}). Intervenção humana necessária.`,
      });
    }
  }
  return results;
}

export function verifyAgentTaskAuthorization(params: {
  agent: AgentRecord | undefined;
  toolsToUse: ReadonlyArray<AgentToolId>;
  producerAgentId?: string;
  isAuditTask?: boolean;
}): { allowed: boolean; deniedReason?: string } {
  const { agent, toolsToUse, producerAgentId, isAuditTask } = params;
  if (!agent) {
    return { allowed: false, deniedReason: 'Agente não encontrado na organização.' };
  }
  if (agent.status !== 'hired') {
    return {
      allowed: false,
      deniedReason: `Agente "${agent.name}" não está ativo (estado atual: ${agent.status}).`,
    };
  }
  for (const toolId of toolsToUse) {
    if (!canAgentUseTool(agent, toolId)) {
      return {
        allowed: false,
        deniedReason: `Agente "${agent.name}" não possui permissão para executar a ferramenta "${toolId}".`,
      };
    }
  }
  if (isAuditTask) {
    const auditCheck = validateIndependentAudit(producerAgentId, agent.id);
    if (!auditCheck.allowed) {
      return { allowed: false, deniedReason: auditCheck.reason };
    }
  }
  return { allowed: true };
}
