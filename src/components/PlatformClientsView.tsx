import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Mail, MapPin, Phone, Plus, Search, UserRound, Users, BriefcaseBusiness, Home, FolderKanban } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';

type Row = Record<string, any>;
type Props = { organizations: Row[]; initialClients?: Row[]; onRefresh?: () => Promise<void> };
const makeId = () => `cli_${crypto.randomUUID().replaceAll('-','')}`;

export function PlatformClientsView({ organizations, initialClients = [], onRefresh }: Props) {
  const [rows, setRows] = useState<Row[]>(initialClients);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Row | null>(null);
  const [related, setRelated] = useState<{jobs:Row[];properties:Row[];projects:Row[]}>({jobs:[],properties:[],projects:[]});
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [form, setForm] = useState({organization_id:'',type:'PF',name:'',document:'',email:'',phone:'',address:'',city:'',state:'',notes:''});
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    const { data, error: e } = await getSupabaseClient().from('clients').select('*, organizations(name)').is('deleted_at', null).order('created_at', {ascending:false});
    if (e) setError(e.message);
    setRows(data ?? []);
    setLoading(false);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const openClient = async (client: Row) => {
    setSelected(client); setEditing(false);
    setForm({organization_id:client.organization_id,type:client.type || 'PF',name:client.name || '',document:client.document || '',email:client.email || '',phone:client.phone || '',address:client.address || '',city:client.city || '',state:client.state || '',notes:client.notes || ''});
    const db = getSupabaseClient();
    const [jobs,properties,projects] = await Promise.all([
      db.from('jobs').select('id,title,status,created_at').eq('client_id',client.id).is('deleted_at',null).order('created_at',{ascending:false}),
      db.from('properties').select('id,title,city,state,created_at').eq('client_id',client.id).is('deleted_at',null).order('created_at',{ascending:false}),
      db.from('business_project_clients').select('project_id,business_projects(id,name,status)').eq('client_id',client.id),
    ]);
    const failed=[jobs,properties,projects].find(r=>r.error);
    if(failed?.error) setError(failed.error.message);
    setRelated({jobs:jobs.data??[],properties:properties.data??[],projects:(projects.data??[]).map((r:any)=>r.business_projects).filter(Boolean)});
  };

  const save = async () => {
    if (!form.organization_id || form.name.trim().length < 2) { setError('Selecione a empresa e informe o nome do cliente.'); return; }
    setSaving(true); setError('');
    try {
      const db=getSupabaseClient();
      if (selected && editing) {
        const {error:e}=await db.from('clients').update({...form,name:form.name.trim(),updated_at:new Date().toISOString()}).eq('id',selected.id).eq('organization_id',selected.organization_id);
        if(e) throw e;
      } else {
        const auth=await db.auth.getUser();
        const {error:e}=await db.from('clients').insert({...form,id:makeId(),name:form.name.trim(),created_by:auth.data.user?.id});
        if(e) throw e;
      }
      setFormOpen(false); setEditing(false); setSelected(null); await refresh(); await onRefresh?.();
    } catch(e) { setError(e instanceof Error ? e.message : 'Não foi possível salvar o cliente.'); }
    finally { setSaving(false); }
  };

  const archiveClient = async () => {
    if (!selected || !window.confirm(`Arquivar o cadastro de ${selected.name}? Ele deixará de aparecer nas listas ativas.`)) return;
    setArchiving(true); setError('');
    try {
      const {error:e}=await getSupabaseClient().from('clients').update({deleted_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',selected.id).eq('organization_id',selected.organization_id);
      if(e)throw e;
      setSelected(null);await refresh();await onRefresh?.();
    } catch(e) { setError(e instanceof Error?e.message:'Não foi possível arquivar o cliente.'); }
    finally { setArchiving(false); }
  };

  const filtered=useMemo(()=>{
    const q=query.trim().toLocaleLowerCase('pt-BR');
    return q?rows.filter(r=>[r.name,r.document,r.email,r.phone,r.city,r.organizations?.name].some(v=>String(v??'').toLocaleLowerCase('pt-BR').includes(q))):rows;
  },[rows,query]);

  if(selected) return <div className="space-y-5">
    <button onClick={()=>setSelected(null)} className="inline-flex items-center gap-2 text-sm font-semibold text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4"/> Todos os clientes</button>
    <section className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-brand">Cadastro de cliente · {selected.type}</p><h1 className="mt-2 text-2xl font-semibold text-ink">{selected.name}</h1><p className="mt-1 text-sm text-ink-muted">{selected.organizations?.name || organizations.find(o=>o.id===selected.organization_id)?.name || 'Empresa'}</p></div><div className="flex flex-wrap gap-2"><button onClick={()=>setEditing(v=>!v)} className="rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink">{editing?'Cancelar edição':'Editar cliente'}</button><button disabled={archiving} onClick={()=>void archiveClient()} className="rounded-xl border border-rose-500/30 px-4 py-2 text-sm font-semibold text-rose-600 disabled:opacity-50">{archiving?'Arquivando…':'Arquivar cliente'}</button></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><div className="rounded-xl bg-surface-subtle p-3"><Mail className="h-4 w-4 text-brand"/><p className="mt-2 text-xs text-ink-muted">E-mail</p><p className="mt-1 break-all text-sm font-medium text-ink">{selected.email||'—'}</p></div><div className="rounded-xl bg-surface-subtle p-3"><Phone className="h-4 w-4 text-brand"/><p className="mt-2 text-xs text-ink-muted">Telefone</p><p className="mt-1 text-sm font-medium text-ink">{selected.phone||'—'}</p></div><div className="rounded-xl bg-surface-subtle p-3"><MapPin className="h-4 w-4 text-brand"/><p className="mt-2 text-xs text-ink-muted">Localização</p><p className="mt-1 text-sm font-medium text-ink">{[selected.city,selected.state].filter(Boolean).join(' / ')||'—'}</p></div><div className="rounded-xl bg-surface-subtle p-3"><UserRound className="h-4 w-4 text-brand"/><p className="mt-2 text-xs text-ink-muted">Documento</p><p className="mt-1 text-sm font-medium text-ink">{selected.document||'—'}</p></div></div>
      {editing&&<div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[['name','Nome'],['document','CPF/CNPJ'],['email','E-mail'],['phone','Telefone'],['address','Endereço'],['city','Cidade'],['state','UF']].map(([key,label])=><label key={key} className="text-xs text-ink-muted">{label}<input value={(form as any)[key]} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label>)}<label className="text-xs text-ink-muted sm:col-span-2 lg:col-span-3">Observações<textarea value={form.notes} onChange={e=>setForm(v=>({...v,notes:e.target.value}))} rows={3} className="mt-1 w-full rounded-xl border border-line bg-surface p-3 text-sm text-ink"/></label><div className="sm:col-span-2 lg:col-span-3 flex justify-end"><button disabled={saving} onClick={()=>void save()} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">{saving?'Salvando…':'Salvar alterações'}</button></div></div>}
    </section>
    <div className="grid gap-4 xl:grid-cols-3">{([{title:'Projetos relacionados',rows:related.projects,icon:FolderKanban,sub:(r:Row)=>r.status},{title:'Trabalhos técnicos',rows:related.jobs,icon:BriefcaseBusiness,sub:(r:Row)=>r.status},{title:'Imóveis',rows:related.properties,icon:Home,sub:(r:Row)=>[r.city,r.state].filter(Boolean).join(' / ')}]).map(group=><section key={group.title} className="rounded-2xl border border-line bg-surface p-5"><h2 className="mb-3 text-sm font-semibold text-ink">{group.title} <span className="text-ink-muted">({group.rows.length})</span></h2>{group.rows.length?<div className="space-y-2">{group.rows.map((r:Row)=><div key={r.id} className="flex items-center gap-2 rounded-xl bg-surface-subtle p-3"><group.icon className="h-4 w-4 text-brand"/><div className="min-w-0"><p className="truncate text-sm font-medium text-ink">{r.name||r.title}</p><p className="text-xs text-ink-muted">{group.sub(r)||'—'}</p></div></div>)}</div>:<p className="py-5 text-center text-xs text-ink-muted">Nenhum vínculo encontrado.</p>}</section>)}</div>
    {error&&<p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-600">{error}</p>}
  </div>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-brand">Relacionamento</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink">Clientes</h1><p className="mt-2 text-sm text-ink-muted">Cadastro global com vínculos a empresas, projetos, imóveis e trabalhos técnicos.</p></div><button onClick={()=>{setFormOpen(v=>!v);setForm({organization_id:'',type:'PF',name:'',document:'',email:'',phone:'',address:'',city:'',state:'',notes:''})}} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white"><Plus className="h-4 w-4"/> Novo cliente</button></div>
    {error&&<p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-sm text-rose-600">{error}</p>}
    {formOpen&&<section className="rounded-2xl border border-brand/30 bg-surface p-5"><h2 className="mb-4 text-sm font-semibold text-ink">Novo cadastro</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><label className="text-xs text-ink-muted">Empresa<select value={form.organization_id} onChange={e=>setForm(v=>({...v,organization_id:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"><option value="">Selecione</option>{organizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label><label className="text-xs text-ink-muted">Tipo<select value={form.type} onChange={e=>setForm(v=>({...v,type:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"><option value="PF">Pessoa física</option><option value="PJ">Pessoa jurídica</option></select></label><label className="text-xs text-ink-muted">Nome<input value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label>{[['document','CPF/CNPJ'],['email','E-mail'],['phone','Telefone'],['address','Endereço'],['city','Cidade'],['state','UF']].map(([key,label])=><label key={key} className="text-xs text-ink-muted">{label}<input value={(form as any)[key]} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"/></label>)}</div><div className="mt-4 flex justify-end gap-2"><button onClick={()=>setFormOpen(false)} className="rounded-xl border border-line px-4 py-2 text-sm text-ink">Cancelar</button><button disabled={saving} onClick={()=>void save()} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">{saving?'Salvando…':'Criar cliente'}</button></div></section>}
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="grid grid-cols-2 gap-3"><div className="rounded-xl border border-line bg-surface px-4 py-3"><p className="text-2xl font-semibold text-ink">{rows.length}</p><p className="text-xs text-ink-muted">Clientes cadastrados</p></div><div className="rounded-xl border border-line bg-surface px-4 py-3"><p className="text-2xl font-semibold text-ink">{new Set(rows.map(r=>r.organization_id)).size}</p><p className="text-xs text-ink-muted">Empresas relacionadas</p></div></div><div className="relative w-full sm:max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar cliente, documento ou empresa..." className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink"/></div></div>
    {loading?<div className="h-48 animate-pulse rounded-2xl bg-surface-subtle"/>:filtered.length?<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{filtered.map(c=><button key={c.id} onClick={()=>void openClient(c)} className="rounded-2xl border border-line bg-surface p-4 text-left shadow-sm transition hover:border-brand/40 hover:shadow-md"><div className="flex items-start justify-between gap-2"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand"><UserRound className="h-5 w-5"/></span><span className="rounded-full bg-surface-subtle px-2 py-1 text-[10px] font-semibold text-ink-muted">{c.type}</span></div><h2 className="mt-3 truncate font-semibold text-ink">{c.name}</h2><p className="mt-1 truncate text-xs text-ink-muted">{c.organizations?.name||organizations.find(o=>o.id===c.organization_id)?.name||'Empresa'}</p><div className="mt-3 space-y-1 text-xs text-ink-muted"><p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5"/>{c.email||'E-mail não informado'}</p><p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5"/>{c.phone||'Telefone não informado'}</p></div></button>)}</div>:<div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center"><Users className="mx-auto h-8 w-8 text-ink-muted"/><h2 className="mt-3 font-semibold text-ink">Nenhum cliente cadastrado</h2><p className="mt-1 text-sm text-ink-muted">Os cadastros globais aparecerão aqui, preservando a empresa de origem.</p></div>}
  </div>;
}
