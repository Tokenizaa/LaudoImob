import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertCircle, Check, CheckCircle2, Clock3, FolderKanban, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { resolveAgentApproval } from '../lib/agentService';
import { getSupabaseClient } from '../lib/supabase';
import type { AgentApproval, AgentApprovalActionType } from '../types/agents';

type Row = Record<string, any>;
type Tab = 'projects' | 'tasks' | 'approvals' | 'history';
type Props = { currentUserName: string };
const label=(v:unknown)=>String(v??'—').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
const date=(v:unknown)=>v?new Date(String(v)).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'—';
const tone=(v:string)=>['completed','approved','completed'].includes(v)?'text-emerald-600 bg-emerald-500/10':v==='failed'||v==='rejected'?'text-rose-600 bg-rose-500/10':['waiting_approval','pending','running','retrying'].includes(v)?'text-amber-700 bg-amber-500/10':'text-ink-muted bg-surface-subtle';

export function PlatformAgentOperationsView({currentUserName}:Props){
  const [tab,setTab]=useState<Tab>('projects');
  const [projects,setProjects]=useState<Row[]>([]);
  const [tasks,setTasks]=useState<Row[]>([]);
  const [approvals,setApprovals]=useState<Row[]>([]);
  const [events,setEvents]=useState<Row[]>([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [query,setQuery]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  const refresh=useCallback(async()=>{
    setLoading(true);setError('');
    const db=getSupabaseClient();
    const [p,t,a,e]=await Promise.all([
      db.from('agent_projects').select('*, organizations(name)').order('created_at',{ascending:false}).limit(150),
      db.from('agent_tasks').select('*, organizations(name)').order('updated_at',{ascending:false}).limit(250),
      db.from('agent_approvals').select('*, organizations(name)').order('created_at',{ascending:false}).limit(150),
      db.from('agent_task_events').select('*, organizations(name)').order('created_at',{ascending:false}).limit(200),
    ]);
    const failed=[p,t,a,e].find(r=>r.error);
    if(failed?.error)setError(failed.error.message);
    setProjects(p.data??[]);setTasks(t.data??[]);setApprovals(a.data??[]);setEvents(e.data??[]);
    setLoading(false);
  },[]);
  useEffect(()=>{void refresh();},[refresh]);

  const decide=async(row:Row,decision:'approved'|'rejected')=>{
    setSaving(true);setError('');setNotice('');
    try{
      const approval:AgentApproval={
        approvalId:row.approval_id,organizationId:row.organization_id,projectId:row.project_id,
        taskId:row.task_id||undefined,propertyId:row.property_id||undefined,
        actionType:row.action_type as AgentApprovalActionType,title:row.title,description:row.description,
        requestedByAgentId:row.requested_by_agent_id,recommendation:row.recommendation||undefined,
        status:row.status,decidedBy:row.decided_by||undefined,decidedByName:row.decided_by_name||undefined,
        decisionNote:row.decision_note||undefined,decidedAtIso:row.decided_at_iso||undefined,createdAt:row.created_at,updatedAt:row.updated_at,
      };
      await resolveAgentApproval({orgId:row.organization_id,approval,decision,decidedByName:currentUserName});
      setNotice(decision==='approved'?'Aprovação registrada e fluxo atualizado.':'Rejeição registrada e fluxo atualizado.');
      await refresh();
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível registrar a decisão.');}
    finally{setSaving(false);}
  };

  const q=query.trim().toLocaleLowerCase('pt-BR');
  const filter=(rows:Row[])=>q?rows.filter(r=>Object.values(r).some(v=>String(v??'').toLocaleLowerCase('pt-BR').includes(q))):rows;
  const pending=approvals.filter(a=>a.status==='pending');
  const activeProjects=projects.filter(p=>['planning','running','waiting_approval'].includes(p.status));
  const counts={projects:projects.length,tasks:tasks.length,approvals:pending.length,failures:tasks.filter(t=>t.status==='failed').length};
  const tabs:[Tab,string,number][]=[['projects','Projetos de agentes',projects.length],['tasks','Tarefas',tasks.length],['approvals','Aprovações',pending.length],['history','Histórico',events.length]];

  return <div className="mx-auto w-full max-w-[1600px] space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-brand">Inteligência artificial</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink">Execuções e aprovações</h1><p className="mt-2 text-sm text-ink-muted">Monitoramento global dos projetos de execução, tarefas, decisões humanas e eventos dos agentes.</p></div><button onClick={()=>void refresh()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`}/> Atualizar</button></div>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[['Projetos de agentes',counts.projects,FolderKanban],['Tarefas registradas',counts.tasks,Activity],['Aprovações pendentes',counts.approvals,Clock3],['Tarefas com falha',counts.failures,AlertCircle]].map(([title,value,Icon]:any)=><div key={title} className="rounded-2xl border border-line bg-surface p-4"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 text-brand"><Icon className="h-4 w-4"/></div><p className="mt-3 text-2xl font-semibold tabular-nums text-ink">{value}</p><p className="text-xs text-ink-muted">{title}</p></div>)}
    </div>
    {error&&<p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-sm text-rose-600">{error}</p>}
    {notice&&<p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-emerald-700">{notice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line">
      <div className="flex min-w-0 gap-1 overflow-x-auto">{tabs.map(([key,name,count])=><button key={key} onClick={()=>setTab(key)} className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold ${tab===key?'border-brand text-brand':'border-transparent text-ink-muted hover:text-ink'}`}>{name}<span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] tabular-nums">{count}</span></button>)}</div>
      <div className="relative w-full pb-3 sm:max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar nesta área…" className="h-9 w-full rounded-lg border border-line bg-surface pl-9 pr-3 text-xs text-ink"/></div>
    </div>
    {loading?<div className="h-52 animate-pulse rounded-2xl bg-surface-subtle"/>:
      tab==='projects'?<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{filter(projects).map(p=><article key={p.project_id} className="rounded-2xl border border-line bg-surface p-4"><div className="flex items-start justify-between gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand"><FolderKanban className="h-5 w-5"/></span><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone(p.status)}`}>{label(p.status)}</span></div><h2 className="mt-3 font-semibold text-ink">{p.title}</h2><p className="mt-1 text-xs text-ink-muted">{p.organizations?.name||'Empresa'} · {label(p.workflow_type)}</p><p className="mt-3 line-clamp-2 text-xs leading-5 text-ink-muted">{p.goal||p.summary||'Sem resumo disponível.'}</p><div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[11px] text-ink-muted"><span>{date(p.created_at)}</span><span>{tasks.filter(t=>t.project_id===p.project_id).length} tarefas</span></div></article>)}</div>:
      tab==='tasks'?<div className="space-y-2">{filter(tasks).map(t=><article key={t.task_id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-4"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand"><Activity className="h-4 w-4"/></div><div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold text-ink">{t.title}</h2><p className="mt-1 text-xs text-ink-muted">{t.organizations?.name||'Empresa'} · {t.agent_id} · {date(t.updated_at)}</p></div><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone(t.status)}`}>{label(t.status)}</span></article>)}</div>:
      tab==='approvals'?<div className="space-y-3">{filter(pending).map(a=><article key={a.approval_id} className="rounded-2xl border border-line bg-surface p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-amber-700">Aguardando decisão humana</p><h2 className="mt-1 font-semibold text-ink">{a.title}</h2><p className="mt-1 text-xs text-ink-muted">{a.organizations?.name||'Empresa'} · {a.requested_by_agent_id} · {date(a.created_at)}</p></div><span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700">{label(a.action_type)}</span></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-ink-secondary">{a.description}</p>{a.recommendation&&<p className="mt-2 rounded-xl bg-surface-subtle p-3 text-xs text-ink-muted"><strong>Recomendação:</strong> {a.recommendation}</p>}<div className="mt-4 flex flex-wrap justify-end gap-2"><button disabled={saving} onClick={()=>void decide(a,'rejected')} className="inline-flex items-center gap-2 rounded-xl border border-rose-500/30 px-3 py-2 text-xs font-semibold text-rose-600 disabled:opacity-50"><X className="h-3.5 w-3.5"/> Rejeitar</button><button disabled={saving} onClick={()=>void decide(a,'approved')} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5"/> Aprovar</button></div></article>)}{!pending.length&&<div className="rounded-2xl border border-dashed border-line bg-surface p-10 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-emerald-600"/><h2 className="mt-3 font-semibold text-ink">Nenhuma aprovação pendente</h2><p className="mt-1 text-sm text-ink-muted">As decisões humanas pendentes aparecerão aqui.</p></div>}</div>:
      <div className="space-y-2">{filter(events).map(e=><article key={e.event_id} className="flex gap-3 rounded-xl border border-line bg-surface p-4"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand"><Activity className="h-4 w-4"/></div><div className="min-w-0 flex-1"><p className="text-sm font-medium text-ink">{e.summary}</p><p className="mt-1 text-xs text-ink-muted">{e.organizations?.name||'Empresa'} · {e.agent_id} · {label(e.event_type)}</p><p className="mt-1 text-[10px] text-ink-muted">{date(e.created_at)}</p></div></article>)}</div>
    }
    <p className="text-[11px] text-ink-muted">Projetos de execução de agentes são mantidos separados dos projetos empresariais. Decisões de aprovação atualizam a tarefa, registram evento e memória do agente no contexto original da empresa.</p>
  </div>;
}
