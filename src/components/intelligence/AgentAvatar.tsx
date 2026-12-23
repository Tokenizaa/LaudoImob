import { useEffect, useState } from 'react';
import { getAgentIdentity, type AgentHumanIdentity } from '../../agents/identities';
import { getAgentPortrait } from '../../agents/portraits';

const TONE_CLASSES: Record<AgentHumanIdentity['avatarTone'], string> = {
  blue: 'bg-brand-soft text-brand-ink border border-line',
  indigo: 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)] border border-[var(--status-info-border)]',
  teal: 'bg-[var(--accent-teal-soft)] text-[var(--accent-teal-fg)] border border-line',
  emerald: 'bg-[var(--status-success-bg)] text-[var(--status-success-fg)] border border-[var(--status-success-border)]',
  amber: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)] border border-[var(--status-warning-border)]',
  rose: 'bg-[var(--status-error-bg)] text-[var(--status-error-fg)] border border-[var(--status-error-border)]',
  sky: 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)] border border-[var(--status-info-border)]',
  slate: 'bg-surface-subtle text-ink-secondary border border-line',
};

const SIZE_CLASSES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
} as const;

interface AgentAvatarProps {
  agentId: string;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}

export function AgentAvatar({ agentId, size = 'md', className = '' }: AgentAvatarProps) {
  const identity = getAgentIdentity(agentId);
  const portraitUrl = getAgentPortrait(agentId);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [portraitUrl]);

  if (portraitUrl && !imgFailed) {
    return (
      <img
        src={portraitUrl}
        alt={identity.name}
        title={`${identity.name} — ${identity.roleTitle}`}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={`${SIZE_CLASSES[size]} aspect-square rounded-full object-cover object-top shrink-0 border border-line bg-surface-subtle ${className}`}
      />
    );
  }

  return (
    <span
      title={`${identity.name} — ${identity.roleTitle}`}
      aria-label={identity.name}
      className={`${SIZE_CLASSES[size]} ${TONE_CLASSES[identity.avatarTone]} rounded-full inline-flex items-center justify-center font-semibold shrink-0 select-none ${className}`}
    >
      {identity.initials}
    </span>
  );
}

interface HumanAvatarProps {
  name: string;
  size?: keyof typeof SIZE_CLASSES;
}

export function HumanAvatar({ name, size = 'md' }: HumanAvatarProps) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : (parts[0]?.slice(0, 2) || 'VC').toUpperCase();

  return (
    <span
      title={name}
      aria-label={name}
      className={`${SIZE_CLASSES[size]} rounded-full inline-flex items-center justify-center font-semibold shrink-0 select-none bg-brand text-white`}
    >
      {initials}
    </span>
  );
}
