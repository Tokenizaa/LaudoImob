import type { Server } from 'http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server';
import {
  DEFAULT_NVIDIA_FAST_MODEL,
  DEFAULT_NVIDIA_PRIMARY_MODEL,
  type AiRouterConfig,
} from '../server/aiRouter';
import type { MemberRole } from '../types/domain';

// Mock do cadastro operacional para os testes de rotas HTTP (sem Firestore ao vivo).
// O endpoint /api/agents/execute-task carrega o agente do Firestore; aqui simulamos
// o agente valuation_engineering_lead contratado com a ferramenta authorizeada.
vi.mock('../server/agentDocumentStore', () => ({
  getAgentRecord: vi.fn(async (_orgId: string, agentId: string) => {
    if (agentId === 'valuation_engineering_lead') {
      return {
        id: 'valuation_engineering_lead',
        name: 'Chefe de Engenharia de Avaliacoes',
        roleTitle: 'Lider do Depto. 02 - Engenharia de Avaliacoes',
        departmentId: 'valuation_engineering',
        reportsTo: 'technical_director',
        mission: 'avaliacoes',
        specialties: [],
        instructions: 'instr',
        authorizedTools: ['calculateValuation', 'reviewCalculation', 'retrieveGroundedEvidence'],
        accessLevel: 'lead',
        successCriteria: [],
        limitations: [],
        version: '1.0.0',
        status: 'hired',
        isCore: true,
        tasksCompleted: 0,
        tasksFailed: 0,
      };
    }
    if (agentId === 'property_market_researcher') {
      return {
        id: 'property_market_researcher',
        name: 'Pesquisador de Comparaveis',
        roleTitle: 'Especialista em Comparaveis',
        departmentId: 'market_research',
        reportsTo: 'market_research_lead',
        mission: 'pesquisa',
        specialties: [],
        instructions: 'instr',
        authorizedTools: ['searchMarketEvidence', 'listMarketProviders', 'retrieveGroundedEvidence'],
        accessLevel: 'specialist',
        successCriteria: [],
        limitations: [],
        version: '1.0.0',
        status: 'hired',
        isCore: true,
        tasksCompleted: 0,
        tasksFailed: 0,
      };
    }
    return null;
  }),
  listAgentRecords: vi.fn(async () => []),
  listAgentDepartments: vi.fn(async () => []),
  getAgentDocument: vi.fn(async () => null),
  getAgentDocumentByAgentAndFile: vi.fn(async () => null),
  createDocumentVersion: vi.fn(async () => ({})),
  restoreDocumentVersion: vi.fn(async () => ({})),
  listDocumentVersions: vi.fn(async () => []),
  hireTalentAgent: vi.fn(async () => undefined),
  disableTalentAgent: vi.fn(async () => undefined),
  isAdminFirestoreAvailable: vi.fn(() => false),
}));

const TEST_TOKENS: Record<string, { uid: string; email: string; role: MemberRole; orgId: string }> = {
  tok_admin: { uid: 'uid_admin', email: 'admin@test.local', role: 'admin', orgId: 'org_1' },
  tok_revisor: { uid: 'uid_rev', email: 'rev@test.local', role: 'revisor', orgId: 'org_1' },
  tok_perito: { uid: 'uid_per', email: 'perito@test.local', role: 'perito', orgId: 'org_1' },
  tok_colab: { uid: 'uid_col', email: 'colab@test.local', role: 'colaborador', orgId: 'org_1' },
};

const TEST_ROUTER_CONFIG: AiRouterConfig = {
  nvidiaApiKey: 'fake-key-for-unit-test',
  nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
  nvidiaPrimaryModel: DEFAULT_NVIDIA_PRIMARY_MODEL,
  nvidiaFastModel: DEFAULT_NVIDIA_FAST_MODEL,
  geminiApiKey: 'should-never-be-called',
  geminiModel: 'gemini-helium',
  timeoutMs: 5000,
};

let server: Server;
let baseUrl: string;
const calledProviders: string[] = [];
let demoListingsAvailable = true;

beforeAll(async () => {
  const app = await createApp({
    verifyToken: async (idToken) => {
      const entry = TEST_TOKENS[idToken];
      if (!entry) throw new Error('Invalid token');
      return { uid: entry.uid, email: entry.email, emailVerified: true, idToken };
    },
    lookupMember: async ({ orgId, uid }) => {
      const entry = Object.values(TEST_TOKENS).find((t) => t.uid === uid);
      if (!entry || entry.orgId !== orgId) {
        return { ok: false, status: 403, error: 'Sem vínculo ativo com esta organização.' };
      }
      return { ok: true, role: entry.role };
    },
    aiRouterConfig: TEST_ROUTER_CONFIG,
    aiExecutor: async (providerId, _model, input) => {
      calledProviders.push(providerId);
      if (input.expectJson) {
        return {
          text: JSON.stringify({
            suggestedName: 'Modelo Teste',
            sections: [{ number: '1', title: 'Objeto', content: 'Descrição do objeto', required: true }],
            notes: 'Estrutura extraída.',
          }),
        };
      }
      return { text: 'Análise técnica revisável baseada exclusivamente nos dados enviados.' };
    },
    demoPropertyCollector: async () => demoListingsAvailable ? [{
      providerId: 'internet_anuncios',
      sourceName: 'portal-teste.example',
      listingUrl: 'https://portal-teste.example/imovel/123',
      title: 'Apartamento anunciado — Centro Histórico',
      propertyCategory: 'urbano',
      propertyType: 'Apartamento',
      transactionType: 'oferta',
      dataNature: 'anuncio',
      totalPrice: 450000,
      area: 72,
      address: 'Rua dos Andradas, 100',
      neighborhood: 'Centro Histórico',
      zipCode: '90020-000',
      city: 'Porto Alegre',
      state: 'RS',
      bedrooms: 2,
      bathrooms: 1,
    }] : [],
  });

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Could not bind ephemeral test server');
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

async function reqJson(
  urlPath: string,
  options: { method?: string; token?: string; headers?: Record<string, string>; body?: unknown } = {},
) {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: options.method ?? 'GET',
    headers,
    body,
  });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, headers: res.headers, contentType, data };
}

describe('Auditoria integral das rotas HTTP (/api/*)', () => {
  it('GET /api/health responde 200 JSON com status ok', async () => {
    const r = await reqJson('/api/health');
    expect(r.status).toBe(200);
    expect(r.contentType).toContain('application/json');
    expect(r.data).toMatchObject({ status: 'ok', service: 'basetecnica' });
  });

  it('retorna 404 JSON estruturado para rotas inexistentes e 405 JSON para método inválido', async () => {
    const missing = await reqJson('/api/rota-inexistente');
    expect(missing.status).toBe(404);
    expect(missing.contentType).toContain('application/json');
    expect(missing.data).toMatchObject({ code: 'API_ROUTE_NOT_FOUND' });

    const missingLegacy = await reqJson('/api/imoveis', { method: 'GET' });
    expect(missingLegacy.status).toBe(404);
    expect(missingLegacy.data).toMatchObject({ code: 'API_ROUTE_NOT_FOUND' });

    const wrongMethod = await reqJson('/api/ai/assist', { method: 'GET' });
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get('allow')).toContain('POST');
    expect(wrongMethod.data).toMatchObject({ code: 'METHOD_NOT_ALLOWED' });
  });

  it('retorna 400 JSON estruturado para corpo JSON malformado', async () => {
    const r = await reqJson('/api/ai/assist', {
      method: 'POST',
      token: 'tok_admin',
      body: '{invalid-json',
    });
    expect(r.status).toBe(400);
    expect(r.contentType).toContain('application/json');
    expect(r.data).toMatchObject({ code: 'INVALID_JSON' });
  });

  it('bloqueia acesso sem autenticação (401) e com token inválido (401) em todas as rotas protegidas', async () => {
    const protectedEndpoints: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [
      { method: 'GET', path: '/api/ai/providers' },
      { method: 'POST', path: '/api/ai/providers', body: { orgId: 'org_1' } },
      { method: 'POST', path: '/api/ai/assist', body: { orgId: 'org_1', prompt: 'oi' } },
      { method: 'POST', path: '/api/ai/analyze-template', body: { orgId: 'org_1', rawText: 'x'.repeat(25) } },
      { method: 'POST', path: '/api/rag/retrieve', body: { orgId: 'org_1', query: 'apto' } },
      { method: 'GET', path: '/api/market/providers' },
      { method: 'POST', path: '/api/market/providers', body: { orgId: 'org_1' } },
      { method: 'POST', path: '/api/market/search', body: { orgId: 'org_1' } },
      { method: 'POST', path: '/api/demo/random-property', body: { orgId: 'org_1', criteria: { city: 'Porto Alegre', state: 'RS', propertyType: 'Apartamento' } } },
      { method: 'POST', path: '/api/market/auto-search', body: { orgId: 'org_1' } },
      { method: 'POST', path: '/api/market/auto-search/status', body: { orgId: 'org_1', runId: 'r1' } },
      { method: 'POST', path: '/api/geocode/lookup', body: { orgId: 'org_1', city: 'São Paulo' } },
      { method: 'GET', path: '/api/agents/catalog' },
      { method: 'POST', path: '/api/agents/plan', body: { orgId: 'org_1', prompt: 'avaliar' } },
      { method: 'POST', path: '/api/agents/execute-task', body: { orgId: 'org_1', task: {} } },
      { method: 'POST', path: '/api/agents/chat', body: { orgId: 'org_1', message: 'oi' } },
    ];

    for (const ep of protectedEndpoints) {
      const noAuth = await reqJson(ep.path, { method: ep.method, body: ep.body });
      expect(noAuth.status, `${ep.method} ${ep.path} sem auth`).toBe(401);
      expect(noAuth.contentType).toContain('application/json');

      const badAuth = await reqJson(ep.path, { method: ep.method, token: 'tok_invalido', body: ep.body });
      expect(badAuth.status, `${ep.method} ${ep.path} token invalido`).toBe(401);
    }
  });

  it('seleciona imóvel real aleatório de anúncio público e não substitui ausência por dados fictícios', async () => {
    demoListingsAvailable = true;
    const found = await reqJson('/api/demo/random-property', {
      method: 'POST',
      token: 'tok_admin',
      body: { orgId: 'org_1', criteria: { city: 'Porto Alegre', state: 'RS', propertyType: 'Apartamento' } },
    });
    expect(found.status).toBe(200);
    expect(found.data).toMatchObject({
      isDemo: true,
      demoPurpose: 'afericao_da_plataforma',
      property: { title: 'Apartamento anunciado — Centro Histórico', area: 72, totalPrice: 450000, city: 'Porto Alegre', state: 'RS' },
      source: { name: 'portal-teste.example', url: 'https://portal-teste.example/imovel/123', dataNature: 'anuncio', transactionType: 'oferta' },
      selection: { strategy: 'random', candidateCount: 1 },
    });

    demoListingsAvailable = false;
    const empty = await reqJson('/api/demo/random-property', {
      method: 'POST',
      token: 'tok_admin',
      body: { orgId: 'org_1', criteria: { city: 'Porto Alegre', state: 'RS', propertyType: 'Apartamento' } },
    });
    expect(empty.status).toBe(404);
    expect(empty.data).toMatchObject({ code: 'DEMO_PROPERTY_NOT_FOUND' });
    expect(empty.data.error).toContain('Nenhum dado fictício foi usado como substituto');
    demoListingsAvailable = true;
  });

  it('aplica RBAC e isolamento multi-tenant (403)', async () => {
    const colabAssist = await reqJson('/api/ai/assist', {
      method: 'POST',
      token: 'tok_colab',
      body: { orgId: 'org_1', prompt: 'teste' },
    });
    expect(colabAssist.status).toBe(403);

    const peritoMarket = await reqJson('/api/market/search', {
      method: 'POST',
      token: 'tok_perito',
      body: { orgId: 'org_1', criteria: { city: 'Curitiba', propertyType: 'Apartamento' } },
    });
    expect(peritoMarket.status).toBe(403);

    const revTemplate = await reqJson('/api/ai/analyze-template', {
      method: 'POST',
      token: 'tok_revisor',
      body: { orgId: 'org_1', rawText: 'Texto estrutural suficientemente longo para validação.' },
    });
    expect(revTemplate.status).toBe(403);

    const otherOrg = await reqJson('/api/agents/catalog', {
      method: 'GET',
      token: 'tok_admin',
      headers: { 'x-org-id': 'org_other' },
    });
    expect(otherOrg.status).toBe(403);
  });

  it('executa /api/ai/providers, /api/ai/assist (sem Gemini), /api/ai/analyze-template e /api/rag/retrieve', async () => {
    const provGet = await reqJson('/api/ai/providers?orgId=org_1', { token: 'tok_revisor' });
    expect(provGet.status).toBe(200);
    expect(provGet.data.geminiFallbackEnabled).toBe(false);
    expect(JSON.stringify(provGet.data)).not.toContain('fake-key-for-unit-test');
    expect(JSON.stringify(provGet.data)).not.toContain('should-never-be-called');

    const provPost = await reqJson('/api/ai/providers', {
      method: 'POST',
      token: 'tok_revisor',
      body: { orgId: 'org_1' },
    });
    expect(provPost.status).toBe(200);

    calledProviders.length = 0;
    const assist = await reqJson('/api/ai/assist', {
      method: 'POST',
      token: 'tok_revisor',
      body: {
        orgId: 'org_1',
        task: 'verificar_lacunas',
        prompt: 'Verifique pendências deste imóvel.',
        context: { imovel: { titulo: 'Apto Centro', cidade: 'Porto Alegre' } },
      },
    });
    expect(assist.status).toBe(200);
    expect(assist.data.text).toBeTruthy();
    expect(assist.data.execution).toMatchObject({
      task: 'verificar_lacunas',
      status: 'success',
      selectedProviderId: 'nvidia_nim_primary',
      evidenceCount: 1,
    });
    expect(calledProviders).toEqual(['nvidia_nim_primary']);

    const badAssist = await reqJson('/api/ai/assist', {
      method: 'POST',
      token: 'tok_revisor',
      body: { orgId: 'org_1', prompt: '   ' },
    });
    expect(badAssist.status).toBe(400);

    const tpl = await reqJson('/api/ai/analyze-template', {
      method: 'POST',
      token: 'tok_admin',
      body: {
        orgId: 'org_1',
        documentName: 'Modelo Base',
        targetModality: 'avaliacao_urbana',
        rawText: '1. Objeto do trabalho\n2. Metodologia avaliatória\n3. Conclusão técnica.',
      },
    });
    expect(tpl.status).toBe(200);
    expect(Array.isArray(tpl.data.proposal?.sections)).toBe(true);

    const rag = await reqJson('/api/rag/retrieve', {
      method: 'POST',
      token: 'tok_revisor',
      body: {
        orgId: 'org_1',
        query: 'apartamento Moinhos de Vento',
        subjectCategory: 'urbano',
        subjectType: 'Apartamento',
        subjectCity: 'Porto Alegre',
        excludeDemo: true,
        records: [
          {
            id: 'r1',
            sourceType: 'research_candidate',
            sourceName: 'Portal Teste',
            title: 'Apartamento 3 dormitórios Moinhos de Vento',
            content: 'Unidade reformada em Porto Alegre',
            dataNature: 'anuncio',
            propertyCategory: 'urbano',
            propertyType: 'Apartamento',
            city: 'Porto Alegre',
            neighborhood: 'Moinhos de Vento',
            totalPrice: 950000,
            area: 110,
            isDemo: false,
          },
          {
            id: 'r2',
            sourceType: 'research_candidate',
            sourceName: 'Demo',
            title: 'Apartamento Demo',
            content: 'Amostra demo',
            dataNature: 'anuncio',
            propertyCategory: 'urbano',
            propertyType: 'Apartamento',
            city: 'Porto Alegre',
            isDemo: true,
          },
        ],
      },
    });
    expect(rag.status).toBe(200);
    expect(rag.data.chunks).toHaveLength(1);
    expect(rag.data.chunks[0].sourceId).toBe('r1');
    expect(rag.data.filteredOutByComparability).toBe(1);
  });

  it('valida rotas de pesquisa imobiliária incluindo /api/market/auto-search/status', async () => {
    const provGet = await reqJson('/api/market/providers?orgId=org_1&city=Curitiba&state=PR', {
      token: 'tok_revisor',
    });
    expect(provGet.status).toBe(200);
    expect(Array.isArray(provGet.data.providers)).toBe(true);

    const provPost = await reqJson('/api/market/providers', {
      method: 'POST',
      token: 'tok_revisor',
      body: { orgId: 'org_1', city: 'Curitiba', state: 'PR' },
    });
    expect(provPost.status).toBe(200);
    expect(Array.isArray(provPost.data.providers)).toBe(true);

    const badSearch = await reqJson('/api/market/search', {
      method: 'POST',
      token: 'tok_revisor',
      body: { orgId: 'org_1' },
    });
    expect(badSearch.status).toBe(400);

    const badAuto = await reqJson('/api/market/auto-search', {
      method: 'POST',
      token: 'tok_revisor',
      body: { orgId: 'org_1' },
    });
    expect(badAuto.status).toBe(400);

    const statusBad = await reqJson('/api/market/auto-search/status', {
      method: 'POST',
      token: 'tok_revisor',
      body: { orgId: 'org_1' },
    });
    expect(statusBad.status).toBe(400);

    const statusMissing = await reqJson('/api/market/auto-search/status', {
      method: 'POST',
      token: 'tok_revisor',
      body: { orgId: 'org_1', runId: 'prun_expired_123' },
    });
    expect(statusMissing.status).toBe(404);
    expect(statusMissing.data).toMatchObject({
      code: 'AUTO_SEARCH_RUN_NOT_FOUND',
      status: 'falha_temporaria',
      runId: 'prun_expired_123',
    });
  });

  it('valida integração real das rotas de agentes e orquestração (/api/agents/*)', async () => {
    const cat = await reqJson('/api/agents/catalog', {
      token: 'tok_revisor',
      headers: { 'x-org-id': 'org_1' },
    });
    expect(cat.status).toBe(200);
    expect(cat.data.departments).toHaveLength(8);
    expect(cat.data.provider.geminiFallbackEnabled).toBe(false);

    const plan = await reqJson('/api/agents/plan', {
      method: 'POST',
      token: 'tok_revisor',
      body: {
        orgId: 'org_1',
        prompt: 'Realize uma avaliação completa deste imóvel.',
        propertyId: 'prop_1',
        propertyTitle: 'Apto Teste',
      },
    });
    expect(plan.status).toBe(200);
    expect(plan.data.workflowType).toBe('full_valuation');
    expect(Array.isArray(plan.data.tasks)).toBe(true);
    expect(plan.data.tasks.length).toBe(11);

    const execOk = await reqJson('/api/agents/execute-task', {
      method: 'POST',
      token: 'tok_revisor',
      body: {
        orgId: 'org_1',
        task: {
          taskId: 't_calc',
          agentId: 'valuation_engineering_lead',
          title: 'Calcular valor',
          description: 'Homogeneização por fatores',
          toolsPlanned: ['calculateValuation'],
          input: {},
        },
        agent: {
          id: 'valuation_engineering_lead',
          name: 'Líder Avaliação',
          roleTitle: 'Líder D02',
          status: 'hired',
          authorizedTools: ['calculateValuation'],
        },
        context: {
          property: {
            id: 'prop_1',
            code: 'IMV-01',
            title: 'Apto Teste',
            category: 'urbano',
            propertyType: 'Apartamento',
            city: 'Porto Alegre',
            state: 'RS',
            privateArea: 100,
          },
          samples: [
            { id: 's1', code: 'A1', totalPrice: 800000, area: 100, unitPrice: 8000, source: 'Portal', excluded: false },
            { id: 's2', code: 'A2', totalPrice: 820000, area: 100, unitPrice: 8200, source: 'Portal', excluded: false },
            { id: 's3', code: 'A3', totalPrice: 780000, area: 100, unitPrice: 7800, source: 'Portal', excluded: false },
          ],
        },
      },
    });
    expect(execOk.status).toBe(200);
    expect(execOk.data.ok).toBe(true);
    expect(execOk.data.toolsUsed).toEqual(['calculateValuation']);

    const execDenied = await reqJson('/api/agents/execute-task', {
      method: 'POST',
      token: 'tok_revisor',
      body: {
        orgId: 'org_1',
        task: {
          taskId: 't_denied',
          agentId: 'property_market_researcher',
          title: 'Tentativa não autorizada',
          toolsPlanned: ['calculateValuation'],
          input: {},
        },
        agent: {
          id: 'property_market_researcher',
          name: 'Pesquisador',
          roleTitle: 'Pesquisador D01',
          status: 'hired',
          authorizedTools: ['searchMarketEvidence'],
        },
      },
    });
    expect(execDenied.status).toBe(200);
    expect(execDenied.data.ok).toBe(false);
    expect(execDenied.data.error?.code).toBe('UNAUTHORIZED_AGENT_OR_TOOL');

    const chat = await reqJson('/api/agents/chat', {
      method: 'POST',
      token: 'tok_revisor',
      body: {
        orgId: 'org_1',
        message: 'Realize uma avaliação completa deste imóvel.',
        propertyTitle: 'Apto Teste',
      },
    });
    expect(chat.status).toBe(200);
    expect(chat.data.suggestedWorkflowType).toBe('full_valuation');
    expect(typeof chat.data.reply).toBe('string');
  });
});
