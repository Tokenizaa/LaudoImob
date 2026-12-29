import { useMemo, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Mail, Phone, Plus, Search, UserRound, Building2, CalendarDays, MapPin, Pencil, X } from 'lucide-react';
import { ClientFormFields } from '../../components/forms/ClientFormFields';
import { Button, Card, PageHeader } from '../../components/ui/DesignSystem';
import { EMPTY_CLIENT_FORM, clientToFormValues, validateClientForm, type ClientFormValues } from '../../forms/client';
import { saveClient } from '../../lib/dataService';
import type { Client, Professional, Property, TechnicalJob } from '../../types/domain';
import { MethodologyWorkspace } from './MethodologyWorkspace';

interface Props {
  orgId: string;
  clients: Client[];
  properties: Property[];
  jobs: TechnicalJob[];
  canManageClients: boolean;
  canConfirmMethodology: boolean;
  professionals: Professional[];
  onRefresh: () => Promise<void>;
  onCreateProject: (client: Client) => void;
}

function dateLabel(value: unknown) {
  if (!value) return 'Data não informada';
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? 'Data não informada' : date.toLocaleDateString('pt-BR');
}

export function OperationFoundationView({ orgId, clients, properties, jobs, canManageClients, canConfirmMethodology, professionals, onRefresh, onCreateProject }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'todos' | 'PF' | 'PJ'>('todos');
  const [editing, setEditing] = useState<Client | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<ClientFormValues>(EMPTY_CLIENT_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [methodologyJob, setMethodologyJob] = useState<TechnicalJob | null>(null);

  const filteredClients = useMemo(() => clients.filter((client) => {
    const query = search.trim().toLocaleLowerCase('pt-BR');
    const matchesQuery = !query || [client.name, client.document, client.email, client.phone, client.city]
      .some((value) => String(value ?? '').toLocaleLowerCase('pt-BR').includes(query));
    return matchesQuery && (typeFilter === 'todos' || client.type === typeFilter);
  }), [clients, search, typeFilter]);

  const startCreate = () => { setEditing(null); setForm(EMPTY_CLIENT_FORM); setError(''); setCreating(true); };
  const startEdit = (client: Client) => { setEditing(client); setForm(clientToFormValues(client)); setError(''); setCreating(true); };
  const closeForm = () => { if (!saving) { setCreating(false); setEditing(null); setError(''); } };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = validateClientForm(form);
    if (validation) { setError(validation); return; }
    setSaving(true);
    setError('');
    try {
      await saveClient(orgId, {
        type: form.type, name: form.name.trim(), document: form.document.trim(),
        email: form.email.trim(), phone: form.phone.trim(), address: form.address.trim(),
        city: form.city.trim(), state: form.state.trim(), notes: form.notes.trim(),
        isDemo: editing?.isDemo ?? false,
      }, editing?.id);
      await onRefresh();
      setCreating(false);
      setEditing(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o cliente.');
    } finally { setSaving(false); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Clientes" description="Cada cliente reúne seus projetos e o histórico do relacionamento com a empresa."
        actions={canManageClients ? <Button variant="primary" onClick={startCreate}><Plus className="h-4 w-4" />Novo cliente</Button> : undefined} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nome, documento, telefone ou e-mail" className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-ring)]" />
        </label>
        <div className="flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          {(['todos', 'PF', 'PJ'] as const).map((filter) => <button key={filter} type="button" onClick={() => setTypeFilter(filter)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${typeFilter === filter ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)]' : 'text-[var(--text-secondary)]'}`}>{filter === 'todos' ? 'Todos' : filter}</button>)}
        </div>
      </div>
      <div className="space-y-3">
        {filteredClients.length === 0 ? (
          <Card className="p-8 text-center"><UserRound className="mx-auto mb-3 h-8 w-8 text-[var(--text-muted)]" /><p className="font-semibold text-[var(--text-primary)]">{clients.length ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado'}</p><p className="mt-1 text-sm text-[var(--text-muted)]">{clients.length ? 'Ajuste a busca ou o filtro selecionado.' : 'Cadastre o primeiro cliente para organizar os projetos da empresa.'}</p>{canManageClients && !clients.length && <div className="mt-4"><Button variant="primary" onClick={startCreate}>Cadastrar cliente</Button></div>}</Card>
        ) : filteredClients.map((client) => {
          const clientProperties = properties.filter((property) => property.clientId === client.id);
          const clientJobs = jobs.filter((job) => job.clientId === client.id || clientProperties.some((property) => property.id === job.propertyId));
          const projectGroups = new Map<string, { title: string; jobs: TechnicalJob[]; properties: Property[] }>();
          const ensureProject = (key: string, title: string) => {
            const current = projectGroups.get(key) ?? { title, jobs: [], properties: [] };
            if (!current.title || current.title === 'Projeto sem título') current.title = title;
            projectGroups.set(key, current);
            return current;
          };
          clientProperties.forEach((property) => {
            const key = property.projectId || `property:${property.id}`;
            ensureProject(key, property.title || 'Projeto sem título').properties.push(property);
          });
          clientJobs.forEach((job) => {
            const property = clientProperties.find((item) => item.id === job.propertyId);
            const key = job.projectId || (property ? property.projectId || `property:${property.id}` : `job:${job.id}`);
            ensureProject(key, job.title || 'Projeto sem título').jobs.push(job);
          });
          const projectCount = projectGroups.size;
          const isExpanded = expandedId === client.id;
          return (
            <Card key={client.id} className="overflow-hidden">
              <button type="button" aria-expanded={isExpanded} onClick={() => setExpandedId(isExpanded ? null : client.id)} className="w-full p-4 sm:p-5 text-left hover:bg-[var(--bg-surface-hover)] transition-colors">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary-fg)]">{client.type === 'PJ' ? <Building2 className="h-5 w-5" /> : <UserRound className="h-5 w-5" />}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><h2 className="truncate font-semibold text-[var(--text-primary)]">{client.name}</h2><span className="rounded-md bg-[var(--bg-surface-hover)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">{client.type}</span>{client.isDemo && <span className="rounded-md bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700">DEMO</span>}</div>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />Cadastro: {dateLabel(client.createdAt)}</span>
                        {client.phone && <span className="inline-flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{client.phone}</span>}
                        {client.email && <span className="inline-flex min-w-0 items-center gap-1.5"><Mail className="h-3.5 w-3.5" /><span className="truncate">{client.email}</span></span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4 pl-14 lg:justify-end lg:pl-0"><div className="text-left lg:text-right"><p className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">{projectCount}</p><p className="text-xs text-[var(--text-muted)]">{projectCount === 1 ? 'projeto' : 'projetos'}</p></div>{isExpanded ? <ChevronUp className="h-5 w-5 text-[var(--text-muted)]" /> : <ChevronDown className="h-5 w-5 text-[var(--text-muted)]" />}</div>
                </div>
              </button>
              {isExpanded && (
                <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 sm:p-6 space-y-6">
                  <section>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-[var(--text-primary)]">Cadastro completo</h3>{canManageClients && <Button variant="secondary" onClick={() => startEdit(client)}><Pencil className="h-4 w-4" />Editar dados</Button>}</div>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div><p className="text-xs text-[var(--text-muted)]">CPF / CNPJ</p><p className="mt-1 text-sm text-[var(--text-primary)]">{client.document || 'Não informado'}</p></div>
                      <div><p className="text-xs text-[var(--text-muted)]">Telefone</p><p className="mt-1 text-sm text-[var(--text-primary)]">{client.phone || 'Não informado'}</p></div>
                      <div><p className="text-xs text-[var(--text-muted)]">E-mail</p><p className="mt-1 break-all text-sm text-[var(--text-primary)]">{client.email || 'Não informado'}</p></div>
                      <div className="sm:col-span-2"><p className="text-xs text-[var(--text-muted)]">Endereço</p><p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[var(--text-primary)]"><MapPin className="h-3.5 w-3.5" />{[client.address, client.city, client.state].filter(Boolean).join(' · ') || 'Não informado'}</p></div>
                      <div><p className="text-xs text-[var(--text-muted)]">Última atualização</p><p className="mt-1 text-sm text-[var(--text-primary)]">{dateLabel(client.updatedAt || client.createdAt)}</p></div>
                      <div className="sm:col-span-2 lg:col-span-3"><p className="text-xs text-[var(--text-muted)]">Observações</p><p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text-primary)]">{client.notes || 'Nenhuma observação registrada.'}</p></div>
                    </div>
                  </section>
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold text-[var(--text-primary)]">Projetos deste cliente</h3><p className="text-xs text-[var(--text-muted)]">{projectCount} projeto(s) identificado(s) nos registros vinculados</p></div><Button variant="primary" onClick={() => onCreateProject(client)}><Plus className="h-4 w-4" />Novo projeto</Button></div>
                    {projectGroups.size === 0 ? <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-5 text-sm text-[var(--text-muted)]">Este cliente ainda não possui projetos vinculados.</p> : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {Array.from(projectGroups.entries()).map(([projectId, project]) => (
                          <article key={projectId} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0"><p className="font-semibold text-[var(--text-primary)]">{project.title}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{project.jobs.length} trabalho(s) técnico(s) · {project.properties.length} imóvel(is)</p></div>
                              <span className="shrink-0 rounded-md bg-[var(--bg-surface-hover)] px-2 py-1 text-xs text-[var(--text-secondary)]">Projeto</span>
                            </div>
                            {project.properties.map((property) => <div key={property.id} className="mt-3 border-t border-[var(--border-subtle)] pt-3"><p className="text-sm font-medium text-[var(--text-primary)]">{property.title}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{[property.city, property.state].filter(Boolean).join('/') || 'Localização não informada'}</p></div>)}
                            {project.jobs.map((job) => <div key={job.id} className="mt-3 border-t border-[var(--border-subtle)] pt-3"><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="text-sm font-medium text-[var(--text-primary)]">{job.title}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{job.code || 'Trabalho técnico'} · {job.status} · {job.modality.replaceAll('_', ' ')}</p></div>{job.modality.startsWith('avaliacao') && <Button variant="secondary" onClick={() => setMethodologyJob(job)}>Análise metodológica</Button>}</div></div>)}
                          </article>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}
            </Card>
          );
        })}
      </div>
      {methodologyJob && <MethodologyWorkspace orgId={orgId} job={methodologyJob} property={properties.find((item) => item.id === methodologyJob.propertyId)} professionals={professionals} canConfirm={canConfirmMethodology} onClose={() => setMethodologyJob(null)} />}
      {creating && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm(); }}>
          <form onSubmit={submit} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-[var(--text-primary)]">{editing ? 'Editar cliente' : 'Novo cliente'}</h2><p className="text-sm text-[var(--text-muted)]">Dados cadastrais e canais de contato.</p></div><button type="button" onClick={closeForm} aria-label="Fechar" className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]"><X className="h-5 w-5" /></button></div>
            <ClientFormFields value={form} onChange={setForm} />
            {error && <p role="alert" className="mt-4 rounded-lg bg-rose-500/10 p-3 text-sm text-rose-700">{error}</p>}
            <div className="mt-6 flex justify-end gap-2"><Button variant="secondary" type="button" onClick={closeForm}>Cancelar</Button><Button variant="primary" type="submit" disabled={saving}>{saving ? 'Salvando...' : 'Salvar cliente'}</Button></div>
          </form>
        </div>
      )}
    </div>
  );
}
