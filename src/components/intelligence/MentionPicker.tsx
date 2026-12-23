import { getAgentIdentity } from '../../agents/identities';
import type { AgentRecord } from '../../types/agents';
import { AgentAvatar } from './AgentAvatar';

export function extractMentionToken(text: string): string | null {
  const match = text.match(/(?:^|\s)@([a-zA-ZÀ-ÿ0-9_\s]{0,24})$/);
  if (!match) return null;
  // Ignore if there are more than 2 words (normal sentence containing '@')
  if (match[1].trim().split(/\s+/).length > 2) return null;
  return match[1];
}

export function extractMentionedAgentIds(
  text: string,
  agents: ReadonlyArray<Pick<AgentRecord, 'id' | 'name'>>,
): string[] {
  const lower = text.toLowerCase();
  const found = new Set<string>();
  for (const agent of agents) {
    const identity = getAgentIdentity(agent.id);
    const fullName = identity.name.toLowerCase();
    const firstName = fullName.split(' ')[0];
    if (
      lower.includes(`@${fullName}`) ||
      (firstName.length >= 3 && new RegExp(`@${firstName}\\b`, 'i').test(text))
    ) {
      found.add(agent.id);
    }
  }
  return Array.from(found);
}

interface MentionPickerProps {
  query: string;
  agents: ReadonlyArray<AgentRecord>;
  onSelect: (agent: AgentRecord) => void;
  onClose: () => void;
}

export function MentionPicker({ query, agents, onSelect, onClose }: MentionPickerProps) {
  const q = query.trim().toLowerCase();
  const matches = agents
    .filter((ag) => ag.status === 'hired')
    .filter((ag) => {
      if (!q) return true;
      const id = getAgentIdentity(ag.id);
      const hay = `${id.name} ${id.roleTitle} ${ag.specialties.join(' ')}`.toLowerCase();
      return hay.includes(q);
    })
    .slice(0, 6);

  if (matches.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Chamar especialista"
      className="absolute bottom-full left-0 right-0 mb-2 z-30 rounded-xl border border-line-strong bg-surface shadow-lg overflow-hidden"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-line bg-surface-subtle text-xs font-medium text-ink-secondary">
        <span>Mencionar um especialista</span>
        <button
          type="button"
          onClick={onClose}
          className="text-ink-muted hover:text-ink cursor-pointer"
        >
          Fechar
        </button>
      </div>
      <div className="max-h-60 overflow-y-auto divide-y divide-line">
        {matches.map((ag) => {
          const identity = getAgentIdentity(ag.id);
          return (
            <button
              key={ag.id}
              type="button"
              role="option"
              onClick={() => onSelect(ag)}
              className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <AgentAvatar agentId={ag.id} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink truncate">{identity.name}</p>
                <p className="text-xs text-ink-muted truncate">{identity.roleTitle}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
