import { ArrowLeft, ArrowRight, FolderKanban, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { deleteClient, saveClient } from '../lib/dataService';
import { hasPermission } from '../lib/rbac';
import type { Client, MemberRole, TechnicalJob } from '../types/domain';

interface ClientsViewProps {
  orgId: string;
  role: MemberRole;
  clients: Client[];
  jobs: TechnicalJob[];
  properties: Property[];
  onOpenJob: (job: TechnicalJob) => void;
  openCreateRequest?: number;
  onRequestCreate?: () => void;
  onCreateRequestHandled?: () => void;
  onRefresh: () => Promise<void>;
}

const emptyForm = {
  type: 'PJ' as 'PF' | 'PJ',
  name: '',
  document: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  state: 'SP',
  notes: '',
};

export function ClientsView({ orgId, role, clients, jobs, properties, onOpenJob, openCreateRequest = 0, onRequestCreate, onCreateRequestHandled, onRefresh }: ClientsViewProps) {
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'PF' | 'PJ'>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canWrite = hasPermission(role, 'clients.write');
  const canDelete = hasPermission(role, 'org.manage');

  const selectedClient = clients.find((client) => client.id === selectedClientId) ?? null;
  const selectedClientProjects = selectedClient ? jobs.filter((job) => job.clientId === selectedClient.id) : [];

  const filtered = clients.filter((c) => {
    const matchType = typeFilter === 'all' || c.type === typeFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.document ?? '').toLowerCase().includes(q) ||
      (c.city ?? '').toLowerCase().includes(q);
    return matchType && matchSearch;
  });

  const openNew = () => {
    setEditingId(null);
    setForm(emptyForm);
    setError(null);
    setShowModal(true);
  };

  useEffect(() => {
    if (openCreateRequest > 0) {
      openNew();
      onCreateRequestHandled?.();
    }
  }, [openCreateRequest, onCreateRequestHandled]);

  const openEdit = (c: Client) => {
    setEditingId(c.id);
    setForm({
      type: c.type,
      name: c.name,
      document: c.document ?? '',
      email: c.email ?? '',
      phone: c.phone ?? '',
      address: c.address ?? '',
      city: c.city ?? '',
      state: c.state ?? 'SP',
      notes: c.notes ?? '',
    });
    setError(null);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      setError('Informe o nome ou razão social do cliente.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveClient(
        orgId,
        {
          type: form.type,
          name: form.name.trim(),
          document: form.document.trim() || undefined,
          email: form.email.trim() || undefined,
          phone: form.phone.trim() || undefined,
          address: form.address.trim() || undefined,
          city: form.city.trim() || undefined,
          state: form.state.trim() || undefined,
          notes: form.notes.trim() || undefined,
        },
        editingId ?? undefined,
      );
      setShowModal(false);
      await onRefresh();
    } catch (err) {
      console.error(err);
      setError('Erro ao salvar cliente. Verifique suas permissões.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteClient(orgId, id);
      await onRefresh();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h1 className="font-display text-[30px] font-semibold text-[var(--text-primary)]">Clientes</h1>
          <p className="mt-1 text-[15px] text-[var(--text-muted)]">Cadastro de contratantes PF e PJ. Cada cliente reúne seus projetos e, dentro deles, os imóveis, trabalhos técnicos, documentos e dossiês.</p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => (onRequestCreate ? onRequestCreate() : openNew())}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo cliente
          </button>
        )}
      </div>

      {selectedClient ? (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <button type="button" onClick={() => setSelectedClientId(null)} className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-[var(--accent-primary-fg)] hover:underline">
                <ArrowLeft className="h-4 w-4" /> Voltar para clientes
              </button>
              <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">{selectedClient.name}</h2>
              <p className="mt-1 text-sm text-[var(--text-muted)]">Projetos deste cliente. Cada projeto reúne seu imóvel, trabalho técnico, documentos e dossiê.</p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-sm">
              <span className="text-[var(--text-muted)]">Projetos</span>
              <strong className="ml-3 text-lg tabular-nums text-[var(--text-primary)]">{selectedClientProjects.length}</strong>
            </div>
          </div>
          {selectedClientProjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center">
              <FolderKanban className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
              <h3 className="mt-3 font-semibold text-[var(--text-primary)]">Nenhum projeto cadastrado</h3>
              <p className="mt-1 text-sm text-[var(--text-muted)]">Os projetos criados para este cliente aparecerão aqui.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {selectedClientProjects.map((project) => {
                const property = properties.find((item) => item.id === project.propertyId);
                return (
                  <button key={project.id} type="button" onClick={() => onOpenJob(project)} className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-surface-hover)]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-[var(--accent-primary-fg)]"><FolderKanban className="h-5 w-5" /></span>
                        <div className="min-w-0">
                          <h3 className="truncate font-semibold text-[var(--text-primary)]">{project.title}</h3>
                          <p className="mt-0.5 text-xs text-[var(--text-muted)]">{project.code || project.id.slice(0, 8)}</p>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-1" />
                    </div>
                    <div className="mt-4 rounded-lg bg-[var(--bg-surface-subtle)] px-3 py-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Imóvel vinculado</p>
                      <p className="mt-1 truncate text-sm font-medium text-[var(--text-primary)]">{property?.title || 'Imóvel não informado'}</p>
                      {property?.city && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{property.city}{property.state ? `/${property.state}` : ''}</p>}
                    </div>
                    <p className="mt-3 text-xs text-[var(--text-muted)]">Abrir projeto para acessar trabalho técnico, documentação e dossiê</p>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      ) : (
      {!selectedClient && <>
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, CPF/CNPJ ou cidade..."
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 py-2 text-[15px] text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
          />
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-subtle)] self-start">
          {(['all', 'PF', 'PJ'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 rounded-md text-[14px] font-medium transition-colors cursor-pointer ${
                typeFilter === t ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t === 'all' ? 'Todos' : t}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
        <table className="w-full text-[15px] text-left">
          <thead className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[14px] text-[var(--text-muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">Cliente</th>
              <th className="px-4 py-3 font-medium">CPF / CNPJ</th>
              <th className="px-4 py-3 font-medium">Contato</th>
              <th className="px-4 py-3 font-medium">Localidade</th>
              <th className="px-4 py-3 font-medium text-right">Projetos</th>
              <th className="px-4 py-3 font-medium text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-[15px] text-[var(--text-muted)]">
                  Nenhum cliente encontrado.
                </td>
              </tr>
            ) : (
              filtered.map((c) => {
                const count = jobs.filter((j) => j.clientId === c.id).length;
                return (
                  <tr key={c.id} onClick={() => setSelectedClientId(c.id)} className="cursor-pointer hover:bg-[var(--bg-surface-hover)]">
                    <td className="px-4 py-3">
                      <p className="font-medium text-[var(--accent-primary-fg)] hover:underline">{c.name}</p>
                      <p className="text-[14px] text-[var(--text-muted)]">
                        {c.type === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física'}
                        {c.isDemo ? ' · Demonstrativo' : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[14px] text-[var(--text-secondary)] tabular-nums">
                      {c.document || '—'}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--text-muted)]">
                      <p>{c.email || '—'}</p>
                      {c.phone && <p className="text-[var(--text-muted)]">{c.phone}</p>}
                    </td>
                    <td className="px-4 py-3 text-[14px] text-[var(--text-muted)]">
                      {c.city ? `${c.city}${c.state ? `/${c.state}` : ''}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[14px] text-[var(--text-secondary)] tabular-nums">
                      {count}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {canWrite && (
                          <button
                            type="button"
                            onClick={(event) => { event.stopPropagation(); openEdit(c); }}
                            className="text-[14px] font-medium text-[var(--accent-primary-fg)] hover:underline cursor-pointer"
                          >
                            Editar
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={(event) => { event.stopPropagation(); void handleDelete(c.id); }}
                            aria-label="Excluir cliente"
                            className="text-[var(--text-muted)] hover:text-[var(--status-error-fg)] p-1 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      )}

      </>}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4">
          <div className="w-full max-w-lg rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {editingId ? 'Editar cliente' : 'Novo cliente'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Tipo</label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as 'PF' | 'PJ' })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                  >
                    <option value="PJ">Pessoa Jurídica</option>
                    <option value="PF">Pessoa Física</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">
                    {form.type === 'PJ' ? 'Razão social *' : 'Nome completo *'}
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">
                    {form.type === 'PJ' ? 'CNPJ' : 'CPF'}
                  </label>
                  <input
                    value={form.document}
                    onChange={(e) => setForm({ ...form, document: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Telefone</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">E-mail</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Endereço</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] text-[var(--text-primary)]"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-[14px] font-medium text-[var(--text-secondary)] mb-1">Cidade</label>
                  <input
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
              {error && <p className="text-[14px] text-[var(--status-error-fg)]">{error}</p>}
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Salvando...' : 'Salvar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
