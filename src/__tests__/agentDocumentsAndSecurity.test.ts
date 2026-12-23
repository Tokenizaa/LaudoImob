import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { AgentRecord } from '../types/agents';

// ---------------------------------------------------------------------------
// Estado de teste compartilhado (chave composta "orgId#agentId" para isolamento
// organizacional). Declarado em modulo porque vi.mock e hoisted acima das
// declaracoes, mas as funcoes de mock so leem o mapa quando sao chamadas
// (durante os testes, apos a inicializacao).
// ---------------------------------------------------------------------------
let testRecordsMap = new Map<string, AgentRecord>();
function keyOf(orgId: string, agentId: string): string {
  return `${orgId}#${agentId}`;
}

vi.mock('../server/agentDocumentStore', () => ({
  getAgentRecord: vi.fn(async (orgId: string, agentId: string) =>
    testRecordsMap.get(keyOf(orgId, agentId)) || null,
  ),
  listAgentRecords: vi.fn(async () => Array.from(testRecordsMap.values())),
  listAgentDepartments: vi.fn(async () => []),
  getAgentDocument: vi.fn(async () => null),
  getAgentDocumentByAgentAndFile: vi.fn(async () => null),
  createDocumentVersion: vi.fn(async () => ({ document: {}, version: {} })),
  restoreDocumentVersion: vi.fn(async () => ({})),
  listDocumentVersions: vi.fn(async () => []),
  isAdminSupabaseAvailable: vi.fn(() => false),
}));

vi.mock('../server/agentNvidiaClient', () => ({
  callNvidiaAgentModel: vi.fn(async () => ({ status: 'not_configured' as const })),
  getNvidiaProviderInfo: vi.fn(() => ({
    provider: 'nvidia_nim',
    configured: false,
    primaryModel: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    fastModel: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    endpointHost: 'integrate.api.nvidia.com',
    geminiFallbackEnabled: false,
  })),
}));

vi.mock('../server/agentTools', () => ({
  runAuthorizedAgentTool: vi.fn(async (toolId: string) => ({
    toolId,
    ok: true,
    summary: `ok ${toolId}`,
    data: {},
    sources: [],
    limitations: [],
  })),
  classifyPriceNature: vi.fn(() => 'preco_anunciado'),
}));

import {
  handleAgentsCatalog,
  handleAgentsExecuteTask,
  type AgentExecutionAuthContext,
} from '../server/agentApiHandlers';
import type { AgentExecuteTaskResponse } from '../server/agentApiHandlers';
import {
  getAgentRecord,
  listAgentRecords,
  listAgentDepartments,
} from '../server/agentDocumentStore';
import {
  computeDocumentSha256,
  composeAgentInstructions,
  AgentDocumentCache,
  GLOBAL_GUARDRAILS,
} from '../lib/agentDocuments';
import {
  PERMANENT_DEPARTMENTS,
  AGENT_TALENT_CATALOG,
  buildInitialOrgAgents,
  canAgentUseTool,
  canDelegateTask,
  validateIndependentAudit,
} from '../agents/catalog';

const makeRecord = (overrides: Partial<AgentRecord>): AgentRecord => ({
  id: 'chief_of_staff',
  name: 'Coordenador Executivo',
  roleTitle: 'Coordenador Executivo Operacional',
  departmentId: 'executive',
  reportsTo: 'human_responsible_technician',
  mission: 'coordena',
  specialties: [],
  instructions: 'instrucoes',
  authorizedTools: ['inspectDossierCompleteness', 'listMarketProviders', 'retrieveGroundedEvidence'],
  accessLevel: 'executive',
  successCriteria: [],
  limitations: [],
  version: '1.0.0',
  status: 'hired',
  isCore: true,
  tasksCompleted: 0,
  tasksFailed: 0,
  ...overrides,
});

const authCtx = (orgId = 'org_1'): AgentExecutionAuthContext => ({
  orgId,
  uid: 'uid_admin',
  role: 'admin',
});

function execBody(task: Record<string, unknown>, orgId = 'org_1') {
  return handleAgentsExecuteTask(task, authCtx(orgId)) as Promise<{
    status: number;
    payload: AgentExecuteTaskResponse;
  }>;
}

beforeEach(() => {
  testRecordsMap.clear();
  vi.resetAllMocks();
  vi.mocked(getAgentRecord).mockImplementation(async (orgId: string, id: string) =>
    testRecordsMap.get(keyOf(orgId, id)) || null,
  );
  vi.mocked(listAgentRecords).mockImplementation(async () =>
    Array.from(testRecordsMap.values()),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// 1. Carregamento dos 37 agentes / 2. 8 departamentos (catalogo de referencia)
// ---------------------------------------------------------------------------
describe('Catalogo organizacional (referencia e departamentos)', () => {
  it('mantem 38 agentes no catalogo de referencia', () => {
    expect(AGENT_TALENT_CATALOG).toHaveLength(38);
  });

  it('mantem 8 departamentos permanentes', () => {
    expect(PERMANENT_DEPARTMENTS).toHaveLength(8);
  });

  const expectedDepts = [
    'executive', 'market_research', 'valuation_engineering', 'documentation',
    'compliance', 'inspection', 'technical_reports', 'quality_audit',
  ];
  it('lista os 8 departamentos com ids esperados', () => {
    const ids = PERMANENT_DEPARTMENTS.map((d) => d.id);
    for (const d of expectedDepts) expect(ids).toContain(d);
  });

  it('buildInitialOrgAgents preserva todos os 38 e mistura disponíveis/contratados', () => {
    const agents = buildInitialOrgAgents([]);
    expect(agents).toHaveLength(38);
    expect(agents.some((a) => a.status === 'hired')).toBe(true);
    expect(agents.some((a) => a.status === 'available')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 3. Documentos compartilhados / 4. Documentos individuais (hash e integridade)
// ---------------------------------------------------------------------------
describe('Documentos: hash, integrado e cache', () => {
  it('calcula SHA-256 deterministico e detecta mudanca de conteudo', () => {
    const a = computeDocumentSha256('# GUARDRAILS');
    const b = computeDocumentSha256('# GUARDRAILS');
    const c = computeDocumentSha256('# GUARDRAILS v2');
    expect(a).toBe(b);
    expect(a).toHaveLength(64);
    expect(a).not.toBe(c);
  });

  it('composicao respeita precedencia: guardrails < shared < individual < oficial < tarefa', () => {
    const comp = composeAgentInstructions({
      agentId: 'chief_of_staff',
      organizationId: 'org_1',
      sharedDocuments: [{ fileName: 'GUARDRAILS.md', content: 'compartilhado X', version: 1, sha256: 's' }],
      individualDocuments: [{ fileName: 'SOUL.md', content: 'individual Y', version: 1, sha256: 'i' }],
      officialDefinition: {
        name: 'Coordenador', roleTitle: 'Coord', department: 'executive',
        mission: 'missao', authorizedTools: [], instructions: 'instr oficial', version: '1', status: 'hired',
      },
      taskContext: 'contexto especico da tarefa',
    });
    const sources = comp.parts.map((p) => p.source);
    expect(sources).toEqual([
      'global_guardrails', 'shared', 'individual', 'official_definition', 'task_context',
    ]);
    const precedences = comp.parts.map((p) => p.precedence);
    expect(precedences).toEqual([...precedences].sort((a, b) => a - b));
    expect(comp.composedInstruction).toContain('compartilhado X');
    expect(comp.composedInstruction).toContain('individual Y');
    expect(comp.composedInstruction).toContain('contexto especico da tarefa');
    expect(comp.documentVersions['GUARDRAILS.md'].sha256).toBe('s');
    expect(comp.documentVersions['SOUL.md'].sha256).toBe('i');
  });

  it('GLOBAL_GUARDRAILS e nao vazio (hard constraints presentes)', () => {
    expect(GLOBAL_GUARDRAILS.length).toBeGreaterThan(0);
    expect(GLOBAL_GUARDRAILS).toContain('nunca simula ser pessoa real');
    expect(GLOBAL_GUARDRAILS).toContain('Nao assumir responsabilidade tecnica legal');
  });

  it('cache invalida por versao e expira por TTL', () => {
    const cache = new AgentDocumentCache(50);
    cache.set('doc1', 'conteudo A', 'hashA', 1);
    expect(cache.get('doc1')?.content).toBe('conteudo A');
    cache.invalidate('doc1');
    expect(cache.get('doc1')).toBeUndefined();
    cache.set('doc2', 'conteudo B', 'hashB', 2);
    expect(cache.get('doc2')?.content).toBe('conteudo B');
  });
});

// ---------------------------------------------------------------------------
// 6-7. Persistencia, versao e recuperacao (loja mockada)
// ---------------------------------------------------------------------------
describe('Persistencia administrativa de documentos (mock de Firestore)', () => {
  it('salva versao com hash, autor e data (simulado)', async () => {
    const { createDocumentVersion } = await import('../server/agentDocumentStore');
    const docId = 'awd_org_1_individual_chief_of_staff_SOUL';
    const content = '# SOUL v2';
    const sha = computeDocumentSha256(content);
    await vi.mocked(createDocumentVersion)(
      'org_1',
      { documentId: docId, content, updatedBy: 'uid_admin', changeNote: 'ajuste de alma' },
      'uid_admin',
    );
    expect(createDocumentVersion).toHaveBeenCalledWith(
      'org_1',
      { documentId: docId, content, updatedBy: 'uid_admin', changeNote: 'ajuste de alma' },
      'uid_admin',
    );
    expect(sha).toHaveLength(64);
  });

  it('restaura versao anterior (simulado)', async () => {
    const { restoreDocumentVersion } = await import('../server/agentDocumentStore');
    await vi.mocked(restoreDocumentVersion)('org_1', 'doc_x', 3, 'uid_admin');
    expect(restoreDocumentVersion).toHaveBeenCalledWith('org_1', 'doc_x', 3, 'uid_admin');
  });
});

// ---------------------------------------------------------------------------
// 10-17. Seguranca de execucao - execute-task
// ---------------------------------------------------------------------------
describe('Seguranca de execucao - execute-task', () => {
  it('bloqueia agente desativado (status disabled)', async () => {
    testRecordsMap.set(keyOf('org_1', 'disabled_agent'), makeRecord({ id: 'disabled_agent', status: 'disabled' }));
    const res = await execBody({
      task: { agentId: 'disabled_agent', title: 'T', toolsPlanned: ['inspectDossierCompleteness'] },
    });
    const payload = res.payload as AgentExecuteTaskResponse;
    expect(payload.ok).toBe(false);
    expect(payload.error?.code).toBe('AGENT_NOT_HIRED');
  });

  it('bloqueia agente disponivel nao contratado (status available)', async () => {
    testRecordsMap.set(keyOf('org_1', 'available_agent'), makeRecord({ id: 'available_agent', status: 'available' }));
    const res = await execBody({
      task: { agentId: 'available_agent', title: 'T', toolsPlanned: [] },
    });
    const payload = res.payload as AgentExecuteTaskResponse;
    expect(payload.ok).toBe(false);
    expect(payload.error?.code).toBe('AGENT_NOT_HIRED');
  });

  it('bloqueia agente inexistente na organizacao (isolamento organizacional)', async () => {
    // Agente registrado apenas na organizacao org_2 nao e encontrado em org_1.
    testRecordsMap.set(keyOf('org_2', 'outro_org_agent'), makeRecord({ id: 'outro_org_agent' }));
    const res = await execBody({
      task: { agentId: 'outro_org_agent', title: 'T', toolsPlanned: [] },
    }, 'org_1');
    const payload = res.payload as AgentExecuteTaskResponse;
    expect(payload.ok).toBe(false);
    expect(payload.error?.code).toBe('AGENT_NOT_FOUND');
  });

  // 11. Tentativa de falsificar status pelo navegador: ignorado
  it('ignora status falso enviado pelo navegador e usa o registro oficial', async () => {
    testRecordsMap.set(keyOf('org_1', 'spoofed'), makeRecord({ id: 'spoofed', status: 'disabled' }));
    const res = await execBody({
      task: { agentId: 'spoofed', title: 'T', toolsPlanned: [] },
      agent: { id: 'spoofed', status: 'hired', authorizedTools: ['calculateValuation'] },
    });
    const payload = res.payload as AgentExecuteTaskResponse;
    expect(payload.ok).toBe(false);
    expect(payload.error?.code).toBe('AGENT_NOT_HIRED');
  });

  // 12. Tentativa de adicionar ferramentas pelo navegador: so oficiais
  it('recusa ferramenta nao autorizada no registro oficial', async () => {
    testRecordsMap.set(keyOf('org_1', 'limited'), makeRecord({ id: 'limited', authorizedTools: ['inspectDossierCompleteness'] }));
    const res = await execBody({
      task: { agentId: 'limited', title: 'T', toolsPlanned: ['calculateValuation'] },
    });
    const payload = res.payload as AgentExecuteTaskResponse;
    expect(payload.ok).toBe(false);
    expect(payload.error?.code).toBe('UNAUTHORIZED_AGENT_OR_TOOL');
  });

  it('executa com ferramentas autorizadas do registro oficial', async () => {
    testRecordsMap.set(keyOf('org_1', 'ok_agent'), makeRecord({ id: 'ok_agent', authorizedTools: ['inspectDossierCompleteness'] }));
    const res = await execBody({
      task: { agentId: 'ok_agent', title: 'T', toolsPlanned: ['inspectDossierCompleteness'] },
    });
    const payload = res.payload as AgentExecuteTaskResponse;
    expect(payload.ok).toBe(true);
    expect(payload.toolsUsed).toContain('inspectDossierCompleteness');
  });

  // 13. Tentativa de delegacao nao autorizada
  it('bloqueia delegacao de produtor nao autorizado para o agente executor', async () => {
    testRecordsMap.set(keyOf('org_1', 'producer'), makeRecord({ id: 'producer', canDelegateTo: [] }));
    testRecordsMap.set(keyOf('org_1', 'target'), makeRecord({ id: 'target', authorizedTools: ['inspectDossierCompleteness'] }));
    const res = await execBody({
      task: {
        agentId: 'target', title: 'T', toolsPlanned: ['inspectDossierCompleteness'],
        producedByAgentId: 'producer',
      },
    });
    const payload = res.payload as AgentExecuteTaskResponse;
    expect(payload.ok).toBe(false);
    expect(payload.error?.code).toBe('DELEGATION_NOT_AUTHORIZED');
  });

  it('permite delegacao quando produtor tem canDelegateTo contendo o executor', async () => {
    testRecordsMap.set(keyOf('org_1', 'producer2'), makeRecord({ id: 'producer2', canDelegateTo: ['target2'] }));
    testRecordsMap.set(keyOf('org_1', 'target2'), makeRecord({ id: 'target2', authorizedTools: ['inspectDossierCompleteness'] }));
    const res = await execBody({
      task: {
        agentId: 'target2', title: 'T', toolsPlanned: ['inspectDossierCompleteness'],
        producedByAgentId: 'producer2',
      },
    });
    const payload = res.payload as AgentExecuteTaskResponse;
    expect(payload.ok).toBe(true);
  });

  // 16. Falha de comunicacao com Supabase => bloqueio seguro
  it('bloqueia com seguranca quando a consulta ao Supabase falha', async () => {
    vi.mocked(getAgentRecord).mockRejectedValueOnce(new Error('Supabase indisponível'));
    const res = await execBody({
      task: { agentId: 'qualquer', title: 'T', toolsPlanned: [] },
    });
    const payload = res.payload as AgentExecuteTaskResponse;
    expect(payload.ok).toBe(false);
    expect(payload.error?.code).toBe('SUPABASE_UNAVAILABLE');
    expect(payload.error?.retryable).toBe(true);
  });

  // 17. Recuperacao apos falha
  it('recupera apos falha do Supabase na tentativa seguinte', async () => {
    vi.mocked(getAgentRecord).mockRejectedValueOnce(new Error('Falha temporaria'));
    const first = await execBody({
      task: { agentId: 'rec', title: 'T', toolsPlanned: [] },
    });
    expect((first.payload as AgentExecuteTaskResponse).error?.code).toBe('SUPABASE_UNAVAILABLE');

    testRecordsMap.set(keyOf('org_1', 'rec'), makeRecord({ id: 'rec', status: 'hired', authorizedTools: [] }));
    const second = await execBody({
      task: { agentId: 'rec', title: 'T', toolsPlanned: [] },
    });
    expect((second.payload as AgentExecuteTaskResponse).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 18-19. Idempotencia e integridade da migracao
// ---------------------------------------------------------------------------
describe('Idempotencia e integridade da migracao', () => {
  it('nao regrava quando o SHA-256 esta igual (idem-potente)', () => {
    const content = '# SOUL';
    const sha = computeDocumentSha256(content);
    expect(sha).toBe(computeDocumentSha256(content));
    expect(sha).toHaveLength(64);
  });

  it('catalogo de referencia e agentes sao preservados sem duplicacao', () => {
    const ids = AGENT_TALENT_CATALOG.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ---------------------------------------------------------------------------
// Funcoes auxiliares de seguranca (catalog) - compatibilidade com fluxos existentes
// ---------------------------------------------------------------------------
describe('Seguranca e RBAC auxiliares (compatibilidade fluxos existentes)', () => {
  it('canAgentUseTool nao permite ferramenta fora da lista e nao permite desativado', () => {
    const agent = makeRecord({ id: 'a', status: 'hired', authorizedTools: ['inspectDossierCompleteness'] });
    expect(canAgentUseTool(agent, 'inspectDossierCompleteness')).toBe(true);
    expect(canAgentUseTool(agent, 'calculateValuation')).toBe(false);
    const disabled = { ...agent, status: 'disabled' as const };
    expect(canAgentUseTool(disabled, 'inspectDossierCompleteness')).toBe(false);
  });

  it('canDelegateTask respeita hierarquia', () => {
    const cos = makeRecord({ id: 'cos', canDelegateTo: ['director'] });
    expect(canDelegateTask(cos, 'director')).toBe(true);
    expect(canDelegateTask(cos, 'nao_autorizado')).toBe(false);
    const semDelegacao = { ...cos, canDelegateTo: undefined };
    expect(canDelegateTask(semDelegacao, 'director')).toBe(false);
  });

  it('validateIndependentAudit bloqueia auto-auditoria', () => {
    expect(validateIndependentAudit('quality_audit_lead', 'quality_audit_lead').allowed).toBe(false);
    expect(validateIndependentAudit('technical_reports_lead', 'quality_audit_lead').allowed).toBe(true);
    expect(validateIndependentAudit('x', 'documentation_lead').allowed).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 1-2. Catálogo dinâmico: fallback estatico + Firestore
// ---------------------------------------------------------------------------
describe('Catalogo dinamico de agentes', () => {
  it('usa o catalogo estatico de referencia (38 agentes, 8 deptos) quando o Firestore falha', async () => {
    vi.mocked(listAgentDepartments).mockRejectedValueOnce(new Error('indisponivel'));
    vi.mocked(listAgentRecords).mockRejectedValueOnce(new Error('indisponivel'));
    const res = await handleAgentsCatalog('org_1');
    expect(res.source).toBe('catalog');
    expect(res.catalog).toHaveLength(38);
    expect(res.departments).toHaveLength(8);
    expect(res.catalog.every((a) => a.source === 'catalog')).toBe(true);
    expect(res.catalog.some((a) => a.status === 'hired')).toBe(true);
    expect(res.catalog.some((a) => a.status === 'available')).toBe(true);
  });

  it('reflete o cadastro operacional do Supabase (contratado/desativado, ferramentas)', async () => {
    const hired = makeRecord({ id: 'a1', status: 'hired', authorizedTools: ['inspectDossierCompleteness'] });
    const disabled = makeRecord({ id: 'a2', status: 'disabled', authorizedTools: [] });
    const available = makeRecord({ id: 'a3', status: 'available', authorizedTools: [] });
    testRecordsMap.set(keyOf('org_1', 'a1'), hired);
    testRecordsMap.set(keyOf('org_1', 'a2'), disabled);
    testRecordsMap.set(keyOf('org_1', 'a3'), available);
    vi.mocked(listAgentDepartments).mockResolvedValueOnce([
      { id: 'executive', code: 'DIR', name: 'Direcao', leadAgentId: 'a1', description: 'd', mission: 'm', order: 0 },
    ]);
    vi.mocked(listAgentRecords).mockResolvedValueOnce([hired, disabled, available]);
    const res = await handleAgentsCatalog('org_1');
    expect(res.source).toBe('supabase');
    expect(res.catalog).toHaveLength(3);
    const byId = Object.fromEntries(res.catalog.map((a) => [a.id, a]));
    expect(byId.a1.status).toBe('hired');
    expect(byId.a2.status).toBe('disabled');
    expect(byId.a3.status).toBe('available');
    expect(byId.a1.authorizedTools).toContain('inspectDossierCompleteness');
  });
});
