import {
  ArrowLeft,
  Building2,
  Loader2,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHIEF_OF_STAFF_ID, HUMAN_AUTHORITY_ID, TECHNICAL_DIRECTOR_ID } from '../../agents/catalog';
import { getAgentIdentity } from '../../agents/identities';
import {
  DEFAULT_CONVERSATION_PARTICIPANTS,
  createAgentConversation,
  fetchOlderConversationMessages,
  markConversationRead,
  postConversationMessage,
  requestAgentChat,
  requestOperationalChat,
  setAgentConversationArchived,
  subscribeAgentConversations,
  subscribeConversationMessages,
  updateConversationParticipants,
} from '../../lib/agentService';
import {
  executeBusinessOperation,
  type AmbiguousCandidate,
  type BusinessOperationRequest,
} from '../../lib/businessOperations';
import { getCurrentAuthUserSync } from '../../lib/supabase';
import { toUserFriendlyError } from '../../lib/userMessages';
import type {
  AgentApproval,
  AgentConversation,
  AgentConversationMessage,
  AgentProject,
  AgentRecord,
  AgentTaskEvent,
  AgentTaskRecord,
  ConversationAttachment,
} from '../../types/agents';
import type { MemberRole, Property, TechnicalJob } from '../../types/domain';
import { AgentAvatar } from './AgentAvatar';
import { ConversationContextPanel } from './ConversationContextPanel';
import { ConversationSidebar } from './ConversationSidebar';
import { MessageBubble } from './MessageBubble';
import { MessageComposer } from './MessageComposer';
import { extractMentionedAgentIds } from './MentionPicker';

const QUICK_STARTERS = [
  'Resuma as pendências deste imóvel.',
  'Quais documentos ainda faltam no dossiê?',
  'Como estão as pesquisas de comparáveis?',
  'Explique o estágio atual da avaliação.',
];

interface ChatWorkspaceProps {
  orgId: string;
  currentUserName: string;
  userRole?: MemberRole;
  canWrite: boolean;
  canManageParticipants: boolean;
  properties?: Property[];
  selectedPropertyId?: string;
  onChangePropertyId?: (propertyId: string) => void;
  activeProperty?: Property;
  jobs?: TechnicalJob[];
  agents: AgentRecord[];
  projects: AgentProject[];
  tasks?: AgentTaskRecord[];
  approvals?: AgentApproval[];
  events?: AgentTaskEvent[];
  pendingApprovalsCount: number;
  compact?: boolean;
  requestedMentionAgentId?: string | null;
  onClearRequestedMention?: () => void;
  onOpenPropertyDossier?: (property: Property) => void;
  onStartWorkflow?: (prompt: string, conversationId: string) => Promise<string | null>;
  onOpenActivity?: (projectId: string) => void;
  onOpenApprovals?: () => void;
  onOpenHistory?: () => void;
}

export function ChatWorkspace({
  orgId,
  currentUserName,
  userRole = 'profissional',
  canWrite,
  canManageParticipants,
  properties = [],
  selectedPropertyId = '',
  onChangePropertyId,
  activeProperty,
  jobs = [],
  agents,
  projects,
  tasks = [],
  approvals = [],
  events = [],
  pendingApprovalsCount,
  compact = false,
  requestedMentionAgentId,
  onClearRequestedMention,
  onOpenPropertyDossier,
  onStartWorkflow,
  onOpenActivity,
  onOpenApprovals,
  onOpenHistory,
}: ChatWorkspaceProps) {
  const [conversations, setConversations] = useState<AgentConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [desktopListOpen, setDesktopListOpen] = useState(true);
  const [contextPanelOpen, setContextPanelOpen] = useState(false);

  const [messages, setMessages] = useState<AgentConversationMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<AgentConversationMessage[]>([]);
  const [oldestDoc, setOldestDoc] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [creatingConv, setCreatingConv] = useState(false);
  const [sending, setSending] = useState(false);
  const [processingLabel, setProcessingLabel] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    kind: 'confirm' | 'select';
    request: BusinessOperationRequest;
    agentId: string;
    message: string;
    candidates?: AmbiguousCandidate[];
    confirmationSummary?: string;
  } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevConvIdRef = useRef<string | null>(null);

  useEffect(() => {
    return subscribeAgentConversations(
      orgId,
      (items) => {
        setConversations(items);
        setActiveConvId((prev) => {
          if (prev && items.some((c) => c.conversationId === prev)) return prev;
          const scoped = activeProperty
            ? items.find((c) => !c.archived && c.propertyId === activeProperty.id)
            : items.find((c) => !c.archived);
          return scoped?.conversationId ?? null;
        });
      },
      (err) => {
        setLocalError(toUserFriendlyError(err, 'Não foi possível carregar suas conversas agora.'));
      },
    );
  }, [orgId, activeProperty?.id]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.conversationId === activeConvId) ?? null,
    [conversations, activeConvId],
  );

  // Strict conversation isolation when switching or creating conversations
  useEffect(() => {
    if (prevConvIdRef.current !== activeConvId) {
      prevConvIdRef.current = activeConvId;
      setOlderMessages([]);
      setOldestDoc(null);
      setHasMore(false);
      setPendingAction(null);
      setLocalError(null);
      setProcessingLabel(null);
      isNearBottomRef.current = true;
    }
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    void markConversationRead(orgId, activeConvId);
    return subscribeConversationMessages(
      orgId,
      activeConvId,
      35,
      (items, oldest, more) => {
        setMessages(items);
        setOldestDoc((prev) => prev ?? oldest);
        setHasMore((prev) => (olderMessages.length > 0 ? prev : more));
      },
      (err) => {
        setLocalError(toUserFriendlyError(err, 'Não foi possível carregar as mensagens.'));
      },
    );
  }, [orgId, activeConvId]);

  const combinedMessages = useMemo(() => {
    const map = new Map<string, AgentConversationMessage>();
    for (const m of olderMessages) map.set(m.messageId, m);
    for (const m of messages) map.set(m.messageId, m);
    return Array.from(map.values());
  }, [olderMessages, messages]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (isNearBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [combinedMessages.length, processingLabel]);

  const handleLoadOlder = async () => {
    if (!activeConvId || !oldestDoc || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await fetchOlderConversationMessages(orgId, activeConvId, oldestDoc, 30);
      setOlderMessages((prev) => [...page.items, ...prev]);
      setOldestDoc(page.oldestCursor);
      setHasMore(page.hasMore);
    } catch (err) {
      console.error('Erro ao carregar mensagens anteriores:', err);
      setLocalError(toUserFriendlyError(err, 'Não foi possível carregar mensagens anteriores.'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleCreateConversation = useCallback(
    async (extraParticipantIds: string[] = []): Promise<AgentConversation | null> => {
      if (!canWrite) {
        setLocalError('Seu perfil está em modo de leitura e não pode criar novas conversas.');
        return null;
      }
      setCreatingConv(true);
      setLocalError(null);
      setPendingAction(null);
      setProcessingLabel(null);
      try {
        const participantSet = Array.from(
          new Set([...DEFAULT_CONVERSATION_PARTICIPANTS, ...extraParticipantIds]),
        );
        const created = await createAgentConversation({
          orgId,
          contextType: activeProperty ? 'property' : 'general',
          propertyId: activeProperty?.id,
          propertyTitle: activeProperty
            ? `${activeProperty.code ? `${activeProperty.code} — ` : ''}${activeProperty.title}`
            : undefined,
          participantAgentIds: participantSet,
          createdByName: currentUserName,
        });
        setActiveConvId(created.conversationId);
        setMobileShowThread(true);
        setOlderMessages([]);
        setOldestDoc(null);
        setHasMore(false);
        setMessages([]);
        return created;
      } catch (err) {
        console.error('Erro ao criar conversa:', err);
        setLocalError(toUserFriendlyError(err, 'Não foi possível iniciar uma nova conversa.'));
        return null;
      } finally {
        setCreatingConv(false);
      }
    },
    [orgId, activeProperty, currentUserName, canWrite],
  );

  // Support launching a conversation directly with a specialist from the Team view
  useEffect(() => {
    if (!requestedMentionAgentId || !canWrite) return;
    const targetAgentId = requestedMentionAgentId;
    onClearRequestedMention?.();
    void handleCreateConversation([targetAgentId]);
  }, [requestedMentionAgentId, canWrite, onClearRequestedMention, handleCreateConversation]);

  const handleToggleArchive = async (conv: AgentConversation) => {
    try {
      await setAgentConversationArchived(orgId, conv.conversationId, !conv.archived);
      if (!conv.archived && conv.conversationId === activeConvId) {
        setActiveConvId(null);
        setMobileShowThread(false);
      }
    } catch (err) {
      console.error('Erro ao arquivar conversa:', err);
      setLocalError(toUserFriendlyError(err, 'Não foi possível atualizar esta conversa.'));
    }
  };

  const handleToggleParticipant = async (agentId: string) => {
    if (!activeConversation || !canManageParticipants) return;
    const current = activeConversation.participantAgentIds;
    const exists = current.includes(agentId);
    if (exists && current.length <= 1) return;
    const next = exists ? current.filter((id) => id !== agentId) : [...current, agentId];
    try {
      await updateConversationParticipants(orgId, activeConversation.conversationId, next);
      const identity = getAgentIdentity(agentId);
      await postConversationMessage({
        orgId,
        conversationId: activeConversation.conversationId,
        propertyId: activeConversation.propertyId,
        senderType: 'system',
        senderId: 'system',
        senderName: 'Equipe',
        content: exists
          ? `${identity.name} (${identity.roleTitle}) saiu da conversa.`
          : `${identity.name} (${identity.roleTitle}) entrou na conversa.`,
      });
    } catch (err) {
      console.error('Erro ao atualizar participantes:', err);
      setLocalError(toUserFriendlyError(err, 'Não foi possível alterar os participantes agora.'));
    }
  };

  const handleSendMessage = async (params: {
    text: string;
    attachments: ConversationAttachment[];
  }): Promise<boolean> => {
    if (!canWrite) {
      setLocalError('Seu perfil está em modo de leitura e não pode enviar mensagens.');
      return false;
    }
    setSending(true);
    setLocalError(null);
    isNearBottomRef.current = true;

    try {
      let targetConv = activeConversation;
      let isFirstMessage = combinedMessages.length === 0;
      if (!targetConv) {
        targetConv = await handleCreateConversation();
        isFirstMessage = true;
      }
      if (!targetConv) return false;

      const mentionedIds = extractMentionedAgentIds(params.text, agents);
      const contentToSend =
        params.text ||
        (params.attachments.length > 0
          ? `Enviei ${params.attachments.length} arquivo(s) para análise.`
          : '');

      await postConversationMessage({
        orgId,
        conversationId: targetConv.conversationId,
        propertyId: targetConv.propertyId,
        senderType: 'human',
        senderId: HUMAN_AUTHORITY_ID,
        senderName: currentUserName,
        content: contentToSend,
        mentionedAgentIds: mentionedIds,
        attachments: params.attachments,
        updateTitleFromFirstMessage: isFirstMessage && Boolean(params.text.trim()),
      });

      const newParticipants = mentionedIds.filter(
        (id) => !targetConv!.participantAgentIds.includes(id),
      );
      if (newParticipants.length > 0) {
        await updateConversationParticipants(orgId, targetConv.conversationId, [
          ...targetConv.participantAgentIds,
          ...newParticipants,
        ]);
      }

      const responderId = mentionedIds.length > 0 ? mentionedIds[0] : CHIEF_OF_STAFF_ID;
      const responderIdentity = getAgentIdentity(responderId);
      setProcessingLabel(`${responderIdentity.name} está preparando uma resposta...`);

      const currentUid = getCurrentAuthUserSync()?.uid ?? '';
      let handledByOperations = false;
      if (currentUid && params.text.trim().length > 0 && params.attachments.length === 0) {
        try {
          const opInterp = await requestOperationalChat({
            orgId,
            message: contentToSend,
            activeProperty: activeProperty
              ? { id: activeProperty.id, title: activeProperty.title }
              : undefined,
          });
          if (opInterp.intent) {
            const routedAgentId =
              mentionedIds.length > 0 ? mentionedIds[0] : opInterp.routedAgentId || responderId;
            const routedIdentity = getAgentIdentity(routedAgentId);
            const rawPayload = opInterp.intent.payload ?? {};
            const targetIdFromActive =
              typeof rawPayload.__activePropertyId === 'string'
                ? rawPayload.__activePropertyId
                : undefined;
            const cleanPayload: Record<string, unknown> = { ...rawPayload };
            delete cleanPayload.__activePropertyId;

            const opReq: BusinessOperationRequest = {
              orgId,
              domain: opInterp.intent.domain,
              action: opInterp.intent.action as BusinessOperationRequest['action'],
              targetId: targetIdFromActive,
              targetQuery: opInterp.intent.targetQuery,
              payload: cleanPayload,
            };

            const opRes = await executeBusinessOperation(opReq, {
              userOrgId: orgId,
              userId: currentUid,
              userName: currentUserName,
              role: userRole,
              agentId: routedAgentId,
              origin: 'chat',
            });

            if (opRes.status === 'needs_confirmation') {
              setPendingAction({
                kind: 'confirm',
                request: opReq,
                agentId: routedAgentId,
                message: opRes.message,
                confirmationSummary: opRes.confirmationSummary,
              });
            } else if (opRes.status === 'ambiguous' && opRes.candidates && opRes.candidates.length > 0) {
              setPendingAction({
                kind: 'select',
                request: opReq,
                agentId: routedAgentId,
                message: opRes.message,
                candidates: opRes.candidates,
              });
            } else {
              setPendingAction(null);
            }

            await postConversationMessage({
              orgId,
              conversationId: targetConv.conversationId,
              propertyId: targetConv.propertyId,
              senderType: 'agent',
              senderId: routedAgentId,
              senderName: routedIdentity.name,
              senderRole: routedIdentity.roleTitle,
              content: opRes.message,
            });
            handledByOperations = true;
          }
        } catch {
          // Fall back gracefully to regular conversational reply
        }
      }

      if (!handledByOperations) {
        const attachContext =
          params.attachments.length > 0
            ? `\n\nArquivos anexados pelo usuário: ${params.attachments.map((a) => a.name).join(', ')}.`
            : '';
        const roleContext =
          mentionedIds.length > 0
            ? `[Respondendo como ${responderIdentity.name}, ${responderIdentity.roleTitle}] `
            : '';

        const res = await requestAgentChat({
          orgId,
          message: `${roleContext}${contentToSend}${attachContext}`,
          propertyTitle: targetConv.propertyTitle,
          summaryCounts: {
            trabalhosEmAndamento: projects.filter((p) => p.status === 'running').length,
            aprovacoesPendentes: pendingApprovalsCount,
            especialistasAtivos: agents.filter((a) => a.status === 'hired').length,
          },
          recentProjects: projects.slice(0, 5).map((p) => p.title),
        });

        await postConversationMessage({
          orgId,
          conversationId: targetConv.conversationId,
          propertyId: targetConv.propertyId,
          senderType: 'agent',
          senderId: responderId,
          senderName: responderIdentity.name,
          senderRole: responderIdentity.roleTitle,
          content: res.reply,
        });

        if (res.providerWarning) {
          setLocalError(toUserFriendlyError(res.providerWarning));
        }
      }
      return true;
    } catch (err) {
      console.error('Erro ao enviar mensagem:', err);
      setLocalError(
        toUserFriendlyError(err, 'Não foi possível enviar sua mensagem agora. Tente novamente.'),
      );
      return false;
    } finally {
      setSending(false);
      setProcessingLabel(null);
    }
  };

  const handleResolvePendingAction = async (opts: {
    confirm?: boolean;
    selectedTargetId?: string;
  }) => {
    if (!pendingAction || !activeConversation) return;
    const currentUid = getCurrentAuthUserSync()?.uid ?? '';
    if (!currentUid) return;
    setSending(true);
    try {
      const nextReq: BusinessOperationRequest = {
        ...pendingAction.request,
        targetId: opts.selectedTargetId ?? pendingAction.request.targetId,
        confirmed: opts.confirm ?? pendingAction.request.confirmed,
      };
      const opRes = await executeBusinessOperation(nextReq, {
        userOrgId: orgId,
        userId: currentUid,
        userName: currentUserName,
        role: userRole,
        agentId: pendingAction.agentId,
        origin: 'chat',
      });
      const identity = getAgentIdentity(pendingAction.agentId);
      if (opRes.status === 'needs_confirmation') {
        setPendingAction({
          kind: 'confirm',
          request: nextReq,
          agentId: pendingAction.agentId,
          message: opRes.message,
          confirmationSummary: opRes.confirmationSummary,
        });
      } else {
        setPendingAction(null);
      }
      await postConversationMessage({
        orgId,
        conversationId: activeConversation.conversationId,
        propertyId: activeConversation.propertyId,
        senderType: 'agent',
        senderId: pendingAction.agentId,
        senderName: identity.name,
        senderRole: identity.roleTitle,
        content: opRes.message,
      });
    } catch (err) {
      setLocalError(toUserFriendlyError(err, 'Não foi possível concluir a ação solicitada.'));
    } finally {
      setSending(false);
    }
  };

  const handleStartStructuredWork = async (params: {
    text: string;
    attachments: ConversationAttachment[];
  }): Promise<boolean> => {
    if (!onStartWorkflow || !params.text.trim()) return false;
    setSending(true);
    setLocalError(null);
    isNearBottomRef.current = true;
    try {
      let targetConv = activeConversation;
      let isFirstMessage = combinedMessages.length === 0;
      if (!targetConv) {
        targetConv = await handleCreateConversation();
        isFirstMessage = true;
      }
      if (!targetConv) return false;

      const mentionedIds = extractMentionedAgentIds(params.text, agents);
      await postConversationMessage({
        orgId,
        conversationId: targetConv.conversationId,
        propertyId: targetConv.propertyId,
        senderType: 'human',
        senderName: currentUserName,
        senderId: HUMAN_AUTHORITY_ID,
        content: params.text,
        mentionedAgentIds: mentionedIds,
        attachments: params.attachments,
        updateTitleFromFirstMessage: isFirstMessage,
      });

      const helena = getAgentIdentity(CHIEF_OF_STAFF_ID);
      setProcessingLabel(
        `${helena.name} e ${getAgentIdentity(TECHNICAL_DIRECTOR_ID).name} estão distribuindo as etapas...`,
      );

      const projectId = await onStartWorkflow(params.text, targetConv.conversationId);
      if (projectId) {
        await postConversationMessage({
          orgId,
          conversationId: targetConv.conversationId,
          propertyId: targetConv.propertyId,
          senderType: 'agent',
          senderId: CHIEF_OF_STAFF_ID,
          senderName: helena.name,
          senderRole: helena.roleTitle,
          content:
            'Organizei sua solicitação e distribuí as etapas para os especialistas responsáveis. Você pode acompanhar o andamento em tempo real ou revisar aprovações pendentes.',
          linkedProjectId: projectId,
        });
      }
      return true;
    } catch (err) {
      console.error('Erro ao distribuir tarefas:', err);
      setLocalError(toUserFriendlyError(err, 'Não foi possível iniciar este trabalho agora.'));
      return false;
    } finally {
      setSending(false);
      setProcessingLabel(null);
    }
  };

  const hiredAgents = useMemo(() => agents.filter((a) => a.status === 'hired'), [agents]);
  const participantIds =
    activeConversation?.participantAgentIds ?? [...DEFAULT_CONVERSATION_PARTICIPANTS];
  const resolvedProperty =
    (activeConversation?.propertyId
      ? properties.find((p) => p.id === activeConversation.propertyId)
      : undefined) ?? activeProperty;
  const linkedJobs = useMemo(
    () => (resolvedProperty ? jobs.filter((j) => j.propertyId === resolvedProperty.id) : []),
    [jobs, resolvedProperty],
  );

  return (
    <div className="flex w-full h-full min-h-0 max-h-full bg-canvas overflow-hidden relative">
      {/* Column 1: Conversations list (collapsible on tablet/desktop, standalone screen on mobile) */}
      <div
        className={`${
          mobileShowThread
            ? desktopListOpen
              ? 'hidden md:block'
              : 'hidden'
            : desktopListOpen
              ? 'block w-full'
              : 'block w-full md:hidden'
        } md:w-[270px] lg:w-[280px] shrink-0 h-full min-h-0`}
      >
        <ConversationSidebar
          conversations={conversations}
          activeConversationId={activeConvId}
          activePropertyId={activeProperty?.id}
          creating={creatingConv}
          onSelect={(conv) => {
            setActiveConvId(conv.conversationId);
            setMobileShowThread(true);
            setLocalError(null);
          }}
          onCreateNew={() => void handleCreateConversation()}
          onToggleArchive={(conv) => void handleToggleArchive(conv)}
        />
      </div>

      {/* Column 2: Active Conversation (expands to fill all remaining width) */}
      <div
        className={`${
          mobileShowThread ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 flex-col h-full min-h-0 overflow-hidden bg-canvas`}
      >
        {/* Compact Conversation Header */}
        <header className="h-14 shrink-0 px-3 sm:px-4 border-b border-line bg-surface flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileShowThread(false)}
              aria-label="Voltar para a lista de conversas"
              className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-hover cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setDesktopListOpen((v) => !v)}
              aria-label={desktopListOpen ? 'Recolher lista de conversas' : 'Mostrar lista de conversas'}
              title={desktopListOpen ? 'Recolher lista de conversas' : 'Mostrar lista de conversas'}
              className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer shrink-0"
            >
              {desktopListOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>

            <div className="flex -space-x-2 shrink-0">
              {participantIds.slice(0, 3).map((id) => (
                <AgentAvatar key={id} agentId={id} size="sm" className="ring-2 ring-surface" />
              ))}
            </div>

            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-ink truncate leading-tight">
                {activeConversation?.title || 'Equipe Técnica BaseTécnica'}
              </p>
              <p className="text-[11px] text-ink-muted truncate inline-flex items-center gap-1 max-w-full">
                {resolvedProperty ? (
                  <>
                    <Building2 className="h-3 w-3 shrink-0" />
                    <span className="truncate">{resolvedProperty.title}</span>
                  </>
                ) : (
                  <span>
                    {participantIds.length}{' '}
                    {participantIds.length === 1
                      ? 'especialista na conversa'
                      : 'especialistas na conversa'}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!compact && onChangePropertyId && properties.length > 0 && (
              <select
                aria-label="Imóvel em contexto"
                value={selectedPropertyId}
                onChange={(e) => onChangePropertyId(e.target.value)}
                className="hidden lg:block h-8 rounded-lg border border-line bg-surface-subtle px-2.5 text-xs text-ink max-w-[190px] truncate focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              >
                <option value="">Organização (geral)</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code ? `${p.code} — ` : ''}
                    {p.title}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={creatingConv}
              onClick={() => void handleCreateConversation()}
              title="Nova conversa independente"
              aria-label="Nova conversa"
              className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-hover cursor-pointer"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setContextPanelOpen((v) => !v)}
              aria-expanded={contextPanelOpen}
              aria-label={contextPanelOpen ? 'Fechar contexto' : 'Abrir contexto'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 h-8 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                contextPanelOpen
                  ? 'border-brand bg-brand-soft text-brand-ink'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-hover'
              }`}
            >
              {contextPanelOpen ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Contexto</span>
            </button>
          </div>
        </header>

        {localError && (
          <div className="px-4 py-2 bg-[var(--status-warning-bg)] border-b border-[var(--status-warning-border)] text-xs text-[var(--status-warning-fg)] flex items-center justify-between gap-2 shrink-0">
            <span>{localError}</span>
            <button
              type="button"
              onClick={() => setLocalError(null)}
              className="cursor-pointer font-medium shrink-0"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Messages scroll stream */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-7 lg:px-10 py-5"
        >
          <div className="w-full max-w-[1180px] mx-auto space-y-7">
            {hasMore && (
              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlder()}
                  className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
                >
                  {loadingOlder ? 'Carregando...' : 'Ver mensagens anteriores'}
                </button>
              </div>
            )}

            {combinedMessages.length === 0 ? (
              <div className="min-h-[360px] flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8 space-y-5">
                <div className="flex -space-x-3">
                  <AgentAvatar agentId={TECHNICAL_DIRECTOR_ID} size="lg" className="ring-4 ring-canvas" />
                  <AgentAvatar agentId={CHIEF_OF_STAFF_ID} size="lg" className="ring-4 ring-canvas" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-lg font-semibold text-ink">
                    Como podemos apoiar seu trabalho hoje?
                  </h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    Converse diretamente com a direção técnica ou digite <strong className="text-ink">@</strong> para chamar qualquer especialista da equipe.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                  {QUICK_STARTERS.map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      disabled={!canWrite || sending}
                      onClick={() => void handleSendMessage({ text: starter, attachments: [] })}
                      className="rounded-lg border border-line bg-surface px-3.5 py-2.5 text-left text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:border-line-strong transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              combinedMessages.map((msg) => (
                <MessageBubble
                  key={msg.messageId}
                  message={msg}
                  onOpenActivity={onOpenActivity}
                />
              ))
            )}

            {processingLabel && (
              <div className="flex items-center gap-2 text-xs text-ink-muted px-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                <span>{processingLabel}</span>
              </div>
            )}
          </div>
        </div>

        {/* Interactive Confirmation / Disambiguation Card */}
        {pendingAction && (
          <div className="px-3 sm:px-6 lg:px-8 pb-2 shrink-0">
            <div className="w-full max-w-[1180px] mx-auto rounded-xl border border-[var(--accent-primary)]/40 bg-surface p-3 shadow-sm space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-ink">
                  {pendingAction.kind === 'confirm'
                    ? 'Confirmação necessária para ação crítica'
                    : 'Selecione o registro correto'}
                </p>
                <button
                  type="button"
                  onClick={() => setPendingAction(null)}
                  className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
              <p className="text-xs text-ink-secondary">
                {pendingAction.confirmationSummary ?? pendingAction.message}
              </p>
              {pendingAction.kind === 'confirm' ? (
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => setPendingAction(null)}
                    className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover cursor-pointer"
                  >
                    Não executar
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void handleResolvePendingAction({ confirm: true })}
                    className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    Confirmar e executar
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {(pendingAction.candidates ?? []).map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      disabled={sending}
                      onClick={() => void handleResolvePendingAction({ selectedTargetId: cand.id })}
                      className="rounded-lg border border-line bg-canvas px-3 py-2 text-left hover:bg-surface-hover transition-colors cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-ink truncate">{cand.label}</p>
                      {cand.detail && (
                        <p className="text-[11px] text-ink-muted truncate">{cand.detail}</p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Sticky bottom composer */}
        <div className="shrink-0 bg-surface border-t border-line">
          <div className="w-full max-w-[1180px] mx-auto px-4 sm:px-7 lg:px-10">
            <MessageComposer
              agents={hiredAgents}
              disabled={!canWrite}
              sending={sending}
              onSendMessage={handleSendMessage}
              onStartStructuredWork={onStartWorkflow ? handleStartStructuredWork : undefined}
            />
          </div>
        </div>
      </div>

      {/* Column 3: Optional Contextual Panel (CLOSED by default; inline on lg+, overlay drawer on mobile/tablet) */}
      {contextPanelOpen && (
        <>
          <div
            className="lg:hidden fixed inset-0 z-40 bg-[var(--bg-overlay)]"
            aria-hidden="true"
            onClick={() => setContextPanelOpen(false)}
          />
          <div className="fixed inset-y-0 right-0 z-50 w-full max-w-xs lg:static lg:z-auto lg:w-80 lg:max-w-none shrink-0 h-full shadow-2xl lg:shadow-none">
            <ConversationContextPanel
              conversation={activeConversation}
              property={resolvedProperty}
              linkedJobs={linkedJobs}
              agents={agents}
              projects={projects}
              tasks={tasks}
              approvals={approvals}
              events={events}
              messages={combinedMessages}
              canManageParticipants={canManageParticipants}
              onClose={() => setContextPanelOpen(false)}
              onToggleParticipant={(agentId) => void handleToggleParticipant(agentId)}
              onOpenPropertyDossier={onOpenPropertyDossier}
              onOpenActivity={onOpenActivity}
              onOpenApprovals={onOpenApprovals}
              onOpenHistory={onOpenHistory}
            />
          </div>
        </>
      )}
    </div>
  );
}
