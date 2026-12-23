import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, MessageSquare, Plus, Search, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { CHIEF_OF_STAFF_ID } from '../agents/catalog';
import { getAccessToken, getSupabaseClient } from '../lib/supabase';
import type { AgentConversationMessage } from '../types/agents';
import { MessageBubble } from './intelligence/MessageBubble';
import { MessageComposer } from './intelligence/MessageComposer';

type Row = Record<string, any>;
type Props = { currentUserName: string };

export function PlatformChatWorkspace({ currentUserName }: Props) {
  const [uid, setUid] = useState('');
  const [conversations, setConversations] = useState<Row[]>([]);
  const [organizations, setOrganizations] = useState<Row[]>([]);
  const [contextOrgId, setContextOrgId] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AgentConversationMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const db = getSupabaseClient();

  const refreshConversations = useCallback(async () => {
    const auth = await db.auth.getUser();
    if (!auth.data.user) throw new Error('Sessão expirada. Entre novamente.');
    setUid(auth.data.user.id);
    const { data, error: e } = await db.from('platform_conversations').select('*').order('updated_at', {ascending:false});
    if (e) throw e;
    setConversations(data ?? []);
    setActiveId((prev) => prev && (data ?? []).some((c:any)=>c.id===prev) ? prev : (data?.[0]?.id ?? null));
  }, [db]);

  const refreshMessages = useCallback(async (conversationId: string) => {
    const { data, error: e } = await db.from('platform_messages').select('*').eq('conversation_id', conversationId).order('created_at',{ascending:true}).limit(200);
    if (e) throw e;
    const mapped: AgentConversationMessage[] = (data ?? []).map((row:any) => ({
      messageId: row.id,
      conversationId: row.conversation_id,
      organizationId: 'platform',
      senderType: row.sender_type === 'human' ? 'human' : row.sender_type === 'system' ? 'system' : 'agent',
      senderId: row.sender_type === 'human' ? 'platform-human' : CHIEF_OF_STAFF_ID,
      senderName: row.sender_name,
      content: row.content,
      status: row.status === 'error' ? 'error' : 'sent',
      attachments: Array.isArray(row.attachments) ? row.attachments.map((a:any)=>({...a,storageBackend:'metadata_only'})) : [],
      createdBy: row.created_by,
      createdAt: row.created_at,
    }));
    setMessages(mapped);
  }, [db]);

  useEffect(() => {
    let active = true;
    void db.from('organizations').select('id,name').order('name').then(({data,error:e}) => {
      if (!active) return;
      if (e) { setError(e.message); return; }
      setOrganizations(data ?? []);
    });
    return () => { active = false; };
  }, [db]);

  useEffect(() => {
    const selected = conversations.find(c => c.id === activeId);
    setContextOrgId(selected?.context_organization_id ?? '');
  }, [activeId, conversations]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void refreshConversations().catch((e)=>{if(active)setError(e instanceof Error?e.message:'Não foi possível carregar as conversas.');}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  }, [refreshConversations]);

  useEffect(() => {
    if (!activeId) { setMessages([]); return; }
    let active = true;
    void refreshMessages(activeId).catch((e)=>{if(active)setError(e instanceof Error?e.message:'Não foi possível carregar as mensagens.');});
    const channel = db.channel(`platform-chat-${activeId}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'platform_messages',filter:`conversation_id=eq.${activeId}`},()=>{if(active)void refreshMessages(activeId);})
      .subscribe();
    return ()=>{active=false;void db.removeChannel(channel);};
  }, [activeId, db, refreshMessages]);

  useEffect(() => {
    const el=scrollRef.current;
    if(el) el.scrollTo({top:el.scrollHeight,behavior:'smooth'});
  }, [messages.length, sending]);

  const activeConversation = conversations.find(c=>c.id===activeId) ?? null;
  const filtered = useMemo(()=>{
    const q=query.trim().toLocaleLowerCase('pt-BR');
    return q?conversations.filter(c=>String(c.title??'').toLocaleLowerCase('pt-BR').includes(q)||String(c.last_message_preview??'').toLocaleLowerCase('pt-BR').includes(q)):conversations;
  },[conversations,query]);

  const createConversation = async () => {
    if(creating)return;
    setCreating(true);setError('');
    try {
      const {data,error:e}=await db.from('platform_conversations').insert({created_by:uid,title:'Nova conversa',context_organization_id:contextOrgId||null}).select('*').single();
      if(e)throw e;
      setConversations(prev=>[data,...prev]);setActiveId(data.id);setMessages([]);
    } catch(e){setError(e instanceof Error?e.message:'Não foi possível iniciar uma conversa.');}
    finally{setCreating(false);}
  };

  const changeContext = async (nextOrgId: string) => {
    setContextOrgId(nextOrgId);
    if (!activeId) return;
    const {error:e}=await db.from('platform_conversations').update({context_organization_id:nextOrgId||null,updated_at:new Date().toISOString()}).eq('id',activeId);
    if(e){setError(e.message);return;}
    setConversations(prev=>prev.map(c=>c.id===activeId?{...c,context_organization_id:nextOrgId||null}:c));
  };

  const sendMessage = async ({text,attachments}:{text:string;attachments:any[]}):Promise<boolean> => {
    const attachmentNote = attachments.length ? `\\n\\nArquivos anexados (metadados; conteúdo não foi enviado ao modelo): ${attachments.map(a=>a.name).join(', ')}.` : '';
    const prompt=(text.trim() + attachmentNote).trim();
    if(!prompt||sending||!uid)return false;
    setSending(true);setError('');
    let failedConversationId = activeId;
    try {
      let conversationId=activeId;
      if(!conversationId){
        const {data,error:e}=await db.from('platform_conversations').insert({created_by:uid,title:'Nova conversa'}).select('*').single();
        if(e)throw e;
        conversationId=data.id;failedConversationId=data.id;setActiveId(data.id);setConversations(prev=>[data,...prev]);
      }
      if (!conversationId) throw new Error('Não foi possível iniciar a conversa.');
      const currentConversationId = conversationId;
      const now=new Date().toISOString();
      const attachmentMetadata = attachments.map((a:any)=>({id:a.id,name:a.name,mimeType:a.mimeType,sizeBytes:a.sizeBytes,storageBackend:'metadata_only'}));
      const {error:humanError}=await db.from('platform_messages').insert({conversation_id:currentConversationId,created_by:uid,sender_type:'human',sender_name:currentUserName,content:prompt,attachments:attachmentMetadata});
      if(humanError)throw humanError;
      const preview=prompt.slice(0,180);
      const {error:conversationUpdateError}=await db.from('platform_conversations').update({last_message_preview:preview,last_message_at:now,updated_at:now,title:messages.length===0?prompt.slice(0,64):activeConversation?.title||'Conversa',context_organization_id:contextOrgId||null}).eq('id',currentConversationId);
      if(conversationUpdateError)throw conversationUpdateError;
      await refreshMessages(currentConversationId);
      const token=await getAccessToken();
      if(!token)throw new Error('Sessão expirada. Entre novamente.');
      const response=await fetch('/api/platform/chat',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({message:prompt,organizationId:contextOrgId||undefined})});
      const result=await response.json();
      if(!response.ok)throw new Error(result?.error||'A Central de Inteligência não conseguiu responder.');
      const answer=String(result.reply||'Não foi possível gerar uma resposta.');
      const assistantNow=new Date().toISOString();
      const {error:assistantError}=await db.from('platform_messages').insert({conversation_id:currentConversationId,created_by:uid,sender_type:'assistant',sender_name:'Coordenador Executivo',content:answer,model_version:result.modelVersion||null,status:'sent'});
      if(assistantError)throw assistantError;
      const {error:assistantConversationError}=await db.from('platform_conversations').update({last_message_preview:answer.slice(0,180),last_message_at:assistantNow,updated_at:assistantNow}).eq('id',currentConversationId);
      if(assistantConversationError)throw assistantConversationError;
      await Promise.all([refreshMessages(currentConversationId),refreshConversations()]);
      return true;
    } catch(e) {
      const message=e instanceof Error?e.message:'Falha ao enviar mensagem.';
      setError(message);
      if(failedConversationId) await refreshMessages(failedConversationId).catch(()=>{});
      return false;
    } finally {setSending(false);}
  };

  const archiveConversation=async()=>{
    if(!activeId)return;
    const {error:e}=await db.from('platform_conversations').update({archived:true,updated_at:new Date().toISOString()}).eq('id',activeId);
    if(e){setError(e.message);return;}
    setActiveId(null);await refreshConversations();
  };

  return <div className="flex h-full min-h-[560px] w-full overflow-hidden bg-canvas">
    <aside className="hidden w-[280px] shrink-0 flex-col border-r border-line bg-surface md:flex">
      <div className="border-b border-line p-4"><div className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-brand">Plataforma</p><h2 className="mt-1 text-base font-semibold text-ink">Conversas</h2></div><button onClick={()=>void createConversation()} disabled={creating||!uid} aria-label="Nova conversa" className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white disabled:opacity-50"><Plus className="h-4 w-4"/></button></div><div className="relative mt-4"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar conversas" className="h-9 w-full rounded-lg border border-line bg-surface-subtle pl-9 pr-3 text-xs text-ink"/></div></div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">{loading?<p className="p-4 text-xs text-ink-muted">Carregando conversas…</p>:filtered.filter(c=>!c.archived).map(c=><button key={c.id} onClick={()=>setActiveId(c.id)} className={`mb-1 w-full rounded-xl p-3 text-left transition ${activeId===c.id?'bg-brand/10 ring-1 ring-brand/20':'hover:bg-surface-hover'}`}><div className="flex items-center gap-2"><MessageSquare className="h-4 w-4 shrink-0 text-brand"/><span className="truncate text-sm font-semibold text-ink">{c.title||'Nova conversa'}</span></div><p className="mt-1 line-clamp-2 pl-6 text-[11px] text-ink-muted">{c.last_message_preview||'Sem mensagens ainda'}</p><p className="mt-1 pl-6 text-[10px] text-brand">{c.context_organization_id?organizations.find(o=>o.id===c.context_organization_id)?.name||'Empresa selecionada':'Contexto global'}</p><p className="mt-2 pl-6 text-[10px] text-ink-muted">{c.last_message_at?new Date(c.last_message_at).toLocaleString('pt-BR'):'Nova'}</p></button>)}
      {!loading&&!filtered.some(c=>!c.archived)&&<p className="p-5 text-center text-xs text-ink-muted">Nenhuma conversa encontrada.</p>}</div>
      <div className="border-t border-line p-3"><div className="flex items-center gap-2 rounded-xl bg-surface-subtle p-3"><ShieldCheck className="h-4 w-4 text-emerald-600"/><div><p className="text-xs font-semibold text-ink">Escopo administrativo</p><p className="text-[10px] text-ink-muted">Histórico privado do Super Admin</p></div></div></div>
    </aside>
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-[60px] shrink-0 items-center justify-between border-b border-line bg-surface px-4 sm:px-6"><div className="flex min-w-0 items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand/10 text-brand"><Sparkles className="h-5 w-5"/></div><div className="min-w-0"><h1 className="truncate text-sm font-semibold text-ink">{activeConversation?.title||'Central de Inteligência'}</h1><p className="text-[11px] text-ink-muted">Coordenador Executivo · {contextOrgId ? organizations.find(o=>o.id===contextOrgId)?.name || 'empresa selecionada' : 'contexto global da plataforma'}</p></div></div><div className="flex items-center gap-2"><select aria-label="Contexto da conversa" value={contextOrgId} onChange={e=>void changeContext(e.target.value)} className="h-9 max-w-[180px] rounded-lg border border-line bg-surface px-2 text-[11px] text-ink sm:max-w-[240px]"><option value="">Plataforma · global</option>{organizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select><select aria-label="Selecionar conversa" value={activeId||''} onChange={e=>setActiveId(e.target.value||null)} className="h-9 max-w-[130px] rounded-lg border border-line bg-surface px-2 text-[11px] text-ink md:hidden"><option value="">Nova conversa</option>{conversations.filter(c=>!c.archived).map(c=><option key={c.id} value={c.id}>{c.title||'Conversa'}</option>)}</select><button onClick={()=>void createConversation()} disabled={creating||!uid} className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-xs font-semibold text-ink md:hidden"><Plus className="h-4 w-4"/> Nova</button><button onClick={()=>void archiveConversation()} disabled={!activeId} title="Arquivar conversa" className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover disabled:opacity-30"><Archive className="h-4 w-4"/></button></div></header>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-8">
        {messages.length? <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">{messages.map(m=><MessageBubble key={m.messageId} message={m}/>)}</div>:<div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center"><div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand/10 text-brand"><Sparkles className="h-8 w-8"/></div><h2 className="mt-5 text-xl font-semibold text-ink">O que precisamos resolver na plataforma?</h2><p className="mt-2 max-w-lg text-sm leading-6 text-ink-muted">Converse com o Coordenador Executivo sobre empresas, projetos, clientes, operação, agentes e governança. Escolha o contexto global ou uma empresa; o histórico fica separado das conversas empresariais.</p><div className="mt-6 grid w-full gap-2 sm:grid-cols-2">{['Faça um diagnóstico da operação da plataforma.','Quais pontos precisam de atenção no Super Admin?','Organize as prioridades da equipe de agentes.','Explique como estruturar os projetos empresariais.'].map(p=><button key={p} disabled={loading||!uid||sending} onClick={()=>void sendMessage({text:p,attachments:[]})} className="rounded-xl border border-line bg-surface p-3 text-left text-xs text-ink transition hover:border-brand/40 hover:bg-surface-hover">{p}</button>)}</div></div>}
        {sending&&<div className="mx-auto mt-5 max-w-4xl text-xs text-ink-muted">Coordenador Executivo está analisando…</div>}
      </div>
      {error&&<div role="alert" className="mx-4 mb-2 rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-600">{error}</div>}
      <div className="shrink-0 border-t border-line bg-surface px-3 py-3 sm:px-6"><div className="mx-auto max-w-4xl"><MessageComposer agents={[]} disabled={sending||!uid} sending={sending} placeholder="Escreva para o Coordenador Executivo…" onSendMessage={sendMessage}/><p className="mt-2 text-center text-[10px] text-ink-muted">Conversa administrativa privada · não executa alterações sem autorização e confirmação.</p></div></div>
    </section>
  </div>;
}
