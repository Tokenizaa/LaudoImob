/**
 * Fábrica centralizada de dados de demonstração (fixtures) do Laudo Fácil V2.
 *
 * Única fonte da verdade para dados fictícios usados:
 *  - pelo botão global "Carregar dados [DEMO]" do Dashboard;
 *  - pelos botoes "Preencher com dados de teste" de cada etapa do onboarding de criação de trabalho.
 *
 * Regras obrigatórias:
 *  - Todo registro e' marcado com isDemo: true e codigo/titulo com o prefixo "[DEMO]".
 *  - Nunca cria cadastro real de cliente, imóvel ou documento oficial.
 *  - Nao simula upload de arquivo real, assinatura, ART/RRT nem laudo tecnico emitido.
 *  - Nao dispara tarefas de agentes, notificacoes externas ou integrocoes de producao.
 *  - Os dados pertencem a um unico cenario ficticio, coerente entre si.
 *  - As imagens sao selecionadas do catalogo persistido (IMAGE_CATALOG), nunca geradas
 *    durante o preenchimento demo.
 */

import type {
  CalculationRecord,
  Client,
  InspectionFinding,
  Organization,
  Property,
  TechnicalJob,
  TechnicalReport,
  PropertyDocument,
  PropertyEvidence,
  MarketSample,
  PropertyDocumentCategory,
  EvidenceKind,
  StatementNature,
  StorageBackend,
  JobModality,
  ValuationMethod,
} from '../types/domain';
import type { OnboardingAttachedDocSummary } from '../lib/onboarding';
import { IMAGE_CATALOG } from './imageCatalog.ts';

export const DEMO_PREFIX = '[DEMO]';
export const DEMO_DATA_ORIGIN = 'demo_seed';
export const DEMO_DOCUMENT_BANNER =
  'DOCUMENTO DE DEMONSTRAÇÃO — DADOS FICTÍCIOS — SEM VALIDADE OFICIAL.';
export const DEMO_NOTE = 'Registro fictício de demonstração. Não é um dado real.';
export const DEMO_ORG_NOTE = 'Cenario ficticio usado apenas para testar fluxos da plataforma.';

export type DemoScenarioType = 'urbano' | 'comercial' | 'rural';

/** Identificadores determinísticos (por organizacao) para tornarmos a operacao idempotente. */
export const DEMO_IDS = {
  organization: 'demo_org_01',
  client: 'demo_cli_01',
  clientPJ: 'demo_cli_pj_01',
  property: 'demo_prop_01',
  commercialProperty: 'demo_prop_com_01',
  job: 'demo_job_01',
  inspectionJob: 'demo_job_vist_01',
  calculation: 'demo_calc_01',
  finding01: 'demo_find_01',
  report: 'demo_rep_01',
  documentMatricula: 'demo_doc_matricula_01',
  documentIptu: 'demo_doc_iptu_01',
  documentEscritura: 'demo_doc_escritura_01',
  documentPlanta: 'demo_doc_planta_01',
  documentHabiteSe: 'demo_doc_habitese_01',
  evidenceFachada: 'demo_ev_fachada_01',
  evidenceInterna: 'demo_ev_interna_01',
  sample01: 'demo_smp_01',
  sample02: 'demo_smp_02',
  sample03: 'demo_smp_03',
  sample04: 'demo_smp_04',
  sample05: 'demo_smp_05',
  sample06: 'demo_smp_06',
} as const;

export interface DemoTechnicalResponsible {
  displayName: string;
  email: string;
  registrationNumber: string;
  formation: string;
  artRrtPlaceholder: string;
  note: string;
}

export interface DemoUserPreview {
  uid: string;
  displayName: string;
  email: string;
}

export interface DemoScenario {
  origin: string;
  bannerText: string;
  organization: Organization;
  technicalResponsible: DemoTechnicalResponsible;
  demoUser: DemoUserPreview;
  ownerName: string;
  client: Client;
  clientPJ: Client;
  property: Property;
  commercialProperty: Property;
  job: TechnicalJob;
  inspectionJob: TechnicalJob;
  calculation: CalculationRecord;
  findings: InspectionFinding[];
  documents: PropertyDocument[];
  evidence: PropertyEvidence[];
  samples: MarketSample[];
  scenarioType: DemoScenarioType;
  imageIds: string[];
}

export function isDemoMarked(item: {
  isDemo?: boolean;
  name?: string;
  title?: string;
  code?: string;
  notes?: string;
  sourceOrigin?: string;
  origin?: string;
}): boolean {
  if (item.isDemo === true) return true;
  if (item.sourceOrigin === DEMO_DATA_ORIGIN || item.origin === DEMO_DATA_ORIGIN) return true;
  const fields = [item.name, item.title, item.code, item.notes];
  return fields.some((f) => {
    if (!f) return false;
    const upper = f.toUpperCase();
    return upper.includes(DEMO_PREFIX) || f.includes(DEMO_DATA_ORIGIN);
  });
}

/** Resultado da operacao global de carga de dados de demonstracao. */
export interface DemoSeedResult {
  created: {
    clients: number;
    properties: number;
    jobs: number;
    documents: number;
    evidence: number;
    samples: number;
    auditLogs: number;
  };
  existing: {
    clients: number;
    properties: number;
    jobs: number;
    documents: number;
    evidence: number;
    samples: number;
  };
  failures: string[];
  warnings: string[];
}

export const emptySeedResult = (): DemoSeedResult => ({
  created: { clients: 0, properties: 0, jobs: 0, documents: 0, evidence: 0, samples: 0, auditLogs: 0 },
  existing: { clients: 0, properties: 0, jobs: 0, documents: 0, evidence: 0, samples: 0 },
  failures: [],
  warnings: [],
});

/** Resultado da operacao de remocao de dados de demonstracao. */
export interface DemoClearResult {
  removed: {
    clients: number;
    properties: number;
    jobs: number;
    documents: number;
    evidence: number;
    samples: number;
    auditLogs: number;
    historyEvents: number;
  };
  failures: string[];
}

const nowIso = (): string => new Date().toISOString();
const refDateIso = (): string => new Date().toISOString().slice(0, 10);
const plusDaysIso = (days: number): string =>
  new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

/** Seleciona imagens do catalogo coerentes com o tipo de imóvel e categoria. */
function selectCatalogImages(scenarioType: DemoScenarioType): string[] {
  const byCat = (cat: string, sub: string | null = null) =>
    IMAGE_CATALOG.filter(
      (i) => i.category === cat && (sub === null || i.subcategory === sub),
    );

  if (scenarioType === 'comercial') {
    return [
      // Fachada comercial, sala comercial, loja, corredor, elevador, placa de identificação
      ...byCat('A', 'fachadas_comerciais').slice(0, 2).map((i) => i.id),
      ...byCat('B', 'lojas').slice(0, 1).map((i) => i.id),
      ...byCat('B', 'escritorios').slice(0, 1).map((i) => i.id),
      ...byCat('B', 'corredores').slice(0, 1).map((i) => i.id),
      ...byCat('E', 'fotografias_gerais').slice(0, 1).map((i) => i.id),
      ...byCat('E', 'identificacao_ambientes').slice(0, 1).map((i) => i.id),
    ];
  }

  if (scenarioType === 'rural') {
    return [
      // Fazenda, terreno rural, galpão, cerca, poço, área externa rural
      ...byCat('A', 'terrenos_rurais').slice(0, 1).map((i) => i.id),
      ...byCat('A', 'areas_externas').slice(0, 1).map((i) => i.id),
      ...byCat('C', 'estruturas_rurais').slice(0, 1).map((i) => i.id),
      ...byCat('C', 'instalacoes').slice(0, 1).map((i) => i.id),
      ...byCat('E', 'fotografias_gerais').slice(0, 1).map((i) => i.id),
      ...byCat('E', 'condicoes_conservacao').slice(0, 1).map((i) => i.id),
    ];
  }

  // urbano (default): apartamento, sala, cozinha, quarto, banheiro, fachada residencial
  return [
    ...byCat('A', 'apartamentos').slice(0, 1).map((i) => i.id),
    ...byCat('A', 'fachadas_residenciais').slice(0, 1).map((i) => i.id),
    ...byCat('B', 'salas').slice(0, 1).map((i) => i.id),
    ...byCat('B', 'cozinhas').slice(0, 1).map((i) => i.id),
    ...byCat('B', 'quartos').slice(0, 1).map((i) => i.id),
    ...byCat('B', 'banheiros').slice(0, 1).map((i) => i.id),
    ...byCat('E', 'fotografias_gerais').slice(0, 1).map((i) => i.id),
    ...byCat('E', 'identificacao_ambientes').slice(0, 1).map((i) => i.id),
  ];
}

/**
 * Constrói um cenario de demonstracao para o tipo especificado.
 * Quando nao especificado, usa 'urbano' (compatibilidade com versões anteriores).
 */
function buildSharedDemoExtras(
  orgId: string,
  createdBy: string,
  now: string,
  refDate: string,
  dueDate: string,
  clientId: string,
  propertyId: string,
): {
  origin: string;
  bannerText: string;
  organization: Organization;
  technicalResponsible: DemoTechnicalResponsible;
  demoUser: DemoUserPreview;
  ownerName: string;
  clientPJ: Client;
  commercialProperty: Property;
  inspectionJob: TechnicalJob;
  calculation: CalculationRecord;
  findings: InspectionFinding[];
} {
  const technicalResponsible: DemoTechnicalResponsible = {
    displayName: `${DEMO_PREFIX} Eng. Carlos Henrique Mendes`,
    email: 'carlos.mendes@example.invalid',
    registrationNumber: 'DEMO-CREA-SP 000000-D',
    formation: 'Engenharia Civil — Avaliações e Perícias (fictício)',
    artRrtPlaceholder: 'DEMO-ART-0000000',
    note: `${DEMO_NOTE} Registro profissional ilustrativo sem vínculo com o CREA/CAU.`,
  };

  const demoUser: DemoUserPreview = {
    uid: createdBy,
    displayName: technicalResponsible.displayName,
    email: 'usuario.demo@example.invalid',
  };

  const organization: Organization = {
    id: orgId || DEMO_IDS.organization,
    name: `${DEMO_PREFIX} Mendes Engenharia e Avaliações Ltda.`,
    cnpj: '00.000.000/0000-00',
    city: 'São Paulo',
    state: 'SP',
    address: 'Av. Fictícia das Engenharias, 1000, sala 42, Jardim Paulista',
    phone: '(00) 0000-0000',
    email: 'escritorio.demo@example.invalid',
    technicalResponsible: technicalResponsible.displayName,
    professionalRegistration: technicalResponsible.registrationNumber,
    ownerUid: createdBy,
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  };

  const ownerName = `${DEMO_PREFIX} João Ferreira de Souza`;

  const clientPJ: Client = {
    id: DEMO_IDS.clientPJ,
    type: 'PJ',
    name: `${DEMO_PREFIX} Horizonte Comercial Participações Ltda.`,
    document: '00.000.000/0000-00',
    email: 'contato.pj@example.invalid',
    phone: '(00) 0000-0000',
    address: 'Av. Fictícia Central, 500, conjunto 120, Centro',
    city: 'São Paulo',
    state: 'SP',
    notes: `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}. Cliente PJ fictício para testes.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const commercialProperty: Property = {
    id: DEMO_IDS.commercialProperty,
    code: 'DEMO-C01',
    title: `${DEMO_PREFIX} Sala Comercial — Centro (120 m²)`,
    category: 'urbano',
    propertyType: 'Sala comercial',
    purpose: 'Avaliação de locação comercial',
    requesterName: clientPJ.name,
    ownerName,
    address: 'Av. Fictícia Central, 500, conjunto 120',
    neighborhood: 'Centro',
    city: 'São Paulo',
    state: 'SP',
    zipCode: '01001-000',
    matricula: `${DEMO_PREFIX} Matrícula Fictícia 789.012/SP`,
    landArea: 0,
    builtArea: 148,
    privateArea: 120,
    usefulArea: 112,
    clientId: clientPJ.id,
    notes: `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}. Imóvel comercial fictício.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const inspectionJob: TechnicalJob = {
    id: DEMO_IDS.inspectionJob,
    code: 'DEMO-VT-01',
    title: `${DEMO_PREFIX} Vistoria Técnica Predial — Apartamento Jardim Paulista`,
    modality: 'vistoria_tecnica' as JobModality,
    status: 'planejamento',
    clientId,
    propertyId,
    purpose: 'Vistoria / Diagnóstico técnico (Demonstração)',
    objective:
      'Registro ilustrativo de constatações visuais e estado de conservação dos ambientes internos.',
    referenceDate: refDate,
    dueDate,
    notes: `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}. Trabalho de vistoria fictício.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const calculation: CalculationRecord = {
    id: DEMO_IDS.calculation,
    versionNumber: 1,
    method: 'comparativo_direto' as ValuationMethod,
    modelName: `${DEMO_PREFIX} Homogeneização por fatores (ilustrativo)`,
    summary: `${DEMO_DOCUMENT_BANNER} Cálculo meramente demonstrativo.`,
    estimatedValue: 924_000,
    estimatedUnitValue: 11_550,
    minInterval80: 877_800,
    maxInterval80: 970_200,
    framingGrade: 'II (ilustrativo)',
    precisionGrade: 'II (ilustrativo)',
    warnings: [DEMO_DOCUMENT_BANNER],
    createdBy,
    createdAt: now,
  };

  const findings: InspectionFinding[] = [
    {
      id: DEMO_IDS.finding01,
      number: 1,
      room: 'Sala de estar',
      element: 'Parede interna',
      category: 'Conservação',
      severity: 'baixa',
      statementType: 'constatacao',
      description: `${DEMO_PREFIX} Microfissura superficial ilustrativa em acabamento de pintura látex.`,
      recommendation: 'Acompanhamento visual em manutenção periódica.',
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    origin: DEMO_DATA_ORIGIN,
    bannerText: DEMO_DOCUMENT_BANNER,
    organization,
    technicalResponsible,
    demoUser,
    ownerName,
    clientPJ,
    commercialProperty,
    inspectionJob,
    calculation,
    findings,
  };
}

export function buildDemoScenario(
  orgId: string,
  createdBy: string,
  scenarioType: DemoScenarioType = 'urbano',
): DemoScenario {
  const now = nowIso();
  const refDate = refDateIso();
  const dueDate = plusDaysIso(30);
  const imageIds = selectCatalogImages(scenarioType);

  if (scenarioType === 'comercial') {
    return buildCommercialScenario(orgId, createdBy, now, refDate, dueDate, imageIds);
  }
  if (scenarioType === 'rural') {
    return buildRuralScenario(orgId, createdBy, now, refDate, dueDate, imageIds);
  }
  return buildUrbanoScenario(orgId, createdBy, now, refDate, dueDate, imageIds);
}

/* ------------------------------------------------------------------ */
/* Cenario urbano (default, compatível com versões anteriores)        */
/* ------------------------------------------------------------------ */
function buildUrbanoScenario(
  orgId: string,
  createdBy: string,
  now: string,
  refDate: string,
  dueDate: string,
  imageIds: string[],
): DemoScenario {
  const extras = buildSharedDemoExtras(
    orgId,
    createdBy,
    now,
    refDate,
    dueDate,
    DEMO_IDS.client,
    DEMO_IDS.property,
  );

  const client: Client = {
    id: DEMO_IDS.client,
    type: 'PF',
    name: `${DEMO_PREFIX} Maria Almeida Campos`,
    document: '000.000.000-00',
    email: 'maria.campos@example.invalid',
    phone: '(00) 00000-0000',
    address: 'Rua Fictícia das Flores, 123, apto 82, Jardim Paulista',
    city: 'São Paulo',
    state: 'SP',
    notes: `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}. Contratante fictício usado apenas em cenários de teste.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const property: Property = {
    id: DEMO_IDS.property,
    code: 'DEMO-U01',
    title: `${DEMO_PREFIX} Apartamento Residencial — Jardim Paulista (80 m²)`,
    category: 'urbano',
    propertyType: 'Apartamento',
    purpose: 'Garantia / Alienação fiduciária',
    requesterName: client.name,
    ownerName: extras.ownerName,
    address: 'Alameda Exemplo, 420, apto 82',
    street: 'Alameda Exemplo',
    streetNumber: '420',
    complement: 'Apto 82',
    neighborhood: 'Jardim Paulista',
    city: 'São Paulo',
    state: 'SP',
    zipCode: '01426-000',
    latitude: -23.5642,
    longitude: -46.6548,
    geocodeSource: 'demo',
    geocodePrecision: 'manual',
    matricula: `${DEMO_PREFIX} Matrícula Fictícia 123.456/SP`,
    cartorio: `${DEMO_PREFIX} 2º Oficial de Registro de Imóveis (fictício)`,
    inscricaoImobiliaria: `${DEMO_PREFIX} 00.000.000-0`,
    landArea: 0,
    builtArea: 142,
    privateArea: 80,
    usefulArea: 75,
    bedrooms: 2,
    bathrooms: 2,
    parkingSpaces: 2,
    floors: 12,
    constructiveStandard: 'Médio',
    conservationState: 'Bom (C)',
    apparentAge: 10,
    topography: 'Plano',
    infrastructure: 'Pavimentação, rede de água, esgoto, energia elétrica e fibra óptica.',
    surroundings: 'Bairro consolidado com comércio, serviços e transporte coletivo.',
    regionCharacteristics: 'Zona residencial nobre, proximidade com avenidas e metrô.',
    clientId: client.id,
    notes: `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}. Imóvel fictício usado apenas em cenários de teste.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const job: TechnicalJob = {
    id: DEMO_IDS.job,
    code: 'DEMO-AV-01',
    title: `${DEMO_PREFIX} Avaliação de Mercado — Apartamento Jardim Paulista`,
    modality: 'avaliacao_urbana' as JobModality,
    status: 'planejamento',
    clientId: client.id,
    propertyId: property.id,
    purpose: 'Garantia / Alienação fiduciária (Demonstração)',
    objective:
      'Determinação do valor de mercado do imóvel na data de referência, com base no método comparativo direto de dados de mercado.',
    referenceDate: refDate,
    dueDate,
    valuationMethod: 'comparativo_direto',
    notes: `${DEMO_NOTE} Trabalho fictício criado apenas para testar o onboarding e os fluxos da plataforma.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const documents: PropertyDocument[] = [
    {
      id: DEMO_IDS.documentMatricula,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Certidão de matrícula do imóvel`,
      category: 'matricula_registro' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'matricula-exemplo-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de documento. Não é um documento oficial.`,
      sourceOrigin: DEMO_DATA_ORIGIN,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentIptu,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — IPTU exercício de referência`,
      category: 'documento_municipal' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'iptu-exemplo-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de documento. Não é um documento oficial.`,
      sourceOrigin: DEMO_DATA_ORIGIN,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentEscritura,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Escritura pública de compra e venda`,
      category: 'escritura' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'escritura-exemplo-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de documento. Não é um documento oficial.`,
      sourceOrigin: DEMO_DATA_ORIGIN,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentPlanta,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Planta do apartamento (ilustrativa)`,
      category: 'planta' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'planta-exemplo-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de planta. Não é um documento oficial.`,
      sourceOrigin: DEMO_DATA_ORIGIN,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentHabiteSe,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Habite-se (municipal, ilustrativo)`,
      category: 'habite_se' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'habite-se-exemplo-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de documento. Não é um documento oficial.`,
      sourceOrigin: DEMO_DATA_ORIGIN,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const evidence: PropertyEvidence[] = [
    {
      id: DEMO_IDS.evidenceFachada,
      propertyId: property.id,
      title: `${DEMO_PREFIX} Fotografia da fachada externa (ilustrativa)`,
      kind: 'fotografia' as EvidenceKind,
      description: 'Registro ilustrativo da fachada do edifício. Não constitui prova técnica.',
      origin: DEMO_DATA_ORIGIN,
      statementNature: 'observacao_direta' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'fachada-exemplo-demo.jpg',
      mimeType: 'image/jpeg',
      isDemo: true,
      createdBy,
      createdAt: now,
    },
    {
      id: DEMO_IDS.evidenceInterna,
      propertyId: property.id,
      title: `${DEMO_PREFIX} Fotografia do ambiente interno (ilustrativa)`,
      kind: 'fotografia' as EvidenceKind,
      description: 'Registro ilustrativo do ambiente interno do apartamento.',
      origin: DEMO_DATA_ORIGIN,
      statementNature: 'observacao_direta' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'interna-exemplo-demo.jpg',
      mimeType: 'image/jpeg',
      isDemo: true,
      createdBy,
      createdAt: now,
    },
  ];

  const samples: MarketSample[] = [
    {
      id: DEMO_IDS.sample01,
      code: 'DEMO-AM-01',
      source: `${DEMO_PREFIX} Portal Imobiliário A`,
      collectionDate: refDate,
      address: 'Alameda Exemplo, 300, São Paulo/SP',
      latitude: -23.562,
      longitude: -46.658,
      transactionType: 'oferta',
      totalPrice: 1_290_000,
      area: 112,
      unitPrice: 11518,
      standard: 'Médio',
      conservation: 'Bom',
      locationIndex: 1.0,
      ageYears: 12,
      bedrooms: 2,
      bathrooms: 2,
      parkingSpaces: 1,
      distanceKm: 0.4,
      notes: `${DEMO_NOTE} Amostra ilustrativa de mercado.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.sample02,
      code: 'DEMO-AM-02',
      source: `${DEMO_PREFIX} Cartório / Registro (ref.)`,
      collectionDate: refDate,
      address: 'Rua Fictícia das Flores, 80, São Paulo/SP',
      latitude: -23.565,
      longitude: -46.653,
      transactionType: 'transacao',
      totalPrice: 1_380_000,
      area: 124,
      unitPrice: 11129,
      standard: 'Médio',
      conservation: 'Bom (C)',
      locationIndex: 1.05,
      ageYears: 10,
      bedrooms: 3,
      bathrooms: 2,
      parkingSpaces: 2,
      distanceKm: 0.6,
      notes: `${DEMO_NOTE} Amostra ilustrativa de mercado.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.sample03,
      code: 'DEMO-AM-03',
      source: `${DEMO_PREFIX} Imobiliária Local B`,
      collectionDate: refDate,
      address: 'Avenida Fictícia Paulista, 1500, São Paulo/SP',
      latitude: -23.561,
      longitude: -46.656,
      transactionType: 'oferta',
      totalPrice: 1_180_000,
      area: 102,
      unitPrice: 11569,
      standard: 'Normal',
      conservation: 'Bom',
      locationIndex: 0.98,
      ageYears: 14,
      bedrooms: 2,
      bathrooms: 1,
      parkingSpaces: 1,
      distanceKm: 1.1,
      notes: `${DEMO_NOTE} Amostra ilustrativa de mercado.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.sample04,
      code: 'DEMO-AM-04',
      source: `${DEMO_PREFIX} Portal Imobiliário C`,
      collectionDate: refDate,
      address: 'Rua Exemplo das Rosas, 210, São Paulo/SP',
      latitude: -23.568,
      longitude: -46.651,
      transactionType: 'oferta',
      totalPrice: 1_520_000,
      area: 132,
      unitPrice: 11515,
      standard: 'Alto',
      conservation: 'Bom (C)',
      locationIndex: 1.08,
      ageYears: 8,
      bedrooms: 3,
      bathrooms: 3,
      parkingSpaces: 2,
      distanceKm: 0.9,
      notes: `${DEMO_NOTE} Amostra ilustrativa de mercado.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.sample05,
      code: 'DEMO-AM-05',
      source: `${DEMO_PREFIX} Imobiliária Local D`,
      collectionDate: refDate,
      address: 'Alameda Exemplo, 560, São Paulo/SP',
      latitude: -23.563,
      longitude: -46.655,
      transactionType: 'oferta',
      totalPrice: 1_345_000,
      area: 116,
      unitPrice: 11595,
      standard: 'Médio',
      conservation: 'Bom (C)',
      locationIndex: 1.02,
      ageYears: 11,
      bedrooms: 2,
      bathrooms: 2,
      parkingSpaces: 1,
      distanceKm: 0.5,
      notes: `${DEMO_NOTE} Amostra ilustrativa de mercado.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.sample06,
      code: 'DEMO-AM-06',
      source: `${DEMO_PREFIX} Transação informada E`,
      collectionDate: refDate,
      address: 'Rua Fictícia das Flores, 310, São Paulo/SP',
      latitude: -23.566,
      longitude: -46.652,
      transactionType: 'transacao',
      totalPrice: 1_410_000,
      area: 120,
      unitPrice: 11750,
      standard: 'Médio',
      conservation: 'Bom (C)',
      locationIndex: 1.03,
      ageYears: 9,
      bedrooms: 2,
      bathrooms: 2,
      parkingSpaces: 2,
      distanceKm: 0.7,
      notes: `${DEMO_NOTE} Amostra ilustrativa de mercado.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    ...extras,
    client,
    property,
    job,
    documents,
    evidence,
    samples,
    scenarioType: 'urbano',
    imageIds,
  };
}

/* ------------------------------------------------------------------ */
/* Cenario comercial                                                  */
/* ------------------------------------------------------------------ */
function buildCommercialScenario(
  orgId: string,
  createdBy: string,
  now: string,
  refDate: string,
  dueDate: string,
  imageIds: string[],
): DemoScenario {
  const client: Client = {
    id: DEMO_IDS.client,
    type: 'PJ',
    name: `${DEMO_PREFIX} Comércio Exemplo Ltda`,
    document: '11.222.333/0001-44',
    email: 'contato@comercioexemplo.demo.local',
    phone: '(11) 3000-4321',
    address: 'Av. Fictícia das Nações, 1500, loja 12, Centro',
    city: 'São Paulo',
    state: 'SP',
    notes: `${DEMO_NOTE} Contratante fictício (PJ) usado apenas em cenários de teste.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const property: Property = {
    id: DEMO_IDS.property,
    code: 'DEMO-C01',
    title: `${DEMO_PREFIX} Loja Comercial — Centro (120 m²)`,
    category: 'urbano',
    propertyType: 'Loja',
    purpose: 'Locação Comercial',
    requesterName: client.name,
    address: 'Av. Fictícia das Nações, 1500, loja 12',
    street: 'Av. Fictícia das Nações',
    streetNumber: '1500',
    complement: 'Loja 12',
    neighborhood: 'Centro',
    city: 'São Paulo',
    state: 'SP',
    zipCode: '01001-000',
    latitude: -23.5505,
    longitude: -46.6333,
    geocodeSource: 'demo',
    geocodePrecision: 'manual',
    matricula: `${DEMO_PREFIX} 789.012/SP`,
    cartorio: `${DEMO_PREFIX} 1º Ofício de Registro de Imóveis`,
    inscricaoImobiliaria: `${DEMO_PREFIX} 98.765.432-1`,
    landArea: 0,
    builtArea: 150,
    privateArea: 120,
    usefulArea: 110,
    bedrooms: 0,
    bathrooms: 2,
    parkingSpaces: 0,
    floors: 1,
    constructiveStandard: 'Padrão Comercial',
    conservationState: 'Bom (B)',
    apparentAge: 15,
    topography: 'Plano',
    infrastructure: 'Pavimentação, água, esgoto, energia elétrica, fibra óptica e ar-condicionado central.',
    surroundings: 'Região comercial com grande fluxo de pedestres e transporte público.',
    regionCharacteristics: 'Polo comercial central, proximidade de bancos, correios e shopping.',
    clientId: client.id,
    notes: `${DEMO_NOTE} Imóvel fictício comercial usado apenas em cenários de teste.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const job: TechnicalJob = {
    id: DEMO_IDS.job,
    code: 'DEMO-CV-01',
    title: `${DEMO_PREFIX} Avaliação de Locação Comercial — Loja Centro`,
    modality: 'avaliacao_urbana' as JobModality,
    status: 'planejamento',
    clientId: client.id,
    propertyId: property.id,
    purpose: 'Locação Comercial (Demonstração)',
    objective:
      'Determinação do valor de locação mensal do imóvel comercial com base no método comparativo direto de locações similares na região.',
    referenceDate: refDate,
    dueDate,
    valuationMethod: 'comparativo_direto',
    notes: `${DEMO_NOTE} Trabalho fictício de locação comercial criado apenas para testar o onboarding.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const documents: PropertyDocument[] = [
    {
      id: DEMO_IDS.documentMatricula,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Certidão de matrícula do imóvel comercial`,
      category: 'matricula_registro' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'matricula-comercial-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de documento comercial. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentIptu,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — IPTU comercial exercício de referência`,
      category: 'documento_municipal' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'iptu-comercial-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de IPTU comercial. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentEscritura,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Contrato de locação comercial`,
      category: 'escritura' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'contrato-locacao-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de contrato. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentPlanta,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Planta da loja comercial (ilustrativa)`,
      category: 'planta' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'planta-loja-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de planta comercial. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentHabiteSe,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Alvará de funcionamento (ilustrativo)`,
      category: 'alvara_licenca' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'alvara-funcionamento-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de alvará. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const evidence: PropertyEvidence[] = [
    {
      id: DEMO_IDS.evidenceFachada,
      propertyId: property.id,
      title: `${DEMO_PREFIX} Fotografia da fachada da loja (ilustrativa)`,
      kind: 'fotografia' as EvidenceKind,
      description: 'Registro ilustrativo da fachada do estabelecimento comercial.',
      statementNature: 'observacao_direta' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'fachada-loja-demo.jpg',
      mimeType: 'image/jpeg',
      isDemo: true,
      createdBy,
      createdAt: now,
    },
    {
      id: DEMO_IDS.evidenceInterna,
      propertyId: property.id,
      title: `${DEMO_PREFIX} Fotografia do salão comercial (ilustrativa)`,
      kind: 'fotografia' as EvidenceKind,
      description: 'Registro ilustrativo do ambiente interno da loja.',
      statementNature: 'observacao_direta' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'salao-comercial-demo.jpg',
      mimeType: 'image/jpeg',
      isDemo: true,
      createdBy,
      createdAt: now,
    },
  ];

  const samples: MarketSample[] = [
    {
      id: DEMO_IDS.sample01,
      code: 'DEMO-CM-01',
      source: `${DEMO_PREFIX} Portal Imobiliário Comercial A`,
      collectionDate: refDate,
      address: 'Av. Fictícia das Nações, 1400, São Paulo/SP',
      latitude: -23.551,
      longitude: -46.634,
      transactionType: 'oferta',
      totalPrice: 4_500,
      area: 100,
      unitPrice: 45,
      standard: 'Médio',
      conservation: 'Bom',
      locationIndex: 1.1,
      ageYears: 12,
      bedrooms: 0,
      bathrooms: 1,
      parkingSpaces: 0,
      distanceKm: 0.3,
      notes: `${DEMO_NOTE} Amostra ilustrativa de locação comercial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.sample02,
      code: 'DEMO-CM-02',
      source: `${DEMO_PREFIX} Imobiliária Comercial B`,
      collectionDate: refDate,
      address: 'Rua Fictícia do Comércio, 300, São Paulo/SP',
      latitude: -23.552,
      longitude: -46.635,
      transactionType: 'oferta',
      totalPrice: 5_200,
      area: 120,
      unitPrice: 43,
      standard: 'Bom',
      conservation: 'Bom (C)',
      locationIndex: 1.05,
      ageYears: 10,
      bedrooms: 0,
      bathrooms: 2,
      parkingSpaces: 0,
      distanceKm: 0.5,
      notes: `${DEMO_NOTE} Amostra ilustrativa de locação comercial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.sample03,
      code: 'DEMO-CM-03',
      source: `${DEMO_PREFIX} Anúncio direto C`,
      collectionDate: refDate,
      address: 'Praça Fictícia Central, 50, São Paulo/SP',
      latitude: -23.549,
      longitude: -46.632,
      transactionType: 'oferta',
      totalPrice: 6_000,
      area: 140,
      unitPrice: 43,
      standard: 'Alto',
      conservation: 'Bom (C)',
      locationIndex: 1.2,
      ageYears: 8,
      bedrooms: 0,
      bathrooms: 2,
      parkingSpaces: 0,
      distanceKm: 0.2,
      notes: `${DEMO_NOTE} Amostra ilustrativa de locação comercial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const extras = buildSharedDemoExtras(
    orgId,
    createdBy,
    now,
    refDate,
    dueDate,
    client.id,
    property.id,
  );
  return {
    ...extras,
    client,
    property,
    job,
    documents,
    evidence,
    samples,
    scenarioType: 'comercial',
    imageIds,
  };
}

/* ------------------------------------------------------------------ */
/* Cenario rural                                                      */
/* ------------------------------------------------------------------ */
function buildRuralScenario(
  orgId: string,
  createdBy: string,
  now: string,
  refDate: string,
  dueDate: string,
  imageIds: string[],
): DemoScenario {
  const client: Client = {
    id: DEMO_IDS.client,
    type: 'PF',
    name: `${DEMO_PREFIX} Fazenda Exemplo Agropecuária`,
    document: '111.222.333-44',
    email: 'contato@fazendaexemplo.demo.local',
    phone: '(11) 99000-4321',
    address: 'Estrada Fictícia Rural, km 15, Zona Rural',
    city: 'Sorocaba',
    state: 'SP',
    notes: `${DEMO_NOTE} Contratante fictício rural usado apenas em cenários de teste.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const property: Property = {
    id: DEMO_IDS.property,
    code: 'DEMO-R01',
    title: `${DEMO_PREFIX} Fazenda Rural — Zona Rural de Sorocaba (50 ha)`,
    category: 'rural',
    propertyType: 'Fazenda',
    purpose: 'Garantia Agrícola',
    requesterName: client.name,
    address: 'Estrada Fictícia Rural, km 15',
    street: 'Estrada Fictícia Rural',
    streetNumber: 'km 15',
    complement: 'Sede da fazenda',
    neighborhood: 'Zona Rural',
    city: 'Sorocaba',
    state: 'SP',
    zipCode: '18000-000',
    latitude: -23.5000,
    longitude: -47.4500,
    geocodeSource: 'demo',
    geocodePrecision: 'manual',
    matricula: `${DEMO_PREFIX} 456.789/SP`,
    cartorio: `${DEMO_PREFIX} Ofício Único de Registro de Imóveis`,
    inscricaoImobiliaria: `${DEMO_PREFIX} 54.321.000-0`,
    landArea: 500000,
    builtArea: 450,
    privateArea: 400,
    usefulArea: 380,
    ruralAreaHa: 50,
    bedrooms: 3,
    bathrooms: 2,
    parkingSpaces: 4,
    floors: 2,
    constructiveStandard: 'Simples',
    conservationState: 'Bom (C)',
    apparentAge: 20,
    topography: 'Ondulado',
    infrastructure: 'Poço artesiano, energia elétrica, acesso de terra, cerca em tela.',
    surroundings: 'Área rural com vegetação nativa, pastagem e lavoura.',
    regionCharacteristics: 'Região agrícola, proximidade de rodovia municipal e cooperativa.',
    clientId: client.id,
    notes: `${DEMO_NOTE} Imóvel fictício rural usado apenas em cenários de teste.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const job: TechnicalJob = {
    id: DEMO_IDS.job,
    code: 'DEMO-RA-01',
    title: `${DEMO_PREFIX} Avaliação Rural — Fazenda Sorocaba`,
    modality: 'avaliacao_rural' as JobModality,
    status: 'planejamento',
    clientId: client.id,
    propertyId: property.id,
    purpose: 'Garantia Agrícola (Demonstração)',
    objective:
      'Determinação do valor de mercado da propriedade rural com base na produtividade da área e preços de terras similares na região.',
    referenceDate: refDate,
    dueDate,
    valuationMethod: 'comparativo_direto',
    notes: `${DEMO_NOTE} Trabalho fictício de avaliação rural criado apenas para testar o onboarding.`,
    isDemo: true,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const documents: PropertyDocument[] = [
    {
      id: DEMO_IDS.documentMatricula,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Certidão de matrícula do imóvel rural`,
      category: 'matricula_registro' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'matricula-rural-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de documento rural. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentIptu,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — ITR (Imposto Territorial Rural)`,
      category: 'documento_municipal' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'itr-rural-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de ITR. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentEscritura,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Escritura pública da fazenda`,
      category: 'escritura' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'escritura-fazenda-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de escritura rural. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentPlanta,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Planta da fazenda (ilustrativa)`,
      category: 'planta' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'planta-fazenda-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de planta rural. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.documentHabiteSe,
      propertyId: property.id,
      name: `${DEMO_PREFIX} Exemplo — Licença ambiental rural (ilustrativo)`,
      category: 'documento_ambiental' as PropertyDocumentCategory,
      issueDate: refDate,
      conferenceStatus: 'pendente',
      statementNature: 'informacao_documental' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'licenca-ambiental-demo.pdf',
      mimeType: 'application/pdf',
      notes: `${DEMO_NOTE} Exemplo ilustrativo de licença ambiental. Não é um documento oficial.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const evidence: PropertyEvidence[] = [
    {
      id: DEMO_IDS.evidenceFachada,
      propertyId: property.id,
      title: `${DEMO_PREFIX} Fotografia da sede da fazenda (ilustrativa)`,
      kind: 'fotografia' as EvidenceKind,
      description: 'Registro ilustrativo da área externa da sede rural.',
      statementNature: 'observacao_direta' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'sede-fazenda-demo.jpg',
      mimeType: 'image/jpeg',
      isDemo: true,
      createdBy,
      createdAt: now,
    },
    {
      id: DEMO_IDS.evidenceInterna,
      propertyId: property.id,
      title: `${DEMO_PREFIX} Fotografia da área produtiva (ilustrativa)`,
      kind: 'fotografia' as EvidenceKind,
      description: 'Registro ilustrativo da área de cultivo ou pastagem.',
      statementNature: 'observacao_direta' as StatementNature,
      storageBackend: 'metadata_only' as StorageBackend,
      originalFileName: 'area-produtiva-demo.jpg',
      mimeType: 'image/jpeg',
      isDemo: true,
      createdBy,
      createdAt: now,
    },
  ];

  const samples: MarketSample[] = [
    {
      id: DEMO_IDS.sample01,
      code: 'DEMO-RM-01',
      source: `${DEMO_PREFIX} Portal de Terras Rurais A`,
      collectionDate: refDate,
      address: 'Estrada Fictícia Rural, km 10, Sorocaba/SP',
      latitude: -23.495,
      longitude: -47.455,
      transactionType: 'oferta',
      totalPrice: 750_000,
      area: 500000,
      unitPrice: 1.5,
      standard: 'Simples',
      conservation: 'Bom',
      locationIndex: 0.8,
      ageYears: 15,
      bedrooms: 2,
      bathrooms: 1,
      parkingSpaces: 2,
      distanceKm: 3.0,
      notes: `${DEMO_NOTE} Amostra ilustrativa de propriedade rural.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.sample02,
      code: 'DEMO-RM-02',
      source: `${DEMO_PREFIX} Corretor de Imóveis Rurais B`,
      collectionDate: refDate,
      address: 'Estrada Rural Fictícia, km 20, Sorocaba/SP',
      latitude: -23.505,
      longitude: -47.445,
      transactionType: 'transacao',
      totalPrice: 900_000,
      area: 600000,
      unitPrice: 1.5,
      standard: 'Médio',
      conservation: 'Bom (C)',
      locationIndex: 0.9,
      ageYears: 12,
      bedrooms: 3,
      bathrooms: 2,
      parkingSpaces: 3,
      distanceKm: 5.0,
      notes: `${DEMO_NOTE} Amostra ilustrativa de propriedade rural.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: DEMO_IDS.sample03,
      code: 'DEMO-RM-03',
      source: `${DEMO_PREFIX} Leilão Judicial Rural C`,
      collectionDate: refDate,
      address: 'Estrada Fictícia, km 8, Sorocaba/SP',
      latitude: -23.498,
      longitude: -47.452,
      transactionType: 'oferta',
      totalPrice: 600_000,
      area: 400000,
      unitPrice: 1.5,
      standard: 'Simples',
      conservation: 'Regular',
      locationIndex: 0.7,
      ageYears: 25,
      bedrooms: 1,
      bathrooms: 1,
      parkingSpaces: 1,
      distanceKm: 7.0,
      notes: `${DEMO_NOTE} Amostra ilustrativa de propriedade rural.`,
      isDemo: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const extras = buildSharedDemoExtras(
    orgId,
    createdBy,
    now,
    refDate,
    dueDate,
    client.id,
    property.id,
  );
  return {
    ...extras,
    client,
    property,
    job,
    documents,
    evidence,
    samples,
    scenarioType: 'rural',
    imageIds,
  };
}

export function buildDemoReportDraft(scenario: DemoScenario): TechnicalReport {
  const now = nowIso();
  return {
    id: DEMO_IDS.report,
    title: `${DEMO_PREFIX} Laudo Técnico de Demonstração — ${scenario.property.title}`,
    templateId: 'demo-nbr-14653',
    templateVersion: '1.0',
    normativeEdition: 'ABNT NBR 14653 (ilustrativo)',
    status: 'rascunho',
    activeVersion: 1,
    locked: false,
    responsibleName: scenario.technicalResponsible.displayName,
    responsibleCouncil: scenario.technicalResponsible.registrationNumber,
    artRrtNumber: scenario.technicalResponsible.artRrtPlaceholder,
    executiveSummary: `${DEMO_DOCUMENT_BANNER}\n${DEMO_NOTE} Contratante fictício: ${scenario.client.name}.`,
    conclusions: `${DEMO_DOCUMENT_BANNER}\nEste documento não possui validade técnica, jurídica ou cadastral.`,
    sections: [
      {
        id: 'sec_demo_banner',
        number: '1',
        title: 'Aviso de Demonstração',
        content: `${DEMO_DOCUMENT_BANNER}\nOrigem: ${DEMO_DATA_ORIGIN}. Todos os valores e identificadores são fictícios.`,
        required: true,
      },
      {
        id: 'sec_demo_obj',
        number: '2',
        title: 'Objetivo e Identificação',
        content: `${scenario.job.objective || ''}\nContratante: ${scenario.client.name}\nImóvel: ${scenario.property.title}`,
        required: true,
      },
      {
        id: 'sec_demo_samples',
        number: '3',
        title: 'Amostras de Mercado (Fictícias)',
        content: `Quantidade de amostras ilustrativas: ${scenario.samples.length}.`,
        autoSource: 'samples',
      },
      {
        id: 'sec_demo_calc',
        number: '4',
        title: 'Cálculo Demonstrativo',
        content: scenario.calculation.summary || DEMO_DOCUMENT_BANNER,
        autoSource: 'calculations',
      },
      {
        id: 'sec_demo_findings',
        number: '5',
        title: 'Constatações de Vistoria (Ilustrativas)',
        content: scenario.findings.map((f) => f.description).join('\n'),
        autoSource: 'findings',
      },
      {
        id: 'sec_demo_photos',
        number: '6',
        title: 'Registro Fotográfico Ilustrativo',
        content: `${DEMO_DOCUMENT_BANNER} Imagens meramente ilustrativas do catálogo interno.`,
        autoSource: 'photos',
        required: true,
      },
    ],
    createdBy: scenario.demoUser.uid,
    createdAt: now,
    updatedAt: now,
  };
}

export function getFirstAccessOnboardingDemoData(scenario: DemoScenario) {
  const previewDocs: OnboardingAttachedDocSummary[] = scenario.documents.slice(0, 3).map((d) => ({
    id: d.id,
    name: d.name,
    category: d.category,
    scope: 'imovel',
    sourceOrigin: DEMO_DATA_ORIGIN,
    storageBackend: 'metadata_only',
    isDemo: true,
  }));

  return {
    step1OrgForm: {
      name: scenario.organization.name,
      cnpj: scenario.organization.cnpj || '00.000.000/0000-00',
      city: scenario.organization.city || 'São Paulo',
      state: scenario.organization.state || 'SP',
      address: scenario.organization.address || '',
      phone: scenario.organization.phone || '(00) 0000-0000',
      email: scenario.organization.email || 'escritorio.demo@example.invalid',
      technicalResponsible: scenario.technicalResponsible.displayName,
      professionalRegistration: scenario.technicalResponsible.registrationNumber,
    },
    step2ResponsiblePreview: {
      displayName: scenario.technicalResponsible.displayName,
      registrationNumber: scenario.technicalResponsible.registrationNumber,
      formation: scenario.technicalResponsible.formation,
      email: scenario.technicalResponsible.email,
      note: scenario.technicalResponsible.note,
    },
    step3ClientFormPF: {
      type: 'PF' as const,
      name: scenario.client.name,
      document: scenario.client.document || '000.000.000-00',
      email: scenario.client.email || 'maria.campos@example.invalid',
      phone: scenario.client.phone || '(00) 00000-0000',
      address: scenario.client.address || '',
      notes: scenario.client.notes || `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}.`,
    },
    step3ClientFormPJ: {
      type: 'PJ' as const,
      name: scenario.clientPJ.name,
      document: scenario.clientPJ.document || '00.000.000/0000-00',
      email: scenario.clientPJ.email || 'contato.pj@example.invalid',
      phone: scenario.clientPJ.phone || '(00) 0000-0000',
      address: scenario.clientPJ.address || '',
      notes: scenario.clientPJ.notes || `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}.`,
    },
    step4PropertyForm: {
      category: scenario.property.category,
      propertyType: scenario.property.propertyType,
      title: scenario.property.title,
      purpose: scenario.property.purpose || 'Avaliação de valor de mercado',
      ownerName: scenario.ownerName,
      address: scenario.property.address || '',
      city: scenario.property.city,
      state: scenario.property.state,
      zipCode: scenario.property.zipCode || '',
      landArea: String(scenario.property.landArea ?? 0),
      builtArea: String(scenario.property.builtArea ?? 0),
      usefulArea: String(scenario.property.usefulArea ?? 0),
      matricula: scenario.property.matricula || '',
      notes: scenario.property.notes || `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}.`,
    },
    step5JobFormValuation: {
      family: 'avaliacao' as const,
      modality: scenario.job.modality,
      title: scenario.job.title,
      purpose: scenario.job.purpose || 'Determinação do valor de mercado',
      objective: scenario.job.objective || '',
      valuationMethod: (scenario.job.valuationMethod || 'comparativo_direto') as ValuationMethod,
      notes: scenario.job.notes || `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}.`,
    },
    step5JobFormInspection: {
      family: 'vistoria' as const,
      modality: scenario.inspectionJob.modality,
      title: scenario.inspectionJob.title,
      purpose: scenario.inspectionJob.purpose || 'Vistoria técnica',
      objective: scenario.inspectionJob.objective || '',
      valuationMethod: 'comparativo_direto' as ValuationMethod,
      notes: scenario.inspectionJob.notes || `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}.`,
    },
    step6DocumentForm: {
      scope: 'imovel' as const,
      category: 'matricula_registro' as PropertyDocumentCategory,
      label: `${DEMO_PREFIX} Certidão de matrícula ilustrativa`,
      previewDocs,
    },
    step7ReviewSummary: {
      note: `${DEMO_NOTE} Origem: ${DEMO_DATA_ORIGIN}. Este resumo contém apenas dados fictícios para validação do fluxo.`,
    },
  };
}
