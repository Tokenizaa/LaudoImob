import {
  CHIEF_OF_STAFF_ID,
  PERMANENT_DEPARTMENTS,
  TECHNICAL_DIRECTOR_ID,
  buildInitialOrgAgents,
  getAgentDefinition,
} from '../agents/catalog.ts';
import { getAgentIdentity } from '../agents/identities.ts';
import {
  DEFAULT_LEASE_DURATION_MS,
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_MAX_CONCURRENCY,
  computeIdempotencyKey,
  detectExpiredLeases,
  findRunnableTasks,
  promoteWaitingDependencies,
} from '../agents/orchestratorEngine.ts';
import type {
  AgentApproval,
  AgentApprovalActionType,
  AgentConversation,
  AgentConversationMessage,
  AgentDepartmentRecord,
  AgentMemoryEntry,
  AgentMessage,
  AgentProject,
  AgentRecord,
  AgentTaskEvent,
  AgentTaskRecord,
  ConversationAttachment,
  PlannedTaskSpec,
} from '../types/agents.ts';
import type {
  CalculationRecord,
  InspectionFinding,
  JobPhoto,
  MarketListingCandidate,
  MarketSample,
  Property,
  PropertyDocument,
  PropertyEvidence,
  TechnicalJob,
  TechnicalReport,
} from '../types/domain.ts';
import { camelToRow, rowToCamel } from './dbMappers.ts';
import {
  getAccessToken,
  getSupabaseClient,
  handleSupabaseError,
  isSupabaseConfigured,
  OperationType,
} from './supabase.ts';
import { toUserFriendlyError } from './userMessages.ts';

export type Unsubscribe = () => void;

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

async function requireUid(): Promise<string> {
  const client = getSupabaseClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error('Sessão expirada. Faça login novamente.');
  return data.user.id;
}

async function requireAccessToken(): Promise<string> {
  const token = await getAccessToken();
  if (!token) throw new Error('Sessão expirada. Faça login novamente.');
  return token;
}

function mapDeptRow(row: Record<string, unknown>): AgentDepartmentRecord {
  const mapped = rowToCamel<AgentDepartmentRecord & { sortOrder?: number }>(row);
  return {
    id: mapped.id,
    code: mapped.code,
    name: mapped.name,
    leadAgentId: mapped.leadAgentId,
    description: mapped.description ?? '',
    mission: mapped.mission ?? '',
    order: typeof mapped.sortOrder === 'number' ? mapped.sortOrder : (mapped.order ?? 0),
    createdAt: mapped.createdAt,
    updatedAt: mapped.updatedAt,
  };
}

function subscribeTable(
  channelName: string,
  table: string,
  filter: string | undefined,
  reload: () => Promise<void>,
): Unsubscribe {
  if (!isSupabaseConfigured()) {
    void reload();
    return () => {};
  }
  const client = getSupabaseClient();
  let active = true;
  void reload();

  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table,
        ...(filter ? { filter } : {}),
      },
      () => {
        if (active) void reload();
      },
    )
    .subscribe();

  return () => {
    active = false;
    void client.removeChannel(channel);
  };
}

export interface AgentProviderStatus {
  provider: 'nvidia_nim';
  configured: boolean;
  primaryModel: string;
  fastModel: string;
  endpointHost: string;
  geminiFallbackEnabled: false;
}

export interface AgentPropertyContextPayload {
  property?: Property;
  job?: TechnicalJob;
  documents?: PropertyDocument[];
  evidence?: PropertyEvidence[];
  samples?: MarketSample[];
  candidates?: MarketListingCandidate[];
  calculations?: CalculationRecord[];
  findings?: InspectionFinding[];
  photos?: JobPhoto[];
  report?: TechnicalReport;
  hasInspectionRecord?: boolean;
}

// ============================================================================
// SERVER API HELPERS (NVIDIA NIM ONLY)
// ============================================================================

export async function fetchAgentCatalogStatus(orgId: string): Promise<{
  constitutionVersion: string;
  provider: AgentProviderStatus;
}> {
  const token = await requireAccessToken();
  const res = await fetch('/api/agents/catalog', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'x-org-id': orgId,
      Accept: 'application/json',
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(toUserFriendlyError(data?.error, 'Não foi possível consultar a equipe agora.'));
  }
  return data;
}

export async function requestAgentPlan(params: {
  orgId: string;
  prompt: string;
  workflowType?: AgentProject['workflowType'];
  propertyId?: string;
  propertyTitle?: string;
}): Promise<{
  workflowType: AgentProject['workflowType'];
  plannerMode: 'nvidia_nim' | 'deterministic_workflow';
  modelVersion: string;
  promptVersion: string;
  rationale: string;
  providerWarning?: string;
  tasks: PlannedTaskSpec[];
}> {
  const token = await requireAccessToken();
  const res = await fetch('/api/agents/plan', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(toUserFriendlyError(data?.error, 'Não foi possível organizar as etapas desta solicitação.'));
  }
  return data;
}

export async function requestAgentChat(params: {
  orgId: string;
  message: string;
  propertyTitle?: string;
  summaryCounts?: Record<string, number>;
  recentProjects?: string[];
  pendingApprovals?: string[];
}): Promise<{
  reply: string;
  modelVersion: string;
  suggestedWorkflowType: AgentProject['workflowType'];
  providerConfigured: boolean;
  providerWarning?: string;
}> {
  const token = await requireAccessToken();
  const res = await fetch('/api/agents/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(toUserFriendlyError(data?.error, 'Não foi possível obter uma resposta agora. Tente novamente em instantes.'));
  }
  return data;
}

export async function requestOnboardingGuide(params: {
  step: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  orgId?: string;
  message?: string;
  fields?: Record<string, unknown>;
}): Promise<{
  agentId: string;
  agentName: string;
  mode: 'pre_org' | 'org_verified';
  step: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  reply: string;
  conceptTip: string;
  quickPrompts: string[];
  gaps: Array<{
    field: string;
    label: string;
    severity: 'obrigatorio' | 'recomendado' | 'inconsistencia';
    message: string;
  }>;
  suggestions: Array<{
    field: string;
    label: string;
    value: string;
    currentValue?: string;
    willOverwrite: boolean;
    provenance: 'fornecida_usuario' | 'extraida_documento' | 'sugerida_ia' | 'confirmada_usuario';
    reason: string;
  }>;
  alreadyFilledFields: string[];
  modelVersion: string;
  providerConfigured: boolean;
  providerWarning?: string;
}> {
  const token = await requireAccessToken();
  const res = await fetch('/api/agents/onboarding-guide', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(toUserFriendlyError(data?.error, 'Não foi possível consultar a assistente de cadastro agora.'));
  }
  return data;
}

export async function requestOperationalChat(params: {
  orgId: string;
  message: string;
  activeProperty?: { id: string; title: string };
}): Promise<{
  reply: string;
  routedAgentId: string;
  intent: {
    domain: 'organization' | 'clients' | 'properties' | 'jobs' | 'documents' | 'tracking';
    action: string;
    targetQuery?: string;
    payload?: Record<string, unknown>;
    routedAgentId: string;
    summary: string;
  } | null;
  modelVersion: string;
  providerConfigured: boolean;
  providerWarning?: string;
}> {
  const token = await requireAccessToken();
  const res = await fetch('/api/agents/operate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(toUserFriendlyError(data?.error, 'Não foi possível interpretar sua solicitação operacional.'));
  }
  return data;
}

async function callExecuteTaskEndpoint(params: {
  orgId: string;
  task: AgentTaskRecord;
  agent: AgentRecord | undefined;
  context: AgentPropertyContextPayload;
  confirmations?: Record<string, unknown>;
}): Promise<{
  ok: boolean;
  summary: string;
  output: Record<string, unknown>;
  toolsUsed: AgentTaskRecord['toolsUsed'];
  sources: string[];
  limitations: string[];
  modelVersion: string;
  promptVersion: string;
  dataClassification: AgentTaskRecord['dataClassification'];
  needsHumanApproval: boolean;
  approvalActionType?: AgentApprovalActionType;
  auditVerifiedByAgentId?: string;
  memoryDrafts: Array<{
    layer: AgentMemoryEntry['layer'];
    dataClassification: AgentMemoryEntry['dataClassification'];
    title: string;
    content: string;
    provenance: string;
  }>;
  error?: { code: string; message: string; retryable: boolean };
}> {
  const token = await requireAccessToken();
  const res = await fetch('/api/agents/execute-task', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      orgId: params.orgId,
      task: {
        taskId: params.task.taskId,
        agentId: params.task.agentId,
        title: params.task.title,
        description: params.task.description,
        toolsPlanned: params.task.toolsPlanned,
        input: params.task.input,
        approvalRequired: params.task.approvalRequired,
        approvalActionType: params.task.approvalActionType,
        producedByAgentId: params.task.producedByAgentId,
      },
      agent: params.agent
        ? {
            id: params.agent.id,
            name: params.agent.name,
            roleTitle: params.agent.roleTitle,
            departmentId: params.agent.departmentId,
            reportsTo: params.agent.reportsTo,
            authorizedTools: params.agent.authorizedTools,
            status: params.agent.status,
          }
        : undefined,
      context: params.context,
      ...(params.confirmations?.taskId === params.task.taskId ? { confirmations: params.confirmations } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Falha na execução da tarefa (HTTP ${res.status}).`);
  }
  return data;
}

// ============================================================================
// BOOTSTRAP & TALENT BANK LIFECYCLE
// ============================================================================

export async function bootstrapAgentOrganization(orgId: string): Promise<{
  createdDepartments: number;
  createdAgents: number;
}> {
  await requireUid();
  const client = getSupabaseClient();

  const { data: existingRows, error: exErr } = await client
    .from('agents')
    .select('id, name')
    .eq('organization_id', orgId);
  if (exErr) throw exErr;

  const existingAgents = new Map<string, string>(
    (existingRows ?? []).map((r) => [String(r.id), String(r.name)]),
  );

  let createdAgents = 0;
  const toInsert: Record<string, unknown>[] = [];
  for (const ag of buildInitialOrgAgents()) {
    if (!existingAgents.has(ag.id)) {
      toInsert.push({
        organization_id: orgId,
        ...camelToRow(ag as unknown as Record<string, unknown>),
      });
      createdAgents++;
    }
  }

  if (toInsert.length > 0) {
    const { error } = await client
      .from('agents')
      .upsert(toInsert, { onConflict: 'organization_id,id', ignoreDuplicates: true });
    if (error) {
      handleSupabaseError(error, OperationType.WRITE, `agents?org=${orgId}`);
    }
  }

  const coordinatorDef = getAgentDefinition(CHIEF_OF_STAFF_ID);
  if (
    coordinatorDef &&
    existingAgents.get(CHIEF_OF_STAFF_ID) === 'Chief of Staff' &&
    coordinatorDef.name === 'Coordenador Executivo'
  ) {
    await client
      .from('agents')
      .update({ name: coordinatorDef.name, role_title: coordinatorDef.roleTitle })
      .eq('organization_id', orgId)
      .eq('id', CHIEF_OF_STAFF_ID);
  }

  return { createdDepartments: PERMANENT_DEPARTMENTS.length, createdAgents };
}

export async function recordAgentEvent(
  orgId: string,
  event: Omit<AgentTaskEvent, 'eventId' | 'organizationId' | 'actorUid' | 'createdAt'>,
): Promise<string> {
  const uid = await requireUid();
  const eventId = makeId('ev');
  try {
    const client = getSupabaseClient();
    const { error } = await client.from('agent_task_events').insert({
      event_id: eventId,
      organization_id: orgId,
      project_id: event.projectId,
      task_id: event.taskId || null,
      agent_id: event.agentId,
      actor_uid: uid,
      event_type: event.eventType,
      summary: event.summary.slice(0, 780),
      details: event.details ?? null,
    });
    if (error) throw error;
    return eventId;
  } catch (error) {
    handleSupabaseError(error, OperationType.CREATE, `agent_task_events/${eventId}`);
  }
}

export async function postAgentMessage(
  orgId: string,
  msg: Omit<AgentMessage, 'messageId' | 'organizationId' | 'createdBy' | 'createdAt'>,
): Promise<string> {
  const uid = await requireUid();
  const messageId = makeId('msg');
  try {
    const client = getSupabaseClient();
    const { error } = await client.from('agent_messages').insert({
      message_id: messageId,
      organization_id: orgId,
      project_id: msg.projectId || null,
      property_id: msg.propertyId || null,
      from_type: msg.fromType,
      from_id: msg.fromId,
      to_id: msg.toId,
      channel: msg.channel,
      content: msg.content.slice(0, 3900),
      linked_task_ids: msg.linkedTaskIds ?? [],
      model_version: msg.modelVersion || null,
      created_by: uid,
    });
    if (error) throw error;
    return messageId;
  } catch (error) {
    handleSupabaseError(error, OperationType.CREATE, `agent_messages/${messageId}`);
  }
}

export async function saveAgentMemory(
  orgId: string,
  entry: Omit<AgentMemoryEntry, 'memoryId' | 'organizationId' | 'createdBy' | 'createdAt'>,
): Promise<string> {
  const uid = await requireUid();
  const memoryId = makeId('mem');
  try {
    const client = getSupabaseClient();
    const { error } = await client.from('agent_memories').insert({
      memory_id: memoryId,
      organization_id: orgId,
      layer: entry.layer,
      scope_id: entry.scopeId,
      agent_id: entry.agentId || null,
      project_id: entry.projectId || null,
      property_id: entry.propertyId || null,
      source_type: entry.sourceType,
      source_id: entry.sourceId,
      data_classification: entry.dataClassification,
      title: entry.title.slice(0, 210),
      content: entry.content.slice(0, 2900),
      provenance: entry.provenance.slice(0, 390),
      created_by: uid,
    });
    if (error) throw error;
    return memoryId;
  } catch (error) {
    handleSupabaseError(error, OperationType.CREATE, `agent_memories/${memoryId}`);
  }
}

export async function hireTalentAgent(orgId: string, agentId: string, actorName?: string): Promise<void> {
  const uid = await requireUid();
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('agents')
      .update({ status: 'hired', hired_by: uid, hired_at: new Date().toISOString() })
      .eq('organization_id', orgId)
      .eq('id', agentId);
    if (error) throw error;
    await recordAgentEvent(orgId, {
      projectId: 'org_governance',
      agentId,
      eventType: 'agent_hired',
      summary: `Especialista "${agentId}" contratado e ativado por ${actorName || uid}.`,
    });
  } catch (error) {
    handleSupabaseError(error, OperationType.UPDATE, `agents/${agentId}`);
  }
}

export async function disableTalentAgent(orgId: string, agentId: string, actorName?: string): Promise<void> {
  const uid = await requireUid();
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('agents')
      .update({ status: 'disabled', disabled_by: uid, disabled_at: new Date().toISOString() })
      .eq('organization_id', orgId)
      .eq('id', agentId);
    if (error) throw error;
    await recordAgentEvent(orgId, {
      projectId: 'org_governance',
      agentId,
      eventType: 'agent_disabled',
      summary: `Especialista "${agentId}" desativado por ${actorName || uid} (histórico preservado).`,
    });
  } catch (error) {
    handleSupabaseError(error, OperationType.UPDATE, `agents/${agentId}`);
  }
}

// ============================================================================
// PROJECTS, TASKS, ATOMIC LEASES & ORCHESTRATION
// ============================================================================

export async function createAgentProjectWithPlan(params: {
  orgId: string;
  goal: string;
  workflowType: AgentProject['workflowType'];
  plannerMode: AgentProject['plannerMode'];
  rationale: string;
  tasks: PlannedTaskSpec[];
  propertyId?: string;
  propertyTitle?: string;
  jobId?: string;
  requestedByName?: string;
}): Promise<{ projectId: string; taskIds: string[] }> {
  const uid = await requireUid();
  const client = getSupabaseClient();
  const projectId = makeId('proj');
  const titlePrefix = {
    full_valuation: 'Avaliação completa',
    market_research: 'Pesquisa de mercado',
    calculation_review: 'Revisão de cálculos',
    document_check: 'Verificação documental',
    report_audit: 'Auditoria de laudo',
    pending_explanation: 'Diagnóstico de pendências',
  }[params.workflowType];

  try {
    const { error: pErr } = await client.from('agent_projects').insert({
      project_id: projectId,
      organization_id: params.orgId,
      property_id: params.propertyId || null,
      job_id: params.jobId || null,
      title: `${titlePrefix}${params.propertyTitle ? ` — ${params.propertyTitle}` : ''}`.slice(0, 210),
      goal: params.goal.slice(0, 1900),
      workflow_type: params.workflowType,
      requested_by: uid,
      requested_by_name: params.requestedByName || null,
      chief_of_staff_id: CHIEF_OF_STAFF_ID,
      director_id: TECHNICAL_DIRECTOR_ID,
      status: 'running',
      planner_mode: params.plannerMode,
      summary: params.rationale.slice(0, 2900),
      pending_items: [],
    });
    if (pErr) throw pErr;

    const keyToId = new Map<string, string>();
    for (const spec of params.tasks) {
      keyToId.set(spec.localKey, `${projectId}_${spec.localKey}`.slice(0, 120));
    }

    const taskIds: string[] = [];
    const taskRows = params.tasks.map((spec) => {
      const taskId = keyToId.get(spec.localKey)!;
      taskIds.push(taskId);
      const deps = spec.dependencies.map((d) => keyToId.get(d) || d);
      const initialStatus: AgentTaskRecord['status'] =
        deps.length === 0 ? 'queued' : 'waiting_dependency';
      const idempotencyKey = computeIdempotencyKey([
        params.orgId,
        projectId,
        spec.localKey,
        spec.agentId,
        params.propertyId,
      ]);
      return {
        task_id: taskId,
        organization_id: params.orgId,
        project_id: projectId,
        property_id: params.propertyId || null,
        parent_task_id: spec.parentLocalKey ? keyToId.get(spec.parentLocalKey) ?? null : null,
        agent_id: spec.agentId,
        created_by: uid,
        title: spec.title.slice(0, 210),
        description: spec.description.slice(0, 1400),
        priority: spec.priority,
        status: initialStatus,
        input: spec.input ?? {},
        dependencies: deps,
        attempts: 0,
        max_attempts: DEFAULT_MAX_ATTEMPTS,
        idempotency_key: idempotencyKey,
        approval_required: Boolean(spec.approvalRequired),
        approval_status: spec.approvalRequired ? 'pending' : 'not_required',
        approval_action_type: spec.approvalActionType || null,
        tools_planned: spec.toolsPlanned,
        produced_by_agent_id:
          typeof spec.input?.producedBy === 'string' ? spec.input.producedBy : null,
      };
    });

    if (taskRows.length > 0) {
      const { error: tErr } = await client.from('agent_tasks').insert(taskRows);
      if (tErr) throw tErr;
    }

    await recordAgentEvent(params.orgId, {
      projectId,
      agentId: CHIEF_OF_STAFF_ID,
      eventType: 'project_created',
      summary: `Projeto "${titlePrefix}" criado com ${taskIds.length} tarefa(s) persistida(s) no Supabase PostgreSQL.`,
      details: { workflowType: params.workflowType, plannerMode: params.plannerMode },
    });

    await postAgentMessage(params.orgId, {
      projectId,
      propertyId: params.propertyId,
      fromType: 'agent',
      fromId: CHIEF_OF_STAFF_ID,
      toId: 'human_responsible_technician',
      channel: 'chief_of_staff',
      content: `Plano criado (${params.plannerMode === 'nvidia_nim' ? 'NVIDIA NIM' : 'Orquestrador Determinístico'}): ${params.rationale}\n\nTotal de etapas persistidas: ${taskIds.length}. Frentes independentes serão executadas em paralelo.`,
      linkedTaskIds: taskIds.slice(0, 25),
    });

    return { projectId, taskIds };
  } catch (error) {
    handleSupabaseError(error, OperationType.WRITE, `agent_projects/${projectId}`);
  }
}

export async function claimTaskLease(
  orgId: string,
  taskId: string,
  workerId: string,
  leaseDurationMs = DEFAULT_LEASE_DURATION_MS,
): Promise<AgentTaskRecord | null> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('claim_agent_task_lease', {
      p_org_id: orgId,
      p_task_id: taskId,
      p_worker_id: workerId,
      p_lease_ms: leaseDurationMs,
    });
    if (error || !data) return null;
    return rowToCamel<AgentTaskRecord>(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function sendTaskHeartbeat(
  orgId: string,
  taskId: string,
  workerId: string,
  leaseDurationMs = DEFAULT_LEASE_DURATION_MS,
): Promise<void> {
  const client = getSupabaseClient();
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + leaseDurationMs).toISOString();
  await client
    .from('agent_tasks')
    .update({ lease_owner: workerId, heartbeat_at: nowIso, lease_expires_at: expiresIso })
    .eq('organization_id', orgId)
    .eq('task_id', taskId)
    .then(() => {});
}

export async function recoverExpiredAgentLeases(orgId: string, projectId?: string): Promise<number> {
  const client = getSupabaseClient();
  let req = client.from('agent_tasks').select('*').eq('organization_id', orgId).limit(100);
  req = projectId ? req.eq('project_id', projectId) : req.eq('status', 'running');
  const { data } = await req;
  const tasks = (data ?? []).map((r) => rowToCamel<AgentTaskRecord>(r as Record<string, unknown>));
  const expired = detectExpiredLeases(tasks);

  for (const item of expired) {
    const task = tasks.find((t) => t.taskId === item.taskId);
    if (!task) continue;
    await client
      .from('agent_tasks')
      .update({
        status: item.action === 'retry' ? 'retrying' : 'failed',
        lease_owner: null,
        lease_expires_at: null,
        error: {
          code: item.action === 'retry' ? 'LEASE_EXPIRED_RECOVERED' : 'LEASE_EXPIRED_MAX_ATTEMPTS',
          message: item.reason,
          retryable: item.action === 'retry',
          atIso: new Date().toISOString(),
        },
      })
      .eq('organization_id', orgId)
      .eq('task_id', item.taskId);

    await recordAgentEvent(orgId, {
      projectId: task.projectId,
      taskId: task.taskId,
      agentId: task.agentId,
      eventType: 'lease_recovered',
      summary: item.reason,
    });
  }
  return expired.length;
}

export async function cancelAgentTask(orgId: string, task: AgentTaskRecord): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('agent_tasks')
      .update({ status: 'cancelled', lease_owner: null, lease_expires_at: null })
      .eq('organization_id', orgId)
      .eq('task_id', task.taskId);
    if (error) throw error;
    await recordAgentEvent(orgId, {
      projectId: task.projectId,
      taskId: task.taskId,
      agentId: task.agentId,
      eventType: 'task_cancelled',
      summary: `Tarefa "${task.title}" cancelada manualmente.`,
    });
  } catch (error) {
    handleSupabaseError(error, OperationType.UPDATE, `agent_tasks/${task.taskId}`);
  }
}

export async function retryAgentTask(orgId: string, task: AgentTaskRecord): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('agent_tasks')
      .update({
        status: 'queued',
        lease_owner: null,
        lease_expires_at: null,
        error: {
          code: 'MANUAL_RETRY',
          message: 'Reenfileirada manualmente pelo usuário.',
          retryable: true,
          atIso: new Date().toISOString(),
        },
      })
      .eq('organization_id', orgId)
      .eq('task_id', task.taskId);
    if (error) throw error;
    await recordAgentEvent(orgId, {
      projectId: task.projectId,
      taskId: task.taskId,
      agentId: task.agentId,
      eventType: 'task_retrying',
      summary: `Tarefa "${task.title}" reprocessada manualmente.`,
    });
  } catch (error) {
    handleSupabaseError(error, OperationType.UPDATE, `agent_tasks/${task.taskId}`);
  }
}

async function bumpAgentMetrics(
  orgId: string,
  agentId: string,
  ok: boolean,
  durationMs: number,
): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { data } = await client
      .from('agents')
      .select('tasks_completed, tasks_failed, avg_duration_ms')
      .eq('organization_id', orgId)
      .eq('id', agentId)
      .maybeSingle();
    if (!data) return;
    const prevDone = Number(data.tasks_completed ?? 0);
    const prevFail = Number(data.tasks_failed ?? 0);
    const nextDone = ok ? prevDone + 1 : prevDone;
    const prevAvg = Number(data.avg_duration_ms ?? durationMs);
    const nextAvg = ok ? Math.round((prevAvg * prevDone + durationMs) / Math.max(1, nextDone)) : prevAvg;
    await client
      .from('agents')
      .update({
        tasks_completed: nextDone,
        tasks_failed: ok ? prevFail : prevFail + 1,
        avg_duration_ms: nextAvg,
        last_active_at: new Date().toISOString(),
      })
      .eq('organization_id', orgId)
      .eq('id', agentId);
  } catch {
    // Non-fatal metric update
  }
}

async function syncProjectLifecycleStatus(
  orgId: string,
  projectId: string,
): Promise<AgentProject['status']> {
  const client = getSupabaseClient();
  const { data } = await client
    .from('agent_tasks')
    .select('*')
    .eq('organization_id', orgId)
    .eq('project_id', projectId)
    .limit(100);
  const tasks = (data ?? []).map((r) => rowToCamel<AgentTaskRecord>(r as Record<string, unknown>));
  if (tasks.length === 0) return 'planning';

  const hasWaitingApproval = tasks.some((t) => t.status === 'waiting_approval');
  const hasActive = tasks.some((t) =>
    ['queued', 'assigned', 'running', 'retrying', 'waiting_dependency'].includes(t.status),
  );
  const allCompleted = tasks.every((t) => t.status === 'completed');
  const hasFailed = tasks.some((t) => t.status === 'failed');
  const pendingItems = tasks
    .filter((t) => t.status === 'failed' || t.status === 'waiting_approval')
    .map(
      (t) =>
        `${t.title} (${t.status === 'waiting_approval' ? 'aguardando aprovação humana' : t.error?.message || 'falhou'})`,
    )
    .slice(0, 20);

  let status: AgentProject['status'] = 'running';
  if (allCompleted) status = 'completed';
  else if (
    hasWaitingApproval &&
    !tasks.some((t) => ['queued', 'assigned', 'running', 'retrying'].includes(t.status))
  ) {
    status = 'waiting_approval';
  } else if (!hasActive && hasFailed) {
    status = 'failed';
  }

  await client
    .from('agent_projects')
    .update({
      status,
      pending_items: pendingItems,
      ...(status === 'completed' ? { completed_at: new Date().toISOString() } : {}),
    })
    .eq('organization_id', orgId)
    .eq('project_id', projectId);

  if (status === 'completed') {
    await postAgentMessage(orgId, {
      projectId,
      fromType: 'agent',
      fromId: CHIEF_OF_STAFF_ID,
      toId: 'human_responsible_technician',
      channel: 'chief_of_staff',
      content: `Todas as ${tasks.length} etapas do projeto foram concluídas com rastreabilidade persistida no Supabase PostgreSQL. Lembrete: nenhum laudo foi emitido ou assinado autonomamente — a decisão técnica final permanece com o profissional habilitado (CREA/CAU).`,
    });
  }

  return status;
}

export function buildApprovedTaskConfirmations(
  task: AgentTaskRecord,
  approval: AgentApproval,
  reportStatus?: string,
): Record<string, unknown> | undefined {
  const reason = approval.decisionNote?.trim() ?? '';
  if (reason.length < 20 || task.taskId !== approval.taskId) return undefined;
  const planned = new Set(task.toolsPlanned ?? []);
  const confirmations: Record<string, unknown> = { taskId: task.taskId };
  if (approval.actionType === 'official_premises' && planned.has('calculateValuation')) {
    confirmations.calculateValuation = true;
    confirmations.calculateValuationReason = reason;
    confirmations.regressionSpecification = true;
    return confirmations;
  }
  if (approval.actionType === 'final_calculation') {
    if (planned.has('reviewCalculation')) {
      confirmations.reviewCalculation = true;
      confirmations.reviewCalculationDecision = 'approved';
      confirmations.reviewCalculationReason = reason;
      return confirmations;
    }
    if (planned.has('calculateValuation')) {
      confirmations.calculateValuation = true;
      confirmations.calculateValuationReason = reason;
      confirmations.regressionSpecification = true;
      return confirmations;
    }
  }
  if (approval.actionType === 'report_emission' && planned.has('issueReportVersion')) {
    if (reportStatus === 'rascunho' || reportStatus === 'em_revisao') {
      confirmations.issueReportVersion = true;
      confirmations.issueReportVersionStatus = 'emitido';
      confirmations.issueReportVersionReason = reason;
      return confirmations;
    }
    if (reportStatus === 'emitido' || reportStatus === 'retificado') {
      confirmations.issueReportVersion = true;
      confirmations.issueReportVersionStatus = 'retificado';
      confirmations.issueReportVersionReason = reason;
      return confirmations;
    }
  }
  return undefined;
}

export async function runProjectNextBatch(params: {
  orgId: string;
  projectId: string;
  propertyContext: AgentPropertyContextPayload;
  confirmations?: Record<string, unknown>;
  maxConcurrency?: number;
  onProgress?: (message: string) => void;
}): Promise<{
  executed: number;
  succeeded: number;
  waitingApproval: number;
  failed: number;
  projectStatus: AgentProject['status'];
}> {
  const client = getSupabaseClient();
  const workerId = makeId('worker');
  const maxConcurrency = params.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY;

  await recoverExpiredAgentLeases(params.orgId, params.projectId);

  const [tasksRes, agentsRes, approvalsRes] = await Promise.all([
    client
      .from('agent_tasks')
      .select('*')
      .eq('organization_id', params.orgId)
      .eq('project_id', params.projectId)
      .limit(100),
    client.from('agents').select('*').eq('organization_id', params.orgId).limit(100),
    client.from('agent_approvals').select('task_id,action_type,decision_note,decided_at_iso')
      .eq('organization_id', params.orgId).eq('project_id', params.projectId)
      .eq('status', 'approved').not('task_id', 'is', null)
      .order('decided_at_iso', { ascending: false }).limit(100),
  ]);
  if (tasksRes.error) throw tasksRes.error;
  if (agentsRes.error) throw agentsRes.error;
  if (approvalsRes.error) throw approvalsRes.error;

  const tasks = (tasksRes.data ?? []).map((r) => rowToCamel<AgentTaskRecord>(r as Record<string, unknown>));
  const confirmationTaskId = typeof params.confirmations?.taskId === 'string' ? params.confirmations.taskId : '';
  const approvedApprovals = (approvalsRes.data ?? []).map((row) => rowToCamel<AgentApproval>(row as Record<string, unknown>));
  const approvedConfirmationsByTaskId = new Map<string, Record<string, unknown>>();
  for (const task of tasks) {
    if (task.status !== 'queued' || task.approvalStatus !== 'approved') continue;
    const approval = approvedApprovals.find((item) => item.taskId === task.taskId);
    if (!approval) continue;
    const confirmations = buildApprovedTaskConfirmations(task, approval, params.propertyContext.report?.status);
    if (confirmations) approvedConfirmationsByTaskId.set(task.taskId, confirmations);
  }
  const agentsMap = new Map(
    (agentsRes.data ?? []).map((r) => {
      const a = rowToCamel<AgentRecord>(r as Record<string, unknown>);
      return [a.id, a];
    }),
  );

  const promotions = promoteWaitingDependencies(tasks);
  for (const id of promotions.toQueue) {
    await client
      .from('agent_tasks')
      .update({ status: 'queued' })
      .eq('organization_id', params.orgId)
      .eq('task_id', id);
    const t = tasks.find((x) => x.taskId === id);
    if (t) t.status = 'queued';
  }
  for (const blocked of promotions.toBlockFailed) {
    await client
      .from('agent_tasks')
      .update({
        status: 'failed',
        error: {
          code: 'DEPENDENCY_FAILED',
          message: `Dependência obrigatória não concluída (${blocked.failedDepId}).`,
          retryable: false,
          atIso: new Date().toISOString(),
        },
      })
      .eq('organization_id', params.orgId)
      .eq('task_id', blocked.taskId);
    const t = tasks.find((x) => x.taskId === blocked.taskId);
    if (t) t.status = 'failed';
  }

  const runnable = findRunnableTasks(tasks, maxConcurrency)
    .filter((task) => !confirmationTaskId || task.taskId === confirmationTaskId);
  if (runnable.length === 0) {
    const projectStatus = await syncProjectLifecycleStatus(params.orgId, params.projectId);
    return { executed: 0, succeeded: 0, waitingApproval: 0, failed: 0, projectStatus };
  }

  params.onProgress?.(`Executando lote paralelo com ${runnable.length} tarefa(s)...`);

  let succeeded = 0;
  let waitingApproval = 0;
  let failed = 0;

  await Promise.allSettled(
    runnable.map(async (candidate) => {
      const leased = await claimTaskLease(params.orgId, candidate.taskId, workerId);
      if (!leased) return;

      const t0 = Date.now();
      await recordAgentEvent(params.orgId, {
        projectId: leased.projectId,
        taskId: leased.taskId,
        agentId: leased.agentId,
        eventType: 'task_started',
        summary: `Execução iniciada (tentativa ${leased.attempts}/${leased.maxAttempts}) por ${workerId}.`,
      });

      const hbInterval = setInterval(() => {
        void sendTaskHeartbeat(params.orgId, leased.taskId, workerId);
      }, 20_000);

      try {
        const res = await callExecuteTaskEndpoint({
          orgId: params.orgId,
          task: leased,
          agent: agentsMap.get(leased.agentId),
          context: params.propertyContext,
          confirmations: params.confirmations?.taskId === leased.taskId
            ? params.confirmations
            : approvedConfirmationsByTaskId.get(leased.taskId),
        });
        const durationMs = Date.now() - t0;

        if (res.needsHumanApproval) {
          const approvalId = makeId('apr');
          const actionType: AgentApprovalActionType =
            res.approvalActionType || leased.approvalActionType || 'official_premises';
          await client.from('agent_approvals').insert({
            approval_id: approvalId,
            organization_id: params.orgId,
            project_id: leased.projectId,
            task_id: leased.taskId,
            property_id: leased.propertyId || null,
            action_type: actionType,
            title: `Aprovação necessária: ${leased.title}`.slice(0, 210),
            description: res.summary.slice(0, 1400),
            requested_by_agent_id: leased.agentId,
            recommendation: res.limitations?.join(' | ').slice(0, 1400) || null,
            status: 'pending',
          });

          await client
            .from('agent_tasks')
            .update({
              status: 'waiting_approval',
              output: { ...res.output, summary: res.summary.slice(0, 1500) },
              lease_owner: null,
              lease_expires_at: null,
              tools_used: res.toolsUsed ?? [],
              sources: res.sources.slice(0, 50),
              model_version: res.modelVersion,
              prompt_version: res.promptVersion,
              data_classification: res.dataClassification || null,
              audit_verified_by_agent_id: res.auditVerifiedByAgentId || null,
              limitations: res.limitations.slice(0, 30),
            })
            .eq('organization_id', params.orgId)
            .eq('task_id', leased.taskId);

          await recordAgentEvent(params.orgId, {
            projectId: leased.projectId,
            taskId: leased.taskId,
            agentId: leased.agentId,
            eventType: 'approval_requested',
            summary: `Portão de aprovação humana aberto (${actionType}) para "${leased.title}".`,
          });

          waitingApproval++;
          await bumpAgentMetrics(params.orgId, leased.agentId, true, durationMs);
        } else if (res.ok) {
          await client
            .from('agent_tasks')
            .update({
              status: 'completed',
              output: { ...res.output, summary: res.summary.slice(0, 1500) },
              lease_owner: null,
              lease_expires_at: null,
              tools_used: res.toolsUsed ?? [],
              sources: res.sources.slice(0, 50),
              model_version: res.modelVersion,
              prompt_version: res.promptVersion,
              data_classification: res.dataClassification || null,
              audit_verified_by_agent_id: res.auditVerifiedByAgentId || null,
              limitations: res.limitations.slice(0, 30),
              completed_at_iso: new Date().toISOString(),
            })
            .eq('organization_id', params.orgId)
            .eq('task_id', leased.taskId);

          await recordAgentEvent(params.orgId, {
            projectId: leased.projectId,
            taskId: leased.taskId,
            agentId: leased.agentId,
            eventType: res.auditVerifiedByAgentId ? 'audit_completed' : 'task_completed',
            summary: res.summary.slice(0, 700),
          });

          succeeded++;
          await bumpAgentMetrics(params.orgId, leased.agentId, true, durationMs);
        } else {
          const retryable = Boolean(res.error?.retryable) && leased.attempts < leased.maxAttempts;
          await client
            .from('agent_tasks')
            .update({
              status: retryable ? 'retrying' : 'failed',
              output: { ...res.output, summary: res.summary.slice(0, 1500) },
              lease_owner: null,
              lease_expires_at: null,
              tools_used: res.toolsUsed ?? [],
              sources: res.sources.slice(0, 50),
              model_version: res.modelVersion,
              prompt_version: res.promptVersion,
              limitations: res.limitations.slice(0, 30),
              error: {
                code: res.error?.code || 'TASK_FAILED',
                message: (res.error?.message || res.summary).slice(0, 400),
                retryable,
                atIso: new Date().toISOString(),
              },
            })
            .eq('organization_id', params.orgId)
            .eq('task_id', leased.taskId);

          await recordAgentEvent(params.orgId, {
            projectId: leased.projectId,
            taskId: leased.taskId,
            agentId: leased.agentId,
            eventType: retryable ? 'task_retrying' : 'task_failed',
            summary: (res.error?.message || res.summary).slice(0, 700),
          });

          failed++;
          await bumpAgentMetrics(params.orgId, leased.agentId, false, durationMs);
        }

        for (const mem of res.memoryDrafts.slice(0, 3)) {
          await saveAgentMemory(params.orgId, {
            layer: mem.layer,
            scopeId:
              mem.layer === 'organizacional'
                ? params.orgId
                : mem.layer === 'projeto'
                  ? leased.projectId
                  : mem.layer === 'imovel'
                    ? leased.propertyId || leased.projectId
                    : mem.layer === 'agente'
                      ? leased.agentId
                      : leased.taskId,
            agentId: leased.agentId,
            projectId: leased.projectId,
            propertyId: leased.propertyId,
            sourceType: 'agent_task',
            sourceId: leased.taskId,
            dataClassification: mem.dataClassification,
            title: mem.title,
            content: mem.content,
            provenance: mem.provenance,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.slice(0, 350) : 'Falha técnica na execução.';
        const retryable = leased.attempts < leased.maxAttempts;
        await client
          .from('agent_tasks')
          .update({
            status: retryable ? 'retrying' : 'failed',
            lease_owner: null,
            lease_expires_at: null,
            error: {
              code: 'RUNTIME_ERROR',
              message: msg,
              retryable,
              atIso: new Date().toISOString(),
            },
          })
          .eq('organization_id', params.orgId)
          .eq('task_id', leased.taskId);

        await recordAgentEvent(params.orgId, {
          projectId: leased.projectId,
          taskId: leased.taskId,
          agentId: leased.agentId,
          eventType: retryable ? 'task_retrying' : 'task_failed',
          summary: msg,
        }).catch(() => {});

        failed++;
        await bumpAgentMetrics(params.orgId, leased.agentId, false, Date.now() - t0);
      } finally {
        clearInterval(hbInterval);
      }
    }),
  );

  const projectStatus = await syncProjectLifecycleStatus(params.orgId, params.projectId);
  return {
    executed: runnable.length,
    succeeded,
    waitingApproval,
    failed,
    projectStatus,
  };
}

export async function resolveAgentApproval(params: {
  orgId: string;
  approval: AgentApproval;
  decision: 'approved' | 'rejected';
  decisionNote?: string;
  decidedByName?: string;
}): Promise<void> {
  const uid = await requireUid();
  const client = getSupabaseClient();
  const nowIso = new Date().toISOString();
  const resumesToolExecution = ['official_premises', 'final_calculation', 'report_emission'].includes(params.approval.actionType);
  if (params.decision === 'approved' && resumesToolExecution && (params.decisionNote?.trim().length ?? 0) < 20) {
    throw new Error('A aprovação desta etapa exige justificativa técnica com pelo menos 20 caracteres.');
  }

  try {
    const { error } = await client
      .from('agent_approvals')
      .update({
        status: params.decision,
        decided_by: uid,
        decided_by_name: params.decidedByName || null,
        decision_note: params.decisionNote?.slice(0, 1400) || null,
        decided_at_iso: nowIso,
      })
      .eq('organization_id', params.orgId)
      .eq('approval_id', params.approval.approvalId);
    if (error) throw error;

    if (params.approval.taskId) {
      const { error: taskError } = await client
        .from('agent_tasks')
        .update({
          approval_status: params.decision,
          status: params.decision === 'approved' ? (resumesToolExecution ? 'queued' : 'completed') : 'failed',
          ...(params.decision === 'approved'
            ? (resumesToolExecution ? { completed_at_iso: null } : { completed_at_iso: nowIso })
            : { completed_at_iso: nowIso }),
        })
        .eq('organization_id', params.orgId)
        .eq('task_id', params.approval.taskId);
      if (taskError) throw taskError;
    }

    await recordAgentEvent(params.orgId, {
      projectId: params.approval.projectId,
      taskId: params.approval.taskId,
      agentId: params.approval.requestedByAgentId,
      eventType: 'approval_decided',
      summary: `Aprovação "${params.approval.title}" ${params.decision === 'approved' ? 'APROVADA' : 'REJEITADA'} por ${params.decidedByName || uid}.`,
    });

    await saveAgentMemory(params.orgId, {
      layer: params.approval.propertyId ? 'imovel' : 'projeto',
      scopeId: params.approval.propertyId || params.approval.projectId,
      projectId: params.approval.projectId,
      propertyId: params.approval.propertyId,
      sourceType: 'human_approval',
      sourceId: params.approval.approvalId,
      dataClassification: 'decisao_humana',
      title: `Decisão humana: ${params.approval.title}`,
      content: `${params.decision === 'approved' ? 'Aprovado' : 'Rejeitado'} por ${params.decidedByName || uid}.${params.decisionNote ? ` Observação: ${params.decisionNote}` : ''}`,
      provenance: `Portão de aprovação ${params.approval.actionType} (${params.approval.approvalId})`,
    });

    await syncProjectLifecycleStatus(params.orgId, params.approval.projectId);
  } catch (error) {
    handleSupabaseError(error, OperationType.UPDATE, `agent_approvals/${params.approval.approvalId}`);
  }
}

// ============================================================================
// REAL-TIME SUBSCRIPTIONS (SUPABASE REALTIME + INITIAL FETCH)
// ============================================================================

export function subscribeAgentDepartments(
  orgId: string,
  cb: (items: AgentDepartmentRecord[]) => void,
): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('agent_departments')
        .select('*')
        .order('sort_order', { ascending: true })
        .limit(30);
      if (error) throw error;
      cb((data ?? []).map((r) => mapDeptRow(r as Record<string, unknown>)));
    } catch {
      cb([]);
    }
  };
  return subscribeTable(`dept_${orgId}`, 'agent_departments', undefined, load);
}

export function subscribeAgents(orgId: string, cb: (items: AgentRecord[]) => void): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('agents')
        .select('*')
        .eq('organization_id', orgId)
        .limit(100);
      if (error) throw error;
      cb((data ?? []).map((r) => rowToCamel<AgentRecord>(r as Record<string, unknown>)));
    } catch {
      cb([]);
    }
  };
  return subscribeTable(`agents_${orgId}`, 'agents', `organization_id=eq.${orgId}`, load);
}

export function subscribeAgentProjects(
  orgId: string,
  cb: (items: AgentProject[]) => void,
): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('agent_projects')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) throw error;
      cb((data ?? []).map((r) => rowToCamel<AgentProject>(r as Record<string, unknown>)));
    } catch {
      cb([]);
    }
  };
  return subscribeTable(`proj_${orgId}`, 'agent_projects', `organization_id=eq.${orgId}`, load);
}

export function subscribeAgentTasks(
  orgId: string,
  projectId: string | null,
  cb: (items: AgentTaskRecord[]) => void,
): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      let req = client.from('agent_tasks').select('*').eq('organization_id', orgId);
      req = projectId
        ? req.eq('project_id', projectId).limit(100)
        : req.order('updated_at', { ascending: false }).limit(80);
      const { data, error } = await req;
      if (error) throw error;
      cb((data ?? []).map((r) => rowToCamel<AgentTaskRecord>(r as Record<string, unknown>)));
    } catch {
      cb([]);
    }
  };
  return subscribeTable(
    `tasks_${orgId}_${projectId ?? 'all'}`,
    'agent_tasks',
    `organization_id=eq.${orgId}`,
    load,
  );
}

export function subscribeAgentTaskEvents(
  orgId: string,
  cb: (items: AgentTaskEvent[]) => void,
): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('agent_task_events')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(80);
      if (error) throw error;
      cb((data ?? []).map((r) => rowToCamel<AgentTaskEvent>(r as Record<string, unknown>)));
    } catch {
      cb([]);
    }
  };
  return subscribeTable(`tev_${orgId}`, 'agent_task_events', `organization_id=eq.${orgId}`, load);
}

export function subscribeAgentApprovals(
  orgId: string,
  cb: (items: AgentApproval[]) => void,
): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('agent_approvals')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(60);
      if (error) throw error;
      cb((data ?? []).map((r) => rowToCamel<AgentApproval>(r as Record<string, unknown>)));
    } catch {
      cb([]);
    }
  };
  return subscribeTable(`appr_${orgId}`, 'agent_approvals', `organization_id=eq.${orgId}`, load);
}

export function subscribeAgentMemories(
  orgId: string,
  cb: (items: AgentMemoryEntry[]) => void,
): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('agent_memories')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(80);
      if (error) throw error;
      cb((data ?? []).map((r) => rowToCamel<AgentMemoryEntry>(r as Record<string, unknown>)));
    } catch {
      cb([]);
    }
  };
  return subscribeTable(`mem_${orgId}`, 'agent_memories', `organization_id=eq.${orgId}`, load);
}

export function subscribeAgentMessages(
  orgId: string,
  cb: (items: AgentMessage[]) => void,
): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('agent_messages')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: true })
        .limit(120);
      if (error) throw error;
      cb((data ?? []).map((r) => rowToCamel<AgentMessage>(r as Record<string, unknown>)));
    } catch {
      cb([]);
    }
  };
  return subscribeTable(`amsg_${orgId}`, 'agent_messages', `organization_id=eq.${orgId}`, load);
}

// ============================================================================
// COLLABORATIVE INTELLIGENCE CONVERSATIONS (SUPABASE POSTGRES + REALTIME)
// ============================================================================

export const DEFAULT_CONVERSATION_PARTICIPANTS: ReadonlyArray<string> = [
  TECHNICAL_DIRECTOR_ID,
  CHIEF_OF_STAFF_ID,
];

export async function createAgentConversation(params: {
  orgId: string;
  title?: string;
  contextType: 'general' | 'property';
  propertyId?: string;
  propertyTitle?: string;
  participantAgentIds?: string[];
  createdByName?: string;
}): Promise<AgentConversation> {
  const uid = await requireUid();
  const client = getSupabaseClient();
  const conversationId = makeId('conv');
  const participants = Array.from(
    new Set(
      params.participantAgentIds && params.participantAgentIds.length > 0
        ? params.participantAgentIds
        : DEFAULT_CONVERSATION_PARTICIPANTS,
    ),
  ).slice(0, 40);

  const safeTitle =
    (params.title || '').trim() ||
    (params.contextType === 'property' && params.propertyTitle
      ? `Análise — ${params.propertyTitle}`
      : `Nova conversa · ${new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`);

  const nowIso = new Date().toISOString();
  const record: AgentConversation = {
    conversationId,
    organizationId: params.orgId,
    title: safeTitle.slice(0, 170),
    contextType: params.contextType,
    propertyId: params.contextType === 'property' ? params.propertyId : undefined,
    propertyTitle: params.contextType === 'property' ? params.propertyTitle?.slice(0, 190) : undefined,
    participantAgentIds: participants,
    createdBy: uid,
    createdByName: params.createdByName?.slice(0, 130),
    lastMessageAtIso: nowIso,
    unreadCount: 0,
    archived: false,
  };

  try {
    const { error } = await client.from('conversations').insert({
      conversation_id: conversationId,
      organization_id: params.orgId,
      title: record.title,
      context_type: record.contextType,
      property_id: record.propertyId || null,
      property_title: record.propertyTitle || null,
      participant_agent_ids: participants,
      created_by: uid,
      created_by_name: record.createdByName || null,
      last_message_at_iso: nowIso,
      unread_count: 0,
      archived: false,
    });
    if (error) throw error;
    return record;
  } catch (error) {
    handleSupabaseError(error, OperationType.CREATE, `conversations/${conversationId}`);
  }
}

export async function updateConversationParticipants(
  orgId: string,
  conversationId: string,
  participantAgentIds: string[],
): Promise<void> {
  await requireUid();
  try {
    const client = getSupabaseClient();
    const clean = Array.from(new Set(participantAgentIds)).slice(0, 40);
    const { error } = await client
      .from('conversations')
      .update({ participant_agent_ids: clean })
      .eq('organization_id', orgId)
      .eq('conversation_id', conversationId);
    if (error) throw error;
  } catch (error) {
    handleSupabaseError(error, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function renameAgentConversation(
  orgId: string,
  conversationId: string,
  title: string,
): Promise<void> {
  await requireUid();
  const trimmed = title.trim().slice(0, 170);
  if (!trimmed) return;
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('conversations')
      .update({ title: trimmed })
      .eq('organization_id', orgId)
      .eq('conversation_id', conversationId);
    if (error) throw error;
  } catch (error) {
    handleSupabaseError(error, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function setAgentConversationArchived(
  orgId: string,
  conversationId: string,
  archived: boolean,
): Promise<void> {
  await requireUid();
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('conversations')
      .update({ archived })
      .eq('organization_id', orgId)
      .eq('conversation_id', conversationId);
    if (error) throw error;
  } catch (error) {
    handleSupabaseError(error, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function markConversationRead(
  orgId: string,
  conversationId: string,
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = getSupabaseClient();
  await client
    .from('conversations')
    .update({ unread_count: 0 })
    .eq('organization_id', orgId)
    .eq('conversation_id', conversationId)
    .then(() => {});
}

export async function postConversationMessage(params: {
  orgId: string;
  conversationId: string;
  propertyId?: string;
  senderType: 'human' | 'agent' | 'system';
  senderId: string;
  senderName: string;
  senderRole?: string;
  content: string;
  mentionedAgentIds?: string[];
  attachments?: ConversationAttachment[];
  linkedProjectId?: string;
  clientTempId?: string;
  incrementUnread?: boolean;
  updateTitleFromFirstMessage?: boolean;
}): Promise<AgentConversationMessage> {
  const uid = await requireUid();
  const client = getSupabaseClient();
  const messageId = makeId('cmsg');
  const nowIso = new Date().toISOString();
  const cleanContent = params.content.slice(0, 7900);
  const identity = params.senderType === 'agent' ? getAgentIdentity(params.senderId) : undefined;
  const resolvedName = (identity?.name || params.senderName || 'Equipe').slice(0, 130);
  const resolvedRole = (identity?.roleTitle || params.senderRole)?.slice(0, 150);

  const sanitizedAttachments = params.attachments?.slice(0, 10).map((att) => ({
    id: att.id.slice(0, 80),
    name: att.name.slice(0, 180),
    mimeType: att.mimeType.slice(0, 100),
    sizeBytes: Math.max(0, Math.round(att.sizeBytes)),
    storageBackend: att.storageBackend,
    ...(att.storagePath ? { storagePath: att.storagePath.slice(0, 300) } : {}),
  }));

  const message: AgentConversationMessage = {
    messageId,
    conversationId: params.conversationId,
    organizationId: params.orgId,
    propertyId: params.propertyId,
    senderType: params.senderType,
    senderId: params.senderId.slice(0, 120),
    senderName: resolvedName,
    senderRole: resolvedRole,
    content: cleanContent,
    mentionedAgentIds: params.mentionedAgentIds?.slice(0, 20),
    attachments: sanitizedAttachments,
    linkedProjectId: params.linkedProjectId,
    status: 'sent',
    clientTempId: params.clientTempId?.slice(0, 120),
    createdBy: uid,
    createdAt: nowIso,
  };

  try {
    const { error: msgErr } = await client.from('messages').insert({
      message_id: messageId,
      conversation_id: params.conversationId,
      organization_id: params.orgId,
      property_id: params.propertyId || null,
      sender_type: params.senderType,
      sender_id: message.senderId,
      sender_name: resolvedName,
      sender_role: resolvedRole || null,
      content: cleanContent,
      mentioned_agent_ids: params.mentionedAgentIds?.slice(0, 20) ?? [],
      attachments: sanitizedAttachments ?? [],
      linked_project_id: params.linkedProjectId || null,
      status: 'sent',
      client_temp_id: message.clientTempId || null,
      created_by: uid,
    });
    if (msgErr) throw msgErr;

    const preview =
      cleanContent.replace(/\s+/g, ' ').trim().slice(0, 140) ||
      (params.attachments && params.attachments.length > 0 ? `Anexo: ${params.attachments[0].name}` : '');
    const convUpdates: Record<string, unknown> = {
      last_message_preview: preview,
      last_sender_name: resolvedName,
      last_message_at_iso: nowIso,
    };
    if (params.updateTitleFromFirstMessage && cleanContent.trim()) {
      const smartTitle = cleanContent.replace(/\s+/g, ' ').trim().slice(0, 62);
      convUpdates.title =
        smartTitle.length < cleanContent.trim().length ? `${smartTitle}…` : smartTitle;
    }
    if (params.incrementUnread) {
      convUpdates.unread_count = 1;
    }

    await client
      .from('conversations')
      .update(convUpdates)
      .eq('organization_id', params.orgId)
      .eq('conversation_id', params.conversationId);

    return message;
  } catch (error) {
    handleSupabaseError(error, OperationType.CREATE, `messages/${messageId}`);
  }
}

export function subscribeAgentConversations(
  orgId: string,
  cb: (items: AgentConversation[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('conversations')
        .select('*')
        .eq('organization_id', orgId)
        .order('updated_at', { ascending: false })
        .limit(60);
      if (error) throw error;
      cb((data ?? []).map((r) => rowToCamel<AgentConversation>(r as Record<string, unknown>)));
    } catch (err) {
      onError?.(err);
      cb([]);
    }
  };
  return subscribeTable(`conv_${orgId}`, 'conversations', `organization_id=eq.${orgId}`, load);
}

export function subscribeConversationMessages(
  orgId: string,
  conversationId: string,
  pageSize: number,
  cb: (items: AgentConversationMessage[], oldestCursor: string | null, hasMore: boolean) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const load = async () => {
    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('messages')
        .select('*')
        .eq('organization_id', orgId)
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(pageSize);
      if (error) throw error;
      const rows = data ?? [];
      const items = rows
        .map((r) => rowToCamel<AgentConversationMessage>(r as Record<string, unknown>))
        .reverse();
      const oldestCursor =
        rows.length > 0 && typeof rows[rows.length - 1].created_at === 'string'
          ? String(rows[rows.length - 1].created_at)
          : null;
      cb(items, oldestCursor, rows.length >= pageSize);
    } catch (err) {
      onError?.(err);
      cb([], null, false);
    }
  };
  return subscribeTable(
    `cmsg_${conversationId}`,
    'messages',
    `conversation_id=eq.${conversationId}`,
    load,
  );
}

export async function fetchOlderConversationMessages(
  orgId: string,
  conversationId: string,
  cursor: string,
  pageSize = 30,
): Promise<{ items: AgentConversationMessage[]; oldestCursor: string | null; hasMore: boolean }> {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('messages')
    .select('*')
    .eq('organization_id', orgId)
    .eq('conversation_id', conversationId)
    .lt('created_at', cursor)
    .order('created_at', { ascending: false })
    .limit(pageSize);
  if (error) throw error;
  const rows = data ?? [];
  return {
    items: rows
      .map((r) => rowToCamel<AgentConversationMessage>(r as Record<string, unknown>))
      .reverse(),
    oldestCursor:
      rows.length > 0 && typeof rows[rows.length - 1].created_at === 'string'
        ? String(rows[rows.length - 1].created_at)
        : null,
    hasMore: rows.length >= pageSize,
  };
}
