import { ArrowLeft, ArrowRight, BriefcaseBusiness, FolderKanban, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { deleteClient, logAudit, saveClient } from '../lib/dataService';
import { getSupabaseClient } from '../lib/supabase';
import { hasPermission } from '../lib/rbac';
import type { BusinessProject, Client, MemberRole, Property, TechnicalJob } from '../types/domain';
import { EMPTY_CLIENT_FORM, clientToFormValues, validateClientForm, type ClientFormValues } from '../forms/client';
import { ClientFormFields } from './forms/ClientFormFields';

interface ClientsViewProps {
  orgId: string;
  role: MemberRole;
  clients: Client[];
  jobs: TechnicalJob[];
  properties: Property[];
  onOpenJob: (job: TechnicalJob, context?: ClientWorkspaceContext) => void;
  onOpenPropertyDossier?: (property: Property, context?: ClientWorkspaceContext) => void;
  onCreateJobForProject?: (projectId: string) => void;
  onCreatePropertyForProject?: (projectId: string) => void;
  canCreateJobs?: boolean;
  canCreateProperties?: boolean;
  initialContext?: ClientWorkspaceContext | null;
  openCreateRequest?: number;
  onRequestCreate?: () => void;
  onCreateRequestHandled?: () => void;
  onRefresh: () => Promise<void>;
}

type ProjectLink = { project_id: string; client_id: string };
type ProjectForm = { name: string; code: string; description: string; status: BusinessProject['status']; clientId: string };
type Area = 'clients' | 'projects';
export type ClientWorkspaceContext = { area: Area; clientId?: string; projectId?: string };

const emptyForm: ClientFormValues = { ...EMPTY_CLIENT_FORM };
const emptyProjectForm: ProjectForm = { name: '', code: '', description: '', status: 'active', clientId: '' };
const PROJECT_STATUS: Record<BusinessProject['status'], string> = {
  planning: 'Planejamento',
  active: 'Em andamento',
  on_hold: 'Pausado',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  archived: 'Arquivado',
};

function mapProject(row: Record<string, unknown>): BusinessProject {
  return {
    id: String(row.id ?? ''),
    organizationId: String(row.organization_id ?? ''),
    name: String(row.name ?? ''),
    code: typeof row.code === 'string' ? row.code : undefined,
    description: typeof row.description === 'string' ? row.description : undefined,
    status: (row.status as BusinessProject['status']) || 'active',
    startDate: typeof row.start_date === 'string' ? row.start_date : undefined,
    targetDate: typeof row.target_date === 'string' ? row.target_date : undefined,
    ownerUid: typeof row.owner_uid === 'string' ? row.owner_uid : undefined,
    createdBy: String(row.created_by ?? ''),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function ClientsView({
  orgId,
  role,
  clients,
  jobs,
  properties,
  onOpenJob,
  onOpenPropertyDossier,
  onCreateJobForProject,
  onCreatePropertyForProject,
  canCreateJobs = false,
  canCreateProperties = false,
  initialContext,
  openCreateRequest = 0,
  onCreateRequestHandled,
  onRefresh,
}: ClientsViewProps) {
  const [area, setArea] = useState<Area>(initialContext?.area ?? 'clients');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(initialContext?.clientId ?? null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initialContext?.projectId ?? null);
  const [projects, setProjects] = useState<BusinessProject[]>([]);
  const [projectLinks, setProjectLinks] = useState<ProjectLink[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [projectLoadError, setProjectLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'PF' | 'PJ'>('all');
  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [clientForm, setClientForm] = useState<ClientFormValues>(emptyForm);
  const [clientSaving, setClientSaving] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projectForm, setProjectForm] = useState<ProjectForm>(emptyProjectForm);
  const [projectSaving, setProjectSaving] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [projectActionMessage, setProjectActionMessage] = useState<string | null>(null);

  const canWriteClients = hasPermission(role, 'clients.write');
  const canDeleteClients = hasPermission(role, 'org.manage');
  const canManageProjects = role === 'owner' || role === 'admin' || role === 'gestor';

  const loadProjects = async () => {
    setLoadingProjects(true);
    setProjectLoadError(null);
    try {
      const supabase = getSupabaseClient();
      const [projectResult, linkResult] = await Promise.all([
        supabase.from('business_projects').select('*').eq('organization_id', orgId).order('updated_at', { ascending: false }),
        supabase.from('business_project_clients').select('project_id,client_id').eq('organization_id', orgId),
      ]);
      if (projectResult.error) throw projectResult.error;
      if (linkResult.error) throw linkResult.error;
      setProjects((projectResult.data ?? []).map((row) => mapProject(row as Record<string, unknown>)));
      setProjectLinks((linkResult.data ?? []) as ProjectLink[]);
    } catch (error) {
      console.error('Erro ao carregar projetos empresariais:', error);
      setProjectLoadError('Não foi possível carregar os projetos desta empresa.');
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    void loadProjects();
  }, [orgId]);

  const selectedClient = clients.find((client) => client.id === selectedClientId) ?? null;
  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? null;
  const projectIdsForClient = (clientId: string) => new Set([
    ...projectLinks.filter((link) => link.client_id === clientId).map((link) => link.project_id),
    ...jobs.filter((job) => job.clientId === clientId && job.projectId).map((job) => job.projectId as string),
    ...properties.filter((property) => property.clientId === clientId && property.projectId).map((property) => property.projectId as string),
  ]);
  const clientIdsForProject = (projectId: string) => new Set([
    ...projectLinks.filter((link) => link.project_id === projectId).map((link) => link.client_id),
    ...jobs.filter((job) => job.projectId === projectId && job.clientId).map((job) => job.clientId as string),
    ...properties.filter((property) => property.projectId === projectId && property.clientId).map((property) => property.clientId as string),
  ]);
  const selectedClientProjectIds = selectedClient ? projectIdsForClient(selectedClient.id) : new Set<string>();
  const selectedClientProjects = projects.filter((project) => selectedClientProjectIds.has(project.id));
  const selectedClientUnassignedJobs = selectedClient
    ? jobs.filter((job) => job.clientId === selectedClient.id && !job.projectId && !properties.some((property) => property.id === job.propertyId && property.projectId))
    : [];
  const selectedProjectClientIds = selectedProject ? Array.from(clientIdsForProject(selectedProject.id)) : [];
  const selectedProjectClients = clients.filter((client) => selectedProjectClientIds.includes(client.id));
  const selectedProjectProperties = selectedProject
    ? properties.filter((property) => property.projectId === selectedProject.id)
    : [];
  const selectedProjectJobs = selectedProject
    ? jobs.filter((job) => job.projectId === selectedProject.id || (!job.projectId && selectedProjectProperties.some((property) => property.id === job.propertyId)))
    : [];

  const filteredClients = clients.filter((client) => {
    const matchesType = typeFilter === 'all' || client.type === typeFilter;
    const query = search.trim().toLowerCase();
    const matchesSearch = !query
      || client.name.toLowerCase().includes(query)
      || (client.document ?? '').toLowerCase().includes(query)
      || (client.city ?? '').toLowerCase().includes(query);
    return matchesType && matchesSearch;
  });
  const filteredProjects = projects.filter((project) => {
    const query = search.trim().toLowerCase();
    const linkedNames = Array.from(clientIdsForProject(project.id))
      .map((clientId) => clients.find((client) => client.id === clientId)?.name ?? '')
      .join(' ');
    return !query || project.name.toLowerCase().includes(query) || (project.code ?? '').toLowerCase().includes(query) || linkedNames.toLowerCase().includes(query);
  });

  const openNewClient = () => {
    setEditingClientId(null);
    setClientForm(emptyForm);
    setClientError(null);
    setShowClientModal(true);
  };

  useEffect(() => {
    if (openCreateRequest > 0) {
      setArea('clients');
      setSelectedClientId(null);
      openNewClient();
      onCreateRequestHandled?.();
    }
  }, [openCreateRequest, onCreateRequestHandled]);

  const openEditClient = (client: Client) => {
    setEditingClientId(client.id);
    setClientForm(clientToFormValues(client));
    setClientError(null);
    setShowClientModal(true);
  };

  const saveClientForm = async (event: React.FormEvent) => {
    event.preventDefault();
    const validationError = validateClientForm(clientForm);
    if (validationError) {
      setClientError(validationError);
      return;
    }
    setClientSaving(true);
    setClientError(null);
    try {
      await saveClient(orgId, {
        type: clientForm.type,
        name: clientForm.name.trim(),
        document: clientForm.document.trim() || undefined,
        email: clientForm.email.trim() || undefined,
        phone: clientForm.phone.trim() || undefined,
        address: clientForm.address.trim() || undefined,
        city: clientForm.city.trim() || undefined,
        state: clientForm.state.trim() || undefined,
        notes: clientForm.notes.trim() || undefined,
      }, editingClientId ?? undefined);
      setShowClientModal(false);
      await onRefresh();
    } catch (error) {
      console.error(error);
      setClientError('Não foi possível salvar o cliente. Verifique os dados e suas permissões.');
    } finally {
      setClientSaving(false);
    }
  };

  const removeClient = async (id: string) => {
    if (!window.confirm('Excluir este cliente? Os projetos e trabalhos vinculados não serão apagados automaticamente.')) return;
    try {
      await deleteClient(orgId, id);
      if (selectedClientId === id) setSelectedClientId(null);
      await Promise.all([onRefresh(), loadProjects()]);
    } catch (error) {
      console.error(error);
      setClientError('Não foi possível excluir o cliente. Verifique se existem vínculos que precisam ser preservados.');
    }
  };

  const openNewProject = (clientId = '') => {
    setEditingProjectId(null);
    setProjectForm({ ...emptyProjectForm, clientId });
    setProjectError(null);
    setShowProjectModal(true);
  };

  const openEditProject = (project: BusinessProject) => {
    const firstClientId = projectLinks.find((link) => link.project_id === project.id)?.client_id ?? '';
    setEditingProjectId(project.id);
    setProjectForm({
      name: project.name,
      code: project.code ?? '',
      description: project.description ?? '',
      status: project.status,
      clientId: firstClientId,
    });
    setProjectError(null);
    setShowProjectModal(true);
  };

  const saveProjectForm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (projectForm.name.trim().length < 2) {
      setProjectError('Informe um nome para o projeto.');
      return;
    }
    setProjectSaving(true);
    setProjectError(null);
    try {
      const supabase = getSupabaseClient();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw new Error('Sessão não autenticada.');
      const projectPayload = {
        name: projectForm.name.trim(),
        code: projectForm.code.trim() || null,
        description: projectForm.description.trim() || null,
        status: projectForm.status,
      };
      let projectId = editingProjectId;
      if (projectId) {
        const { error } = await supabase.from('business_projects').update(projectPayload).eq('id', projectId).eq('organization_id', orgId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('business_projects').insert({
          organization_id: orgId,
          ...projectPayload,
          created_by: authData.user.id,
        }).select('id').single();
        if (error) throw error;
        projectId = String(data.id);
        setEditingProjectId(projectId);
      }
      if (projectForm.clientId && projectId && !projectLinks.some((link) => link.project_id === projectId && link.client_id === projectForm.clientId)) {
        const { error } = await supabase.from('business_project_clients').insert({
          organization_id: orgId,
          project_id: projectId,
          client_id: projectForm.clientId,
          relationship: 'cliente',
          created_by: authData.user.id,
        });
        if (error) throw error;
      }
      if (projectId) await logAudit(orgId, editingProjectId ? 'update' : 'create', 'business_project', projectId, `Projeto empresarial \"${projectForm.name.trim()}\" ${editingProjectId ? 'atualizado' : 'criado'}.`);
      if (projectForm.clientId && projectId) await logAudit(orgId, 'link_client_to_project', 'business_project_client', projectId, `Cliente ${projectForm.clientId} vinculado ao projeto.`);
      setShowProjectModal(false);
      await loadProjects();
      if (selectedClientId) setArea('clients');
      if (projectId) setSelectedProjectId(projectId);
    } catch (error) {
      console.error(error);
      setProjectError('Não foi possível salvar o projeto. Confira o nome e o vínculo com o cliente.');
    } finally {
      setProjectSaving(false);
    }
  };

  const openProject = (project: BusinessProject) => {
    setSelectedProjectId(project.id);
  };

  const assignPropertyToProject = async (propertyId: string) => {
    if (!selectedProject || !propertyId) return;
    setProjectActionMessage(null);
    const conflictingJobs = jobs.filter((job) => job.propertyId === propertyId && job.projectId && job.projectId !== selectedProject.id);
    if (conflictingJobs.length > 0) {
      setProjectActionMessage('Este imóvel possui trabalhos vinculados a outro projeto. Organize esses trabalhos antes de mover o imóvel.');
      return;
    }
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from('properties')
        .update({ project_id: selectedProject.id })
        .eq('id', propertyId)
        .eq('organization_id', orgId);
      if (error) throw error;
      const { error: jobsError } = await supabase.from('jobs')
        .update({ project_id: selectedProject.id })
        .eq('organization_id', orgId)
        .eq('property_id', propertyId)
        .is('project_id', null);
      const auditSummary = jobsError
        ? `Imóvel vinculado ao projeto ${selectedProject.id}; falha ao atualizar os trabalhos relacionados.`
        : `Imóvel e trabalhos sem projeto relacionados vinculados ao projeto ${selectedProject.id}.`;
      await logAudit(orgId, 'link_to_project', 'property', propertyId, auditSummary);
      await onRefresh();
      if (jobsError) {
        setProjectActionMessage('Imóvel vinculado. Alguns trabalhos relacionados precisam ser vinculados separadamente.');
      } else {
        setProjectActionMessage('Imóvel e trabalhos relacionados vinculados ao projeto.');
      }
    } catch (error) {
      console.error(error);
      setProjectActionMessage('Não foi possível vincular o imóvel. Verifique suas permissões.');
    }
  };

  const assignJobToProject = async (jobId: string) => {
    if (!selectedProject || !jobId) return;
    setProjectActionMessage(null);
    const job = jobs.find((item) => item.id === jobId);
    const jobProperty = job?.propertyId ? properties.find((item) => item.id === job.propertyId) : undefined;
    if (jobProperty?.projectId && jobProperty.projectId !== selectedProject.id) {
      setProjectActionMessage('O imóvel deste trabalho já pertence a outro projeto.');
      return;
    }
    try {
      const { error } = await getSupabaseClient().from('jobs')
        .update({ project_id: selectedProject.id })
        .eq('id', jobId)
        .eq('organization_id', orgId);
      if (error) throw error;
      await logAudit(orgId, 'link_to_project', 'job', jobId, `Trabalho técnico vinculado ao projeto ${selectedProject.id}.`);
      await onRefresh();
      setProjectActionMessage('Trabalho técnico vinculado ao projeto.');
    } catch (error) {
      console.error(error);
      setProjectActionMessage('Não foi possível vincular o trabalho. Verifique suas permissões.');
    }
  };

  const projectSummary = (project: BusinessProject) => {
    const projectProperties = properties.filter((property) => property.projectId === project.id);
    const projectJobs = jobs.filter((job) => job.projectId === project.id || (!job.projectId && projectProperties.some((property) => property.id === job.propertyId)));
    const linkedClients = clientIdsForProject(project.id).size;
    return { projectProperties, projectJobs, linkedClients };
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[30px] font-semibold text-[var(--text-primary)]">Clientes e projetos</h1>
          <p className="mt-1 max-w-3xl text-[15px] text-[var(--text-muted)]">
            Organize os contratantes e os projetos de cada serviço. Cada projeto reúne imóveis, trabalhos técnicos, documentos e o dossiê correspondente.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {area === 'clients' && canWriteClients && (
            <button type="button" onClick={openNewClient} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]">
              <Plus className="h-4 w-4" /> Novo cliente
            </button>
          )}
          {area === 'projects' && canManageProjects && (
            <button type="button" onClick={() => openNewProject()} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]">
              <Plus className="h-4 w-4" /> Novo projeto
            </button>
          )}
        </div>
      </header>

      {!selectedClient && !selectedProject && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg bg-[var(--bg-surface-subtle)] p-1">
            <button type="button" onClick={() => { setArea('clients'); setSearch(''); }} className={`rounded-md px-4 py-2 text-sm font-medium ${area === 'clients' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-muted)]'}`}>Clientes</button>
            <button type="button" onClick={() => { setArea('projects'); setSearch(''); }} className={`rounded-md px-4 py-2 text-sm font-medium ${area === 'projects' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-muted)]'}`}>Projetos</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px]">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={area === 'clients' ? 'Buscar cliente...' : 'Buscar projeto ou cliente...'} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none" />
            </div>
            {area === 'clients' && (
              <div className="inline-flex rounded-lg bg-[var(--bg-surface-subtle)] p-1">
                {(['all', 'PF', 'PJ'] as const).map((type) => <button key={type} type="button" onClick={() => setTypeFilter(type)} className={`rounded-md px-3 py-1.5 text-sm ${typeFilter === type ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-muted)]'}`}>{type === 'all' ? 'Todos' : type}</button>)}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedClient && !selectedProject && (
        <section className="space-y-5">
          <button type="button" onClick={() => setSelectedClientId(null)} className="inline-flex items-center gap-2 text-sm font-medium text-[var(--accent-primary-fg)] hover:underline"><ArrowLeft className="h-4 w-4" /> Voltar para clientes</button>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Cliente / contratante</p><h2 className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">{selectedClient.name}</h2><p className="mt-1 text-sm text-[var(--text-muted)]">{selectedClient.type === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física'}{selectedClient.document ? ` · ${selectedClient.document}` : ''}</p></div>
            {canManageProjects && <button type="button" onClick={() => openNewProject(selectedClient.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white"><Plus className="h-4 w-4" /> Novo projeto para este cliente</button>}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"><p className="text-sm text-[var(--text-muted)]">Projetos</p><p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">{selectedClientProjects.length}</p></div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"><p className="text-sm text-[var(--text-muted)]">Trabalhos sem projeto</p><p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">{selectedClientUnassignedJobs.length}</p></div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"><p className="text-sm text-[var(--text-muted)]">Contato</p><p className="mt-1 truncate text-sm font-medium text-[var(--text-primary)]">{selectedClient.email || selectedClient.phone || 'Não informado'}</p></div>
          </div>
          <div>
            <h3 className="mb-3 text-lg font-semibold text-[var(--text-primary)]">Projetos deste cliente</h3>
            {selectedClientProjects.length === 0 ? <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-sm text-[var(--text-muted)]">Este cliente ainda não possui projetos empresariais vinculados.</div> : (
              <div className="grid gap-3 xl:grid-cols-2">
                {selectedClientProjects.map((project) => {
                  const summary = projectSummary(project);
                  return <button key={project.id} type="button" onClick={() => openProject(project)} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left hover:border-[var(--accent-primary)]">
                    <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--bg-surface-subtle)] text-[var(--accent-primary-fg)]"><FolderKanban className="h-5 w-5" /></span><div><h4 className="font-semibold text-[var(--text-primary)]">{project.name}</h4><p className="mt-0.5 text-xs text-[var(--text-muted)]">{project.code ? `${project.code} · ` : ''}{PROJECT_STATUS[project.status]}</p></div></div><ArrowRight className="h-4 w-4 text-[var(--text-muted)]" /></div>
                    <p className="mt-3 text-sm text-[var(--text-secondary)]">{summary.projectProperties.length} imóveis · {summary.projectJobs.length} trabalhos técnicos</p>
                  </button>;
                })}
              </div>
            )}
          </div>
          {selectedClientUnassignedJobs.length > 0 && <div><h3 className="mb-3 text-lg font-semibold text-[var(--text-primary)]">Trabalhos ainda não organizados em projetos</h3><div className="space-y-2">{selectedClientUnassignedJobs.map((job) => <button key={job.id} type="button" onClick={() => onOpenJob(job, { area: 'clients', clientId: selectedClient.id })} className="flex w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left"><span><strong className="block text-sm text-[var(--text-primary)]">{job.title}</strong><span className="text-xs text-[var(--text-muted)]">{job.code ? `${job.code} · ` : ''}Trabalho técnico</span></span><ArrowRight className="h-4 w-4 text-[var(--text-muted)]" /></button>)}</div></div>}
        </section>
      )}

      {selectedProject && (
        <section className="space-y-5">
          <button type="button" onClick={() => setSelectedProjectId(null)} className="inline-flex items-center gap-2 text-sm font-medium text-[var(--accent-primary-fg)] hover:underline"><ArrowLeft className="h-4 w-4" /> {selectedClient ? 'Voltar para cliente' : 'Voltar para projetos'}</button>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Projeto</p><h2 className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">{selectedProject.name}</h2><p className="mt-1 text-sm text-[var(--text-muted)]">{selectedProject.code ? `${selectedProject.code} · ` : ''}{PROJECT_STATUS[selectedProject.status]}</p></div>
            <div className="flex flex-wrap gap-2">
              {canCreateProperties && onCreatePropertyForProject && <button type="button" onClick={() => onCreatePropertyForProject(selectedProject.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)]"><Plus className="h-4 w-4" /> Novo imóvel</button>}
              {canCreateJobs && onCreateJobForProject && <button type="button" onClick={() => onCreateJobForProject(selectedProject.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white"><Plus className="h-4 w-4" /> Novo trabalho técnico</button>}
              {canManageProjects && <button type="button" onClick={() => openEditProject(selectedProject)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)]">Editar projeto</button>}
            </div>
          </div>
          {selectedProject.description && <p className="max-w-3xl text-sm text-[var(--text-secondary)]">{selectedProject.description}</p>}
          <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"><p className="text-sm text-[var(--text-muted)]">Clientes vinculados</p><p className="mt-1 text-2xl font-semibold">{selectedProjectClients.length}</p></div><div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"><p className="text-sm text-[var(--text-muted)]">Imóveis</p><p className="mt-1 text-2xl font-semibold">{selectedProjectProperties.length}</p></div><div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"><p className="text-sm text-[var(--text-muted)]">Trabalhos técnicos</p><p className="mt-1 text-2xl font-semibold">{selectedProjectJobs.length}</p></div></div>
          <div><h3 className="mb-3 text-lg font-semibold">Clientes / contratantes</h3>{selectedProjectClients.length ? <div className="flex flex-wrap gap-2">{selectedProjectClients.map((client) => <button key={client.id} type="button" onClick={() => { setSelectedProjectId(null); setSelectedClientId(client.id); setArea('clients'); }} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--accent-primary-fg)]">{client.name}</button>)}</div> : <p className="text-sm text-[var(--text-muted)]">Nenhum cliente vinculado.</p>}</div>
          <div><h3 className="mb-3 text-lg font-semibold">Imóveis do projeto</h3>{selectedProjectProperties.length ? <div className="grid gap-3 md:grid-cols-2">{selectedProjectProperties.map((property) => <button key={property.id} type="button" disabled={!onOpenPropertyDossier} onClick={() => onOpenPropertyDossier?.(property, { area: 'projects', clientId: selectedClientId ?? undefined, projectId: selectedProject.id })} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left disabled:opacity-60"><span className="font-semibold">{property.title}</span><span className="mt-1 block text-sm text-[var(--text-muted)]">{property.city}/{property.state}</span><span className="mt-2 block text-xs text-[var(--accent-primary-fg)]">Abrir dossiê do imóvel</span></button>)}</div> : <p className="text-sm text-[var(--text-muted)]">Nenhum imóvel vinculado a este projeto.</p>}</div>
          <div><h3 className="mb-3 text-lg font-semibold">Trabalhos técnicos</h3>{selectedProjectJobs.length ? <div className="space-y-2">{selectedProjectJobs.map((job) => <button key={job.id} type="button" onClick={() => onOpenJob(job, { area: 'projects', clientId: selectedClientId ?? undefined, projectId: selectedProject.id })} className="flex w-full items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left"><span><strong className="block text-sm">{job.title}</strong><span className="text-xs text-[var(--text-muted)]">{job.code || job.id.slice(0, 8)} · Trabalho técnico</span></span><ArrowRight className="h-4 w-4 text-[var(--text-muted)]" /></button>)}</div> : <p className="text-sm text-[var(--text-muted)]">Nenhum trabalho técnico vinculado a este projeto.</p>}</div>
          {canManageProjects && (properties.some((property) => !property.projectId) || jobs.some((job) => !job.projectId && !selectedProjectProperties.some((property) => property.id === job.propertyId))) && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
              <h3 className="font-semibold text-[var(--text-primary)]">Organizar registros existentes</h3>
              <p className="mt-1 text-sm text-[var(--text-muted)]">Associe imóveis e trabalhos que já foram cadastrados antes da criação deste projeto. Os dados originais serão preservados.</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-[var(--text-secondary)]">Vincular imóvel</label>
                  <select defaultValue="" onChange={(event) => { const id = event.target.value; if (id) void assignPropertyToProject(id); event.target.value = ''; }} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm">
                    <option value="">Selecionar imóvel sem projeto...</option>
                    {properties.filter((property) => !property.projectId).map((property) => <option key={property.id} value={property.id}>{property.title} · {property.city}/{property.state}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-[var(--text-secondary)]">Vincular trabalho técnico</label>
                  <select defaultValue="" onChange={(event) => { const id = event.target.value; if (id) void assignJobToProject(id); event.target.value = ''; }} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm">
                    <option value="">Selecionar trabalho sem projeto...</option>
                    {jobs.filter((job) => !job.projectId && !properties.some((property) => property.id === job.propertyId && property.projectId)).map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}
                  </select>
                </div>
              </div>
              {projectActionMessage && <p role="status" className="mt-3 text-sm text-[var(--text-secondary)]">{projectActionMessage}</p>}
            </div>
          )}
        </section>
      )}

      {!selectedClient && !selectedProject && area === 'clients' && (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]"><tr><th className="px-4 py-3 font-medium">Cliente / contratante</th><th className="px-4 py-3 font-medium">Documento</th><th className="px-4 py-3 font-medium">Contato</th><th className="px-4 py-3 font-medium">Projetos</th><th className="px-4 py-3 text-right font-medium">Ações</th></tr></thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">{filteredClients.length ? filteredClients.map((client) => <tr key={client.id} className="cursor-pointer hover:bg-[var(--bg-surface-hover)]" onClick={() => setSelectedClientId(client.id)}><td className="px-4 py-3"><strong className="text-[var(--accent-primary-fg)]">{client.name}</strong><span className="mt-0.5 block text-xs text-[var(--text-muted)]">{client.type === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física'}{client.isDemo ? ' · Demonstrativo' : ''}</span></td><td className="px-4 py-3 text-[var(--text-secondary)]">{client.document || '—'}</td><td className="px-4 py-3 text-[var(--text-secondary)]">{client.email || client.phone || '—'}</td><td className="px-4 py-3 tabular-nums">{projectIdsForClient(client.id).size}</td><td className="px-4 py-3 text-right"><div className="inline-flex items-center gap-3">{canWriteClients && <button type="button" onClick={(event) => { event.stopPropagation(); openEditClient(client); }} className="font-medium text-[var(--accent-primary-fg)] hover:underline">Editar</button>}{canDeleteClients && <button type="button" onClick={(event) => { event.stopPropagation(); void removeClient(client.id); }} aria-label="Excluir cliente" className="text-[var(--text-muted)] hover:text-[var(--status-error-fg)]"><Trash2 className="h-4 w-4" /></button>}</div></td></tr>) : <tr><td colSpan={5} className="px-4 py-10 text-center text-[var(--text-muted)]">Nenhum cliente encontrado.</td></tr>}</tbody>
          </table>
        </div>
      )}

      {!selectedClient && !selectedProject && area === 'projects' && (
        <div className="space-y-3">
          {loadingProjects ? <p className="py-10 text-center text-sm text-[var(--text-muted)]">Carregando projetos...</p> : projectLoadError ? <p role="alert" className="rounded-lg border border-[var(--status-error-border)] p-4 text-sm text-[var(--status-error-fg)]">{projectLoadError}</p> : filteredProjects.length ? <div className="grid gap-3 xl:grid-cols-2">{filteredProjects.map((project) => { const summary = projectSummary(project); const names = Array.from(clientIdsForProject(project.id)).map((clientId) => clients.find((client) => client.id === clientId)?.name).filter(Boolean); return <button key={project.id} type="button" onClick={() => openProject(project)} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left hover:border-[var(--accent-primary)]"><div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--bg-surface-subtle)] text-[var(--accent-primary-fg)]"><FolderKanban className="h-5 w-5" /></span><div><h3 className="font-semibold text-[var(--text-primary)]">{project.name}</h3><p className="mt-0.5 text-xs text-[var(--text-muted)]">{project.code || 'Sem código'} · {PROJECT_STATUS[project.status]}</p></div></div><ArrowRight className="h-4 w-4 text-[var(--text-muted)]" /></div><p className="mt-3 text-sm text-[var(--text-secondary)]">{names.length ? names.join(', ') : 'Sem cliente vinculado'}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{summary.projectProperties.length} imóveis · {summary.projectJobs.length} trabalhos técnicos</p></button>; })}</div> : <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-10 text-center"><BriefcaseBusiness className="mx-auto h-8 w-8 text-[var(--text-muted)]" /><h3 className="mt-3 font-semibold text-[var(--text-primary)]">Nenhum projeto cadastrado</h3><p className="mt-1 text-sm text-[var(--text-muted)]">Crie um projeto e vincule o cliente que contratou o serviço.</p></div>}
        </div>
      )}

      {showClientModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4"><div className="w-full max-w-lg overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"><div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4"><h2 className="font-semibold">{editingClientId ? 'Editar cliente' : 'Novo cliente'}</h2><button type="button" onClick={() => setShowClientModal(false)} aria-label="Fechar" className="text-[var(--text-muted)]"><X className="h-4 w-4" /></button></div><form onSubmit={saveClientForm} className="space-y-4 p-5"><ClientFormFields value={clientForm} onChange={setClientForm} />{clientError && <p role="alert" className="text-sm text-[var(--status-error-fg)]">{clientError}</p>}<div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3"><button type="button" onClick={() => setShowClientModal(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancelar</button><button type="submit" disabled={clientSaving} className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{clientSaving ? 'Salvando...' : 'Salvar cliente'}</button></div></form></div></div>}

      {showProjectModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4"><div className="w-full max-w-lg overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"><div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4"><h2 className="font-semibold">{editingProjectId ? 'Editar projeto' : 'Novo projeto'}</h2><button type="button" onClick={() => setShowProjectModal(false)} aria-label="Fechar" className="text-[var(--text-muted)]"><X className="h-4 w-4" /></button></div><form onSubmit={saveProjectForm} className="space-y-4 p-5"><div><label className="mb-1 block text-sm font-medium">Nome do projeto *</label><input autoFocus value={projectForm.name} onChange={(event) => setProjectForm((current) => ({ ...current, name: event.target.value }))} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]" placeholder="Ex.: Avaliação do imóvel da Rua..." /></div><div className="grid gap-3 sm:grid-cols-2"><div><label className="mb-1 block text-sm font-medium">Código</label><input value={projectForm.code} onChange={(event) => setProjectForm((current) => ({ ...current, code: event.target.value }))} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm" /></div><div><label className="mb-1 block text-sm font-medium">Situação</label><select value={projectForm.status} onChange={(event) => setProjectForm((current) => ({ ...current, status: event.target.value as BusinessProject['status'] }))} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"><option value="planning">Planejamento</option><option value="active">Em andamento</option><option value="on_hold">Pausado</option><option value="completed">Concluído</option><option value="cancelled">Cancelado</option><option value="archived">Arquivado</option></select></div></div><div><label className="mb-1 block text-sm font-medium">Cliente / contratante</label><select value={projectForm.clientId} onChange={(event) => setProjectForm((current) => ({ ...current, clientId: event.target.value }))} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"><option value="">Sem vínculo por enquanto</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></div><div><label className="mb-1 block text-sm font-medium">Descrição</label><textarea value={projectForm.description} onChange={(event) => setProjectForm((current) => ({ ...current, description: event.target.value }))} rows={3} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm" placeholder="Objetivo e escopo do projeto" /></div>{projectError && <p role="alert" className="text-sm text-[var(--status-error-fg)]">{projectError}</p>}<div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3"><button type="button" onClick={() => setShowProjectModal(false)} className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancelar</button><button type="submit" disabled={projectSaving} className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{projectSaving ? 'Salvando...' : 'Salvar projeto'}</button></div></form></div></div>}
    </div>
  );
}