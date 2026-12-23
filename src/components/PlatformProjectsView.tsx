import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Building2, CalendarDays, CheckCircle2, FileText, FolderKanban, Home, Plus, Search, Users, BriefcaseBusiness, Images, Link2, X } from 'lucide-react';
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
  const [clientOptions, setClientOptions] = useState<Row[]>([]);
  const [clientSelection, setClientSelection] = useState('');
  const [recordSelection, setRecordSelection] = useState('');
  const [editingProject, setEditingProject] = useState(false);
  const [projectForm, setProjectForm] = useState({name:'',code:'',description:'',start_date:'',target_date:''});
  const [unassigned, setUnassigned] = useState<{jobs:Row[];properties:Row[];documents:Row[];evidence:Row[];reports:Row[]}>({jobs:[],properties:[],documents:[],evidence:[],reports:[]});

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
    setEditingProject(false);
    setProjectForm({name:project.name||'',code:project.code||'',description:project.description||'',start_date:project.start_date||'',target_date:project.target_date||''});
    const db = getSupabaseClient();
    const [jobs, properties, documents, evidence, reports, clients, clientOptions, freeJobs, freeProperties, freeDocuments, freeEvidence, freeReports] = await Promise.all([
      db.from('jobs').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('properties').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('documents').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('property_evidence').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('reports').select('*').eq('project_id', project.id).order('created_at', { ascending: false }),
      db.from('business_project_clients').select('client_id, clients(*)').eq('project_id', project.id),
      db.from('clients').select('id,name,type,email,phone').eq('organization_id', project.organization_id).is('deleted_at', null).order('name'),
      db.from('jobs').select('id,title,code').eq('organization_id', project.organization_id).is('project_id', null).is('deleted_at', null).limit(100),
      db.from('properties').select('id,title,city,state').eq('organization_id', project.organization_id).is('project_id', null).is('deleted_at', null).limit(100),
      db.from('documents').select('id,name,category').eq('organization_id', project.organization_id).is('project_id', null).is('deleted_at', null).limit(100),
      db.from('property_evidence').select('id,title,kind').eq('organization_id', project.organization_id).is('project_id', null).limit(100),
      db.from('reports').select('id,title,status').eq('organization_id', project.organization_id).is('project_id', null).limit(100),
    ]);
    const failed = [jobs,properties,documents,evidence,reports,clients,clientOptions,freeJobs,freeProperties,freeDocuments,freeEvidence,freeReports].find((r) => r.error);
    if (failed?.error) setError(failed.error.message);
    setDetails({ jobs:jobs.data ?? [], properties:properties.data ?? [], documents:documents.data ?? [], evidence:evidence.data ?? [], reports:reports.data ?? [], clients:(clients.data ?? []).map((r:any)=>r.clients).filter(Boolean) });
    setClientOptions(clientOptions.data ?? []);
    setUnassigned({jobs:freeJobs.data??[],properties:freeProperties.data??[],documents:freeDocuments.data??[],evidence:freeEvidence.data??[],reports:freeReports.data??[]});
    setClientSelection('');
    setRecordSelection('');
  };

  const linkClient = async () => {
    if (!selected || !clientSelection) return;
    setSaving(true); setError('');
    try {
      const auth = await getSupabaseClient().auth.getUser();
      const { error: e } = await getSupabaseClient().from('business_project_clients').insert({
        organization_id: selected.organization_id, project_id: selected.id, client_id: clientSelection, created_by: auth.data.user?.id,
      });
      if (e) throw e;
      await openProject(selected);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível vincular o cliente.'); }
    finally { setSaving(false); }
  };

  const unlinkClient = async (clientId: string) => {
    if (!selected) return;
    setSaving(true); setError('');
    try {
      const { error: e } = await getSupabaseClient().from('business_project_clients').delete().eq('project_id', selected.id).eq('client_id', clientId);
      if (e) throw e;
      await openProject(selected);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível remover o vínculo.'); }
    finally { setSaving(false); }
  };

  const linkExistingRecord = async () => {
    if (!selected || !recordSelection) return;
    const [table, id] = recordSelection.split(':');
    const allowed = ['jobs','properties','documents','property_evidence','reports'];
    if (!allowed.includes(table) || !id) return;
    setSaving(true); setError('');
    try {
      const { error: e } = await getSupabaseClient().from(table).update({ project_id: selected.id }).eq('id', id).eq('organization_id', selected.organization_id);
      if (e) throw e;
      await openProject(selected);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível vincular o registro ao projeto.'); }
    finally { setSaving(false); }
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
        <div className="flex flex-wrap items-center gap-2"><select value={selected.status} disabled={saving} onChange={(e)=>void updateProject({status:e.target.value})} className="h-10 rounded-xl border border-line bg-surface px-3 text-sm text-ink">{Object.entries(STATUS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><button onClick={()=>setEditingProject(v=>!v)} className="h-10 rounded-xl border border-line px-3 text-sm font-semibold text-ink">{editingProject?'Fechar edição':'Editar projeto'}</button></div>
      </div>
      {editingProject ? <div className="mt-5 grid gap-3 sm:grid-cols-2"><label className="text-xs text-ink-muted">Nome<input value={projectForm.name} onChange={e=>setProjectForm(v=>({...v,name:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label><label className="text-xs text-ink-muted">Código<input value={projectForm.code} onChange={e=>setProjectForm(v=>({...v,code:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label><label className="text-xs text-ink-muted sm:col-span-2">Descrição<textarea rows={3} value={projectForm.description} onChange={e=>setProjectForm(v=>({...v,description:e.target.value}))} className="mt-1 w-full rounded-xl border border-line bg-surface p-3 text-sm text-ink"/></label><label className="text-xs text-ink-muted">Início<input type="date" value={projectForm.start_date} onChange={e=>setProjectForm(v=>({...v,start_date:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label><label className="text-xs text-ink-muted">Previsão de conclusão<input type="date" value={projectForm.target_date} onChange={e=>setProjectForm(v=>({...v,target_date:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label><div className="sm:col-span-2 flex justify-end"><button disabled={saving||projectForm.name.trim().length<2} onClick={()=>void updateProject({...projectForm,name:projectForm.name.trim(),code:projectForm.code.trim()||null,description:projectForm.description.trim()||null,start_date:projectForm.start_date||null,target_date:projectForm.target_date||null})} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{saving?'Salvando…':'Salvar projeto'}</button></div></div> : <p className="mt-5 max-w-3xl whitespace-pre-wrap text-sm leading-6 text-ink-secondary">{selected.description || 'Este projeto ainda não possui uma descrição.'}</p>}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['Trabalhos técnicos',details.jobs.length,BriefcaseBusiness],['Imóveis',details.properties.length,Home],['Documentos',details.documents.length,FileText],['Evidências',details.evidence.length,Images],['Laudos',details.reports.length,CheckCircle2],['Clientes',details.clients.length,Users]].map(([title,value,Icon]:any)=><div key={title} className="rounded-2xl bg-surface-subtle p-4"><Icon className="h-4 w-4 text-brand"/><p className="mt-3 text-2xl font-semibold tabular-nums text-ink">{value}</p><p className="text-xs text-ink-muted">{title}</p></div>)}
      </div>
    </section>
    <section className="grid gap-4 xl:grid-cols-2">
      <div className="rounded-2xl border border-line bg-surface p-5">
        <div className="mb-3 flex items-center gap-2"><Users className="h-4 w-4 text-brand"/><h2 className="text-sm font-semibold text-ink">Clientes do projeto</h2></div>
        <div className="flex gap-2"><select value={clientSelection} onChange={e=>setClientSelection(e.target.value)} className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-ink"><option value="">Adicionar cliente da empresa…</option>{clientOptions.filter(c=>!details.clients.some(linked=>linked.id===c.id)).map(c=><option key={c.id} value={c.id}>{c.name} · {c.type}</option>)}</select><button disabled={saving||!clientSelection} onClick={()=>void linkClient()} className="rounded-xl bg-brand px-3 text-xs font-semibold text-white disabled:opacity-40">Vincular</button></div>
        <div className="mt-3 space-y-2">{details.clients.map(client=><div key={client.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-subtle p-3"><div className="min-w-0"><p className="truncate text-sm font-medium text-ink">{client.name}</p><p className="text-xs text-ink-muted">{client.email||client.phone||client.type}</p></div><button title="Remover vínculo" onClick={()=>void unlinkClient(client.id)} className="rounded-lg p-2 text-ink-muted hover:bg-rose-500/10 hover:text-rose-600"><X className="h-4 w-4"/></button></div>)}{!details.clients.length&&<p className="py-3 text-xs text-ink-muted">Nenhum cliente vinculado.</p>}</div>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-5">
        <div className="mb-3 flex items-center gap-2"><Link2 className="h-4 w-4 text-brand"/><h2 className="text-sm font-semibold text-ink">Associar registros existentes</h2></div>
        <p className="mb-3 text-xs text-ink-muted">Vincule trabalhos, imóveis, documentos, evidências e laudos ainda sem projeto nesta empresa.</p>
        <div className="flex gap-2"><select value={recordSelection} onChange={e=>setRecordSelection(e.target.value)} className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-xs text-ink"><option value="">Selecionar registro sem projeto…</option>
          {unassigned.jobs.map(r=><option key={'jobs:'+r.id} value={'jobs:'+r.id}>Trabalho · {r.code||r.title}</option>)}
          {unassigned.properties.map(r=><option key={'properties:'+r.id} value={'properties:'+r.id}>Imóvel · {r.title}</option>)}
          {unassigned.documents.map(r=><option key={'documents:'+r.id} value={'documents:'+r.id}>Documento · {r.name}</option>)}
          {unassigned.evidence.map(r=><option key={'property_evidence:'+r.id} value={'property_evidence:'+r.id}>Evidência · {r.title}</option>)}
          {unassigned.reports.map(r=><option key={'reports:'+r.id} value={'reports:'+r.id}>Laudo · {r.title}</option>)}
        </select><button disabled={saving||!recordSelection} onClick={()=>void linkExistingRecord()} className="rounded-xl bg-brand px-3 text-xs font-semibold text-white disabled:opacity-40">Associar</button></div>
        <p className="mt-3 text-[11px] text-ink-muted">{unassigned.jobs.length+unassigned.properties.length+unassigned.documents.length+unassigned.evidence.length+unassigned.reports.length} registros disponíveis sem projeto.</p>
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
