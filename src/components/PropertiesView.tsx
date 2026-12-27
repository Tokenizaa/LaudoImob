import { Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatNumber } from '../engine/valuationEngine';
import { deleteProperty, saveProperty } from '../lib/dataService';
import { getSupabaseClient } from '../lib/supabase';
import { hasPermission } from '../lib/rbac';
import {
  RESEARCH_STATUS_LABELS,
  type Client,
  type MemberRole,
  type Property,
  type PropertyDocument,
  type PropertyEvidence,
  type TechnicalJob,
} from '../types/domain';
import { PropertyOnboardingModal } from './PropertyOnboardingModal';

interface PropertiesViewProps {
  orgId: string;
  role: MemberRole;
  properties: Property[];
  clients: Client[];
  jobs: TechnicalJob[];
  documents?: PropertyDocument[];
  evidence?: PropertyEvidence[];
  onOpenDossier?: (property: Property) => void;
  openCreateRequest?: number;
  initialProjectId?: string | null;
  onRequestCreate?: () => void;
  onCreateRequestHandled?: () => void;
  onPropertyCreated?: (
    property: Property,
    options: { startAutoResearch: boolean; warnings: string[] },
  ) => Promise<void>;
  onRefresh: () => Promise<void>;
}

const emptyProp = {
  title: '',
  category: 'urbano' as 'urbano' | 'rural',
  propertyType: 'Apartamento',
  address: '',
  neighborhood: '',
  city: '',
  state: 'SP',
  zipCode: '',
  latitude: '',
  longitude: '',
  matricula: '',
  cartorio: '',
  inscricaoImobiliaria: '',
  landArea: '',
  builtArea: '',
  privateArea: '',
  constructiveStandard: 'Médio',
  apparentAge: '',
  conservationState: 'Bom (C)',
  bedrooms: '',
  bathrooms: '',
  parkingSpaces: '',
  floors: '',
  infrastructure: '',
  surroundings: '',
  clientId: '',
  projectId: '',
  notes: '',
};

export function PropertiesView({
  orgId,
  role,
  properties,
  clients,
  jobs,
  documents = [],
  evidence = [],
  onOpenDossier,
  openCreateRequest = 0,
  initialProjectId,
  onRequestCreate,
  onCreateRequestHandled,
  onPropertyCreated,
  onRefresh,
}: PropertiesViewProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | 'urbano' | 'rural'>('all');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState(emptyProp);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [businessProjects, setBusinessProjects] = useState<Array<{id:string;name:string;status:string}>>([]);

  useEffect(() => {
    let active = true;
    void getSupabaseClient().from('business_projects').select('id,name,status').eq('organization_id', orgId).not('status','in','(archived,cancelled)').order('updated_at',{ascending:false})
      .then(({data,error}) => {
        if (!active) return;
        if (error) { console.warn('Não foi possível carregar projetos para o imóvel:', error); return; }
        setBusinessProjects(data ?? []);
      });
    return () => { active = false; };
  }, [orgId]);

  const canWrite = hasPermission(role, 'properties.write');
  const canDelete = hasPermission(role, 'org.manage');

  const filtered = properties.filter((p) => {
    const matchCat = catFilter === 'all' || p.category === catFilter;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.city.toLowerCase().includes(q) ||
      (p.matricula ?? '').toLowerCase().includes(q) ||
      (p.code ?? '').toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const openNew = () => {
    setShowOnboarding(true);
  };

  useEffect(() => {
    if (openCreateRequest > 0) {
      openNew();
      onCreateRequestHandled?.();
    }
  }, [openCreateRequest, onCreateRequestHandled]);

  const openEdit = (p: Property) => {
    setEditingId(p.id);
    setForm({
      title: p.title,
      category: p.category,
      propertyType: p.propertyType,
      address: p.address ?? '',
      neighborhood: p.neighborhood ?? '',
      city: p.city,
      state: p.state,
      zipCode: p.zipCode ?? '',
      latitude: p.latitude !== undefined ? String(p.latitude) : '',
      longitude: p.longitude !== undefined ? String(p.longitude) : '',
      matricula: p.matricula ?? '',
      cartorio: p.cartorio ?? '',
      inscricaoImobiliaria: p.inscricaoImobiliaria ?? '',
      landArea: p.landArea !== undefined ? String(p.landArea) : '',
      builtArea: p.builtArea !== undefined ? String(p.builtArea) : '',
      privateArea: p.privateArea !== undefined ? String(p.privateArea) : '',
      constructiveStandard: p.constructiveStandard ?? 'Médio',
      apparentAge: p.apparentAge !== undefined ? String(p.apparentAge) : '',
      conservationState: p.conservationState ?? 'Bom (C)',
      bedrooms: p.bedrooms !== undefined ? String(p.bedrooms) : '',
      bathrooms: p.bathrooms !== undefined ? String(p.bathrooms) : '',
      parkingSpaces: p.parkingSpaces !== undefined ? String(p.parkingSpaces) : '',
      floors: p.floors !== undefined ? String(p.floors) : '',
      infrastructure: p.infrastructure ?? '',
      surroundings: p.surroundings ?? '',
      clientId: p.clientId ?? '',
      projectId: p.projectId ?? '',
      notes: p.notes ?? '',
    });
    setStep(1);
    setError(null);
    setShowModal(true);
  };

  const toNum = (v: string): number | undefined => {
    if (!v.trim()) return undefined;
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId) {
      const conflictingJobs = jobs.filter((job) => job.propertyId === editingId && job.projectId && job.projectId !== (form.projectId || undefined));
      if (conflictingJobs.length > 0) {
        setError('Este imóvel possui trabalhos vinculados a outro projeto. Reorganize os trabalhos antes de alterar o projeto do imóvel.');
        return;
      }
    }
    if (!form.title.trim() || !form.city.trim()) {
      setError('Preencha identificação e cidade do imóvel.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveProperty(
        orgId,
        {
          title: form.title.trim(),
          category: form.category,
          propertyType: form.propertyType,
          address: form.address.trim() || undefined,
          neighborhood: form.neighborhood.trim() || undefined,
          city: form.city.trim(),
          state: form.state.trim() || 'SP',
          zipCode: form.zipCode.trim() || undefined,
          latitude: toNum(form.latitude),
          longitude: toNum(form.longitude),
          matricula: form.matricula.trim() || undefined,
          cartorio: form.cartorio.trim() || undefined,
          inscricaoImobiliaria: form.inscricaoImobiliaria.trim() || undefined,
          landArea: toNum(form.landArea),
          builtArea: toNum(form.builtArea),
          privateArea: toNum(form.privateArea),
          constructiveStandard: form.constructiveStandard || undefined,
          apparentAge: toNum(form.apparentAge),
          conservationState: form.conservationState || undefined,
          bedrooms: toNum(form.bedrooms),
          bathrooms: toNum(form.bathrooms),
          parkingSpaces: toNum(form.parkingSpaces),
          floors: toNum(form.floors),
          infrastructure: form.infrastructure.trim() || undefined,
          surroundings: form.surroundings.trim() || undefined,
          clientId: form.clientId || undefined,
          projectId: form.projectId || undefined,
          notes: form.notes.trim() || undefined,
        },
        editingId ?? undefined,
      );
      setShowModal(false);
      await onRefresh();
    } catch (err) {
      console.error(err);
      setError('Erro ao salvar imóvel.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h1 className="font-display text-[30px] font-semibold text-[var(--text-primary)]">Imóveis</h1>
          <p className="mt-1 text-[15px] text-[var(--text-muted)]">
            Cadastro técnico urbano e rural com histórico preservado de avaliações, vistorias e perícias.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => (onRequestCreate ? onRequestCreate() : openNew())}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Cadastrar imóvel
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por código, título, matrícula ou cidade..."
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 py-2 text-[15px] text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
          />
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-subtle)] self-start">
          {(['all', 'urbano', 'rural'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`px-3 py-1.5 rounded-md text-[14px] font-medium transition-colors cursor-pointer ${
                catFilter === cat ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {cat === 'all' ? 'Todos' : cat === 'urbano' ? 'Urbanos' : 'Rurais'}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-[15px] text-[var(--text-muted)]">
          Nenhum imóvel cadastrado com os filtros atuais.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((p) => {
            const jobCount = jobs.filter((j) => j.propertyId === p.id).length;
            const docCount = documents.filter((d) => d.propertyId === p.id).length;
            const evCount = evidence.filter((e) => e.propertyId === p.id).length;
            const imgSrc =
              p.coverPhotoUrl ||
              (p.category === 'rural'
                ? '/src/assets/images/property_rural_demo_1797737137336.jpg'
                : '/src/assets/images/property_urban_demo_1797737135782.jpg');
            return (
              <div
                key={p.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden flex flex-col hover:border-[var(--border-strong)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenDossier?.(p)}
                  className="aspect-[16/9] w-full bg-[var(--bg-surface-subtle)] relative overflow-hidden cursor-pointer text-left"
                >
                  <img
                    src={imgSrc}
                    alt={p.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
                <div className="p-4 flex-1 flex flex-col">
                  <p className="text-[14px] text-[var(--text-muted)]">
                    {p.code || 'IMV'} · {p.category === 'urbano' ? 'Urbano' : 'Rural'} · {p.propertyType}
                    {p.isDemo ? ' · [DEMO]' : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenDossier?.(p)}
                    className="mt-1 text-left text-[15px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary-fg)] leading-snug cursor-pointer"
                  >
                    {p.title}
                  </button>
                  <p className="mt-1 text-[14px] text-[var(--text-muted)]">
                    {p.city}/{p.state}
                    {p.matricula ? ` · Mat. ${p.matricula}` : ''}
                  </p>

                  <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] grid grid-cols-3 gap-2 text-[14px]">
                    <div>
                      <p className="text-[var(--text-muted)]">Área</p>
                      <p className="font-mono text-[var(--text-secondary)] tabular-nums mt-0.5">
                        {p.ruralAreaHa
                          ? `${formatNumber(p.ruralAreaHa, 1)} ha`
                          : p.privateArea || p.builtArea || p.landArea
                            ? `${formatNumber(p.privateArea || p.builtArea || p.landArea, 0)} m²`
                            : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--text-muted)]">Docs / Evid.</p>
                      <p className="font-mono text-[var(--text-secondary)] tabular-nums mt-0.5">
                        {docCount} / {evCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--text-muted)]">Trabalhos</p>
                      <p className="font-mono text-[var(--text-secondary)] tabular-nums mt-0.5">{jobCount}</p>
                    </div>
                  </div>

                  {p.marketResearchStatus && (
                    <p className="mt-2.5 text-[13px] text-[var(--text-muted)] tabular-nums">
                      Pesquisa:{' '}
                      <span
                        className={
                          p.marketResearchStatus === 'concluida'
                            ? 'text-[var(--status-success-fg)] font-medium'
                            : p.marketResearchStatus === 'pesquisando'
                              ? 'text-[var(--accent-primary-fg)] font-medium'
                              : p.marketResearchStatus === 'desatualizada' || p.marketResearchStatus === 'falha_temporaria'
                                ? 'text-[var(--status-warning-fg)] font-medium'
                                : 'text-[var(--text-secondary)]'
                        }
                      >
                        {RESEARCH_STATUS_LABELS[p.marketResearchStatus]}
                      </span>
                      {typeof p.marketResearchCount === 'number' && p.marketResearchCount > 0
                        ? ` (${p.marketResearchCount})`
                        : ''}
                    </p>
                  )}

                  <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      {onOpenDossier && (
                        <button
                          type="button"
                          onClick={() => onOpenDossier(p)}
                          className="text-[14px] font-semibold text-[var(--accent-primary-fg)] hover:underline cursor-pointer whitespace-nowrap"
                        >
                          Abrir dossiê
                        </button>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="text-[14px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                        >
                          Editar ficha
                        </button>
                      )}
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteProperty(orgId, p.id);
                          await onRefresh();
                        }}
                        aria-label="Excluir imóvel"
                        className="text-[var(--text-muted)] hover:text-[var(--status-error-fg)] p-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Multi-step Property Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4 sticky top-0 bg-[var(--bg-surface)]">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {editingId ? 'Editar ficha do imóvel' : 'Cadastrar imóvel'}
                </h2>
                <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
                  Etapa {step} de 2 — {step === 1 ? 'Identificação, localização e registro' : 'Áreas, padrão e características'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {step === 1 ? (
                <>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Categoria</label>
                      <select
                        value={form.category}
                        onChange={(e) => setForm({ ...form, category: e.target.value as 'urbano' | 'rural' })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                      >
                        <option value="urbano">Urbano</option>
                        <option value="rural">Rural</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Tipo</label>
                      <input
                        value={form.propertyType}
                        onChange={(e) => setForm({ ...form, propertyType: e.target.value })}
                        placeholder="Apartamento, Casa, Fazenda..."
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Cliente</label>
                      <select
                        value={form.clientId}
                        onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                      >
                        <option value="">Sem vínculo</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {businessProjects.length > 0 && (
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Projeto</label>
                      <select
                        value={form.projectId}
                        onChange={(e) => setForm({ ...form, projectId: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)] bg-[var(--bg-surface)]"
                      >
                        <option value="">Sem projeto / vincular depois</option>
                        {businessProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Identificação do imóvel *</label>
                    <input
                      required
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Endereço completo</label>
                    <input
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Bairro / Distrito</label>
                      <input
                        value={form.neighborhood}
                        onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Cidade *</label>
                      <input
                        required
                        value={form.city}
                        onChange={(e) => setForm({ ...form, city: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">UF</label>
                      <input
                        maxLength={2}
                        value={form.state}
                        onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Matrícula</label>
                      <input
                        value={form.matricula}
                        onChange={(e) => setForm({ ...form, matricula: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Cartório</label>
                      <input
                        value={form.cartorio}
                        onChange={(e) => setForm({ ...form, cartorio: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Inscrição imob.</label>
                      <input
                        value={form.inscricaoImobiliaria}
                        onChange={(e) => setForm({ ...form, inscricaoImobiliaria: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Latitude</label>
                      <input
                        value={form.latitude}
                        onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                        placeholder="-23.5642"
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Longitude</label>
                      <input
                        value={form.longitude}
                        onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                        placeholder="-46.6548"
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área terreno (m²)</label>
                      <input
                        value={form.landArea}
                        onChange={(e) => setForm({ ...form, landArea: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área construída (m²)</label>
                      <input
                        value={form.builtArea}
                        onChange={(e) => setForm({ ...form, builtArea: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Área privativa (m²)</label>
                      <input
                        value={form.privateArea}
                        onChange={(e) => setForm({ ...form, privateArea: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Padrão construtivo</label>
                      <select
                        value={form.constructiveStandard}
                        onChange={(e) => setForm({ ...form, constructiveStandard: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                      >
                        <option>Baixo</option>
                        <option>Normal</option>
                        <option>Médio</option>
                        <option>Alto</option>
                        <option>Luxo</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Idade aparente (anos)</label>
                      <input
                        value={form.apparentAge}
                        onChange={(e) => setForm({ ...form, apparentAge: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Estado de conservação</label>
                      <select
                        value={form.conservationState}
                        onChange={(e) => setForm({ ...form, conservationState: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                      >
                        <option>Novo (A)</option>
                        <option>Entre novo e regular (B)</option>
                        <option>Bom (C)</option>
                        <option>Regular (E)</option>
                        <option>Reparos simples (F)</option>
                        <option>Reparos importantes (G)</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Dormitórios</label>
                      <input
                        value={form.bedrooms}
                        onChange={(e) => setForm({ ...form, bedrooms: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Banheiros</label>
                      <input
                        value={form.bathrooms}
                        onChange={(e) => setForm({ ...form, bathrooms: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Garagens</label>
                      <input
                        value={form.parkingSpaces}
                        onChange={(e) => setForm({ ...form, parkingSpaces: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Pavimentos</label>
                      <input
                        value={form.floors}
                        onChange={(e) => setForm({ ...form, floors: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Infraestrutura disponível</label>
                    <textarea
                      rows={2}
                      value={form.infrastructure}
                      onChange={(e) => setForm({ ...form, infrastructure: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Características do entorno</label>
                    <textarea
                      rows={2}
                      value={form.surroundings}
                      onChange={(e) => setForm({ ...form, surroundings: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                    />
                  </div>
                </>
              )}

              {error && <p className="text-[14px] text-[var(--status-error-fg)]">{error}</p>}

              <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
                <div>
                  {step === 2 && (
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                    >
                      Voltar
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  {step === 1 ? (
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                    >
                      Próxima etapa
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
                    >
                      {saving ? 'Salvando...' : 'Salvar imóvel'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Progressive 5-step onboarding modal for new properties */}
      {showOnboarding && (
        <PropertyOnboardingModal
          orgId={orgId}
          clients={clients}
          initialProjectId={initialProjectId}
          onClose={() => setShowOnboarding(false)}
          onCreated={async (created, options) => {
            setShowOnboarding(false);
            if (onPropertyCreated) {
              await onPropertyCreated(created, options);
            } else {
              await onRefresh();
              onOpenDossier?.(created);
            }
          }}
        />
      )}
    </div>
  );
}
