import { Archive, ArchiveRestore, Building2, MessageSquarePlus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getAgentIdentity } from '../../agents/identities';
import type { AgentConversation } from '../../types/agents';
import { AgentAvatar } from './AgentAvatar';

type ConvFilter = 'ativas' | 'imovel' | 'gerais' | 'arquivadas';

function formatRelativeTime(iso?: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const date = new Date(ts);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

interface ConversationSidebarProps {
  conversations: AgentConversation[];
  activeConversationId: string | null;
  activePropertyId?: string;
  creating: boolean;
  onSelect: (conversation: AgentConversation) => void;
  onCreateNew: () => void;
  onToggleArchive: (conversation: AgentConversation) => void;
}

export function ConversationSidebar({
  conversations,
  activeConversationId,
  activePropertyId,
  creating,
  onSelect,
  onCreateNew,
  onToggleArchive,
}: ConversationSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ConvFilter>('ativas');

  const archivedCount = useMemo(
    () => conversations.filter((c) => c.archived).length,
    [conversations],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (filter === 'arquivadas') {
        if (!conv.archived) return false;
      } else {
        if (conv.archived) return false;
        if (filter === 'imovel' && conv.contextType !== 'property') return false;
        if (filter === 'gerais' && conv.contextType === 'property') return false;
      }
      if (activePropertyId && filter !== 'gerais' && conv.propertyId && conv.propertyId !== activePropertyId) {
        return false;
      }
      if (!q) return true;
      const leadId = conv.participantAgentIds[0];
      const leadName = leadId ? getAgentIdentity(leadId).name : '';
      const hay = `${conv.title} ${conv.propertyTitle || ''} ${conv.lastMessagePreview || ''} ${leadName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [conversations, searchQuery, filter, activePropertyId]);

  const filterButtons: Array<{ key: ConvFilter; label: string }> = [
    { key: 'ativas', label: 'Ativas' },
    { key: 'imovel', label: 'Imóveis' },
    { key: 'gerais', label: 'Gerais' },
    { key: 'arquivadas', label: archivedCount > 0 ? `Arquivo (${archivedCount})` : 'Arquivo' },
  ];

  return (
    <aside className="flex flex-col h-full bg-surface border-r border-line overflow-hidden">
      {/* Header + New conversation + Search */}
      <div className="p-3 border-b border-line space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-ink">Conversas</h2>
          <button
            type="button"
            disabled={creating}
            onClick={onCreateNew}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-2.5 py-1.5 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            title="Iniciar uma nova conversa independente"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            Nova
          </button>
        </div>

        <div className="relative">
          <Search className="h-3.5 w-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar conversa ou agente..."
            aria-label="Buscar conversas"
            className="w-full rounded-lg border border-line bg-surface-subtle pl-8 pr-3 py-1.5 text-[13px] text-ink placeholder:text-[var(--text-placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
          />
        </div>

        <div className="grid grid-cols-4 gap-1 bg-surface-subtle p-1 rounded-lg">
          {filterButtons.map((btn) => {
            const active = filter === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => setFilter(btn.key)}
                className={`rounded-md py-1 px-1 text-[11px] font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                  active
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Conversation list */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-line">
        {filtered.length === 0 ? (
          <div className="p-5 text-center space-y-1.5">
            <p className="text-sm font-medium text-ink-secondary">
              {filter === 'arquivadas'
                ? 'Nenhuma conversa arquivada'
                : searchQuery
                  ? 'Nenhum resultado encontrado'
                  : 'Nenhuma conversa nesta lista'}
            </p>
            <p className="text-xs text-ink-muted leading-relaxed">
              {filter === 'arquivadas'
                ? 'Conversas arquivadas permanecem guardadas aqui.'
                : 'Inicie uma nova conversa para manter históricos independentes.'}
            </p>
          </div>
        ) : (
          filtered.map((conv) => {
            const isSelected = conv.conversationId === activeConversationId;
            const leadId = conv.participantAgentIds[0];
            const leadIdentity = leadId ? getAgentIdentity(leadId) : null;
            return (
              <div
                key={conv.conversationId}
                className={`group flex items-start gap-2.5 p-3 transition-colors ${
                  isSelected ? 'bg-brand-soft' : 'hover:bg-surface-hover'
                }`}
              >
                {leadId && (
                  <AgentAvatar agentId={leadId} size="sm" className="mt-0.5" />
                )}

                <button
                  type="button"
                  onClick={() => onSelect(conv)}
                  className="flex-1 min-w-0 text-left cursor-pointer space-y-0.5"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-ink truncate">
                      {conv.title}
                    </span>
                    <span className="text-[11px] text-ink-muted shrink-0 tabular-nums">
                      {formatRelativeTime(conv.lastMessageAtIso)}
                    </span>
                  </div>

                  <p className="text-[11px] text-ink-muted truncate">
                    {[
                      leadIdentity?.name,
                      conv.participantAgentIds.length > 1
                        ? `+${conv.participantAgentIds.length - 1}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  </p>

                  {conv.contextType === 'property' && conv.propertyTitle && (
                    <div className="inline-flex items-center gap-1 text-[11px] text-brand-ink max-w-full">
                      <Building2 className="h-3 w-3 shrink-0" />
                      <span className="truncate">{conv.propertyTitle}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <p className="text-xs text-ink-secondary truncate flex-1">
                      {conv.lastMessagePreview || 'Sem mensagens ainda'}
                    </p>
                    {typeof conv.unreadCount === 'number' && conv.unreadCount > 0 && !isSelected && (
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white shrink-0 tabular-nums">
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleArchive(conv)}
                  title={conv.archived ? 'Restaurar conversa' : 'Arquivar conversa'}
                  aria-label={conv.archived ? 'Restaurar conversa' : 'Arquivar conversa'}
                  className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface opacity-60 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                >
                  {conv.archived ? (
                    <ArchiveRestore className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
