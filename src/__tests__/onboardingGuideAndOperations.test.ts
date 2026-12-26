import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  AGENT_TALENT_CATALOG,
  CHIEF_OF_STAFF_ID,
  ONBOARDING_GUIDE_ID,
  TECHNICAL_DIRECTOR_ID,
  buildInitialOrgAgents,
  canDelegateTask,
  getAgentDefinition,
} from '../agents/catalog.ts';
import { AGENT_HUMAN_IDENTITIES } from '../agents/identities.ts';
import {
  executeBusinessOperation,
  type BusinessOperationDeps,
  type DataChangedEventDetail,
} from '../lib/businessOperations.ts';
import { parseOperationalIntent } from '../lib/conversationalIntentParser.ts';
import {
  determineInitialOnboardingStep,
  loadOnboardingDraft,
  saveOnboardingDraft,
  type OnboardingStepNumber,
} from '../lib/onboarding.ts';
import {
  analyzeOnboardingStepGaps,
  buildDeterministicOnboardingReply,
  extractStructuredSuggestionsFromText,
  getStepGuidanceMeta,
  mergeConfirmedSuggestions,
  sanitizeOnboardingContext,
} from '../lib/onboardingGuideEngine.ts';
import { handleOnboardingGuide } from '../server/agentApiHandlers.ts';
import { createSupabaseUserAuthMiddleware, createSlidingWindowRateLimiter } from '../server/aiSecurity.ts';
import type { Client, Organization, Property, PropertyDocument, TechnicalJob } from '../types/domain.ts';

function createMockDeps(overrides: Partial<BusinessOperationDeps> = {}) {
  const org: Organization = {
    id: 'org_1',
    name: 'Base Engenharia',
    city: 'Porto Alegre',
    state: 'RS',
    ownerUid: 'u_admin',
  };
  const clients: Client[] = [
    { id: 'cli_1', type: 'PJ', name: 'ABC Engenharia', email: 'contato@abc.com', phone: '11999990000', createdBy: 'u_admin' },
  ];
  const properties: Property[] = [
    {
      id: 'prop_1',
      title: 'Apartamento Centro — João',
      category: 'urbano',
      propertyType: 'Apartamento',
      city: 'Porto Alegre',
      state: 'RS',
      ownerName: 'João Silva',
      builtArea: 120,
      createdBy: 'u_admin',
    },
    {
      id: 'prop_2',
      title: 'Casa Moinhos — João',
      category: 'urbano',
      propertyType: 'Casa',
      city: 'Porto Alegre',
      state: 'RS',
      ownerName: 'João Souza',
      builtArea: 210,
      createdBy: 'u_admin',
    },
  ];
  const jobs: TechnicalJob[] = [
    {
      id: 'job_1',
      title: 'Avaliação — Apartamento Centro',
      modality: 'avaliacao_urbana',
      status: 'planejamento',
      propertyId: 'prop_1',
      clientId: 'cli_1',
      createdBy: 'u_admin',
    },
  ];
  const docs: PropertyDocument[] = [
    {
      id: 'doc_1',
      propertyId: 'prop_1',
      name: 'Matrícula 1234',
      category: 'matricula_registro',
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental',
      storageBackend: 'indexeddb_local',
      createdBy: 'u_admin',
    },
  ];

  const auditCalls: Array<{ orgId: string; action: string; entityType: string; entityId: string; summary: string }> = [];
  const emittedEvents: DataChangedEventDetail[] = [];

  const deps: BusinessOperationDeps = {
    fetchOrganization: vi.fn(async (id) => (id === org.id ? org : null)),
    updateOrganization: vi.fn(async (_id, patch) => {
      Object.assign(org, patch);
    }),
    listMembers: vi.fn(async () => [
      { uid: 'u_admin', displayName: 'Admin', email: 'a@b.com', role: 'admin' as const, status: 'ativo' as const },
    ]),
    listClients: vi.fn(async () => clients),
    saveClient: vi.fn(async (_orgId, data, existingId) => {
      if (existingId) {
        const idx = clients.findIndex((c) => c.id === existingId);
        if (idx >= 0) clients[idx] = { ...clients[idx], ...data };
        return existingId;
      }
      const id = `cli_${clients.length + 1}`;
      clients.push({ id, ...data, createdBy: 'u_admin' });
      return id;
    }),
    deleteClient: vi.fn(async (_orgId, clientId) => {
      const idx = clients.findIndex((c) => c.id === clientId);
      if (idx >= 0) clients.splice(idx, 1);
    }),
    listProperties: vi.fn(async () => properties),
    saveProperty: vi.fn(async (_orgId, data, existingId) => {
      if (existingId) {
        const idx = properties.findIndex((p) => p.id === existingId);
        if (idx >= 0) properties[idx] = { ...properties[idx], ...data };
        return existingId;
      }
      const id = `prop_${properties.length + 1}`;
      properties.push({ id, ...data, createdBy: 'u_admin' });
      return id;
    }),
    deleteProperty: vi.fn(async (_orgId, propertyId) => {
      const idx = properties.findIndex((p) => p.id === propertyId);
      if (idx >= 0) properties.splice(idx, 1);
    }),
    listJobs: vi.fn(async () => jobs),
    saveJob: vi.fn(async (_orgId, data, existingId) => {
      if (existingId) {
        const idx = jobs.findIndex((j) => j.id === existingId);
        if (idx >= 0) jobs[idx] = { ...jobs[idx], ...data };
        return existingId;
      }
      const id = `job_${jobs.length + 1}`;
      jobs.push({ id, ...data, createdBy: 'u_admin' });
      return id;
    }),
    listAllOrgDocuments: vi.fn(async () => docs),
    createPropertyDocument: vi.fn(async (_orgId, propertyId, data) => {
      const id = `doc_${docs.length + 1}`;
      docs.push({ id, propertyId, ...data, createdBy: 'u_admin' });
      return id;
    }),
    updatePropertyDocumentMeta: vi.fn(async (_orgId, _propertyId, docId, patch) => {
      const idx = docs.findIndex((d) => d.id === docId);
      if (idx >= 0) docs[idx] = { ...docs[idx], ...patch };
    }),
    logAudit: vi.fn(async (orgId, action, entityType, entityId, summary) => {
      auditCalls.push({ orgId, action, entityType, entityId, summary });
    }),
    emitChange: vi.fn((detail) => {
      emittedEvents.push(detail);
      return true;
    }),
    ...overrides,
  };

  return { deps, org, clients, properties, jobs, docs, auditCalls, emittedEvents };
}

describe('onboarding_guide — Catálogo, hierarquia e workspace docs', () => {
  it('está registrado corretamente no catálogo oficial com departamento executive e delegação ativa', () => {
    const def = getAgentDefinition(ONBOARDING_GUIDE_ID);
    expect(def).toBeDefined();
    expect(def?.id).toBe('onboarding_guide');
    expect(def?.departmentId).toBe('executive');
    expect(def?.reportsTo).toBe(CHIEF_OF_STAFF_ID);
    expect(def?.isCore).toBe(true);
    expect(def?.defaultStatus).toBe('hired');
    expect(AGENT_HUMAN_IDENTITIES[ONBOARDING_GUIDE_ID]?.name).toBe('Clara Mendes');
    expect(AGENT_HUMAN_IDENTITIES[ONBOARDING_GUIDE_ID]?.roleTitle).toBe('Assistente de Cadastro e Implantação');

    const agents = buildInitialOrgAgents();
    const techDir = agents.find((a) => a.id === TECHNICAL_DIRECTOR_ID)!;
    const chief = agents.find((a) => a.id === CHIEF_OF_STAFF_ID)!;
    expect(canDelegateTask(techDir, ONBOARDING_GUIDE_ID)).toBe(true);
    expect(canDelegateTask(chief, ONBOARDING_GUIDE_ID)).toBe(true);
  });

  it('possui os 7 documentos individuais do workspace em docs/agent-workspaces/onboarding_guide', () => {
    const dir = path.resolve(process.cwd(), 'docs/agent-workspaces/onboarding_guide');
    for (const file of ['AGENTS.md', 'SOUL.md', 'IDENTITY.md', 'HEARTBEAT.md', 'TOOLS.md', 'MEMORY.md', 'WORKFLOWS.md']) {
      expect(fs.existsSync(path.join(dir, file))).toBe(true);
    }
  });
});

describe('onboarding_guide — Os 11 testes obrigatórios de evolução do onboarding', () => {
  it('1. Assistência pré-org funciona sem orgId e sem acessar dados organizacionais', async () => {
    const res = await handleOnboardingGuide(
      { step: 1, fields: { name: '' }, message: 'Quais campos são obrigatórios nesta etapa?' },
      { uid: 'u_new', mode: 'pre_org' },
    );
    expect(res.status).toBe(200);
    if ('agentId' in res.payload) {
      expect(res.payload.mode).toBe('pre_org');
      expect(res.payload.agentId).toBe(ONBOARDING_GUIDE_ID);
      expect(res.payload.reply.toLowerCase()).toContain('nome');
    }
  });

  it('2. Assistência pós-org funciona com modo org_verified', async () => {
    const res = await handleOnboardingGuide(
      { step: 3, orgId: 'org_1', fields: { type: 'PF' }, message: 'Qual a diferença entre cliente e proprietário?' },
      { uid: 'u_admin', orgId: 'org_1', mode: 'org_verified' },
    );
    expect(res.status).toBe(200);
    if ('agentId' in res.payload) {
      expect(res.payload.mode).toBe('org_verified');
      expect(res.payload.reply.toLowerCase()).toContain('contratante');
      expect(res.payload.reply.toLowerCase()).toContain('proprietário');
    }
  });

  it('3. Orientação contextual única para todas as 6 etapas', () => {
    const welcomes = new Set<string>();
    for (let s = 1; s <= 6; s++) {
      const meta = getStepGuidanceMeta(s as OnboardingStepNumber, {});
      expect(meta.welcomeMessage.length).toBeGreaterThan(20);
      expect(meta.conceptTip.length).toBeGreaterThan(20);
      expect(meta.quickPrompts.length).toBeGreaterThan(0);
      welcomes.add(meta.welcomeMessage);
    }
    expect(welcomes.size).toBe(6);
  });

  it('4. Sugestões estruturadas a partir de linguagem natural', () => {
    const suggestions = extractStructuredSuggestionsFromText(
      3,
      'O cliente é uma empresa chamada ABC Engenharia, e-mail contato@abc.com.br, telefone (11) 99999-1234',
      { type: 'PF', name: '', email: '', phone: '' },
    );
    expect(suggestions.find((s) => s.field === 'type')?.value).toBe('PJ');
    expect(suggestions.find((s) => s.field === 'name')?.value).toContain('ABC Engenharia');
    expect(suggestions.find((s) => s.field === 'email')?.value).toBe('contato@abc.com.br');
    expect(suggestions.find((s) => s.field === 'phone')?.value).toContain('99999-1234');
    expect(suggestions.every((s) => s.provenance === 'sugerida_ia')).toBe(true);
  });

  it('5. Confirmação explícita obrigatória antes de aplicar sugestões', () => {
    const form = { name: '', email: '', phone: '' };
    const suggestions = extractStructuredSuggestionsFromText(
      3,
      'O cliente é uma empresa chamada XYZ Ltda, e-mail oi@xyz.com.br',
      form,
    );
    const { nextForm, appliedFields } = mergeConfirmedSuggestions(form, suggestions, new Set(['email']), false);
    expect(appliedFields).toEqual(['email']);
    expect(nextForm.email).toBe('oi@xyz.com.br');
    expect(nextForm.name).toBe(''); // não selecionado -> não aplicado
  });

  it('6. Preservação de valores já preenchidos sem permissão explícita de sobrescrita', () => {
    const form = { name: 'Cliente Original', email: '', phone: '(11) 11111-1111' };
    const suggestions = [
      { field: 'name', label: 'Nome', value: 'Novo Nome', currentValue: 'Cliente Original', willOverwrite: true, provenance: 'sugerida_ia' as const, reason: 'teste' },
      { field: 'email', label: 'E-mail', value: 'novo@x.com', willOverwrite: false, provenance: 'sugerida_ia' as const, reason: 'teste' },
    ];
    const safe = mergeConfirmedSuggestions(form, suggestions, new Set(['name', 'email']), false);
    expect(safe.nextForm.name).toBe('Cliente Original');
    expect(safe.nextForm.email).toBe('novo@x.com');
    expect(safe.skippedOverwriteFields).toContain('name');
  });

  it('7. Nunca inventa CNPJ, CPF, endereço ou matrícula ausentes na mensagem', () => {
    const suggestions = extractStructuredSuggestionsFromText(
      4,
      'Apartamento em Porto Alegre/RS com área construída de 92 m²',
      {},
    );
    expect(suggestions.find((s) => s.field === 'matricula')).toBeUndefined();
    expect(suggestions.find((s) => s.field === 'address')).toBeUndefined();
    expect(suggestions.find((s) => s.field === 'zipCode')).toBeUndefined();
    expect(suggestions.find((s) => s.field === 'builtArea')?.value).toBe('92');
    expect(suggestions.find((s) => s.field === 'city')?.value).toBe('Porto Alegre');
    expect(suggestions.find((s) => s.field === 'state')?.value).toBe('RS');
  });

  it('8. Continuidade de contexto da sessão em pausa e retomada', () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
      },
    };
    try {
      saveOnboardingDraft('u_resume', {
        step: 3,
        stepVersion: 2,
        orgId: 'org_1',
        guideSession: {
          messages: [{ id: 'm1', role: 'user', text: 'Dúvida sobre PJ', step: 3, timestampIso: '2026-01-01T00:00:00Z' }],
          isOpen: true,
        },
      });
      const loaded = loadOnboardingDraft('u_resume');
      expect(loaded?.step).toBe(3);
      expect(loaded?.guideSession?.messages).toHaveLength(1);
      expect(loaded?.guideSession?.messages[0].text).toBe('Dúvida sobre PJ');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('9. Falha ou ausência de IA nunca bloqueia o fluxo manual (fallback determinístico)', () => {
    const reply = buildDeterministicOnboardingReply({
      step: 1,
      message: 'Sou profissional autônomo, como devo preencher?',
      fields: {},
      suggestions: [],
    });
    expect(reply.toLowerCase()).toContain('autônomo');
    const gaps = analyzeOnboardingStepGaps(1, { name: 'Ana Engenharia', state: 'XYZ' }).gaps;
    expect(gaps.some((g) => g.severity === 'inconsistencia' && g.field === 'state')).toBe(true);
    // Minimização de contexto remove campos não permitidos
    const minimized = sanitizeOnboardingContext(3, { title: 'Apartamento demo', city: 'Porto Alegre', secretToken: 'abc', extraDoc: 'huge' });
    expect(minimized).toEqual({ title: 'Apartamento demo', city: 'Porto Alegre' });
  });

  it('10. Isolamento multi-tenant no middleware pré-org/pós-org', async () => {
    const mw = createSupabaseUserAuthMiddleware({
      limiter: createSlidingWindowRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
      verifyToken: async () => ({ uid: 'u1', email: 'u1@test.com', emailVerified: true, idToken: 'tok' }),
      lookupMember: async ({ orgId }) =>
        orgId === 'org_forbidden'
          ? { ok: false, status: 403, error: 'Acesso negado.' }
          : { ok: true, role: 'admin' },
    });

    const makeRes = () => {
      const r: { statusCode: number; body: unknown; locals: Record<string, unknown>; status: (c: number) => typeof r; json: (b: unknown) => typeof r; setHeader: () => void } = {
        statusCode: 200,
        body: null,
        locals: {},
        status(c) { this.statusCode = c; return this; },
        json(b) { this.body = b; return this; },
        setHeader() {},
      };
      return r;
    };

    const nextPre = vi.fn();
    const resPre = makeRes();
    await mw({ headers: { authorization: 'Bearer tok' }, body: { step: 1 } } as never, resPre as never, nextPre);
    expect(nextPre).toHaveBeenCalledOnce();
    expect((resPre.locals.verifiedUser as { mode: string }).mode).toBe('pre_org');

    const nextCross = vi.fn();
    const resCross = makeRes();
    await mw({ headers: { authorization: 'Bearer tok' }, body: { step: 3, orgId: 'org_forbidden' } } as never, resCross as never, nextCross);
    expect(nextCross).not.toHaveBeenCalled();
    expect(resCross.statusCode).toBe(403);
  });

  it('11. Compatibilidade com usuários existentes e organizações antigas', () => {
    const step = determineInitialOnboardingStep({
      org: { id: 'org_old', name: 'Antiga', ownerUid: 'u1' },
      clients: [{ id: 'c1' }],
      properties: [{ id: 'p1' }],
      jobs: [{ id: 'j1' }],
    });
    expect(step).toBeNull();

    // Organizações antigas recebem onboarding_guide automaticamente ao hidratar o catálogo
    const legacy = AGENT_TALENT_CATALOG.filter((a) => a.id !== ONBOARDING_GUIDE_ID).map((a) => ({
      ...a,
      status: a.defaultStatus,
      tasksCompleted: 0,
      tasksFailed: 0,
    }));
    const hydrated = buildInitialOrgAgents(legacy);
    expect(hydrated.some((a) => a.id === ONBOARDING_GUIDE_ID)).toBe(true);
    expect(hydrated.length).toBe(AGENT_TALENT_CATALOG.length);
  });
});

describe('Camada central de operações (businessOperations.ts) e parser conversacional', () => {
  it('executa Nível 2 (alterar builtArea para 185), grava auditoria com antes/depois e emite sync', async () => {
    const { deps, properties, auditCalls, emittedEvents } = createMockDeps();
    const res = await executeBusinessOperation(
      { orgId: 'org_1', domain: 'properties', action: 'update', targetId: 'prop_1', payload: { builtArea: 185 } },
      { userOrgId: 'org_1', userId: 'u_admin', role: 'admin', agentId: ONBOARDING_GUIDE_ID, origin: 'chat' },
      deps,
    );
    expect(res.status).toBe('executed');
    expect(res.autonomyLevel).toBe(2);
    expect(properties[0].builtArea).toBe(185);
    expect(res.before?.builtArea).toBe(120);
    expect(res.after?.builtArea).toBe(185);
    expect(auditCalls).toHaveLength(1);
    expect(auditCalls[0].summary).toContain('origem:chat');
    expect(auditCalls[0].summary).toContain('onboarding_guide');
    expect(emittedEvents).toHaveLength(1);
    expect(emittedEvents[0].domain).toBe('properties');
  });

  it('bloqueia alvo ambíguo (múltiplos imóveis de "João") sem alterar nenhum registro', async () => {
    const { deps, properties } = createMockDeps();
    const res = await executeBusinessOperation(
      { orgId: 'org_1', domain: 'properties', action: 'update', targetQuery: 'João', payload: { builtArea: 185 } },
      { userOrgId: 'org_1', userId: 'u_admin', role: 'admin', agentId: ONBOARDING_GUIDE_ID, origin: 'chat' },
      deps,
    );
    expect(res.status).toBe('ambiguous');
    expect(res.candidates).toHaveLength(2);
    expect(properties[0].builtArea).toBe(120);
    expect(properties[1].builtArea).toBe(210);
  });

  it('exige confirmação explícita para Nível 3 (exclusão de cliente) e só executa após confirmed=true', async () => {
    const { deps, clients } = createMockDeps();
    const blocked = await executeBusinessOperation(
      { orgId: 'org_1', domain: 'clients', action: 'delete', targetId: 'cli_1' },
      { userOrgId: 'org_1', userId: 'u_admin', role: 'admin', agentId: ONBOARDING_GUIDE_ID, origin: 'chat' },
      deps,
    );
    expect(blocked.status).toBe('needs_confirmation');
    expect(clients).toHaveLength(1);

    const confirmed = await executeBusinessOperation(
      { orgId: 'org_1', domain: 'clients', action: 'delete', targetId: 'cli_1', confirmed: true },
      { userOrgId: 'org_1', userId: 'u_admin', role: 'admin', agentId: ONBOARDING_GUIDE_ID, origin: 'chat' },
      deps,
    );
    expect(confirmed.status).toBe('executed');
    expect(clients).toHaveLength(0);
  });

  it('respeita RBAC (colaborador bloqueado) e isolamento cross-org', async () => {
    const { deps } = createMockDeps();
    const rbacDenied = await executeBusinessOperation(
      { orgId: 'org_1', domain: 'clients', action: 'create', payload: { type: 'PF', name: 'Teste' } },
      { userOrgId: 'org_1', userId: 'u_col', role: 'colaborador', agentId: ONBOARDING_GUIDE_ID, origin: 'chat' },
      deps,
    );
    expect(rbacDenied.status).toBe('denied');

    const crossOrg = await executeBusinessOperation(
      { orgId: 'org_other', domain: 'tracking', action: 'summary' },
      { userOrgId: 'org_1', userId: 'u_admin', role: 'admin', agentId: CHIEF_OF_STAFF_ID, origin: 'chat' },
      deps,
    );
    expect(crossOrg.status).toBe('denied');
  });

  it('executa consultas Nível 1 (documentos faltantes e acompanhamento)', async () => {
    const { deps } = createMockDeps();
    const missing = await executeBusinessOperation(
      { orgId: 'org_1', domain: 'documents', action: 'identify_missing', payload: { propertyId: 'prop_1' } },
      { userOrgId: 'org_1', userId: 'u_admin', role: 'admin', agentId: 'documentation_lead', origin: 'chat' },
      deps,
    );
    expect(missing.status).toBe('executed');
    expect(missing.autonomyLevel).toBe(1);
    expect(missing.message).toContain('IPTU');

    const tracking = await executeBusinessOperation(
      { orgId: 'org_1', domain: 'tracking', action: 'summary' },
      { userOrgId: 'org_1', userId: 'u_admin', role: 'admin', agentId: CHIEF_OF_STAFF_ID, origin: 'chat' },
      deps,
    );
    expect(tracking.status).toBe('executed');
    expect(tracking.message).toContain('1 cliente(s)');
  });

  it('interpreta comandos conversacionais em português com segurança', () => {
    const updateArea = parseOperationalIntent('Altere a área construída do imóvel para 185 m²');
    expect(updateArea?.domain).toBe('properties');
    expect(updateArea?.action).toBe('update');
    expect(updateArea?.payload?.builtArea).toBe(185);

    const del = parseOperationalIntent('Exclua o cliente ABC Engenharia');
    expect(del?.domain).toBe('clients');
    expect(del?.action).toBe('delete');

    const missingDocs = parseOperationalIntent('Quais documentos ainda faltam?');
    expect(missingDocs?.domain).toBe('documents');
    expect(missingDocs?.action).toBe('identify_missing');
  });
});
