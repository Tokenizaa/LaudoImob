import {
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  FilePlus2,
  Loader2,
  MapPin,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  formatStructuredAddress,
  getAdaptiveFieldsForType,
  hasSufficientLocationForSearch,
} from '../engine/dossierIntelligence';
import { lookupAddressFree } from '../lib/autoResearchClient';
import { getSupabaseClient } from '../lib/supabase';
import {
  createPropertyDocument,
  createPropertyEvidence,
  saveJob,
  saveProperty,
} from '../lib/dataService';
import { formatFileSize, removeOriginalFile, uploadOriginalFile } from '../lib/fileStorage';
import {
  BRAZILIAN_STATES,
  DOCUMENT_CATEGORY_LABELS,
  EVIDENCE_KIND_LABELS,
  MODALITY_LABELS,
  VALUATION_PURPOSES,
  type Client,
  type EvidenceKind,
  type GeocodeResult,
  type JobModality,
  type Property,
  type PropertyDocumentCategory,
} from '../types/domain';

type StepNum = 1 | 2 | 3 | 4 | 5;

const STEPS: Array<{ num: StepNum; label: string; short: string }> = [
  { num: 1, label: 'Identificação', short: 'Ident.' },
  { num: 2, label: 'Localização', short: 'Local' },
  { num: 3, label: 'Características', short: 'Físicas' },
  { num: 4, label: 'Documentos e evidências', short: 'Anexos' },
  { num: 5, label: 'Revisão', short: 'Revisão' },
];

interface QueuedAttachment {
  id: string;
  target: 'document' | 'evidence';
  title: string;
  docCategory: PropertyDocumentCategory;
  evKind: EvidenceKind;
  file: File;
}

interface PropertyOnboardingModalProps {
  orgId: string;
  clients: Client[];
  initialProjectId?: string | null;
  onClose: () => void;
  onCreated: (
    property: Property,
    options: { startAutoResearch: boolean; warnings: string[] },
  ) => Promise<void>;
}

const toNum = (v: string): number | undefined => {
  if (!v.trim()) return undefined;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};

export function PropertyOnboardingModal({
  orgId,
  clients,
  initialProjectId,
  onClose,
  onCreated,
}: PropertyOnboardingModalProps) {
  const [step, setStep] = useState<StepNum>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1 — Identification
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'urbano' | 'rural'>('urbano');
  const [propertyType, setPropertyType] = useState('Apartamento');
  const [purpose, setPurpose] = useState<string>('');
  const [defaultModality, setDefaultModality] = useState<JobModality | ''>('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState(initialProjectId ?? '');
  const [businessProjects, setBusinessProjects] = useState<Array<{id:string;name:string;status:string}>>([]);

  // Selecting a project recovers its linked client(s). Auto-select only when
  // the relationship is unambiguous; multiple clients remain a user decision.
  useEffect(() => {
    if (!projectId) return;
    let active = true;
    void getSupabaseClient()
      .from('business_project_clients')
      .select('client_id')
      .eq('project_id', projectId)
      .then(({ data, error }) => {
        if (!active || error) {
          if (error) console.warn('Não foi possível recuperar os clientes do projeto:', error);
          return;
        }
        const linkedIds = Array.from(new Set((data ?? []).map((row) => row.client_id).filter(Boolean)));
        if (linkedIds.length !== 1) return;
        const linkedClient = clients.find((client) => client.id === linkedIds[0]);
        if (!linkedClient) return;
        setClientId((current) => current || linkedClient.id);
        setRequesterName((current) => current.trim() ? current : linkedClient.name);
      });
    return () => { active = false; };
  }, [projectId, clients]);
  const [requesterName, setRequesterName] = useState('');
  const [matricula, setMatricula] = useState('');
  const [inscricaoImobiliaria, setInscricaoImobiliaria] = useState('');
  const [cartorio, setCartorio] = useState('');

  // Step 2 — Location (Brazilian normalization & free geocoding)
  const [zipCode, setZipCode] = useState('');
  const [street, setStreet] = useState('');
  const [streetNumber, setStreetNumber] = useState('');
  const [complement, setComplement] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('SP');
  const [locationReference, setLocationReference] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [geocodeMeta, setGeocodeMeta] = useState<GeocodeResult | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Step 3 — Adaptive Physical Characteristics
  const [landArea, setLandArea] = useState('');
  const [builtArea, setBuiltArea] = useState('');
  const [privateArea, setPrivateArea] = useState('');
  const [usefulArea, setUsefulArea] = useState('');
  const [ruralAreaHa, setRuralAreaHa] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [bathrooms, setBathrooms] = useState('');
  const [parkingSpaces, setParkingSpaces] = useState('');
  const [floors, setFloors] = useState('');
  const [constructiveStandard, setConstructiveStandard] = useState('');
  const [conservationState, setConservationState] = useState('');
  const [apparentAge, setApparentAge] = useState('');
  const [topography, setTopography] = useState('');
  const [infrastructure, setInfrastructure] = useState('');
  const [surroundings, setSurroundings] = useState('');
  const [notes, setNotes] = useState('');

  // Step 4 — Optional documents & evidence queue
  const [attachments, setAttachments] = useState<QueuedAttachment[]>([]);
  const [attTarget, setAttTarget] = useState<'document' | 'evidence'>('document');
  const [attTitle, setAttTitle] = useState('');
  const [attDocCat, setAttDocCat] = useState<PropertyDocumentCategory>('matricula_registro');
  const [attEvKind, setAttEvKind] = useState<EvidenceKind>('fotografia');

  useEffect(() => {
    let active = true;
    void getSupabaseClient().from('business_projects').select('id,name,status').eq('organization_id', orgId).not('status','in','(archived,cancelled)').order('updated_at',{ascending:false})
      .then(({data,error}) => {
        if (!active) return;
        if (error) { console.warn('Não foi possível carregar projetos para o cadastro do imóvel:', error); return; }
        setBusinessProjects(data ?? []);
      });
    return () => { active = false; };
  }, [orgId]);

  const adaptive = useMemo(
    () => getAdaptiveFieldsForType(category, propertyType),
    [category, propertyType],
  );

  const canSaveMinimal = title.trim().length >= 2 && city.trim().length >= 2 && state.trim().length === 2;

  const locStatus = useMemo(
    () =>
      hasSufficientLocationForSearch({
        street,
        address: street,
        zipCode,
        city,
        state,
        latitude: toNum(latitude),
        longitude: toNum(longitude),
      }),
    [street, zipCode, city, state, latitude, longitude],
  );

  const handleCategoryChange = (nextCat: 'urbano' | 'rural') => {
    setCategory(nextCat);
    if (nextCat === 'rural') {
      setPropertyType('Fazenda');
      if (defaultModality === 'avaliacao_urbana') setDefaultModality('avaliacao_rural');
    } else {
      setPropertyType('Apartamento');
      if (defaultModality === 'avaliacao_rural') setDefaultModality('avaliacao_urbana');
    }
  };

  const handleLookupAddress = async () => {
    setLookupError(null);
    const hasInput =
      zipCode.replace(/\D/g, '').length === 8 || (city.trim().length >= 2 && state.trim().length === 2);
    if (!hasInput) {
      setLookupError('Informe um CEP com 8 dígitos ou ao menos município e UF para consultar.');
      return;
    }
    setLookingUp(true);
    try {
      const res = await lookupAddressFree(orgId, {
        zipCode: zipCode.trim() || undefined,
        street: street.trim() || undefined,
        streetNumber: streetNumber.trim() || undefined,
        neighborhood: neighborhood.trim() || undefined,
        city: city.trim() || undefined,
        state: state.trim() || undefined,
      });
      setGeocodeMeta(res);
      if (res.street && !street.trim()) setStreet(res.street);
      if (res.neighborhood && !neighborhood.trim()) setNeighborhood(res.neighborhood);
      if (res.city) setCity(res.city);
      if (res.state) setState(res.state.toUpperCase());
      if (res.zipCode && !zipCode.trim()) setZipCode(res.zipCode);
      if (typeof res.latitude === 'number' && typeof res.longitude === 'number') {
        setLatitude(String(res.latitude));
        setLongitude(String(res.longitude));
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Falha ao consultar endereço.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleAddAttachment = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const next: QueuedAttachment[] = [];
    Array.from(files).forEach((file) => {
      next.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        target: attTarget,
        title: attTitle.trim() || file.name.replace(/\.[^/.]+$/, ''),
        docCategory: attDocCat,
        evKind: attEvKind,
        file,
      });
    });
    setAttachments((prev) => [...prev, ...next]);
    setAttTitle('');
  };

  const reviewSummary = useMemo(() => {
    const filled: string[] = [];
    const pending: string[] = [];
    const missing: string[] = [];

    if (title.trim()) filled.push(`Identificação: ${title.trim()}`);
    else missing.push('Identificação do imóvel');

    if (city.trim() && state.trim()) {
      filled.push(`Município/UF: ${city.trim()}/${state.trim()}`);
    } else missing.push('Município e UF');

    if (street.trim() || zipCode.trim()) {
      filled.push(`Endereço/CEP: ${formatStructuredAddress({ street, streetNumber, complement, neighborhood, city, state, zipCode })}`);
    } else pending.push('Logradouro e CEP (opcional para início, recomendado para precisão)');

    if (toNum(latitude) !== undefined && toNum(longitude) !== undefined) {
      filled.push(`Coordenadas: ${latitude}, ${longitude} (${geocodeMeta?.precision || 'manual'})`);
    } else pending.push('Coordenadas geográficas (georreferenciamento)');

    if (purpose) filled.push(`Finalidade: ${purpose}`);
    else pending.push('Finalidade do trabalho');

    if (matricula.trim()) filled.push(`Matrícula: ${matricula.trim()}`);
    else pending.push('Matrícula / registro imobiliário');

    const hasArea = Boolean(toNum(privateArea) || toNum(builtArea) || toNum(landArea) || toNum(ruralAreaHa));
    if (hasArea) filled.push('Área de referência informada');
    else pending.push('Área de referência (obrigatória antes de emitir laudo)');

    if (attachments.length > 0) filled.push(`${attachments.length} arquivo(s) anexado(s)`);
    else pending.push('Documentos e fotografias (podem ser incluídos depois no dossiê)');

    return { filled, pending, missing };
  }, [
    title,
    city,
    state,
    street,
    streetNumber,
    complement,
    neighborhood,
    zipCode,
    latitude,
    longitude,
    geocodeMeta,
    purpose,
    matricula,
    privateArea,
    builtArea,
    landArea,
    ruralAreaHa,
    attachments.length,
  ]);

  const handlePersist = async (completedWizard: boolean) => {
    if (!canSaveMinimal) {
      setError('Para salvar e abrir o dossiê, informe ao menos: Identificação, Município e UF.');
      if (!title.trim()) setStep(1);
      else setStep(2);
      return;
    }

    setSaving(true);
    setError(null);
    const warnings: string[] = [];

    try {
      const addressCombined = street.trim()
        ? `${street.trim()}${streetNumber.trim() ? `, ${streetNumber.trim()}` : ''}${complement.trim() ? ` — ${complement.trim()}` : ''}`
        : undefined;

      const latNum = toNum(latitude);
      const lngNum = toNum(longitude);
      const selectedClient = clients.find((c) => c.id === clientId);

      const payload: Omit<Property, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
        title: title.trim(),
        category,
        propertyType: propertyType.trim() || (category === 'rural' ? 'Fazenda' : 'Apartamento'),
        purpose: purpose || undefined,
        defaultModality: defaultModality || undefined,
        requesterName: requesterName.trim() || selectedClient?.name || undefined,
        clientId: clientId || undefined,
        projectId: projectId || undefined,
        matricula: matricula.trim() || undefined,
        cartorio: cartorio.trim() || undefined,
        inscricaoImobiliaria: inscricaoImobiliaria.trim() || undefined,
        zipCode: zipCode.trim() || undefined,
        street: street.trim() || undefined,
        streetNumber: streetNumber.trim() || undefined,
        complement: complement.trim() || undefined,
        locationReference: locationReference.trim() || undefined,
        address: addressCombined,
        normalizedAddress: geocodeMeta?.normalizedAddress || addressCombined,
        neighborhood: neighborhood.trim() || undefined,
        city: city.trim(),
        state: state.trim().toUpperCase(),
        ibgeCode: geocodeMeta?.ibgeCode || undefined,
        latitude: latNum,
        longitude: lngNum,
        geocodeSource: geocodeMeta?.sources?.length
          ? geocodeMeta.sources.join(' + ')
          : latNum !== undefined && lngNum !== undefined
            ? 'manual'
            : undefined,
        geocodePrecision: geocodeMeta?.precision ?? (latNum !== undefined && lngNum !== undefined ? 'manual' : 'nenhuma'),
        geocodedAt: geocodeMeta?.queriedAtIso || undefined,
        landArea: toNum(landArea),
        builtArea: toNum(builtArea),
        privateArea: toNum(privateArea),
        usefulArea: toNum(usefulArea),
        ruralAreaHa: toNum(ruralAreaHa),
        bedrooms: toNum(bedrooms),
        bathrooms: toNum(bathrooms),
        parkingSpaces: toNum(parkingSpaces),
        floors: toNum(floors),
        constructiveStandard: constructiveStandard || undefined,
        conservationState: conservationState || undefined,
        apparentAge: toNum(apparentAge),
        topography: topography.trim() || undefined,
        infrastructure: infrastructure.trim() || undefined,
        surroundings: surroundings.trim() || undefined,
        notes: notes.trim() || undefined,
        onboardingCompleted: completedWizard,
        onboardingStep: step,
        marketResearchStatus: locStatus.sufficient ? 'aguardando_pesquisa' : 'aguardando_pesquisa',
      };

      const propertyId = await saveProperty(orgId, payload);

      // Upload any optional queued documents/evidence (preserving originals, non-fatal if one fails)
      for (const att of attachments) {
        const prefix = att.target === 'document' ? 'pdoc' : 'ev';
        const itemId = `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        try {
          const fileMeta = await uploadOriginalFile({
            orgId,
            propertyId,
            kind: att.target === 'document' ? 'documents' : 'evidence',
            itemId,
            file: att.file,
          });
          try {
            if (att.target === 'document') {
              await createPropertyDocument(
                orgId,
                propertyId,
                {
                  name: att.title,
                  category: att.docCategory,
                  conferenceStatus: 'pendente',
                  statementNature: 'informacao_documental',
                  ...fileMeta,
                },
                itemId,
              );
            } else {
              await createPropertyEvidence(
                orgId,
                propertyId,
                {
                  title: att.title,
                  kind: att.evKind,
                  statementNature: 'observacao_direta',
                  ...fileMeta,
                },
                itemId,
              );
            }
          } catch (metaErr) {
            if (fileMeta.storagePath && fileMeta.storageBackend !== 'metadata_only') {
              await removeOriginalFile({
                storageBackend: fileMeta.storageBackend,
                storagePath: fileMeta.storagePath,
              });
            }
            throw metaErr;
          }
        } catch (attErr) {
          warnings.push(
            `Anexo "${att.title}" não foi concluído: ${attErr instanceof Error ? attErr.message : 'erro desconhecido'}.`,
          );
        }
      }

      // Optionally open linked technical job automatically if modality chosen on onboarding
      if (defaultModality) {
        try {
          await saveJob(orgId, {
            title: `${MODALITY_LABELS[defaultModality]} — ${payload.title}`.slice(0, 180),
            modality: defaultModality,
            status: 'planejamento',
            propertyId,
            projectId: projectId || undefined,
            clientId: clientId || undefined,
            purpose: purpose || undefined,
            referenceDate: new Date().toISOString().slice(0, 10),
          });
        } catch {
          warnings.push('O imóvel foi criado, mas o vínculo automático de trabalho técnico não pôde ser aberto.');
        }
      }

      const createdProperty: Property = {
        ...payload,
        id: propertyId,
        createdBy: '',
      };

      await onCreated(createdProperty, {
        startAutoResearch: locStatus.sufficient,
        warnings,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar o imóvel.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-3 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        {/* Header */}
        <div className="border-b border-[var(--border-subtle)] px-5 py-4 flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-[19px] font-semibold text-[var(--text-primary)]">
              Novo imóvel — Cadastro progressivo
            </h2>
            <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
              Salve assim que informar identificação, município e UF. O dossiê permanece editável e a pesquisa pública inicia automaticamente.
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

        {/* 5-step indicator */}
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-5 py-2.5 flex items-center gap-1 overflow-x-auto shrink-0">
          {STEPS.map((s) => {
            const active = step === s.num;
            const passed = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[14px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--accent-primary)] text-white'
                    : passed
                      ? 'text-[var(--status-success-fg)] hover:bg-[var(--bg-surface-hover)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                <span className="font-mono tabular-nums text-[13px]">
                  {passed ? <Check className="h-3.5 w-3.5" /> : s.num}
                </span>
                <span className="hidden sm:inline">{s.label}</span>
                <span className="sm:hidden">{s.short}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">
                  Identificação do imóvel *
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Apartamento 82 — Edifício Parque Central"
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Categoria *</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['urbano', 'rural'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleCategoryChange(cat)}
                        className={`rounded-lg border px-3 py-2 text-[14px] font-medium cursor-pointer transition-colors ${
                          category === cat
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        {cat === 'urbano' ? 'Urbano' : 'Rural'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Tipologia</label>
                  <input
                    list="property-type-suggestions"
                    value={propertyType}
                    onChange={(e) => setPropertyType(e.target.value)}
                    placeholder="Apartamento, Casa, Terreno..."
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                  />
                  <datalist id="property-type-suggestions">
                    {adaptive.suggestedTypes.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </div>
              </div>

              {businessProjects.length > 0 && (
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Projeto empresarial</label>
                  <select value={projectId} onChange={(e)=>setProjectId(e.target.value)} className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    <option value="">Sem projeto / vincular depois</option>
                    {businessProjects.map((project)=><option key={project.id} value={project.id}>{project.name}</option>)}
                  </select>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">Documentos, evidências e o trabalho inicial herdarão o projeto selecionado.</p>
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Finalidade</label>
                  <select
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  >
                    <option value="">Definir depois</option>
                    {VALUATION_PURPOSES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">
                    Abrir trabalho inicial vinculado (opcional)
                  </label>
                  <select
                    value={defaultModality}
                    onChange={(e) => setDefaultModality(e.target.value as JobModality | '')}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  >
                    <option value="">Somente cadastrar imóvel / dossiê</option>
                    {(Object.keys(MODALITY_LABELS) as JobModality[]).map((mod) => (
                      <option key={mod} value={mod}>{MODALITY_LABELS[mod]}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Cliente cadastrado</label>
                  <select
                    value={clientId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setClientId(nextId);
                      const selected = clients.find((client) => client.id === nextId);
                      if (selected) setRequesterName((current) => current.trim() ? current : selected.name);
                    }}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  >
                    <option value="">Sem vínculo agora</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Solicitante / contratante</label>
                  <input
                    value={requesterName}
                    onChange={(e) => setRequesterName(e.target.value)}
                    placeholder="Se diferente do cliente selecionado"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3 border-t border-[var(--border-subtle)] pt-4">
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Matrícula (opcional)</label>
                  <input
                    value={matricula}
                    onChange={(e) => setMatricula(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Cartório</label>
                  <input
                    value={cartorio}
                    onChange={(e) => setCartorio(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Inscrição / SQL / CCIR</label>
                  <input
                    value={inscricaoImobiliaria}
                    onChange={(e) => setInscricaoImobiliaria(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-3 text-[14px] text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="font-medium text-[var(--text-primary)]">
                    Normalização e georreferenciamento gratuito (Brasil inteiro)
                  </p>
                  <p className="text-[var(--text-muted)]">
                    Consulta ViaCEP, BrasilAPI, IBGE Localidades (5.570 municípios) e OpenStreetMap Nominatim. Sem chaves comerciais.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={lookingUp}
                  onClick={handleLookupAddress}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {lookingUp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Compass className="h-3.5 w-3.5" />}
                  {lookingUp ? 'Localizando...' : 'Localizar endereço'}
                </button>
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">CEP</label>
                  <input
                    value={zipCode}
                    onChange={(e) => setZipCode(e.target.value)}
                    placeholder="00000-000"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Logradouro</label>
                  <input
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="Rua, Avenida, Estrada..."
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Número</label>
                  <input
                    value={streetNumber}
                    onChange={(e) => setStreetNumber(e.target.value)}
                    placeholder="S/N"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Complemento</label>
                  <input
                    value={complement}
                    onChange={(e) => setComplement(e.target.value)}
                    placeholder="Apto, Bloco..."
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Bairro / Distrito</label>
                  <input
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Município *</label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Qualquer município do Brasil"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">UF *</label>
                  <select
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)] font-mono"
                  >
                    {BRAZILIAN_STATES.map((uf) => (
                      <option key={uf} value={uf}>{uf}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Referência (opcional)</label>
                  <input
                    value={locationReference}
                    onChange={(e) => setLocationReference(e.target.value)}
                    placeholder="Próximo a..."
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Latitude</label>
                  <input
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    placeholder="-23.5642"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-muted)] mb-1">Longitude</label>
                  <input
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    placeholder="-46.6548"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                  />
                </div>
              </div>

              {lookupError && (
                <div className="rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3 py-2 text-[14px] text-[var(--status-error-fg)]">
                  {lookupError}
                </div>
              )}

              {geocodeMeta && (
                <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-3.5 text-[14px] space-y-1">
                  <p className="font-semibold text-[var(--status-success-fg)] flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    Endereço normalizado · precisão: {geocodeMeta.precision}
                  </p>
                  <p className="text-[var(--status-success-fg)]">{geocodeMeta.normalizedAddress}</p>
                  <p className="text-[var(--status-success-fg)] font-mono tabular-nums">
                    {geocodeMeta.ibgeCode ? `IBGE: ${geocodeMeta.ibgeCode} · ` : ''}
                    Fontes: {geocodeMeta.sources.join(', ') || 'nenhuma'}
                  </p>
                  {geocodeMeta.warnings.length > 0 && (
                    <p className="text-[var(--status-warning-fg)]">{geocodeMeta.warnings.join(' · ')}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p className="text-[14px] text-[var(--text-muted)]">
                Campos adaptados para a tipologia <strong className="text-[var(--text-primary)]">{propertyType || adaptive.family}</strong>. Todos podem ser complementados posteriormente no dossiê técnico.
              </p>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {adaptive.showPrivateArea && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área privativa (m²)</label>
                    <input
                      value={privateArea}
                      onChange={(e) => setPrivateArea(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
                {adaptive.showUsefulArea && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área útil (m²)</label>
                    <input
                      value={usefulArea}
                      onChange={(e) => setUsefulArea(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
                {adaptive.showBuiltArea && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área construída (m²)</label>
                    <input
                      value={builtArea}
                      onChange={(e) => setBuiltArea(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
                {adaptive.showLandArea && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área do terreno (m²)</label>
                    <input
                      value={landArea}
                      onChange={(e) => setLandArea(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
                {adaptive.showRuralAreaHa && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área rural total (ha)</label>
                    <input
                      value={ruralAreaHa}
                      onChange={(e) => setRuralAreaHa(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {adaptive.showBedrooms && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Quartos</label>
                    <input
                      value={bedrooms}
                      onChange={(e) => setBedrooms(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
                {adaptive.showBathrooms && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Banheiros</label>
                    <input
                      value={bathrooms}
                      onChange={(e) => setBathrooms(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
                {adaptive.showParkingSpaces && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Vagas</label>
                    <input
                      value={parkingSpaces}
                      onChange={(e) => setParkingSpaces(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
                {adaptive.showFloors && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Pavimentos</label>
                    <input
                      value={floors}
                      onChange={(e) => setFloors(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                {adaptive.showConstructiveStandard && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Padrão construtivo</label>
                    <select
                      value={constructiveStandard}
                      onChange={(e) => setConstructiveStandard(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
                    >
                      <option value="">Não informado</option>
                      <option value="Baixo">Baixo</option>
                      <option value="Normal">Normal</option>
                      <option value="Médio">Médio</option>
                      <option value="Alto">Alto</option>
                      <option value="Luxo">Luxo</option>
                    </select>
                  </div>
                )}
                {adaptive.showConservationState && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Estado de conservação</label>
                    <select
                      value={conservationState}
                      onChange={(e) => setConservationState(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] bg-[var(--bg-surface)]"
                    >
                      <option value="">Não informado</option>
                      <option value="Novo (A)">Novo (A)</option>
                      <option value="Entre novo e regular (B)">Entre novo e regular (B)</option>
                      <option value="Bom (C)">Bom (C)</option>
                      <option value="Regular (E)">Regular (E)</option>
                      <option value="Reparos simples (F)">Reparos simples (F)</option>
                      <option value="Reparos importantes (G)">Reparos importantes (G)</option>
                    </select>
                  </div>
                )}
                {adaptive.showApparentAge && (
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Idade aparente (anos)</label>
                    <input
                      value={apparentAge}
                      onChange={(e) => setApparentAge(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono tabular-nums"
                    />
                  </div>
                )}
              </div>

              {adaptive.showTopography && (
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Topografia / relevo</label>
                  <input
                    value={topography}
                    onChange={(e) => setTopography(e.target.value)}
                    placeholder="Plano, aclive leve, declive..."
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                  />
                </div>
              )}

              {adaptive.showInfrastructure && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Infraestrutura</label>
                    <textarea
                      rows={2}
                      value={infrastructure}
                      onChange={(e) => setInfrastructure(e.target.value)}
                      placeholder="Água, esgoto, pavimentação, energia..."
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Entorno e vizinhança</label>
                    <textarea
                      rows={2}
                      value={surroundings}
                      onChange={(e) => setSurroundings(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Observações iniciais</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px]"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <p className="text-[14px] text-[var(--text-muted)]">
                Etapa totalmente opcional. Os arquivos originais são preservados integralmente com hash SHA-256 no dossiê (e também podem ser adicionados depois).
              </p>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 space-y-3">
                <div className="grid sm:grid-cols-3 gap-3 text-[14px]">
                  <div>
                    <label className="block font-medium text-[var(--text-secondary)] mb-1">Destino no dossiê</label>
                    <select
                      value={attTarget}
                      onChange={(e) => setAttTarget(e.target.value as 'document' | 'evidence')}
                      className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2"
                    >
                      <option value="document">Documentação registral / técnica</option>
                      <option value="evidence">Evidência / fotografia</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-[var(--text-secondary)] mb-1">
                      {attTarget === 'document' ? 'Categoria' : 'Tipo de evidência'}
                    </label>
                    {attTarget === 'document' ? (
                      <select
                        value={attDocCat}
                        onChange={(e) => setAttDocCat(e.target.value as PropertyDocumentCategory)}
                        className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2"
                      >
                        {(Object.keys(DOCUMENT_CATEGORY_LABELS) as PropertyDocumentCategory[]).map((k) => (
                          <option key={k} value={k}>{DOCUMENT_CATEGORY_LABELS[k]}</option>
                        ))}
                      </select>
                    ) : (
                      <select
                        value={attEvKind}
                        onChange={(e) => setAttEvKind(e.target.value as EvidenceKind)}
                        className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2"
                      >
                        {(Object.keys(EVIDENCE_KIND_LABELS) as EvidenceKind[]).map((k) => (
                          <option key={k} value={k}>{EVIDENCE_KIND_LABELS[k]}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block font-medium text-[var(--text-secondary)] mb-1">Título opcional</label>
                    <input
                      value={attTitle}
                      onChange={(e) => setAttTitle(e.target.value)}
                      placeholder="Usa nome do arquivo se vazio"
                      className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer">
                  <FilePlus2 className="h-4 w-4 text-[var(--text-muted)]" />
                  Selecionar arquivo(s) para incluir no dossiê
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleAddAttachment(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {attachments.length > 0 && (
                <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-lg">
                  {attachments.map((att) => (
                    <div key={att.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[14px]">
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)] truncate">{att.title}</p>
                        <p className="text-[var(--text-muted)]">
                          {att.target === 'document'
                            ? DOCUMENT_CATEGORY_LABELS[att.docCategory]
                            : EVIDENCE_KIND_LABELS[att.evKind]}{' '}
                          · {att.file.name} · {formatFileSize(att.file.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                        aria-label="Remover anexo"
                        className="text-[var(--text-muted)] hover:text-[var(--status-error-fg)] p-1 cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-[14px] space-y-1">
                <p className="font-semibold text-[var(--text-primary)]">O que acontecerá ao salvar</p>
                <p className="text-[var(--text-secondary)]">
                  1. O dossiê técnico dinâmico será aberto imediatamente para evolução contínua.
                </p>
                <p className="text-[var(--text-secondary)]">
                  2. {locStatus.sufficient
                    ? 'A pesquisa imobiliária automática em fontes públicas gratuitas iniciará em segundo plano sem bloquear seu trabalho.'
                    : 'Como a localização ainda está incompleta, a pesquisa ficará em espera até que município e UF sejam informados.'}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-[14px]">
                <div className="rounded-lg border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-4 space-y-1.5">
                  <p className="font-semibold text-[var(--status-success-fg)]">
                    Informações preenchidas ({reviewSummary.filled.length})
                  </p>
                  {reviewSummary.filled.length === 0 ? (
                    <p className="text-[var(--text-muted)]">Nenhum campo preenchido.</p>
                  ) : (
                    reviewSummary.filled.map((item) => (
                      <p key={item} className="text-[var(--status-success-fg)]">• {item}</p>
                    ))
                  )}
                </div>

                <div className="rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4 space-y-1.5">
                  <p className="font-semibold text-[var(--status-warning-fg)]">
                    Pendentes para completar depois ({reviewSummary.pending.length})
                  </p>
                  {reviewSummary.pending.length === 0 ? (
                    <p className="text-[var(--status-success-fg)]">Nenhuma pendência cadastral básica.</p>
                  ) : (
                    reviewSummary.pending.map((item) => (
                      <p key={item} className="text-[var(--status-warning-fg)]">• {item}</p>
                    ))
                  )}
                </div>
              </div>

              {reviewSummary.missing.length > 0 && (
                <div className="rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] p-3.5 text-[14px] text-[var(--status-error-fg)]">
                  <strong className="font-semibold">Campos mínimos obrigatórios ausentes:</strong>{' '}
                  {reviewSummary.missing.join(', ')}.
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3.5 py-2.5 text-[14px] text-[var(--status-error-fg)]">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[var(--border-subtle)] px-5 py-3.5 bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setStep((s) => (s - 1) as StepNum)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Voltar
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
            {step < 5 && (
              <button
                type="button"
                disabled={saving || !canSaveMinimal}
                onClick={() => handlePersist(false)}
                title="Salva com os dados mínimos e abre o dossiê imediatamente"
                className="rounded-lg border border-[var(--status-info-border)] bg-[var(--accent-primary-soft)] px-3 py-2 text-[14px] font-medium text-[var(--accent-primary-fg)] hover:brightness-95 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {saving ? 'Salvando...' : 'Salvar e abrir dossiê'}
              </button>
            )}

            {step < 5 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s + 1) as StepNum)}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer whitespace-nowrap"
              >
                Próxima
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving || !canSaveMinimal}
                onClick={() => handlePersist(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {saving ? 'Salvando...' : 'Concluir e abrir dossiê'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
