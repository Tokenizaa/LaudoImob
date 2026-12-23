import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity, Bot, Building2, BriefcaseBusiness, FolderKanban, RefreshCw,
  Search, Users, FileText, MapPin, Clock3, AlertCircle,
} from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';

type Overview = {
  counts: Record<string, number>;
  organizations: Array<Record<string, any>>;
  projects: Array<Record<string, any>>;
  jobs: Array<Record<string, any>>;
  users: Array<Record<string, any>>;
  memberships: Array<Record<string, any>>;
  agents: Array<Record<string, any>>;
  properties: Array<Record<string, any>>;
  clients: Array<Record<string, any>>;
  reports: Array<Record<string, any>>;
  documents: Array<Record<string, any>>;
  recentActivity: Array<Record<string, any>>;
  platformActivity: Array<Record<string, any>>;
};

const EMPTY: Overview = {
  counts: {}, organizations: [], projects: [], jobs: [], users: [], memberships: [], agents: [],
  properties: [], clients: [], reports: [], documents: [],
  recentActivity: [], platformActivity: [],
};

const TITLES: Record<string, { title: string; description: string }> = {
  platformOverview: { title: 'Visão geral da plataforma', description: 'Indicadores consolidados de todas as empresas e operações.' },
  platformCompanies: { title: 'Todas as empresas', description: 'Organizações cadastradas e situação de onboarding.' },
  platformProjects: { title: 'Todos os projetos', description: 'Projetos de agentes vinculados às organizações.' },
  platformJobs: { title: 'Trabalhos técnicos', description: 'Operações técnicas de todas as empresas.' },
  platformRecords: { title: 'Cadastros e documentos', description: 'Clientes, imóveis, laudos e documentos de todas as organizações.' },
  platformUsers: { title: 'Usuários e equipes', description: 'Contas, vínculos e administradores da plataforma.' },
  platformAgents: { title: 'Agentes de inteligência artificial', description: 'Agentes, departamentos e indicadores de execução.' },
  platformAudit: { title: 'Auditoria global', description: 'Atividades das empresas e ações administrativas da plataforma.' },
};

function formatDate(value: unknown) {
  if (!value) return '—';
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function statusLabel(value: unknown) {
  const status = String(value ?? '—').replaceAll('_', ' ');
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function SuperAdminWorkspace({ section }: { section: string }) {
  const [overview, setOverview] = useState<Overview>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcError } = await getSupabaseClient().rpc('get_platform_overview');
      if (rpcError) throw rpcError;
      setOverview({ ...EMPTY, ...(data ?? {}) });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar a visão global.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const title = TITLES[section] ?? TITLES.platformOverview;
  const orgNames = useMemo(
    () => new Map(overview.organizations.map((org) => [String(org.id), String(org.name ?? 'Empresa sem nome')] as const)),
    [overview.organizations],
  );
  const filterRows = (rows: Array<Record<string, any>>) => {
    const term = query.trim().toLocaleLowerCase('pt-BR');
    if (!term) return rows;
    return rows.filter((row) => Object.values(row).some((value) =>
      String(value ?? '').toLocaleLowerCase('pt-BR').includes(term),
    ));
  };

  const countCards = [
    { key: 'organizations', label: 'Empresas', icon: Building2 },
    { key: 'projects', label: 'Projetos', icon: FolderKanban },
    { key: 'jobs', label: 'Trabalhos técnicos', icon: BriefcaseBusiness },
    { key: 'users', label: 'Usuários', icon: Users },
    { key: 'agents', label: 'Agentes IA', icon: Bot },
    { key: 'properties', label: 'Imóveis', icon: MapPin },
    { key: 'clients', label: 'Clientes', icon: Users },
    { key: 'reports', label: 'Laudos', icon: FileText },
  ];

  const table = (headers: string[], rows: Array<Array<ReactNode>>) => (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[680px] text-sm">
        <thead className="bg-surface-subtle text-left text-xs uppercase tracking-wide text-ink-muted">
          <tr>{headers.map((header) => <th key={header} className="px-4 py-3 font-semibold">{header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.length ? rows.map((row, index) => (
            <tr key={index} className="hover:bg-surface-hover/60">
              {row.map((cell, cellIndex) => <td key={cellIndex} className="px-4 py-3 text-ink">{cell}</td>)}
            </tr>
          )) : <tr><td colSpan={headers.length} className="px-4 py-10 text-center text-ink-muted">Nenhum registro encontrado.</td></tr>}
        </tbody>
      </table>
    </div>
  );

  const content = () => {
    if (section === 'platformCompanies') {
      const rows = filterRows(overview.organizations).map((org) => [
        <span className="font-semibold">{org.name ?? '—'}</span>,
        [org.city, org.state].filter(Boolean).join(' / ') || '—',
        statusLabel(org.onboarding_completed ? 'onboarding concluído' : 'onboarding pendente'),
        formatDate(org.created_at),
      ]);
      return table(['Empresa', 'Localização', 'Cadastro', 'Criada em'], rows);
    }
    if (section === 'platformProjects') {
      return table(['Projeto', 'Empresa', 'Tipo', 'Situação', 'Criado em'], filterRows(overview.projects).map((item) => [
        <span className="font-semibold">{item.title ?? 'Projeto sem título'}</span>,
        orgNames.get(String(item.organization_id)) ?? '—',
        statusLabel(item.workflow_type),
        statusLabel(item.status),
        formatDate(item.created_at),
      ]));
    }
    if (section === 'platformJobs') {
      return table(['Trabalho', 'Empresa', 'Modalidade', 'Situação', 'Criado em'], filterRows(overview.jobs).map((item) => [
        <span className="font-semibold">{[item.code, item.title].filter(Boolean).join(' · ') || item.id}</span>,
        orgNames.get(String(item.organization_id)) ?? '—',
        statusLabel(item.modality),
        statusLabel(item.status),
        formatDate(item.created_at),
      ]));
    }
    if (section === 'platformRecords') {
      return (
        <div className="space-y-6">
          <section className="space-y-3"><h2 className="font-semibold text-ink">Imóveis</h2>{table(['Imóvel', 'Empresa', 'Endereço', 'Criado em'], filterRows(overview.properties).map((item) => [
            <span className="font-semibold">{item.title ?? '—'}</span>, orgNames.get(String(item.organization_id)) ?? '—',
            [item.address, item.city, item.state].filter(Boolean).join(', ') || '—', formatDate(item.created_at),
          ]))}</section>
          <section className="space-y-3"><h2 className="font-semibold text-ink">Clientes</h2>{table(['Cliente', 'Empresa', 'Contato', 'Localização'], filterRows(overview.clients).map((item) => [
            <span className="font-semibold">{item.name ?? '—'}</span>, orgNames.get(String(item.organization_id)) ?? '—',
            item.email ?? item.phone ?? '—', [item.city, item.state].filter(Boolean).join(' / ') || '—',
          ]))}</section>
          <section className="space-y-3"><h2 className="font-semibold text-ink">Laudos</h2>{table(['Laudo', 'Empresa', 'Trabalho', 'Situação'], filterRows(overview.reports).map((item) => [
            <span className="font-semibold">{item.title ?? item.id}</span>, orgNames.get(String(item.organization_id)) ?? '—',
            item.job_id ?? '—', statusLabel(item.status),
          ]))}</section>
          <section className="space-y-3"><h2 className="font-semibold text-ink">Documentos</h2>{table(['Documento', 'Empresa', 'Categoria', 'Conferência'], filterRows(overview.documents).map((item) => [
            <span className="font-semibold">{item.name ?? '—'}</span>, orgNames.get(String(item.organization_id)) ?? '—',
            item.category ?? '—', statusLabel(item.conference_status),
          ]))}</section>
        </div>
      );
    }
    if (section === 'platformUsers') {
      return table(['Usuário', 'E-mail', 'Acesso', 'Situação', 'Criado em'], filterRows(overview.users).map((item) => [
        <span className="font-semibold">{item.display_name ?? '—'}</span>,
        item.email ?? '—',
        item.is_superadmin ? 'Super Admin' : (overview.memberships.filter((membership) => String(membership.user_id) === String(item.id)).map((membership) => `${membership.organization_name} · ${statusLabel(membership.role)}`).join(', ') || orgNames.get(String(item.default_org_id)) || 'Sem vínculo'),
        statusLabel(item.status),
        formatDate(item.created_at),
      ]));
    }
    if (section === 'platformAgents') {
      return table(['Agente', 'Empresa', 'Departamento', 'Situação', 'Tarefas concluídas'], filterRows(overview.agents).map((item) => [
        <span className="font-semibold">{item.name ?? '—'}</span>,
        orgNames.get(String(item.organization_id)) ?? '—',
        item.role_title ?? item.department_id ?? '—',
        statusLabel(item.status),
        Number(item.tasks_completed ?? 0).toLocaleString('pt-BR'),
      ]));
    }
    if (section === 'platformAudit') {
      const events = [...overview.platformActivity, ...overview.recentActivity]
        .sort((a, b) => new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime());
      return table(['Atividade', 'Empresa', 'Tipo', 'Responsável', 'Data'], filterRows(events).map((item) => [
        <span className="font-medium">{item.summary ?? item.action ?? 'Atividade registrada'}</span>,
        orgNames.get(String(item.organization_id)) ?? (item.target_type ? 'Plataforma' : '—'),
        item.entity_type ?? item.target_type ?? item.action ?? '—',
        item.actor_email ?? item.actor_uid ?? '—',
        formatDate(item.created_at),
      ]));
    }

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {countCards.map(({ key, label, icon: Icon }) => (
            <div key={key} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex items-center justify-between gap-2 text-ink-muted">
                <span className="text-xs font-medium">{label}</span><Icon className="h-4 w-4" />
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums text-ink">
                {Number(overview.counts[key] ?? 0).toLocaleString('pt-BR')}
              </p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 2xl:grid-cols-2 gap-5">
          <section className="space-y-3">
            <div className="flex items-center justify-between"><h2 className="font-semibold text-ink">Empresas recentes</h2><span className="text-xs text-ink-muted">{overview.organizations.length} exibidas</span></div>
            {table(['Empresa', 'Localização', 'Cadastro'], filterRows(overview.organizations.slice(0, 8)).map((org) => [
              <span className="font-semibold">{org.name ?? '—'}</span>,
              [org.city, org.state].filter(Boolean).join(' / ') || '—',
              statusLabel(org.onboarding_completed ? 'concluído' : 'pendente'),
            ]))}
          </section>
          <section className="space-y-3">
            <div className="flex items-center justify-between"><h2 className="font-semibold text-ink">Projetos recentes</h2><span className="text-xs text-ink-muted">{overview.projects.length} exibidos</span></div>
            {table(['Projeto', 'Empresa', 'Situação'], filterRows(overview.projects.slice(0, 8)).map((item) => [
              <span className="font-semibold">{item.title ?? '—'}</span>,
              orgNames.get(String(item.organization_id)) ?? '—',
              statusLabel(item.status),
            ]))}
          </section>
        </div>
        <section className="space-y-3">
          <div className="flex items-center gap-2"><Activity className="h-4 w-4 text-ink-muted" /><h2 className="font-semibold text-ink">Atividade operacional recente</h2></div>
          {table(['Atividade', 'Empresa', 'Data'], overview.recentActivity.slice(0, 10).map((item) => [
            item.summary ?? item.action ?? 'Atividade registrada',
            orgNames.get(String(item.organization_id)) ?? '—',
            formatDate(item.created_at),
          ]))}
        </section>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Escopo global · Super Admin
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{title.title}</h1>
          <p className="mt-1 text-sm text-ink-muted">{title.description}</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-hover disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Atualizar dados
        </button>
      </header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {section !== 'platformOverview' && (
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar nos registros globais..." className="h-10 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-sm text-ink outline-none focus:border-brand" />
        </div>
      )}
      {loading && !overview.organizations.length && !overview.projects.length ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-ink-muted"><Clock3 className="mx-auto mb-2 h-5 w-5" />Carregando dados globais...</div>
      ) : content()}
      <p className="text-xs text-ink-muted">Dados consultados diretamente do banco. As listagens operacionais incluem os registros disponíveis para o escopo global; o histórico de atividade mostra os eventos mais recentes.</p>
    </div>
  );
}
