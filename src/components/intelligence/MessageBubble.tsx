import { AlertCircle, CheckCircle2, FileText, Paperclip, RotateCcw } from 'lucide-react';
import { getAgentIdentity } from '../../agents/identities';
import type { AgentConversationMessage } from '../../types/agents';
import { AgentAvatar, HumanAvatar } from './AgentAvatar';
import { MarkdownRenderer } from './MarkdownRenderer';

function formatMessageTime(ts: unknown): string {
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

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface MessageBubbleProps {
  message: AgentConversationMessage;
  onRetry?: (message: AgentConversationMessage) => void;
  onOpenActivity?: (projectId: string) => void;
}

export function MessageBubble({ message, onRetry, onOpenActivity }: MessageBubbleProps) {
  const isHuman = message.senderType === 'human';
  const isSystem = message.senderType === 'system';
  const identity = message.senderType === 'agent' ? getAgentIdentity(message.senderId) : null;
  const displayName = identity ? identity.name : message.senderName;
  const displayRole = identity ? identity.roleTitle : message.senderRole;
  const timestamp = formatMessageTime(message.createdAt);

  if (isSystem) {
    return (
      <div className="flex justify-center py-1">
        <div className="inline-flex max-w-[90%] items-center gap-2 rounded-full bg-surface-subtle px-3 py-1.5 text-xs text-ink-muted">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{message.content}</span>
          {timestamp && <span className="shrink-0 tabular-nums">· {timestamp}</span>}
        </div>
      </div>
    );
  }

  return (
    <article className={`flex w-full min-w-0 items-start gap-3 ${isHuman ? 'flex-row-reverse' : 'flex-row'}`}>
      <div className="shrink-0 pt-0.5">
        {isHuman ? (
          <HumanAvatar name={displayName} size="sm" />
        ) : (
          <AgentAvatar agentId={message.senderId} size="sm" />
        )}
      </div>

      <div className={`flex min-w-0 flex-col ${isHuman ? 'w-fit max-w-[82%] items-end' : 'flex-1 items-start'}`}>
        <div className={`mb-2 flex max-w-full flex-wrap items-baseline gap-x-2 gap-y-0.5 px-0.5 ${isHuman ? 'justify-end' : 'justify-start'}`}>
          <span className="text-[13px] font-semibold text-ink">{displayName}</span>
          {displayRole && !isHuman && (
            <span className="text-xs text-ink-muted">{displayRole}</span>
          )}
          {timestamp && (
            <span className="text-[11px] text-ink-muted tabular-nums">{timestamp}</span>
          )}
        </div>

        <div
          className={`min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-[14px] leading-7 ${
            isHuman
              ? 'rounded-2xl rounded-tr-sm bg-brand px-4 py-3 text-white'
              : message.status === 'error'
                ? 'w-full rounded-lg border-l-2 border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-4 py-3 text-[var(--status-error-fg)]'
                : 'w-full px-0.5 py-0.5 text-ink'
          }`}
        >
          {message.status === 'processing' ? (
            <p className="text-sm italic text-ink-secondary">{message.content}</p>
          ) : (
            <MarkdownRenderer content={message.content} isOnBrand={isHuman} />
          )}

          {message.attachments && message.attachments.length > 0 && (
            <div className={`mt-3 space-y-1.5 border-t pt-2.5 ${isHuman ? 'border-white/25' : 'border-line'}`}>
              {message.attachments.map((att) => (
                <div
                  key={att.id}
                  className={`flex min-w-0 items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${
                    isHuman
                      ? 'bg-white/15 text-white'
                      : 'bg-surface-subtle text-ink-secondary'
                  }`}
                >
                  {att.mimeType.startsWith('image/') ? (
                    <Paperclip className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1 truncate font-medium">{att.name}</span>
                  <span className="shrink-0 opacity-75 tabular-nums">{formatFileSize(att.sizeBytes)}</span>
                </div>
              ))}
            </div>
          )}

          {message.linkedProjectId && onOpenActivity && (
            <div className={`mt-3 border-t pt-2.5 ${isHuman ? 'border-white/25' : 'border-line'}`}>
              <button
                type="button"
                onClick={() => onOpenActivity(message.linkedProjectId!)}
                className={`text-xs font-medium underline underline-offset-2 cursor-pointer ${
                  isHuman ? 'text-white' : 'text-brand-ink'
                }`}
              >
                Acompanhar etapas deste trabalho
              </button>
            </div>
          )}

          {message.status === 'error' && (
            <div className="mt-2 flex items-center gap-2 text-xs">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{message.errorMessage || 'Não foi possível concluir o envio.'}</span>
              {onRetry && (
                <button
                  type="button"
                  onClick={() => onRetry(message)}
                  className="ml-1 inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Tentar novamente
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
