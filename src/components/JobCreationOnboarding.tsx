/**
 * Onboarding unico de criacao de um novo trabalho tecnico (Laudo Fácil V2).
 *
 * Unico fluxo de criacao de trabalho da aplicacao. Todos os pontos de entrada
 * (Dashboard, lista de trabalhos e dossie do imovel) abrem este mesmo modal.
 *
 * Etapas:
 *  1. Identificacao do trabalho
 *  2. Cliente e contratante
 *  3. Imovel objeto do trabalho
 *  4. Caracteristicas tecnicas
 *  5. Documentos e evidencias
 *  6. Parametros da avaliacao
 *  7. Revisao e criacao
 *
 * O botão de imóvel consulta anúncios públicos reais no servidor (fetch/JSON-LD),
 * respeita robots.txt e registra a fonte. Campos ausentes não são inventados.
 * So ao concluir a etapa 7 o trabalho e o imovel/cliente sao persistidos.
 * Quando dados de teste foram usados, o trabalho e marcado como demonstracao
 * (isDemo: true + prefixo "[DEMO]") para nao confundir com registros reais.
 */

import {
  Check,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Loader2,
  Save,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDemoScenario,
  DEMO_NOTE,
  DEMO_PREFIX,
  type DemoScenario,
  type DemoScenarioType,
} from '../data/demoFixtures';
import {
  saveClient,
  saveJob,
  saveProperty,
  logAudit,
} from '../lib/dataService';
import {
  MODALITY_LABELS,
  METHOD_LABELS,
  type Client,
  type JobModality,
  type JobStatus,
  type MemberRole,
  type Property,
  type Professional,
  type TechnicalJob,
  type ValuationMethod,
} from '../types/domain';
import { EMPTY_CLIENT_FORM, validateClientForm, type ClientFormValues } from '../forms/client';
import { ClientFormFields } from './forms/ClientFormFields';
import { Button } from './ui/DesignSystem';
import { getSupabaseClient } from '../lib/supabase';
import { buildRealDemoPropertyProvenance, fetchRandomRealDemoProperty, type RealDemoProperty } from '../lib/demoPropertyClient';

type OnboardingStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const STEPS: Array<{ num: OnboardingStep; label: string; short: string }> = [
  { num: 1, label: 'Identificação do trabalho', short: 'Trabalho' },
  { num: 2, label: 'Cliente e contratante', short: 'Cliente' },
  { num: 3, label: 'Imóvel objeto', short: 'Imóvel' },
  { num: 4, label: 'Características técnicas', short: 'Técnicas' },
  { num: 5, label: 'Documentos e evidências', short: 'Documentos' },
  { num: 6, label: 'Parâmetros da avaliação', short: 'Avaliação' },
  { num: 7, label: 'Revisão e criação', short: 'Revisão' },
];

interface JobCreationOnboardingProps {
  orgId: string;
  clients: Client[];
  properties: Property[];
  professionals: Professional[];
  /** Modalidade pré-selecionada (ex.: ao abrir a partir de "Nova avaliação"). */
  initialModality?: JobModality | null;
  /** Imóvel pré-selecionado (ex.: ao abrir a partir do dossiê de um imóvel). */
  initialPropertyId?: string | null;
  /** Projeto pré-selecionado. */
  initialProjectId?: string | null;
  canManageProjects?: boolean;
  /** Tipo de cenário de demonstração pré-selecionado. */
  initialScenarioType?: DemoScenarioType | null;
  onClose: () => void;
  onCreated: (job: TechnicalJob, createdProperty?: Property, createdClient?: Client) => void;
}

export function JobCreationOnboarding({
  orgId,
  clients,
  properties,
  professionals,
  initialModality,
  initialPropertyId,
  initialProjectId,
  canManageProjects = false,
  initialScenarioType,
  onClose,
  onCreated,
}: JobCreationOnboardingProps) {
  const scenarioType: DemoScenarioType = initialScenarioType ?? 'urbano';
  const scenario: DemoScenario = useMemo(
    () => buildDemoScenario(orgId, '', scenarioType),
    [orgId, scenarioType],
  );

  const [step, setStep] = useState<OnboardingStep>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modality, setModality] = useState<JobModality>(initialModality ?? 'avaliacao_urbana');
  const [propertyId, setPropertyId] = useState(initialPropertyId ?? '');
  const [businessProjects, setBusinessProjects] = useState<Array<{id:string;name:string;status:string}>>([]);
  const [projectId, setProjectId] = useState(initialProjectId ?? '');
  const [companyLocation, setCompanyLocation] = useState({ city: '', state: '' });
  const [loadingDemoProperty, setLoadingDemoProperty] = useState(false);
  const [realDemoProperty, setRealDemoProperty] = useState<RealDemoProperty | null>(null);

  useEffect(() => {
    let active = true;
    void getSupabaseClient().from('business_projects').select('id,name,status').eq('organization_id', orgId).not('status','in','(archived,cancelled)').order('updated_at',{ascending:false})
      .then(({data,error}) => {
        if (!active) return;
        if (error) { console.warn('Projetos empresariais indisponíveis no onboarding:', error); return; }
        setBusinessProjects(data ?? []);
      });
    return () => { active = false; };
  }, [orgId]);

  useEffect(() => {
    if (!projectId || clientId) return;
    let active = true;
    void getSupabaseClient()
      .from('business_project_clients')
      .select('client_id')
      .eq('organization_id', orgId)
      .eq('project_id', projectId)
      .then(({ data, error }) => {
        if (!active || error) {
          if (error) console.warn('Não foi possível recuperar o cliente vinculado ao projeto:', error);
          return;
        }
        const linkedIds = Array.from(new Set((data ?? []).map((row) => row.client_id).filter(Boolean)));
        if (linkedIds.length !== 1) return;
        const selected = clients.find((item) => item.id === linkedIds[0]);
        if (!selected) return;
        setClientId(selected.id);
        setNewClientType(selected.type);
        setNewClientName(selected.name ?? '');
        setNewClientDocument(selected.document ?? '');
        setNewClientEmail(selected.email ?? '');
        setNewClientPhone(selected.phone ?? '');
        setNewClientAddress(selected.address ?? '');
        setNewClientCity(selected.city ?? '');
        setNewClientState(selected.state ?? '');
        setRequesterName((current) => current.trim() ? current : selected.name ?? '');
      });
    return () => { active = false; };
  }, [projectId, clients]);

  useEffect(() => {
    let active = true;
    void getSupabaseClient().from('organizations').select('city,state').eq('id', orgId).maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) { console.warn('Localização da empresa indisponível para dados de teste:', error); return; }
        setCompanyLocation({ city: data?.city || '', state: data?.state || '' });
      });
    return () => { active = false; };
  }, [orgId]);

  // Campos preenchidos com dados de teste, por etapa. Deriva se dados de teste foram usados.
  const [demoFilled, setDemoFilled] = useState<Map<OnboardingStep, Set<string>>>(new Map());
  const demoDataUsed = useMemo(
    () =>
      Array.from(demoFilled.entries()).some(
        ([stepNum, fields]) => stepNum !== 5 && fields.size > 0,
      ),
    [demoFilled],
  );

  const isDemoFilled = (stepNum: OnboardingStep, field: string) =>
    demoFilled.get(stepNum)?.has(field) ?? false;

  const markDemoFilled = (stepNum: OnboardingStep, fields: string[]) => {
    setDemoFilled((prev) => {
      const next = new Map(prev);
      const s = new Set(next.get(stepNum) ?? []);
      fields.forEach((f) => s.add(f));
      next.set(stepNum, s);
      return next;
    });
  };

  // Limpa apenas campos que foram preenchidos com dados de teste nesta etapa.
  // Dados digitados manualmente (nao marcados como teste) sao preservados.
  const clearDemoStep = (
    stepNum: OnboardingStep,
    clearers: Array<{ field: string; run: () => void }>,
  ) => {
    const demoFields = demoFilled.get(stepNum) ?? new Set<string>();
    for (const { field, run } of clearers) {
      if (demoFields.has(field)) run();
    }
    setDemoFilled((prev) => {
      const next = new Map(prev);
      next.delete(stepNum);
      return next;
    });
  };

  // ---------------- Etapa 1 - Identificacao ----------------
  const [jobTitle, setJobTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [referenceDate, setReferenceDate] = useState(new Date().toISOString().slice(0, 10));

  const fillStep1 = useCallback(() => {
    setJobTitle(scenario.job.title);
    setModality(scenario.job.modality);
    setPurpose(scenario.job.purpose || '');
    setJobDescription(scenario.job.objective || '');
    setReferenceDate(scenario.job.referenceDate || new Date().toISOString().slice(0, 10));
    markDemoFilled(1, ['jobTitle', 'modality', 'purpose', 'jobDescription', 'referenceDate', 'scenarioType']);
  }, [scenario]);

  const clearStep1 = useCallback(() => {
    clearDemoStep(1, [
      { field: 'jobTitle', run: () => setJobTitle('') },
      { field: 'modality', run: () => setModality('avaliacao_urbana') },
      { field: 'purpose', run: () => setPurpose('') },
      { field: 'jobDescription', run: () => setJobDescription('') },
      { field: 'referenceDate', run: () => setReferenceDate(new Date().toISOString().slice(0, 10)) },
    ]);
  }, []);

  // ---------------- Etapa 2 - Cliente / contratante ----------------
  const [clientId, setClientId] = useState('');
  const [newClientType, setNewClientType] = useState<'PF' | 'PJ'>('PF');
  const [newClientName, setNewClientName] = useState('');
  const [newClientDocument, setNewClientDocument] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientAddress, setNewClientAddress] = useState('');
  const [newClientCity, setNewClientCity] = useState('');
  const [newClientState, setNewClientState] = useState('');
  const [requesterName, setRequesterName] = useState('');

  const fillStep2 = useCallback(() => {
    // Cadastra um cliente ficticio novo (nao seleciona um real existente).
    setClientId('');
    setNewClientType('PF');
    setNewClientName(scenario.client.name);
    setNewClientDocument(scenario.client.document || '');
    setNewClientEmail(scenario.client.email || '');
    setNewClientPhone(scenario.client.phone || '');
    setNewClientAddress('');
    setNewClientCity('');
    setNewClientState('');
    setRequesterName(scenario.client.name);
    markDemoFilled(2, ['newClientType', 'newClientName', 'newClientDocument', 'newClientEmail', 'newClientPhone', 'requesterName']);
  }, [scenario]);

  const clearStep2 = useCallback(() => {
    clearDemoStep(2, [
      { field: 'newClientType', run: () => setNewClientType('PF') },
      { field: 'newClientName', run: () => setNewClientName('') },
      { field: 'newClientDocument', run: () => setNewClientDocument('') },
      { field: 'newClientEmail', run: () => setNewClientEmail('') },
      { field: 'newClientPhone', run: () => setNewClientPhone('') },
      { field: 'newClientAddress', run: () => setNewClientAddress('') },
      { field: 'newClientCity', run: () => setNewClientCity('') },
      { field: 'newClientState', run: () => setNewClientState('') },
      { field: 'requesterName', run: () => setRequesterName('') },
    ]);
  }, []);

  // ---------------- Etapa 3 - Imovel ----------------
  const [newPropCategory, setNewPropCategory] = useState<'urbano' | 'rural'>(scenario.property.category);
  const [newPropType, setNewPropType] = useState(scenario.property.propertyType);
  const [newPropTitle, setNewPropTitle] = useState('');
  const [newPropAddress, setNewPropAddress] = useState('');
  const [newPropNeighborhood, setNewPropNeighborhood] = useState('');
  const [newPropCity, setNewPropCity] = useState('');
  const [newPropState, setNewPropState] = useState('');
  const [newPropZip, setNewPropZip] = useState('');
  const [newPropPrivateArea, setNewPropPrivateArea] = useState('');
  const [newPropBuiltArea, setNewPropBuiltArea] = useState('');
  const [newPropUsefulArea, setNewPropUsefulArea] = useState('');

  const fillStep3 = useCallback(async (): Promise<RealDemoProperty | null> => {
    setError(null);
    const city = newPropCity.trim() || companyLocation.city.trim();
    const state = newPropState.trim() || companyLocation.state.trim();
    if (!city || !state) {
      setError('Cadastre a cidade e a UF da empresa para buscar um anúncio real na mesma região.');
      return null;
    }
    setLoadingDemoProperty(true);
    try {
      const listing = await fetchRandomRealDemoProperty({
        orgId,
        city,
        state,
        propertyType: newPropType || scenario.property.propertyType || 'Apartamento',
        category: newPropCategory,
      });
      setPropertyId('');
      setRealDemoProperty(listing);
      setNewPropCategory(listing.category);
      setNewPropType(listing.propertyType);
      setNewPropTitle(`[DEMO] ${listing.title}`);
      setNewPropAddress(listing.address || '');
      setNewPropNeighborhood(listing.neighborhood || '');
      setNewPropCity(listing.city);
      setNewPropState(listing.state);
      setNewPropZip(listing.zipCode || '');
      // JSON-LD floorSize é mantido como área útil anunciada; não inferir área construída.
      setNewPropPrivateArea('');
      setNewPropBuiltArea('');
      setNewPropUsefulArea(String(listing.area));
      markDemoFilled(3, ['newPropCategory', 'newPropType', 'newPropTitle', 'newPropAddress', 'newPropNeighborhood', 'newPropCity', 'newPropState', 'newPropZip', 'newPropUsefulArea']);
      return listing;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível localizar um anúncio real para teste.');
      return null;
    } finally {
      setLoadingDemoProperty(false);
    }
  }, [companyLocation, orgId, newPropType, newPropCategory, scenario]);

  const clearStep3 = useCallback(() => {
    setRealDemoProperty(null);
    clearDemoStep(3, [
      { field: 'newPropCategory', run: () => setNewPropCategory('urbano') },
      { field: 'newPropType', run: () => setNewPropType('Apartamento') },
      { field: 'newPropTitle', run: () => setNewPropTitle('') },
      { field: 'newPropAddress', run: () => setNewPropAddress('') },
      { field: 'newPropNeighborhood', run: () => setNewPropNeighborhood('') },
      { field: 'newPropCity', run: () => setNewPropCity('') },
      { field: 'newPropState', run: () => setNewPropState('') },
      { field: 'newPropZip', run: () => setNewPropZip('') },
      { field: 'newPropPrivateArea', run: () => setNewPropPrivateArea('') },
      { field: 'newPropBuiltArea', run: () => setNewPropBuiltArea('') },
      { field: 'newPropUsefulArea', run: () => setNewPropUsefulArea('') },
    ]);
  }, []);

  // ---------------- Etapa 4 - Caracteristicas tecnicas ----------------
  const [constructiveStandard, setConstructiveStandard] = useState('');
  const [conservationState, setConservationState] = useState('');
  const [apparentAge, setApparentAge] = useState('');
  const [parkingSpaces, setParkingSpaces] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [bathrooms, setBathrooms] = useState('');
  const [floors, setFloors] = useState('');
  const [topography, setTopography] = useState('');
  const [infrastructure, setInfrastructure] = useState('');
  const [surroundings, setSurroundings] = useState('');

  const fillStep4 = useCallback((listing: RealDemoProperty | null = realDemoProperty) => {
    // Somente características efetivamente publicadas no anúncio são preenchidas.
    setConstructiveStandard('');
    setConservationState('');
    setApparentAge('');
    setParkingSpaces(listing?.parkingSpaces == null ? '' : String(listing.parkingSpaces));
    setBedrooms(listing?.bedrooms == null ? '' : String(listing.bedrooms));
    setBathrooms(listing?.bathrooms == null ? '' : String(listing.bathrooms));
    setFloors('');
    setTopography('');
    setInfrastructure('');
    setSurroundings('');
    markDemoFilled(4, ['parkingSpaces', 'bedrooms', 'bathrooms']);
  }, [realDemoProperty]);

  const clearStep4 = useCallback(() => {
    clearDemoStep(4, [
      { field: 'constructiveStandard', run: () => setConstructiveStandard('') },
      { field: 'conservationState', run: () => setConservationState('') },
      { field: 'apparentAge', run: () => setApparentAge('') },
      { field: 'parkingSpaces', run: () => setParkingSpaces('') },
      { field: 'bedrooms', run: () => setBedrooms('') },
      { field: 'bathrooms', run: () => setBathrooms('') },
      { field: 'floors', run: () => setFloors('') },
      { field: 'topography', run: () => setTopography('') },
      { field: 'infrastructure', run: () => setInfrastructure('') },
      { field: 'surroundings', run: () => setSurroundings('') },
    ]);
  }, []);

  // ---------------- Etapa 5 - Documentos e evidencias ----------------
  // Os documentos de demonstracao sao exemplos ilustrativos (metadata_only), sem arquivo real.
  const fillStep5 = useCallback(() => {
    markDemoFilled(5, ['documents']);
  }, []);

  const clearStep5 = useCallback(() => {
    clearDemoStep(5, [{ field: 'documents', run: () => {} }]);
  }, []);

  // ---------------- Etapa 6 - Parametros da avaliacao ----------------
  const [valuationMethod, setValuationMethod] = useState<ValuationMethod>('comparativo_direto');
  const [objective, setObjective] = useState('');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [artRrtNumber, setArtRrtNumber] = useState('');
  const [marketInfo, setMarketInfo] = useState('');
  const [restrictions, setRestrictions] = useState('');

  const fillStep6 = useCallback((listing: RealDemoProperty | null = realDemoProperty) => {
    setValuationMethod((scenario.job.valuationMethod ?? 'comparativo_direto') as ValuationMethod);
    setObjective(scenario.job.objective || '');
    setDueDate(scenario.job.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setMarketInfo(listing
      ? `Anúncio real de oferta para aferição: ${listing.source.url}. Preço anunciado: ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(listing.totalPrice)}; área publicada: ${listing.area} m². Não é transação.`
      : 'Pesquisa de mercado pendente; não foram inseridos comparáveis fictícios.');
    setRestrictions('Acesso ao imóvel a combinar com o contratante.');
    markDemoFilled(6, ['valuationMethod', 'objective', 'dueDate', 'marketInfo', 'restrictions']);
  }, [scenario, realDemoProperty]);

  const clearStep6 = useCallback(() => {
    clearDemoStep(6, [
      { field: 'valuationMethod', run: () => setValuationMethod('comparativo_direto') },
      { field: 'objective', run: () => setObjective('') },
      { field: 'dueDate', run: () => setDueDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)) },
      { field: 'artRrtNumber', run: () => setArtRrtNumber('') },
      { field: 'marketInfo', run: () => setMarketInfo('') },
      { field: 'restrictions', run: () => setRestrictions('') },
    ]);
  }, []);

  // Preenche todas as etapas de uma vez (usado na revisao para popular o cenario de teste completo).
  const fillAllSteps = useCallback(async () => {
    fillStep1();
    fillStep2();
    const listing = await fillStep3();
    if (!listing) return;
    fillStep4(listing);
    fillStep5();
    fillStep6(listing);
  }, [fillStep1, fillStep2, fillStep3, fillStep4, fillStep5, fillStep6]);

  // ---------------- Validacao por etapa ----------------
  const validateStep = useCallback((stepNum: OnboardingStep): string | null => {
    switch (stepNum) {
      case 1:
        if (!jobTitle.trim()) return 'Informe a identificação/título do trabalho.';
        if (jobTitle.trim().length < 2) return 'A identificação deve ter ao menos 2 caracteres.';
        if (!modality) return 'Selecione a modalidade técnica.';
        return null;
      case 2: {
        if (clientId.trim()) return null;
        return validateClientForm({
          ...EMPTY_CLIENT_FORM,
          type: newClientType,
          name: newClientName,
          document: newClientDocument,
          email: newClientEmail,
          phone: newClientPhone,
          address: newClientAddress,
          city: newClientCity,
          state: newClientState,
        });
      }
      case 3: {
        const hasExisting = Boolean(propertyId.trim());
        const hasNew = Boolean(newPropTitle.trim()) && Boolean(newPropCity.trim()) && Boolean(newPropState.trim());
        if (!hasExisting && !hasNew) {
          return 'Selecione um imóvel existente ou informe um novo (identificação, município e UF).';
        }
        return null;
      }
      case 4:
        return null; // características técnicas são opcionais nesta fase
      case 5:
        return null; // documentos são opcionais
      case 6:
        if ((modality.startsWith('avaliacao') || modality === 'pericia' || modality === 'exame_tecnico') && !objective.trim()) return 'Informe o objetivo do trabalho técnico.';
        return null;
      case 7:
        return null;
    }
  }, [jobTitle, modality, purpose, jobDescription, referenceDate, clientId, newClientType, newClientName, newClientDocument, newClientEmail, newClientPhone, newClientAddress, newClientCity, newClientState, propertyId, newPropTitle, newPropCity, newPropState, objective]);

  const canAdvance = (stepNum: OnboardingStep) => !validateStep(stepNum);

  // ---------------- Persistencia ----------------
  const handleCreate = useCallback(async () => {
    const step7Err = validateStep(7);
    if (step7Err) { setError(step7Err); setStep(7); return; }

    // Garante que todas as etapas anteriores sao validas.
    for (const s of [1, 2, 3, 4, 5, 6] as OnboardingStep[]) {
      const err = validateStep(s);
      if (err) { setError(`Etapa ${s}: ${err}`); setStep(s); return; }
    }

    setSaving(true);
    setError(null);
    try {
      let resolvedClientId = clientId.trim() || undefined;
      let createdClient: Client | undefined;
      let resolvedPropertyId = propertyId.trim() || undefined;
      let createdProperty: Property | undefined;
      const existingProperty = properties.find((item) => item.id === resolvedPropertyId);
      if (!projectId && !existingProperty?.projectId && !canManageProjects) {
        throw new Error('Sua conta precisa selecionar um projeto existente. Peça ao administrador para criar um projeto se ainda não houver nenhum.');
      }

      // 2. Cliente (novo, se nao selecionou existente).
      if (!resolvedClientId && newClientName.trim()) {
        const id = await saveClient(orgId, {
          type: newClientType,
          name: newClientName.trim(),
          document: newClientDocument.trim() || undefined,
          email: newClientEmail.trim() || undefined,
          phone: newClientPhone.trim() || undefined,
          address: newClientAddress.trim() || undefined,
          city: newClientCity.trim() || undefined,
          state: newClientState.trim().toUpperCase() || undefined,
          notes: `${DEMO_NOTE} Cliente cadastrado durante a criacao do trabalho. ${demoDataUsed ? 'Dado de teste.' : ''}`,
          isDemo: demoDataUsed,
        });
        resolvedClientId = id;
        setClientId(id);
        createdClient = { id, type: newClientType, name: newClientName.trim(), document: newClientDocument.trim() || undefined, createdBy: '' } as Client;
      }

      if (existingProperty?.projectId && projectId && existingProperty.projectId !== projectId) {
        throw new Error('O imóvel já pertence a outro projeto. Selecione o projeto correspondente ou mantenha o vínculo atual.');
      }
      const supabase = getSupabaseClient();
      let resolvedProjectId = projectId || existingProperty?.projectId || undefined;
      if (!resolvedProjectId) {
        if (!canManageProjects) throw new Error('Selecione um projeto existente para continuar.');
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError || !authData.user) throw new Error('Sua sessão expirou. Entre novamente para criar o projeto.');
        const { data: projectData, error: projectError } = await supabase
          .from('business_projects')
          .insert({
            organization_id: orgId,
            name: jobTitle.trim(),
            description: jobDescription.trim() || null,
            status: 'active',
            created_by: authData.user.id,
          })
          .select('id')
          .single();
        if (projectError || !projectData?.id) throw projectError || new Error('Não foi possível criar o projeto.');
        resolvedProjectId = String(projectData.id);
        await logAudit(orgId, 'create', 'business_project', resolvedProjectId, `Projeto empresarial \"${jobTitle.trim()}\" criado durante a criação do trabalho técnico.`);
        setProjectId(resolvedProjectId);
      }
      if (canManageProjects && resolvedClientId && resolvedProjectId) {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError || !authData.user) throw new Error('Sua sessão expirou. Entre novamente para vincular o cliente.');
        const { error } = await supabase.from('business_project_clients').upsert({
          organization_id: orgId,
          project_id: resolvedProjectId,
          client_id: resolvedClientId,
          relationship: 'cliente',
          created_by: authData.user.id,
        }, { onConflict: 'project_id,client_id', ignoreDuplicates: true });
        if (error) throw error;
        await logAudit(orgId, 'link_client_to_project', 'business_project_client', resolvedProjectId, `Cliente ${resolvedClientId} vinculado ao projeto.`);
      }
      if (existingProperty && resolvedProjectId && existingProperty.projectId !== resolvedProjectId) {
        const { error } = await supabase.from('properties')
          .update({ project_id: resolvedProjectId })
          .eq('id', existingProperty.id)
          .eq('organization_id', orgId);
        if (error) throw error;
        await logAudit(orgId, 'link_to_project', 'property', existingProperty.id, `Imóvel vinculado ao projeto ${resolvedProjectId} durante a criação do trabalho.`);
      }

      // 3. Imovel (novo, se nao selecionou existente).
      if (!resolvedPropertyId && newPropTitle.trim()) {
        const privateAreaNum = Number(newPropPrivateArea.replace(',', '.')) || undefined;
        const builtAreaNum = Number(newPropBuiltArea.replace(',', '.')) || undefined;
        const usefulAreaNum = Number(newPropUsefulArea.replace(',', '.')) || undefined;
        const id = await saveProperty(orgId, {
          title: newPropTitle.trim(),
          projectId: resolvedProjectId,
          category: newPropCategory,
          propertyType: newPropType.trim() || 'Apartamento',
          purpose,
          clientId: resolvedClientId,
          address: newPropAddress.trim() || undefined,
          street: newPropAddress.trim() || undefined,
          neighborhood: newPropNeighborhood.trim() || undefined,
          city: newPropCity.trim(),
          state: newPropState.trim(),
          zipCode: newPropZip.trim() || undefined,
          landArea: undefined,
          builtArea: builtAreaNum,
          privateArea: privateAreaNum,
          usefulArea: usefulAreaNum,
          constructiveStandard: constructiveStandard.trim() || undefined,
          conservationState: conservationState.trim() || undefined,
          apparentAge: Number(apparentAge.replace(',', '.')) || undefined,
          parkingSpaces: Number(parkingSpaces.replace(',', '.')) || undefined,
          bedrooms: Number(bedrooms.replace(',', '.')) || undefined,
          bathrooms: Number(bathrooms.replace(',', '.')) || undefined,
          floors: Number(floors.replace(',', '.')) || undefined,
          topography: topography.trim() || undefined,
          infrastructure: infrastructure.trim() || undefined,
          surroundings: surroundings.trim() || undefined,
          notes: `${DEMO_NOTE} Imovel cadastrado durante a criacao do trabalho. ${realDemoProperty ? buildRealDemoPropertyProvenance(realDemoProperty) : demoDataUsed ? 'Dados de demonstração sem fonte imobiliária real.' : ''}`,
          isDemo: demoDataUsed,
        });
        resolvedPropertyId = id;
        setPropertyId(id);
        createdProperty = { id, title: newPropTitle.trim(), projectId: resolvedProjectId, category: newPropCategory, propertyType: newPropType.trim(), city: newPropCity.trim(), state: newPropState.trim(), createdBy: '' } as Property;
      }

      // 1. Trabalho tecnico.
      const isDemo = demoDataUsed;
      const title = isDemo ? `${DEMO_PREFIX} ${jobTitle.trim()}` : jobTitle.trim();
      const jobId = await saveJob(orgId, {
        title,
        modality,
        status: 'planejamento' as JobStatus,
        clientId: resolvedClientId,
        propertyId: resolvedPropertyId,
        projectId: resolvedProjectId,
        purpose: purpose.trim() || undefined,
        objective: jobDescription.trim() || objective.trim() || undefined,
        referenceDate,
        dueDate: dueDate || undefined,
        artRrtNumber: artRrtNumber.trim() || undefined,
        valuationMethod: (modality.startsWith('avaliacao') || modality === 'pericia' || modality === 'exame_tecnico') ? valuationMethod : undefined,
        marketInfo: marketInfo.trim() || undefined,
        restrictions: restrictions.trim() || undefined,
        notes: `${requesterName.trim() ? `Solicitante: ${requesterName.trim()} · ` : ''}${(jobDescription.trim() || objective.trim() || '').slice(0, 300)}${demoDataUsed ? ' [Demonstração]' : ''}`,
        isDemo,
      });

      const createdJob: TechnicalJob = {
        id: jobId,
        code: isDemo ? `${DEMO_PREFIX}-${jobId.slice(0, 8)}` : jobId.slice(0, 8),
        title,
        modality,
        status: 'planejamento',
        clientId: resolvedClientId,
        propertyId: resolvedPropertyId,
        projectId: resolvedProjectId,
        purpose: purpose.trim() || undefined,
        objective: jobDescription.trim() || objective.trim() || undefined,
        referenceDate,
        dueDate: dueDate || undefined,
        valuationMethod,
        createdBy: '',
        createdAt: new Date().toISOString(),
      };

      onCreated(createdJob, createdProperty, createdClient);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar o trabalho.');
    } finally {
      setSaving(false);
    }
  }, [
    orgId, jobTitle, projectId, canManageProjects, clientId, newClientType, newClientName, newClientDocument, newClientEmail,
    newClientPhone, newClientAddress, newClientCity, newClientState, propertyId, newPropCategory, newPropType, newPropTitle, newPropAddress,
    newPropNeighborhood, newPropCity, newPropState, newPropZip, newPropPrivateArea,
    newPropBuiltArea, newPropUsefulArea, constructiveStandard, conservationState,
    apparentAge, parkingSpaces, bedrooms, bathrooms, floors, topography, infrastructure,
    surroundings, purpose, jobDescription, objective, modality, referenceDate, dueDate,
    artRrtNumber, valuationMethod, marketInfo, restrictions, requesterName, demoDataUsed, realDemoProperty,
  ]);

  // ---------------- Resumo da revisao ----------------
  const reviewItems = useMemo(() => {
    const items: Array<{ label: string; value: string }> = [];
    items.push({ label: 'Trabalho', value: jobTitle.trim() || '(não informado)' });
    items.push({ label: 'Modalidade', value: MODALITY_LABELS[modality] });
    if (purpose.trim()) items.push({ label: 'Finalidade', value: purpose.trim() });
    if (jobDescription.trim()) items.push({ label: 'Descrição / objetivo', value: jobDescription.trim() });
    const clientLabel =
      clients.find((c) => c.id === clientId)?.name ||
      (newClientName.trim() || '(não definido)');
    items.push({ label: 'Cliente / contratante', value: clientLabel });
    if (requesterName.trim()) items.push({ label: 'Solicitante', value: requesterName.trim() });
    const propLabel =
      properties.find((p) => p.id === propertyId)?.title ||
      (newPropTitle.trim() || '(não definido)');
    items.push({ label: 'Imóvel', value: propLabel });
    if (newPropAddress.trim()) items.push({ label: 'Endereço', value: newPropAddress.trim() });
    if (newPropCity.trim() && newPropState.trim()) {
      items.push({ label: 'Localização', value: `${newPropCity.trim()}/${newPropState.trim()}` });
    }
    if (constructiveStandard.trim()) items.push({ label: 'Padrão construtivo', value: constructiveStandard.trim() });
    if (conservationState.trim()) items.push({ label: 'Estado de conservação', value: conservationState.trim() });
    if (newPropPrivateArea.trim()) items.push({ label: 'Área privativa (m²)', value: newPropPrivateArea.trim() });
    if (newPropBuiltArea.trim()) items.push({ label: 'Área construída (m²)', value: newPropBuiltArea.trim() });
    if (newPropUsefulArea.trim()) items.push({ label: 'Área útil / anunciada (m²)', value: newPropUsefulArea.trim() });
    if (parkingSpaces.trim()) items.push({ label: 'Vagas de garagem', value: parkingSpaces.trim() });
    if (objective.trim()) items.push({ label: 'Objetivo da avaliação', value: objective.trim() });
    items.push({ label: 'Método considerado', value: METHOD_LABELS[valuationMethod] ?? valuationMethod });
    if (marketInfo.trim()) items.push({ label: 'Pesquisa de mercado', value: marketInfo.trim() });
    if (restrictions.trim()) items.push({ label: 'Restrições', value: restrictions.trim() });
    if (demoDataUsed) items.push({ label: 'Tipo', value: realDemoProperty ? 'Aferição — imóvel real de anúncio público' : 'Demonstração (dados ilustrativos)' });
    if (realDemoProperty) items.push({ label: 'Fonte do imóvel', value: realDemoProperty.source.name });
    return items;
  }, [
    jobTitle, modality, purpose, jobDescription, clientId, newClientName, requesterName,
    propertyId, newPropTitle, newPropAddress, newPropCity, newPropState, constructiveStandard,
    conservationState, newPropPrivateArea, newPropBuiltArea, newPropUsefulArea, parkingSpaces, objective,
    valuationMethod, marketInfo, restrictions, demoDataUsed, realDemoProperty, clients, properties,
  ]);

  const pendingItems = useMemo(() => {
    const pending: string[] = [];
    if (!jobTitle.trim()) pending.push('Identificação do trabalho');
    if (!clientId.trim() && !newClientName.trim()) pending.push('Cliente / contratante');
    if (!propertyId.trim() && !newPropTitle.trim()) pending.push('Imóvel objeto');
    if (!objective.trim()) pending.push('Objetivo da avaliação');
    return pending;
  }, [jobTitle, clientId, newClientName, propertyId, newPropTitle, objective]);

  // ---------------- Render passo atual ----------------
  const renderStep = () => {
    switch (step) {
      case 1: return renderStep1();
      case 2: return renderStep2();
      case 3: return renderStep3();
      case 4: return renderStep4();
      case 5: return renderStep5();
      case 6: return renderStep6();
      case 7: return renderStep7();
    }
  };

  const demoButtons = (fill: () => void, clear: () => void, label: string) => (
    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
      <Button
        variant="secondary"
        size="sm"
        onClick={fill}
        disabled={saving || loadingDemoProperty}
        className="flex items-center gap-1.5 text-[13px]"
      >
        <Zap className="h-3.5 w-3.5" /> Preencher com dados de teste
      </Button>
      <button
        type="button"
        onClick={clear}
        disabled={saving}
        className="text-[12px] font-medium text-[var(--text-muted)] underline underline-offset-4 hover:text-[var(--status-error-fg)] cursor-pointer"
        aria-label={`Limpar dados de teste de ${label}`}
      >
        <Trash2 className="h-3.5 w-3.5" /> Limpar dados de teste
      </button>
      {demoFilled.get(step as OnboardingStep)?.size && (
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">
          {demoFilled.get(step as OnboardingStep)!.size} campo(s) preenchido(s) com dados de teste
        </span>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        {/* Header */}
        <div className="border-b border-[var(--border-subtle)] px-5 py-4 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-[19px] font-semibold text-[var(--text-primary)]">
              Novo trabalho técnico — Onboarding
            </h2>
            <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
              Crie um trabalho de avaliacao, vistoria ou pericia em uma unica sequencia de etapas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Progress indicator */}
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-5 py-2.5 flex items-center gap-1 overflow-x-auto shrink-0">
          {STEPS.map((s) => {
            const active = step === s.num;
            const passed = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  const err = validateStep(s.num as OnboardingStep);
                  if (err && !passed) { setError(err); setStep(s.num as OnboardingStep); return; }
                  setStep(s.num as OnboardingStep);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--accent-primary)] text-white'
                    : passed
                      ? 'text-[var(--status-success-fg)] hover:bg-[var(--bg-surface-hover)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                <span className="font-mono tabular-nums text-[12px]">
                  {passed ? <Check className="h-3 w-3" /> : s.num}
                </span>
                <span className="hidden sm:inline">{s.label}</span>
                <span className="sm:hidden">{s.short}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">{renderStep()}</div>

        {error && (
          <div className="px-5 sm:p-6">
            <div className="rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3.5 py-2.5 text-[14px] text-[var(--status-error-fg)]">
              {error}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="border-t border-[var(--border-subtle)] px-5 py-3.5 bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setStep((s) => (s - 1) as OnboardingStep)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Voltar
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg px-3 py-2 text-[14px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          <div className="flex items-center gap-2">
            {step < 7 ? (
              <>
                <button
                  type="button"
                  disabled={saving || !canAdvance(step as OnboardingStep)}
                  onClick={() => setStep((s) => (s + 1) as OnboardingStep)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  Próxima <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={saving || pendingItems.length > 0}
                onClick={handleCreate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {saving ? 'Criando...' : 'Criar trabalho'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  // ---------- Step renderers ----------

  function renderStep1() {
    const err = validateStep(1);
    return (
      <div className="space-y-4">
        <div>
          <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">
            Identificação / título do trabalho *
          </label>
          <input
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            placeholder="Ex.: Avaliação de apartamento — Jardim Paulista"
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
          />
        </div>
        {businessProjects.length > 0 && (
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Projeto</label>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] text-[var(--text-primary)]">
              <option value="">{canManageProjects ? 'Criar projeto automaticamente' : businessProjects.length ? 'Selecione um projeto' : 'Nenhum projeto disponível'}</option>
              {businessProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-[var(--text-muted)]">{canManageProjects ? 'O trabalho e o imóvel serão associados ao projeto. Se nenhum for selecionado, um novo projeto será criado com o título deste trabalho e vinculado ao cliente.' : 'Selecione um projeto existente. Se nenhum estiver disponível, peça ao administrador para criar um antes de iniciar o trabalho.'}</p>
          </div>
        )}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">
              Modalidade técnica *
            </label>
            <select
              value={modality}
              onChange={(e) => setModality(e.target.value as JobModality)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            >
              {(Object.keys(MODALITY_LABELS) as JobModality[]).map((m) => (
                <option key={m} value={m}>{MODALITY_LABELS[m]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">
              Data de referência
            </label>
            <input
              type="date"
              value={referenceDate}
              onChange={(e) => setReferenceDate(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono"
            />
          </div>
        </div>
        <div>
          <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Finalidade</label>
          <select
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
          >
            <option value="">Definir depois</option>
            {['Garantia / Alienação fiduciária', 'Compra e venda', 'Partilha / Inventário / Judicial', 'Locação / Revisional', 'Fins contábeis / Patrimonial', 'Seguros / Sinistro', 'Desapropriação', 'Vistoria / Diagnóstico técnico', 'Outra finalidade'].map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Descrição / objetivo inicial</label>
          <textarea
            rows={3}
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Resumo do objeto do trabalho..."
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
          />
        </div>
        {err && <p className="text-[13px] text-[var(--status-error-fg)]">{err}</p>}
        {demoButtons(fillStep1, clearStep1, 'identificação')}
      </div>
    );
  }

  function renderStep2() {
    const err = validateStep(2);
    return (
      <div className="space-y-4">
        <p className="text-[14px] text-[var(--text-muted)]">
          Vincule um cliente ja cadastrado ou cadastre um novo contratante durante a criacao.
        </p>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Cliente cadastrado</label>
            <select
              value={clientId}
              onChange={(e) => {
                const previous = clients.find((item) => item.id === clientId);
                const nextId = e.target.value;
                setClientId(nextId);
                const selected = clients.find((item) => item.id === nextId);
                if (selected) {
                  setNewClientType(selected.type);
                  setNewClientName(selected.name ?? '');
                  setNewClientDocument(selected.document ?? '');
                  setNewClientEmail(selected.email ?? '');
                  setNewClientPhone(selected.phone ?? '');
                  setNewClientAddress(selected.address ?? '');
                  setNewClientCity(selected.city ?? '');
                  setNewClientState(selected.state ?? '');
                  setRequesterName((current) => current.trim() ? current : selected.name ?? '');
                } else if (!nextId && previous) {
                  setNewClientType('PF');
                  setNewClientName('');
                  setNewClientDocument('');
                  setNewClientEmail('');
                  setNewClientPhone('');
                  setNewClientAddress('');
                  setNewClientCity('');
                  setNewClientState('');
                  setRequesterName((current) => current === previous.name ? '' : current);
                }
              }}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            >
              <option value="">Selecionar cliente existente</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.type})</option>
              ))}
            </select>
          </div>
        </div>
        {(() => {
          const clientValues: ClientFormValues = {
            ...EMPTY_CLIENT_FORM,
            type: newClientType,
            name: newClientName,
            document: newClientDocument,
            email: newClientEmail,
            phone: newClientPhone,
            address: newClientAddress,
            city: newClientCity,
            state: newClientState,
          };
          return (
            <ClientFormFields
              value={clientValues}
              readOnly={Boolean(clientId)}
              onChange={(next) => {
                setNewClientType(next.type);
                setNewClientName(next.name);
                setNewClientDocument(next.document ?? '');
                setNewClientEmail(next.email ?? '');
                setNewClientPhone(next.phone ?? '');
                setNewClientAddress(next.address ?? '');
                setNewClientCity(next.city ?? '');
                setNewClientState(next.state ?? '');
              }}
            />
          );
        })()}
        <div>
          <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Solicitante / contratante (se diferente do cliente)</label>
          <input
            value={requesterName}
            onChange={(e) => setRequesterName(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
          />
        </div>
        {err && <p className="text-[13px] text-[var(--status-error-fg)]">{err}</p>}
        {demoButtons(fillStep2, clearStep2, 'cliente')}
      </div>
    );
  }

  function renderStep3() {
    const err = validateStep(3);
    return (
      <div className="space-y-4">
        <p className="text-[14px] text-[var(--text-muted)]">
          Vincule um imóvel já cadastrado ou cadastre um novo imóvel objeto do trabalho.
        </p>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Imóvel cadastrado</label>
            <select
              value={propertyId}
              onChange={(e) => {
                const previous = properties.find((item) => item.id === propertyId);
                const nextId = e.target.value;
                setPropertyId(nextId);
                const selected = properties.find((item) => item.id === nextId);
                if (!nextId && previous) {
                  setNewPropCategory('urbano');
                  setNewPropType('Apartamento');
                  setNewPropTitle('');
                  setNewPropAddress('');
                  setNewPropNeighborhood('');
                  setNewPropCity('');
                  setNewPropState('');
                  setNewPropZip('');
                  setNewPropPrivateArea('');
                  setNewPropBuiltArea('');
                  setNewPropUsefulArea('');
                  if (previous.projectId && projectId === previous.projectId) setProjectId('');
                  if (previous.clientId && clientId === previous.clientId) {
                    setClientId('');
                    setNewClientType('PF');
                    setNewClientName('');
                    setNewClientDocument('');
                    setNewClientEmail('');
                    setNewClientPhone('');
                    setNewClientAddress('');
                    setNewClientCity('');
                    setNewClientState('');
                    setRequesterName((current) => current === clients.find((item) => item.id === previous.clientId)?.name ? '' : current);
                  }
                }
                if (selected) {
                  setNewPropCategory(selected.category);
                  setNewPropType(selected.propertyType ?? 'Apartamento');
                  setNewPropTitle(selected.title ?? '');
                  setNewPropAddress(selected.address ?? '');
                  setNewPropNeighborhood(selected.neighborhood ?? '');
                  setNewPropCity(selected.city ?? '');
                  setNewPropState(selected.state ?? '');
                  setNewPropZip(selected.zipCode ?? '');
                  setNewPropPrivateArea(selected.privateArea !== undefined ? String(selected.privateArea) : '');
                  setNewPropBuiltArea(selected.builtArea !== undefined ? String(selected.builtArea) : '');
                  setNewPropUsefulArea(selected.usefulArea !== undefined ? String(selected.usefulArea) : '');
                  setProjectId((current) => current || selected.projectId || '');
                  setClientId((current) => current || selected.clientId || '');
                  const propertyClient = clients.find((item) => item.id === selected.clientId);
                  if (propertyClient) {
                    setNewClientType(propertyClient.type);
                    setNewClientName(propertyClient.name ?? '');
                    setNewClientDocument(propertyClient.document ?? '');
                    setNewClientEmail(propertyClient.email ?? '');
                    setNewClientPhone(propertyClient.phone ?? '');
                    setRequesterName((current) => current.trim() ? current : propertyClient.name ?? '');
                  }
                }
              }}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            >
              <option value="">Selecionar imóvel existente</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Categoria</label>
            <select
              value={newPropCategory}
              onChange={(e) => setNewPropCategory(e.target.value as 'urbano' | 'rural')}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
            >
              <option value="urbano">Urbano</option>
              <option value="rural">Rural</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Identificação / título do imóvel *</label>
          <input
            value={newPropTitle}
            onChange={(e) => setNewPropTitle(e.target.value)}
            placeholder="Ex.: Apartamento Residencial — Jardim Paulista"
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
          />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Tipologia</label>
            <input
              value={newPropType}
              onChange={(e) => setNewPropType(e.target.value)}
              placeholder="Apartamento, Casa, Terreno..."
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Endereço</label>
            <input
              value={newPropAddress}
              onChange={(e) => setNewPropAddress(e.target.value)}
              placeholder="Alameda Exemplo, 420, apto 82"
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
            />
          </div>
        </div>
        <div className="grid sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Bairro / distrito</label>
            <input
              value={newPropNeighborhood}
              onChange={(e) => setNewPropNeighborhood(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Município *</label>
            <input
              value={newPropCity}
              onChange={(e) => setNewPropCity(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">UF *</label>
            <select
              value={newPropState}
              onChange={(e) => setNewPropState(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono bg-[var(--bg-surface)]"
            >
              {['SP','RJ','MG','RS','PR','SC','BA','GO','DF'].map((uf) => (
                <option key={uf} value={uf}>{uf}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">CEP</label>
            <input
              value={newPropZip}
              onChange={(e) => setNewPropZip(e.target.value)}
              placeholder="01426-000"
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono"
            />
          </div>
        </div>
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área privativa (m²)</label>
            <input
              value={newPropPrivateArea}
              onChange={(e) => setNewPropPrivateArea(e.target.value)}
              placeholder="80"
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área construída (m²)</label>
            <input
              value={newPropBuiltArea}
              onChange={(e) => setNewPropBuiltArea(e.target.value)}
              placeholder="142"
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área útil (m²)</label>
            <input
              value={newPropUsefulArea}
              onChange={(e) => setNewPropUsefulArea(e.target.value)}
              placeholder="75"
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
            />
          </div>
        </div>
        {err && <p className="text-[13px] text-[var(--status-error-fg)]">{err}</p>}
        {demoButtons(fillStep3, clearStep3, 'imóvel')}
      </div>
    );
  }

  function renderStep4() {
    return (
      <div className="space-y-4">
        <p className="text-[14px] text-[var(--text-muted)]">
          Caracterizacao construtiva e de conservacao. Preencha o que for relevante; os demais
          campos podem ser completados depois no dossie tecnico.
        </p>
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Padrao construtivo</label>
            <select
              value={constructiveStandard}
              onChange={(e) => setConstructiveStandard(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
            >
              <option value="">Nao informado</option>
              <option value="Baixo">Baixo</option>
              <option value="Normal">Normal</option>
              <option value="Medio">Medio</option>
              <option value="Alto">Alto</option>
              <option value="Luxo">Luxo</option>
            </select>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Estado de conservacao</label>
            <select
              value={conservationState}
              onChange={(e) => setConservationState(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
            >
              <option value="">Nao informado</option>
              <option value="Bom (C)">Bom (C)</option>
              <option value="Regular (E)">Regular (E)</option>
              <option value="Novo (A)">Novo (A)</option>
              <option value="Reparos simples (F)">Reparos simples (F)</option>
            </select>
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Idade aparente (anos)</label>
            <input
              value={apparentAge}
              onChange={(e) => setApparentAge(e.target.value)}
              placeholder="10"
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
            />
          </div>
        </div>
        <div className="grid sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Quartos</label>
            <input
              value={bedrooms}
              onChange={(e) => setBedrooms(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Banheiros</label>
            <input
              value={bathrooms}
              onChange={(e) => setBathrooms(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Vagas de garagem</label>
            <input
              value={parkingSpaces}
              onChange={(e) => setParkingSpaces(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Pavimentos</label>
            <input
              value={floors}
              onChange={(e) => setFloors(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
            />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Topografia / relevo</label>
            <input
              value={topography}
              onChange={(e) => setTopography(e.target.value)}
              placeholder="Plano, aclive leve..."
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Infraestrutura</label>
            <textarea
              rows={2}
              value={infrastructure}
              onChange={(e) => setInfrastructure(e.target.value)}
              placeholder="Agua, esgoto, pavimentacao, energia..."
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
            />
          </div>
        </div>
        <div>
          <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Entorno e vizinhanca</label>
          <textarea
            rows={2}
            value={surroundings}
            onChange={(e) => setSurroundings(e.target.value)}
            placeholder="Bairro consolidado, comercio e servicos..."
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
          />
        </div>
        {demoButtons(fillStep4, clearStep4, 'características técnicas')}
      </div>
    );
  }

  function renderStep5() {
    return (
      <div className="space-y-4">
        <p className="text-[14px] text-[var(--text-muted)]">
          Nesta etapa de demonstracao os documentos sao exemplos ilustrativos (registro apenas,
          sem arquivo real). Em um trabalho real, anexe os documentos originais no dossie.
        </p>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 space-y-2">
          <p className="font-medium text-[14px] text-[var(--text-primary)]">Documentos de exemplo vinculados ao imóvel:</p>
          {scenario.documents.map((d) => (
            <div key={d.id} className="flex items-start justify-between gap-3 px-3 py-2 text-[13px] border-b border-[var(--border-subtle)] last:border-b-0">
              <div className="min-w-0">
                <p className="font-medium text-[var(--text-primary)] truncate">{d.name}</p>
                <p className="text-[12px] text-[var(--text-muted)]">{d.category} · {d.storageBackend === 'metadata_only' ? 'registro apenas (sem arquivo)' : d.storageBackend}</p>
              </div>
              <span className="text-[11px] font-mono text-[var(--text-muted)] uppercase tracking-wider">demo</span>
            </div>
          ))}
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 space-y-2">
          <p className="font-medium text-[14px] text-[var(--text-primary)]">Evidências de exemplo:</p>
          {scenario.evidence.map((e) => (
            <div key={e.id} className="flex items-start justify-between gap-3 px-3 py-2 text-[13px] border-b border-[var(--border-subtle)] last:border-b-0">
              <div className="min-w-0">
                <p className="font-medium text-[var(--text-primary)] truncate">{e.title}</p>
                <p className="text-[12px] text-[var(--text-muted)]">{e.kind} · {e.storageBackend === 'metadata_only' ? 'registro apenas (sem arquivo)' : e.storageBackend}</p>
              </div>
              <span className="text-[11px] font-mono text-[var(--text-muted)] uppercase tracking-wider">demo</span>
            </div>
          ))}
        </div>
        <p className="text-[13px] text-[var(--text-muted)]">
          Nenhum arquivo real e simulado. Os documentos acima sao identificados como ficticios e
          nao constituem documentos oficiais.
        </p>
        {demoButtons(fillStep5, clearStep5, 'documentos')}
      </div>
    );
  }

  function renderStep6() {
    const err = validateStep(6);
    return (
      <div className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          {(modality.startsWith('avaliacao') || modality === 'pericia' || modality === 'exame_tecnico') && (
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Metodo inicialmente considerado</label>
            <select
              value={valuationMethod}
              onChange={(e) => setValuationMethod(e.target.value as ValuationMethod)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
            >
              {(Object.keys(METHOD_LABELS) as ValuationMethod[]).map((m) => (
                <option key={m} value={m}>{METHOD_LABELS[m]}</option>
              ))}
            </select>
          </div>
          )}
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Prazo de entrega</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono"
            />
          </div>
        </div>
        <div>
          <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Objetivo do trabalho técnico *</label>
          <textarea
            rows={3}
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Ex.: Descreva o objetivo técnico do trabalho e o resultado esperado."
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
          />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">ART / RRT</label>
            <input
              value={artRrtNumber}
              onChange={(e) => setArtRrtNumber(e.target.value)}
              placeholder="Numero da ART/RRT (opcional)"
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono"
            />
          </div>
          <div>
            <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Informacoes para pesquisa de mercado</label>
            <input
              value={marketInfo}
              onChange={(e) => setMarketInfo(e.target.value)}
              placeholder="Comparaveis, regiao, padrao..."
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
            />
          </div>
        </div>
        <div>
          <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Restricoes e observacoes</label>
          <textarea
            rows={2}
            value={restrictions}
            onChange={(e) => setRestrictions(e.target.value)}
            placeholder="Restricoes de acesso, prazos, demais observacoes..."
            className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
          />
        </div>
        {err && <p className="text-[13px] text-[var(--status-error-fg)]">{err}</p>}
        {demoButtons(fillStep6, clearStep6, 'parametros da avaliacao')}
      </div>
    );
  }

  function renderStep7() {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-[14px] space-y-1">
          <p className="font-semibold text-[var(--text-primary)]">Resumo antes de criar o trabalho</p>
          <p className="text-[var(--text-muted)]">
            Revise as informacoes. Vode voltar a qualquer etapa para editar. O trabalho so sera
            persistido ao confirmar abaixo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <Button
            variant="secondary"
            size="sm"
            onClick={fillAllSteps}
            disabled={saving}
            className="flex items-center gap-1.5 text-[13px]"
          >
            <FlaskConical className="h-3.5 w-3.5" /> Preencher com dados de teste (todas as etapas)
          </Button>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
          {reviewItems.map((item) => (
            <div key={item.label} className="flex justify-between px-4 py-3 text-[14px]">
              <span className="text-[var(--text-secondary)]">{item.label}</span>
              <span className="text-[var(--text-primary)] truncate max-w-[60%]">{item.value}</span>
            </div>
          ))}
        </div>

        {demoDataUsed && (
          <div className="rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-[13px] text-[var(--status-warning-fg)]">
            <span className="font-semibold">Demonstracao:</span> este trabalho sera criado como ficticio
            ({DEMO_PREFIX}) e nao deve ser confundido com um trabalho real.
          </div>
        )}

        {pendingItems.length > 0 && (
          <div className="rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] p-3 text-[13px] text-[var(--status-error-fg)]">
            <strong className="font-semibold">Pendencias antes de criar:</strong>{' '}
            {pendingItems.join(', ')}.
          </div>
        )}

        {pendingItems.length === 0 && !demoDataUsed && (
          <p className="text-[13px] text-[var(--text-muted)]">Todas as informacoes essenciais estao preenchidas.</p>
        )}
      </div>
    );
  }
}

