import type { AuthUser } from '../lib/supabase';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FlaskConical,
  Home,
  LogOut,
  Loader2,
  Paperclip,
  RefreshCw,
  Scale,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildDemoReportDraft,
  buildDemoScenario,
  DEMO_DATA_ORIGIN,
  DEMO_DOCUMENT_BANNER,
  DEMO_IDS,
  DEMO_PREFIX,
  getFirstAccessOnboardingDemoData,
} from '../data/demoFixtures';
import {
  DEMO_IMAGE_BANNER,
  selectDemoImagesForScenario,
  type DemoImageCatalogItem,
} from '../data/demoImageCatalog';
import {
  buildJobPhotosFromDemoCatalog,
  runIdempotentCatalogSync,
} from '../lib/demoImageService';
import { generateTechnicalReportPdf } from '../engine/reportPdfEngine';
import {
  acceptPlatformInvitation,
  deleteOnboardingDraftFromServer,
  loadOnboardingDraftFromServer,
  saveOnboardingDraftToServer,
  createPropertyDocument,
  getMyOrgMember,
  saveClient,
  saveJob,
  saveProperty,
  updateOrganization,
} from '../lib/dataService';
import { formatFileSize, uploadOriginalFile } from '../lib/fileStorage';
import { getSupabaseClient, logOutUser } from '../lib/supabase';
import {
  ONBOARDING_STEPS,
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
  type OnboardingAttachedDocSummary,
  type OnboardingDraft,
  type OnboardingStepNumber,
} from '../lib/onboarding';
import { toUserFriendlyError } from '../lib/userMessages';
import { EMPTY_CLIENT_FORM, validateClientForm, type ClientFormValues } from '../forms/client';
import { ClientFormFields } from './forms/ClientFormFields';
import { buildRealDemoPropertyProvenance, fetchRandomRealDemoProperty } from '../lib/demoPropertyClient';
import {
  MODALITY_LABELS,
  ROLE_LABELS,
  type Client,
  type JobModality,
  type OrgMember,
  type Organization,
  type Property,
  type PropertyDocumentCategory,
  type TechnicalJob,
  type ValuationMethod,
} from '../types/domain';
import {
  mergeConfirmedSuggestions,
  type OnboardingFieldSuggestion,
} from '../lib/onboardingGuideEngine';
import {
  OnboardingGuidePanel,
  type GuideMessage,
} from './onboarding/OnboardingGuidePanel';
import {
  AlertBanner,
  Button,
  Card,
  Field,
  Input,
  Select,
  StatusBadge,
  Textarea,
  ThemeSwitcher,
} from './ui/DesignSystem';

interface FirstAccessOnboardingProps {
  user: AuthUser;
  existingOrg: Organization | null;
  availableOrgs?: Organization[];
  existingClients?: Client[];
  existingProperties?: Property[];
  existingJobs?: TechnicalJob[];
  initialStep?: OnboardingStepNumber;
  platformInvitationToken?: string | null;
  onSelectOrg?: (org: Organization) => void;
  onOrgCreatedOrUpdated: (org: Organization) => void;
  onPauseToDashboard?: (org: Organization) => void;
  onComplete: (org: Organization, job: TechnicalJob | null) => void;
}

const PROPERTY_TYPE_OPTIONS: Record<'urbano' | 'rural', string[]> = {
  urbano: [
    'Apartamento',
    'Casa',
    'Terreno urbano',
    'Sala comercial',
    'Loja / Ponto comercial',
    'Galpão / Industrial',
    'Prédio inteiro',
    'Outro',
  ],
  rural: [
    'Fazenda',
    'Sítio',
    'Chácara',
    'Gleba rural',
    'Área de cultivo / pastagem',
    'Outro',
  ],
};

const DOC_CATEGORY_OPTIONS: Array<{ value: PropertyDocumentCategory; label: string }> = [
  { value: 'matricula_registro', label: 'Matrícula / Registro de imóveis' },
  { value: 'escritura', label: 'Escritura / Contrato' },
  { value: 'documento_municipal', label: 'IPTU / Documento municipal' },
  { value: 'planta', label: 'Planta / Projeto' },
  { value: 'certidao', label: 'Certidão' },
  { value: 'vistoria', label: 'Documento de vistoria' },
  { value: 'outro', label: 'Outro documento' },
];

function parseOptionalNumber(raw: string): number | undefined {
  const cleaned = raw.trim().replace(/\./g, '').replace(',', '.');
  if (!cleaned) return undefined;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : undefined;
}

export function FirstAccessOnboarding({
  user,
  existingOrg,
  availableOrgs = [],
  existingClients = [],
  existingProperties = [],
  existingJobs = [],
  initialStep = 1,
  platformInvitationToken,
  onSelectOrg,
  onOrgCreatedOrUpdated,
  onPauseToDashboard,
  onComplete,
}: FirstAccessOnboardingProps) {
  const initialDraft = useMemo<OnboardingDraft>(() => {
    const loaded = loadOnboardingDraft(user.uid);
    if (
      loaded &&
      (existingOrg
        ? loaded.orgId === existingOrg.id || !loaded.orgId
        : !loaded.orgId)
    ) {
      return loaded;
    }
    return { step: initialStep };
  }, [user.uid, existingOrg?.id, initialStep]);

  const [draftHydrated, setDraftHydrated] = useState(false);
  const [step, setStep] = useState<OnboardingStepNumber>(() => {
    if (!existingOrg) return 1;
    if (initialStep >= 2 && initialStep <= 7) return initialStep === 3 ? 4 : initialStep;
    return initialDraft.step >= 2 ? (initialDraft.step === 3 ? 4 : initialDraft.step) : 2;
  });

  const [org, setOrg] = useState<Organization | null>(existingOrg);
  const [member, setMember] = useState<OrgMember | null>(null);
  const [verifyingMember, setVerifyingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [loadingDemoProperty, setLoadingDemoProperty] = useState(false);
  const [lookingUpCep, setLookingUpCep] = useState(false);
  const [locatingAddress, setLocatingAddress] = useState(false);
  const clientSyncStartedRef = useRef(false);

  // Step 1: Organization
  const [orgForm, setOrgForm] = useState({
    name: existingOrg?.name ?? initialDraft.orgForm?.name ?? '',
    cnpj: existingOrg?.cnpj ?? initialDraft.orgForm?.cnpj ?? '',
    documentType: initialDraft.orgForm?.documentType ?? (existingOrg?.cnpj ? (existingOrg.cnpj.replace(/\D/g, '').length > 11 ? 'CNPJ' : 'CPF') : ''),
    city: existingOrg?.city ?? initialDraft.orgForm?.city ?? '',
    state: existingOrg?.state ?? initialDraft.orgForm?.state ?? '',
    address: existingOrg?.address ?? initialDraft.orgForm?.address ?? '',
    zipCode: existingOrg?.zipCode ?? initialDraft.orgForm?.zipCode ?? '',
    neighborhood: existingOrg?.neighborhood ?? initialDraft.orgForm?.neighborhood ?? '',
    phone: existingOrg?.phone ?? initialDraft.orgForm?.phone ?? '',
    email: existingOrg?.email ?? initialDraft.orgForm?.email ?? user.email ?? '',
    technicalResponsible:
      existingOrg?.technicalResponsible ??
      initialDraft.orgForm?.technicalResponsible ??
      user.displayName ??
      '',
    professionalRegistration:
      existingOrg?.professionalRegistration ?? initialDraft.orgForm?.professionalRegistration ?? '',
  });

  // Step 3: Client
  const [selectedClientId, setSelectedClientId] = useState<string>(
    initialDraft.clientId ?? '',
  );
  const [clientMode, setClientMode] = useState<'new' | 'existing'>(
    initialDraft.clientMode ?? (existingClients.length > 0 && !initialDraft.clientForm?.name ? 'existing' : 'new'),
  );
  const [clientForm, setClientForm] = useState<ClientFormValues>({
    ...EMPTY_CLIENT_FORM,
    type: initialDraft.clientForm?.type ?? 'PF',
    name: initialDraft.clientForm?.name ?? '',
    document: initialDraft.clientForm?.document ?? '',
    email: initialDraft.clientForm?.email ?? '',
    phone: initialDraft.clientForm?.phone ?? '',
    address: initialDraft.clientForm?.address ?? '',
    city: initialDraft.clientForm?.city ?? '',
    state: initialDraft.clientForm?.state ?? '',
    notes: initialDraft.clientForm?.notes ?? '',
  });
  const [savedClientRecord, setSavedClientRecord] = useState<Client | null>(
    existingClients.find((c) => c.id === (initialDraft.clientId ?? '')) ?? null,
  );

  const [selectedProjectId, setSelectedProjectId] = useState(initialDraft.projectId ?? '');
  const [businessProjects, setBusinessProjects] = useState<Array<{ id: string; name: string; status: string }>>([]);


  // Step 4: Property
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>(
    initialDraft.propertyId ?? '',
  );
  const [propertyMode, setPropertyMode] = useState<'new' | 'existing'>(
    initialDraft.propertyMode ?? (existingProperties.length > 0 && !initialDraft.propertyForm?.address ? 'existing' : 'new'),
  );
  const [propertyForm, setPropertyForm] = useState({
    category: initialDraft.propertyForm?.category ?? ('urbano' as 'urbano' | 'rural'),
    propertyType: initialDraft.propertyForm?.propertyType ?? 'Apartamento',
    title: initialDraft.propertyForm?.title ?? '',
    purpose: initialDraft.propertyForm?.purpose ?? 'Avaliação de valor de mercado',
    ownerName: initialDraft.propertyForm?.ownerName ?? '',
    address: initialDraft.propertyForm?.address ?? '',
    city: initialDraft.propertyForm?.city ?? orgForm.city ?? '',
    state: initialDraft.propertyForm?.state ?? orgForm.state ?? '',
    zipCode: initialDraft.propertyForm?.zipCode ?? '',
    landArea: initialDraft.propertyForm?.landArea ?? '',
    builtArea: initialDraft.propertyForm?.builtArea ?? '',
    usefulArea: initialDraft.propertyForm?.usefulArea ?? '',
    matricula: initialDraft.propertyForm?.matricula ?? '',
    notes: initialDraft.propertyForm?.notes ?? '',
  });
  const [savedPropertyRecord, setSavedPropertyRecord] = useState<Property | null>(
    existingProperties.find((p) => p.id === (initialDraft.propertyId ?? '')) ?? null,
  );

  // Step 5: Operation / Job
  const [jobForm, setJobForm] = useState({
    family: initialDraft.jobForm?.family ?? ('avaliacao' as 'avaliacao' | 'vistoria' | 'pericia'),
    modality: initialDraft.jobForm?.modality ?? ('avaliacao_urbana' as JobModality),
    title: initialDraft.jobForm?.title ?? '',
    purpose: initialDraft.jobForm?.purpose ?? 'Determinação do valor de mercado',
    objective:
      initialDraft.jobForm?.objective ??
      'Elaboração de trabalho técnico conforme normas ABNT aplicáveis.',
    valuationMethod: (initialDraft.jobForm?.valuationMethod ?? 'comparativo_direto') as ValuationMethod,
    notes: initialDraft.jobForm?.notes ?? '',
  });
  const [savedJobId, setSavedJobId] = useState<string>(
    initialDraft.jobId ?? existingJobs[0]?.id ?? '',
  );
  const [savedJobRecord, setSavedJobRecord] = useState<TechnicalJob | null>(
    existingJobs.find((j) => j.id === (initialDraft.jobId ?? '')) ?? null,
  );

  // Step 6: Documents
  const [docScope, setDocScope] = useState<'imovel' | 'trabalho'>(initialDraft.documentForm?.scope === 'trabalho' ? 'trabalho' : 'imovel');
  const [docCategory, setDocCategory] = useState<PropertyDocumentCategory>(initialDraft.documentForm?.category ?? 'matricula_registro');
  const [docLabel, setDocLabel] = useState(initialDraft.documentForm?.label ?? '');
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [attachedDocs, setAttachedDocs] = useState<OnboardingAttachedDocSummary[]>(
    initialDraft.attachedDocs ?? [],
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [guideMessages, setGuideMessages] = useState<GuideMessage[]>(
    initialDraft.guideSession?.messages ?? [],
  );
  const [guideOpen, setGuideOpen] = useState<boolean>(
    initialDraft.guideSession?.isOpen ?? true,
  );

  // Centralized coherent demonstration scenario (never mutates DB until user saves)
  const demoScenario = useMemo(
    () => buildDemoScenario(org?.id || DEMO_IDS.organization, user.uid),
    [org?.id, user.uid],
  );
  const demoData = useMemo(
    () => getFirstAccessOnboardingDemoData(demoScenario),
    [demoScenario],
  );
  const [demoFilledSteps, setDemoFilledSteps] = useState<Set<OnboardingStepNumber>>(
    () => new Set<OnboardingStepNumber>(initialDraft.demoFilledSteps ?? []),
  );
  const [demoResponsiblePreview, setDemoResponsiblePreview] = useState<boolean>(
    () => Boolean(initialDraft.demoFilledSteps?.includes(2)),
  );
  const [demoResponsibleIdentity, setDemoResponsibleIdentity] = useState<{ displayName: string; email: string; registrationNumber: string; formation: string; note: string } | null>(null);
  const [stagedDemoDocs, setStagedDemoDocs] = useState<OnboardingAttachedDocSummary[]>([]);
  const [stagedDemoImages, setStagedDemoImages] = useState<DemoImageCatalogItem[]>([]);
  const [demoReviewPreview, setDemoReviewPreview] = useState<boolean>(
    () => Boolean(initialDraft.demoFilledSteps?.includes(7)),
  );
  const [savingDemoDocs, setSavingDemoDocs] = useState(false);
  const [savingDemoPdf, setSavingDemoPdf] = useState(false);

  const resolveDemoScenarioImages = () => {
    const typeText = propertyForm.propertyType.toLowerCase();
    const mappedType: 'apartamento' | 'comercial' | 'rural' =
      propertyForm.category === 'rural'
        ? 'rural'
        : typeText.includes('comercial') || typeText.includes('sala') || typeText.includes('loja')
          ? 'comercial'
          : 'apartamento';
    const isInspection = jobForm.family !== 'avaliacao';
    return selectDemoImagesForScenario({
      propertyType: mappedType,
      purpose: isInspection ? 'vistoria' : 'avaliacao',
      includeIllustrativePathologies: isInspection,
    });
  };

  const markDemoStep = (stepNumber: OnboardingStepNumber) => {
    setDemoFilledSteps((prev) => {
      const next = new Set(prev);
      next.add(stepNumber);
      return next;
    });
  };

  // Sync existingOrg prop if parent changes it
  useEffect(() => {
    if (existingOrg && !org) {
      setOrg(existingOrg);
    }
  }, [existingOrg, org]);

  useEffect(() => {
    if (!org?.id) {
      setBusinessProjects([]);
      return;
    }
    let active = true;
    void getSupabaseClient()
      .from('business_projects')
      .select('id,name,status')
      .eq('organization_id', org.id)
      .not('status', 'in', '(archived,cancelled)')
      .order('updated_at', { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.warn('Não foi possível carregar projetos no onboarding:', error);
          return;
        }
        setBusinessProjects(data ?? []);
      });
    return () => { active = false; };
  }, [org?.id]);

  useEffect(() => {
    if (!org?.id || !selectedProjectId || (clientMode === 'existing' && selectedClientId)) return;
    let active = true;
    void getSupabaseClient()
      .from('business_project_clients')
      .select('client_id')
      .eq('organization_id', org.id)
      .eq('project_id', selectedProjectId)
      .then(({ data, error }) => {
        if (!active || error) {
          if (error) console.warn('Não foi possível recuperar o cliente do projeto:', error);
          return;
        }
        const linkedIds = Array.from(new Set((data ?? []).map((row) => row.client_id).filter(Boolean)));
        if (linkedIds.length !== 1) return;
        const linkedClient = existingClients.find((client) => client.id === linkedIds[0]);
        if (!linkedClient) return;
        setSelectedClientId(linkedClient.id);
        setSavedClientRecord(linkedClient);
        setClientMode('existing');
      });
    return () => { active = false; };
  }, [org?.id, selectedProjectId, existingClients, clientMode, selectedClientId]);


  // Load the cross-device draft before enabling server autosave.
  useEffect(() => {
    let cancelled = false;
    void loadOnboardingDraftFromServer(user.uid).then((remoteDraft) => {
      if (cancelled) return;
      const localDraft = loadOnboardingDraft(user.uid);
      const remoteTime = remoteDraft?.updatedAtIso ? Date.parse(remoteDraft.updatedAtIso) : 0;
      const localTime = localDraft?.updatedAtIso ? Date.parse(localDraft.updatedAtIso) : 0;
      const draft = remoteDraft && remoteTime >= localTime ? remoteDraft : localDraft;
      if (draft && (!existingOrg || !draft.orgId || draft.orgId === existingOrg.id)) {
        const resumedStep = draft.step === 3 ? 4 : draft.step;
        const requestedInitialStep = initialStep === 3 ? 4 : initialStep;
        setStep(existingOrg && !draft.orgId ? Math.max(resumedStep, requestedInitialStep) as OnboardingStepNumber : resumedStep);
        if (draft.orgForm) setOrgForm((v) => ({ ...v, ...draft.orgForm }));
        if (draft.clientId) setSelectedClientId(draft.clientId);
        if (draft.clientMode) setClientMode(draft.clientMode);
        if (draft.clientForm) setClientForm((v) => ({ ...v, ...draft.clientForm }));
        if (draft.projectId) setSelectedProjectId(draft.projectId);
        if (draft.propertyId) setSelectedPropertyId(draft.propertyId);
        if (draft.propertyMode) setPropertyMode(draft.propertyMode);
        if (draft.propertyForm) setPropertyForm((v) => ({ ...v, ...draft.propertyForm }));
        const restoredJobForm = draft.jobForm;
        if (restoredJobForm) setJobForm((v) => ({ ...v, ...restoredJobForm, valuationMethod: (restoredJobForm.valuationMethod ?? v.valuationMethod) as ValuationMethod }));
        if (draft.jobId) setSavedJobId(draft.jobId);
        if (draft.attachedDocs) setAttachedDocs(draft.attachedDocs);
        if (draft.documentForm) {
          setDocScope(draft.documentForm.scope === 'trabalho' ? 'trabalho' : 'imovel');
          setDocCategory(draft.documentForm.category);
          setDocLabel(draft.documentForm.label);
        }
        if (draft.demoFilledSteps) setDemoFilledSteps(new Set(draft.demoFilledSteps));
        if (draft.guideSession?.messages) setGuideMessages(draft.guideSession.messages as GuideMessage[]);
        if (typeof draft.guideSession?.isOpen === 'boolean') setGuideOpen(draft.guideSession.isOpen);
      }
    }).catch((loadError) => {
      console.warn('[Onboarding] Falha ao recuperar rascunho remoto; mantendo cache local:', loadError);
    }).finally(() => {
      if (!cancelled) setDraftHydrated(true);
    });
    return () => { cancelled = true; };
  }, [user.uid, existingOrg?.id]);

  // Persist the full form locally and in Supabase, so another browser can resume it.
  useEffect(() => {
    const draft: OnboardingDraft = {
      step,
      orgId: org?.id,
      orgForm,
      clientId: savedClientRecord?.id || selectedClientId || undefined,
      projectId: selectedProjectId || undefined,
      clientMode,
      clientForm,
      propertyId: savedPropertyRecord?.id || selectedPropertyId || undefined,
      propertyMode,
      propertyForm,
      jobId: savedJobRecord?.id || savedJobId || undefined,
      jobForm,
      attachedDocs,
      documentForm: { scope: docScope, category: docCategory, label: docLabel },
      demoFilledSteps: Array.from(demoFilledSteps),
      guideSession: { messages: guideMessages.slice(-30), isOpen: guideOpen },
    };
    if (!draftHydrated) return;
    saveOnboardingDraft(user.uid, draft);
    const timer = window.setTimeout(() => {
      void saveOnboardingDraftToServer(user.uid, draft).catch((saveError) =>
        console.warn('[Onboarding] Falha ao persistir rascunho no Supabase:', saveError),
      );
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    draftHydrated, user.uid, step, org?.id, orgForm, selectedClientId, selectedProjectId,
    savedClientRecord?.id, clientMode, clientForm, selectedPropertyId, savedPropertyRecord?.id,
    propertyMode, propertyForm, savedJobId, savedJobRecord?.id, jobForm, attachedDocs,
    docScope, docCategory, docLabel, demoFilledSteps, guideMessages, guideOpen,
  ]);

  const verifyMembershipNow = async (targetOrgId: string): Promise<boolean> => {
    setVerifyingMember(true);
    setMemberError(null);
    try {
      const m = await getMyOrgMember(targetOrgId);
      if (!m) {
        setMember(null);
        setMemberError(
          'Seu vínculo de membro ainda não foi localizado nesta organização. Tente verificar novamente.',
        );
        return false;
      }
      if (m.status !== 'ativo') {
        setMember(m);
        setMemberError(
          'Seu vínculo com esta organização está suspenso. Solicite reativação ao administrador.',
        );
        return false;
      }
      setMember(m);
      return true;
    } catch (err) {
      console.error('[Onboarding] Falha ao verificar membro:', err);
      setMember(null);
      setMemberError(toUserFriendlyError(err, 'Não foi possível confirmar seu vínculo agora.'));
      return false;
    } finally {
      setVerifyingMember(false);
    }
  };

  useEffect(() => {
    if (step === 2 && org) {
      void verifyMembershipNow(org.id);
    }
  }, [step, org?.id]);

  // Reconcile older onboarding drafts that reached the former client step.
  useEffect(() => {
    if (!draftHydrated || !org || savedClientRecord || selectedClientId || clientSyncStartedRef.current) return;
    clientSyncStartedRef.current = true;
    const normalizedDocument = (org.cnpj ?? '').replace(/\\D/g, '');
    const matchingClient = existingClients.find((item) => normalizedDocument && item.document?.replace(/\\D/g, '') === normalizedDocument)
      ?? existingClients.find((item) => item.name.trim().toLocaleLowerCase('pt-BR') === org.name.trim().toLocaleLowerCase('pt-BR'));
    const payload = {
      type: normalizedDocument.length > 0 && normalizedDocument.length <= 11 ? 'PF' as const : 'PJ' as const,
      name: org.name, document: org.cnpj || undefined, email: org.email || undefined,
      phone: org.phone || undefined, address: org.address || undefined, city: org.city || undefined,
      state: org.state?.toUpperCase() || undefined,
      notes: org.technicalResponsible ? `Representante/responsável principal: ${org.technicalResponsible}` : undefined,
      ...(org.isDemo ? { isDemo: true } : {}),
    };
    void saveClient(org.id, payload, matchingClient?.id).then((clientId) => {
      const record: Client = { id: clientId, organizationId: org.id, ...payload, createdBy: user.uid };
      setSavedClientRecord(record); setSelectedClientId(clientId); setClientMode('existing');
      setClientForm({ ...EMPTY_CLIENT_FORM, type: payload.type, name: payload.name, document: payload.document ?? '', email: payload.email ?? '', phone: payload.phone ?? '', address: payload.address ?? '', city: payload.city ?? '', state: payload.state ?? '', notes: payload.notes ?? '' });
    }).catch((syncError) => {
      clientSyncStartedRef.current = false;
      setError(toUserFriendlyError(syncError, 'Não foi possível sincronizar o cadastro da organização como cliente.'));
    });
  }, [draftHydrated, org?.id, existingClients, savedClientRecord, selectedClientId, user.uid]);


  // Keep modality aligned with selected family
  const handleSelectFamily = (family: 'avaliacao' | 'vistoria' | 'pericia') => {
    const defaultModality: JobModality =
      family === 'avaliacao'
        ? propertyForm.category === 'rural'
          ? 'avaliacao_rural'
          : 'avaliacao_urbana'
        : family === 'pericia'
          ? 'pericia'
          : 'vistoria_constatacao';
    setJobForm((prev) => ({
      ...prev,
      family,
      modality: defaultModality,
      purpose:
        family === 'avaliacao'
          ? 'Determinação do valor de mercado'
          : family === 'pericia'
            ? 'Análise pericial de engenharia'
            : 'Registro técnico das condições físicas',
    }));
  };

  const activeClient =
    savedClientRecord ??
    existingClients.find((c) => c.id === selectedClientId) ??
    null;
  const activeProperty =
    savedPropertyRecord ??
    existingProperties.find((p) => p.id === selectedPropertyId) ??
    null;
  const jobFamilyLabel =
    jobForm.family === 'avaliacao' ? 'Avaliação' : jobForm.family === 'pericia' ? 'Perícia' : 'Vistoria';

  const lookupOrganizationCep = async (rawCep: string) => {
    const cep = rawCep.replace(/\\D/g, '');
    if (cep.length !== 8) return;
    setLookingUpCep(true);
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      if (!response.ok) throw new Error('Não foi possível consultar o CEP.');
      const result = await response.json();
      if (result.erro) throw new Error('CEP não encontrado. Confira os números informados.');
      setOrgForm((current) => ({ ...current, address: result.logradouro || current.address, neighborhood: result.bairro || current.neighborhood, city: result.localidade || current.city, state: result.uf || current.state }));
      setInfoMessage('Endereço localizado pelo CEP. Confira o número e o complemento.');
    } catch (lookupError) {
      setError(lookupError instanceof Error ? lookupError.message : 'Falha ao consultar o CEP.');
    } finally { setLookingUpCep(false); }
  };

  const locateOrganizationAddress = () => {
    if (!navigator.geolocation) { setError('Este navegador não oferece suporte à localização automática.'); return; }
    setLocatingAddress(true);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const query = new URLSearchParams({ format: 'jsonv2', lat: String(coords.latitude), lon: String(coords.longitude), zoom: '18', addressdetails: '1' });
        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${query.toString()}`);
        if (!response.ok) throw new Error('Não foi possível localizar o endereço.');
        const result = await response.json(), address = result.address ?? {};
        setOrgForm((current) => ({ ...current, address: [address.road, address.house_number].filter(Boolean).join(', ') || current.address, neighborhood: address.suburb || address.neighbourhood || current.neighborhood, city: address.city || address.town || address.village || current.city, state: address.state_code?.replace(/^BR-/, '') || current.state, zipCode: address.postcode || current.zipCode }));
        setInfoMessage('Localização identificada. Confira e ajuste o endereço antes de salvar.');
      } catch (err) { setError(err instanceof Error ? err.message : 'Falha ao identificar o endereço.'); }
      finally { setLocatingAddress(false); }
    }, (err) => { setLocatingAddress(false); setError(err.code === err.PERMISSION_DENIED ? 'Permita o acesso à localização no navegador para preencher o endereço.' : 'Não foi possível obter sua localização. Informe o endereço manualmente.'); }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  };

  const persistStepProgress = async (targetOrgId: string, nextStep: OnboardingStepNumber) => {
    try {
      await updateOrganization(targetOrgId, { onboardingStep: nextStep });
    } catch {
      // Draft local already persisted; non-blocking if secondary step counter update fails.
    }
  };

  // --- Step 1 Submit ---
  const handleStep1Submit = async () => {
    setError(null);
    setInfoMessage(null);
    const name = orgForm.name.trim();
    if (name.length < 2) {
      setError('Informe o nome da empresa ou sua identificação profissional.');
      return;
    }
    setBusy(true);
    try {
      let organizationToSync: Organization | null = org;
      if (org) {
        if (demoFilledSteps.has(1)) {
          await persistStepProgress(org.id, 2);
          setInfoMessage('Os dados fictícios permaneceram apenas na prévia. Sua organização existente foi preservada sem alterações.');
          setStep(2);
          return;
        }
        await updateOrganization(org.id, {
          name,
          cnpj: orgForm.cnpj || undefined,
          city: orgForm.city || undefined,
          state: orgForm.state || undefined,
          address: orgForm.address || undefined,
          zipCode: orgForm.zipCode || undefined,
          neighborhood: orgForm.neighborhood || undefined,
          phone: orgForm.phone || undefined,
          email: orgForm.email || undefined,
          technicalResponsible: orgForm.technicalResponsible || undefined,
          professionalRegistration: orgForm.professionalRegistration || undefined,
          onboardingStep: 2,
        });
        const updatedOrg: Organization = {
          ...org,
          name,
          cnpj: orgForm.cnpj || undefined,
          city: orgForm.city || undefined,
          state: orgForm.state.toUpperCase() || undefined,
          address: orgForm.address || undefined,
          zipCode: orgForm.zipCode || undefined,
          neighborhood: orgForm.neighborhood || undefined,
          phone: orgForm.phone || undefined,
          email: orgForm.email || undefined,
          technicalResponsible: orgForm.technicalResponsible || undefined,
          professionalRegistration: orgForm.professionalRegistration || undefined,
          onboardingStep: 2,
        };
        organizationToSync = updatedOrg;
        setOrg(updatedOrg);
        onOrgCreatedOrUpdated(updatedOrg);
      } else {
        // The RPC atomically validates the invitation, creates the organization,
        // assigns the first administrator and marks the invitation as accepted.
        // Set local/parent state immediately after the RPC succeeds: if the
        // following profile update fails, retrying step 1 updates this org
        // instead of attempting to consume the one-time invitation twice.
        const created = await acceptPlatformInvitation({
          token: platformInvitationToken ?? undefined,
          name,
          cnpj: orgForm.cnpj || undefined,
          city: orgForm.city || undefined,
          state: orgForm.state || undefined,
          isDemo: demoFilledSteps.has(1),
        });
        setOrg(created);

        await updateOrganization(created.id, {
          address: orgForm.address || undefined,
          zipCode: orgForm.zipCode || undefined,
          neighborhood: orgForm.neighborhood || undefined,
          phone: orgForm.phone || undefined,
          email: orgForm.email || undefined,
          technicalResponsible: orgForm.technicalResponsible || undefined,
          professionalRegistration: orgForm.professionalRegistration || undefined,
          onboardingCompleted: false,
          onboardingStep: 2,
        });
        const initializedOrg: Organization = {
          ...created,
          address: orgForm.address || undefined,
          zipCode: orgForm.zipCode || undefined,
          neighborhood: orgForm.neighborhood || undefined,
          phone: orgForm.phone || undefined,
          email: orgForm.email || undefined,
          technicalResponsible: orgForm.technicalResponsible || undefined,
          professionalRegistration: orgForm.professionalRegistration || undefined,
          onboardingCompleted: false,
          onboardingStep: 2,
        };
        organizationToSync = initializedOrg;
        setOrg(initializedOrg);
        onOrgCreatedOrUpdated(initializedOrg);
      }
      if (organizationToSync) {
        const normalizedDocument = orgForm.cnpj.replace(/\\D/g, '');
        const matchingClient = existingClients.find((item) => normalizedDocument && item.document?.replace(/\\D/g, '') === normalizedDocument)
          ?? existingClients.find((item) => item.name.trim().toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
        const clientPayload = {
          type: orgForm.documentType === 'CPF' || (!orgForm.documentType && normalizedDocument.length > 0 && normalizedDocument.length <= 11) ? 'PF' as const : 'PJ' as const,
          name, document: orgForm.cnpj.trim() || undefined, email: orgForm.email.trim() || undefined, phone: orgForm.phone.trim() || undefined,
          address: orgForm.address.trim() || undefined, city: orgForm.city.trim() || undefined, state: orgForm.state.trim().toUpperCase() || undefined,
          notes: orgForm.technicalResponsible.trim() ? `Representante/responsável principal: ${orgForm.technicalResponsible.trim()}` : undefined,
          ...(demoFilledSteps.has(1) ? { isDemo: true } : {}),
        };
        clientSyncStartedRef.current = true;
        const clientId = await saveClient(organizationToSync.id, clientPayload, matchingClient?.id);
        const synchronizedClient: Client = { id: clientId, organizationId: organizationToSync.id, ...clientPayload, createdBy: user.uid };
        setSavedClientRecord(synchronizedClient); setSelectedClientId(clientId); setClientMode('existing');
        setClientForm({ ...EMPTY_CLIENT_FORM, type: clientPayload.type, name, document: clientPayload.document ?? '', email: clientPayload.email ?? '', phone: clientPayload.phone ?? '', address: clientPayload.address ?? '', city: clientPayload.city ?? '', state: clientPayload.state ?? '', notes: clientPayload.notes ?? '' });
      }
      if (!demoFilledSteps.has(1) && !propertyForm.city && orgForm.city) {
        setPropertyForm((p) => ({
          ...p,
          city: orgForm.city,
          state: orgForm.state.toUpperCase(),
        }));
      }
      setStep(2);
    } catch (err) {
      console.error('[Onboarding] Erro na etapa 1:', err);
      setError(toUserFriendlyError(err, 'Não foi possível salvar os dados da empresa.'));
    } finally {
      setBusy(false);
    }
  };

  // --- Step 2 Confirm ---
  const handleStep2Continue = async () => {
    setError(null);
    if (!org) {
      setStep(1);
      return;
    }
    const ok = await verifyMembershipNow(org.id);
    if (!ok) return;
    await persistStepProgress(org.id, 4);
    setStep(4);
  };

  // --- Step 3 Submit (Client) ---
  const handleStep3Submit = async () => {
    setError(null);
    if (!org) {
      setError('Cadastre ou selecione uma organização primeiro.');
      return;
    }
    if (clientMode === 'existing') {
      const found = existingClients.find((c) => c.id === selectedClientId);
      if (!found) {
        setError('Selecione um cliente existente ou cadastre um novo.');
        return;
      }
      setSavedClientRecord(found);
      await persistStepProgress(org.id, 4);
      setStep(4);
      return;
    }
    const clientValidationError = validateClientForm(clientForm);
    if (clientValidationError) {
      setError(clientValidationError);
      return;
    }
    setBusy(true);
    try {
      const isDemoClient =
        demoFilledSteps.has(3) ||
        clientForm.name.toUpperCase().includes(DEMO_PREFIX) ||
        clientForm.notes.includes(DEMO_DATA_ORIGIN);
      const payload = {
        type: clientForm.type,
        name: clientForm.name.trim().slice(0, 180),
        document: clientForm.document.trim() || undefined,
        email: clientForm.email.trim() || undefined,
        phone: clientForm.phone.trim() || undefined,
        address: clientForm.address.trim() || undefined,
        city: clientForm.city.trim() || undefined,
        state: clientForm.state.trim().toUpperCase() || undefined,
        notes: clientForm.notes.trim() || undefined,
        ...(isDemoClient ? { isDemo: true } : {}),
      };
      // Never overwrite an unrelated real record when saving demo data
      const existingClientId =
        savedClientRecord?.id &&
        (!isDemoClient || Boolean(savedClientRecord.isDemo)) &&
        !existingClients.some((c) => c.id === savedClientRecord.id && c.id !== selectedClientId)
          ? savedClientRecord.id
          : undefined;
      const clientId = await saveClient(org.id, payload, existingClientId);
      const record: Client = {
        id: clientId,
        ...payload,
        createdBy: user.uid,
      };
      setSavedClientRecord(record);
      setSelectedClientId(clientId);
      await persistStepProgress(org.id, 4);
      setStep(4);
    } catch (err) {
      console.error('[Onboarding] Erro ao cadastrar cliente:', err);
      setError(toUserFriendlyError(err, 'Não foi possível salvar o primeiro cliente.'));
    } finally {
      setBusy(false);
    }
  };

  // --- Step 4 Submit (Property) ---
  const handleStep4Submit = async () => {
    setError(null);
    if (!org) {
      setError('Cadastre ou selecione uma organização primeiro.');
      return;
    }
    if (propertyMode === 'existing') {
      const found = existingProperties.find((p) => p.id === selectedPropertyId);
      if (!found) {
        setError('Selecione um imóvel existente ou cadastre um novo.');
        return;
      }
      if (found.projectId && selectedProjectId && found.projectId !== selectedProjectId) {
        setError('O imóvel selecionado já pertence a outro projeto. Escolha o projeto correspondente.');
        return;
      }
      if (found.projectId) {
        setSelectedProjectId(found.projectId);
      } else if (selectedProjectId) {
        const { id: _propertyId, createdBy: _createdBy, createdAt: _createdAt, updatedAt: _updatedAt, ...propertyData } = found;
        try {
          await saveProperty(org.id, { ...propertyData, projectId: selectedProjectId }, found.id);
          setSavedPropertyRecord({ ...found, projectId: selectedProjectId });
        } catch (err) {
          setError(toUserFriendlyError(err, 'Não foi possível vincular o imóvel ao projeto selecionado.'));
          return;
        }
      }
      setSavedPropertyRecord((current) => current ?? found);
      if (!jobForm.title.trim()) {
        setJobForm((prev) => ({
          ...prev,
          title: `${jobFamilyLabel} — ${found.title}`,
        }));
      }
      await persistStepProgress(org.id, 5);
      setStep(5);
      return;
    }
    const city = propertyForm.city.trim();
    const state = propertyForm.state.trim().toUpperCase();
    const computedTitle =
      propertyForm.title.trim() ||
      `${propertyForm.propertyType}${propertyForm.address.trim() ? ` — ${propertyForm.address.trim().slice(0, 60)}` : city ? ` — ${city}` : ''}`;

    if (computedTitle.length < 2) {
      setError('Informe o tipo ou uma identificação para o imóvel.');
      return;
    }
    if (!city || !state) {
      setError('Informe a cidade e o estado (UF) do imóvel.');
      return;
    }
    if (!/^[A-Z]{2}$/.test(state)) {
      setError('Informe uma UF válida com duas letras (ex.: RS, SP ou SC).');
      return;
    }
    setBusy(true);
    try {
      const isDemoProperty =
        demoFilledSteps.has(4) ||
        computedTitle.toUpperCase().includes(DEMO_PREFIX) ||
        propertyForm.notes.includes(DEMO_DATA_ORIGIN);
      const payload = {
        title: computedTitle.slice(0, 180),
        category: propertyForm.category,
        propertyType: propertyForm.propertyType.trim().slice(0, 80) || 'Imóvel',
        purpose: propertyForm.purpose.trim() || undefined,
        ownerName: propertyForm.ownerName.trim() || undefined,
        address: propertyForm.address.trim() || undefined,
        city: city.slice(0, 100),
        state: state.slice(0, 10),
        zipCode: propertyForm.zipCode.trim() || undefined,
        landArea: parseOptionalNumber(propertyForm.landArea),
        builtArea: parseOptionalNumber(propertyForm.builtArea),
        usefulArea: parseOptionalNumber(propertyForm.usefulArea),
        matricula: propertyForm.matricula.trim() || undefined,
        notes: propertyForm.notes.trim() || undefined,
        clientId: activeClient?.id || undefined,
        projectId: selectedProjectId || undefined,
        requesterName: activeClient?.name || undefined,
        onboardingCompleted: true,
        onboardingStep: 5,
        ...(isDemoProperty ? { isDemo: true } : {}),
      };
      // Never overwrite a real property when saving demo data
      const existingPropId =
        savedPropertyRecord?.id && (!isDemoProperty || Boolean(savedPropertyRecord.isDemo))
          ? savedPropertyRecord.id
          : undefined;
      const propertyId = await saveProperty(org.id, payload, existingPropId);
      const record: Property = {
        id: propertyId,
        ...payload,
        createdBy: user.uid,
      };
      setSavedPropertyRecord(record);
      setSelectedPropertyId(propertyId);
      if (!jobForm.title.trim()) {
        const modality: JobModality =
          jobForm.family === 'avaliacao'
            ? propertyForm.category === 'rural'
              ? 'avaliacao_rural'
              : 'avaliacao_urbana'
            : jobForm.family === 'pericia'
              ? 'pericia'
              : jobForm.modality;
        setJobForm((prev) => ({
          ...prev,
          modality,
          title: `${jobFamilyLabel} — ${record.title}`,
        }));
      }
      await persistStepProgress(org.id, 5);
      setStep(5);
    } catch (err) {
      console.error('[Onboarding] Erro ao cadastrar imóvel:', err);
      setError(toUserFriendlyError(err, 'Não foi possível salvar o primeiro imóvel.'));
    } finally {
      setBusy(false);
    }
  };

  // --- Step 5 Submit (Operation / Job) ---
  const handleStep5Submit = async () => {
    setError(null);
    if (!org) {
      setError('Cadastre ou selecione uma organização primeiro.');
      return;
    }
    const defaultTitle = `${MODALITY_LABELS[jobForm.modality]} — ${activeProperty?.title || activeClient?.name || 'Primeiro trabalho'}`;
    const title = (jobForm.title.trim() || defaultTitle).slice(0, 200);
    if (title.length < 2) {
      setError('Informe um título para a primeira operação.');
      return;
    }
    setBusy(true);
    try {
      const isDemoJob =
        demoFilledSteps.has(5) ||
        title.toUpperCase().includes(DEMO_PREFIX) ||
        jobForm.notes.includes(DEMO_DATA_ORIGIN);
      const payload = {
        title,
        modality: jobForm.modality,
        status: 'planejamento' as const,
        clientId: activeClient?.id || undefined,
        propertyId: activeProperty?.id || undefined,
        projectId: selectedProjectId || activeProperty?.projectId || undefined,
        purpose: jobForm.purpose.trim().slice(0, 200) || undefined,
        objective: jobForm.objective.trim().slice(0, 300) || undefined,
        referenceDate: new Date().toISOString().slice(0, 10),
        valuationMethod:
          jobForm.family === 'avaliacao' ? jobForm.valuationMethod : undefined,
        notes: jobForm.notes.trim().slice(0, 2000) || undefined,
        ...(isDemoJob ? { isDemo: true } : {}),
      };
      // Never overwrite a real job when saving demo data
      const existingJobId =
        savedJobRecord?.id && (!isDemoJob || Boolean(savedJobRecord.isDemo))
          ? savedJobRecord.id
          : !isDemoJob
            ? savedJobId || undefined
            : undefined;
      const jobId = await saveJob(org.id, payload, existingJobId);
      const record: TechnicalJob = {
        id: jobId,
        ...payload,
        createdBy: user.uid,
      };
      setSavedJobId(jobId);
      setSavedJobRecord(record);
      await persistStepProgress(org.id, 6);
      setStep(6);
    } catch (err) {
      console.error('[Onboarding] Erro ao criar trabalho:', err);
      setError(toUserFriendlyError(err, 'Não foi possível criar a primeira operação.'));
    } finally {
      setBusy(false);
    }
  };

  // --- Step 6 File Upload ---
  const handleUploadDocument = async (file: File | null) => {
    if (!file || !org) return;
    if (!activeProperty) {
      setError('Para anexar documentos, conclua antes o cadastro do imóvel na etapa 4.');
      return;
    }
    setError(null);
    setInfoMessage(null);
    setUploadingDoc(true);
    try {
      const tempItemId = `onb_${Date.now().toString(36)}`;
      const stored = await uploadOriginalFile({
        orgId: org.id,
        propertyId: activeProperty.id,
        kind: 'documents',
        itemId: tempItemId,
        file,
      });
      const scopeLabel = docScope === 'trabalho' ? 'Trabalho técnico' : 'Imóvel';
      const displayName = (docLabel.trim() || file.name).slice(0, 200);
      const docId = await createPropertyDocument(org.id, activeProperty.id, {
        name: displayName,
        category: docCategory,
        conferenceStatus: 'pendente',
        statementNature: 'informacao_documental',
        sourceOrigin: `Onboarding (${scopeLabel})`,
        notes: `Documento inicial vinculado ao escopo: ${scopeLabel}.`,
        jobId: docScope === 'trabalho' ? savedJobRecord?.id || savedJobId || undefined : undefined,
        originalFileName: stored.originalFileName,
        mimeType: stored.mimeType,
        fileSizeBytes: stored.fileSizeBytes,
        sha256: stored.sha256,
        storageBackend: stored.storageBackend,
        storagePath: stored.storagePath,
      });
      setAttachedDocs((prev) => [
        ...prev,
        {
          id: docId,
          name: `${displayName} (${formatFileSize(stored.fileSizeBytes)})`,
          category: docCategory,
          scope: docScope,
          storageBackend: stored.storageBackend,
        },
      ]);
      setDocLabel('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setInfoMessage(`"${displayName}" anexado com sucesso.`);
    } catch (err) {
      console.error('[Onboarding] Erro ao anexar documento:', err);
      setError(toUserFriendlyError(err, 'Não foi possível enviar o documento selecionado.'));
    } finally {
      setUploadingDoc(false);
    }
  };

  // --- Step 7 Finish ---
  const handleFinish = async () => {
    setError(null);
    if (!org) {
      setStep(1);
      return;
    }
    setBusy(true);
    try {
      await updateOrganization(org.id, {
        onboardingCompleted: true,
        onboardingStep: 7,
      });
      const completedOrg: Organization = {
        ...org,
        onboardingCompleted: true,
        onboardingStep: 7,
      };
      clearOnboardingDraft(user.uid);
      await deleteOnboardingDraftFromServer(user.uid).catch((draftError) =>
        console.warn('[Onboarding] Não foi possível limpar o rascunho remoto após concluir:', draftError),
      );
      onComplete(completedOrg, savedJobRecord);
    } catch (err) {
      console.error('[Onboarding] Erro ao concluir configuração:', err);
      setError(toUserFriendlyError(err, 'Não foi possível concluir a configuração inicial.'));
    } finally {
      setBusy(false);
    }
  };

  const handlePause = async () => {
    if (!org) return;
    await persistStepProgress(org.id, step);
    onPauseToDashboard?.({ ...org, onboardingStep: step });
  };

  const handleFillDemoForCurrentStep = async () => {
    setError(null);
    if (step === 1) {
      const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
      const companyNames = ['Engenharia e Avaliações', 'Núcleo Técnico Imobiliário', 'Perícias e Consultoria', 'Avalia Sul Engenharia'];
      const responsibleNames = ['Marcos Vinícius Andrade', 'Fernanda Costa Ribeiro', 'Rafael Martins Lopes', 'Juliana Pereira Duarte'];
      const responsibleName = responsibleNames[Math.floor(Math.random() * responsibleNames.length)];
      setOrgForm({
        ...demoData.step1OrgForm,
        name: `${DEMO_PREFIX} ${companyNames[Math.floor(Math.random() * companyNames.length)]} ${suffix}`,
        documentType: 'CNPJ',
        phone: '(51) 3000-0000',
        email: `empresa.demo.${suffix.toLowerCase()}@example.invalid`,
        address: 'Rua de Demonstração, 100 — endereço fictício',
        zipCode: '',
        neighborhood: 'Centro Histórico',
        city: 'Porto Alegre',
        state: 'RS',
        technicalResponsible: `${DEMO_PREFIX} ${responsibleName}`,
        professionalRegistration: `DEMO-CREA-RS ${suffix}`,
      });
      markDemoStep(1);
      setInfoMessage(
        org
          ? 'Dados [DEMO] preenchidos apenas localmente. A organização existente não será sobrescrita.'
          : 'Empresa [DEMO] fictícia preenchida. A conta autenticada, o e-mail do convite e o vínculo real permanecem inalterados.',
      );
      return;
    }
    if (step === 2) {
      const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
      const names = ['Marcos Vinícius Andrade', 'Fernanda Costa Ribeiro', 'Rafael Martins Lopes', 'Juliana Pereira Duarte'];
      setDemoResponsibleIdentity({
        displayName: `${DEMO_PREFIX} ${names[Math.floor(Math.random() * names.length)]}`,
        email: `responsavel.demo.${suffix.toLowerCase()}@example.invalid`,
        registrationNumber: `DEMO-CREA-RS ${suffix}`,
        formation: 'Engenharia Civil — perfil demonstrativo, sem habilitação profissional real',
        note: 'Identidade fictícia para testes. Não representa profissional habilitado nem substitui ART/RRT.',
      });
      setDemoResponsiblePreview(true);
      markDemoStep(2);
      setInfoMessage('Responsável [DEMO] fictício gerado. A identidade autenticada e o vínculo do convite não foram modificados.');
      return;
    }
    if (step === 3) {
      setClientMode('new');
      setSelectedClientId('');
      if (savedClientRecord && existingClients.some((item) => item.id === savedClientRecord.id)) {
        setSavedClientRecord(null);
      }
      const nextClient =
        clientForm.type === 'PJ' ? demoData.step3ClientFormPJ : demoData.step3ClientFormPF;
      const clientSuffix = Math.random().toString(36).slice(2, 7).toUpperCase();
      const demoClient = {
        ...nextClient,
        name: `${DEMO_PREFIX} ${nextClient.type === 'PJ' ? 'Empresa Cliente' : 'Cliente Demonstrativo'} ${clientSuffix}`,
        document: '',
        email: `cliente.demo.${clientSuffix.toLowerCase()}@example.invalid`,
        notes: `${DEMO_PREFIX} Dados fictícios para validação do sistema. Não utilizar como identificação real.`,
      };
      setClientForm({ ...EMPTY_CLIENT_FORM, ...demoClient });
      markDemoStep(3);
      setInfoMessage(
        `Cliente ${nextClient.type} fictício preenchido (${DEMO_PREFIX}). Nada foi salvo ainda — revise e clique em "Salvar cliente e avançar".`,
      );
      return;
    }
    if (step === 4) {
      setPropertyMode('new');
      setSelectedPropertyId('');
      if (savedPropertyRecord && existingProperties.some((item) => item.id === savedPropertyRecord.id)) {
        setSavedPropertyRecord(null);
      }
      const city = propertyForm.city.trim() || orgForm.city.trim();
      const state = propertyForm.state.trim() || orgForm.state.trim();
      if (!city || !state) {
        setError('Informe a cidade e a UF da empresa na etapa Empresa antes de buscar um imóvel real para teste.');
        return;
      }
      if (!org?.id) {
        setError('Salve primeiro os dados da empresa para buscar um imóvel real de teste.');
        return;
      }
      setLoadingDemoProperty(true);
      try {
        const listing = await fetchRandomRealDemoProperty({
          orgId: org.id,
          city,
          state,
          propertyType: propertyForm.propertyType || 'Apartamento',
          category: propertyForm.category,
        });
        setPropertyForm((current) => ({
          ...current,
          title: `[DEMO] ${listing.title}`,
          propertyType: listing.propertyType || current.propertyType,
          category: listing.category,
          address: listing.address || '',
          city: listing.city,
          state: listing.state,
          zipCode: listing.zipCode || '',
          landArea: '',
          builtArea: '',
          usefulArea: String(listing.area),
          ownerName: '',
          matricula: '',
          notes: buildRealDemoPropertyProvenance(listing),
        }));
        markDemoStep(4);
        setInfoMessage(
          `Anúncio real selecionado aleatoriamente em ${listing.source.name}. Preço anunciado: ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(listing.totalPrice)}. Fonte e limitações registradas nas observações. Revise antes de salvar.`,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Não foi possível encontrar um anúncio real para teste.');
      } finally {
        setLoadingDemoProperty(false);
      }
      return;
    }
    if (step === 5) {
      const nextJob =
        jobForm.family === 'vistoria'
          ? demoData.step5JobFormInspection
          : jobForm.family === 'pericia'
            ? {
                ...demoData.step5JobFormValuation,
                family: 'pericia' as const,
                modality: 'pericia' as JobModality,
                purpose: 'Análise pericial de engenharia',
              }
            : demoData.step5JobFormValuation;
      setJobForm(nextJob);
      markDemoStep(5);
      setInfoMessage(
        `Dados fictícios de ${jobForm.family === 'vistoria' ? 'vistoria' : jobForm.family === 'pericia' ? 'perícia' : 'avaliação'} preenchidos (${DEMO_PREFIX}). Revise e clique em "Criar trabalho e avançar".`,
      );
      return;
    }
    if (step === 6) {
      setDocScope(demoData.step6DocumentForm.scope);
      setDocCategory(demoData.step6DocumentForm.category);
      setDocLabel(demoData.step6DocumentForm.label);
      setStagedDemoDocs(demoData.step6DocumentForm.previewDocs);
      runIdempotentCatalogSync();
      const selectedImages = resolveDemoScenarioImages();
      setStagedDemoImages(selectedImages);
      markDemoStep(6);
      setInfoMessage(
        `Metadados fictícios e ${selectedImages.length} imagem(ns) ilustrativa(s) preparados localmente. Nenhum arquivo binário ou Base64 foi gravado no banco.`,
      );
      return;
    }
    setDemoReviewPreview(true);
    markDemoStep(7);
    setInfoMessage(
      'Modo de revisão de demonstração ativado. Você pode baixar um PDF de demonstração identificado antes de concluir.',
    );
  };

  const handlePersistStagedDemoDocs = async () => {
    if (!org || !activeProperty || stagedDemoDocs.length === 0) {
      setError('Para gravar metadados de demonstração, conclua antes o cadastro do imóvel (etapa 4).');
      return;
    }
    setError(null);
    setSavingDemoDocs(true);
    try {
      const existingDemoDocIds = new Set(attachedDocs.map((doc) => doc.id));
      const pendingDemoDocs = stagedDemoDocs.filter((item) => !existingDemoDocIds.has(item.id));
      if (pendingDemoDocs.length === 0) {
        setStagedDemoDocs([]);
        setInfoMessage('Os documentos de demonstração já estão registrados; nenhum novo registro foi criado.');
        return;
      }
      const persisted: OnboardingAttachedDocSummary[] = [];
      for (const item of pendingDemoDocs) {
        const docId = await createPropertyDocument(org.id, activeProperty.id, {
          name: item.name,
          category: item.category,
          conferenceStatus: 'pendente',
          statementNature: 'informacao_documental',
          sourceOrigin: DEMO_DATA_ORIGIN,
          storageBackend: 'metadata_only',
          notes: `${DEMO_DOCUMENT_BANNER}. Registro ilustrativo de metadados sem arquivo oficial.`,
          isDemo: true,
        }, item.id);
        persisted.push({ ...item, id: docId });
      }
      setAttachedDocs((prev) => {
        const byId = new Map(prev.map((doc) => [doc.id, doc]));
        for (const doc of persisted) byId.set(doc.id, doc);
        return Array.from(byId.values());
      });
      setStagedDemoDocs([]);
      setInfoMessage(`${persisted.length} documento(s) de demonstração (metadata_only) registrado(s) com isDemo: true.`);
    } catch (err) {
      console.error('[Onboarding] Erro ao registrar documentos demo:', err);
      setError(toUserFriendlyError(err, 'Não foi possível registrar os metadados de demonstração.'));
    } finally {
      setSavingDemoDocs(false);
    }
  };

  const handleDownloadDemoPdf = async () => {
    setError(null);
    setSavingDemoPdf(true);
    try {
      const report = buildDemoReportDraft(demoScenario);
      const selectedImages =
        stagedDemoImages.length > 0 ? stagedDemoImages : resolveDemoScenarioImages();
      const photos = await buildJobPhotosFromDemoCatalog(selectedImages, {
        takenDate: new Date().toISOString().slice(0, 10),
        includeDataUrls: true,
      });
      const pdf = await generateTechnicalReportPdf({
        organization: demoFilledSteps.has(1) ? demoScenario.organization : org ?? demoScenario.organization,
        job: savedJobRecord?.isDemo ? savedJobRecord : demoScenario.job,
        report,
        client: activeClient?.isDemo ? activeClient : demoScenario.client,
        property: activeProperty?.isDemo ? activeProperty : demoScenario.property,
        samples: demoScenario.samples,
        calculations: [demoScenario.calculation],
        findings: demoScenario.findings,
        photos,
      });
      pdf.save('laudo-facil-demonstracao-onboarding.pdf');
      setInfoMessage(
        `PDF de demonstração gerado com ${photos.length} imagem(ns) ilustrativa(s) e tarjas permanentes de dados fictícios.`,
      );
    } catch (err) {
      console.error('[Onboarding] Falha ao gerar PDF demo:', err);
      setError('Não foi possível gerar o PDF de demonstração neste navegador.');
    } finally {
      setSavingDemoPdf(false);
    }
  };

  const currentStepIndex = Math.max(0, ONBOARDING_STEPS.findIndex((item) => item.number === step));
  const currentStepMeta = ONBOARDING_STEPS[currentStepIndex];
  const progressPercent = Math.round(((currentStepIndex + 1) / ONBOARDING_STEPS.length) * 100);

  const guideStepFields = useMemo<Record<string, unknown>>(() => {
    if (step === 1) return orgForm;
    if (step === 2) {
      return {
        name: org?.name ?? orgForm.name,
        technicalResponsible: org?.technicalResponsible ?? orgForm.technicalResponsible,
        professionalRegistration: org?.professionalRegistration ?? orgForm.professionalRegistration,
        role: member?.role ?? 'admin',
        membershipStatus: member?.status ?? 'ativo',
      };
    }
    if (step === 3) return clientForm;
    if (step === 4) return propertyForm;
    if (step === 5) return jobForm;
    if (step === 6) {
      return {
        docCount: String(attachedDocs.length),
        hasProperty: String(Boolean(activeProperty)),
        hasJob: String(Boolean(savedJobRecord || savedJobId)),
      };
    }
    return {
      hasOrg: String(Boolean(org)),
      hasClient: String(Boolean(activeClient)),
      hasProperty: String(Boolean(activeProperty)),
      hasJob: String(Boolean(savedJobRecord || savedJobId)),
      docCount: String(attachedDocs.length),
    };
  }, [
    step,
    orgForm,
    org,
    member,
    clientForm,
    propertyForm,
    jobForm,
    attachedDocs.length,
    activeProperty,
    activeClient,
    savedJobRecord,
    savedJobId,
  ]);

  const handleApplyGuideSuggestions = (
    suggestions: OnboardingFieldSuggestion[],
    selectedFields: Set<string>,
    allowOverwrite: boolean,
  ) => {
    if (step === 1) {
      const { nextForm, appliedFields } = mergeConfirmedSuggestions(
        orgForm,
        suggestions,
        selectedFields,
        allowOverwrite,
      );
      setOrgForm(nextForm);
      if (appliedFields.length > 0) {
        setInfoMessage(`${appliedFields.length} sugestão(ões) aplicada(s) aos dados da empresa. Confira antes de salvar.`);
      }
      return;
    }
    if (step === 3) {
      setClientMode('new');
      const { nextForm, appliedFields } = mergeConfirmedSuggestions(
        clientForm as unknown as Record<string, string>,
        suggestions,
        selectedFields,
        allowOverwrite,
      );
      setClientForm({
        ...clientForm,
        ...nextForm,
        type: nextForm.type === 'PJ' ? 'PJ' : 'PF',
      });
      if (appliedFields.length > 0) {
        setInfoMessage(`${appliedFields.length} sugestão(ões) aplicada(s) ao cadastro do cliente.`);
      }
      return;
    }
    if (step === 4) {
      setPropertyMode('new');
      const { nextForm, appliedFields } = mergeConfirmedSuggestions(
        propertyForm as unknown as Record<string, string>,
        suggestions,
        selectedFields,
        allowOverwrite,
      );
      setPropertyForm({
        ...propertyForm,
        ...nextForm,
        category: nextForm.category === 'rural' ? 'rural' : 'urbano',
      });
      if (appliedFields.length > 0) {
        setInfoMessage(`${appliedFields.length} sugestão(ões) aplicada(s) aos dados do imóvel.`);
      }
      return;
    }
    if (step === 5) {
      const { nextForm, appliedFields } = mergeConfirmedSuggestions(
        jobForm as unknown as Record<string, string>,
        suggestions,
        selectedFields,
        allowOverwrite,
      );
      const nextModality = (nextForm.modality || jobForm.modality) as JobModality;
      const nextFamily: 'avaliacao' | 'vistoria' | 'pericia' =
        nextModality === 'pericia' || nextModality === 'exame_tecnico'
          ? 'pericia'
          : nextModality.startsWith('vistoria')
            ? 'vistoria'
            : 'avaliacao';
      setJobForm({
        ...jobForm,
        ...nextForm,
        family: nextFamily,
        modality: nextModality,
      });
      if (appliedFields.length > 0) {
        setInfoMessage(`${appliedFields.length} sugestão(ões) aplicada(s) aos dados do trabalho.`);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      {/* Top minimal utility header */}
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-8 h-16 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-[19px] font-bold tracking-tight text-[var(--text-primary)]">
            BaseTécnica
          </span>
          <span className="hidden sm:inline text-[14px] text-[var(--text-muted)]">
            · Configuração inicial
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <ThemeSwitcher variant="compact" />
          <Button variant="ghost" size="sm" onClick={() => logOutUser()}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Sair</span>
          </Button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
        {/* Welcome heading */}
        <div className="space-y-2">
          <h1 className="font-display text-[28px] sm:text-[34px] font-bold tracking-tight leading-tight text-[var(--text-primary)]">
            Vamos preparar seu primeiro trabalho?
          </h1>
          <p className="text-[15px] sm:text-[16px] leading-relaxed text-[var(--text-secondary)] max-w-2xl">
            Antes de começar, vamos configurar sua empresa, cadastrar seu primeiro cliente e imóvel e preparar sua primeira operação. Você poderá completar as informações técnicas posteriormente.
          </p>
        </div>

        {/* Visual Progress Stepper */}
        <Card className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-semibold text-[var(--text-primary)]">
              Etapa {currentStepIndex + 1} de {ONBOARDING_STEPS.length} · {currentStepMeta.shortTitle}
            </span>
            <span className="text-[13px] font-mono tabular-nums text-[var(--text-muted)]">
              {progressPercent}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <ol className="hidden md:grid grid-cols-6 gap-2 pt-1">
            {ONBOARDING_STEPS.map((s) => {
              const completed = ONBOARDING_STEPS.indexOf(s) < currentStepIndex;
              const active = s.number === step;
              const reachable = Boolean(org) && ONBOARDING_STEPS.indexOf(s) <= Math.max(currentStepIndex, 1);
              return (
                <li key={s.number}>
                  <button
                    type="button"
                    disabled={!reachable && ONBOARDING_STEPS.indexOf(s) > currentStepIndex}
                    onClick={() => {
                      if (ONBOARDING_STEPS.indexOf(s) < currentStepIndex && (org || s.number === 1)) {
                        setError(null);
                        setInfoMessage(null);
                        setStep(s.number);
                      }
                    }}
                    className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                      active
                        ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)] font-semibold'
                        : completed
                          ? 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer'
                          : 'text-[var(--text-muted)] cursor-default'
                    }`}
                  >
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                        completed
                          ? 'bg-[var(--status-success-fg)] text-white'
                          : active
                            ? 'bg-[var(--accent-primary)] text-white'
                            : 'bg-[var(--bg-surface-subtle)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                      }`}
                    >
                      {completed ? <Check className="h-3 w-3" aria-hidden="true" /> : s.number}
                    </span>
                    <span className="text-[12px] truncate">{s.shortTitle}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </Card>

        {/* Existing org quick switcher if user has no activeOrg selected yet */}
        {!org && availableOrgs.length > 0 && onSelectOrg && (
          <Card subtle className="p-4 sm:p-5 space-y-3">
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              Ou acesse uma organização já vinculada à sua conta
            </p>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {availableOrgs.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    setOrg(o);
                    setStep(2);
                    setError(null);
                    onSelectOrg(o);
                  }}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Building2 className="h-4 w-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    <span className="font-medium text-[14px] truncate">{o.name}</span>
                  </span>
                  <span className="text-[13px] font-medium text-[var(--accent-primary-fg)] shrink-0">
                    Acessar
                  </span>
                </button>
              ))}
            </div>
          </Card>
        )}

        {error && (
          <AlertBanner tone="error" onClose={() => setError(null)}>
            {error}
          </AlertBanner>
        )}
        {infoMessage && (
          <AlertBanner tone="success" onClose={() => setInfoMessage(null)}>
            {infoMessage}
          </AlertBanner>
        )}

        {/* Active step card */}
        <Card className="p-5 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <div className="space-y-1 min-w-0 flex-1">
              <h2 className="font-display text-[21px] sm:text-[23px] font-semibold text-[var(--text-primary)]">
                {currentStepMeta.title}
              </h2>
              <p className="text-[14px] sm:text-[15px] text-[var(--text-secondary)]">
                {currentStepMeta.description}
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy || uploadingDoc || savingDemoDocs || loadingDemoProperty}
              onClick={handleFillDemoForCurrentStep}
              className="shrink-0"
              data-testid={`fill-demo-step-${step}`}
            >
              {loadingDemoProperty ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FlaskConical className="h-4 w-4 text-[var(--accent-primary-fg)]" aria-hidden="true" />}
              {loadingDemoProperty ? 'Buscando imóvel real…' : 'Preencher com dados de teste'}
            </Button>
          </div>

          {/* STEP 1 — Empresa */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <Field label="Nome da empresa ou atuação profissional" htmlFor="onb-org-name" required>
                    <Input
                      id="onb-org-name"
                      value={orgForm.name}
                      onChange={(e) => setOrgForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Ex.: Engenharia & Avaliações Silva Ltda."
                    />
                  </Field>
                </div>
                <Field label="Tipo de documento" htmlFor="onb-org-document-type">
                  <Select
                    id="onb-org-document-type"
                    value={orgForm.documentType ?? ''}
                    onChange={(e) => setOrgForm((p) => ({
                      ...p,
                      documentType: e.target.value as 'CNPJ' | 'CPF' | '',
                      cnpj: '',
                    }))}
                  >
                    <option value="">Selecione CNPJ ou CPF...</option>
                    <option value="CNPJ">CNPJ — Pessoa Jurídica</option>
                    <option value="CPF">CPF — Pessoa Física / profissional autônomo</option>
                  </Select>
                </Field>
                {orgForm.documentType && (
                  <Field
                    label={orgForm.documentType === 'CNPJ' ? 'CNPJ da empresa' : 'CPF do profissional'}
                    htmlFor="onb-org-cnpj"
                  >
                    <Input
                      id="onb-org-cnpj"
                      value={orgForm.cnpj}
                      onChange={(e) => setOrgForm((p) => ({ ...p, cnpj: e.target.value }))}
                      placeholder={orgForm.documentType === 'CNPJ' ? '00.000.000/0000-00' : '000.000.000-00'}
                      inputMode="numeric"
                      maxLength={orgForm.documentType === 'CNPJ' ? 18 : 14}
                      className="font-mono"
                    />
                  </Field>
                )}
                <Field label="Telefone comercial" htmlFor="onb-org-phone">
                  <Input
                    id="onb-org-phone"
                    value={orgForm.phone}
                    onChange={(e) => setOrgForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="(11) 99999-0000"
                  />
                </Field>
                <Field label="E-mail comercial" htmlFor="onb-org-email">
                  <Input
                    id="onb-org-email"
                    type="email"
                    value={orgForm.email}
                    onChange={(e) => setOrgForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="contato@escritorio.com.br"
                  />
                </Field>
                <div className="sm:col-span-2 flex flex-wrap items-end gap-3">
                  <div className="w-full sm:w-44">
                    <Field label="CEP" htmlFor="onb-org-cep">
                      <Input id="onb-org-cep" value={orgForm.zipCode} onChange={(e) => { const zipCode = e.target.value.replace(/\\D/g, '').slice(0, 8); setOrgForm((p) => ({ ...p, zipCode })); if (zipCode.length === 8) void lookupOrganizationCep(zipCode); }} placeholder="00000-000" inputMode="numeric" maxLength={9} />
                    </Field>
                  </div>
                  <Button type="button" variant="secondary" disabled={lookingUpCep} onClick={() => void lookupOrganizationCep(orgForm.zipCode)}>{lookingUpCep ? 'Buscando CEP…' : 'Buscar CEP'}</Button>
                  <Button type="button" variant="secondary" disabled={locatingAddress} onClick={locateOrganizationAddress}>{locatingAddress ? 'Localizando…' : 'Usar minha localização'}</Button>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Rua / logradouro" htmlFor="onb-org-address">
                    <Input id="onb-org-address" value={orgForm.address} onChange={(e) => setOrgForm((p) => ({ ...p, address: e.target.value }))} placeholder="Preenchido automaticamente pelo CEP" />
                  </Field>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Bairro" htmlFor="onb-org-neighborhood"><Input id="onb-org-neighborhood" value={orgForm.neighborhood} onChange={(e) => setOrgForm((p) => ({ ...p, neighborhood: e.target.value }))} /></Field>
                  <Field label="Cidade" htmlFor="onb-org-city"><Input id="onb-org-city" value={orgForm.city} onChange={(e) => setOrgForm((p) => ({ ...p, city: e.target.value }))} placeholder="Porto Alegre" /></Field>
                  <Field label="UF" htmlFor="onb-org-state"><Input id="onb-org-state" maxLength={2} value={orgForm.state} onChange={(e) => setOrgForm((p) => ({ ...p, state: e.target.value.toUpperCase() }))} placeholder="RS" className="font-mono uppercase" /></Field>
                </div>
                <Field label="Representante principal da empresa/profissional" htmlFor="onb-org-rt">
                  <Input
                    id="onb-org-rt"
                    value={orgForm.technicalResponsible}
                    onChange={(e) =>
                      setOrgForm((p) => ({ ...p, technicalResponsible: e.target.value }))
                    }
                    placeholder="Nome completo do representante principal"
                  />
                </Field>
                <Field label="Registro profissional CREA/CAU (opcional)" htmlFor="onb-org-reg">
                  <Input
                    id="onb-org-reg"
                    value={orgForm.professionalRegistration}
                    onChange={(e) =>
                      setOrgForm((p) => ({ ...p, professionalRegistration: e.target.value }))
                    }
                    placeholder="Ex.: CREA-SP 5060000000"
                    className="font-mono"
                  />
                </Field>
              </div>
            </div>
          )}

          {/* STEP 2 — Responsável */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <UserCheck className="h-5 w-5 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                    <span className="font-semibold text-[16px]">Vínculo da conta autenticada</span>
                  </div>
                  {verifyingMember ? (
                    <StatusBadge tone="info">Verificando acesso...</StatusBadge>
                  ) : member?.status === 'ativo' ? (
                    <StatusBadge tone="success">Vínculo ativo</StatusBadge>
                  ) : (
                    <StatusBadge tone="warning">Aguardando confirmação</StatusBadge>
                  )}
                </div>

                <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-3 text-[14px]">
                  <div>
                    <dt className="text-[var(--text-muted)]">Organização vinculada</dt>
                    <dd className="font-medium text-[var(--text-primary)]">{org?.name ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Papel atribuído</dt>
                    <dd className="font-medium text-[var(--text-primary)]">
                      {member ? `${ROLE_LABELS[member.role]} (${member.role})` : 'Administrador (admin)'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">Nome</dt>
                    <dd className="font-medium text-[var(--text-primary)]">
                      {member?.displayName || user.displayName || 'Usuário'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--text-muted)]">E-mail</dt>
                    <dd className="font-medium text-[var(--text-primary)] break-all">
                      {member?.email || user.email || '—'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[var(--text-muted)]">Identificador da conta (UID)</dt>
                    <dd className="font-mono text-[13px] text-[var(--text-secondary)] break-all">
                      {user.uid}
                    </dd>
                  </div>
                </dl>
              </div>

              {memberError && (
                <AlertBanner tone="error">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>{memberError}</span>
                    {org && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={verifyingMember}
                        onClick={() => void verifyMembershipNow(org.id)}
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Tentar novamente
                      </Button>
                    )}
                  </div>
                </AlertBanner>
              )}

              <div className="flex items-start gap-2.5 text-[14px] text-[var(--text-secondary)]">
                <ShieldCheck className="h-5 w-5 text-[var(--status-success-fg)] shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  Seus dados ficam isolados nesta organização. As próximas etapas só são liberadas depois que o vínculo ativo é confirmado com segurança.
                </p>
              </div>

              {demoResponsiblePreview && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2 text-[13px]">
                  <p className="font-semibold text-[var(--status-warning-fg)]">
                    {DEMO_DOCUMENT_BANNER}
                  </p>
                  <p className="text-[var(--text-primary)]">
                    <strong>Responsável fictício:</strong> {(demoResponsibleIdentity ?? demoData.step2ResponsiblePreview).displayName} ·{' '}
                    <span className="font-mono">{(demoResponsibleIdentity ?? demoData.step2ResponsiblePreview).registrationNumber}</span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    {(demoResponsibleIdentity ?? demoData.step2ResponsiblePreview).formation} · {(demoResponsibleIdentity ?? demoData.step2ResponsiblePreview).email}
                  </p>
                  <p className="text-[var(--text-muted)]">
                    {(demoResponsibleIdentity ?? demoData.step2ResponsiblePreview).note}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* STEP 4 — Primeiro Imóvel */}
          {step === 4 && (
            <div className="space-y-5">
              {businessProjects.length > 0 && (
                <Field label="Projeto empresarial" htmlFor="onb-project-select">
                  <Select
                    id="onb-project-select"
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                  >
                    <option value="">Vincular a um projeto depois</option>
                    {businessProjects.map((project) => (
                      <option key={project.id} value={project.id}>{project.name}</option>
                    ))}
                  </Select>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">O imóvel e o primeiro trabalho serão associados ao projeto selecionado.</p>
                </Field>
              )}
              {existingProperties.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={propertyMode === 'existing' ? 'primary' : 'secondary'}
                    onClick={() => setPropertyMode('existing')}
                  >
                    Selecionar imóvel existente ({existingProperties.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={propertyMode === 'new' ? 'primary' : 'secondary'}
                    onClick={() => {
                      setPropertyMode('new');
                      setSelectedPropertyId('');
                      if (savedPropertyRecord && existingProperties.some((item) => item.id === savedPropertyRecord.id)) {
                        setSavedPropertyRecord(null);
                      }
                    }}
                  >
                    Cadastrar novo imóvel
                  </Button>
                </div>
              )}

              {propertyMode === 'existing' && existingProperties.length > 0 ? (
                <Field label="Imóvel existente" htmlFor="onb-prop-select" required>
                  <Select
                    id="onb-prop-select"
                    value={selectedPropertyId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedPropertyId(nextId);
                      const selected = existingProperties.find((item) => item.id === nextId) ?? null;
                      setSavedPropertyRecord(selected);
                      if (selected) {
                        if (selected.clientId) {
                          const relatedClient = existingClients.find((item) => item.id === selected.clientId) ?? null;
                          if (relatedClient) {
                            setSelectedClientId(relatedClient.id);
                            setSavedClientRecord(relatedClient);
                            setClientMode('existing');
                          }
                        }
                        if (!jobForm.title.trim()) {
                          setJobForm((current) => ({ ...current, title: `${jobFamilyLabel} — ${selected.title}` }));
                        }
                      }
                    }}
                  >
                    <option value="">Selecione um imóvel...</option>
                    {existingProperties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} · {p.city}/{p.state}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Categoria" htmlFor="onb-prop-cat" required>
                    <Select
                      id="onb-prop-cat"
                      value={propertyForm.category}
                      onChange={(e) => {
                        const cat = e.target.value as 'urbano' | 'rural';
                        setPropertyForm((p) => ({
                          ...p,
                          category: cat,
                          propertyType: PROPERTY_TYPE_OPTIONS[cat][0],
                        }));
                      }}
                    >
                      <option value="urbano">Urbano</option>
                      <option value="rural">Rural</option>
                    </Select>
                  </Field>
                  <Field label="Tipo do imóvel" htmlFor="onb-prop-type" required>
                    <Select
                      id="onb-prop-type"
                      value={propertyForm.propertyType}
                      onChange={(e) =>
                        setPropertyForm((p) => ({ ...p, propertyType: e.target.value }))
                      }
                    >
                      {PROPERTY_TYPE_OPTIONS[propertyForm.category].map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <div className="sm:col-span-2">
                    <Field
                      label="Identificação do imóvel"
                      htmlFor="onb-prop-title"
                      hint="Se deixar em branco, criaremos um título automático com tipo e endereço."
                    >
                      <Input
                        id="onb-prop-title"
                        value={propertyForm.title}
                        onChange={(e) => setPropertyForm((p) => ({ ...p, title: e.target.value }))}
                        placeholder="Ex.: Apartamento Centro — Ed. Horizon"
                      />
                    </Field>
                  </div>
                  <Field label="Finalidade" htmlFor="onb-prop-purpose">
                    <Input
                      id="onb-prop-purpose"
                      value={propertyForm.purpose}
                      onChange={(e) => setPropertyForm((p) => ({ ...p, purpose: e.target.value }))}
                      placeholder="Ex.: Compra e venda, garantia, inventário"
                    />
                  </Field>
                  <Field
                    label="Proprietário (opcional e independente)"
                    htmlFor="onb-prop-owner"
                    hint="Pode ser diferente do cliente contratante."
                  >
                    <Input
                      id="onb-prop-owner"
                      value={propertyForm.ownerName}
                      onChange={(e) =>
                        setPropertyForm((p) => ({ ...p, ownerName: e.target.value }))
                      }
                      placeholder="Nome do proprietário registral"
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Endereço" htmlFor="onb-prop-address">
                      <Input
                        id="onb-prop-address"
                        value={propertyForm.address}
                        onChange={(e) => setPropertyForm((p) => ({ ...p, address: e.target.value }))}
                        placeholder="Logradouro, número, complemento e bairro"
                      />
                    </Field>
                  </div>
                  <Field label="Cidade" htmlFor="onb-prop-city" required>
                    <Input
                      id="onb-prop-city"
                      value={propertyForm.city}
                      onChange={(e) => setPropertyForm((p) => ({ ...p, city: e.target.value }))}
                      placeholder="São Paulo"
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Estado (UF)" htmlFor="onb-prop-state" required>
                      <Input
                        id="onb-prop-state"
                        maxLength={2}
                        value={propertyForm.state}
                        onChange={(e) =>
                          setPropertyForm((p) => ({ ...p, state: e.target.value.toUpperCase() }))
                        }
                        placeholder="SP"
                        className="font-mono uppercase"
                      />
                    </Field>
                    <Field label="CEP" htmlFor="onb-prop-zip">
                      <Input
                        id="onb-prop-zip"
                        value={propertyForm.zipCode}
                        onChange={(e) => setPropertyForm((p) => ({ ...p, zipCode: e.target.value }))}
                        placeholder="00000-000"
                        className="font-mono"
                      />
                    </Field>
                  </div>
                  <Field label="Área do terreno (m²)" htmlFor="onb-prop-land">
                    <Input
                      id="onb-prop-land"
                      inputMode="decimal"
                      value={propertyForm.landArea}
                      onChange={(e) => setPropertyForm((p) => ({ ...p, landArea: e.target.value }))}
                      placeholder="Ex.: 250"
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Área construída (m²)" htmlFor="onb-prop-built">
                    <Input
                      id="onb-prop-built"
                      inputMode="decimal"
                      value={propertyForm.builtArea}
                      onChange={(e) =>
                        setPropertyForm((p) => ({ ...p, builtArea: e.target.value }))
                      }
                      placeholder="Ex.: 140"
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Área útil / anunciada (m²)" htmlFor="onb-prop-useful">
                    <Input
                      id="onb-prop-useful"
                      inputMode="decimal"
                      value={propertyForm.usefulArea}
                      onChange={(e) => setPropertyForm((p) => ({ ...p, usefulArea: e.target.value }))}
                      placeholder="Área publicada pela fonte"
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Matrícula" htmlFor="onb-prop-mat">
                    <Input
                      id="onb-prop-mat"
                      value={propertyForm.matricula}
                      onChange={(e) =>
                        setPropertyForm((p) => ({ ...p, matricula: e.target.value }))
                      }
                      placeholder="Número da matrícula (opcional)"
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Informações complementares" htmlFor="onb-prop-notes">
                    <Input
                      id="onb-prop-notes"
                      value={propertyForm.notes}
                      onChange={(e) => setPropertyForm((p) => ({ ...p, notes: e.target.value }))}
                      placeholder="Observações iniciais (opcional)"
                    />
                  </Field>
                </div>
              )}
            </div>
          )}

          {/* STEP 5 — Primeira Operação */}
          {step === 5 && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-3 gap-3.5">
                <button
                  type="button"
                  onClick={() => handleSelectFamily('avaliacao')}
                  className={`rounded-xl border p-4 text-left transition-colors cursor-pointer space-y-2 ${
                    jobForm.family === 'avaliacao'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <Scale className="h-5 w-5 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                  <p className="font-semibold text-[16px] text-[var(--text-primary)]">
                    Avaliação Imobiliária
                  </p>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Estudo técnico para determinação de valor de mercado urbano ou rural (NBR 14653).
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectFamily('vistoria')}
                  className={`rounded-xl border p-4 text-left transition-colors cursor-pointer space-y-2 ${
                    jobForm.family === 'vistoria'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <ClipboardCheck className="h-5 w-5 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                  <p className="font-semibold text-[16px] text-[var(--text-primary)]">
                    Vistoria
                  </p>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Constatacão, conformidade ou causalidade em campo com evidências organizadas.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectFamily('pericia')}
                  className={`rounded-xl border p-4 text-left transition-colors cursor-pointer space-y-2 ${
                    jobForm.family === 'pericia'
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <Scale className="h-5 w-5 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                  <p className="font-semibold text-[16px] text-[var(--text-primary)]">
                    Perícia e exame técnico
                  </p>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Investigação técnica, análise pericial e respostas a quesitos.
                  </p>
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <Field label="Modalidade específica" htmlFor="onb-job-mod" required>
                  <Select
                    id="onb-job-mod"
                    value={jobForm.modality}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, modality: e.target.value as JobModality }))
                    }
                  >
                    {jobForm.family === 'avaliacao' ? (
                      <>
                        <option value="avaliacao_urbana">{MODALITY_LABELS.avaliacao_urbana}</option>
                        <option value="avaliacao_rural">{MODALITY_LABELS.avaliacao_rural}</option>
                      </>
                    ) : jobForm.family === 'vistoria' ? (
                      <>
                        <option value="vistoria_constatacao">{MODALITY_LABELS.vistoria_constatacao}</option>
                        <option value="vistoria_conformidade">{MODALITY_LABELS.vistoria_conformidade}</option>
                        <option value="vistoria_causalidade">{MODALITY_LABELS.vistoria_causalidade}</option>
                      </>
                    ) : (
                      <>
                        <option value="pericia">{MODALITY_LABELS.pericia}</option>
                        <option value="exame_tecnico">{MODALITY_LABELS.exame_tecnico}</option>
                      </>
                    )}
                  </Select>
                </Field>
                {jobForm.family === 'avaliacao' ? (
                  <Field label="Método inicial" htmlFor="onb-job-method">
                    <Select
                      id="onb-job-method"
                      value={jobForm.valuationMethod}
                      onChange={(e) =>
                        setJobForm((p) => ({
                          ...p,
                          valuationMethod: e.target.value as ValuationMethod,
                        }))
                      }
                    >
                      <option value="comparativo_direto">Comparativo direto de dados de mercado</option>
                      <option value="evolutivo">Método evolutivo</option>
                      <option value="involutivo">Método involutivo</option>
                      <option value="capitalizacao_renda">Capitalização da renda</option>
                    </Select>
                  </Field>
                ) : (
                  <Field
                    label={jobForm.family === 'pericia' ? 'Finalidade da perícia' : 'Finalidade da vistoria'}
                    htmlFor="onb-job-purpose"
                  >
                    <Input
                      id="onb-job-purpose"
                      value={jobForm.purpose}
                      onChange={(e) => setJobForm((p) => ({ ...p, purpose: e.target.value }))}
                      placeholder={jobForm.family === 'pericia' ? 'Ex.: Apuração de danos, avaliação de causa, resposta a quesitos' : 'Ex.: Entrega de obra, cautelar de vizinhança'}
                    />
                  </Field>
                )}

                <div className="sm:col-span-2">
                  <Field label="Título do trabalho" htmlFor="onb-job-title" required>
                    <Input
                      id="onb-job-title"
                      value={jobForm.title}
                      onChange={(e) => setJobForm((p) => ({ ...p, title: e.target.value }))}
                      placeholder="Ex.: Avaliação de Mercado — Apartamento Centro"
                    />
                  </Field>
                </div>

                {jobForm.family === 'avaliacao' && (
                  <Field label="Finalidade da avaliação" htmlFor="onb-job-purpose-av">
                    <Input
                      id="onb-job-purpose-av"
                      value={jobForm.purpose}
                      onChange={(e) => setJobForm((p) => ({ ...p, purpose: e.target.value }))}
                      placeholder="Ex.: Garantia, compra e venda, judicial"
                    />
                  </Field>
                )}

                <div className={jobForm.family === 'avaliacao' ? '' : 'sm:col-span-2'}>
                  <Field label="Objetivo técnico" htmlFor="onb-job-obj">
                    <Input
                      id="onb-job-obj"
                      value={jobForm.objective}
                      onChange={(e) => setJobForm((p) => ({ ...p, objective: e.target.value }))}
                    />
                  </Field>
                </div>

                <div className="sm:col-span-2">
                  <Field label="Informações iniciais (opcional)" htmlFor="onb-job-notes">
                    <Textarea
                      id="onb-job-notes"
                      value={jobForm.notes}
                      onChange={(e) => setJobForm((p) => ({ ...p, notes: e.target.value }))}
                      placeholder="Prazos, premissas preliminares ou observações de campo."
                    />
                  </Field>
                </div>
              </div>
            </div>
          )}

          {/* STEP 6 — Documentos iniciais */}
          {step === 6 && (
            <div className="space-y-5">
              {!activeProperty ? (
                <AlertBanner tone="warning">
                  Nenhum imóvel selecionado para anexar documentos. Você pode pular esta etapa e enviar arquivos depois dentro do dossiê.
                </AlertBanner>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-5 space-y-4">
                  <div className="grid sm:grid-cols-3 gap-3">
                    <Field label="Vínculo do documento" htmlFor="onb-doc-scope">
                      <Select
                        id="onb-doc-scope"
                        value={docScope}
                        onChange={(e) =>
                          setDocScope(e.target.value as 'imovel' | 'trabalho')
                        }
                      >
                        <option value="imovel">Imóvel</option>

                        <option value="trabalho">Trabalho técnico</option>
                      </Select>
                    </Field>
                    <Field label="Categoria" htmlFor="onb-doc-cat">
                      <Select
                        id="onb-doc-cat"
                        value={docCategory}
                        onChange={(e) =>
                          setDocCategory(e.target.value as PropertyDocumentCategory)
                        }
                      >
                        {DOC_CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Nome (opcional)" htmlFor="onb-doc-name">
                      <Input
                        id="onb-doc-name"
                        value={docLabel}
                        onChange={(e) => setDocLabel(e.target.value)}
                        placeholder="Usar nome do arquivo"
                      />
                    </Field>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => void handleUploadDocument(e.target.files?.[0] ?? null)}
                    />
                    <Button
                      variant="secondary"
                      disabled={uploadingDoc}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      {uploadingDoc ? 'Enviando documento...' : 'Selecionar e anexar arquivo'}
                    </Button>
                    <span className="text-[13px] text-[var(--text-muted)]">
                      Arquivos originais são preservados no dossiê do imóvel (até 50 MB).
                    </span>
                  </div>
                </div>
              )}

              {stagedDemoDocs.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold text-[var(--status-warning-fg)]">
                      Prévia local de documentos fictícios ({stagedDemoDocs.length}) — não salvos automaticamente
                    </p>
                    {activeProperty && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={savingDemoDocs}
                        onClick={() => void handlePersistStagedDemoDocs()}
                      >
                        <Paperclip className="h-4 w-4" aria-hidden="true" />
                        {savingDemoDocs ? 'Registrando...' : 'Registrar metadados demo'}
                      </Button>
                    )}
                  </div>
                  <ul className="space-y-1.5 text-[13px] text-[var(--text-secondary)]">
                    {stagedDemoDocs.map((d) => (
                      <li key={d.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{d.name}</span>
                        <StatusBadge tone="warning">metadata_only</StatusBadge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {stagedDemoImages.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                        Galeria ilustrativa de demonstração ({stagedDemoImages.length})
                      </p>
                      <p className="text-[12px] font-medium text-[var(--status-warning-fg)] mt-0.5">
                        {DEMO_IMAGE_BANNER} · Não gravadas em Base64 no banco
                      </p>
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {stagedDemoImages.map((img, idx) => (
                      <div
                        key={img.id}
                        className="rounded-lg border border-[var(--border-subtle)] overflow-hidden bg-[var(--bg-surface-subtle)] flex flex-col"
                      >
                        <div className="aspect-[4/3] bg-[var(--bg-canvas)] overflow-hidden">
                          <img
                            src={img.storagePath}
                            alt={img.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                          <div className="space-y-0.5">
                            <p className="text-[12px] font-semibold text-[var(--text-primary)]">
                              Figura {String(idx + 1).padStart(2, '0')} — {img.environment}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                              {img.recommendedCaption}
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
                            <span className="text-[11px] text-[var(--text-muted)] capitalize">
                              {img.condition.replace(/_/g, ' ')}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setStagedDemoImages((prev) => prev.filter((item) => item.id !== img.id))
                              }
                              aria-label={`Remover imagem ${img.environment}`}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-danger-fg)] hover:underline cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Remover
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {attachedDocs.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                    Documentos anexados ({attachedDocs.length})
                  </p>
                  <ul className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)]">
                    {attachedDocs.map((d) => (
                      <li key={d.id} className="px-4 py-3 flex items-center justify-between gap-3 text-[14px]">
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <Paperclip className="h-4 w-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                          <span className="truncate font-medium">{d.name}</span>
                        </span>
                        <StatusBadge tone="neutral">{d.scope}</StatusBadge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* STEP 7 — Revisão e Conclusão */}
          {step === 7 && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <Card subtle className="p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                    <Building2 className="h-4 w-4 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                    Organização
                  </div>
                  <p className="text-[14px] font-medium">{org?.name ?? '—'}</p>
                  <p className="text-[13px] text-[var(--text-muted)]">
                    {[org?.cnpj, org?.city && org?.state ? `${org.city}/${org.state}` : org?.city]
                      .filter(Boolean)
                      .join(' · ') || 'Dados complementares poderão ser editados depois.'}
                  </p>
                </Card>

                <Card subtle className="p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                    <UserCheck className="h-4 w-4 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                    Responsável
                  </div>
                  <p className="text-[14px] font-medium">
                    {member?.displayName || user.displayName || user.email}
                  </p>
                  <p className="text-[13px] text-[var(--text-muted)]">
                    {member ? ROLE_LABELS[member.role] : 'Administrador'} · Status ativo
                  </p>
                </Card>

                <Card subtle className="p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                    <Users className="h-4 w-4 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                    Cliente
                  </div>
                  <p className="text-[14px] font-medium">{activeClient?.name ?? 'Não informado'}</p>
                  <p className="text-[13px] text-[var(--text-muted)]">
                    {activeClient ? `${activeClient.type}${activeClient.document ? ` · ${activeClient.document}` : ''}` : 'Pode ser vinculado depois.'}
                  </p>
                </Card>

                <Card subtle className="p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                    <Home className="h-4 w-4 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                    Imóvel
                  </div>
                  <p className="text-[14px] font-medium">{activeProperty?.title ?? 'Não informado'}</p>
                  <p className="text-[13px] text-[var(--text-muted)]">
                    {activeProperty ? `${activeProperty.propertyType} · ${activeProperty.city}/${activeProperty.state}` : 'Pode ser vinculado depois.'}
                  </p>
                </Card>

                <Card subtle className="p-4 space-y-1.5 sm:col-span-2">
                  <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                    <FileText className="h-4 w-4 text-[var(--accent-primary-fg)]" aria-hidden="true" />
                    Primeira operação
                  </div>
                  <p className="text-[14px] font-medium">
                    {savedJobRecord?.title ?? jobForm.title ?? '—'}
                  </p>
                  <p className="text-[13px] text-[var(--text-muted)]">
                    {MODALITY_LABELS[savedJobRecord?.modality ?? jobForm.modality]} ·{' '}
                    {attachedDocs.length} documento(s) anexado(s)
                  </p>
                </Card>
              </div>

              {(demoReviewPreview || demoFilledSteps.size > 0) && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <p className="text-[13px] font-bold text-[var(--status-warning-fg)]">
                      {DEMO_DOCUMENT_BANNER}
                    </p>
                    <p className="text-[13px] text-[var(--text-secondary)]">
                      {demoData.step7ReviewSummary.note}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={savingDemoPdf}
                    onClick={() => void handleDownloadDemoPdf()}
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    {savingDemoPdf ? 'Gerando PDF...' : 'Baixar PDF de demonstração'}
                  </Button>
                </div>
              )}

              <div className="flex items-start gap-2.5 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success-fg)] p-4 text-[14px]">
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  Tudo pronto! Ao concluir, você será direcionado diretamente ao seu primeiro trabalho para iniciar a vistoria, pesquisa de mercado ou elaboração técnica.
                </p>
              </div>
            </div>
          )}

          {/* Navigation Footer */}
          <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {step > 1 && (
                <Button
                  variant="secondary"
                  disabled={busy || uploadingDoc}
                  onClick={() => {
                    setError(null);
                    setInfoMessage(null);
                    setStep((s) => (s === 4 ? 2 : Math.max(1, s - 1)) as OnboardingStepNumber);
                  }}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Voltar
                </Button>
              )}
              {org && onPauseToDashboard && step < 7 && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy || uploadingDoc}
                  onClick={() => void handlePause()}
                >
                  Continuar depois
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2.5 ml-auto">
              {step === 6 && (
                <Button
                  variant="secondary"
                  disabled={uploadingDoc}
                  onClick={async () => {
                    if (org) await persistStepProgress(org.id, 7);
                    setError(null);
                    setInfoMessage(null);
                    setStep(7);
                  }}
                >
                  Pular esta etapa
                </Button>
              )}

              {step === 1 && (
                <Button variant="primary" disabled={busy} onClick={() => void handleStep1Submit()}>
                  {busy ? 'Salvando...' : org ? 'Salvar e continuar' : demoFilledSteps.has(1) ? 'Criar empresa de demonstração' : 'Criar empresa e continuar'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}

              {step === 2 && (
                <Button
                  variant="primary"
                  disabled={verifyingMember}
                  onClick={() => void handleStep2Continue()}
                >
                  Confirmar e continuar
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}

              {step === 4 && (
                <Button variant="primary" disabled={busy} onClick={() => void handleStep4Submit()}>
                  {busy ? 'Salvando imóvel...' : 'Salvar imóvel e avançar'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}

              {step === 5 && (
                <Button variant="primary" disabled={busy} onClick={() => void handleStep5Submit()}>
                  {busy ? 'Criando operação...' : 'Criar trabalho e avançar'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}

              {step === 6 && (
                <Button
                  variant="primary"
                  disabled={uploadingDoc}
                  onClick={async () => {
                    if (org) await persistStepProgress(org.id, 7);
                    setError(null);
                    setInfoMessage(null);
                    setStep(7);
                  }}
                >
                  Avançar para revisão
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}

              {step === 7 && (
                <Button
                  variant="primary"
                  size="lg"
                  disabled={busy}
                  onClick={() => void handleFinish()}
                >
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  {busy ? 'Abrindo trabalho...' : 'Concluir e acessar meu primeiro trabalho'}
                </Button>
              )}
            </div>
          </div>
        </Card>

        {/* Discreet contextual onboarding specialist panel present on all 7 steps */}
        <OnboardingGuidePanel
          step={step}
          orgId={org?.id}
          fields={guideStepFields}
          messages={guideMessages}
          onMessagesChange={setGuideMessages}
          defaultOpen={guideOpen}
          onOpenChange={setGuideOpen}
          canApplySuggestions={step === 1 || step === 4 || step === 5}
          onApplySuggestions={handleApplyGuideSuggestions}
        />
      </main>
    </div>
  );
}
