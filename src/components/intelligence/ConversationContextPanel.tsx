import {
  Activity,
  Building2,
  Check,
  ExternalLink,
  FileText,
  Paperclip,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { getAgentIdentity } from '../../agents/identities';
import { AGENT_TASK_STATUS_LABELS } from '../../types/agents';
import type {
  AgentApproval,
  AgentConversation,
  AgentConversationMessage,
  AgentProject,
  AgentRecord,
  AgentTaskEvent,
  AgentTaskRecord,
} from '../../types/agents';
import type { Property, TechnicalJob } from '../../types/domain';
import { AgentAvatar } from './AgentAvatar';

interface ConversationContextPanelProps {
  conversation: AgentConversation | null;
  property?: Property;
  linkedJobs: TechnicalJob[];
  agents: AgentRecord[];
  projects: AgentProject[];
  tasks: AgentTaskRecord[];
  approvals: AgentApproval[];
  events: AgentTaskEvent[];
  messages: AgentConversationMessage[];
  canManageParticipants: boolean;
  onClose: () => void;
  onToggleParticipant: (agentId: string) => void;
  onOpenPropertyDossier?: (property: Property) => void;
  onOpenActivity?: (projectId: string) => void;
  onOpenApprovals?: () => void;
  onOpenHistory?: () => void;
}

function formatShortDate(ts: unknown): string {
  if (!ts) return '';
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed)
      ? new Date(parsed).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  }
  const secs = (ts as { seconds?: number })?.seconds;
  if (typeof secs === 'number') {
    return new Date(secs * 1000).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return '';
}

export function ConversationContextPanel({
  conversation,
  property,
  linkedJobs,
  agents,
  projects,
  tasks,
  approvals,
  events,
  messages,
  canManageParticipants,
  onClose,
  onToggleParticipant,
  onOpenPropertyDossier,
  onOpenActivity,
  onOpenApprovals,
  onOpenHistory,
}: ConversationContextPanelProps) {
  const hiredAgents = agents.filter((a) => a.status === 'hired');
  const participantIds = conversation?.participantAgentIds ?? [];

  const linkedProjectIds = new Set<string>(
    messages.map((m) => m.linkedProjectId).filter((id): id is string => Boolean(id)),
  );
  if (property) {
    for (const p of projects) {
      if (p.propertyId === property.id) linkedProjectIds.add(p.projectId);
    }
  }
  const relatedProjects = projects.filter((p) => linkedProjectIds.has(p.projectId));
  const relatedTasks = tasks.filter(
    (t) =>
      linkedProjectIds.has(t.projectId) ||
      (property ? relatedProjects.some((p) => p.projectId === t.projectId) : false),
  );
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');

  const conversationAttachments = messages.flatMap((m) =>
    (m.attachments ?? []).map((att) => ({ ...att, senderName: m.senderName })),
  );

  const recentEvents = events
    .filter((ev) => (relatedProjects.length > 0 ? linkedProjectIds.has(ev.projectId) : true))
    .slice(0, 6);

  return (
    <aside
      aria-label="Contexto da conversa"
      className="flex flex-col h-full w-full lg:w-80 shrink-0 bg-surface border-l border-line overflow-hidden"
    >
      <div className="h-14 shrink-0 px-4 border-b border-line flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink truncate">Detalhes e contexto</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel contextual"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-line">
        {/* Property / Jobs Context */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Building2 className="h-3.5 w-3.5 text-ink-muted" />
            <span>Vínculo operacional</span>
          </div>
          {property ? (
            <div className="space-y-2">
              <div>
                <p className="text-sm font-medium text-ink">{property.title}</p>
                <p className="text-xs text-ink-muted mt-0.5">
                  {[property.code, property.propertyType, property.city && property.state ? `${property.city}/${property.state}` : property.city]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              {linkedJobs.length > 0 && (
                <ul className="space-y-1 text-xs text-ink-secondary">
                  {linkedJobs.slice(0, 3).map((job) => (
                    <li key={job.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{job.title}</span>
                      <span className="text-[11px] text-ink-muted shrink-0 capitalize">
                        {job.status.replace(/_/g, ' ')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {onOpenPropertyDossier && (
                <button
                  type="button"
                  onClick={() => onOpenPropertyDossier(property)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-ink hover:underline cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir dossiê do imóvel
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs text-ink-muted leading-relaxed">
              Conversa de escopo geral da organização. Selecione um imóvel no cabeçalho para vincular análises, dossiês e pesquisas.
            </p>
          )}
        </section>

        {/* Approvals Summary */}
        <section className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <ShieldCheck className="h-3.5 w-3.5 text-ink-muted" />
              <span>Aprovações pendentes</span>
            </div>
            <span className="text-xs font-semibold tabular-nums text-ink-secondary">
              {pendingApprovals.length}
            </span>
          </div>
          {pendingApprovals.length === 0 ? (
            <p className="text-xs text-ink-muted">Nenhuma decisão aguardando aprovação.</p>
          ) : (
            <div className="space-y-1.5">
              {pendingApprovals.slice(0, 2).map((apr) => (
                <p key={apr.approvalId} className="text-xs text-ink-secondary truncate">
                  {apr.title}
                </p>
              ))}
              {onOpenApprovals && (
                <button
                  type="button"
                  onClick={onOpenApprovals}
                  className="text-xs font-medium text-brand-ink hover:underline cursor-pointer"
                >
                  Revisar aprovações
                </button>
              )}
            </div>
          )}
        </section>

        {/* Delegated Tasks */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Activity className="h-3.5 w-3.5 text-ink-muted" />
              <span>Tarefas delegadas</span>
            </div>
            <span className="text-xs font-semibold tabular-nums text-ink-secondary">
              {relatedTasks.length}
            </span>
          </div>
          {relatedTasks.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Nenhuma tarefa vinculada a esta conversa ainda.
            </p>
          ) : (
            <ul className="space-y-2">
              {relatedTasks.slice(0, 5).map((task) => {
                const owner = getAgentIdentity(task.agentId);
                return (
                  <li key={task.taskId} className="flex items-start gap-2 text-xs">
                    <AgentAvatar agentId={task.agentId} size="xs" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink truncate">{task.title}</p>
                      <p className="text-[11px] text-ink-muted">
                        {owner.name} · {AGENT_TASK_STATUS_LABELS[task.status]}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {relatedProjects.length > 0 && onOpenActivity && (
            <button
              type="button"
              onClick={() => onOpenActivity(relatedProjects[0].projectId)}
              className="text-xs font-medium text-brand-ink hover:underline cursor-pointer"
            >
              Ver todas as atividades
            </button>
          )}
        </section>

        {/* Attachments */}
        <section className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Paperclip className="h-3.5 w-3.5 text-ink-muted" />
              <span>Anexos da conversa</span>
            </div>
            <span className="text-xs font-semibold tabular-nums text-ink-secondary">
              {conversationAttachments.length}
            </span>
          </div>
          {conversationAttachments.length === 0 ? (
            <p className="text-xs text-ink-muted">Nenhum arquivo anexado nesta conversa.</p>
          ) : (
            <ul className="space-y-1.5">
              {conversationAttachments.slice(0, 6).map((att) => (
                <li key={att.id} className="flex items-center gap-2 text-xs text-ink-secondary">
                  <FileText className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                  <span className="truncate flex-1">{att.name}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Participants Management */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Users className="h-3.5 w-3.5 text-ink-muted" />
              <span>Participantes</span>
            </div>
            <span className="text-xs font-semibold tabular-nums text-ink-secondary">
              {participantIds.length}
            </span>
          </div>
          {!canManageParticipants && (
            <p className="text-[11px] text-ink-muted">
              Visualização dos especialistas participantes desta conversa.
            </p>
          )}
          <div className="space-y-1">
            {hiredAgents.map((ag) => {
              const identity = getAgentIdentity(ag.id);
              const joined = participantIds.includes(ag.id);
              return (
                <button
                  key={ag.id}
                  type="button"
                  disabled={!canManageParticipants || !conversation}
                  onClick={() => onToggleParticipant(ag.id)}
                  className={`w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
                    joined ? 'bg-brand-soft' : 'hover:bg-surface-hover'
                  } disabled:cursor-default cursor-pointer`}
                >
                  <AgentAvatar agentId={ag.id} size="xs" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-ink truncate">{identity.name}</p>
                    <p className="text-[11px] text-ink-muted truncate">{identity.roleTitle}</p>
                  </div>
                  {joined && <Check className="h-3.5 w-3.5 text-brand shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>

        {/* Recent Activity */}
        <section className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">Atividades recentes</span>
            {onOpenHistory && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="text-[11px] font-medium text-brand-ink hover:underline cursor-pointer"
              >
                Histórico
              </button>
            )}
          </div>
          {recentEvents.length === 0 ? (
            <p className="text-xs text-ink-muted">Nenhuma atividade registrada ainda.</p>
          ) : (
            <ul className="space-y-2">
              {recentEvents.map((ev) => {
                const actor = getAgentIdentity(ev.agentId);
                return (
                  <li key={ev.eventId} className="flex items-start gap-2 text-xs">
                    <AgentAvatar agentId={ev.agentId} size="xs" />
                    <div className="min-w-0 flex-1">
                      <p className="text-ink-secondary leading-snug">{ev.summary}</p>
                      <p className="text-[11px] text-ink-muted tabular-nums mt-0.5">
                        {actor.name} · {formatShortDate(ev.createdAt)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </aside>
  );
}
