import type { MemberRole, OrgMember } from '../types/domain.ts';

export interface MemberChangeEvaluation {
  allowed: boolean;
  isSensitive: boolean;
  reason?: string;
}

export function countActiveAdmins(members: ReadonlyArray<OrgMember>): number {
  return members.filter(
    (m) => (m.role === 'owner' || m.role === 'admin') && m.status === 'ativo',
  ).length;
}

export function countActiveOwners(members: ReadonlyArray<OrgMember>): number {
  return members.filter((m) => m.role === 'owner' && m.status === 'ativo').length;
}

export function evaluateMemberChange(
  members: ReadonlyArray<OrgMember>,
  actorUid: string | undefined,
  targetUid: string,
  nextRole: MemberRole,
  nextStatus: 'ativo' | 'suspenso',
): MemberChangeEvaluation {
  const target = members.find((m) => m.uid === targetUid);
  if (!target) {
    return {
      allowed: false,
      isSensitive: true,
      reason: 'Membro não encontrado na organização ativa.',
    };
  }

  const actor = actorUid ? members.find((m) => m.uid === actorUid) : undefined;
  const roleChanged = target.role !== nextRole;
  const statusChanged = target.status !== nextStatus;
  if (!roleChanged && !statusChanged) {
    return { allowed: true, isSensitive: false };
  }

  // Matches PostgreSQL RLS + trigger blocking self-demotion / self-suspension / self-escalation
  if (actorUid && targetUid === actorUid) {
    return {
      allowed: false,
      isSensitive: true,
      reason:
        'Por segurança, não é permitido alterar o próprio papel ou suspender a própria conta administrativa.',
    };
  }

  // Ownership is changed only by the dedicated atomic transfer RPC.
  if (nextRole === 'owner' && target.role !== 'owner') {
    return { allowed: false, isSensitive: true, reason: 'A atribuição do papel de proprietário exige a transferência formal de propriedade.' };
  }
  if (target.role === 'owner' && (roleChanged || statusChanged)) {
    return { allowed: false, isSensitive: true, reason: 'O proprietário só pode ser alterado pelo fluxo formal de transferência de propriedade.' };
  }
  // Only an active owner can alter another owner or grant the owner role
  if ((target.role === 'owner' || nextRole === 'owner') && actor && actor.role !== 'owner') {
    return {
      allowed: false,
      isSensitive: true,
      reason: 'Apenas o proprietário da organização pode atribuir ou alterar o papel de proprietário.',
    };
  }

  if (target.role === 'owner' && target.status === 'ativo') {
    const remainsActiveOwner = nextRole === 'owner' && nextStatus === 'ativo';
    if (!remainsActiveOwner && countActiveOwners(members) <= 1) {
      return {
        allowed: false,
        isSensitive: true,
        reason:
          'Não é possível rebaixar ou suspender o único proprietário ativo. Transfira a propriedade antes.',
      };
    }
  }

  const isCurrentlyActiveAdmin =
    (target.role === 'owner' || target.role === 'admin') && target.status === 'ativo';
  const remainsActiveAdmin =
    (nextRole === 'owner' || nextRole === 'admin') && nextStatus === 'ativo';

  if (isCurrentlyActiveAdmin && !remainsActiveAdmin) {
    const activeAdmins = countActiveAdmins(members);
    if (activeAdmins <= 1) {
      return {
        allowed: false,
        isSensitive: true,
        reason:
          'Não é possível rebaixar ou suspender o último administrador ativo da organização.',
      };
    }
  }

  return {
    allowed: true,
    isSensitive: true,
  };
}
