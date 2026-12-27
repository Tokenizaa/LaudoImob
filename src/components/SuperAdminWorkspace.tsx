import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity, AlertCircle, ArrowDownRight, ArrowUpRight, Bot, Building2, BriefcaseBusiness,
  Check, CheckCircle2, ChevronRight, CircleDollarSign, Clock3, CreditCard, FileText,
  FolderKanban, Mail, Pause, Play, Plus, RefreshCw, Search, Shield,
  ShieldCheck, Sparkles, Users, Wallet, X,
} from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';
import { copyTextToClipboard } from '../lib/clipboard';
import { PLATFORM_NAV_ITEMS } from '../lib/platformNavigation';
import { PlatformProjectsView } from './PlatformProjectsView';
import { PlatformClientsView } from './PlatformClientsView';
import { PlatformAgentOperationsView } from './PlatformAgentOperationsView';

type Row = Record<string, any>;
type Overview = {
  counts: Record<string, number>;
  organizations: Row[];
  projects: Row[];
  jobs: Row[];
  users: Row[];
  memberships: Row[];
  agents: Row[];
  properties: Row[];
  clients: Row[];
  reports: Row[];
  documents: Row[];
  recentActivity: Row[];
  platformActivity: Row[];
};
type Subscription = Row;
type Payment = Row;
type Invitation = Row;

const EMPTY: Overview = {
  counts: {}, organizations: [], projects: [], jobs: [], users: [], memberships: [],
  agents: [], properties: [], clients: [], reports: [], documents: [],
  recentActivity: [], platformActivity: [],
};

const PAGE: Record<string, { title: string; description: string; eyebrow: string }> = {
  platformOverview: { title: 'Visão geral', description: 'Acompanhe a saúde da operação, empresas, projetos, usuários e receita em um só lugar.', eyebrow: 'CENTRAL DE COMANDO' },
  platformClients: { title: 'Clientes', description: 'Gerencie clientes e seus vínculos com empresas, projetos e trabalhos técnicos.', eyebrow: 'RELACIONAMENTO' },
  platformCompanies: { title: 'Empresas', description: 'Gerencie organizações, acesso à plataforma, onboarding e responsáveis.', eyebrow: 'GESTÃO DE CLIENTES' },
  platformProjects: { title: 'Projetos', description: 'Gerencie projetos empresariais e acompanhe trabalhos, imóveis, documentos e laudos.', eyebrow: 'OPERAÇÃO GLOBAL' },
  platformJobs: { title: 'Trabalhos técnicos', description: 'Visão transversal da produção técnica em toda a plataforma.', eyebrow: 'OPERAÇÃO GLOBAL' },
  platformRecords: { title: 'Cadastros e documentos', description: 'Explore o acervo operacional completo por empresa.', eyebrow: 'DADOS DA PLATAFORMA' },
  platformUsers: { title: 'Usuários e equipes', description: 'Administre contas, permissões globais e vínculos empresariais.', eyebrow: 'ACESSO E IDENTIDADE' },
  platformInvitations: { title: 'Convites', description: 'Controle os convites de primeiro administrador e acompanhe sua utilização.', eyebrow: 'ENTRADA DE NOVAS EMPRESAS' },
  platformExecutions: { title: 'Execuções e aprovações', description: 'Acompanhe projetos de agentes, tarefas, decisões humanas e histórico operacional.', eyebrow: 'INTELIGÊNCIA ARTIFICIAL' },
  platformAgents: { title: 'Agentes de IA', description: 'Monitore a força de trabalho de IA, sua disponibilidade e produtividade.', eyebrow: 'INTELIGÊNCIA ARTIFICIAL' },
  platformBilling: { title: 'Financeiro e assinaturas', description: 'Controle planos, cobranças e pagamentos registrados manualmente.', eyebrow: 'GESTÃO FINANCEIRA' },
  platformAudit: { title: 'Auditoria global', description: 'Rastreie ações administrativas e eventos operacionais entre empresas.', eyebrow: 'GOVERNANÇA' },
};

const money = (value: unknown) => Number(value ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (value: unknown) => {
  if (!value) return '—';
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR');
};
const dateTime = (value: unknown) => {
  if (!value) return '—';
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};
const label = (value: unknown) => String(value ?? '—').replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const initials = (value: unknown) => String(value ?? '??').trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toUpperCase();
const statusTone = (value: unknown) => {
  const v = String(value ?? '').toLowerCase();
  if (['active','ativo','paid','aceito','completed','concluido','available','running'].includes(v)) return 'good';
  if (['pending','pendente','trial','paused','past_due','overdue','expired'].includes(v)) return 'warn';
  if (['suspended','suspenso','canceled','cancelado','revoked','disabled','failed'].includes(v)) return 'bad';
  return 'neutral';
};

function Badge({ value }: { value: unknown }) {
  const tone = statusTone(value);
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${tone === 'good' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : tone === 'warn' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : tone === 'bad' ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400' : 'bg-surface-subtle text-ink-muted'}`}>{label(value)}</span>;
}

function Metric({ title, value, detail, icon: Icon, tone = 'blue', trend }: { title: string; value: string | number; detail: string; icon: any; tone?: string; trend?: string }) {
  const tones: Record<string, string> = {
    blue: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
    violet: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
    green: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
    rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  };
  return <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-sm">
    <div className="flex items-start justify-between gap-3"><div className={`flex h-10 w-10 items-center justify-center rounded-xl ${tones[tone] ?? tones.blue}`}><Icon className="h-5 w-5"/></div>{trend && <span className="text-[11px] font-medium text-ink-muted">{trend}</span>}</div>
    <p className="mt-4 text-[13px] font-medium text-ink-muted">{title}</p>
    <p className="mt-1 text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums text-ink">{value}</p>
    <p className="mt-1 text-xs text-ink-muted">{detail}</p>
  </div>;
}

function SectionTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-base font-semibold text-ink">{title}</h2>{subtitle && <p className="mt-1 text-xs text-ink-muted">{subtitle}</p>}</div>{action}</div>;
}

function SearchBox({ value, onChange, placeholder = 'Buscar em todos os registros...' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <div className="relative w-full sm:max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"/><input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/10"/></div>;
}

function Empty({ title, detail, icon: Icon = Sparkles }: { title: string; detail: string; icon?: any }) {
  return <div className="flex min-h-44 flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface-subtle/50 px-6 py-9 text-center"><div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-surface text-ink-muted"><Icon className="h-5 w-5"/></div><p className="text-sm font-semibold text-ink">{title}</p><p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">{detail}</p></div>;
}

export function SuperAdminWorkspace({ section, onNavigate, onEnterSupport, currentUserName }: { section: string; onNavigate: (key: string) => void; onEnterSupport: (organization: Row) => void | Promise<void>; currentUserName: string }) {
  const [overview, setOverview] = useState<Overview>(EMPTY);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [selectedOrg, setSelectedOrg] = useState<Row | null>(null);
  const [editingCompany, setEditingCompany] = useState(false);
  const [companyForm, setCompanyForm] = useState<Row>({});
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteExpiry, setInviteExpiry] = useState('never');
  const [inviteUrl, setInviteUrl] = useState('');
  const [billingOrg, setBillingOrg] = useState('');
  const [planName, setPlanName] = useState('');
  const [planAmount, setPlanAmount] = useState('');
  const [planCycle, setPlanCycle] = useState('monthly');
  const [planStatus, setPlanStatus] = useState('trial');
  const [paymentOrg, setPaymentOrg] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDue, setPaymentDue] = useState('');
  const [paymentReference, setPaymentReference] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    const db = getSupabaseClient();
    try {
      const [global, subs, pays, invites, businessProjects] = await Promise.all([
        db.rpc('get_platform_overview'),
        db.from('platform_subscriptions').select('*').order('created_at', { ascending: false }),
        db.from('platform_payment_records').select('*').order('created_at', { ascending: false }).limit(100),
        db.from('platform_global_invitations').select('*').order('created_at', { ascending: false }).limit(100),
        db.from('business_projects').select('*').order('updated_at', { ascending: false }),
      ]);
      if (global.error) throw global.error;
      if (subs.error) throw subs.error;
      if (pays.error) throw pays.error;
      if (invites.error) throw invites.error;
      if (businessProjects.error) throw businessProjects.error;
      setOverview({ ...EMPTY, ...(global.data ?? {}), projects: businessProjects.data ?? [] });
      setSubscriptions(subs.data ?? []);
      setPayments(pays.data ?? []);
      setInvitations(invites.data ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Falha ao carregar o painel global.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { setQuery(''); setSelectedOrg(null); setNotice(''); }, [section]);

  const orgNames = useMemo(() => new Map(overview.organizations.map((o) => [String(o.id), String(o.name ?? 'Empresa sem nome')] as const)), [overview.organizations]);
  const filtered = (rows: Row[]) => {
    const term = query.trim().toLocaleLowerCase('pt-BR');
    return !term ? rows : rows.filter((row) => Object.values(row).some((v) => String(v ?? '').toLocaleLowerCase('pt-BR').includes(term)));
  };
  const page = PAGE[section] ?? PAGE.platformOverview;
  const activeCompanies = overview.organizations.filter((o) => (o.platform_status ?? 'active') === 'active').length;
  const suspendedCompanies = overview.organizations.filter((o) => o.platform_status === 'suspended').length;
  const paidTotal = payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
  const pendingTotal = payments.filter((p) => ['pending','overdue'].includes(p.status)).reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
  const activeSubs = subscriptions.filter((s) => ['active','trial'].includes(s.status)).length;

  const updateOrgStatus = async (org: Row) => {
    const next = org.platform_status === 'suspended' ? 'active' : 'suspended';
    const reason = next === 'suspended' ? window.prompt('Motivo da suspensão (opcional):') ?? '' : '';
    setSaving(true); setError(''); setNotice('');
    try {
      const db = getSupabaseClient();
      const { error: e } = await db.from('organizations').update({ platform_status: next, suspended_at: next === 'suspended' ? new Date().toISOString() : null, suspension_reason: reason || null }).eq('id', org.id);
      if (e) throw e;
      const actor = await db.auth.getUser();
      await db.from('platform_audit_logs').insert({ actor_uid: actor.data.user?.id, action: next === 'suspended' ? 'company_suspended' : 'company_reactivated', target_type: 'organization', target_id: org.id, summary: `${org.name}: ${next === 'suspended' ? 'empresa suspensa' : 'empresa reativada'}.`, metadata: { reason } });
      setNotice(next === 'suspended' ? 'Empresa suspensa. Os acessos de seus membros foram bloqueados.' : 'Empresa reativada.');
      setSelectedOrg(null); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar a empresa.'); }
    finally { setSaving(false); }
  };

  const saveCompany = async () => {
    if (!selectedOrg || String(companyForm.name ?? '').trim().length < 2) { setError('Informe o nome da empresa.'); return; }
    setSaving(true); setError('');
    try {
      const db = getSupabaseClient();
      const { error: e } = await db.from('organizations').update({
        name: String(companyForm.name).trim().slice(0,160),
        cnpj: String(companyForm.cnpj ?? '').trim() || null,
        email: String(companyForm.email ?? '').trim() || null,
        phone: String(companyForm.phone ?? '').trim() || null,
        city: String(companyForm.city ?? '').trim() || null,
        state: String(companyForm.state ?? '').trim().toUpperCase() || null,
        technical_responsible: String(companyForm.technical_responsible ?? '').trim() || null,
      }).eq('id', selectedOrg.id);
      if (e) throw e;
      const actor = await db.auth.getUser();
      await db.from('platform_audit_logs').insert({ actor_uid: actor.data.user?.id, action: 'company_profile_updated', target_type: 'organization', target_id: selectedOrg.id, summary: `Cadastro de ${companyForm.name} atualizado.` });
      setNotice('Cadastro da empresa atualizado.'); setEditingCompany(false); setSelectedOrg(null); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar o cadastro.'); }
    finally { setSaving(false); }
  };

  const updateUserStatus = async (user: Row) => {
    const status = user.status === 'suspenso' ? 'ativo' : 'suspenso';
    if (user.is_superadmin && status === 'suspenso') {
      setError('A conta Super Admin não pode ser suspensa por esta tela.'); return;
    }
    setSaving(true); setError('');
    try {
      const db = getSupabaseClient();
      const { error: e } = await db.from('user_profiles').update({ status }).eq('id', user.id);
      if (e) throw e;
      const actor = await db.auth.getUser();
      await db.from('platform_audit_logs').insert({ actor_uid: actor.data.user?.id, action: 'user_status_changed', target_type: 'user', target_id: user.id, summary: `Acesso de ${user.display_name} alterado para ${status}.`, metadata: { status } });
      setNotice(`Usuário ${status === 'ativo' ? 'reativado' : 'suspenso'}.`); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar o usuário.'); }
    finally { setSaving(false); }
  };

  const updateMembershipRole = async (membership: Row, role: string) => {
    setSaving(true); setError('');
    try {
      const db = getSupabaseClient();
      const { error: e } = await db.from('organization_members').update({ role }).eq('organization_id', membership.organization_id).eq('user_id', membership.user_id);
      if (e) throw e;
      const actor = await db.auth.getUser();
      await db.from('platform_audit_logs').insert({ actor_uid: actor.data.user?.id, action: 'membership_role_changed', target_type: 'organization_membership', target_id: String(membership.user_id), summary: `Papel de ${membership.display_name || membership.email} alterado para ${role} em ${membership.organization_name}.`, metadata: { organization_id: membership.organization_id, role } });
      setNotice('Papel da equipe atualizado.'); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar o vínculo.'); }
    finally { setSaving(false); }
  };

  const updateAgentStatus = async (agent: Row) => {
    const status = ['disabled','suspended'].includes(String(agent.status)) ? 'available' : 'disabled';
    setSaving(true); setError('');
    try {
      const db = getSupabaseClient();
      const { error: e } = await db.from('agents').update({ status, disabled_at: status === 'disabled' ? new Date().toISOString() : null }).eq('id', agent.id);
      if (e) throw e;
      const actor = await db.auth.getUser();
      await db.from('platform_audit_logs').insert({ actor_uid: actor.data.user?.id, action: 'agent_status_changed', target_type: 'agent', target_id: agent.id, summary: `Agente ${agent.name} alterado para ${status}.`, metadata: { status } });
      setNotice(`Agente ${status === 'disabled' ? 'desativado' : 'reativado'}.`); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar o agente.'); }
    finally { setSaving(false); }
  };

  const createInvitation = async () => {
    const email = inviteEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) { setError('Informe um e-mail válido para o primeiro administrador.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const token = `${crypto.randomUUID().replaceAll('-','')}${crypto.randomUUID().replaceAll('-','')}`;
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const tokenHash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2,'0')).join('');
      const expiresAt = inviteExpiry === 'never' ? null : new Date(Date.now() + Number(inviteExpiry) * 86400000).toISOString();
      const { error: e } = await getSupabaseClient().from('platform_global_invitations').insert({ email, token_hash: tokenHash, invited_by: (await getSupabaseClient().auth.getUser()).data.user?.id, expires_at: expiresAt });
      if (e) throw e;
      setInviteUrl(`${window.location.origin}/cadastro?platform_invite=${token}`);
      setInviteEmail(''); setNotice('Convite criado. Copie o link e envie ao administrador indicado.'); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível criar o convite.'); }
    finally { setSaving(false); }
  };

  const copyGlobalInvitationLink = async () => {
    try {
      await copyTextToClipboard(inviteUrl);
      setNotice('Link do convite copiado.');
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível copiar o link. Selecione e copie o endereço manualmente.');
    }
  };

  const revokeInvitation = async (inv: Row) => {
    setSaving(true); setError('');
    try {
      const { error: e } = await getSupabaseClient().from('platform_global_invitations').update({ status: 'revoked' }).eq('id', inv.id).eq('status', 'pending');
      if (e) throw e;
      setNotice('Convite revogado.'); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível revogar o convite.'); }
    finally { setSaving(false); }
  };

  const saveSubscription = async () => {
    if (!billingOrg || !planName.trim() || !planAmount || Number(planAmount) < 0) { setError('Selecione uma empresa e informe plano e valor.'); return; }
    setSaving(true); setError('');
    try {
      const user = await getSupabaseClient().auth.getUser();
      const payload = { organization_id: billingOrg, plan_name: planName.trim(), amount: Number(planAmount), billing_cycle: planCycle, status: planStatus, updated_by: user.data.user?.id };
      const { error: e } = await getSupabaseClient().from('platform_subscriptions').upsert(payload, { onConflict: 'organization_id' });
      if (e) throw e;
      setNotice('Assinatura salva.'); setPlanName(''); setPlanAmount(''); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar a assinatura.'); }
    finally { setSaving(false); }
  };

  const savePayment = async () => {
    if (!paymentOrg || !paymentAmount || Number(paymentAmount) <= 0) { setError('Selecione uma empresa e informe um valor válido.'); return; }
    setSaving(true); setError('');
    try {
      const subscription = subscriptions.find((s) => s.organization_id === paymentOrg);
      const user = await getSupabaseClient().auth.getUser();
      const { error: e } = await getSupabaseClient().from('platform_payment_records').insert({ organization_id: paymentOrg, subscription_id: subscription?.id ?? null, amount: Number(paymentAmount), due_date: paymentDue || null, reference: paymentReference || null, recorded_by: user.data.user?.id, payment_method: 'manual', status: 'pending' });
      if (e) throw e;
      setNotice('Cobrança registrada.'); setPaymentAmount(''); setPaymentDue(''); setPaymentReference(''); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível registrar a cobrança.'); }
    finally { setSaving(false); }
  };

  const markPaymentPaid = async (payment: Row) => {
    setSaving(true); setError('');
    try {
      const { error: e } = await getSupabaseClient().from('platform_payment_records').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', payment.id);
      if (e) throw e;
      setNotice('Pagamento marcado como recebido.'); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar o pagamento.'); }
    finally { setSaving(false); }
  };

  const header = <header className="relative overflow-hidden rounded-3xl border border-line bg-surface p-5 sm:p-7 shadow-sm">
    <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full bg-brand/10 blur-3xl"/>
    <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
      <div><div className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.18em] text-brand"><ShieldCheck className="h-3.5 w-3.5"/> {page.eyebrow}</div><h1 className="text-3xl sm:text-[38px] font-semibold tracking-tight text-ink">{page.title}</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">{page.description}</p></div>
      <div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-subtle px-3 py-2 text-xs font-medium text-ink-muted"><span className="h-2 w-2 rounded-full bg-emerald-500"/>{overview.organizations.length} empresas no ambiente</span><button onClick={() => void refresh()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-surface transition hover:opacity-90 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}/> Atualizar</button></div>
    </div>
  </header>;

  const companyCards = (rows: Row[]) => rows.map((org) => {
    const members = overview.memberships.filter((m) => String(m.organization_id) === String(org.id));
    const projects = overview.projects.filter((p) => String(p.organization_id) === String(org.id));
    const sub = subscriptions.find((s) => s.organization_id === org.id);
    const selectCompany = () => {
      setSelectedOrg(org);
      setCompanyForm({ name: org.name ?? '', cnpj: org.cnpj ?? '', email: org.email ?? '', phone: org.phone ?? '', city: org.city ?? '', state: org.state ?? '', technical_responsible: org.technical_responsible ?? '' });
      setEditingCompany(false);
      onNavigate('platformCompanies');
    };
    return <article key={org.id} className="group rounded-2xl border border-line bg-surface p-4 text-left shadow-sm transition hover:border-brand/40 hover:shadow-md">
      <div className="flex items-start justify-between gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand/10 text-sm font-bold text-brand">{initials(org.name)}</div><Badge value={org.platform_status ?? 'active'}/></div>
      <h3 className="mt-4 truncate text-base font-semibold text-ink">{org.name}</h3><p className="mt-1 truncate text-xs text-ink-muted">{[org.city,org.state].filter(Boolean).join(' · ') || 'Localização não informada'}</p>
      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3"><div><p className="text-lg font-semibold tabular-nums text-ink">{members.length}</p><p className="text-[10px] text-ink-muted">Usuários</p></div><div><p className="text-lg font-semibold tabular-nums text-ink">{projects.length}</p><p className="text-[10px] text-ink-muted">Projetos</p></div><div><p className="text-sm font-semibold text-ink">{sub ? money(sub.amount) : '—'}</p><p className="text-[10px] text-ink-muted">Mensalidade</p></div></div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <button type="button" onClick={selectCompany} className="text-xs font-semibold text-ink-muted hover:text-ink">Gerenciar empresa</button>
        <button type="button" onClick={() => void onEnterSupport(org)} className="inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white transition hover:opacity-90">Acessar painel da empresa <ChevronRight className="h-4 w-4"/></button>
      </div>
    </article>;
  });

  const content = () => {
    if (section === 'platformCompanies') return <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric title="Total de empresas" value={overview.organizations.length} detail="Organizações cadastradas" icon={Building2}/><Metric title="Ativas" value={activeCompanies} detail="Com acesso liberado" icon={CheckCircle2} tone="green"/><Metric title="Suspensas" value={suspendedCompanies} detail="Acesso bloqueado" icon={Shield} tone="rose"/><Metric title="Onboarding pendente" value={overview.organizations.filter((o) => !o.onboarding_completed).length} detail="Cadastro incompleto" icon={Clock3} tone="amber"/></div>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><SectionTitle title="Portfólio de empresas" subtitle="Abra uma empresa para visualizar seus dados e administrar o acesso."/><SearchBox value={query} onChange={setQuery} placeholder="Buscar empresa, cidade ou CNPJ..."/></div>
      {filtered(overview.organizations).length ? <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{companyCards(filtered(overview.organizations))}</div> : <Empty title="Nenhuma empresa cadastrada" detail="Quando uma empresa for criada pelo fluxo de convite, ela aparecerá aqui." icon={Building2}/>}
      {selectedOrg && <div className="rounded-2xl border border-brand/30 bg-surface p-5 shadow-lg"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-widest text-brand">Ficha da empresa</p><h3 className="mt-1 text-xl font-semibold text-ink">{selectedOrg.name}</h3><p className="mt-1 text-xs text-ink-muted">{selectedOrg.cnpj || 'CNPJ não informado'} · {selectedOrg.email || 'E-mail não informado'}</p></div><button onClick={() => setSelectedOrg(null)} className="rounded-lg p-2 text-ink-muted hover:bg-surface-hover"><X className="h-4 w-4"/></button></div><div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><div className="rounded-xl bg-surface-subtle p-3"><p className="text-xs text-ink-muted">Responsável técnico</p><p className="mt-1 text-sm font-semibold text-ink">{selectedOrg.technical_responsible || 'Não informado'}</p></div><div className="rounded-xl bg-surface-subtle p-3"><p className="text-xs text-ink-muted">Telefone</p><p className="mt-1 text-sm font-semibold text-ink">{selectedOrg.phone || 'Não informado'}</p></div><div className="rounded-xl bg-surface-subtle p-3"><p className="text-xs text-ink-muted">Criada em</p><p className="mt-1 text-sm font-semibold text-ink">{date(selectedOrg.created_at)}</p></div><div className="rounded-xl bg-surface-subtle p-3"><p className="text-xs text-ink-muted">Onboarding</p><p className="mt-1 text-sm font-semibold text-ink">{selectedOrg.onboarding_completed ? 'Concluído' : `Etapa ${selectedOrg.onboarding_step ?? 1}`}</p></div></div>{editingCompany && <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[
  ['name','Nome da empresa'],['cnpj','CNPJ'],['email','E-mail'],['phone','Telefone'],['city','Cidade'],['state','UF'],['technical_responsible','Responsável técnico']
].map(([key,caption]) => <label key={key} className="text-xs font-medium text-ink-muted">{caption}<input value={companyForm[key] ?? ''} onChange={(e) => setCompanyForm((prev) => ({ ...prev, [key]: e.target.value }))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label>)}<div className="sm:col-span-2 xl:col-span-3 flex justify-end gap-2"><button onClick={() => setEditingCompany(false)} className="rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink">Cancelar</button><button disabled={saving} onClick={() => void saveCompany()} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">Salvar cadastro</button></div></div>}
      <div className="mt-5 grid gap-4 xl:grid-cols-3">
        <section className="rounded-xl border border-line bg-surface-subtle p-4"><div className="mb-3 flex items-center justify-between gap-2"><h4 className="text-sm font-semibold text-ink">Projetos empresariais</h4><button onClick={() => onNavigate('platformProjects')} className="text-xs font-semibold text-brand">Ver todos</button></div>{overview.projects.filter((p) => p.organization_id === selectedOrg.id).slice(0,4).map((p) => <div key={p.id} className="border-t border-line py-2"><p className="text-xs font-semibold text-ink">{p.name}</p><p className="mt-0.5 text-[10px] text-ink-muted">{label(p.status)}</p></div>)}{!overview.projects.some((p) => p.organization_id === selectedOrg.id) && <p className="py-3 text-xs text-ink-muted">Nenhum projeto empresarial.</p>}</section>
        <section className="rounded-xl border border-line bg-surface-subtle p-4"><div className="mb-3 flex items-center justify-between gap-2"><h4 className="text-sm font-semibold text-ink">Clientes</h4><button onClick={() => onNavigate('platformClients')} className="text-xs font-semibold text-brand">Ver todos</button></div>{overview.clients.filter((client) => client.organization_id === selectedOrg.id).slice(0,4).map((client) => <div key={client.id} className="border-t border-line py-2"><p className="text-xs font-semibold text-ink">{client.name}</p><p className="mt-0.5 text-[10px] text-ink-muted">{client.email || client.phone || 'Contato não informado'}</p></div>)}{!overview.clients.some((client) => client.organization_id === selectedOrg.id) && <p className="py-3 text-xs text-ink-muted">Nenhum cliente cadastrado.</p>}</section>
        <section className="rounded-xl border border-line bg-surface-subtle p-4"><div className="mb-3 flex items-center justify-between gap-2"><h4 className="text-sm font-semibold text-ink">Trabalhos técnicos</h4><button onClick={() => onNavigate('platformJobs')} className="text-xs font-semibold text-brand">Ver todos</button></div>{overview.jobs.filter((job) => job.organization_id === selectedOrg.id).slice(0,4).map((job) => <div key={job.id} className="border-t border-line py-2"><p className="text-xs font-semibold text-ink">{job.code ? `${job.code} · ` : ''}{job.title}</p><p className="mt-0.5 text-[10px] text-ink-muted">{label(job.status)}</p></div>)}{!overview.jobs.some((job) => job.organization_id === selectedOrg.id) && <p className="py-3 text-xs text-ink-muted">Nenhum trabalho técnico.</p>}</section>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><div className="text-xs text-ink-muted">{overview.memberships.filter((m) => m.organization_id === selectedOrg.id).length} usuários · {overview.projects.filter((p) => p.organization_id === selectedOrg.id).length} projetos · {overview.jobs.filter((j) => j.organization_id === selectedOrg.id).length} trabalhos técnicos</div><div className="flex items-center gap-2"><button disabled={saving} onClick={() => setEditingCompany((v) => !v)} className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink">{editingCompany ? 'Fechar edição' : 'Editar cadastro'}</button><button disabled={saving} onClick={() => void updateOrgStatus(selectedOrg)} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${selectedOrg.platform_status === 'suspended' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>{selectedOrg.platform_status === 'suspended' ? 'Reativar empresa' : 'Suspender empresa'}</button></div></div></div>}
    </div>;

    if (section === 'platformJobs') return <div className="space-y-5"><div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric title="Trabalhos" value={overview.jobs.length} detail="Portfólio técnico" icon={FileText}/><Metric title="Em andamento" value={overview.jobs.filter((j) => !['concluido','cancelado'].includes(String(j.status))).length} detail="Operações abertas" icon={Activity} tone="blue"/><Metric title="Concluídos" value={overview.jobs.filter((j) => j.status === 'concluido').length} detail="Operações finalizadas" icon={CheckCircle2} tone="green"/><Metric title="Empresas atendidas" value={new Set(overview.jobs.map((j) => j.organization_id)).size} detail="Com trabalhos técnicos" icon={Building2} tone="violet"/></div><SectionTitle title="Produção técnica" subtitle="Trabalhos agrupados por empresa." action={<SearchBox value={query} onChange={setQuery}/>}/>{filtered(overview.jobs).length ? <div className="grid gap-3 lg:grid-cols-2">{filtered(overview.jobs).map((j) => <article key={j.id} className="flex items-start gap-4 rounded-2xl border border-line bg-surface p-4"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600"><FileText className="h-5 w-5"/></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="truncate text-sm font-semibold text-ink">{j.code ? `${j.code} · ` : ''}{j.title}</h3><Badge value={j.status}/></div><p className="mt-1 text-xs text-ink-muted">{orgNames.get(String(j.organization_id)) ?? 'Empresa não identificada'} · {label(j.modality)}</p><p className="mt-2 text-[11px] text-ink-muted">Criado em {date(j.created_at)}</p></div></article>)}</div> : <Empty title="Nenhum trabalho técnico" detail="Ainda não existem operações técnicas para exibir." icon={FileText}/>}</div>;

    if (section === 'platformUsers') return <div className="space-y-5"><div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric title="Contas" value={overview.users.length} detail="Usuários cadastrados" icon={Users}/><Metric title="Ativos" value={overview.users.filter((u) => u.status === 'ativo').length} detail="Com conta habilitada" icon={CheckCircle2} tone="green"/><Metric title="Suspensos" value={overview.users.filter((u) => u.status === 'suspenso').length} detail="Acesso bloqueado" icon={Shield} tone="rose"/><Metric title="Super Admins" value={overview.users.filter((u) => u.is_superadmin).length} detail="Acesso global" icon={ShieldCheck} tone="violet"/></div><SectionTitle title="Diretório de usuários" subtitle="Contas e vínculos em todas as organizações." action={<SearchBox value={query} onChange={setQuery} placeholder="Buscar nome ou e-mail..."/>}/>{filtered(overview.users).length ? <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{filtered(overview.users).map((u) => { const orgs = overview.memberships.filter((m) => String(m.user_id) === String(u.id)); return <article key={u.id} className="rounded-2xl border border-line bg-surface p-4 shadow-sm"><div className="flex items-start gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand/10 text-sm font-bold text-brand">{initials(u.display_name)}</div><div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-ink">{u.display_name}</h3><p className="truncate text-xs text-ink-muted">{u.email}</p></div><Badge value={u.status}/></div><div className="mt-4 flex flex-wrap gap-1.5">{u.is_superadmin && <Badge value="Super Admin"/>}{orgs.length ? orgs.map((m) => <div key={m.organization_id} className="flex items-center gap-2 rounded-lg bg-surface-subtle px-2 py-1.5"><span className="max-w-[140px] truncate text-[10px] text-ink-muted">{m.organization_name}</span><select value={m.role} disabled={saving} onChange={(e) => void updateMembershipRole(m,e.target.value)} className="max-w-[115px] rounded-md border border-line bg-surface px-1.5 py-1 text-[10px] text-ink"><option value="owner">Proprietário</option><option value="admin">Administrador</option><option value="gestor">Gestor</option><option value="profissional">Profissional</option><option value="avaliador">Avaliador</option><option value="perito">Perito</option><option value="revisor">Revisor</option><option value="colaborador">Colaborador</option><option value="consulta">Consulta</option></select></div>) : !u.is_superadmin && <span className="text-xs text-ink-muted">Sem vínculo empresarial</span>}</div><div className="mt-4 flex items-center justify-between border-t border-line pt-3"><span className="text-[11px] text-ink-muted">Desde {date(u.created_at)}</span><button disabled={saving || u.is_superadmin} onClick={() => void updateUserStatus(u)} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-hover disabled:opacity-40">{u.status === 'suspenso' ? 'Reativar acesso' : 'Suspender acesso'}</button></div></article>; })}</div> : <Empty title="Nenhum usuário encontrado" detail="As contas registradas aparecerão neste diretório." icon={Users}/>}</div>;

    if (section === 'platformAgents') return <div className="space-y-5"><div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric title="Agentes" value={overview.agents.length} detail="Em todas as empresas" icon={Bot} tone="violet"/><Metric title="Disponíveis" value={overview.agents.filter((a) => ['available','active'].includes(a.status)).length} detail="Prontos para execução" icon={CheckCircle2} tone="green"/><Metric title="Tarefas concluídas" value={overview.agents.reduce((s,a) => s + Number(a.tasks_completed ?? 0),0).toLocaleString('pt-BR')} detail="Total acumulado" icon={Activity}/><Metric title="Falhas registradas" value={overview.agents.reduce((s,a) => s + Number(a.tasks_failed ?? 0),0).toLocaleString('pt-BR')} detail="Total acumulado" icon={AlertCircle} tone="amber"/></div><SectionTitle title="Força de trabalho de IA" subtitle="Disponibilidade, especialidade e produtividade por agente." action={<SearchBox value={query} onChange={setQuery} placeholder="Buscar agente ou departamento..."/>}/>{filtered(overview.agents).length ? <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">{filtered(overview.agents).map((a) => <article key={a.id} className="rounded-2xl border border-line bg-surface p-4 shadow-sm"><div className="flex items-center gap-3"><div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl bg-surface-subtle">{a.avatar_url ? <img src={a.avatar_url} alt="" className="h-full w-full object-cover"/> : <div className="flex h-full w-full items-center justify-center text-brand"><Bot className="h-6 w-6"/></div>}</div><div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-ink">{a.name}</h3><p className="truncate text-xs text-ink-muted">{a.role_title || a.department_id}</p></div><Badge value={a.status}/></div><p className="mt-3 line-clamp-2 min-h-8 text-xs leading-relaxed text-ink-muted">{a.short_bio || a.mission || 'Agente sem descrição.'}</p><div className="mt-4 grid grid-cols-2 gap-2"><div className="rounded-xl bg-surface-subtle p-2.5"><p className="text-lg font-semibold tabular-nums text-ink">{Number(a.tasks_completed ?? 0).toLocaleString('pt-BR')}</p><p className="text-[10px] text-ink-muted">Concluídas</p></div><div className="rounded-xl bg-surface-subtle p-2.5"><p className="text-lg font-semibold tabular-nums text-ink">{Number(a.tasks_failed ?? 0).toLocaleString('pt-BR')}</p><p className="text-[10px] text-ink-muted">Falhas</p></div></div><div className="mt-3 flex items-center justify-between border-t border-line pt-3"><span className="text-[11px] text-ink-muted">{orgNames.get(String(a.organization_id)) ?? 'Global'}</span><button disabled={saving} onClick={() => void updateAgentStatus(a)} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-hover">{['disabled','suspended'].includes(a.status) ? 'Ativar' : 'Desativar'}</button></div></article>)}</div> : <Empty title="Nenhum agente encontrado" detail="Os agentes cadastrados nas organizações serão exibidos aqui." icon={Bot}/>}</div>;

    if (section === 'platformInvitations') return <div className="space-y-5"><div className="grid grid-cols-2 gap-3 xl:grid-cols-3"><Metric title="Convites emitidos" value={invitations.length} detail="Primeiro administrador" icon={Mail}/><Metric title="Pendentes" value={invitations.filter((i) => i.status === 'pending').length} detail="Aguardando utilização" icon={Clock3} tone="amber"/><Metric title="Aceitos" value={invitations.filter((i) => i.status === 'accepted').length} detail="Empresas inicializadas" icon={CheckCircle2} tone="green"/></div><div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_1.4fr]"><section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><div className="mb-4 flex items-center gap-2"><div className="rounded-xl bg-brand/10 p-2 text-brand"><Plus className="h-4 w-4"/></div><div><h3 className="text-sm font-semibold text-ink">Novo convite empresarial</h3><p className="text-xs text-ink-muted">Convite individual para o primeiro administrador.</p></div></div><label className="mb-1.5 block text-xs font-medium text-ink-muted">E-mail do administrador</label><input value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} type="email" placeholder="nome@empresa.com.br" className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-brand"/><label className="mb-1.5 mt-4 block text-xs font-medium text-ink-muted">Validade</label><select value={inviteExpiry} onChange={(e) => setInviteExpiry(e.target.value)} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"><option value="3">3 dias</option><option value="7">7 dias</option><option value="14">14 dias</option><option value="30">30 dias</option><option value="never">Nunca expirar</option></select><button disabled={saving} onClick={() => void createInvitation()} className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50"><Mail className="h-4 w-4"/> Gerar convite</button>{inviteUrl && <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3"><p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Link gerado</p><p className="mt-1 break-all text-[11px] text-ink-muted">{inviteUrl}</p><button onClick={() => void copyGlobalInvitationLink()} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-brand"><Check className="h-3.5 w-3.5"/> Copiar link</button></div>}<p className="mt-4 text-[11px] leading-relaxed text-ink-muted">O convite fica vinculado ao e-mail informado e é armazenado como hash. A conclusão do aceite deve ocorrer pelo onboarding de primeiro administrador.</p></section><section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Convites recentes" subtitle="Acompanhe validade, utilização e revogação."/><div className="space-y-2">{invitations.length ? filtered(invitations).map((i) => <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{i.email}</p><p className="mt-1 text-[11px] text-ink-muted">Criado {date(i.created_at)} · {i.expires_at ? `Expira ${date(i.expires_at)}` : 'Nunca expira'}</p></div><div className="flex items-center gap-2"><Badge value={i.status}/>{i.status === 'pending' && <button disabled={saving} onClick={() => void revokeInvitation(i)} className="rounded-lg p-2 text-rose-600 hover:bg-rose-500/10" title="Revogar convite"><X className="h-4 w-4"/></button>}</div></div>) : <Empty title="Nenhum convite ainda" detail="Os convites gerados aparecerão nesta área." icon={Mail}/>}</div></section></div></div>;

    if (section === 'platformBilling') return <div className="space-y-5"><div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric title="Assinaturas ativas" value={activeSubs} detail="Ativas ou em teste" icon={CreditCard} tone="green"/><Metric title="Recebido" value={money(paidTotal)} detail="Pagamentos confirmados" icon={Wallet} tone="green"/><Metric title="A receber" value={money(pendingTotal)} detail="Cobranças pendentes ou vencidas" icon={CircleDollarSign} tone="amber"/><Metric title="Empresas com plano" value={subscriptions.length} detail="Contratos cadastrados" icon={Building2}/></div><div className="grid gap-4 xl:grid-cols-2"><section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Configurar assinatura" subtitle="Defina plano, valor e periodicidade da empresa."/><div className="grid gap-3 sm:grid-cols-2"><div className="sm:col-span-2"><label className="mb-1 block text-xs font-medium text-ink-muted">Empresa</label><select value={billingOrg} onChange={(e) => setBillingOrg(e.target.value)} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"><option value="">Selecione uma empresa</option>{overview.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div><div><label className="mb-1 block text-xs font-medium text-ink-muted">Plano</label><input value={planName} onChange={(e) => setPlanName(e.target.value)} placeholder="Ex.: Profissional" className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></div><div><label className="mb-1 block text-xs font-medium text-ink-muted">Valor (R$)</label><input value={planAmount} onChange={(e) => setPlanAmount(e.target.value)} type="number" min="0" step="0.01" placeholder="0,00" className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></div><div><label className="mb-1 block text-xs font-medium text-ink-muted">Ciclo</label><select value={planCycle} onChange={(e) => setPlanCycle(e.target.value)} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"><option value="monthly">Mensal</option><option value="quarterly">Trimestral</option><option value="semiannual">Semestral</option><option value="annual">Anual</option><option value="custom">Personalizado</option></select></div><div><label className="mb-1 block text-xs font-medium text-ink-muted">Situação</label><select value={planStatus} onChange={(e) => setPlanStatus(e.target.value)} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"><option value="trial">Teste</option><option value="active">Ativa</option><option value="past_due">Em atraso</option><option value="suspended">Suspensa</option><option value="canceled">Cancelada</option></select></div></div><button disabled={saving} onClick={() => void saveSubscription()} className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50"><Check className="h-4 w-4"/> Salvar assinatura</button></section><section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Registrar cobrança" subtitle="Controle financeiro manual, sem gateway de pagamento."/><div className="grid gap-3 sm:grid-cols-2"><div className="sm:col-span-2"><label className="mb-1 block text-xs font-medium text-ink-muted">Empresa</label><select value={paymentOrg} onChange={(e) => setPaymentOrg(e.target.value)} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"><option value="">Selecione uma empresa</option>{overview.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div><div><label className="mb-1 block text-xs font-medium text-ink-muted">Valor (R$)</label><input value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} type="number" min="0.01" step="0.01" placeholder="0,00" className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></div><div><label className="mb-1 block text-xs font-medium text-ink-muted">Vencimento</label><input value={paymentDue} onChange={(e) => setPaymentDue(e.target.value)} type="date" className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></div><div className="sm:col-span-2"><label className="mb-1 block text-xs font-medium text-ink-muted">Referência</label><input value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="Competência, nota ou observação" className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></div></div><button disabled={saving} onClick={() => void savePayment()} className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface-subtle px-4 text-sm font-semibold text-ink disabled:opacity-50"><Plus className="h-4 w-4"/> Registrar cobrança</button></section></div><section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Assinaturas por empresa" subtitle="Plano contratado, situação e próximo vencimento."/><div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{subscriptions.length ? subscriptions.map((s) => <div key={s.id} className="rounded-xl border border-line p-4"><div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold text-ink">{orgNames.get(String(s.organization_id)) ?? 'Empresa'}</p><p className="mt-1 text-xs text-ink-muted">{s.plan_name} · {label(s.billing_cycle)}</p></div><Badge value={s.status}/></div><p className="mt-4 text-2xl font-semibold tabular-nums text-ink">{money(s.amount)}</p><p className="mt-1 text-[11px] text-ink-muted">Próximo vencimento: {date(s.next_due_at)}</p></div>) : <div className="md:col-span-2 2xl:col-span-3"><Empty title="Nenhuma assinatura cadastrada" detail="Cadastre um plano para começar a acompanhar a carteira." icon={CreditCard}/></div>}</div></section><section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Histórico de cobranças" subtitle="Registros manuais de recebimentos e valores em aberto."/><div className="space-y-2">{payments.length ? payments.map((p) => <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"><div><p className="text-sm font-semibold text-ink">{orgNames.get(String(p.organization_id)) ?? 'Empresa'} · {money(p.amount)}</p><p className="mt-1 text-[11px] text-ink-muted">{p.reference || 'Cobrança'} · Vencimento {date(p.due_date)} · {p.paid_at ? `Pago ${date(p.paid_at)}` : 'Sem baixa'}</p></div><div className="flex items-center gap-2"><Badge value={p.status}/>{p.status !== 'paid' && p.status !== 'canceled' && <button disabled={saving} onClick={() => void markPaymentPaid(p)} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">Marcar recebido</button>}</div></div>) : <Empty title="Nenhuma cobrança registrada" detail="Os lançamentos financeiros aparecerão aqui." icon={Wallet}/>}</div></section></div>;

    if (section === 'platformRecords') return <div className="grid gap-4 md:grid-cols-2">{[{title:'Imóveis',rows:overview.properties,icon:Building2,detail:(r:Row)=>[r.city,r.state].filter(Boolean).join(' / ')},{title:'Laudos',rows:overview.reports,icon:FileText,detail:(r:Row)=>label(r.status)},{title:'Documentos',rows:overview.documents,icon:FileText,detail:(r:Row)=>r.category || 'Sem categoria'}].map((group) => <section key={group.title} className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title={group.title} subtitle={`${group.rows.length} registros em todas as empresas`}/>{filtered(group.rows).length ? <div className="space-y-2">{filtered(group.rows).slice(0,12).map((r) => <div key={r.id} className="flex items-center gap-3 rounded-xl bg-surface-subtle p-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand"><group.icon className="h-4 w-4"/></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{r.title || r.name}</p><p className="truncate text-[11px] text-ink-muted">{orgNames.get(String(r.organization_id)) ?? 'Empresa'} · {group.detail(r)}</p></div></div>)}</div> : <Empty title={`Nenhum registro de ${group.title.toLowerCase()}`} detail="Os registros aparecerão aqui conforme as empresas utilizarem a plataforma." icon={group.icon}/>}</section>)}</div>;

    if (section === 'platformAudit') {
      const events = [...overview.platformActivity, ...overview.recentActivity].sort((a,b) => new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime());
      return <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Linha do tempo global" subtitle="Eventos administrativos e operacionais mais recentes." action={<SearchBox value={query} onChange={setQuery}/>}/>{filtered(events).length ? <div className="space-y-3">{filtered(events).map((e,i) => <div key={e.id || i} className="flex gap-3"><div className="flex flex-col items-center"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 text-brand"><Activity className="h-4 w-4"/></div>{i < events.length-1 && <div className="mt-1 h-full w-px bg-line"/>}</div><div className="min-w-0 flex-1 pb-3"><p className="text-sm font-medium text-ink">{e.summary || e.action || 'Atividade registrada'}</p><p className="mt-1 text-xs text-ink-muted">{orgNames.get(String(e.organization_id)) || (e.target_type ? 'Plataforma' : 'Empresa não identificada')} · {e.actor_email || e.actor_uid || 'Sistema'}</p><p className="mt-1 text-[10px] text-ink-muted">{dateTime(e.created_at)}</p></div></div>)}</div> : <Empty title="Nenhuma atividade registrada" detail="As ações administrativas e empresariais serão reunidas nesta linha do tempo." icon={Activity}/>}</section>;
    }

    return <div className="space-y-5">
      <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
        <Metric title="Empresas" value={overview.organizations.length} detail={`${activeCompanies} ativas · ${suspendedCompanies} suspensas`} icon={Building2} tone="blue"/>
        <Metric title="Projetos empresariais" value={overview.projects.length} detail={`${overview.projects.filter((p) => p.status === 'active').length} ativos`} icon={FolderKanban} tone="violet"/>
        <Metric title="Clientes" value={overview.clients.length} detail="Cadastros globais" icon={Users} tone="green"/>
        <Metric title="Trabalhos técnicos" value={overview.jobs.length} detail="Operações cadastradas" icon={BriefcaseBusiness} tone="blue"/>
        <Metric title="Imóveis" value={overview.properties.length} detail="Cadastros imobiliários" icon={Building2} tone="amber"/>
        <Metric title="Usuários" value={overview.users.length} detail={`${overview.users.filter((u) => u.status === 'ativo').length} contas ativas`} icon={Users} tone="green"/>
        <Metric title="Agentes IA" value={overview.agents.length} detail={`${overview.agents.filter((a) => ['available','active'].includes(a.status)).length} disponíveis`} icon={Bot} tone="violet"/>
        <Metric title="Documentos" value={overview.documents.length} detail="Acervo documental" icon={FileText} tone="amber"/>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Visão do negócio" subtitle="Indicadores operacionais e financeiros consolidados."/><div className="grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-emerald-500/5 p-4"><div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400"><ArrowUpRight className="h-4 w-4"/> Recebido</div><p className="mt-3 text-xl font-semibold tabular-nums text-ink">{money(paidTotal)}</p><p className="mt-1 text-[10px] text-ink-muted">Pagamentos confirmados</p></div><div className="rounded-xl bg-amber-500/5 p-4"><div className="flex items-center gap-2 text-xs font-medium text-amber-700 dark:text-amber-400"><ArrowDownRight className="h-4 w-4"/> Em aberto</div><p className="mt-3 text-xl font-semibold tabular-nums text-ink">{money(pendingTotal)}</p><p className="mt-1 text-[10px] text-ink-muted">Pendente ou vencido</p></div><div className="rounded-xl bg-violet-500/5 p-4"><div className="flex items-center gap-2 text-xs font-medium text-violet-700 dark:text-violet-400"><CreditCard className="h-4 w-4"/> Assinaturas</div><p className="mt-3 text-xl font-semibold tabular-nums text-ink">{activeSubs}</p><p className="mt-1 text-[10px] text-ink-muted">Ativas ou em teste</p></div></div><div className="mt-5"><div className="mb-2 flex items-center justify-between text-xs"><span className="font-medium text-ink">Saúde da carteira</span><span className="text-ink-muted">{overview.organizations.length ? Math.round(activeCompanies/overview.organizations.length*100) : 0}% ativas</span></div><div className="h-2 overflow-hidden rounded-full bg-surface-subtle"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{width:`${overview.organizations.length ? activeCompanies/overview.organizations.length*100 : 0}%`}}/></div><div className="mt-2 flex flex-wrap gap-4 text-[11px] text-ink-muted"><span>{activeCompanies} ativas</span><span>{suspendedCompanies} suspensas</span><span>{overview.organizations.filter((o) => !o.onboarding_completed).length} com onboarding pendente</span></div></div></section>
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Acesso rápido" subtitle="Áreas de gestão da plataforma."/><div className="grid grid-cols-2 gap-2">{PLATFORM_NAV_ITEMS.map((item) => <button key={item.key} onClick={() => onNavigate(item.key)} className={`flex min-w-0 items-center gap-2 rounded-xl border border-line p-2.5 text-left transition hover:border-brand/40 hover:bg-surface-hover ${item.key === 'platformChat' ? 'border-brand/40 bg-brand/5' : ''}`}><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand"><item.icon className="h-4 w-4"/></div><span className="min-w-0 truncate text-xs font-semibold text-ink">{item.label}</span><ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-ink-muted"/></button>)}</div></section>
      </div>
      <div className="grid gap-4 xl:grid-cols-2"><section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Empresas" subtitle="Visão rápida do portfólio." action={<span className="text-xs text-ink-muted">{overview.organizations.length} total</span>}/>{overview.organizations.length ? <div className="grid gap-3 sm:grid-cols-2">{companyCards(overview.organizations.slice(0,4))}</div> : <Empty title="Sua carteira começa aqui" detail="Empresas aprovadas e cadastradas pelo convite aparecerão neste painel." icon={Building2}/>}</section><section className="rounded-2xl border border-line bg-surface p-5 shadow-sm"><SectionTitle title="Atividade recente" subtitle="Últimas movimentações registradas."/><div className="space-y-3">{overview.platformActivity.slice(0,6).map((e,i) => <div key={e.id || i} className="flex gap-3"><div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink-muted"><Activity className="h-4 w-4"/></div><div className="min-w-0"><p className="text-xs font-medium text-ink">{e.summary || e.action}</p><p className="mt-1 text-[10px] text-ink-muted">{dateTime(e.created_at)}</p></div></div>)}{!overview.platformActivity.length && <Empty title="Sem eventos de plataforma" detail="As ações administrativas aparecerão aqui." icon={Activity}/>}</div></section></div>
    </div>;
  };

  if (section === 'platformExecutions') {
    return <div className="mx-auto w-full max-w-[1600px]"><PlatformAgentOperationsView currentUserName={currentUserName}/></div>;
  }
  if (section === 'platformProjects') {
    return <div className="mx-auto w-full max-w-[1600px]"><PlatformProjectsView organizations={overview.organizations} onRefresh={refresh}/></div>;
  }
  if (section === 'platformClients') {
    return <div className="mx-auto w-full max-w-[1600px]"><PlatformClientsView organizations={overview.organizations} initialClients={overview.clients} onRefresh={refresh}/></div>;
  }

  return <div className="mx-auto w-full max-w-[1600px] space-y-6">
    {header}
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-700 dark:text-rose-300"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/>{error}</div>}
    {notice && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-emerald-700 dark:text-emerald-300"><span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4"/>{notice}</span><button onClick={() => setNotice('')}><X className="h-4 w-4"/></button></div>}
    {section !== 'platformOverview' && <SearchBox value={query} onChange={setQuery}/>}
    {loading && !overview.users.length && !overview.organizations.length ? <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">{Array.from({length:8}).map((_,i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-surface-subtle"/> )}</div> : content()}
    <p className="text-[10px] text-ink-muted">Visão administrativa global · dados reais do Supabase · financeiro com registro manual, sem cobrança automática.</p>
  </div>;
}
