import {
  ArrowLeft,
  Download,
  Eye,
  FileArchive,
  FilePlus2,
  FileText,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDossierZip,
  generateConsolidatedDossierPdf,
  type StandaloneDocType,
} from '../engine/dossierExportEngine';
import { formatBRL, formatNumber } from '../engine/valuationEngine';
import {
  evaluateDossierCompleteness,
  shouldAutoRefreshResearch,
} from '../engine/dossierIntelligence';
import {
  lookupAddressFree,
  pollPropertyAutoResearch,
} from '../lib/autoResearchClient';
import {
  createDossierSnapshot,
  listIssuedReportFiles,
  createPropertyDocument,
  createPropertyEvidence,
  reviewPropertyDocumentExtraction,
  deletePropertyDocument,
  deletePropertyEvidence,
  listDossierSnapshots,
  listCalculations,
  listFindings,
  listInspections,
  listPhotos,
  listReports,
  listReportVersions,
  listSamples,
  listPropertyDocuments,
  listPropertyEvidence,
  listPropertyHistory,
  listPropertyResearchCandidates,
  listPropertyResearchRuns,
  saveProperty,
  updatePropertyDocumentMeta,
  updatePropertyResearchState,
} from '../lib/dataService';
import {
  computeSha256Hex,
  formatFileSize,
  loadOriginalFileBlob,
  removeOriginalFile,
  triggerBrowserDownload,
  uploadOriginalFile,
} from '../lib/fileStorage';
import {
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_CONFERENCE_LABELS,
  DOSSIER_SECTION_STATUS_LABELS,
  EVIDENCE_KIND_LABELS,
  HISTORY_EVENT_LABELS,
  METHOD_LABELS,
  MODALITY_LABELS,
  RESEARCH_STATUS_LABELS,
  STATEMENT_NATURE_LABELS,
  STATUS_LABELS,
  STORAGE_BACKEND_LABELS,
  VERIFICATION_LABELS,
  type Client,
  type DocumentConferenceStatus,
  type DossierSnapshot,
  type EvidenceKind,
  type InformationVerification,
  type InspectionFinding,
  type JobModality,
  type MarketListingCandidate,
  type MarketSample,
  type MemberRole,
  type Organization,
  type Property,
  type PropertyDocument,
  type PropertyDocumentExtraction,
  type PropertyDocumentCategory,
  type PropertyEvidence,
  type PropertyHistoryEvent,
  type PropertyResearchRun,
  type StatementNature,
  type TechnicalJob,
} from '../types/domain';
import { hasPermission } from '../lib/rbac';
import { getSupabaseClient } from '../lib/supabase';
import { PropertyMarketResearchSection } from './PropertyMarketResearchSection';

export type DossierTab =
  | 'visao_geral'
  | 'identificacao'
  | 'documentacao'
  | 'caracterizacao'
  | 'evidencias'
  | 'pesquisa'
  | 'vistorias'
  | 'avaliacoes'
  | 'pericias'
  | 'historico';

export const DOSSIER_TABS: Array<{ key: DossierTab; label: string }> = [
  { key: 'visao_geral', label: 'Visão geral' },
  { key: 'identificacao', label: 'Identificação' },
  { key: 'caracterizacao', label: 'Caracterização' },
  { key: 'documentacao', label: 'Documentação' },
  { key: 'evidencias', label: 'Evidências' },
  { key: 'pesquisa', label: 'Pesquisa de mercado' },
  { key: 'vistorias', label: 'Vistorias' },
  { key: 'avaliacoes', label: 'Avaliações' },
  { key: 'pericias', label: 'Perícias' },
  { key: 'historico', label: 'Histórico' },
];

const IDENTIFICATION_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'address', label: 'Endereço' },
  { key: 'city', label: 'Município / UF' },
  { key: 'coordinates', label: 'Coordenadas geográficas' },
  { key: 'matricula', label: 'Matrícula / Registro' },
  { key: 'inscricaoImobiliaria', label: 'Inscrição imobiliária' },
  { key: 'ownerName', label: 'Titularidade informada' },
  { key: 'areas', label: 'Áreas (terreno / construída / privativa)' },
];

function formatTimestamp(ts: unknown): string {
  if (!ts) return '—';
  const secs = (ts as { seconds?: number })?.seconds;
  if (typeof secs === 'number') {
    return new Date(secs * 1000).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return '—';
}

interface PropertyDossierViewProps {
  org: Organization;
  role: MemberRole;
  property: Property;
  clients: Client[];
  jobs: TechnicalJob[];
  onBack: () => void;
  backLabel?: string;
  onPropertyUpdated: () => Promise<void>;
  onOpenJob: (job: TechnicalJob) => void;
  onCreateJobForProperty: (propertyId: string, modality: JobModality) => void;
  activeTab: DossierTab;
  onTabChange: (tab: DossierTab) => void;
}

export function PropertyDossierView({
  org,
  role,
  property,
  clients,
  jobs,
  onBack,
  backLabel = 'Voltar para imóveis',
  onPropertyUpdated,
  onOpenJob,
  onCreateJobForProperty,
  activeTab,
  onTabChange,
}: PropertyDossierViewProps) {
  const canWriteTech = hasPermission(role, 'properties.write');
  const canWriteDocuments = hasPermission(role, 'documents.write');
  const canReviewDocuments = canWriteDocuments;
  const isAdmin = hasPermission(role, 'org.manage');
  const canIssue = hasPermission(role, 'reports.approve_issue');

  const tab = activeTab;
  const setTab = onTabChange;
  const [documents, setDocuments] = useState<PropertyDocument[]>([]);
  const [evidence, setEvidence] = useState<PropertyEvidence[]>([]);
  const [history, setHistory] = useState<PropertyHistoryEvent[]>([]);
  const [snapshots, setSnapshots] = useState<DossierSnapshot[]>([]);
  const [researchRuns, setResearchRuns] = useState<PropertyResearchRun[]>([]);
  const [researchCandidates, setResearchCandidates] = useState<MarketListingCandidate[]>([]);
  const [forensicFindings, setForensicFindings] = useState<Record<string, InspectionFinding[]>>({});
  const [loading, setLoading] = useState(true);
  const [geocoding, setGeocoding] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [extractingDocumentId, setExtractingDocumentId] = useState<string | null>(null);

  // Preview modal
  const [preview, setPreview] = useState<{
    title: string;
    mimeType: string;
    url: string;
    text?: string;
    fileName: string;
  } | null>(null);

  // Confirm delete inline modal
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'document'; record: PropertyDocument }
    | { kind: 'evidence'; record: PropertyEvidence }
    | null
  >(null);

  // Property editable form state (Identificação + Caracterização)
  const [form, setForm] = useState<Partial<Property>>({});
  const [savingProp, setSavingProp] = useState(false);

  // New document upload form
  const [showDocForm, setShowDocForm] = useState(false);
  const [docName, setDocName] = useState('');
  const [docCategory, setDocCategory] = useState<PropertyDocumentCategory>('matricula_registro');
  const [docIssueDate, setDocIssueDate] = useState('');
  const [docOrigin, setDocOrigin] = useState('');
  const [docStatus, setDocStatus] = useState<DocumentConferenceStatus>('pendente');
  const [docNature, setDocNature] = useState<StatementNature>('informacao_documental');
  const [docNotes, setDocNotes] = useState('');
  const [docJobId, setDocJobId] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);

  // New evidence upload form
  const [showEvForm, setShowEvForm] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evKind, setEvKind] = useState<EvidenceKind>('fotografia');
  const [evNature, setEvNature] = useState<StatementNature>('observacao_direta');
  const [evDate, setEvDate] = useState(new Date().toISOString().slice(0, 10));
  const [evOrigin, setEvOrigin] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evJobId, setEvJobId] = useState('');
  const [evFile, setEvFile] = useState<File | null>(null);

  useEffect(() => {
    setForm({
      ...property,
      fieldVerification: { ...(property.fieldVerification ?? {}) },
    });
  }, [property]);

  const linkedJobs = useMemo(
    () => jobs.filter((j) => j.propertyId === property.id),
    [jobs, property.id],
  );
  const inspectionJobs = useMemo(
    () =>
      linkedJobs.filter((j) =>
        ['vistoria_constatacao', 'vistoria_conformidade', 'vistoria_causalidade'].includes(j.modality),
      ),
    [linkedJobs],
  );
  const valuationJobs = useMemo(
    () => linkedJobs.filter((j) => j.modality === 'avaliacao_urbana' || j.modality === 'avaliacao_rural'),
    [linkedJobs],
  );
  const forensicJobs = useMemo(
    () => linkedJobs.filter((j) => j.modality === 'pericia' || j.modality === 'exame_tecnico'),
    [linkedJobs],
  );

  const client = useMemo(
    () => clients.find((c) => c.id === property.clientId),
    [clients, property.clientId],
  );

  const loadDossier = useCallback(async () => {
    setLoading(true);
    try {
      const [docs, evs, his, snaps, runs, cands] = await Promise.all([
        listPropertyDocuments(org.id, property.id),
        listPropertyEvidence(org.id, property.id),
        listPropertyHistory(org.id, property.id),
        listDossierSnapshots(org.id, property.id),
        listPropertyResearchRuns(org.id, property.id).catch(() => [] as PropertyResearchRun[]),
        listPropertyResearchCandidates(org.id, property.id).catch(() => [] as MarketListingCandidate[]),
      ]);
      setDocuments(docs);
      setEvidence(evs);
      setHistory(his);
      setSnapshots(snaps);
      setResearchRuns(runs);
      setResearchCandidates(cands);

      // Load findings for inspection & forensic jobs linked to this property
      const relevant = jobs.filter(
        (j) => j.propertyId === property.id && !j.modality.startsWith('avaliacao'),
      );
      if (relevant.length > 0) {
        const entries = await Promise.all(
          relevant.slice(0, 12).map(async (j) => {
            try {
              const f = await listFindings(org.id, j.id);
              return [j.id, f] as const;
            } catch {
              return [j.id, [] as InspectionFinding[]] as const;
            }
          }),
        );
        setForensicFindings(Object.fromEntries(entries));
      } else {
        setForensicFindings({});
      }
    } catch (err) {
      console.error('Erro ao carregar dossiê:', err);
      setBanner({ type: 'err', text: 'Não foi possível carregar todos os dados do dossiê.' });
    } finally {
      setLoading(false);
    }
  }, [org.id, property.id, jobs]);

  useEffect(() => {
    loadDossier();
  }, [loadDossier]);

  // Live background polling when automatic market research is running
  useEffect(() => {
    if (property.marketResearchStatus !== 'pesquisando' || !property.marketResearchLastRunId) {
      return;
    }
    const controller = new AbortController();
    void pollPropertyAutoResearch({
      orgId: org.id,
      propertyId: property.id,
      runId: property.marketResearchLastRunId,
      propertyFingerprint: property.marketResearchFingerprint,
      signal: controller.signal,
      onUpdate: (_status, finished) => {
        if (finished) {
          void loadDossier();
          void onPropertyUpdated();
        }
      },
    });
    return () => controller.abort();
  }, [
    org.id,
    property.id,
    property.marketResearchStatus,
    property.marketResearchLastRunId,
    property.marketResearchFingerprint,
    loadDossier,
    onPropertyUpdated,
  ]);

  const completeness = useMemo(
    () =>
      evaluateDossierCompleteness({
        property,
        documents,
        evidence,
        jobs,
        researchRuns,
        researchCandidates,
      }),
    [property, documents, evidence, jobs, researchRuns, researchCandidates],
  );

  useEffect(() => {
    return () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  const closePreview = () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
    setPreview(null);
  };

  const setVerification = (field: string, value: InformationVerification) => {
    setForm((prev) => ({
      ...prev,
      fieldVerification: { ...(prev.fieldVerification ?? {}), [field]: value },
    }));
  };

  const handleSaveProperty = async () => {
    if (!canWriteTech) return;
    setSavingProp(true);
    setBanner(null);
    try {
      const payload: Omit<Property, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
        code: form.code?.trim() || undefined,
        title: (form.title ?? property.title).trim(),
        category: form.category ?? property.category,
        propertyType: (form.propertyType ?? property.propertyType).trim(),
        purpose: form.purpose?.trim() || undefined,
        defaultModality: form.defaultModality || undefined,
        requesterName: form.requesterName?.trim() || undefined,
        address: form.address?.trim() || undefined,
        street: form.street?.trim() || undefined,
        streetNumber: form.streetNumber?.trim() || undefined,
        complement: form.complement?.trim() || undefined,
        locationReference: form.locationReference?.trim() || undefined,
        normalizedAddress: form.normalizedAddress?.trim() || undefined,
        neighborhood: form.neighborhood?.trim() || undefined,
        city: (form.city ?? property.city).trim(),
        state: (form.state ?? property.state).trim().toUpperCase(),
        ibgeCode: form.ibgeCode?.trim() || undefined,
        zipCode: form.zipCode?.trim() || undefined,
        latitude: form.latitude !== undefined && form.latitude !== null && String(form.latitude) !== '' ? Number(form.latitude) : undefined,
        longitude: form.longitude !== undefined && form.longitude !== null && String(form.longitude) !== '' ? Number(form.longitude) : undefined,
        geocodeSource: form.geocodeSource?.trim() || undefined,
        geocodePrecision: form.geocodePrecision || undefined,
        geocodedAt: form.geocodedAt || undefined,
        matricula: form.matricula?.trim() || undefined,
        cartorio: form.cartorio?.trim() || undefined,
        inscricaoImobiliaria: form.inscricaoImobiliaria?.trim() || undefined,
        ownerName: form.ownerName?.trim() || undefined,
        landArea: form.landArea !== undefined && form.landArea !== null && String(form.landArea) !== '' ? Number(form.landArea) : undefined,
        builtArea: form.builtArea !== undefined && form.builtArea !== null && String(form.builtArea) !== '' ? Number(form.builtArea) : undefined,
        privateArea: form.privateArea !== undefined && form.privateArea !== null && String(form.privateArea) !== '' ? Number(form.privateArea) : undefined,
        usefulArea: form.usefulArea !== undefined && form.usefulArea !== null && String(form.usefulArea) !== '' ? Number(form.usefulArea) : undefined,
        ruralAreaHa: form.ruralAreaHa !== undefined && form.ruralAreaHa !== null && String(form.ruralAreaHa) !== '' ? Number(form.ruralAreaHa) : undefined,
        topography: form.topography?.trim() || undefined,
        constructiveStandard: form.constructiveStandard?.trim() || undefined,
        structuralSystem: form.structuralSystem?.trim() || undefined,
        roofType: form.roofType?.trim() || undefined,
        facadeMaterial: form.facadeMaterial?.trim() || undefined,
        windowFrames: form.windowFrames?.trim() || undefined,
        finishes: form.finishes?.trim() || undefined,
        installations: form.installations?.trim() || undefined,
        apparentAge: form.apparentAge !== undefined && form.apparentAge !== null && String(form.apparentAge) !== '' ? Number(form.apparentAge) : undefined,
        conservationState: form.conservationState?.trim() || undefined,
        bedrooms: form.bedrooms !== undefined && form.bedrooms !== null && String(form.bedrooms) !== '' ? Number(form.bedrooms) : undefined,
        bathrooms: form.bathrooms !== undefined && form.bathrooms !== null && String(form.bathrooms) !== '' ? Number(form.bathrooms) : undefined,
        parkingSpaces: form.parkingSpaces !== undefined && form.parkingSpaces !== null && String(form.parkingSpaces) !== '' ? Number(form.parkingSpaces) : undefined,
        floors: form.floors !== undefined && form.floors !== null && String(form.floors) !== '' ? Number(form.floors) : undefined,
        infrastructure: form.infrastructure?.trim() || undefined,
        surroundings: form.surroundings?.trim() || undefined,
        regionCharacteristics: form.regionCharacteristics?.trim() || undefined,
        fieldVerification: form.fieldVerification,
        notes: form.notes?.trim() || undefined,
        clientId: form.clientId || undefined,
      };
      await saveProperty(org.id, payload, property.id);
      const staleCheck =
        property.marketResearchFingerprint &&
        shouldAutoRefreshResearch(payload, property.marketResearchFingerprint);
      if (staleCheck && staleCheck.changed) {
        await updatePropertyResearchState(org.id, property.id, {
          marketResearchStatus: 'desatualizada',
          marketResearchCoverageNote: staleCheck.reason,
        }).catch(() => {});
      }
      await onPropertyUpdated();
      await loadDossier();
      setBanner({
        type: staleCheck && staleCheck.changed ? 'warn' : 'ok',
        text:
          staleCheck && staleCheck.changed
            ? 'Ficha atualizada. Como dados relevantes do imóvel mudaram, a pesquisa de mercado foi marcada como desatualizada.'
            : 'Ficha do imóvel atualizada e registrada no histórico.',
      });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao salvar imóvel.' });
    } finally {
      setSavingProp(false);
    }
  };

  const handleGeocodeFromDossier = async () => {
    setGeocoding(true);
    setBanner(null);
    try {
      const res = await lookupAddressFree(org.id, {
        zipCode: form.zipCode,
        street: form.street || form.address,
        streetNumber: form.streetNumber,
        neighborhood: form.neighborhood,
        city: form.city || property.city,
        state: form.state || property.state,
      });
      setForm((prev) => ({
        ...prev,
        normalizedAddress: res.normalizedAddress,
        address: prev.address || res.street || prev.address,
        neighborhood: prev.neighborhood || res.neighborhood,
        city: res.city || prev.city,
        state: res.state || prev.state,
        zipCode: prev.zipCode || res.zipCode,
        ibgeCode: res.ibgeCode || prev.ibgeCode,
        latitude: res.latitude ?? prev.latitude,
        longitude: res.longitude ?? prev.longitude,
        geocodeSource: res.sources.join(' + '),
        geocodePrecision: res.precision,
        geocodedAt: res.queriedAtIso,
      }));
      setBanner({
        type: 'ok',
        text: `Endereço normalizado (${res.precision}) via ${res.sources.join(', ')}. Clique em "Salvar alterações" para gravar.`,
      });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Falha ao localizar endereço.' });
    } finally {
      setGeocoding(false);
    }
  };

  const requestDocumentExtraction = async (documentId: string, force = false) => {
    const { data, error } = await getSupabaseClient().auth.getSession();
    if (error || !data.session?.access_token) throw new Error('Sessão expirada. Entre novamente para extrair o documento.');
    const response = await fetch('/api/documents/extract', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + data.session.access_token,
      },
      body: JSON.stringify({ orgId: org.id, documentId, force }),
    });
    const payload = await response.json() as { success?: boolean; error?: string; extraction?: { status?: string; warnings?: string[] } };
    if (!response.ok || !payload.success) throw new Error(payload.error || 'Não foi possível extrair informações do documento.');
    return payload;
  };

  const handleExtractDocument = async (document: PropertyDocument) => {
    setExtractingDocumentId(document.id);
    setBusyAction('Lendo o documento e identificando informações...');
    setBanner(null);
    try {
      const result = await requestDocumentExtraction(document.id, true);
      await loadDossier();
      await onPropertyUpdated();
      const warnings = result.extraction?.warnings ?? [];
      setBanner({
        type: warnings.length > 0 || result.extraction?.status !== 'concluido' ? 'warn' : 'ok',
        text: result.extraction?.status === 'concluido'
          ? 'Leitura concluída. Os campos extraídos aguardam conferência humana antes de serem utilizados no laudo.'
          : 'Arquivo original preservado. A leitura precisa de revisão manual: ' + (warnings[0] || 'não foi possível concluir a extração automática.'),
      });
    } catch (error) {
      setBanner({ type: 'warn', text: error instanceof Error ? error.message : 'Falha ao extrair informações.' });
    } finally {
      setExtractingDocumentId(null);
      setBusyAction(null);
    }
  };

  const handleReviewDocumentExtraction = async (
    extraction: PropertyDocumentExtraction,
    reviewStatus: 'validado' | 'rejeitado',
  ) => {
    setBusyAction(reviewStatus === 'validado' ? 'Validando dados extraídos...' : 'Rejeitando extração...');
    setBanner(null);
    try {
      await reviewPropertyDocumentExtraction(org.id, extraction.id, reviewStatus);
      await loadDossier();
      await onPropertyUpdated();
      setBanner({
        type: 'ok',
        text: reviewStatus === 'validado'
          ? 'Extração validada. Os campos conferidos passam a integrar a composição determinística do laudo, sem alterar automaticamente o cadastro do imóvel.'
          : 'Extração rejeitada. O conteúdo não será utilizado como fato no laudo.',
      });
    } catch (error) {
      setBanner({ type: 'err', text: error instanceof Error ? error.message : 'Falha ao revisar a extração.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docName.trim()) {
      setBanner({ type: 'err', text: 'Informe o nome do documento.' });
      return;
    }
    setBusyAction('Adicionando documento ao dossiê...');
    setBanner(null);
    try {
      const explicitId = `pdoc_${Math.random().toString(36).slice(2, 12)}`;
      let fileMeta: {
        storageBackend: PropertyDocument['storageBackend'];
        storagePath?: string;
        originalFileName?: string;
        mimeType?: string;
        fileSizeBytes?: number;
        sha256?: string;
      } = { storageBackend: 'metadata_only' };

      if (docFile) {
        fileMeta = await uploadOriginalFile({
          orgId: org.id,
          propertyId: property.id,
          kind: 'documents',
          itemId: explicitId,
          file: docFile,
        });
      }

      let extractionNotice = '';
      try {
        await createPropertyDocument(
          org.id,
          property.id,
          {
            name: docName.trim(),
            category: docCategory,
            issueDate: docIssueDate || undefined,
            sourceOrigin: docOrigin.trim() || undefined,
            notes: docNotes.trim() || undefined,
            conferenceStatus: docStatus,
            statementNature: docNature,
            jobId: docJobId || undefined,
            ...fileMeta,
          },
          explicitId,
        );
        if (docFile && fileMeta.storageBackend === 'supabase_storage') {
          try {
            const extractionResult = await requestDocumentExtraction(explicitId);
            extractionNotice = extractionResult.extraction?.status === 'concluido'
              ? ' Leitura assistida concluída; confira e valide os campos extraídos antes de usá-los no laudo.'
              : ' O arquivo foi preservado, mas a leitura automática precisa de revisão manual.';
          } catch (extractionError) {
            extractionNotice = ' O arquivo foi preservado; a extração não foi concluída: ' + (extractionError instanceof Error ? extractionError.message : 'erro de processamento.');
          }
        } else if (docFile) {
          extractionNotice = ' O arquivo está preservado apenas neste dispositivo; envie-o novamente com o armazenamento em nuvem habilitado para extrair informações.';
        }
      } catch (metaErr) {
        // Compensação para evitar binário órfão no Storage ou IndexedDB
        if (fileMeta.storagePath && fileMeta.storageBackend !== 'metadata_only') {
          await removeOriginalFile({
            storageBackend: fileMeta.storageBackend,
            storagePath: fileMeta.storagePath,
          });
        }
        throw metaErr;
      }

      setDocName('');
      setDocIssueDate('');
      setDocOrigin('');
      setDocNotes('');
      setDocFile(null);
      setDocJobId('');
      setShowDocForm(false);
      await loadDossier();
      await onPropertyUpdated();
      setBanner({
        type: fileMeta.storageBackend === 'indexeddb_local' || extractionNotice.includes('não foi concluída') || extractionNotice.includes('apenas neste dispositivo') ? 'warn' : 'ok',
        text:
          (fileMeta.storageBackend === 'indexeddb_local'
            ? 'Metadados salvos no banco PostgreSQL e arquivo original preservado no cofre local.'
            : docFile
              ? 'Documento e arquivo original preservados no dossiê.'
              : 'Registro documental salvo (sem arquivo binário anexado).') + extractionNotice,
      });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Falha ao incluir documento.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) {
      setBanner({ type: 'err', text: 'Informe o título da evidência.' });
      return;
    }
    setBusyAction('Registrando evidência...');
    setBanner(null);
    try {
      const explicitId = `ev_${Math.random().toString(36).slice(2, 12)}`;
      let fileMeta: {
        storageBackend: PropertyEvidence['storageBackend'];
        storagePath?: string;
        originalFileName?: string;
        mimeType?: string;
        fileSizeBytes?: number;
        sha256?: string;
      } = { storageBackend: 'metadata_only' };

      if (evFile) {
        fileMeta = await uploadOriginalFile({
          orgId: org.id,
          propertyId: property.id,
          kind: 'evidence',
          itemId: explicitId,
          file: evFile,
        });
      }

      try {
        await createPropertyEvidence(
          org.id,
          property.id,
          {
            title: evTitle.trim(),
            kind: evKind,
            statementNature: evNature,
            recordedDate: evDate || undefined,
            origin: evOrigin.trim() || undefined,
            description: evDesc.trim() || undefined,
            jobId: evJobId || undefined,
            ...fileMeta,
          },
          explicitId,
        );
      } catch (metaErr) {
        if (fileMeta.storagePath && fileMeta.storageBackend !== 'metadata_only') {
          await removeOriginalFile({
            storageBackend: fileMeta.storageBackend,
            storagePath: fileMeta.storagePath,
          });
        }
        throw metaErr;
      }

      setEvTitle('');
      setEvOrigin('');
      setEvDesc('');
      setEvFile(null);
      setEvJobId('');
      setShowEvForm(false);
      await loadDossier();
      await onPropertyUpdated();
      setBanner({
        type: fileMeta.storageBackend === 'indexeddb_local' ? 'warn' : 'ok',
        text:
          fileMeta.storageBackend === 'indexeddb_local'
            ? 'Evidência registrada com hash SHA-256 e arquivo preservado no cofre local (configure o Supabase Storage para acesso em outros dispositivos).'
            : 'Evidência preservada no dossiê do imóvel.',
      });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Falha ao registrar evidência.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadFile = async (
    item: {
      name: string;
      originalFileName?: string;
      storageBackend: PropertyDocument['storageBackend'];
      storagePath?: string;
    },
  ) => {
    setBanner(null);
    try {
      const blob = await loadOriginalFileBlob({
        storageBackend: item.storageBackend,
        storagePath: item.storagePath,
      });
      triggerBrowserDownload(blob, item.originalFileName || item.name);
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Arquivo indisponível.' });
    }
  };

  const handlePreviewFile = async (item: {
    name: string;
    originalFileName?: string;
    mimeType?: string;
    storageBackend: PropertyDocument['storageBackend'];
    storagePath?: string;
  }) => {
    setBanner(null);
    try {
      const blob = await loadOriginalFileBlob({
        storageBackend: item.storageBackend,
        storagePath: item.storagePath,
      });
      const mime = item.mimeType || blob.type || 'application/octet-stream';
      const url = URL.createObjectURL(blob);
      if (mime.startsWith('text/')) {
        const text = (await blob.text()).slice(0, 12000);
        setPreview({ title: item.name, mimeType: mime, url, text, fileName: item.originalFileName || item.name });
      } else {
        setPreview({ title: item.name, mimeType: mime, url, fileName: item.originalFileName || item.name });
      }
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Não foi possível visualizar este arquivo.' });
    }
  };

  const handleUpdateConference = async (docRec: PropertyDocument, nextStatus: DocumentConferenceStatus) => {
    if (!canWriteTech) return;
    if ((nextStatus === 'emitido' || nextStatus === 'retificado') && !canIssue) {
      setBanner({ type: 'err', text: 'Apenas proprietários, administradores e revisores podem marcar como emitido/retificado.' });
      return;
    }
    try {
      await updatePropertyDocumentMeta(org.id, property.id, docRec.id, { conferenceStatus: nextStatus });
      await loadDossier();
      await onPropertyUpdated();
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao atualizar situação.' });
    }
  };

  const executeConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyAction('Removendo registro...');
    try {
      const outcome =
        confirmDelete.kind === 'document'
          ? await deletePropertyDocument(org.id, property.id, confirmDelete.record)
          : await deletePropertyEvidence(org.id, property.id, confirmDelete.record);
      setConfirmDelete(null);
      await loadDossier();
      await onPropertyUpdated();
      if (outcome.binaryCleanupPending && outcome.warning) {
        setBanner({ type: 'warn', text: outcome.warning });
      } else {
        setBanner({ type: 'ok', text: 'Registro e binário associado removidos.' });
      }
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Falha ao remover registro.' });
    } finally {
      setBusyAction(null);
    }
  };

  const persistDossierExport = async (params: {
    blob: Blob;
    fileName: string;
    mimeType: 'application/pdf' | 'application/zip';
    title: string;
    exportType: DossierSnapshot['exportType'];
    itemCount: number;
  }) => {
    const file = new File([params.blob], params.fileName, { type: params.mimeType });
    const stored = await uploadOriginalFile({
      orgId: org.id,
      propertyId: property.id,
      kind: 'reports',
      itemId: `dossier_${Date.now()}`,
      file,
    });
    try {
      if (
        stored.storageBackend !== 'supabase_storage' ||
        stored.storageBucket !== 'reports' ||
        !stored.storagePath ||
        !/^[a-f0-9]{64}$/.test(stored.sha256 || '')
      ) {
        throw new Error('O arquivo foi gerado, mas não foi confirmado no armazenamento privado da plataforma. O histórico não foi finalizado.');
      }
      const snapshot = await createDossierSnapshot(org.id, property.id, {
        title: params.title,
        exportType: params.exportType,
        selectedDocumentIds: documents.map((d) => d.id),
        selectedEvidenceIds: evidence.map((e) => e.id),
        selectedJobIds: linkedJobs.map((j) => j.id),
        itemCount: params.itemCount,
        file: {
          storageBucket: stored.storageBucket,
          storagePath: stored.storagePath,
          fileName: stored.originalFileName || params.fileName,
          mimeType: stored.mimeType || params.mimeType,
          fileSizeBytes: stored.fileSizeBytes,
          sha256: stored.sha256,
        },
      });
      return snapshot;
    } catch (error) {
      await removeOriginalFile({
        storageBackend: stored.storageBackend,
        storageBucket: stored.storageBucket,
        storagePath: stored.storagePath,
      });
      throw error;
    }
  };

  const handleDownloadSnapshot = async (snapshot: DossierSnapshot) => {
    setBanner(null);
    try {
      if (!snapshot.storagePath || !snapshot.storageBucket || !snapshot.sha256) {
        throw new Error('Esta versão histórica foi registrada antes do armazenamento dos arquivos. Ela não possui um arquivo recuperável na plataforma.');
      }
      const blob = await loadOriginalFileBlob({
        storageBackend: 'supabase_storage',
        storageBucket: snapshot.storageBucket,
        storagePath: snapshot.storagePath,
      });
      const actualHash = await computeSha256Hex(blob);
      if (actualHash !== snapshot.sha256) {
        throw new Error('A integridade do arquivo histórico não confere com o SHA-256 registrado. O download foi interrompido.');
      }
      triggerBrowserDownload(blob, snapshot.fileName || snapshot.title);
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Não foi possível baixar o arquivo do histórico.' });
    }
  };

  const handleStandalonePdf = async (docType: StandaloneDocType) => {
    setBusyAction('Gerando e preservando documento PDF...');
    setBanner(null);
    try {
      const marketSamples = (await Promise.all(linkedJobs.map((job) => listSamples(org.id, job.id)))).flat();
      const pdf = await generateConsolidatedDossierPdf({
        organization: org,
        property,
        docType,
        documents,
        evidence,
        jobs: linkedJobs,
        marketSamples,
        marketCandidates: researchCandidates,
      });
      const blob = pdf.output('blob');
      const fileName = `${docType}_${property.code || property.id}_${new Date().toISOString().slice(0, 10)}.pdf`;
      const snap = await persistDossierExport({
        blob,
        fileName,
        mimeType: 'application/pdf',
        title: `PDF independente (${docType.replace(/_/g, ' ')})`,
        exportType: docType === 'dossie_completo' ? 'pdf_consolidado' : 'documento_independente',
        itemCount: documents.length + evidence.length + linkedJobs.length + marketSamples.length + researchCandidates.length,
      });
      triggerBrowserDownload(blob, fileName);
      await loadDossier();
      setBanner({ type: 'ok', text: `PDF preservado na plataforma e registrado como versão v${snap.versionNumber}.` });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao gerar PDF.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickZip = async () => {
    setBusyAction('Empacotando dossiê completo em ZIP...');
    setBanner(null);
    try {
      const technicalArtifacts = await Promise.all(linkedJobs.map(async (job) => {
        const [inspections, findings, photos, calculations, reports, samples] = await Promise.all([
          listInspections(org.id, job.id),
          listFindings(org.id, job.id),
          listPhotos(org.id, job.id),
          listCalculations(org.id, job.id),
          listReports(org.id, job.id),
          listSamples(org.id, job.id),
        ]);
        const reportVersions = (await Promise.all(
          reports.map((report) => listReportVersions(org.id, job.id, report.id)),
        )).flat();
        const reportFiles = await listIssuedReportFiles(org.id, reports.map((report) => report.id));
        const issuedReportFiles = reportFiles.filter((file) => reportVersions.some((version) => version.id === `${file.reportId}_v${file.versionNumber}`));
        return { job, inspections, findings, photos, calculations, reports, reportVersions, issuedReportFiles, samples: samples as MarketSample[] };
      }));
      const res = await buildDossierZip({
        property,
        documents,
        evidence,
        technicalArtifacts,
        marketCandidates: researchCandidates,
        includeIdentificationSummary: true,
        onProgress: (label) => setBusyAction(label),
      });
      if (res.skippedItems.length > 0) {
        const details = res.skippedItems.slice(0, 5).map((item) => item.name).join(', ');
        const remaining = res.skippedItems.length > 5 ? ` e mais ${res.skippedItems.length - 5}` : '';
        throw new Error(`O dossiê não foi arquivado porque ${res.skippedItems.length} arquivo(s) original(is) não puderam ser incluídos ou verificados: ${details}${remaining}. Corrija os anexos e gere uma nova versão.`);
      }
      const snap = await persistDossierExport({
        blob: res.blob,
        fileName: res.fileName,
        mimeType: 'application/zip',
        title: `Pacote ZIP do dossiê (${res.packedCount} arquivo(s))`,
        exportType: 'zip',
        itemCount: res.packedCount,
      });
      triggerBrowserDownload(res.blob, res.fileName);
      await loadDossier();
      setBanner({ type: 'ok', text: `Pacote ZIP v${snap.versionNumber} arquivado na plataforma com ${res.packedCount} arquivo(s) originais verificados.` });
    } catch (err) {
      setBanner({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao gerar pacote ZIP.' });
    } finally {
      setBusyAction(null);
    }
  };

  const pendingDocsCount = documents.filter(
    (d) => d.conferenceStatus === 'pendente' || d.conferenceStatus === 'inconsistente',
  ).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-[var(--border-subtle)] pb-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[15px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={handleQuickZip}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileArchive className="h-3.5 w-3.5" />
              Exportar ZIP
            </button>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => handleStandalonePdf('dossie_completo')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="h-3.5 w-3.5" />
              Gerar PDF consolidado
            </button>
          </div>
        </div>

        <div>
          <p className="font-mono text-[14px] text-[var(--text-muted)] tabular-nums">
            {property.code || property.id} · {property.category === 'urbano' ? 'Urbano' : 'Rural'} · {property.propertyType}
            {property.isDemo ? ' · [DEMO]' : ''}
          </p>
          <h1 className="font-display text-[30px] font-semibold text-[var(--text-primary)] mt-1">
            {property.title}
          </h1>
          <p className="text-[15px] text-[var(--text-muted)] mt-1">
            {property.address ? `${property.address} · ` : ''}
            {property.city}/{property.state}
            {client ? ` · Contratante: ${client.name}` : ''}
          </p>
        </div>

        {/* Flat summary line */}
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-[var(--text-muted)] tabular-nums pt-1">
          <span>
            <strong className="font-semibold text-[var(--text-primary)]">{documents.length}</strong> documento(s)
            {pendingDocsCount > 0 ? ` (${pendingDocsCount} pendente${pendingDocsCount > 1 ? 's' : ''})` : ''}
          </span>
          <span>
            <strong className="font-semibold text-[var(--text-primary)]">{evidence.length}</strong> evidência(s)
          </span>
          <span>
            <strong className="font-semibold text-[var(--text-primary)]">{linkedJobs.length}</strong> trabalho(s) técnico(s)
          </span>
          <span>
            <strong className="font-semibold text-[var(--text-primary)]">{snapshots.length}</strong> snapshot(s) emitido(s)
          </span>
        </div>

        {/* Mobile section selector; desktop navigation lives in the sidebar. */}
        <div className="pt-2 lg:hidden">
          <label htmlFor="dossier-section" className="sr-only">Seção do dossiê</label>
          <select
            id="dossier-section"
            value={tab}
            onChange={(event) => setTab(event.target.value as DossierTab)}
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2.5 text-[15px] text-[var(--text-secondary)]"
          >
            {DOSSIER_TABS.map((item) => (
              <option key={item.key} value={item.key}>{item.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Feedback Banner */}
      {busyAction && (
        <div className="rounded-lg border border-[var(--status-info-border)] bg-[var(--accent-primary-soft)] px-4 py-2.5 text-[14px] font-medium text-[var(--accent-primary-fg)]">
          {busyAction}
        </div>
      )}
      {banner && (
        <div
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-2.5 text-[14px] ${
            banner.type === 'ok'
              ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]'
              : banner.type === 'warn'
                ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]'
                : 'border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-fg)]'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer shrink-0">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Standalone Document Generators Bar */}
      <div className="flex flex-wrap items-center gap-2 text-[14px]">
        <span className="text-[var(--text-muted)] mr-1">Gerar documento independente:</span>
        {(
          [
            ['ficha_cadastral', 'Ficha cadastral'],
            ['relatorio_fotografico', 'Relatório fotográfico'],
            ['resumo_executivo', 'Resumo executivo'],
            ['anexos_tecnicos', 'Caderno de anexos'],
          ] as Array<[StandaloneDocType, string]>
        ).map(([typeKey, label]) => (
          <button
            key={typeKey}
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => handleStandalonePdf(typeKey)}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-[15px] text-[var(--text-muted)]">
          Carregando dossiê técnico do imóvel...
        </div>
      ) : tab === 'visao_geral' ? (
        <div className="space-y-5">
          {/* Top summary */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Panorama do dossiê técnico
                </h2>
                <p className="text-[14px] text-[var(--text-muted)] mt-0.5">{completeness.disclaimer}</p>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <p className="font-mono text-[30px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {completeness.completionPct}%
                </p>
                <p className="text-[13px] text-[var(--text-muted)] tabular-nums">
                  {completeness.completedSections} de {completeness.applicableSections} seções preenchidas
                </p>
              </div>
            </div>

            <div className="h-2 w-full rounded-full bg-[var(--bg-surface-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-primary)] transition-all"
                style={{ width: `${completeness.completionPct}%` }}
              />
            </div>

            {/* Research status strip */}
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[14px]">
              <div className="space-y-0.5">
                <p className="font-medium text-[var(--text-primary)]">
                  Pesquisa de mercado:{' '}
                  <span
                    className={
                      property.marketResearchStatus === 'concluida'
                        ? 'text-[var(--status-success-fg)]'
                        : property.marketResearchStatus === 'pesquisando'
                          ? 'text-[var(--accent-primary-fg)]'
                          : property.marketResearchStatus === 'desatualizada' || property.marketResearchStatus === 'falha_temporaria'
                            ? 'text-[var(--status-warning-fg)]'
                            : 'text-[var(--text-secondary)]'
                    }
                  >
                    {RESEARCH_STATUS_LABELS[property.marketResearchStatus ?? researchRuns[0]?.status ?? 'aguardando_pesquisa']}
                  </span>
                </p>
                <p className="text-[var(--text-muted)]">
                  {property.marketResearchCoverageNote ||
                    researchRuns[0]?.coverageNote ||
                    `${researchCandidates.length} referência(s) pública(s) encontrada(s) até o momento.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('pesquisa')}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap"
              >
                Abrir pesquisa de mercado
              </button>
            </div>
          </div>

          {/* 12 sections dynamic grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {completeness.sections.map((sec) => {
              const targetTab: DossierTab =
                sec.key === 'localizacao'
                  ? 'identificacao'
                  : sec.key === 'amostras' || sec.key === 'estatistica' || sec.key === 'metodologia' || sec.key === 'conclusoes' || sec.key === 'laudo'
                    ? 'avaliacoes'
                    : (sec.key as DossierTab);
              return (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => setTab(targetTab)}
                  className="text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-medium text-[var(--text-primary)]">{sec.label}</span>
                    <span
                      className={`text-[13px] font-medium ${
                        sec.status === 'completo'
                          ? 'text-[var(--status-success-fg)]'
                          : sec.status === 'em_processamento'
                            ? 'text-[var(--accent-primary-fg)]'
                            : sec.status === 'pendente'
                              ? 'text-[var(--status-warning-fg)]'
                              : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {DOSSIER_SECTION_STATUS_LABELS[sec.status]}
                    </span>
                  </div>
                  <p className="text-[14px] text-[var(--text-muted)] tabular-nums">
                    {sec.note || `${sec.filledCount} / ${sec.totalCount} item(ns)`}
                  </p>
                </button>
              );
            })}
          </div>

          {completeness.pendingItems.length > 0 && (
            <div className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-5 space-y-2">
              <h3 className="text-[14px] font-semibold text-[var(--status-warning-fg)]">
                Pendências informacionais e técnicas ({completeness.pendingItems.length})
              </h3>
              <ul className="space-y-1 text-[14px] text-[var(--status-warning-fg)]">
                {completeness.pendingItems.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : tab === 'pesquisa' ? (
        <PropertyMarketResearchSection
          orgId={org.id}
          property={property}
          valuationJobs={valuationJobs}
          runs={researchRuns}
          candidates={researchCandidates}
          canWrite={canWriteTech}
          onReload={async () => {
            await loadDossier();
            await onPropertyUpdated();
          }}
          onCreateValuationJob={() =>
            onCreateJobForProperty(
              property.id,
              property.category === 'rural' ? 'avaliacao_rural' : 'avaliacao_urbana',
            )
          }
        />
      ) : tab === 'identificacao' ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Identificação e qualificação registral
              </h2>
              <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
                Diferencie explicitamente informações confirmadas documentalmente, declaradas ou não verificadas.
              </p>
            </div>
            {canWriteTech && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={geocoding}
                  onClick={handleGeocodeFromDossier}
                  className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {geocoding ? 'Localizando...' : 'Normalizar endereço (grátis)'}
                </button>
                <button
                  type="button"
                  disabled={savingProp}
                  onClick={handleSaveProperty}
                  className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {savingProp ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Código interno</label>
              <input
                disabled={!canWriteTech}
                value={form.code ?? ''}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Identificação / Título</label>
              <input
                disabled={!canWriteTech}
                value={form.title ?? ''}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Categoria</label>
              <select
                disabled={!canWriteTech}
                value={form.category ?? 'urbano'}
                onChange={(e) => setForm({ ...form, category: e.target.value as 'urbano' | 'rural' })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] disabled:bg-[var(--bg-surface-subtle)]"
              >
                <option value="urbano">Urbano</option>
                <option value="rural">Rural</option>
              </select>
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Tipologia</label>
              <input
                disabled={!canWriteTech}
                value={form.propertyType ?? ''}
                onChange={(e) => setForm({ ...form, propertyType: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Cliente / Contratante</label>
              <select
                disabled={!canWriteTech}
                value={form.clientId ?? ''}
                onChange={(e) => setForm({ ...form, clientId: e.target.value || undefined })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] disabled:bg-[var(--bg-surface-subtle)]"
              >
                <option value="">Sem vínculo direto</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Endereço / Localização</label>
              <input
                disabled={!canWriteTech}
                value={form.address ?? ''}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Bairro / Distrito</label>
              <input
                disabled={!canWriteTech}
                value={form.neighborhood ?? ''}
                onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Município</label>
              <input
                disabled={!canWriteTech}
                value={form.city ?? ''}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">UF</label>
              <input
                disabled={!canWriteTech}
                value={form.state ?? ''}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                maxLength={2}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] uppercase disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">CEP</label>
              <input
                disabled={!canWriteTech}
                value={form.zipCode ?? ''}
                onChange={(e) => setForm({ ...form, zipCode: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Matrícula</label>
              <input
                disabled={!canWriteTech}
                value={form.matricula ?? ''}
                onChange={(e) => setForm({ ...form, matricula: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Cartório / Ofício</label>
              <input
                disabled={!canWriteTech}
                value={form.cartorio ?? ''}
                onChange={(e) => setForm({ ...form, cartorio: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Inscrição imobiliária / SQL / CCIR</label>
              <input
                disabled={!canWriteTech}
                value={form.inscricaoImobiliaria ?? ''}
                onChange={(e) => setForm({ ...form, inscricaoImobiliaria: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Titularidade informada</label>
              <input
                disabled={!canWriteTech}
                value={form.ownerName ?? ''}
                onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Latitude / Longitude</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  disabled={!canWriteTech}
                  type="number"
                  step="any"
                  placeholder="Lat"
                  value={form.latitude ?? ''}
                  onChange={(e) => setForm({ ...form, latitude: e.target.value === '' ? undefined : Number(e.target.value) })}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
                />
                <input
                  disabled={!canWriteTech}
                  type="number"
                  step="any"
                  placeholder="Lng"
                  value={form.longitude ?? ''}
                  onChange={(e) => setForm({ ...form, longitude: e.target.value === '' ? undefined : Number(e.target.value) })}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
                />
              </div>
            </div>
          </div>

          {/* Qualification matrix */}
          <div className="border-t border-[var(--border-subtle)] pt-5 space-y-3">
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Grau de verificação das informações cadastrais
            </h3>
            <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-lg">
              {IDENTIFICATION_FIELDS.map(({ key, label }) => {
                const current = form.fieldVerification?.[key] ?? 'nao_verificado';
                return (
                  <div key={key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-[15px]">
                    <span className="text-[var(--text-secondary)]">{label}</span>
                    <select
                      disabled={!canWriteTech}
                      value={current}
                      onChange={(e) => setVerification(key, e.target.value as InformationVerification)}
                      className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[14px] text-[var(--text-secondary)] disabled:bg-[var(--bg-surface-subtle)]"
                    >
                      {(Object.keys(VERIFICATION_LABELS) as InformationVerification[]).map((v) => (
                        <option key={v} value={v}>
                          {VERIFICATION_LABELS[v]}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Observações gerais</label>
            <textarea
              disabled={!canWriteTech}
              rows={3}
              value={form.notes ?? ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
            />
          </div>
        </div>
      ) : tab === 'documentacao' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Documentação imobiliária
              </h2>
              <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
                Arquivos originais são preservados integralmente (com hash SHA-256) em buckets privados do Supabase Storage. Nenhum binário é gravado no banco PostgreSQL.
              </p>
            </div>
            {canWriteDocuments && (
              <button
                type="button"
                onClick={() => setShowDocForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                {showDocForm ? 'Fechar formulário' : 'Incluir documento'}
              </button>
            )}
          </div>

          {showDocForm && canWriteDocuments && (
            <form
              onSubmit={handleAddDocument}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Nome do documento *</label>
                  <input
                    required
                    value={docName}
                    onChange={(e) => setDocName(e.target.value)}
                    placeholder="Ex.: Matrícula atualizada nº 123.456"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Categoria</label>
                  <select
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value as PropertyDocumentCategory)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
                  >
                    {(Object.keys(DOCUMENT_CATEGORY_LABELS) as PropertyDocumentCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {DOCUMENT_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Data de emissão</label>
                  <input
                    type="date"
                    value={docIssueDate}
                    onChange={(e) => setDocIssueDate(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Origem / Responsável</label>
                  <input
                    value={docOrigin}
                    onChange={(e) => setDocOrigin(e.target.value)}
                    placeholder="Ex.: 4º RI, Prefeitura, Contratante"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Situação de conferência</label>
                  <select
                    value={docStatus}
                    onChange={(e) => setDocStatus(e.target.value as DocumentConferenceStatus)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
                  >
                    <option value="pendente">Pendente de conferência</option>
                    <option value="conferido">Conferido</option>
                    <option value="inconsistente">Inconsistência identificada</option>
                    <option value="rascunho">Rascunho</option>
                    {canIssue && <option value="emitido">Emitido</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Natureza da informação</label>
                  <select
                    value={docNature}
                    onChange={(e) => setDocNature(e.target.value as StatementNature)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
                  >
                    {(Object.keys(STATEMENT_NATURE_LABELS) as StatementNature[]).map((n) => (
                      <option key={n} value={n}>
                        {STATEMENT_NATURE_LABELS[n]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Vincular a trabalho</label>
                  <select
                    value={docJobId}
                    onChange={(e) => setDocJobId(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
                  >
                    <option value="">Documento permanente do imóvel</option>
                    {linkedJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.code || j.id.slice(0, 6)} — {j.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Arquivo original (máx. 50 MB)</label>
                  <input
                    type="file"
                    onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                    className="w-full text-[14px] text-[var(--text-muted)] file:mr-3 file:rounded file:border file:border-[var(--border-strong)] file:bg-[var(--bg-surface-subtle)] file:px-2.5 file:py-1.5 file:text-[14px] file:font-medium file:text-[var(--text-secondary)]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={docNotes}
                  onChange={(e) => setDocNotes(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDocForm(false)}
                  className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyAction)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Salvar documento
                </button>
              </div>
            </form>
          )}

          {documents.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-[15px] text-[var(--text-muted)]">
              Nenhum documento cadastrado neste dossiê ainda. Inclua matrículas, certidões, plantas ou laudos.
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] overflow-hidden">
              {documents.map((d) => {
                const immutable = d.conferenceStatus === 'emitido' || d.conferenceStatus === 'retificado';
                return (
                  <div key={d.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-[15px] font-medium text-[var(--text-primary)]">{d.name}</p>
                      <p className="text-[14px] text-[var(--text-muted)] tabular-nums">
                        {DOCUMENT_CATEGORY_LABELS[d.category]}
                        {d.issueDate ? ` · Emissão ${d.issueDate}` : ''}
                        {d.sourceOrigin ? ` · ${d.sourceOrigin}` : ''}
                        {d.fileSizeBytes ? ` · ${formatFileSize(d.fileSizeBytes)}` : ''}
                        {` · ${STORAGE_BACKEND_LABELS[d.storageBackend]}`}
                      </p>
                      {d.sha256 && (
                        <p className="font-mono text-[13px] text-[var(--text-muted)] truncate max-w-xl">
                          SHA-256: {d.sha256}
                        </p>
                      )}
                      {d.notes && <p className="text-[14px] text-[var(--text-muted)]">{d.notes}</p>}
                      {d.extraction ? (
                        <details className="mt-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
                          <summary className="cursor-pointer text-[13px] font-medium text-[var(--text-primary)]">
                            Leitura do documento: {d.extraction.status === 'concluido' ? 'concluída' : d.extraction.status === 'revisao_necessaria' ? 'precisa de revisão' : d.extraction.status === 'nao_suportado' ? 'formato não suportado' : 'falhou'}
                            {' · '}
                            {d.extraction.reviewStatus === 'validado' ? 'validada por pessoa' : d.extraction.reviewStatus === 'rejeitado' ? 'rejeitada' : 'aguardando conferência'}
                          </summary>
                          <div className="mt-3 space-y-3">
                            <p className="text-[12px] text-[var(--text-muted)]">
                              Extração {d.extraction.extractorVersion}
                              {d.extraction.modelName ? ' · ' + d.extraction.modelName : ''}
                              {d.extraction.pageCount ? ' · ' + d.extraction.pageCount + ' página(s)' : ''}
                              {' · SHA-256 do original: '}{d.extraction.sourceSha256.slice(0, 16)}…
                            </p>
                            {d.extraction.warnings.length > 0 && (
                              <ul className="list-disc pl-5 space-y-1 text-[12px] text-[var(--status-warning-fg)]">
                                {d.extraction.warnings.slice(0, 8).map((warning, index) => <li key={index}>{warning}</li>)}
                              </ul>
                            )}
                            {d.extraction.fieldEvidence.length > 0 ? (
                              <div className="space-y-2">
                                {d.extraction.fieldEvidence.slice(0, 30).map((field, index) => (
                                  <div key={index} className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p className="text-[13px] font-semibold text-[var(--text-primary)]">{String(field.label || field.key || 'Campo extraído')}</p>
                                      <span className="text-[11px] text-[var(--text-muted)]">
                                        {field.page ? 'Página ' + String(field.page) : 'Página não identificada'}
                                        {typeof field.confidence === 'number' ? ' · confiança ' + Math.round(field.confidence * 100) + '%' : ''}
                                      </span>
                                    </div>
                                    <p className="mt-1 text-[13px] text-[var(--text-primary)]">{field.value === null || field.value === undefined ? 'Não identificado' : String(field.value)}</p>
                                    {typeof field.quote === 'string' && field.quote && (
                                      <p className="mt-1 text-[12px] text-[var(--text-muted)]">“{field.quote}”</p>
                                    )}
                                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                                      {field.evidenceVerified === true ? 'Trecho localizado no texto original extraído.' : 'Citação não verificada automaticamente; confira diretamente no arquivo original.'}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[13px] text-[var(--text-muted)]">Nenhum campo estruturado foi identificado. O texto extraído continua disponível para conferência.</p>
                            )}
                            {d.extraction.extractedText && (
                              <details className="rounded-md border border-[var(--border-subtle)] p-2.5">
                                <summary className="cursor-pointer text-[12px] font-medium">Ver texto extraído</summary>
                                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words text-[11px] text-[var(--text-secondary)]">{d.extraction.extractedText.slice(0, 20000)}</pre>
                              </details>
                            )}
                            {canReviewDocuments && d.extraction.reviewStatus === 'pendente' && ['concluido', 'revisao_necessaria'].includes(d.extraction.status) && (
                              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                                <p className="text-[12px] text-[var(--text-muted)]">Valide somente depois de comparar os campos e as citações com o documento original. A validação permite usar os dados no laudo, mas não altera automaticamente o cadastro do imóvel.</p>
                                <div className="flex flex-wrap gap-2">
                                  {d.extraction.fieldEvidence.length > 0 && (
                                    <button type="button" onClick={() => handleReviewDocumentExtraction(d.extraction!, 'validado')} className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-[12px] font-medium text-white">Validar dados conferidos</button>
                                  )}
                                  <button type="button" onClick={() => handleReviewDocumentExtraction(d.extraction!, 'rejeitado')} className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)]">Rejeitar extração</button>
                                </div>
                                {d.extraction.fieldEvidence.length === 0 && <p className="text-[12px] text-[var(--text-muted)]">Não há campos estruturados para validar. Preencha os dados manualmente ou reenvie o documento.</p>}
                              </div>
                            )}
                          </div>
                        </details>
                      ) : (
                        <p className="mt-2 text-[12px] text-[var(--text-muted)]">Leitura automática ainda não executada.</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canWriteDocuments && !immutable ? (
                        <select
                          aria-label="Situação do documento"
                          value={d.conferenceStatus}
                          onChange={(e) => handleUpdateConference(d, e.target.value as DocumentConferenceStatus)}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-1 text-[14px] text-[var(--text-secondary)]"
                        >
                          <option value="pendente">Pendente</option>
                          <option value="conferido">Conferido</option>
                          <option value="inconsistente">Inconsistente</option>
                          <option value="rascunho">Rascunho</option>
                          {canIssue && <option value="emitido">Emitido</option>}
                        </select>
                      ) : (
                        <span className="text-[14px] font-medium text-[var(--text-secondary)]">
                          {DOCUMENT_CONFERENCE_LABELS[d.conferenceStatus]}
                        </span>
                      )}

                      {canWriteDocuments && d.storageBackend === 'supabase_storage' && d.storagePath && d.sha256 && d.extraction?.reviewStatus !== 'validado' && d.extraction?.status !== 'nao_suportado' && (
                        <button
                          type="button"
                          onClick={() => handleExtractDocument(d)}
                          disabled={extractingDocumentId === d.id || busyAction !== null}
                          className="rounded border border-[var(--border-subtle)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                        >
                          {extractingDocumentId === d.id ? 'Lendo…' : d.extraction ? 'Reprocessar leitura' : 'Extrair informações'}
                        </button>
                      )}
                      {d.storageBackend !== 'metadata_only' && d.storagePath && (
                        <>
                          <button
                            type="button"
                            onClick={() => handlePreviewFile(d)}
                            title="Visualizar"
                            className="rounded border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadFile(d)}
                            title="Baixar original"
                            className="rounded border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}

                      {isAdmin && !immutable && (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete({ kind: 'document', record: d })}
                          title="Excluir documento"
                          className="rounded border border-[var(--border-subtle)] p-1.5 text-[var(--status-error-fg)] hover:bg-[var(--status-error-bg)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'caracterizacao' ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Caracterização técnica da edificação e terreno
              </h2>
              <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
                Dados técnicos reutilizados em avaliações, vistorias, perícias e documentos independentes.
              </p>
            </div>
            {canWriteTech && (
              <button
                type="button"
                disabled={savingProp}
                onClick={handleSaveProperty}
                className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {savingProp ? 'Salvando...' : 'Salvar caracterização'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Área do terreno (m²)</label>
              <input
                disabled={!canWriteTech}
                type="number"
                step="any"
                value={form.landArea ?? ''}
                onChange={(e) => setForm({ ...form, landArea: e.target.value === '' ? undefined : Number(e.target.value) })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Área construída (m²)</label>
              <input
                disabled={!canWriteTech}
                type="number"
                step="any"
                value={form.builtArea ?? ''}
                onChange={(e) => setForm({ ...form, builtArea: e.target.value === '' ? undefined : Number(e.target.value) })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Área privativa (m²)</label>
              <input
                disabled={!canWriteTech}
                type="number"
                step="any"
                value={form.privateArea ?? ''}
                onChange={(e) => setForm({ ...form, privateArea: e.target.value === '' ? undefined : Number(e.target.value) })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Idade aparente (anos)</label>
              <input
                disabled={!canWriteTech}
                type="number"
                value={form.apparentAge ?? ''}
                onChange={(e) => setForm({ ...form, apparentAge: e.target.value === '' ? undefined : Number(e.target.value) })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Topografia</label>
              <input
                disabled={!canWriteTech}
                value={form.topography ?? ''}
                onChange={(e) => setForm({ ...form, topography: e.target.value })}
                placeholder="Ex.: Plano, aclive leve"
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Padrão construtivo</label>
              <input
                disabled={!canWriteTech}
                value={form.constructiveStandard ?? ''}
                onChange={(e) => setForm({ ...form, constructiveStandard: e.target.value })}
                placeholder="Ex.: Alto, Médio, Normal"
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Estado de conservação</label>
              <input
                disabled={!canWriteTech}
                value={form.conservationState ?? ''}
                onChange={(e) => setForm({ ...form, conservationState: e.target.value })}
                placeholder="Ex.: Bom (C), Regular (E)"
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Pavimentos</label>
              <input
                disabled={!canWriteTech}
                type="number"
                value={form.floors ?? ''}
                onChange={(e) => setForm({ ...form, floors: e.target.value === '' ? undefined : Number(e.target.value) })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Sistema estrutural</label>
              <input
                disabled={!canWriteTech}
                value={form.structuralSystem ?? ''}
                onChange={(e) => setForm({ ...form, structuralSystem: e.target.value })}
                placeholder="Ex.: Concreto armado"
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Cobertura</label>
              <input
                disabled={!canWriteTech}
                value={form.roofType ?? ''}
                onChange={(e) => setForm({ ...form, roofType: e.target.value })}
                placeholder="Ex.: Laje impermeabilizada, metálica"
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Fachadas</label>
              <input
                disabled={!canWriteTech}
                value={form.facadeMaterial ?? ''}
                onChange={(e) => setForm({ ...form, facadeMaterial: e.target.value })}
                placeholder="Ex.: Pastilha cerâmica, textura"
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div>
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Esquadrias</label>
              <input
                disabled={!canWriteTech}
                value={form.windowFrames ?? ''}
                onChange={(e) => setForm({ ...form, windowFrames: e.target.value })}
                placeholder="Ex.: Alumínio anodizado, PVC"
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Acabamentos internos</label>
              <input
                disabled={!canWriteTech}
                value={form.finishes ?? ''}
                onChange={(e) => setForm({ ...form, finishes: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Instalações (elétrica, hidráulica, gás, SPDA)</label>
              <input
                disabled={!canWriteTech}
                value={form.installations ?? ''}
                onChange={(e) => setForm({ ...form, installations: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Infraestrutura disponível</label>
              <textarea
                disabled={!canWriteTech}
                rows={2}
                value={form.infrastructure ?? ''}
                onChange={(e) => setForm({ ...form, infrastructure: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Características da região / entorno</label>
              <textarea
                disabled={!canWriteTech}
                rows={2}
                value={form.regionCharacteristics ?? form.surroundings ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    regionCharacteristics: e.target.value,
                    surroundings: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]"
              />
            </div>
          </div>
        </div>
      ) : tab === 'evidencias' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Evidências e acervo técnico
              </h2>
              <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
                Separação clara entre observação direta, medição, informação documental, declaração de terceiros e hipótese.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowEvForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {showEvForm ? 'Fechar formulário' : 'Registrar evidência'}
            </button>
          </div>

          {showEvForm && (
            <form onSubmit={handleAddEvidence} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Título da evidência *</label>
                  <input
                    required
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="Ex.: Fissura diagonal junto à janela da sala"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Tipo</label>
                  <select
                    value={evKind}
                    onChange={(e) => setEvKind(e.target.value as EvidenceKind)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
                  >
                    {(Object.keys(EVIDENCE_KIND_LABELS) as EvidenceKind[]).map((k) => (
                      <option key={k} value={k}>
                        {EVIDENCE_KIND_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Natureza técnica</label>
                  <select
                    value={evNature}
                    onChange={(e) => setEvNature(e.target.value as StatementNature)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
                  >
                    {(Object.keys(STATEMENT_NATURE_LABELS) as StatementNature[]).map((n) => (
                      <option key={n} value={n}>
                        {STATEMENT_NATURE_LABELS[n]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Data do registro</label>
                  <input
                    type="date"
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Origem / Local exato</label>
                  <input
                    value={evOrigin}
                    onChange={(e) => setEvOrigin(e.target.value)}
                    placeholder="Ex.: Fachada leste, 8º pavimento"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Trabalho vinculado</label>
                  <select
                    value={evJobId}
                    onChange={(e) => setEvJobId(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
                  >
                    <option value="">Acervo geral do imóvel</option>
                    {linkedJobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.code || j.id.slice(0, 6)} — {j.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Arquivo original (foto, vídeo, PDF, planilha — máx. 50 MB)</label>
                  <input
                    type="file"
                    onChange={(e) => setEvFile(e.target.files?.[0] ?? null)}
                    className="w-full text-[14px] text-[var(--text-muted)] file:mr-3 file:rounded file:border file:border-[var(--border-strong)] file:bg-[var(--bg-surface-subtle)] file:px-2.5 file:py-1.5 file:text-[14px] file:font-medium file:text-[var(--text-secondary)]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Descrição técnica</label>
                <textarea
                  rows={2}
                  value={evDesc}
                  onChange={(e) => setEvDesc(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEvForm(false)}
                  className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyAction)}
                  className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer"
                >
                  Registrar evidência
                </button>
              </div>
            </form>
          )}

          {evidence.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-[15px] text-[var(--text-muted)]">
              Nenhuma evidência registrada para este imóvel ainda.
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
              {evidence.map((ev) => (
                <div key={ev.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-[15px] font-medium text-[var(--text-primary)]">{ev.title}</p>
                    <p className="text-[14px] text-[var(--text-muted)] tabular-nums">
                      {EVIDENCE_KIND_LABELS[ev.kind]} · {STATEMENT_NATURE_LABELS[ev.statementNature]}
                      {ev.recordedDate ? ` · ${ev.recordedDate}` : ''}
                      {ev.origin ? ` · ${ev.origin}` : ''}
                      {ev.fileSizeBytes ? ` · ${formatFileSize(ev.fileSizeBytes)}` : ''}
                      {` · ${STORAGE_BACKEND_LABELS[ev.storageBackend]}`}
                    </p>
                    {ev.description && <p className="text-[14px] text-[var(--text-muted)]">{ev.description}</p>}
                    {ev.sha256 && (
                      <p className="font-mono text-[13px] text-[var(--text-muted)] truncate max-w-xl">
                        SHA-256: {ev.sha256}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {ev.storageBackend !== 'metadata_only' && ev.storagePath && (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePreviewFile({ ...ev, name: ev.title })}
                          className="rounded border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                          title="Visualizar"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadFile({ ...ev, name: ev.title })}
                          className="rounded border border-[var(--border-subtle)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                          title="Baixar original"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'evidence', record: ev })}
                        className="rounded border border-[var(--border-subtle)] p-1.5 text-[var(--status-error-fg)] hover:bg-[var(--status-error-bg)] cursor-pointer"
                        title="Excluir evidência"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'vistorias' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Vistorias e ocorrências
              </h2>
              <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
                Histórico de inspeções técnicas vinculadas a este imóvel.
              </p>
            </div>
            {canWriteTech && (
              <button
                type="button"
                onClick={() => onCreateJobForProperty(property.id, 'vistoria_constatacao')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Nova vistoria
              </button>
            )}
          </div>

          {inspectionJobs.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-[15px] text-[var(--text-muted)]">
              Nenhuma vistoria vinculada a este imóvel.
            </div>
          ) : (
            <div className="space-y-3">
              {inspectionJobs.map((j) => {
                const fList = forensicFindings[j.id] ?? [];
                return (
                  <div key={j.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[14px] text-[var(--text-muted)] tabular-nums">
                          {j.code ? `${j.code} · ` : ''}{MODALITY_LABELS[j.modality]} · {STATUS_LABELS[j.status]}
                        </p>
                        <h3 className="text-[15px] font-semibold text-[var(--text-primary)] mt-0.5">{j.title}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenJob(j)}
                        className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Abrir trabalho
                      </button>
                    </div>
                    {fList.length > 0 && (
                      <div className="border-t border-[var(--border-subtle)] pt-3 divide-y divide-[var(--border-subtle)]">
                        {fList.map((f) => (
                          <div key={f.id} className="py-2 text-[14px]">
                            <p className="font-medium text-[var(--text-secondary)]">
                              {f.room} — {f.element} · {f.statementType === 'constatacao' ? 'Constatação' : 'Hipótese'}
                            </p>
                            <p className="text-[var(--text-muted)] mt-0.5">{f.description}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'avaliacoes' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Avaliações do imóvel
              </h2>
              <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
                Histórico de avaliações urbanas e rurais vinculadas ao acervo do imóvel.
              </p>
            </div>
            {canWriteTech && (
              <button
                type="button"
                onClick={() =>
                  onCreateJobForProperty(
                    property.id,
                    property.category === 'rural' ? 'avaliacao_rural' : 'avaliacao_urbana',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Nova avaliação
              </button>
            )}
          </div>

          {valuationJobs.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-[15px] text-[var(--text-muted)]">
              Nenhuma avaliação vinculada a este imóvel.
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
              {valuationJobs.map((j) => (
                <div key={j.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-mono text-[14px] text-[var(--text-muted)] tabular-nums">
                      {j.code ? `${j.code} · ` : ''}{MODALITY_LABELS[j.modality]} · {STATUS_LABELS[j.status]}
                      {j.referenceDate ? ` · Data-base ${j.referenceDate}` : ''}
                    </p>
                    <p className="text-[15px] font-semibold text-[var(--text-primary)] mt-0.5">{j.title}</p>
                    <p className="text-[14px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                      {j.valuationMethod ? `Método: ${METHOD_LABELS[j.valuationMethod]}` : 'Método não informado'}
                      {j.estimatedValue ? ` · Valor estimado: ${formatBRL(j.estimatedValue)}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenJob(j)}
                    className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Abrir avaliação
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'pericias' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Perícias e diagnósticos
              </h2>
              <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
                Constatações técnicas separadas de hipóteses causais em apuração.
              </p>
            </div>
            {canWriteTech && (
              <button
                type="button"
                onClick={() => onCreateJobForProperty(property.id, 'pericia')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Nova perícia
              </button>
            )}
          </div>

          {forensicJobs.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-[15px] text-[var(--text-muted)]">
              Nenhuma perícia ou exame técnico vinculado a este imóvel.
            </div>
          ) : (
            <div className="space-y-3">
              {forensicJobs.map((j) => {
                const fList = forensicFindings[j.id] ?? [];
                return (
                  <div key={j.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[14px] text-[var(--text-muted)] tabular-nums">
                          {j.code || j.id.slice(0, 8)} · {MODALITY_LABELS[j.modality]} · {STATUS_LABELS[j.status]}
                        </p>
                        <h3 className="text-[15px] font-semibold text-[var(--text-primary)] mt-0.5">{j.title}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenJob(j)}
                        className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Abrir perícia
                      </button>
                    </div>
                    {fList.length > 0 && (
                      <div className="border-t border-[var(--border-subtle)] pt-3 divide-y divide-[var(--border-subtle)]">
                        {fList.map((f) => (
                          <div key={f.id} className="py-2 text-[14px] space-y-0.5">
                            <p className="font-medium text-[var(--text-primary)]">
                              {f.room} — {f.element} ·{' '}
                              {f.statementType === 'constatacao'
                                ? 'Constatação observada'
                                : 'Hipótese técnica em avaliação'}
                            </p>
                            <p className="text-[var(--text-muted)]">{f.description}</p>
                            {f.technicalNote && (
                              <p className="text-[var(--text-muted)]">Nota técnica / hipótese: {f.technicalNote}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Linha do tempo do imóvel
            </h2>
            {history.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-[15px] text-[var(--text-muted)]">
                Nenhum evento registrado no histórico deste imóvel ainda.
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                {history.map((h) => (
                  <div key={h.id} className="p-4 space-y-1">
                    <p className="text-[14px] text-[var(--text-muted)] tabular-nums">
                      {HISTORY_EVENT_LABELS[h.eventType]} · {formatTimestamp(h.createdAt)}
                      {h.actorName ? ` · ${h.actorName}` : ''}
                    </p>
                    <p className="text-[15px] font-medium text-[var(--text-primary)]">{h.title}</p>
                    <p className="text-[14px] text-[var(--text-muted)]">{h.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Snapshots do dossiê
            </h2>
            {snapshots.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-[14px] text-[var(--text-muted)]">
                Nenhum pacote ZIP ou PDF consolidado registrado ainda.
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                {snapshots.map((s) => (
                  <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-[14px]">
                    <div className="min-w-0 space-y-1">
                      <p className="font-mono text-[var(--text-muted)] tabular-nums">
                        v{s.versionNumber} · {s.exportType === 'zip' ? 'ZIP' : s.exportType === 'pdf_consolidado' ? 'PDF consolidado' : 'Doc. independente'} · {formatTimestamp(s.createdAt)}
                      </p>
                      <p className="font-medium text-[var(--text-primary)]">{s.title}</p>
                      <p className="text-[var(--text-muted)] tabular-nums">
                        {formatNumber(s.itemCount, 0)} item(ns){s.fileSizeBytes ? ` · ${formatFileSize(s.fileSizeBytes)}` : ''}{s.createdByName ? ` · ${s.createdByName}` : ''}
                      </p>
                    </div>
                    {s.storagePath ? (
                      <button type="button" onClick={() => void handleDownloadSnapshot(s)} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]">
                        <Download className="h-3.5 w-3.5" /> Baixar versão
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--text-muted)]">Arquivo não preservado nesta versão histórica</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {preview && (
        <div className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-[var(--text-primary)] truncate">{preview.title}</p>
                <p className="text-[14px] text-[var(--text-muted)] truncate">{preview.fileName}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={preview.url}
                  download={preview.fileName}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar
                </a>
                <button type="button" onClick={closePreview} className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-[var(--bg-surface-subtle)] flex items-center justify-center">
              {preview.mimeType.startsWith('image/') ? (
                <img src={preview.url} alt={preview.title} className="max-h-[70vh] object-contain rounded" />
              ) : preview.mimeType === 'application/pdf' ? (
                <iframe src={preview.url} title={preview.title} className="w-full h-[70vh] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
              ) : preview.text !== undefined ? (
                <pre className="w-full text-[14px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded p-4 whitespace-pre-wrap font-mono text-[var(--text-secondary)]">
                  {preview.text}
                </pre>
              ) : (
                <div className="text-center space-y-2 text-[15px] text-[var(--text-muted)] p-8">
                  <p>Pré-visualização não suportada pelo navegador para este formato ({preview.mimeType}).</p>
                  <p className="text-[14px] text-[var(--text-muted)]">Use o botão &quot;Baixar&quot; para abrir o arquivo original.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-[var(--bg-overlay)] flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Confirmar exclusão
            </h3>
            <p className="text-[15px] text-[var(--text-muted)]">
              Deseja remover{' '}
              <strong>
                {confirmDelete.kind === 'document'
                  ? confirmDelete.record.name
                  : confirmDelete.record.title}
              </strong>{' '}
              do dossiê deste imóvel? O arquivo original associado também será removido do armazenamento.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={executeConfirmDelete}
                className="rounded-lg bg-[#991B1B] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[#991B1B] cursor-pointer"
              >
                Excluir registro
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
