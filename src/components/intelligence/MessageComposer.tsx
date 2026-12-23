import { AtSign, Loader2, Paperclip, Play, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getAgentIdentity } from '../../agents/identities';
import type { AgentRecord, ConversationAttachment } from '../../types/agents';
import { MentionPicker, extractMentionToken } from './MentionPicker';

const ACCEPTED_FILE_TYPES = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp';
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

interface MessageComposerProps {
  agents: ReadonlyArray<AgentRecord>;
  disabled?: boolean;
  sending?: boolean;
  placeholder?: string;
  onSendMessage: (params: {
    text: string;
    attachments: ConversationAttachment[];
  }) => Promise<boolean>;
  onStartStructuredWork?: (params: {
    text: string;
    attachments: ConversationAttachment[];
  }) => Promise<boolean>;
}

export function MessageComposer({
  agents,
  disabled = false,
  sending = false,
  placeholder = 'Escreva sua mensagem ou digite @ para chamar um especialista...',
  onSendMessage,
  onStartStructuredWork,
}: MessageComposerProps) {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<ConversationAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submitLockRef = useRef(false);

  // Auto-resize textarea up to comfortable height
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const handleTextChange = (value: string) => {
    setText(value);
    setMentionQuery(extractMentionToken(value));
  };

  const handleSelectMention = (agent: AgentRecord) => {
    const identity = getAgentIdentity(agent.id);
    const updated = text.replace(
      /(?:^|\s)@([a-zA-ZÀ-ÿ0-9_\s]{0,24})$/,
      (match) => {
        const leadingSpace = match.startsWith(' ') ? ' ' : '';
        return `${leadingSpace}@${identity.name} `;
      },
    );
    setText(updated);
    setMentionQuery(null);
    textareaRef.current?.focus();
  };

  const handleAddFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachError(null);
    const added: ConversationAttachment[] = [];
    for (const file of Array.from(files)) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setAttachError(`O arquivo "${file.name}" ultrapassa o limite de 10 MB.`);
        continue;
      }
      if (attachments.length + added.length >= 5) {
        setAttachError('Você pode anexar até 5 arquivos por mensagem.');
        break;
      }
      added.push({
        id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        storageBackend: 'metadata_only',
      });
    }
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const triggerSend = async (asWork: boolean) => {
    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || disabled || sending || submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    try {
      const ok =
        asWork && onStartStructuredWork
          ? await onStartStructuredWork({ text: trimmed, attachments })
          : await onSendMessage({ text: trimmed, attachments });
      // Clear composer ONLY after confirmed send
      if (ok) {
        setText('');
        setAttachments([]);
        setMentionQuery(null);
        setAttachError(null);
        if (textareaRef.current) textareaRef.current.style.height = 'auto';
      }
    } finally {
      submitLockRef.current = false;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && mentionQuery !== null) {
      setMentionQuery(null);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void triggerSend(false);
    }
  };

  const canSubmit = !disabled && !sending && (text.trim().length > 0 || attachments.length > 0);

  return (
    <div className="relative bg-surface px-3 py-2.5 sm:px-6 sm:py-3">
      {mentionQuery !== null && (
        <MentionPicker
          query={mentionQuery}
          agents={agents}
          onSelect={handleSelectMention}
          onClose={() => setMentionQuery(null)}
        />
      )}

      {attachError && (
        <div className="mb-2 rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3 py-1.5 text-xs text-[var(--status-error-fg)] flex items-center justify-between gap-2">
          <span>{attachError}</span>
          <button type="button" onClick={() => setAttachError(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {attachments.map((att) => (
            <span
              key={att.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-2.5 py-1 text-xs text-ink-secondary max-w-full"
            >
              <Paperclip className="h-3 w-3 shrink-0" />
              <span className="truncate max-w-[180px]">{att.name}</span>
              <button
                type="button"
                onClick={() => removeAttachment(att.id)}
                aria-label={`Remover ${att.name}`}
                className="text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-xl border border-line-strong bg-[var(--bg-input)] p-2 focus-within:ring-2 focus-within:ring-[var(--focus-ring)] focus-within:border-[var(--focus-ring)]">
        <textarea
          ref={textareaRef}
          rows={1}
          disabled={disabled || sending}
          value={text}
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Mensagem"
          className="w-full resize-none bg-transparent px-1.5 py-1 text-[15px] text-ink placeholder:text-[var(--text-placeholder)] focus:outline-none disabled:opacity-60 leading-relaxed max-h-40"
        />

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={disabled || sending}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Anexar arquivo"
              title="Anexar documento ou imagem (PDF, Office, imagem até 10 MB)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_FILE_TYPES}
              onChange={(e) => handleAddFiles(e.target.files)}
              className="hidden"
            />

            <button
              type="button"
              disabled={disabled || sending}
              onClick={() => {
                const next = text.endsWith(' ') || text.length === 0 ? `${text}@` : `${text} @`;
                handleTextChange(next);
                textareaRef.current?.focus();
              }}
              aria-label="Mencionar especialista"
              title="Chamar um especialista com @"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-hover transition-colors disabled:opacity-50 cursor-pointer"
            >
              <AtSign className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {onStartStructuredWork && (
              <button
                type="button"
                disabled={!canSubmit}
                onClick={() => void triggerSend(true)}
                title="Criar um plano de etapas e distribuir para os especialistas"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 h-8 text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-45 cursor-pointer transition-colors"
              >
                <Play className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Distribuir tarefas</span>
              </button>
            )}

            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => void triggerSend(false)}
              aria-label="Enviar mensagem"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 h-8 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-45 cursor-pointer transition-colors"
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Enviar</span>
            </button>
          </div>
        </div>
      </div>

      <p className="mt-1.5 px-1 text-[11px] text-ink-muted hidden sm:block">
        Enter envia · Shift+Enter quebra linha · Digite @ para chamar um especialista
      </p>
    </div>
  );
}
