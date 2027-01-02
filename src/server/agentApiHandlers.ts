import { createSupabaseUserClient, getSupabaseAdminClient } from './supabaseAdmin.ts';
import { rowToCamel } from '../lib/dbMappers.ts';
import { isLatestMethodologyDecisionInvalidated } from '../catalog/methodologyDecision.ts';
import {
  AGENT_TALENT_CATALOG,
  CHIEF_OF_STAFF_ID,
  HUMAN_AUTHORITY_ID,
  ONBOARDING_GUIDE_ID,
  PERMANENT_DEPARTMENTS,
  TECHNICAL_DIRECTOR_ID,
  buildInitialOrgAgents,
  canAgentUseTool,
  getAgentDefinition,
  validateIndependentAudit,
} from '../agents/catalog.ts';
import { buildAgentSystemInstruction } from '../agents/agentConstitution.ts';
import {
  ONBOARDING_FIELD_LABELS,
  buildDeterministicOnboardingReply,
  extractStructuredSuggestionsFromText,
  getStepGuidanceMeta,
  sanitizeOnboardingContext,
  type OnboardingFieldSuggestion,
  type OnboardingGapItem,
} from '../lib/onboardingGuideEngine.ts';
import type { OnboardingStepNumber } from '../lib/onboarding.ts';
import {
  parseOperationalIntent,
  type ParsedOperationalIntent,
} from '../lib/conversationalIntentParser.ts';
import {
  buildWorkflowPlan,
  detectWorkflowTypeFromPrompt,
  verifyAgentTaskAuthorization,
} from '../agents/orchestratorEngine.ts';
import {
  getAgentDocument,
  getAgentDocumentByAgentAndFile,
  getAgentDepartment,
  getAgentRecord,
  listAgentDepartments,
  listAgentDocuments,
  listAgentRecords,
} from './agentDocumentStore.ts';
import {
  callNvidiaAgentModel,
  getNvidiaProviderInfo,
} from './agentNvidiaClient.ts';
import {
  runAuthorizedAgentTool,
  type AgentToolContextSnapshot,
  type AgentToolExecutionResult,
} from './agentTools.ts';
import type {
  AgentDepartmentRecord,
  AgentMemoryLayer,
  AgentProject,
  AgentRecord,
  AgentToolId,
  DataClassification,
  PlannedTaskSpec,
} from '../types/agents.ts';
import {
  AgentDocumentCache,
  composeAgentInstructions,
  GLOBAL_GUARDRAILS,
  loadDocumentsWithCache,
} from '../lib/agentDocuments.ts';
import {
  AGENT_DOCUMENT_FILE_NAMES,
  SHARED_DOCUMENT_FILE_NAMES,
} from '../types/agents.ts';

export const AGENT_SYSTEM_PROMPT_VERSION = 'multiagent-ptbr-v2.0.0';

// Cache controlado de documentos operacionais (invalidacao por versao/hash e TTL).
const agentDocumentCache = new AgentDocumentCache(5 * 60 * 1000);

const BASE_GUARDRAILS = [
  'Você integra o sistema operacional multiagente do Laudo Fácil V2 (BaseTécnica), especializado em engenharia de avaliações (ABNT NBR 14653) e vistorias/perícias de engenharia (ABNT NBR 13752).',
  'REGRAS INEGOCIÁVEIS:',
  '1. Utilize EXCLUSIVAMENTE os dados, resultados de ferramentas e evidências fornecidos nesta requisição.',
  '2. NUNCA invente imóveis, preços, anúncios, áreas, coordenadas, matrículas, vistorias, datas, estatísticas ou textos literais de normas ABNT.',
  '3. Diferencie explicitamente "dado original", "dado extraído", "dado normalizado", "resultado calculado", "recomendação da IA" e "decisão humana".',
  '4. Diferencie sempre preço anunciado, valor efetivamente transacionado, valor fiscal/cadastral, estimativa e informação fornecida pelo usuário.',
  '5. NUNCA emita, assine ou aprove laudos finais autonomamente; indique claramente quando aprovação humana do responsável técnico (CREA/CAU) é obrigatória.',
  '6. Responda em português brasileiro profissional, claro, acessível e preciso. Use linguagem técnica nos relatórios quando necessário, mas explique os termos ao conversar com o usuário.',
].join('\n');

function sanitizeString(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function sanitizeStringList(value: unknown, maxItems: number, maxLen = 180): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, maxLen))
    .slice(0, maxItems);
}

const VALID_TOOL_IDS = new Set<AgentToolId>([
  'searchMarketEvidence',
  'listMarketProviders',
  'analyzeComparable',
  'normalizeMarketData',
  'geocodeProperty',
  'analyzePropertyDocument',
  'inspectDossierCompleteness',
  'calculateValuation',
  'reviewCalculation',
  'checkTechnicalCompliance',
  'analyzeInspectionEvidence',
  'prepareTechnicalReport',
  'auditValuation',
  'retrieveGroundedEvidence',
  'searchKnowledgeBase',
  'searchLegalBase',
  'guideOnboarding',
  'manageOrganization',
  'manageClients',
  'manageProperties',
  'manageJobs',
  'manageDocuments',
  'trackWorkflowStatus',
]);

function sanitizeToolList(value: unknown): AgentToolId[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is AgentToolId => typeof item === 'string' && VALID_TOOL_IDS.has(item as AgentToolId));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export interface AgentPlanResponse {
  workflowType: AgentProject['workflowType'];
  plannerMode: 'nvidia_nim' | 'deterministic_workflow';
  modelVersion: string;
  promptVersion: string;
  rationale: string;
  providerWarning?: string;
  tasks: PlannedTaskSpec[];
}

export async function handleAgentsCatalog(orgId: string): Promise<{
  constitutionVersion: string;
  departments: AgentDepartmentRecord[];
  catalog: Array<AgentRecord & { source?: 'supabase' | 'catalog' }>;
  provider: ReturnType<typeof getNvidiaProviderInfo>;
  source: 'supabase' | 'catalog';
}> {
  let departments: AgentDepartmentRecord[] = [];
  let agents: AgentRecord[] = [];
  let source: 'supabase' | 'catalog' = 'catalog';

  try {
    [departments, agents] = await Promise.all([
      listAgentDepartments(orgId),
      listAgentRecords(orgId),
    ]);
    if (departments.length > 0 && agents.length > 0) {
      source = 'supabase';
    }
  } catch {
    // Falha ao consultar o cadastro operacional: uso do catalogo estatico como
    // referencia de apresentacao (nao substitui o estado persistido na execucao).
    departments = [...PERMANENT_DEPARTMENTS];
    agents = buildInitialOrgAgents([]);
  }

  if (source === 'catalog') {
    departments = [...PERMANENT_DEPARTMENTS];
    agents = buildInitialOrgAgents([]);
  }

  // Marca a origem de cada agente para transparencia de auditoria.
  const catalog = agents.map((agent) => ({
    ...agent,
    source: source === 'supabase' ? ('supabase' as const) : ('catalog' as const),
  }));

  return {
    constitutionVersion: '1.0.0',
    departments,
    catalog,
    provider: getNvidiaProviderInfo(),
    source,
  };
}

export async function handleAgentsPlan(body: Record<string, unknown>): Promise<{
  status: number;
  payload: AgentPlanResponse | { error: string };
}> {
  const prompt = sanitizeString(body.prompt, 4000);
  if (!prompt) {
    return { status: 400, payload: { error: 'Informe uma solicitação para planejamento multiagente.' } };
  }

  const propertyId = sanitizeString(body.propertyId, 128) || undefined;
  const propertyTitle = sanitizeString(body.propertyTitle, 200) || undefined;
  const requestedWorkflow = sanitizeString(body.workflowType, 60) as AgentProject['workflowType'] | '';
  const allowedWorkflows: ReadonlyArray<AgentProject['workflowType']> = [
    'full_valuation',
    'market_research',
    'calculation_review',
    'document_check',
    'report_audit',
    'pending_explanation',
  ];

  const workflowType = allowedWorkflows.includes(requestedWorkflow as AgentProject['workflowType'])
    ? (requestedWorkflow as AgentProject['workflowType'])
    : detectWorkflowTypeFromPrompt(prompt);

  const tasks = buildWorkflowPlan({
    workflowType,
    propertyId,
    propertyTitle,
    userPrompt: prompt,
  });

  const provider = getNvidiaProviderInfo();
  let plannerMode: 'nvidia_nim' | 'deterministic_workflow' = 'deterministic_workflow';
  let modelVersion = 'deterministic-orchestrator-v1';
  let rationale = `Plano estruturado deterministicamente pelo Orquestrador Global para o fluxo "${workflowType}" com ${tasks.length} etapa(s), respeitando dependências e portões de aprovação humana.`;
  let providerWarning: string | undefined;

  if (provider.configured) {
    const aiRes = await callNvidiaAgentModel({
      systemInstruction: `${BASE_GUARDRAILS}\n${buildAgentSystemInstruction(getAgentDefinition(CHIEF_OF_STAFF_ID)!)}\\nVocê está planejando a delegação. Explique a ordem de trabalho em linguagem simples e não afirme que as etapas foram executadas.`,
      userPrompt: JSON.stringify({
        solicitacao: prompt,
        imovel: propertyTitle || propertyId || 'não especificado',
        fluxoDetectado: workflowType,
        etapasPlanejadas: tasks.map((t) => ({
          key: t.localKey,
          agente: t.agentId,
          titulo: t.title,
          dependencias: t.dependencies,
          ferramentas: t.toolsPlanned,
        })),
        instrucao: 'Retorne JSON com {"rationale": "explicação técnica concisa em português (máx 450 caracteres) sobre ordem, frentes paralelas e aprovações humanas necessárias"}.',
      }),
      expectJson: true,
      timeoutMs: 14_000,
    });

    if (aiRes.status === 'success' && aiRes.parsedJson && typeof aiRes.parsedJson.rationale === 'string') {
      plannerMode = 'nvidia_nim';
      modelVersion = aiRes.model || provider.primaryModel;
      rationale = sanitizeString(aiRes.parsedJson.rationale, 800);
    } else {
      providerWarning = aiRes.error || 'NVIDIA NIM indisponível no momento; plano determinístico aplicado.';
    }
  } else {
    providerWarning = 'NVIDIA_API_KEY não configurada no servidor; plano estruturado deterministicamente pelo Orquestrador Global.';
  }

  return {
    status: 200,
    payload: {
      workflowType,
      plannerMode,
      modelVersion,
      promptVersion: AGENT_SYSTEM_PROMPT_VERSION,
      rationale,
      providerWarning,
      tasks,
    },
  };
}

/**
 * Carrega o conjunto de documentos operacionais (compartilhados + individuais)
 * de um agente para composicao de instrucao de execucao.
 */
async function loadAgentDocumentSet(
  orgId: string,
  agentId: string,
): Promise<{
  shared: Array<{ fileName: string; content: string; version?: number; sha256?: string }>;
  individual: Array<{ fileName: string; content: string; version?: number; sha256?: string }>;
}> {
  const sharedDocs: Array<{ fileName: string; content: string; version?: number; sha256?: string }> = [];
  const individualDocs: Array<{ fileName: string; content: string; version?: number; sha256?: string }> = [];

  // Documentos compartilhados (escopo da organizacao)
  for (const fileName of SHARED_DOCUMENT_FILE_NAMES) {
    const documentId = `awd_${orgId}_shared_shared_${fileName.replace(/\.[^/.]+$/, '')}`.replace(
      /[^a-zA-Z0-9_\-]/g,
      '_',
    );
    try {
      const doc = await getAgentDocument(orgId, documentId);
      if (doc) {
        sharedDocs.push({ fileName, content: doc.content, version: doc.version, sha256: doc.sha256 });
      }
    } catch {
      // documento compartilhado ausente: continua sem ele
    }
  }

  // Documentos individuais do agente
  for (const fileName of AGENT_DOCUMENT_FILE_NAMES) {
    try {
      const doc = await getAgentDocumentByAgentAndFile(orgId, 'individual', agentId, fileName);
      if (doc) {
        individualDocs.push({ fileName, content: doc.content, version: doc.version, sha256: doc.sha256 });
      }
    } catch {
      // documento individual ausente: continua sem ele
    }
  }

  return { shared: sharedDocs, individual: individualDocs };
}

/**
 * Monta a instrucao de sistema do agente a partir dos documentos persistidos,
 * com precedencia: guardrails globais < compartilhados < individuais < definicao oficial < contexto da tarefa.
 */
async function buildAgentExecutionInstruction(
  orgId: string,
  agent: AgentRecord,
  taskContext?: string,
): Promise<string> {
  const docs = await loadAgentDocumentSet(orgId, agent.id);
  const composition = composeAgentInstructions({
    agentId: agent.id,
    organizationId: orgId,
    sharedDocuments: docs.shared,
    individualDocuments: docs.individual,
    officialDefinition: {
      name: agent.name,
      roleTitle: agent.roleTitle,
      department: agent.departmentId,
      mission: agent.mission,
      authorizedTools: agent.authorizedTools,
      instructions: agent.instructions,
      version: agent.version,
      status: agent.status,
    },
    taskContext,
  });
  return composition.composedInstruction;
}

export interface AgentExecuteTaskResponse {
  ok: boolean;
  summary: string;
  output: Record<string, unknown>;
  toolsUsed: AgentToolId[];
  sources: string[];
  limitations: string[];
  modelVersion: string;
  promptVersion: string;
  dataClassification: DataClassification;
  needsHumanApproval: boolean;
  approvalActionType?: string;
  auditVerifiedByAgentId?: string;
  memoryDrafts: Array<{
    layer: AgentMemoryLayer;
    dataClassification: DataClassification;
    title: string;
    content: string;
    provenance: string;
  }>;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
}

export interface AgentExecutionAuthContext {
  orgId: string;
  uid: string;
  role: string;
  accessToken?: string;
  email?: string;
}
/**
 * Bloqueio de seguranca seguro: usado quando o cadastro operacional nao pode
 * ser consultado. Nunca autoriza por fallback.
 */
function secureBlock(message: string, code: string, retryable: boolean): AgentExecuteTaskResponse {
  return {
    ok: false,
    summary: 'Execucao bloqueada por seguranca: ' + message,
    output: { authorized: false },
    toolsUsed: [],
    sources: [],
    limitations: [message],
    modelVersion: 'policy-guard-v1',
    promptVersion: AGENT_SYSTEM_PROMPT_VERSION,
    dataClassification: 'recomendacao_ia',
    needsHumanApproval: false,
    memoryDrafts: [],
    error: { code, message, retryable },
  };
}

export async function handleAgentsExecuteTask(
  body: Record<string, unknown>,
  authCtx?: AgentExecutionAuthContext,
): Promise<{
  status: number;
  payload: AgentExecuteTaskResponse | { error: string };
}> {
  const orgId = authCtx?.orgId;
  if (!orgId) {
    return {
      status: 400,
      payload: { error: 'Organizacao nao informada.' },
    };
  }

  const taskRaw = isPlainObject(body.task) ? body.task : null;
  if (!taskRaw) {
    return { status: 400, payload: { error: 'Objeto task e obrigatorio.' } };
  }

  const agentId = sanitizeString(taskRaw.agentId, 128);
  const taskTitle = sanitizeString(taskRaw.title, 220) || 'Tarefa multiagente';
  const taskDescription = sanitizeString(taskRaw.description, 1500);
  const toolsPlanned = sanitizeToolList(taskRaw.toolsPlanned);
  const input = isPlainObject(taskRaw.input) ? taskRaw.input : {};
  const producedByAgentId =
    sanitizeString(taskRaw.producedByAgentId, 128) ||
    sanitizeString(input.producedBy, 128) ||
    undefined;

  // ------------------------------------------------------------------
  // 1. Carrega o registro OFICIAL do agente no Supabase PostgreSQL (organizacao autenticada).
  //    Nao confia em body.agent / status / authorizedTools / departmentId /
  //    canAudit / canDelegateTo enviados pelo navegador.
  //    Qualquer falha na consulta ao banco resulta em bloqueio seguro.
  // ------------------------------------------------------------------
  let agent: AgentRecord | null | undefined = undefined;
  try {
    const record = await getAgentRecord(orgId, agentId);
    agent = record;
  } catch (err) {
    return {
      status: 200,
      payload: secureBlock(
        'Nao foi possivel consultar o cadastro operacional do agente.',
        'SUPABASE_UNAVAILABLE',
        true,
      ),
    };
  }

  if (!agent) {
    return {
      status: 200,
      payload: secureBlock(
        `Agente "${agentId}" nao encontrado na organizacao "${orgId}".`,
        'AGENT_NOT_FOUND',
        false,
      ),
    };
  }

  // ------------------------------------------------------------------
  // 2. Agente contratado e nao desativado. Qualquer outro status bloqueia.
  // ------------------------------------------------------------------
  if (agent.status !== 'hired') {
    return {
      status: 200,
      payload: secureBlock(
        `Agente "${agent.name}" nao esta ativo (estado atual: ${agent.status}).`,
        'AGENT_NOT_HIRED',
        false,
      ),
    };
  }

  // ------------------------------------------------------------------
  // 3. Ferramentas obtidas exclusivamente do registro oficial.
  // ------------------------------------------------------------------
  const authorizedTools = [...agent.authorizedTools];

  // ------------------------------------------------------------------
  // 4. Ferramentas solicitadas devem pertencer à lista autorizada.
  // ------------------------------------------------------------------
  for (const toolId of toolsPlanned) {
    if (!authorizedTools.includes(toolId)) {
      return {
        status: 200,
        payload: secureBlock(
          `Agente "${agent.name}" nao possui permissao para executar a ferramenta "${toolId}".`,
          'UNAUTHORIZED_AGENT_OR_TOOL',
          false,
        ),
      };
    }
  }

  // ------------------------------------------------------------------
  // 5. Hierarquia e autorizacao de delegacao.
  //    Se a tarefa foi produzida/delegada por outro agente, esse agente deve
  //    estar autorizado a delegar para este (canDelegateTo).
  // ------------------------------------------------------------------
  if (producedByAgentId) {
    let producer: AgentRecord | null | undefined = undefined;
    try {
      const rec = await getAgentRecord(orgId, producedByAgentId);
      producer = rec;
    } catch {
      return {
        status: 200,
        payload: secureBlock(
          'Nao foi possivel verificar o agente produtor da tarefa.',
          'SUPABASE_UNAVAILABLE',
          true,
        ),
      };
    }
    if (!producer) {
      return {
        status: 200,
        payload: secureBlock(
          `Agente produtor "${producedByAgentId}" nao encontrado na organizacao.`,
          'PRODUCER_AGENT_NOT_FOUND',
          false,
        ),
      };
    }
    if (producer.status !== 'hired') {
      return {
        status: 200,
        payload: secureBlock(
          `Agente produtor "${producer.name}" nao esta ativo (estado: ${producer.status}).`,
          'PRODUCER_AGENT_NOT_HIRED',
          false,
        ),
      };
    }
    if (!producer.canDelegateTo || !producer.canDelegateTo.includes(agentId)) {
      return {
        status: 200,
        payload: secureBlock(
          `Agente "${producer.name}" nao esta autorizado a delegar tarefas para "${agent.name}".`,
          'DELEGATION_NOT_AUTHORIZED',
          false,
        ),
      };
    }
  }

  const isAuditTask =
    agent.departmentId === 'quality_audit' ||
    toolsPlanned.includes('auditValuation');

  // ------------------------------------------------------------------
  // 6. Autorizacao de execucao (ferramentas + independencia de auditoria).
  // ------------------------------------------------------------------
  const authCheck = verifyAgentTaskAuthorization({
    agent,
    toolsToUse: toolsPlanned,
    producerAgentId: producedByAgentId,
    isAuditTask,
  });

  if (!authCheck.allowed || !agent) {
    return {
      status: 200,
      payload: {
        ok: false,
        summary: authCheck.deniedReason || 'Execucao negada pela politica de autorizacao.',
        output: { authorized: false },
        toolsUsed: [],
        sources: [],
        limitations: [authCheck.deniedReason || 'Agente nao autorizado.'],
        modelVersion: 'policy-guard-v1',
        promptVersion: AGENT_SYSTEM_PROMPT_VERSION,
        dataClassification: 'recomendacao_ia',
        needsHumanApproval: false,
        memoryDrafts: [],
        error: {
          code: 'UNAUTHORIZED_AGENT_OR_TOOL',
          message: authCheck.deniedReason || 'Autorizacao negada.',
          retryable: false,
        },
      },
    };
  }

  // ------------------------------------------------------------------
  // 7. Composicao de instrucao de execucao a partir dos documentos persistidos.
  // ------------------------------------------------------------------
  let agentInstruction: string;
  try {
    agentInstruction = await buildAgentExecutionInstruction(orgId, agent, taskDescription);
  } catch {
    // Falha ao carregar documentos: nao bloqueia a execucao, mas usa a
    // definicao oficial como fallback de apresentacao e registra a limitacao.
    agentInstruction = buildAgentSystemInstruction(agent);
  }

  const ctxRaw = isPlainObject(body.context) ? body.context : {};
  let authoritativeCalculations: AgentToolContextSnapshot['calculations'] = [];
  let authoritativeSamples: AgentToolContextSnapshot['samples'] = [];
  const contextJobId = isPlainObject(ctxRaw.job) && typeof ctxRaw.job.id === 'string' ? ctxRaw.job.id : '';
  if (contextJobId) {
    try {
      const admin = getSupabaseAdminClient();
      const [calculationResult, sampleResult] = await Promise.all([
        admin.from('calculations')
          .select('id,method,estimated_value,estimated_unit_value,version_number,parameters,warnings,run_status,input_fingerprint,output_fingerprint')
          .eq('organization_id', orgId).eq('job_id', contextJobId)
          .order('version_number', { ascending: false }),
        admin.from('market_samples')
          .select('id,code,source,total_price,area,transaction_type,excluded,is_demo,snapshot_sha256,area_type')
          .eq('organization_id', orgId).eq('job_id', contextJobId),
      ]);
      if (!calculationResult.error) {
        const calculationIds = (calculationResult.data ?? []).map((row) => row.id);
        const reviewResult = calculationIds.length
          ? await admin.from('calculation_reviews')
              .select('id,calculation_id,decision,rationale,reviewer_name,reviewer_council,reviewer_registration,created_by,created_at,input_fingerprint,output_fingerprint')
              .eq('organization_id', orgId).eq('job_id', contextJobId).in('calculation_id', calculationIds)
              .order('created_at', { ascending: false }).order('id', { ascending: false })
          : { data: [], error: null };
        const latestReviews = new Map<string, Record<string, unknown>>();
        if (!reviewResult.error) {
          for (const review of reviewResult.data ?? []) {
            if (!latestReviews.has(review.calculation_id)) latestReviews.set(review.calculation_id, review as Record<string, unknown>);
          }
        }
        authoritativeCalculations = (calculationResult.data ?? []).map((row) => {
          const review = latestReviews.get(row.id);
          const matches = Boolean(review)
            && review?.input_fingerprint === row.input_fingerprint
            && review?.output_fingerprint === row.output_fingerprint;
          return {
            id: row.id, method: row.method,
            estimatedValue: row.estimated_value ?? undefined,
            estimatedUnitValue: row.estimated_unit_value ?? undefined,
            versionNumber: row.version_number,
            parameters: row.parameters ?? {},
            warnings: Array.isArray(row.warnings) ? row.warnings : [],
            runStatus: row.run_status,
            professionalReview: review ? {
              id: String(review.id),
              decision: matches ? String(review.decision) : 'stale',
              rationale: String(review.rationale ?? ''),
              reviewerName: String(review.reviewer_name ?? ''),
              reviewerCouncil: String(review.reviewer_council ?? ''),
              reviewerRegistration: String(review.reviewer_registration ?? ''),
              reviewerId: String(review.created_by ?? ''),
              reviewedAt: String(review.created_at ?? ''),
              inputFingerprint: String(review.input_fingerprint ?? ''),
              outputFingerprint: String(review.output_fingerprint ?? ''),
            } : undefined,
          } as unknown as NonNullable<AgentToolContextSnapshot['calculations']>[number];
        });
      }
      if (!sampleResult.error) {
        authoritativeSamples = (sampleResult.data ?? []).map((row) => ({
          id: row.id, code: row.code, source: row.source,
          totalPrice: Number(row.total_price), area: Number(row.area),
          transactionType: row.transaction_type ?? undefined,
          excluded: Boolean(row.excluded), isDemo: Boolean(row.is_demo),
          snapshotSha256: row.snapshot_sha256 ?? undefined,
          areaType: row.area_type ?? undefined,
        })) as NonNullable<AgentToolContextSnapshot['samples']>;
      }
    } catch {
      authoritativeCalculations = [];
      authoritativeSamples = [];
    }
  }
  let methodologyDecisionVerified = false;
  let toolInput: Record<string, unknown> = input;
  if (toolsPlanned.includes('calculateValuation')) {
    const jobId = isPlainObject(ctxRaw.job) && typeof ctxRaw.job.id === 'string' ? ctxRaw.job.id : '';
    const requestedMethod = typeof input.method === 'string' ? input.method.trim() : '';
    const methodologyMethod = requestedMethod === 'regressao_linear_multipla' ? 'comparativo_direto' : requestedMethod;
    const requestedDecisionId = typeof input.methodologyDecisionId === 'string'
      ? input.methodologyDecisionId.trim()
      : '';
    if (jobId) {
      try {
        const admin = getSupabaseAdminClient();
        // A decisão mais recente do trabalho é a fonte de verdade. O usuário não
        // precisa copiar manualmente o ID salvo no Catálogo Metodológico.
        const { data: latestDecision, error: decisionError } = await admin.from('methodology_decisions')
          .select('id,organization_id,job_id,method_id,catalog_version,decision_status,candidate_status')
          .eq('organization_id', orgId)
          .eq('job_id', jobId)
          .eq('decision_status', 'confirmed')
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(1)
          .maybeSingle();

        const decisionMatches = !decisionError && latestDecision
          && (!requestedDecisionId || requestedDecisionId === latestDecision.id)
          && (!methodologyMethod || methodologyMethod === latestDecision.method_id)
          && ['eligible', 'eligible_with_conditions'].includes(latestDecision.candidate_status);

        if (decisionMatches && latestDecision) {
          const [versionResult, eventResult] = await Promise.all([
            admin.from('methodology_catalog_versions')
              .select('status')
              .eq('version', latestDecision.catalog_version)
              .maybeSingle(),
            admin.from('methodology_decision_events')
              .select('id,event_type')
              .eq('organization_id', orgId)
              .eq('decision_id', latestDecision.id)
              .in('event_type', ['invalidated', 'revalidated'])
              .order('created_at', { ascending: false })
              .order('id', { ascending: false })
              .limit(1)
              .maybeSingle(),
          ]);
          methodologyDecisionVerified = !versionResult.error
            && versionResult.data?.status === 'published'
            && !eventResult.error
            && !isLatestMethodologyDecisionInvalidated(eventResult.data);
          if (methodologyDecisionVerified) {
            toolInput = {
              ...input,
              method: latestDecision.method_id,
              requestedTechnique: requestedMethod === 'regressao_linear_multipla' ? requestedMethod : undefined,
              methodologyDecisionId: latestDecision.id,
            };
          }
        }
      } catch {
        methodologyDecisionVerified = false;
      }
    }
  }

  let responsibleProfessionalVerified = false;
  let authoritativeOrganization: AgentToolContextSnapshot['organization'];
  let reviewerIdentity: AgentToolContextSnapshot['reviewerIdentity'];
  let authoritativeJob: AgentToolContextSnapshot['job'];
  let authoritativeProperty: AgentToolContextSnapshot['property'];
  let authoritativeReport: AgentToolContextSnapshot['report'];
  let authoritativeDocuments: AgentToolContextSnapshot['documents'] = [];
  let authoritativeFindings: AgentToolContextSnapshot['findings'] = [];
  let authoritativePhotos: AgentToolContextSnapshot['photos'] = [];
  let clientSnapshot: AgentToolContextSnapshot['client'];
  let authoritativeTemplateSections: AgentToolContextSnapshot['templateSections'];
  try {
    const admin = getSupabaseAdminClient();
    const { data: organizationRow, error: organizationError } = await admin.from('organizations').select('*').eq('id', orgId).maybeSingle();
    const { data: professionalRow, error: professionalError } = await admin.from('professionals').select('name,council_type,registration_number')
      .eq('organization_id', orgId).eq('linked_user_id', authCtx.uid).is('deleted_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!professionalError && professionalRow && typeof professionalRow.name === 'string') reviewerIdentity = {
      name: professionalRow.name, council: String(professionalRow.council_type ?? ''), registration: String(professionalRow.registration_number ?? ''),
    };
    if (!organizationError && organizationRow) authoritativeOrganization = rowToCamel<Record<string, unknown>>(organizationRow as Record<string, unknown>) as unknown as AgentToolContextSnapshot['organization'];
    const requestedJobId = isPlainObject(ctxRaw.job) && typeof ctxRaw.job.id === 'string' ? ctxRaw.job.id : '';
    if (requestedJobId) {
      const { data: jobRow, error: jobError } = await admin.from('jobs').select('*')
        .eq('organization_id', orgId).eq('id', requestedJobId).maybeSingle();
      if (!jobError && jobRow) {
        authoritativeJob = rowToCamel<Record<string, unknown>>(jobRow as Record<string, unknown>) as unknown as AgentToolContextSnapshot['job'];
        const responsibleProfessionalId = typeof authoritativeJob?.responsibleProfId === 'string' ? authoritativeJob.responsibleProfId : '';
        if (responsibleProfessionalId) {
          const { data: responsibleProfessional, error: responsibleProfessionalError } = await admin.from('professionals').select('id')
            .eq('organization_id', orgId).eq('id', responsibleProfessionalId).eq('linked_user_id', authCtx.uid)
            .is('deleted_at', null).maybeSingle();
          responsibleProfessionalVerified = !responsibleProfessionalError && Boolean(responsibleProfessional?.id);
        }
        const propertyId = typeof authoritativeJob?.propertyId === 'string' ? authoritativeJob.propertyId : '';
        if (propertyId) {
          const { data: documentRows, error: documentError } = await admin.from('documents').select('*')
            .eq('organization_id', orgId).eq('property_id', propertyId).is('deleted_at', null).order('created_at', { ascending: false });
          if (!documentError) authoritativeDocuments = (documentRows ?? []).map((row) => rowToCamel<Record<string, unknown>>(row as Record<string, unknown>) as unknown as NonNullable<AgentToolContextSnapshot['documents']>[number]).filter((document) => !document.isDemo && document.category !== 'laudo_parecer');
          const { data: propertyRow, error: propertyError } = await admin.from('properties').select('*')
            .eq('organization_id', orgId).eq('id', propertyId).maybeSingle();
          if (!propertyError && propertyRow) {
            authoritativeProperty = rowToCamel<Record<string, unknown>>(propertyRow as Record<string, unknown>) as unknown as AgentToolContextSnapshot['property'];
          }
        }
        const clientId = typeof authoritativeJob?.clientId === 'string' ? authoritativeJob.clientId : '';
        if (clientId) {
          const { data: clientRow, error: clientError } = await admin.from('clients').select('*')
            .eq('organization_id', orgId).eq('id', clientId).maybeSingle();
          if (!clientError && clientRow) clientSnapshot = rowToCamel<Record<string, unknown>>(clientRow as Record<string, unknown>) as unknown as AgentToolContextSnapshot['client'];
        }
      }
    }
    const [findingsResult, photosResult] = contextJobId ? await Promise.all([
      admin.from('inspection_findings').select('*').eq('organization_id', orgId).eq('job_id', contextJobId),
      admin.from('job_photos').select('*').eq('organization_id', orgId).eq('job_id', contextJobId),
    ]) : [{ data: [], error: null }, { data: [], error: null }];
    if (!findingsResult.error) authoritativeFindings = (findingsResult.data ?? []).map((row) => rowToCamel<Record<string, unknown>>(row as Record<string, unknown>) as unknown as NonNullable<AgentToolContextSnapshot['findings']>[number]);
    if (!photosResult.error) authoritativePhotos = (photosResult.data ?? []).map((row) => rowToCamel<Record<string, unknown>>(row as Record<string, unknown>) as unknown as NonNullable<AgentToolContextSnapshot['photos']>[number]);
    const requestedReportId = isPlainObject(ctxRaw.report) && typeof ctxRaw.report.id === 'string' ? ctxRaw.report.id : '';
    if (requestedReportId) {
      const { data: reportRow, error: reportError } = await admin.from('reports').select('*')
        .eq('organization_id', orgId).eq('id', requestedReportId).maybeSingle();
      if (!reportError && reportRow) {
        authoritativeReport = rowToCamel<Record<string, unknown>>(reportRow as Record<string, unknown>) as unknown as AgentToolContextSnapshot['report'];
        const templateId = typeof authoritativeReport?.templateId === 'string' ? authoritativeReport.templateId : '';
        if (templateId) {
          const { data: templateRow, error: templateError } = await admin.from('report_templates').select('sections')
            .eq('organization_id', orgId).eq('id', templateId).maybeSingle();
          if (!templateError && Array.isArray(templateRow?.sections)) {
            authoritativeTemplateSections = templateRow.sections as AgentToolContextSnapshot['templateSections'];
          }
        }
      }
    }
  } catch {
    authoritativeJob = undefined;
    authoritativeProperty = undefined;
    authoritativeReport = undefined;
    authoritativeDocuments = [];
    authoritativeFindings = [];
    authoritativePhotos = [];
    clientSnapshot = undefined;
    authoritativeTemplateSections = undefined;
  }

  const rawConfirmations = isPlainObject(body.confirmations) ? body.confirmations : {};
  const requestTaskId = typeof taskRaw.taskId === 'string' ? taskRaw.taskId : typeof taskRaw.id === 'string' ? taskRaw.id : '';
  const confirmations = requestTaskId && rawConfirmations.taskId === requestTaskId ? rawConfirmations : {};
  const explicitReportIssuanceStatus = confirmations.issueReportVersionStatus === 'emitido' || confirmations.issueReportVersionStatus === 'retificado'
    ? confirmations.issueReportVersionStatus : undefined;
  let requestExecutionContext: AgentToolContextSnapshot['executionContext'];
  if (authCtx.accessToken) {
    try {
      requestExecutionContext = { client: createSupabaseUserClient(authCtx.accessToken), userId: authCtx.uid };
    } catch {
      requestExecutionContext = undefined;
    }
  }

  const contextSnapshot: AgentToolContextSnapshot = {
    organizationId: orgId,
    explicitReportIssuanceConfirmed: confirmations.issueReportVersion === true,
    explicitReportIssuanceReason: typeof confirmations.issueReportVersionReason === 'string' ? confirmations.issueReportVersionReason : undefined,
    explicitReportIssuanceStatus,
    explicitCalculationConfirmed: confirmations.calculateValuation === true,
    explicitCalculationReason: typeof confirmations.calculateValuationReason === 'string' ? confirmations.calculateValuationReason : undefined,
    explicitRegressionSpecConfirmed: confirmations.regressionSpecification === true,
    explicitReviewConfirmed: confirmations.reviewCalculation === true,
    explicitReviewDecision: ['approved','rejected','returned_for_correction'].includes(String(confirmations.reviewCalculationDecision)) ? confirmations.reviewCalculationDecision as 'approved' | 'rejected' | 'returned_for_correction' : undefined,
    explicitReviewReason: typeof confirmations.reviewCalculationReason === 'string' ? confirmations.reviewCalculationReason : undefined,
    reviewerIdentity,
    responsibleProfessionalVerified,
    executionContext: requestExecutionContext ? { ...requestExecutionContext, userEmail: authCtx.email } : undefined,
    organization: authoritativeOrganization,
    client: clientSnapshot,
    templateSections: authoritativeTemplateSections,
    methodologyDecisionVerified,
    property: authoritativeProperty,
    job: authoritativeJob,
    documents: authoritativeDocuments,
    evidence: Array.isArray(ctxRaw.evidence) ? (ctxRaw.evidence as AgentToolContextSnapshot['evidence']) : [],
    samples: authoritativeSamples,
    candidates: Array.isArray(ctxRaw.candidates) ? (ctxRaw.candidates as AgentToolContextSnapshot['candidates']) : [],
    calculations: authoritativeCalculations,
    report: authoritativeReport,
    findings: authoritativeFindings,
    photos: authoritativePhotos,
    hasInspectionRecord: Boolean(ctxRaw.hasInspectionRecord),
  };

  const toolResults: AgentToolExecutionResult[] = [];
  const toolsUsed: AgentToolId[] = [];
  const allSources: string[] = [];
  const allLimitations: string[] = [];

  for (const toolId of toolsPlanned) {
    try {
      const res = await runAuthorizedAgentTool(toolId, contextSnapshot, toolInput);
      toolResults.push(res);
      toolsUsed.push(toolId);
      for (const s of res.sources) {
        if (!allSources.includes(s)) allSources.push(s);
      }
      for (const l of res.limitations) {
        if (!allLimitations.includes(l)) allLimitations.push(l);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 200) : 'Erro inesperado na ferramenta.';
      toolResults.push({
        toolId,
        ok: false,
        summary: `Falha ao executar ${toolId}: ${msg}`,
        data: {},
        sources: [],
        limitations: [msg],
      });
      toolsUsed.push(toolId);
      allLimitations.push(`Falha técnica em ${toolId}: ${msg}`);
    }
  }

  const deterministicSummary = toolResults.length > 0
    ? toolResults.map((r) => `[${r.toolId}] ${r.summary}`).join(' | ')
    : `Etapa "${taskTitle}" analisada sem ferramentas adicionais configuradas.`;

  let finalSummary = deterministicSummary.slice(0, 1200);
  let aiNarrative: string | undefined;
  let modelVersion = 'deterministic-engines-v1';

  const provider = getNvidiaProviderInfo();
  if (provider.configured && toolResults.length > 0) {
    const compactResults = toolResults.map((r) => ({
      toolId: r.toolId,
      ok: r.ok,
      summary: r.summary,
      limitations: r.limitations.slice(0, 6),
      sources: r.sources.slice(0, 6),
    }));
    const aiRes = await callNvidiaAgentModel({
      systemInstruction: `${BASE_GUARDRAILS}\n${agentInstruction}`,
      userPrompt: JSON.stringify({
        tarefa: taskTitle,
        descricao: taskDescription,
        resultadosFerramentasReais: compactResults,
        instrucao:
          'Redija uma síntese técnica concisa (máx 700 caracteres) baseada EXCLUSIVAMENTE nos resultados das ferramentas reais acima. Aponte pendências, limitações e se requer aprovação humana.',
      }),
      expectJson: false,
      timeoutMs: 16_000,
    });
    if (aiRes.status === 'success' && aiRes.text) {
      aiNarrative = aiRes.text.slice(0, 2000);
      finalSummary = aiRes.text.slice(0, 1000);
      modelVersion = aiRes.model || provider.primaryModel;
    } else if (aiRes.error) {
      allLimitations.push(`Síntese NVIDIA NIM indisponível (${aiRes.error}); resultado determinístico oficial preservado.`);
    }
  } else if (!provider.configured) {
    allLimitations.push('NVIDIA_API_KEY ausente neste ambiente: síntese textual executada apenas pelos motores determinísticos oficiais.');
  }

  const approvalRequired = Boolean(taskRaw.approvalRequired);
  const approvalActionType = sanitizeString(taskRaw.approvalActionType, 40) || undefined;
  const anyToolOk = toolResults.length === 0 || toolResults.some((r) => r.ok);
  const successfulCalculation = toolResults.some((result) => result.toolId === 'calculateValuation' && result.ok);
  const hasCalcTool = toolsUsed.includes('calculateValuation');
  const dataClassification: DataClassification = successfulCalculation ? 'resultado_calculado' : 'recomendacao_ia';

  const memoryDrafts: AgentExecuteTaskResponse['memoryDrafts'] = [
    {
      layer: 'tarefa',
      dataClassification,
      title: `${agent.name}: ${taskTitle}`.slice(0, 200),
      content: finalSummary.slice(0, 2500),
      provenance: `Ferramentas: ${toolsUsed.join(', ') || 'nenhuma'} | Modelo: ${modelVersion}`.slice(0, 380),
    },
  ];

  if (contextSnapshot.property?.id) {
    memoryDrafts.push({
      layer: successfulCalculation ? 'avaliacao' : 'imovel',
      dataClassification,
      title: `Evidência ${agent.roleTitle} — ${contextSnapshot.property.code || contextSnapshot.property.title}`.slice(0, 200),
      content: finalSummary.slice(0, 2500),
      provenance: `Agente ${agent.id} (${agent.version}) | Tarefa: ${taskTitle}`.slice(0, 380),
    });
  }

  return {
    status: 200,
    payload: {
      ok: anyToolOk,
      summary: finalSummary,
      output: {
        agentId: agent.id,
        agentName: agent.name,
        roleTitle: agent.roleTitle,
        deterministicSummary: deterministicSummary.slice(0, 1500),
        aiNarrative,
        toolResults: toolResults.map((r) => ({
          toolId: r.toolId,
          ok: r.ok,
          summary: r.summary,
          data: r.data,
          sources: r.sources.slice(0, 15),
          limitations: r.limitations.slice(0, 15),
        })),
      },
      toolsUsed,
      sources: allSources.slice(0, 50),
      limitations: allLimitations.slice(0, 30),
      modelVersion,
      promptVersion: AGENT_SYSTEM_PROMPT_VERSION,
      dataClassification,
      needsHumanApproval: approvalRequired || (hasCalcTool && !successfulCalculation),
      approvalActionType,
      auditVerifiedByAgentId: isAuditTask ? agent.id : undefined,
      memoryDrafts,
      error: anyToolOk
        ? undefined
        : {
            code: 'TOOL_DATA_INSUFFICIENT',
            message: allLimitations[0] || 'Dados insuficientes para concluir todas as ferramentas desta etapa.',
            retryable: false,
          },
    },
  };
}

export async function handleAgentsChat(body: Record<string, unknown>): Promise<{
  status: number;
  payload: {
    reply: string;
    modelVersion: string;
    suggestedWorkflowType: AgentProject['workflowType'];
    providerConfigured: boolean;
    providerWarning?: string;
  } | { error: string };
}> {
  const message = sanitizeString(body.message, 3000);
  if (!message) {
    return { status: 400, payload: { error: 'Escreva o que você precisa organizar, conferir ou analisar.' } };
  }

  const suggestedWorkflowType = detectWorkflowTypeFromPrompt(message);
  const propertyTitle = sanitizeString(body.propertyTitle, 200) || undefined;
  const activeCounts = isPlainObject(body.summaryCounts) ? body.summaryCounts : {};
  const recentProjects = sanitizeStringList(body.recentProjects, 8, 220);
  const pendingApprovals = sanitizeStringList(body.pendingApprovals, 8, 220);

  const provider = getNvidiaProviderInfo();
  if (provider.configured) {
    const aiRes = await callNvidiaAgentModel({
      systemInstruction: `${BASE_GUARDRAILS}\n${buildAgentSystemInstruction(getAgentDefinition(CHIEF_OF_STAFF_ID)!)}\nConverse com a pessoa, entenda o objetivo, identifique o fluxo adequado e indique uma continuidade útil. Não afirme que tarefas foram executadas antes da confirmação persistida.`,
      userPrompt: JSON.stringify({
        mensagemUsuario: message,
        imovelContexto: propertyTitle || 'organização (geral)',
        fluxoSugerido: suggestedWorkflowType,
        contadoresPersistidos: activeCounts,
        projetosRecentes: recentProjects,
        aprovacoesPendentes: pendingApprovals,
      }),
      expectJson: false,
      timeoutMs: 16_000,
    });

    if (aiRes.status === 'success' && aiRes.text) {
      return {
        status: 200,
        payload: {
          reply: aiRes.text.slice(0, 3500),
          modelVersion: aiRes.model || provider.primaryModel,
          suggestedWorkflowType,
          providerConfigured: true,
        },
      };
    }

    return {
      status: 200,
      payload: {
        reply: [
          `Recebi sua solicitação${propertyTitle ? ` para \"${propertyTitle}\"` : ''}.`,
          `Identifiquei o caminho de trabalho mais adequado: ${suggestedWorkflowType.replace(/_/g, ' ')}.`,
          `Aprovações humanas pendentes registradas: ${pendingApprovals.length}.`,
          'Ainda não iniciei nenhuma tarefa. O plano pode ser conferido e iniciado pelo comando de execução disponível nesta tela.',
        ].join('\n\n'),
        modelVersion: 'deterministic-chief-of-staff-v1',
        suggestedWorkflowType,
        providerConfigured: true,
        providerWarning: aiRes.error,
      },
    };
  }

  return {
    status: 200,
    payload: {
      reply: [
        'Sou o Coordenador Executivo. Neste momento, a análise avançada está indisponível, mas posso organizar sua solicitação em etapas claras.',
        `Imóvel em foco: ${propertyTitle || 'Visão geral da organização'}.`,
        `O caminho recomendado é: "${suggestedWorkflowType.replace(/_/g, ' ')}".`,
        pendingApprovals.length > 0
          ? `Aprovações humanas aguardando decisão (${pendingApprovals.length}): ${pendingApprovals.join('; ')}.`
          : 'Não há aprovações humanas pendentes registradas neste contexto.',
        'Se quiser avançar, use "Criar e executar plano" para conferir as etapas e iniciar o trabalho. Nenhuma tarefa foi executada ainda.',
      ].join('\n\n'),
      modelVersion: 'deterministic-chief-of-staff-v1',
      suggestedWorkflowType,
      providerConfigured: false,
      providerWarning: 'NVIDIA_API_KEY não configurada no servidor.',
    },
  };
}

export interface OnboardingGuideResponsePayload {
  agentId: string;
  agentName: string;
  mode: 'pre_org' | 'org_verified';
  step: OnboardingStepNumber;
  reply: string;
  conceptTip: string;
  quickPrompts: string[];
  gaps: OnboardingGapItem[];
  suggestions: OnboardingFieldSuggestion[];
  alreadyFilledFields: string[];
  modelVersion: string;
  providerConfigured: boolean;
  providerWarning?: string;
}

function normalizeStepNumber(raw: unknown): OnboardingStepNumber | null {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1 || num > 7) return null;
  return Math.floor(num) as OnboardingStepNumber;
}

function sanitizeAiSuggestions(
  rawList: unknown,
  currentFields: Record<string, string>,
  fallbackList: OnboardingFieldSuggestion[],
  userMessage: string,
): OnboardingFieldSuggestion[] {
  if (!Array.isArray(rawList) || rawList.length === 0) return fallbackList;
  const userLower = userMessage.toLowerCase();
  const out: OnboardingFieldSuggestion[] = [];
  for (const item of rawList.slice(0, 12)) {
    if (!isPlainObject(item)) continue;
    const field = sanitizeString(item.field, 40);
    const value = sanitizeString(item.value, 180);
    if (!field || !value || !(field in ONBOARDING_FIELD_LABELS)) continue;
    // Anti-hallucination guard: for document/number fields, require literal presence of digits in user message
    if (field === 'cnpj' || field === 'document' || field === 'zipCode' || field === 'matricula') {
      const valueDigits = value.replace(/\D/g, '');
      const userDigits = userMessage.replace(/\D/g, '');
      if (valueDigits.length > 0 && !userDigits.includes(valueDigits)) continue;
    }
    if (field === 'email' && !userLower.includes(value.toLowerCase())) continue;
    const currentValue = currentFields[field] || undefined;
    if (currentValue && currentValue.toLowerCase() === value.toLowerCase()) continue;
    out.push({
      field,
      label: ONBOARDING_FIELD_LABELS[field],
      value,
      currentValue,
      willOverwrite: Boolean(currentValue),
      provenance: 'sugerida_ia',
      reason: sanitizeString(item.reason, 180) || 'Sugerido a partir da sua mensagem.',
    });
  }
  return out.length > 0 ? out : fallbackList;
}

/**
 * Handler oficial do agente especialista `onboarding_guide` (Clara Mendes).
 * Funciona em modo pré-org (Etapa 1, sem acesso a dados organizacionais) e pós-org (Etapas 2–7).
 * Utiliza EXCLUSIVAMENTE NVIDIA/Nemotron com fallback determinístico seguro.
 */
export async function handleOnboardingGuide(
  body: Record<string, unknown>,
  authCtx: { uid: string; orgId?: string; mode: 'pre_org' | 'org_verified' },
): Promise<{
  status: number;
  payload: OnboardingGuideResponsePayload | { error: string };
}> {
  const step = normalizeStepNumber(body.step);
  if (!step) {
    return { status: 400, payload: { error: 'Etapa de cadastro inválida (esperado entre 1 e 7).' } };
  }
  const message = sanitizeString(body.message, 2000);
  const rawFields = isPlainObject(body.fields) ? body.fields : {};
  const minimalFields = sanitizeOnboardingContext(step, rawFields);
  const guidance = getStepGuidanceMeta(step, minimalFields);
  const deterministicSuggestions = message
    ? extractStructuredSuggestionsFromText(step, message, minimalFields)
    : [];

  const guideDef = getAgentDefinition(ONBOARDING_GUIDE_ID);
  const provider = getNvidiaProviderInfo();

  if (message && provider.configured && guideDef) {
    const aiRes = await callNvidiaAgentModel({
      systemInstruction: [
        BASE_GUARDRAILS,
        buildAgentSystemInstruction(guideDef),
        'Você está operando no painel discreto de apoio ao cadastro inicial (onboarding).',
        'REGRAS ESTRITAS:',
        '1. Nunca invente CPF, CNPJ, endereço, CEP, matrícula, e-mail, telefone, áreas ou nomes.',
        '2. Só inclua um campo em "suggestions" se a informação veio literalmente da mensagem do usuário.',
        '3. Não peça novamente campos já presentes em "camposJaPreenchidos".',
        '4. Em modo "pre_org", você não possui acesso a nenhuma organização.',
        'Responda EXCLUSIVAMENTE em JSON no formato: { "reply": "texto claro e curto em português", "suggestions": [{ "field": "nome_campo", "value": "valor", "reason": "motivo curto" }] }.',
      ].join('\n'),
      userPrompt: JSON.stringify({
        modo: authCtx.mode,
        etapaAtual: step,
        camposJaPreenchidos: minimalFields,
        lacunasDetectadas: guidance.gaps.map((g) => ({ campo: g.field, severidade: g.severity, msg: g.message })),
        mensagemUsuario: message,
      }),
      expectJson: true,
      timeoutMs: 14_000,
    });

    if (aiRes.status === 'success' && aiRes.parsedJson) {
      const replyText =
        sanitizeString(aiRes.parsedJson.reply, 2000) ||
        buildDeterministicOnboardingReply({
          step,
          message,
          fields: minimalFields,
          suggestions: deterministicSuggestions,
        });
      const suggestions = sanitizeAiSuggestions(
        aiRes.parsedJson.suggestions,
        minimalFields,
        deterministicSuggestions,
        message,
      );
      return {
        status: 200,
        payload: {
          agentId: ONBOARDING_GUIDE_ID,
          agentName: guideDef.name,
          mode: authCtx.mode,
          step,
          reply: replyText,
          conceptTip: guidance.conceptTip,
          quickPrompts: guidance.quickPrompts,
          gaps: guidance.gaps,
          suggestions,
          alreadyFilledFields: guidance.alreadyFilledFields,
          modelVersion: aiRes.model || provider.primaryModel,
          providerConfigured: true,
        },
      };
    }

    return {
      status: 200,
      payload: {
        agentId: ONBOARDING_GUIDE_ID,
        agentName: guideDef.name,
        mode: authCtx.mode,
        step,
        reply: buildDeterministicOnboardingReply({
          step,
          message,
          fields: minimalFields,
          suggestions: deterministicSuggestions,
        }),
        conceptTip: guidance.conceptTip,
        quickPrompts: guidance.quickPrompts,
        gaps: guidance.gaps,
        suggestions: deterministicSuggestions,
        alreadyFilledFields: guidance.alreadyFilledFields,
        modelVersion: 'deterministic-onboarding-guide-v1',
        providerConfigured: true,
        providerWarning: aiRes.error,
      },
    };
  }

  return {
    status: 200,
    payload: {
      agentId: ONBOARDING_GUIDE_ID,
      agentName: guideDef?.name ?? 'Clara Mendes',
      mode: authCtx.mode,
      step,
      reply: message
        ? buildDeterministicOnboardingReply({
            step,
            message,
            fields: minimalFields,
            suggestions: deterministicSuggestions,
          })
        : guidance.welcomeMessage,
      conceptTip: guidance.conceptTip,
      quickPrompts: guidance.quickPrompts,
      gaps: guidance.gaps,
      suggestions: deterministicSuggestions,
      alreadyFilledFields: guidance.alreadyFilledFields,
      modelVersion: 'deterministic-onboarding-guide-v1',
      providerConfigured: provider.configured,
      providerWarning:
        message && !provider.configured ? 'NVIDIA_API_KEY não configurada no servidor.' : undefined,
    },
  };
}

const VALID_OPERATION_DOMAINS = new Set([
  'organization',
  'clients',
  'properties',
  'jobs',
  'documents',
  'tracking',
]);

const VALID_OPERATION_ACTIONS = new Set([
  'get',
  'search',
  'list',
  'list_members',
  'create',
  'update',
  'delete',
  'close_or_emit',
  'update_meta',
  'identify_missing',
  'replace_official',
  'summary',
  'pendings',
  'next_steps',
]);

/**
 * Interpreta solicitações conversacionais em linguagem natural em intenções tipadas
 * para execução pela camada central `src/lib/businessOperations.ts` no cliente autenticado.
 * Não realiza gravações privilegiadas no banco pelo servidor.
 */
export async function handleOperationalChatInterpret(
  body: Record<string, unknown>,
): Promise<{
  status: number;
  payload:
    | {
        reply: string;
        routedAgentId: string;
        intent: ParsedOperationalIntent | null;
        modelVersion: string;
        providerConfigured: boolean;
        providerWarning?: string;
      }
    | { error: string };
}> {
  const message = sanitizeString(body.message, 3000);
  if (!message) {
    return { status: 400, payload: { error: 'Escreva a solicitação que deseja realizar.' } };
  }
  const activeProperty =
    isPlainObject(body.activeProperty) &&
    typeof body.activeProperty.id === 'string' &&
    typeof body.activeProperty.title === 'string'
      ? {
          id: sanitizeString(body.activeProperty.id, 128),
          title: sanitizeString(body.activeProperty.title, 200),
        }
      : undefined;

  const fallbackIntent = parseOperationalIntent(message, activeProperty);
  const provider = getNvidiaProviderInfo();

  if (provider.configured) {
    const chiefDef = getAgentDefinition(CHIEF_OF_STAFF_ID);
    const aiRes = await callNvidiaAgentModel({
      systemInstruction: [
        BASE_GUARDRAILS,
        chiefDef ? buildAgentSystemInstruction(chiefDef) : '',
        'Interprete a solicitação do usuário em português e identifique se ela corresponde a uma operação de negócio nos domínios: organization, clients, properties, jobs, documents, tracking.',
        'NUNCA invente dados (CPF, CNPJ, endereço, área, telefone, matrícula). Se a ação for apenas conversa/pergunta conceitual, retorne "intent": null.',
        'Ações suportadas: get, search, list, list_members, create, update, delete, close_or_emit, update_meta, identify_missing, replace_official, summary, pendings, next_steps.',
        'Responda EXCLUSIVAMENTE em JSON: { "reply": "resposta breve", "routedAgentId": "chief_of_staff|onboarding_guide|documentation_lead|valuation_engineering_lead|inspection_lead", "intent": null | { "domain": "...", "action": "...", "targetQuery": "opcional", "payload": {}, "summary": "resumo curto" } }.',
      ].join('\n'),
      userPrompt: JSON.stringify({
        mensagem: message,
        imovelAtivo: activeProperty ?? null,
      }),
      expectJson: true,
      timeoutMs: 14_000,
    });

    if (aiRes.status === 'success' && aiRes.parsedJson) {
      let validatedIntent: ParsedOperationalIntent | null = fallbackIntent;
      const rawIntent = aiRes.parsedJson.intent;
      if (isPlainObject(rawIntent)) {
        const d = sanitizeString(rawIntent.domain, 40);
        const a = sanitizeString(rawIntent.action, 40);
        if (VALID_OPERATION_DOMAINS.has(d) && VALID_OPERATION_ACTIONS.has(a)) {
          validatedIntent = {
            domain: d as ParsedOperationalIntent['domain'],
            action: a as ParsedOperationalIntent['action'],
            targetQuery: sanitizeString(rawIntent.targetQuery, 160) || undefined,
            payload: isPlainObject(rawIntent.payload) ? rawIntent.payload : undefined,
            routedAgentId:
              sanitizeString(aiRes.parsedJson.routedAgentId, 60) ||
              fallbackIntent?.routedAgentId ||
              CHIEF_OF_STAFF_ID,
            summary: sanitizeString(rawIntent.summary, 200) || fallbackIntent?.summary || `${d}.${a}`,
          };
        }
      } else if (rawIntent === null && !fallbackIntent) {
        validatedIntent = null;
      }

      return {
        status: 200,
        payload: {
          reply: sanitizeString(aiRes.parsedJson.reply, 2000) || fallbackIntent?.summary || 'Entendi sua solicitação.',
          routedAgentId:
            validatedIntent?.routedAgentId ||
            sanitizeString(aiRes.parsedJson.routedAgentId, 60) ||
            CHIEF_OF_STAFF_ID,
          intent: validatedIntent,
          modelVersion: aiRes.model || provider.primaryModel,
          providerConfigured: true,
        },
      };
    }

    return {
      status: 200,
      payload: {
        reply: fallbackIntent
          ? `Identifiquei a solicitação: ${fallbackIntent.summary}`
          : 'Não foi possível consultar o modelo de IA neste momento. Você pode reformular ou usar os comandos diretos de cadastro e consulta.',
        routedAgentId: fallbackIntent?.routedAgentId ?? CHIEF_OF_STAFF_ID,
        intent: fallbackIntent,
        modelVersion: 'deterministic-intent-parser-v1',
        providerConfigured: true,
        providerWarning: aiRes.error,
      },
    };
  }

  return {
    status: 200,
    payload: {
      reply: fallbackIntent
        ? `Identifiquei a solicitação: ${fallbackIntent.summary}`
        : 'Posso executar consultas e atualizações diretas (ex.: cadastrar cliente, alterar área construída do imóvel, listar pendências ou documentos faltantes).',
      routedAgentId: fallbackIntent?.routedAgentId ?? CHIEF_OF_STAFF_ID,
      intent: fallbackIntent,
      modelVersion: 'deterministic-intent-parser-v1',
      providerConfigured: false,
    },
  };
}
