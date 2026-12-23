import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Building2, CalendarDays, CheckCircle2, FileText, FolderKanban, Home, Plus, Search, Users, BriefcaseBusiness, Images, RefreshCw } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';

type Row = Record<string, any>;
type Props = { organizations: Row[]; onRefresh?: () => Promise<void> };
const STATUS: Record<string, string> = { planning: 'Planejamento', active: 'Ativo', on_hold: 'Em espera', completed: 'Concluído', cancelled: 'Cancelado', archived: 'Arquivado' };
const date = (v: unknown) => v ? new Date(String(v)).toLocaleDateString('pt-BR') : '—';

export function PlatformProjectsView({ organizations, onRefresh }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Row | null>(null);
  const [details, setDetails] = useState<{jobs:Row[];properties:Row[];documents:Row[];evidence:Row[];reports:Row[];clients:Row[]}>({jobs:[],properties:[],documents:[],evidence:[],reports:[],clients:[]});
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ organization_id: '', name: '', code: '', description: '', status: 'planning', start_date: '', target_date: '' });
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    const { data, error: e } = await getSupabaseClient().from('business_projects').select('*, organizations(name)').order('updated_at', { ascending: false });
    if (e) setError(e.message);
    setRows(data ?? []);
    setLoading(false);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const openProject = async (project: Row) => {
    setSelected(project);
    const db = getSupabaseClient();
    const [jobs, properties, documents, evidence, reports, clients] = await Promise.all([
      db.from('jobs').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('properties').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('documents').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('property_evidence').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('reports').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('business_project_clients').select('client_id, clients(*)').eq('project_id', project.id),
    ]);
    const failed = [jobs,properties,documents,evidence,reports,clients].find((r) => r.error);
    if (failed?.error) setError(failed.error.message);
    setDetails({ jobs:jobs.data ?? [], properties:properties.data ?? [], documents:documents.data ?? [], evidence:evidence.data ?? [], reports:reports.data ?? [], clients:(clients.data ?? []).map((r:any)=>r.clients).filter(Boolean) });
  };

  const createProject = async () => {
    if (!form.organization_id || form.name.trim().length < 2) { setError('Selecione a empresa e informe um nome de projeto válido.'); return; }
    setSaving(true); setError('');
    try {
      const auth = await getSupabaseClient().auth.getUser();
      const { error: e } = await getSupabaseClient().from('business_projects').insert({
        ...form, name: form.name.trim(), code: form.code.trim() || null,
        description: form.description.trim() || null,
        start_date: form.start_date || null, target_date: form.target_date || null,
        created_by: auth.data.user?.id,
      });
      if (e) throw e;
      setForm({ organization_id:'', name:'', code:'', description:'', status:'planning', start_date:'', target_date:'' });
      setFormOpen(false); await refresh(); await onRefresh?.();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível criar o projeto.'); }
    finally { setSaving(false); }
  };

  const updateProject = async (patch: Row) => {
    if (!selected) return;
    setSaving(true); setError('');
    try {
      const { error: e } = await getSupabaseClient().from('business_projects').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', selected.id);
      if (e) throw e;
      const next = { ...selected, ...patch }; setSelected(next);
      await refresh(); await onRefresh?.();
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível atualizar o projeto.'); }
    finally { setSaving(false); }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-BR');
    return q ? rows.filter((r) => [r.name,r.code,r.description,r.organizations?.name,STATUS[r.status]].some((v) => String(v ?? '').toLocaleLowerCase('pt-BR').includes(q))) : rows;
  }, [rows, query]);

  if (selected) return <div className="space-y-5">
    <button onClick={() => setSelected(null)} className="inline-flex items-center gap-2 text-sm font-semibold text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4"/> Todos os projetos</button>
    <section className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-[.16em] text-brand">Projeto empresarial</p><h1 className="mt-2 text-2xl font-semibold text-ink">{selected.name}</h1><p className="mt-1 text-sm text-ink-muted">{selected.organizations?.name ?? organizations.find(o=>o.id===selected.organization_id)?.name ?? 'Empresa'}{selected.code ? ' · '+selected.code : ''}</p></div>
        <select value={selected.status} disabled={saving} onChange={(e)=>void updateProject({status:e.target.value})} className="h-10 rounded-xl border border-line bg-surface px-3 text-sm text-ink">{Object.entries(STATUS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
      </div>
      <p className="mt-5 max-w-3xl whitespace-pre-wrap text-sm leading-6 text-ink-secondary">{selected.description || 'Este projeto ainda não possui uma descrição.'}</p>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['Trabalhos técnicos',details.jobs.length,BriefcaseBusiness],['Imóveis',details.properties.length,Home],['Documentos',details.documents.length,FileText],['Evidências',details.evidence.length,Images],['Laudos',details.reports.length,CheckCircle2],['Clientes',details.clients.length,Users]].map(([title,value,Icon]:any)=><div key={title} className="rounded-2xl bg-surface-subtle p-4"><Icon className="h-4 w-4 text-brand"/><p className="mt-3 text-2xl font-semibold tabular-nums text-ink">{value}</p><p className="text-xs text-ink-muted">{title}</p></div>)}
      </div>
    </section>
    <div className="grid gap-4 xl:grid-cols-2">
      {([{title:'Trabalhos técnicos',rows:details.jobs,icon:BriefcaseBusiness,sub:(r:Row)=>r.code || r.status},{title:'Imóveis cadastrados',rows:details.properties,icon:Home,sub:(r:Row)=>[r.city,r.state].filter(Boolean).join(' / ')},{title:'Documentos',rows:details.documents,icon:FileText,sub:(r:Row)=>r.category || r.status},{title:'Evidências',rows:details.evidence,icon:Images,sub:(r:Row)=>r.category || r.file_name},{title:'Laudos e relatórios',rows:details.reports,icon:CheckCircle2,sub:(r:Row)=>r.status},{title:'Clientes relacionados',rows:details.clients,icon:Users,sub:(r:Row)=>r.email || r.phone}]).map(group=><section key={group.title} className="rounded-2xl border border-line bg-surface p-5"><div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold text-ink">{group.title}</h2><span className="text-xs text-ink-muted">{group.rows.length}</span></div>{group.rows.length ? <div className="space-y-2">{group.rows.map((r:Row)=><div key={r.id} className="flex items-center gap-3 rounded-xl bg-surface-subtle p-3"><group.icon className="h-4 w-4 shrink-0 text-brand"/><div className="min-w-0"><p className="truncate text-sm font-medium text-ink">{r.title || r.name || r.file_name || r.id}</p><p className="text-xs text-ink-muted">{group.sub(r) || '—'}</p></div></div>)}</div>:<p className="py-5 text-center text-xs text-ink-muted">Nenhum registro vinculado a este projeto.</p>}</section>)}
    </div>
    {error && <p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-600">{error}</p>}
  </div>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-brand">Operação empresarial</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink">Projetos</h1><p className="mt-2 text-sm text-ink-muted">Cada projeto reúne trabalhos técnicos, imóveis, clientes, documentos, evidências e laudos da empresa.</p></div><button onClick={()=>setFormOpen(v=>!v)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white"><Plus className="h-4 w-4"/> Novo projeto</button></div>
    {error && <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-sm text-rose-600">{error}</p>}
    {formOpen && <section className="rounded-2xl border border-brand/30 bg-surface p-5"><h2 className="mb-4 text-sm font-semibold text-ink">Criar projeto empresarial</h2><div className="grid gap-3 md:grid-cols-2"><label className="text-xs text-ink-muted">Empresa<select value={form.organization_id} onChange={e=>setForm(v=>({...v,organization_id:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"><option value="">Selecione</option>{organizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label><label className="text-xs text-ink-muted">Nome do projeto<input value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink" placeholder="Ex.: Avaliações do empreendimento"/></label><label className="text-xs text-ink-muted">Código<input value={form.code} onChange={e=>setForm(v=>({...v,code:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label><label className="text-xs text-ink-muted">Situação<select value={form.status} onChange={e=>setForm(v=>({...v,status:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink">{Object.entries(STATUS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label className="text-xs text-ink-muted md:col-span-2">Descrição<textarea value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))} rows={3} className="mt-1 w-full rounded-xl border border-line bg-surface p-3 text-sm text-ink"/></label><label className="text-xs text-ink-muted">Início<input type="date" value={form.start_date} onChange={e=>setForm(v=>({...v,start_date:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label><label className="text-xs text-ink-muted">Previsão de conclusão<input type="date" value={form.target_date} onChange={e=>setForm(v=>({...v,target_date:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label></div><div className="mt-4 flex justify-end gap-2"><button onClick={()=>setFormOpen(false)} className="rounded-xl border border-line px-4 py-2 text-sm text-ink">Cancelar</button><button disabled={saving} onClick={()=>void createProject()} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving?'Salvando…':'Criar projeto'}</button></div></section>}
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><div className="rounded-xl border border-line bg-surface px-4 py-3"><p className="text-2xl font-semibold text-ink">{rows.length}</p><p className="text-xs text-ink-muted">Projetos</p></div><div className="rounded-xl border border-line bg-surface px-4 py-3"><p className="text-2xl font-semibold text-ink">{rows.filter(r=>r.status==='active').length}</p><p className="text-xs text-ink-muted">Ativos</p></div><div className="rounded-xl border border-line bg-surface px-4 py-3"><p className="text-2xl font-semibold text-ink">{rows.filter(r=>r.status==='completed').length}</p><p className="text-xs text-ink-muted">Concluídos</p></div></div><div className="relative w-full sm:max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar projeto ou empresa..." className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink"/></div></div>
    {loading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1,2,3].map(i=><div key={i} className="h-48 animate-pulse rounded-2xl bg-surface-subtle"/>)}</div> : filtered.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{filtered.map(p=><button key={p.id} onClick={()=>void openProject(p)} className="rounded-2xl border border-line bg-surface p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-md"><div className="flex items-start justify-between gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand/10 text-brand"><FolderKanban className="h-5 w-5"/></span><span className="rounded-full bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-ink-muted">{STATUS[p.status] ?? p.status}</span></div><h2 className="mt-4 text-base font-semibold text-ink">{p.name}</h2><p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted"><Building2 className="h-3.5 w-3.5"/>{p.organizations?.name ?? organizations.find(o=>o.id===p.organization_id)?.name ?? 'Empresa'}</p><p className="mt-3 line-clamp-2 min-h-9 text-xs leading-5 text-ink-muted">{p.description || 'Projeto sem descrição.'}</p><div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[11px] text-ink-muted"><span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5"/> {date(p.start_date)} – {date(p.target_date)}</span><span className="font-semibold text-brand">Abrir projeto →</span></div></button>)}</div> : <div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center"><FolderKanban className="mx-auto h-8 w-8 text-ink-muted"/><h2 className="mt-3 font-semibold text-ink">Nenhum projeto empresarial</h2><p className="mt-1 text-sm text-ink-muted">Crie um projeto para começar a organizar a operação de uma empresa.</p></div>}
    <p className="text-xs text-ink-muted">Projetos de execução de agentes continuam separados e não são exibidos neste cadastro empresarial.</p>
  </div>;
}
