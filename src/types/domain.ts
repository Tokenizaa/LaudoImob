export type MemberRole =
  | 'owner'
  | 'admin'
  | 'gestor'
  | 'profissional'
  | 'avaliador'
  | 'perito'
  | 'revisor'
  | 'colaborador'
  | 'consulta';

export type JobModality =
  | 'avaliacao_urbana'
  | 'avaliacao_rural'
  | 'vistoria_constatacao'
  | 'vistoria_conformidade'
  | 'vistoria_causalidade'
  | 'exame_tecnico'
  | 'pericia';

export type JobStatus =
  | 'planejamento'
  | 'campo'
  | 'analise'
  | 'revisao'
  | 'aprovado'
  | 'emitido'
  | 'retificado';

export type ReportStatus =
  | 'rascunho'
  | 'em_revisao'
  | 'aprovado'
  | 'emitido'
  | 'retificado';

export type ValuationMethod =
  | 'comparativo_direto'
  | 'evolutivo'
  | 'involutivo'
  | 'capitalizacao_renda'
  | 'comparacao_direta_custo'
  | 'quantificacao_custo';

export type SeverityLevel = 'baixa' | 'media' | 'alta' | 'critica';
export type StatementType = 'constatacao' | 'hipotese';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  defaultOrgId?: string;
  orgIds?: string[];
  isSuperadmin?: boolean;
  status?: 'ativo' | 'suspenso';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Organization {
  id: string;
  name: string;
  cnpj?: string;
  city?: string;
  state?: string;
  address?: string;
  zipCode?: string;
  neighborhood?: string;
  phone?: string;
  email?: string;
  technicalResponsible?: string;
  professionalRegistration?: string;
  onboardingCompleted?: boolean;
  onboardingStep?: number;
  ownerUid: string;
  /** Marca a organização como cenário de demonstração. Somente definido na criação; atualizações comuns não podem alterá-lo. */
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrganizationCreateInput {
  name: string;
  cnpj?: string;
  city?: string;
  state?: string;
  address?: string;
  zipCode?: string;
  neighborhood?: string;
  phone?: string;
  email?: string;
  technicalResponsible?: string;
  professionalRegistration?: string;
  onboardingCompleted?: boolean;
  onboardingStep?: number;
  isDemo?: boolean;
}

export interface OrganizationUpdatePatch {
  name?: string;
  cnpj?: string;
  city?: string;
  state?: string;
  address?: string;
  zipCode?: string;
  neighborhood?: string;
  phone?: string;
  email?: string;
  technicalResponsible?: string;
  professionalRegistration?: string;
  onboardingCompleted?: boolean;
  onboardingStep?: number;
}

export interface OrgMember {
  uid: string;
  displayName: string;
  email: string;
  role: MemberRole;
  status: 'ativo' | 'suspenso';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Professional {
  id: string;
  name: string;
  formation: string;
  councilType: 'CREA' | 'CAU' | 'OUTRO';
  registrationNumber: string;
  email?: string;
  phone?: string;
  defaultArtRrt?: string;
  specialties?: string[];
  linkedUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BusinessProject {
  id: string;
  organizationId: string;
  name: string;
  code?: string;
  description?: string;
  status: 'planning' | 'active' | 'on_hold' | 'completed' | 'cancelled' | 'archived';
  startDate?: string;
  targetDate?: string;
  ownerUid?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Client {
  id: string;
  organizationId?: string;
  type: 'PF' | 'PJ';
  name: string;
  document?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  notes?: string;
  isDemo?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type InformationVerification =
  | 'confirmado_documentalmente'
  | 'declarado'
  | 'nao_verificado';

export type StatementNature =
  | 'informacao_documental'
  | 'declarado_terceiro'
  | 'observacao_direta'
  | 'medicao'
  | 'hipotese'
  | 'analise'
  | 'conclusao_tecnica';

export type PropertyDocumentCategory =
  | 'matricula_registro'
  | 'certidao'
  | 'escritura'
  | 'planta'
  | 'projeto_arquitetonico'
  | 'projeto_complementar'
  | 'alvara_licenca'
  | 'habite_se'
  | 'documento_municipal'
  | 'documento_ambiental'
  | 'vistoria'
  | 'avaliacao'
  | 'pericia'
  | 'laudo_parecer'
  | 'memoria_calculo'
  | 'outro';

export type DocumentConferenceStatus =
  | 'conferido'
  | 'pendente'
  | 'inconsistente'
  | 'rascunho'
  | 'emitido'
  | 'retificado';

export type StorageBackend = 'supabase_storage' | 'indexeddb_local' | 'metadata_only';

export type EvidenceKind =
  | 'fotografia'
  | 'video'
  | 'medicao'
  | 'documento_campo'
  | 'registro_vistoria'
  | 'outro';

export type PropertyHistoryEventType =
  | 'criacao_imovel'
  | 'alteracao_cadastral'
  | 'inclusao_documento'
  | 'inclusao_evidencia'
  | 'vistoria'
  | 'avaliacao'
  | 'pericia'
  | 'emissao_documento'
  | 'retificacao'
  | 'snapshot_dossie'
  | 'atualizacao_tecnica';

export type ReferenceDataNature =
  | 'anuncio'
  | 'transacao'
  | 'cadastro_imobiliario'
  | 'estatistica_agregada'
  | 'outra_referencia';

/** Imagem de um anúncio imobiliário, capturada da galeria pública do portal de origem. */
export interface MarketFieldEvidence {
  source: 'search_endpoint' | 'individual_page';
  path: string;
  observedAt: string;
  status: 'observed' | 'missing' | 'conflict';
  value?: unknown;
  searchValue?: unknown;
  detailValue?: unknown;
}

export interface MarketImage {
  url: string;
  highResUrl?: string;
  thumbnailUrl?: string;
  position: number;
  isMain: boolean;
  room?: string;
  width?: number;
  height?: number;
  format?: string;
  sizeBytes?: number;
  alt?: string;
  caption?: string;
  portal: string;
  listingUrl: string;
  collectedAtIso: string;
}

export type MarketResearchLifecycleStatus =
  | 'aguardando_pesquisa'
  | 'pesquisando'
  | 'parcial'
  | 'concluida'
  | 'sem_referencias'
  | 'falha_temporaria'
  | 'desatualizada';

export type DossierSectionStatus =
  | 'completo'
  | 'pendente'
  | 'nao_informado'
  | 'nao_aplicavel'
  | 'em_processamento'
  | 'indisponivel';

export interface Property {
  id: string;
  projectId?: string;
  code?: string;
  title: string;
  category: 'urbano' | 'rural';
  propertyType: string;
  purpose?: string;
  defaultModality?: JobModality;
  requesterName?: string;
  address?: string;
  street?: string;
  streetNumber?: string;
  complement?: string;
  locationReference?: string;
  normalizedAddress?: string;
  neighborhood?: string;
  city: string;
  state: string;
  ibgeCode?: string;
  zipCode?: string;
  latitude?: number;
  longitude?: number;
  geocodeSource?: string;
  geocodePrecision?: 'exata' | 'logradouro' | 'bairro' | 'municipio' | 'manual' | 'nenhuma';
  geocodedAt?: string;
  matricula?: string;
  cartorio?: string;
  inscricaoImobiliaria?: string;
  ownerName?: string;
  landArea?: number;
  builtArea?: number;
  privateArea?: number;
  usefulArea?: number;
  ruralAreaHa?: number;
  topography?: string;
  constructiveStandard?: string;
  structuralSystem?: string;
  roofType?: string;
  facadeMaterial?: string;
  windowFrames?: string;
  finishes?: string;
  installations?: string;
  apparentAge?: number;
  conservationState?: string;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
  floors?: number;
  infrastructure?: string;
  surroundings?: string;
  regionCharacteristics?: string;
  fieldVerification?: Record<string, InformationVerification>;
  notes?: string;
  coverPhotoUrl?: string;
  clientId?: string;
  onboardingCompleted?: boolean;
  onboardingStep?: number;
  marketResearchStatus?: MarketResearchLifecycleStatus;
  marketResearchLastRunAt?: string;
  marketResearchLastRunId?: string;
  marketResearchFingerprint?: string;
  marketResearchCount?: number;
  marketResearchError?: string;
  marketResearchCoverageNote?: string;
  isDemo?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PropertyDocumentExtraction {
  id: string;
  organizationId: string;
  propertyId: string;
  documentId: string;
  sourceSha256: string;
  status: 'concluido' | 'revisao_necessaria' | 'falha' | 'nao_suportado';
  reviewStatus: 'pendente' | 'validado' | 'rejeitado';
  extractedText?: string;
  structuredData: Record<string, unknown>;
  fieldEvidence: Array<Record<string, unknown>>;
  warnings: string[];
  pageCount?: number;
  extractorVersion: string;
  modelName?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface PropertyDocument {
  id: string;
  projectId?: string;
  propertyId: string;
  name: string;
  category: PropertyDocumentCategory;
  issueDate?: string;
  includedDate?: string;
  sourceOrigin?: string;
  notes?: string;
  conferenceStatus: DocumentConferenceStatus;
  originalFileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  sha256?: string;
  storageBackend: StorageBackend;
  storagePath?: string;
  jobId?: string;
  reportId?: string;
  versionNumber?: number;
  previousDocId?: string;
  statementNature?: StatementNature;
  isDemo?: boolean;
  createdBy: string;
  createdByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  extraction?: PropertyDocumentExtraction | null;
}

export interface PropertyEvidence {
  id: string;
  projectId?: string;
  propertyId: string;
  title: string;
  kind: EvidenceKind;
  description?: string;
  origin?: string;
  recordedDate?: string;
  statementNature: StatementNature;
  originalFileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  sha256?: string;
  storageBackend: StorageBackend;
  storagePath?: string;
  jobId?: string;
  findingId?: string;
  isDemo?: boolean;
  createdBy: string;
  createdByName?: string;
  createdAt?: unknown;
}

export interface PropertyHistoryEvent {
  id: string;
  projectId?: string;
  propertyId: string;
  eventType: PropertyHistoryEventType;
  title: string;
  summary: string;
  entityType?: string;
  entityId?: string;
  jobId?: string;
  actorUid: string;
  actorName?: string;
  createdAt?: unknown;
}

export interface DossierSnapshot {
  id: string;
  propertyId: string;
  versionNumber: number;
  title: string;
  reason?: string;
  exportType: 'zip' | 'pdf_consolidado' | 'documento_independente';
  selectedDocumentIds: string[];
  selectedEvidenceIds: string[];
  selectedJobIds: string[];
  itemCount: number;
  storageBucket?: string;
  storagePath?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  sha256?: string;
  createdBy: string;
  createdByName?: string;
  createdAt?: unknown;
}

export interface TechnicalJob {
  id: string;
  projectId?: string;
  code?: string;
  title: string;
  modality: JobModality;
  status: JobStatus;
  clientId?: string;
  propertyId?: string;
  responsibleProfId?: string;
  reviewerName?: string;
  purpose?: string;
  objective?: string;
  marketInfo?: string;
  restrictions?: string;
  referenceDate?: string;
  dueDate?: string;
  artRrtNumber?: string;
  templateId?: string;
  templateVersion?: string;
  normativeEdition?: string;
  valuationMethod?: ValuationMethod;
  notes?: string;
  estimatedValue?: number;
  isDemo?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MarketAreaType = 'privativa' | 'util' | 'construida' | 'terreno' | 'total' | 'nao_identificada';

export type MarketSampleFactorApplication =
  | { status: 'applied'; value: number; justification: string; sourceReferenceId: string }
  | { status: 'not_applicable'; reason: string };

export interface MarketSampleUpdateEntry {
  updatedAtIso: string;
  note: string;
  previousTotalPrice?: number;
  previousArea?: number;
}

export interface MarketSample {
  id: string;
  code: string;
  source: string;
  collectionDate?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  transactionType?: 'oferta' | 'transacao';
  totalPrice: number;
  area: number;
  areaType?: MarketAreaType;
  unitPrice?: number;
  standard?: string;
  conservation?: string;
  locationIndex?: number;
  ageYears?: number;
  factorOffer?: number;
  factorOfferJustification?: string;
  factorOfferSourceReferenceId?: string;
  factorStudyId?: string;
  factorApplications?: Record<string, MarketSampleFactorApplication>;
  regionCode?: string;
  snapshotSha256?: string;
  sourceCandidateId?: string;
  sourceSnapshot?: Record<string, unknown>;
  images?: MarketImage[];
  fieldEvidence?: Record<string, MarketFieldEvidence>;
  factorLocation?: number;
  factorConservation?: number;
  factorArea?: number;
  homogenizedUnitPrice?: number;
  notes?: string;
  excluded?: boolean;
  exclusionReason?: string;
  isDemo?: boolean;
  externalId?: string;
  listingUrl?: string;
  publishedAt?: string;
  collectedAt?: string;
  searchId?: string;
  providerId?: string;
  propertyCategory?: 'urbano' | 'rural';
  propertyType?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
  distanceKm?: number;
  comparabilityScore?: number;
  updateHistory?: MarketSampleUpdateEntry[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MarketCandidateReviewStatus =
  | 'pendente'
  | 'incorporado'
  | 'descartado'
  | 'duplicado'
  | 'incompleto';

export interface MarketSearchCriteria {
  propertyCategory: 'urbano' | 'rural';
  propertyType: string;
  city: string;
  state: string;
  neighborhood?: string;
  latitude?: number;
  longitude?: number;
  radiusKm: number;
  targetArea?: number;
  minArea?: number;
  maxArea?: number;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
  constructiveStandard?: string;
  maxAgeMonths?: number;
  minSamples: number;
  transactionFilter: 'todos' | 'oferta' | 'transacao';
  allowControlledRelaxation?: boolean;
}

export interface MarketProviderStatus {
  providerId: string;
  name: string;
  kind: 'dados_abertos_publicos' | 'catalogo_descoberta' | 'estatistica_oficial' | 'comercial_api' | 'portais_imobiliarios';
  dataNature: ReferenceDataNature;
  transactionType: 'oferta' | 'transacao' | 'misto';
  configured: boolean;
  coverageNote: string;
  requiresContract: boolean;
  /** Technical access observed; this does not imply permission to reuse the data. */
  accessStatus?: 'public_api' | 'authenticated_api' | 'public_endpoint_observed' | 'public_page_observed' | 'partial' | 'blocked_without_bypass' | 'credentials_required' | 'not_configured' | 'unknown';
  /** Legal/reuse status for the source or individual dataset. */
  reuseStatus?: 'open_license_verified' | 'dataset_license_review' | 'source_terms_review' | 'contract_review' | 'not_authorized';
  envVarsRequired: string[];
  limitations: string;
  usageTerms?: string;
}

export interface MarketProviderExecutionResult {
  providerId: string;
  name: string;
  kind: 'dados_abertos_publicos' | 'catalogo_descoberta' | 'estatistica_oficial' | 'comercial_api' | 'portais_imobiliarios';
  dataNature?: ReferenceDataNature;
  status: 'sucesso' | 'vazio' | 'nao_configurado' | 'erro';
  returnedCount: number;
  message?: string;
  elapsedMs?: number;
}

export interface MarketListingCandidate {
  id: string;
  searchId: string;
  providerId: string;
  sourceName: string;
  externalId?: string;
  canonicalUrl?: string;
  listingUrl?: string;
  title?: string;
  description?: string;
  propertyCategory?: 'urbano' | 'rural';
  propertyType?: string;
  transactionType: 'oferta' | 'transacao' | 'referencia';
  dataNature?: ReferenceDataNature;
  usageTerms?: string;
  confidenceLevel?: 'alta' | 'media' | 'baixa' | 'informativa';
  limitations?: string;
  totalPrice?: number;
  area?: number;
  unitPrice?: number;
  address?: string;
  street?: string;
  streetNumber?: string;
  postalCode?: string;
  garageSpaces?: number;
  floor?: string | number;
  furnished?: boolean;
  advertiserReference?: string;
  advertiserId?: string;
  condominiumFee?: number;
  propertyTax?: number;
  propertyTaxPeriod?: string;
  publishedAtOriginal?: string;
  amenities?: string[];
  neighborhood?: string;
  city?: string;
  state?: string;
  latitude?: number;
  longitude?: number;
  distanceKm?: number;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
  ageYears?: number;
  standard?: string;
  conservation?: string;
  publishedAt?: string;
  collectedAt?: string;
  snapshotSha256?: string;
  sourceSnapshot?: Record<string, unknown>;
  areaType?: MarketAreaType;
  images?: MarketImage[];
  fieldEvidence?: Record<string, MarketFieldEvidence>;
  comparabilityScore?: number;
  validationIssues?: string[];
  duplicateGroupId?: string;
  isDuplicate?: boolean;
  reviewStatus: MarketCandidateReviewStatus;
  exclusionReason?: string;
  incorporatedSampleId?: string;
  isDemo?: boolean;
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketSearchQueryRecord {
  id: string;
  jobId: string;
  propertyId?: string;
  executedAtIso: string;
  criteria: MarketSearchCriteria;
  adjustmentsApplied?: string[];
  providersQueried?: MarketProviderExecutionResult[];
  counts: {
    found: number;
    valid: number;
    duplicated: number;
    incomplete: number;
    incompatible: number;
    discarded: number;
    incorporated: number;
  };
  warnings?: string[];
  lifecycleStatus?: MarketResearchLifecycleStatus;
  coverageNote?: string;
  propertyFingerprint?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface PropertyResearchRun {
  id: string;
  propertyId: string;
  status: MarketResearchLifecycleStatus;
  triggerReason: 'cadastro_inicial' | 'atualizacao_cadastral' | 'manual' | 'retomada';
  propertyFingerprint?: string;
  startedAtIso: string;
  finishedAtIso?: string;
  criteria: MarketSearchCriteria;
  adjustmentsApplied?: string[];
  providersQueried?: MarketProviderExecutionResult[];
  counts: {
    found: number;
    valid: number;
    duplicated: number;
    incomplete: number;
    incompatible: number;
    discarded: number;
    incorporated: number;
  };
  warnings?: string[];
  coverageNote?: string;
  errorMessage?: string;
  attemptNumber?: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GeocodeResult {
  normalizedAddress: string;
  street?: string;
  streetNumber?: string;
  neighborhood?: string;
  city: string;
  state: string;
  zipCode?: string;
  ibgeCode?: string;
  latitude?: number;
  longitude?: number;
  precision: 'exata' | 'logradouro' | 'bairro' | 'municipio' | 'manual' | 'nenhuma';
  sources: string[];
  warnings: string[];
  attribution?: string;
  queriedAtIso: string;
}

export interface DossierSectionSummary {
  key: string;
  label: string;
  status: DossierSectionStatus;
  filledCount: number;
  totalCount: number;
  note?: string;
}

export interface ReconciliationQueueItem {
  id: string;
  entityType: 'property_document' | 'property_evidence';
  entityId: string;
  propertyId?: string;
  storageBackend: 'supabase_storage' | 'indexeddb_local';
  storagePath: string;
  errorMessage: string;
  status: 'pendente' | 'resolvido';
  createdBy: string;
  createdAt?: unknown;
}

export interface CalculationRecord {
  id: string;
  calculationContractVersion?: string;
  canonicalizationVersion?: string;
  hashAlgorithm?: string;
  engineId?: string;
  engineVersion?: string;
  modelId?: string;
  modelVersion?: string;
  methodologyCatalogVersion?: string;
  referenceDate?: string;
  executedAt?: string;
  runStatus?: 'calculated' | 'pending_review' | 'reviewed' | 'invalidated' | 'superseded';
  inputFingerprint?: string;
  outputFingerprint?: string;
  inputSnapshot?: Record<string, unknown>;
  inputReferences?: Array<Record<string, unknown>>;
  humanDecisions?: Array<Record<string, unknown>>;
  calculationSteps?: Array<Record<string, unknown>>;
  versionNumber: number;
  methodologyDecisionId?: string;
  method: ValuationMethod;
  modelName: string;
  summary?: string;
  estimatedValue?: number;
  estimatedUnitValue?: number;
  minInterval80?: number;
  maxInterval80?: number;
  rSquared?: number;
  adjustedRSquared?: number;
  fStatistic?: number;
  stdError?: number;
  framingGrade?: string;
  precisionGrade?: string;
  parameters?: Record<string, unknown>;
  results?: Record<string, unknown>;
  warnings?: string[];
  professionalReview?: {
    id: string; decision: 'approved' | 'rejected' | 'returned_for_correction' | 'stale'; rationale: string;
    reviewerName: string; reviewerCouncil: string; reviewerRegistration: string; reviewerId: string; reviewedAt: string;
    inputFingerprint: string; outputFingerprint: string;
  };
  createdBy: string;
  createdAt?: unknown;
}

export interface ChecklistItem {
  id: string;
  label: string;
  category: string;
  checked: boolean;
  note?: string;
}

export interface InspectionRecord {
  id: string;
  title: string;
  inspectionDate?: string;
  weather?: string;
  participants?: string;
  environments?: string[];
  checklist?: ChecklistItem[];
  measurements?: string;
  generalNotes?: string;
  syncVersion: number;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InspectionFinding {
  id: string;
  number?: number;
  room: string;
  element: string;
  category: string;
  severity: SeverityLevel;
  statementType: StatementType;
  description: string;
  technicalNote?: string;
  recommendation?: string;
  measurements?: string;
  photoIds?: string[];
  syncVersion?: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobPhoto {
  id: string;
  number?: number;
  room: string;
  caption: string;
  takenDate?: string;
  findingId?: string;
  // Caminho do arquivo no Storage (Supabase Storage ou IndexedDB local).
  storagePath?: string;
  storageBackend: StorageBackend;
  originalFileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  sha256?: string;
  // dataUrl mantido apenas para compatibilidade com registros antigos; nao usar para novas gravacoes.
  dataUrl?: string;
  createdBy: string;
  createdAt?: unknown;
}

/** Entrada para criacao de nova foto: o storageBackend e preenchido pelo upload. */
export interface CreateJobPhotoInput {
  number?: number;
  room: string;
  caption: string;
  takenDate?: string;
  findingId?: string;
  file: File;
  propertyId: string;
}

export interface ReportSectionContent {
  id: string;
  number: string;
  title: string;
  content: string;
  autoSource?: string;
  generatedBy?: 'deterministic' | 'manual';
  required?: boolean;
}

export interface TechnicalReport {
  id: string;
  projectId?: string;
  title: string;
  templateId: string;
  templateVersion: string;
  normativeEdition?: string;
  status: ReportStatus;
  activeVersion: number;
  locked: boolean;
  sections?: ReportSectionContent[];
  responsibleName?: string;
  responsibleCouncil?: string;
  artRrtNumber?: string;
  reviewerName?: string;
  executiveSummary?: string;
  conclusions?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReportVersion {
  id: string;
  versionNumber: number;
  status: 'emitido' | 'retificado';
  snapshotReason?: string;
  templateId?: string;
  templateVersion?: string;
  normativeEdition?: string;
  contentSnapshot?: Record<string, unknown>;
  engineVersion?: string;
  inputSha256?: string;
  outputSha256?: string;
  generationMetadata?: Record<string, unknown>;
  generatedAt?: string;
  issuedBy: string;
  createdAt?: unknown;
}

export interface ReportTemplate {
  id: string;
  code: string;
  name: string;
  modality: JobModality;
  version: string;
  normativeEdition?: string;
  normativeCodes?: string[];
  description?: string;
  sourceReference?: string;
  sourceInstitution?: string;
  sourceSha256?: string;
  sections: ReportSectionContent[];
  sourceType: 'nativo' | 'personalizado_upload';
  isActive?: boolean;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt?: unknown;
}

export interface NormativeReference {
  code: string;
  title: string;
  edition: string;
  scope: string;
  applicableModalities: JobModality[];
  checklistNotes: string[];
  copyrightNotice: string;
}

export interface ImageCatalogItem {
  id: string;
  title: string;
  category: string;
  subcategory: string;
  description: string;
  propertyType: string;
  environment: string;
  constructionElement: string;
  condition: string;
  tags: string[];
  storagePath: string;
  thumbnailPath: string;
  mimeType: string;
  width: number;
  height: number;
  source: string;
  license: string;
  isDemo: boolean;
  createdAt: string;
}

export const MODALITY_LABELS: Record<JobModality, string> = {
  avaliacao_urbana: 'Avaliação Urbana',
  avaliacao_rural: 'Avaliação Rural',
  vistoria_constatacao: 'Vistoria de Constatação',
  vistoria_conformidade: 'Análise de Conformidade',
  vistoria_causalidade: 'Análise de Causalidade',
  exame_tecnico: 'Exame Técnico',
  pericia: 'Perícia de Engenharia',
};

export const STATUS_LABELS: Record<JobStatus, string> = {
  planejamento: 'Planejamento',
  campo: 'Em campo',
  analise: 'Em análise',
  revisao: 'Em revisão',
  aprovado: 'Aprovado',
  emitido: 'Emitido',
  retificado: 'Retificado',
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  rascunho: 'Rascunho',
  em_revisao: 'Em revisão',
  aprovado: 'Aprovado',
  emitido: 'Emitido',
  retificado: 'Retificado',
};

export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  gestor: 'Gestor',
  profissional: 'Profissional',
  avaliador: 'Avaliador',
  perito: 'Perito',
  revisor: 'Revisor',
  colaborador: 'Colaborador',
  consulta: 'Consulta',
};

export const SEVERITY_LABELS: Record<SeverityLevel, string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
  critica: 'Crítica',
};

export const METHOD_LABELS: Record<ValuationMethod, string> = {
  comparativo_direto: 'Comparativo Direto de Dados de Mercado',
  evolutivo: 'Método Evolutivo',
  involutivo: 'Método Involutivo',
  capitalizacao_renda: 'Capitalização da Renda',
  comparacao_direta_custo: 'Comparação Direta de Custo',
  quantificacao_custo: 'Quantificação de Custo',
};

export const DOCUMENT_CATEGORY_LABELS: Record<PropertyDocumentCategory, string> = {
  matricula_registro: 'Matrículas e registros',
  certidao: 'Certidões',
  escritura: 'Escrituras',
  planta: 'Plantas',
  projeto_arquitetonico: 'Projetos arquitetônicos',
  projeto_complementar: 'Projetos complementares',
  alvara_licenca: 'Alvarás e licenças',
  habite_se: 'Habite-se',
  documento_municipal: 'Documentos municipais',
  documento_ambiental: 'Documentos ambientais',
  vistoria: 'Vistorias',
  avaliacao: 'Avaliações',
  pericia: 'Perícias',
  laudo_parecer: 'Laudos e pareceres',
  memoria_calculo: 'Memórias de cálculo',
  outro: 'Outros documentos',
};

export const DOCUMENT_CONFERENCE_LABELS: Record<DocumentConferenceStatus, string> = {
  conferido: 'Conferido',
  pendente: 'Pendente de conferência',
  inconsistente: 'Inconsistência identificada',
  rascunho: 'Rascunho',
  emitido: 'Emitido',
  retificado: 'Retificado',
};

export const VERIFICATION_LABELS: Record<InformationVerification, string> = {
  confirmado_documentalmente: 'Confirmado documentalmente',
  declarado: 'Declarado',
  nao_verificado: 'Não verificado',
};

export const STATEMENT_NATURE_LABELS: Record<StatementNature, string> = {
  informacao_documental: 'Informação documental',
  declarado_terceiro: 'Declarado por terceiros',
  observacao_direta: 'Observação direta',
  medicao: 'Medição',
  hipotese: 'Hipótese',
  analise: 'Análise',
  conclusao_tecnica: 'Conclusão técnica',
};

export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  fotografia: 'Fotografia',
  video: 'Vídeo',
  medicao: 'Medição',
  documento_campo: 'Documento de campo',
  registro_vistoria: 'Registro de vistoria',
  outro: 'Outro arquivo técnico',
};

export const HISTORY_EVENT_LABELS: Record<PropertyHistoryEventType, string> = {
  criacao_imovel: 'Inclusão do imóvel',
  alteracao_cadastral: 'Alteração cadastral',
  inclusao_documento: 'Inclusão de documento',
  inclusao_evidencia: 'Inclusão de evidência',
  vistoria: 'Vistoria',
  avaliacao: 'Avaliação',
  pericia: 'Perícia',
  emissao_documento: 'Emissão de documento',
  retificacao: 'Retificação',
  snapshot_dossie: 'Snapshot do dossiê',
  atualizacao_tecnica: 'Atualização técnica',
};

export const STORAGE_BACKEND_LABELS: Record<StorageBackend, string> = {
  supabase_storage: 'Supabase Storage (nuvem)',
  indexeddb_local: 'Cofre local (aguarda Storage)',
  metadata_only: 'Somente registro',
};

export const DATA_NATURE_LABELS: Record<ReferenceDataNature, string> = {
  anuncio: 'Anúncio de oferta',
  transacao: 'Transação realizada',
  cadastro_imobiliario: 'Cadastro imobiliário',
  estatistica_agregada: 'Estatística agregada',
  outra_referencia: 'Outra referência pública',
};

export const RESEARCH_STATUS_LABELS: Record<MarketResearchLifecycleStatus, string> = {
  aguardando_pesquisa: 'Aguardando pesquisa',
  pesquisando: 'Pesquisando',
  parcial: 'Pesquisa parcial',
  concluida: 'Pesquisa concluída',
  sem_referencias: 'Sem referências disponíveis',
  falha_temporaria: 'Falha temporária',
  desatualizada: 'Pesquisa desatualizada',
};

export const DOSSIER_SECTION_STATUS_LABELS: Record<DossierSectionStatus, string> = {
  completo: 'Completo',
  pendente: 'Pendente',
  nao_informado: 'Não informado',
  nao_aplicavel: 'Não aplicável',
  em_processamento: 'Em processamento',
  indisponivel: 'Indisponível',
};

export const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

export const VALUATION_PURPOSES = [
  'Garantia / Alienação fiduciária',
  'Compra e venda',
  'Partilha / Inventário / Judicial',
  'Locação / Revisional',
  'Fins contábeis / Patrimonial',
  'Seguros / Sinistro',
  'Desapropriação',
  'Vistoria / Diagnóstico técnico',
  'Outra finalidade',
] as const;

// --- AI Model Router, Grounding, RAG & Traceable Evidence ---

export type AiProviderId =
  | 'nvidia_nim_primary'
  | 'nvidia_nim_fast'
  | 'gemini_secondary'
  | 'custom_openai_compatible';

export type AiFailureReason =
  | 'not_configured'
  | 'timeout'
  | 'http_error'
  | 'empty_response'
  | 'invalid_json'
  | 'missing_required_fields'
  | 'validation_failed'
  | 'network_error';

export type AiExecutionStatus =
  | 'success'
  | 'insufficient_evidence'
  | 'all_models_failed';

export interface AiModelAttempt {
  providerId: AiProviderId;
  model: string;
  order: number;
  status: 'success' | 'failed' | 'skipped';
  failureReason?: AiFailureReason;
  httpStatus?: number;
  elapsedMs: number;
  detail?: string;
}

export interface AiExecutionLog {
  id: string;
  orgId?: string;
  jobId?: string;
  propertyId?: string;
  task: string;
  status: AiExecutionStatus;
  selectedProviderId?: AiProviderId;
  selectedModel?: string;
  usedFallback: boolean;
  attempts: AiModelAttempt[];
  evidenceCount: number;
  evidenceIds: string[];
  validationIssues?: string[];
  ragMode?: 'nvidia_hybrid' | 'semantic_hybrid' | 'lexical_spatial_fallback' | 'none';
  actorUid: string;
  createdAt?: unknown;
}

export interface AiProviderStatus {
  providerId: AiProviderId;
  label: string;
  role: 'principal' | 'fallback_rapido' | 'fallback_secundario' | 'fallback_adicional';
  model: string;
  configured: boolean;
  endpointHost?: string;
  notes: string;
}

export interface DocumentEmbedding {
  id: string;
  sourceType:
    | 'property_document'
    | 'property_evidence'
    | 'research_candidate'
    | 'market_sample'
    | 'finding'
    | 'knowledge_document';
  sourceId: string;
  propertyId?: string;
  jobId?: string;
  dataNature?: ReferenceDataNature;
  model: string;
  dimensions: number;
  vector: number[];
  textDigest: string;
  sha256?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface ValuationEvidenceLink {
  id: string;
  jobId: string;
  propertyId?: string;
  reportId?: string;
  reportVersion?: number;
  searchId?: string;
  evidenceType: 'sample' | 'research_candidate' | 'property_document' | 'property_evidence' | 'calculation';
  evidenceId: string;
  sourceName: string;
  dataNature?: ReferenceDataNature;
  snapshotSummary: string;
  sourceUrl?: string;
  collectedAtIso?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface RagEvidenceChunk {
  id: string;
  sourceType:
    | 'property_document'
    | 'property_evidence'
    | 'research_candidate'
    | 'market_sample'
    | 'finding'
    | 'knowledge_document';
  sourceId: string;
  sourceName: string;
  title: string;
  content: string;
  dataNature?: ReferenceDataNature;
  propertyCategory?: 'urbano' | 'rural';
  propertyType?: string;
  city?: string;
  state?: string;
  neighborhood?: string;
  totalPrice?: number;
  area?: number;
  unitPrice?: number;
  distanceKm?: number;
  listingUrl?: string;
  collectedAt?: string;
  isDemo?: boolean;
  score: number;
  lexicalScore: number;
  vectorScore?: number;
  rerankScore?: number;
  comparabilityScore?: number;
}

export interface RagQueryResult {
  mode: 'nvidia_hybrid' | 'semantic_hybrid' | 'lexical_spatial_fallback';
  embeddingModel?: string;
  rerankModel?: string;
  totalConsidered: number;
  filteredOutByComparability: number;
  chunks: RagEvidenceChunk[];
  warnings: string[];
}

export const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  nvidia_nim_primary: 'NVIDIA NIM — Principal (Nemotron Super VL)',
  nvidia_nim_fast: 'NVIDIA NIM — Fallback rápido (Nemotron Nano)',
  gemini_secondary: 'Gemini — Fallback secundário',
  custom_openai_compatible: 'API compatível — Fallback adicional',
};

