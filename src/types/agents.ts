export type AgentStatus = 'available' | 'hired' | 'disabled';

export type AgentDepartmentId =
  | 'executive'
  | 'market_research'
  | 'valuation_engineering'
  | 'documentation'
  | 'compliance'
  | 'inspection'
  | 'technical_reports'
  | 'quality_audit';

export type AgentAccessLevel = 'human_authority' | 'executive' | 'lead' | 'specialist' | 'auditor';

export type AgentToolId =
  | 'searchMarketEvidence'
  | 'listMarketProviders'
  | 'analyzeComparable'
  | 'normalizeMarketData'
  | 'geocodeProperty'
  | 'analyzePropertyDocument'
  | 'inspectDossierCompleteness'
  | 'calculateValuation'
  | 'reviewCalculation'
  | 'checkTechnicalCompliance'
  | 'issueReportVersion'
  | 'analyzeInspectionEvidence'
  | 'prepareTechnicalReport'
  | 'auditValuation'
  | 'retrieveGroundedEvidence'
  | 'searchKnowledgeBase'
  | 'searchLegalBase'
  | 'guideOnboarding'
  | 'manageOrganization'
  | 'manageClients'
  | 'manageProperties'
  | 'manageJobs'
  | 'manageDocuments'
  | 'trackWorkflowStatus';

export type AgentTaskStatus =
  | 'queued'
  | 'assigned'
  | 'running'
  | 'waiting_dependency'
  | 'waiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'retrying';

export type AgentTaskPriority = 'baixa' | 'media' | 'alta' | 'critica';

export type AgentApprovalStatus = 'not_required' | 'pending' | 'approved' | 'rejected';

export type AgentApprovalActionType =
  | 'official_premises'
  | 'final_calculation'
  | 'data_deletion'
  | 'report_emission'
  | 'signature'
  | 'external_sharing'
  | 'hire_agent';

export type AgentMemoryLayer =
  | 'organizacional'
  | 'projeto'
  | 'imovel'
  | 'avaliacao'
  | 'agente'
  | 'tarefa';

export type DataClassification =
  | 'dado_original'
  | 'dado_extraido'
  | 'dado_normalizado'
  | 'resultado_calculado'
  | 'recomendacao_ia'
  | 'decisao_humana';

export type MarketPriceNature =
  | 'preco_anunciado'
  | 'valor_transacionado'
  | 'valor_fiscal_cadastral'
  | 'estimativa'
  | 'informacao_usuario';

export interface AgentDepartmentRecord {
  id: AgentDepartmentId;
  code: string;
  name: string;
  leadAgentId: string;
  description: string;
  mission: string;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentDefinition {
  id: string;
  name: string;
  roleTitle: string;
  shortBio?: string;
  avatarUrl?: string;
  departmentId: AgentDepartmentId;
  reportsTo: string;
  mission: string;
  specialties: string[];
  instructions: string;
  authorizedTools: AgentToolId[];
  accessLevel: AgentAccessLevel;
  successCriteria: string[];
  limitations: string[];
  version: string;
  defaultStatus: AgentStatus;
  isCore: boolean;
  canDelegateTo?: string[];
  canAudit?: boolean;
}

export interface AgentRecord {
  id: string;
  name: string;
  roleTitle: string;
  shortBio?: string;
  avatarUrl?: string;
  departmentId: AgentDepartmentId;
  reportsTo: string;
  mission: string;
  specialties: string[];
  instructions: string;
  authorizedTools: AgentToolId[];
  accessLevel: AgentAccessLevel;
  successCriteria: string[];
  limitations: string[];
  version: string;
  status: AgentStatus;
  isCore: boolean;
  canDelegateTo?: string[];
  canAudit?: boolean;
  tasksCompleted: number;
  tasksFailed: number;
  avgDurationMs?: number;
  lastActiveAt?: string;
  hiredBy?: string;
  hiredAt?: string;
  disabledBy?: string;
  disabledAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentProject {
  projectId: string;
  organizationId: string;
  propertyId?: string;
  jobId?: string;
  title: string;
  goal: string;
  workflowType:
    | 'full_valuation'
    | 'market_research'
    | 'calculation_review'
    | 'document_check'
    | 'report_audit'
    | 'pending_explanation';
  requestedBy: string;
  requestedByName?: string;
  chiefOfStaffId: string;
  directorId: string;
  status: 'planning' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';
  plannerMode: 'nvidia_nim' | 'deterministic_workflow';
  summary?: string;
  pendingItems?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
  completedAt?: unknown;
}

export interface AgentTaskError {
  code: string;
  message: string;
  retryable: boolean;
  atIso: string;
}

export interface AgentTaskRecord {
  taskId: string;
  organizationId: string;
  projectId: string;
  propertyId?: string;
  parentTaskId?: string;
  agentId: string;
  createdBy: string;
  title: string;
  description: string;
  priority: AgentTaskPriority;
  status: AgentTaskStatus;
  input: Record<string, unknown>;
  output?: Record<string, unknown>;
  dependencies: string[];
  deadline?: string;
  attempts: number;
  maxAttempts: number;
  leaseOwner?: string;
  leaseExpiresAt?: string;
  heartbeatAt?: string;
  idempotencyKey: string;
  error?: AgentTaskError;
  approvalRequired: boolean;
  approvalStatus: AgentApprovalStatus;
  approvalActionType?: AgentApprovalActionType;
  toolsPlanned: AgentToolId[];
  toolsUsed?: AgentToolId[];
  sources?: string[];
  modelVersion?: string;
  promptVersion?: string;
  dataClassification?: DataClassification;
  producedByAgentId?: string;
  auditVerifiedByAgentId?: string;
  limitations?: string[];
  startedAtIso?: string;
  completedAtIso?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentTaskEvent {
  eventId: string;
  organizationId: string;
  projectId: string;
  taskId?: string;
  agentId: string;
  actorUid: string;
  eventType:
    | 'project_created'
    | 'task_created'
    | 'task_delegated'
    | 'task_leased'
    | 'task_heartbeat'
    | 'task_started'
    | 'tool_called'
    | 'task_completed'
    | 'task_failed'
    | 'task_retrying'
    | 'task_cancelled'
    | 'lease_recovered'
    | 'approval_requested'
    | 'approval_decided'
    | 'audit_completed'
    | 'agent_hired'
    | 'agent_disabled'
    | 'memory_saved';
  summary: string;
  details?: Record<string, unknown>;
  createdAt?: unknown;
}

export interface AgentApproval {
  approvalId: string;
  organizationId: string;
  projectId: string;
  taskId?: string;
  propertyId?: string;
  actionType: AgentApprovalActionType;
  title: string;
  description: string;
  requestedByAgentId: string;
  recommendation?: string;
  status: 'pending' | 'approved' | 'rejected';
  decidedBy?: string;
  decidedByName?: string;
  decisionNote?: string;
  decidedAtIso?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentMemoryEntry {
  memoryId: string;
  organizationId: string;
  layer: AgentMemoryLayer;
  scopeId: string;
  agentId?: string;
  projectId?: string;
  propertyId?: string;
  sourceType: string;
  sourceId: string;
  dataClassification: DataClassification;
  title: string;
  content: string;
  provenance: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface AgentMessage {
  messageId: string;
  organizationId: string;
  projectId?: string;
  propertyId?: string;
  fromType: 'human' | 'agent' | 'system';
  fromId: string;
  toId: string;
  channel: 'chief_of_staff' | 'agent_to_agent' | 'audit' | 'approval';
  content: string;
  linkedTaskIds?: string[];
  modelVersion?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface ConversationAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  storagePath?: string;
  storageBackend: 'supabase_storage' | 'indexeddb_local' | 'metadata_only';
  dataPreview?: string;
}

export interface AgentConversation {
  conversationId: string;
  organizationId: string;
  title: string;
  contextType: 'general' | 'property';
  propertyId?: string;
  propertyTitle?: string;
  participantAgentIds: string[];
  createdBy: string;
  createdByName?: string;
  lastMessagePreview?: string;
  lastSenderName?: string;
  lastMessageAtIso?: string;
  unreadCount?: number;
  archived: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentConversationMessage {
  messageId: string;
  conversationId: string;
  organizationId: string;
  propertyId?: string;
  senderType: 'human' | 'agent' | 'system';
  senderId: string;
  senderName: string;
  senderRole?: string;
  content: string;
  mentionedAgentIds?: string[];
  attachments?: ConversationAttachment[];
  linkedProjectId?: string;
  status: 'sent' | 'processing' | 'error';
  errorMessage?: string;
  clientTempId?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface PlannedTaskSpec {
  localKey: string;
  title: string;
  description: string;
  agentId: string;
  parentLocalKey?: string;
  priority: AgentTaskPriority;
  dependencies: string[];
  toolsPlanned: AgentToolId[];
  approvalRequired?: boolean;
  approvalActionType?: AgentApprovalActionType;
  input: Record<string, unknown>;
}

export const AGENT_STATUS_LABELS: Record<AgentStatus, string> = {
  available: 'Disponível para ativar',
  hired: 'Na equipe',
  disabled: 'Inativo',
};

export const AGENT_TASK_STATUS_LABELS: Record<AgentTaskStatus, string> = {
  queued: 'Aguardando início',
  assigned: 'Atribuída',
  running: 'Em andamento',
  waiting_dependency: 'Aguardando etapa anterior',
  waiting_approval: 'Aguardando sua aprovação',
  completed: 'Concluída',
  failed: 'Requer atenção',
  cancelled: 'Cancelada',
  retrying: 'Tentando novamente',
};

export const AGENT_MEMORY_LAYER_LABELS: Record<AgentMemoryLayer, string> = {
  organizacional: 'Da organização',
  projeto: 'Do trabalho',
  imovel: 'Do imóvel',
  avaliacao: 'Da avaliação',
  agente: 'Do especialista',
  tarefa: 'Da etapa',
};

export const DATA_CLASSIFICATION_LABELS: Record<DataClassification, string> = {
  dado_original: 'Dado original',
  dado_extraido: 'Dado extraído',
  dado_normalizado: 'Dado padronizado',
  resultado_calculado: 'Resultado calculado',
  recomendacao_ia: 'Recomendação técnica',
  decisao_humana: 'Decisão do responsável',
};

export const APPROVAL_ACTION_LABELS: Record<AgentApprovalActionType, string> = {
  official_premises: 'Alteração de premissas oficiais',
  final_calculation: 'Aprovação de cálculo definitivo',
  data_deletion: 'Exclusão de registros',
  report_emission: 'Emissão de laudo técnico',
  signature: 'Assinatura profissional',
  external_sharing: 'Publicação ou envio externo',
  hire_agent: 'Ativação de especialista',
};

export const MARKET_PRICE_NATURE_LABELS: Record<MarketPriceNature, string> = {
  preco_anunciado: 'Preço anunciado',
  valor_transacionado: 'Valor negociado',
  valor_fiscal_cadastral: 'Valor fiscal ou cadastral',
  estimativa: 'Estimativa',
  informacao_usuario: 'Informado por você',
};

// ============================================================================
// Documentos operacionais do agente (workspaces individuais + compartilhados)
// ============================================================================

export type AgentDocumentScope = 'individual' | 'shared' | 'legacy';

export interface AgentWorkspaceDocument {
  documentId: string;
  organizationId: string;
  agentId: string | null;           // null para documentos compartilhados/legados sem agente
  scope: AgentDocumentScope;
  fileName: string;                 // ex: 'AGENTS.md', 'SOUL.md', 'GUARDRAILS.md'
  content: string;
  originalPath: string;             // caminho no repositorio, ex: docs/agent-workspaces/chief_of_staff/AGENTS.md
  version: number;
  sha256: string;                   // SHA-256 do conteudo no momento da gravacao
  isLegacy: boolean;                // true para documentos legacy preservados (nao usados na composicao operacional)
  migratedAt?: unknown;
  updatedAt?: unknown;
  updatedBy?: string;               // uid do administrador que editou por ultimo
  changeNote?: string;
}

export interface AgentDocumentVersion {
  versionId: string;
  documentId: string;
  organizationId: string;
  version: number;
  content: string;
  sha256: string;
  updatedBy: string;
  updatedAt: unknown;
  changeNote?: string;
}

export interface AgentDocumentEditInput {
  documentId: string;
  content: string;
  updatedBy: string;
  changeNote?: string;
}

export interface AgentDocumentComposition {
  agentId: string;
  organizationId: string;
  parts: Array<{
    source: 'global_guardrails' | 'shared' | 'individual' | 'official_definition' | 'task_context';
    fileName?: string;
    content: string;
    version?: number;
    sha256?: string;
    precedence: number;             // menor = aplicado primeiro (sobreposto por maior)
  }>;
  composedInstruction: string;
  generatedAt: string;
  documentVersions: Record<string, { version: number; sha256: string }>;
}

export const AGENT_DOCUMENT_SCOPE_LABELS: Record<AgentDocumentScope, string> = {
  individual: 'Documento individual do agente',
  shared: 'Documento compartilhado (toda a organizacao)',
  legacy: 'Documento legacy preservado (referencia)',
};

export const AGENT_DOCUMENT_FILE_NAMES: ReadonlyArray<string> = [
  'AGENTS.md',
  'SOUL.md',
  'IDENTITY.md',
  'HEARTBEAT.md',
  'TOOLS.md',
  'MEMORY.md',
  'WORKFLOWS.md',
];

export const SHARED_DOCUMENT_FILE_NAMES: ReadonlyArray<string> = [
  'USER.md',
  'PROTOCOLS.md',
  'DECISION_POLICY.md',
  'MEMORY_MODEL.md',
  'GUARDRAILS.md',
];
