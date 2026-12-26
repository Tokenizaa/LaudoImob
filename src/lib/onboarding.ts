import type {
  Client,
  JobModality,
  Organization,
  Property,
  PropertyDocumentCategory,
  TechnicalJob,
} from '../types/domain.ts';

export type OnboardingStepNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface OnboardingStepMeta {
  number: OnboardingStepNumber;
  shortTitle: string;
  title: string;
  description: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStepMeta[] = [
  {
    number: 1,
    shortTitle: 'Empresa',
    title: 'Dados da empresa ou profissional',
    description: 'Configure a identificação principal do seu escritório ou atuação autônoma.',
  },
  {
    number: 2,
    shortTitle: 'Responsável',
    title: 'Configuração do responsável',
    description: 'Confirme seu vínculo de administrador ativo e dados de acesso.',
  },
  {
    number: 3,
    shortTitle: 'Cliente',
    title: 'Agora vamos cadastrar seu primeiro cliente.',
    description: 'Informe quem está contratando o serviço ou selecione um cliente já cadastrado.',
  },
  {
    number: 4,
    shortTitle: 'Imóvel',
    title: 'Agora vamos cadastrar o imóvel que será objeto do seu trabalho.',
    description: 'Os vínculos entre cliente, proprietário e imóvel permanecem independentes.',
  },
  {
    number: 5,
    shortTitle: 'Operação',
    title: 'Qual será seu primeiro trabalho?',
    description: 'Escolha a modalidade inicial reutilizando a estrutura técnica padrão da plataforma.',
  },
  {
    number: 6,
    shortTitle: 'Documentos',
    title: 'Documentos iniciais',
    description: 'Anexe arquivos do cliente, imóvel ou trabalho, ou pule para enviar depois.',
  },
  {
    number: 7,
    shortTitle: 'Revisão',
    title: 'Revisão e conclusão',
    description: 'Confira o resumo da configuração inicial antes de acessar seu primeiro trabalho.',
  },
] as const;

export interface OnboardingAttachedDocSummary {
  id: string;
  name: string;
  category: PropertyDocumentCategory;
  scope: 'cliente' | 'imovel' | 'trabalho';
  storageBackend: string;
}

export interface OnboardingDraft {
  step: OnboardingStepNumber;
  orgId?: string;
  orgForm?: {
    name: string;
    cnpj: string;
    documentType?: 'CNPJ' | 'CPF' | '';
    city: string;
    state: string;
    address: string;
    phone: string;
    email: string;
    technicalResponsible: string;
    professionalRegistration: string;
  };
  clientId?: string;
  projectId?: string;
  clientMode?: 'new' | 'existing';
  clientForm?: {
    type: 'PF' | 'PJ';
    name: string;
    document: string;
    email: string;
    phone: string;
    address: string;
    city?: string;
    state?: string;
    notes: string;
  };
  propertyId?: string;
  propertyMode?: 'new' | 'existing';
  propertyForm?: {
    category: 'urbano' | 'rural';
    propertyType: string;
    title: string;
    purpose: string;
    ownerName: string;
    address: string;
    city: string;
    state: string;
    zipCode: string;
    landArea: string;
    builtArea: string;
    usefulArea?: string;
    matricula: string;
    notes: string;
  };
  jobId?: string;
  jobForm?: {
    family: 'avaliacao' | 'vistoria' | 'pericia';
    modality: JobModality;
    title: string;
    purpose: string;
    objective: string;
    valuationMethod: string;
    notes: string;
  };
  attachedDocs?: OnboardingAttachedDocSummary[];
  documentForm?: {
    scope: 'cliente' | 'imovel' | 'trabalho';
    category: PropertyDocumentCategory;
    label: string;
  };
  demoFilledSteps?: OnboardingStepNumber[];
  guideSession?: {
    messages: Array<{
      id: string;
      role: 'user' | 'assistant';
      text: string;
      step: OnboardingStepNumber;
      timestampIso: string;
    }>;
    confirmedFieldsByStep?: Partial<Record<OnboardingStepNumber, string[]>>;
    isOpen?: boolean;
  };
  updatedAtIso?: string;
}

const DRAFT_KEY_PREFIX = 'basetecnica:onboarding_draft_v1:';

export function getOnboardingDraftKey(uid: string): string {
  return `${DRAFT_KEY_PREFIX}${uid}`;
}

export function loadOnboardingDraft(uid: string): OnboardingDraft | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(getOnboardingDraftKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OnboardingDraft;
    if (!parsed || typeof parsed !== 'object') return null;
    const stepNum = Number(parsed.step);
    if (!Number.isFinite(stepNum) || stepNum < 1 || stepNum > 7) {
      return { ...parsed, step: 1 };
    }
    return { ...parsed, step: Math.floor(stepNum) as OnboardingStepNumber };
  } catch {
    return null;
  }
}

export function saveOnboardingDraft(uid: string, draft: OnboardingDraft): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      getOnboardingDraftKey(uid),
      JSON.stringify({ ...draft, updatedAtIso: new Date().toISOString() }),
    );
  } catch {
    // Ignore storage quota / private mode errors safely
  }
}

export function clearOnboardingDraft(uid: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(getOnboardingDraftKey(uid));
  } catch {
    // Ignore
  }
}

/**
 * Determina a etapa inicial recomendada de acordo com o estado real da conta no Firestore.
 * Retorna `null` quando a organização já possui estrutura completa (segue para o painel normal).
 */
export function determineInitialOnboardingStep(params: {
  org: Organization | null;
  clients: Pick<Client, 'id'>[];
  properties: Pick<Property, 'id'>[];
  jobs: Pick<TechnicalJob, 'id'>[];
  draft?: OnboardingDraft | null;
}): OnboardingStepNumber | null {
  const { org, clients, properties, jobs, draft } = params;

  if (!org) {
    return 1;
  }

  // If org already has a complete operational structure, go straight to normal dashboard.
  if (clients.length > 0 && properties.length > 0 && jobs.length > 0) {
    return null;
  }

  // If the user explicitly finished onboarding previously, do not force the wizard again.
  if (org.onboardingCompleted === true) {
    return null;
  }

  // Resume valid draft step scoped to the same org when available.
  if (draft && draft.orgId === org.id && draft.step >= 2 && draft.step <= 7) {
    return draft.step;
  }

  // Progressive routing for existing partial organizations.
  if (clients.length === 0 && properties.length === 0 && jobs.length === 0) {
    return 3;
  }
  if (properties.length === 0) {
    return 4;
  }
  if (jobs.length === 0) {
    return 5;
  }
  return 3;
}
