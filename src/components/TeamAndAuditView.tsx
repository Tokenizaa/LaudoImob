import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  createOrganizationInvitation,
  deleteProfessional,
  listOrganizationInvitations,
  revokeOrganizationInvitation,
  saveProfessional,
  updateMemberRole,
  updateOrganization,
  type OrganizationInvitation,
} from '../lib/dataService';
import { countActiveAdmins, evaluateMemberChange } from '../lib/governance';
import { copyTextToClipboard } from '../lib/clipboard';
import { hasPermission } from '../lib/rbac';
import {
  ROLE_LABELS,
  type AuditLog,
  type MemberRole,
  type OrgMember,
  type Organization,
  type Professional,
} from '../types/domain';

interface TeamAndAuditViewProps {
  org: Organization;
  role: MemberRole;
  currentUserUid?: string;
  members: OrgMember[];
  professionals: Professional[];
  auditLogs: AuditLog[];
  onRefresh: () => Promise<void>;
}

type PendingAction =
  | {
      kind: 'member_change';
      member: OrgMember;
      nextRole: MemberRole;
      nextStatus: 'ativo' | 'suspenso';
      title: string;
      description: string;
    }
  | {
      kind: 'delete_professional';
      professional: Professional;
      title: string;
      description: string;
    };

export function TeamAndAuditView({
  org,
  role,
  currentUserUid,
  members,
  professionals,
  auditLogs,
  onRefresh,
}: TeamAndAuditViewProps) {
  const canManageOrganization = hasPermission(role, 'org.manage');
  const canManageMembers = hasPermission(role, 'members.manage');
  const canManageProfessionals = hasPermission(role, 'professionals.manage');
  const canViewAudit = hasPermission(role, 'audit.view');
  const activeAdminsCount = countActiveAdmins(members);

  const [orgName, setOrgName] = useState(org.name);
  const [orgCnpj, setOrgCnpj] = useState(org.cnpj ?? '');
  const [orgCity, setOrgCity] = useState(org.city ?? '');
  const [orgState, setOrgState] = useState(org.state ?? '');

  const [prof, setProf] = useState({
    name: '',
    formation: 'Engenharia Civil',
    councilType: 'CREA' as 'CREA' | 'CAU' | 'OUTRO',
    registrationNumber: '',
    defaultArtRrt: '',
    email: '',
    phone: '',
    specialties: '',
  });
  const [feedback, setFeedback] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<MemberRole, 'owner'>>('colaborador');
  const [inviteLink, setInviteLink] = useState('');
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);

  const refreshInvitations = async () => {
    if (!canManageMembers) { setInvitations([]); return; }
    try { setInvitations(await listOrganizationInvitations(org.id)); }
    catch { setInvitations([]); }
  };

  useEffect(() => { void refreshInvitations(); }, [org.id, canManageMembers]);

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageMembers) return;
    try {
      const result = await createOrganizationInvitation(org.id, inviteEmail, inviteRole);
      setInviteLink(result.url);
      setInviteEmail('');
      setFeedback({ type: 'info', text: `Convite criado para ${result.invitation.email}. Compartilhe o link com essa pessoa; o aceite exige o mesmo e-mail.` });
      await refreshInvitations();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Não foi possível criar o convite.' });
    }
  };

  const handleRevokeInvitation = async (invitation: OrganizationInvitation) => {
    if (!canManageMembers) return;
    try {
      await revokeOrganizationInvitation(org.id, invitation.id);
      setFeedback({ type: 'info', text: `Convite de ${invitation.email} revogado.` });
      await refreshInvitations();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Não foi possível revogar o convite.' });
    }
  };

  const handleCopyInvitationLink = async () => {
    try {
      await copyTextToClipboard(inviteLink);
      setFeedback({ type: 'info', text: 'Link do convite copiado.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? `${err.message} Selecione e copie o endereço manualmente.` : 'Não foi possível copiar o link. Selecione e copie o endereço manualmente.' });
    }
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageOrganization) return;
    try {
      await updateOrganization(org.id, {
        name: orgName.trim(),
        cnpj: orgCnpj.trim() || undefined,
        city: orgCity.trim() || undefined,
        state: orgState.trim() || undefined,
      });
      setFeedback({ type: 'info', text: 'Dados da organização atualizados.' });
      await onRefresh();
    } catch {
      setFeedback({ type: 'error', text: 'Não foi possível atualizar os dados da organização.' });
    }
  };

  const handleAddProf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageProfessionals || !prof.name.trim() || !prof.registrationNumber.trim()) return;
    try {
      await saveProfessional(org.id, {
        name: prof.name.trim(),
        formation: prof.formation.trim(),
        councilType: prof.councilType,
        registrationNumber: prof.registrationNumber.trim(),
        defaultArtRrt: prof.defaultArtRrt.trim() || undefined,
        email: prof.email.trim() || undefined,
        phone: prof.phone.trim() || undefined,
        specialties: prof.specialties
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 10),
      });
      setProf({
        name: '',
        formation: 'Engenharia Civil',
        councilType: 'CREA',
        registrationNumber: '',
        defaultArtRrt: '',
        email: '',
        phone: '',
        specialties: '',
      });
      setFeedback({ type: 'info', text: 'Profissional habilitado cadastrado.' });
      await onRefresh();
    } catch {
      setFeedback({ type: 'error', text: 'Não foi possível cadastrar o profissional.' });
    }
  };

  const requestMemberChange = (
    member: OrgMember,
    nextRole: MemberRole,
    nextStatus: 'ativo' | 'suspenso',
  ) => {
    if (!canManageMembers) return;
    const check = evaluateMemberChange(members, currentUserUid, member.uid, nextRole, nextStatus);
    if (!check.allowed) {
      setFeedback({
        type: 'error',
        text: check.reason || 'Alteração administrativa não permitida.',
      });
      return;
    }
    if (!check.isSensitive) return;

    const changes: string[] = [];
    if (member.role !== nextRole) {
      changes.push(`papel de "${ROLE_LABELS[member.role]}" para "${ROLE_LABELS[nextRole]}"`);
    }
    if (member.status !== nextStatus) {
      changes.push(`status de "${member.status === 'ativo' ? 'Ativo' : 'Suspenso'}" para "${nextStatus === 'ativo' ? 'Ativo' : 'Suspenso'}"`);
    }

    setPendingAction({
      kind: 'member_change',
      member,
      nextRole,
      nextStatus,
      title: 'Confirmar alteração administrativa',
      description: `Você está prestes a alterar ${changes.join(' e ')} de ${member.displayName} (${member.email}). Essa ação será registrada na trilha de auditoria.`,
    });
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    setConfirming(true);
    setFeedback(null);
    try {
      if (pendingAction.kind === 'member_change') {
        await updateMemberRole(
          org.id,
          pendingAction.member.uid,
          pendingAction.nextRole,
          pendingAction.nextStatus,
        );
        setFeedback({
          type: 'info',
          text: `Permissões de ${pendingAction.member.displayName} atualizadas.`,
        });
      } else {
        await deleteProfessional(org.id, pendingAction.professional.id);
        setFeedback({
          type: 'info',
          text: `Profissional ${pendingAction.professional.name} removido do cadastro.`,
        });
      }
      setPendingAction(null);
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao executar alteração administrativa.';
      setFeedback({ type: 'error', text: msg });
      setPendingAction(null);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border-subtle)] pb-4">
        <h1 className="font-display text-[30px] font-semibold text-[var(--text-primary)]">Equipe e acessos</h1>
        <p className="mt-1 text-[15px] text-[var(--text-muted)]">
          Convide funcionários, atribua responsabilidades, controle permissões e acompanhe as alterações realizadas na empresa.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-2.5 text-[14px] font-medium ${
            feedback.type === 'error'
              ? 'border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-fg)]'
              : 'border-[var(--status-info-border)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary-soft-fg)]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Confirmation Dialog */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-admin-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl space-y-4">
            <h3 id="confirm-admin-title" className="text-base font-semibold text-[var(--text-primary)]">
              {pendingAction.title}
            </h3>
            <p className="text-[14px] text-[var(--text-muted)] leading-relaxed">
              {pendingAction.description}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={confirming}
                onClick={() => setPendingAction(null)}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={confirming}
                onClick={executePendingAction}
                className={`rounded-lg px-4 py-2 text-[14px] font-medium text-white cursor-pointer disabled:opacity-60 ${
                  pendingAction.kind === 'delete_professional'
                    ? 'bg-[#991B1B] hover:bg-[#7F1D1D]'
                    : 'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)]'
                }`}
              >
                {confirming ? 'Aplicando...' : 'Confirmar alteração'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Organization settings */}
      <form onSubmit={handleSaveOrg} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Organização ativa (tenant isolado)</h2>
        <div className="grid sm:grid-cols-4 gap-3 text-[14px]">
          <div className="sm:col-span-2">
            <label className="block text-[var(--text-muted)] mb-1">Nome / Razão social</label>
            <input disabled={!canManageOrganization} value={orgName} onChange={(e) => setOrgName(e.target.value)} className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]" />
          </div>
          <div>
            <label className="block text-[var(--text-muted)] mb-1">CNPJ</label>
            <input disabled={!canManageOrganization} value={orgCnpj} onChange={(e) => setOrgCnpj(e.target.value)} className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono disabled:bg-[var(--bg-surface-subtle)]" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-[var(--text-muted)] mb-1">Cidade</label>
              <input disabled={!canManageOrganization} value={orgCity} onChange={(e) => setOrgCity(e.target.value)} className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[15px] disabled:bg-[var(--bg-surface-subtle)]" />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] mb-1">UF</label>
              <input disabled={!canManageOrganization} maxLength={2} value={orgState} onChange={(e) => setOrgState(e.target.value.toUpperCase())} className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[15px] font-mono disabled:bg-[var(--bg-surface-subtle)]" />
            </div>
          </div>
        </div>
        {canManageOrganization && (
          <div className="flex justify-end">
            <button type="submit" className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer">
              Atualizar organização
            </button>
          </div>
        )}
      </form>

      {/* Professionals CREA/CAU */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Profissionais habilitados (CREA / CAU)</h2>
        {canManageProfessionals && (
          <form onSubmit={handleAddProf} className="grid sm:grid-cols-4 gap-3 pb-4 border-b border-[var(--border-subtle)] text-[14px]">
            <input required value={prof.name} onChange={(e) => setProf({ ...prof, name: e.target.value })} placeholder="Nome completo *" className="rounded-lg border border-[var(--border-strong)] px-3 py-2" />
            <input value={prof.formation} onChange={(e) => setProf({ ...prof, formation: e.target.value })} placeholder="Formação" className="rounded-lg border border-[var(--border-strong)] px-3 py-2" />
            <select value={prof.councilType} onChange={(e) => setProf({ ...prof, councilType: e.target.value as 'CREA' | 'CAU' | 'OUTRO' })} className="rounded-lg border border-[var(--border-strong)] px-3 py-2">
              <option value="CREA">CREA</option>
              <option value="CAU">CAU</option>
              <option value="OUTRO">Outro</option>
            </select>
            <input required value={prof.registrationNumber} onChange={(e) => setProf({ ...prof, registrationNumber: e.target.value })} placeholder="Registro *" className="rounded-lg border border-[var(--border-strong)] px-3 py-2 font-mono" />
            <input value={prof.email} onChange={(e) => setProf({ ...prof, email: e.target.value })} placeholder="E-mail" className="rounded-lg border border-[var(--border-strong)] px-3 py-2" />
            <input value={prof.defaultArtRrt} onChange={(e) => setProf({ ...prof, defaultArtRrt: e.target.value })} placeholder="ART/RRT padrão (opcional)" className="rounded-lg border border-[var(--border-strong)] px-3 py-2 font-mono" />
            <input value={prof.specialties} onChange={(e) => setProf({ ...prof, specialties: e.target.value })} placeholder="Especialidades (separadas por vírgula)" className="rounded-lg border border-[var(--border-strong)] px-3 py-2" />
            <button type="submit" className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-2 font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer">
              <Plus className="h-3.5 w-3.5" />
              Cadastrar
            </button>
          </form>
        )}

        <div className="divide-y divide-[var(--border-subtle)]">
          {professionals.length === 0 ? (
            <p className="text-[14px] text-[var(--text-muted)] py-3">Nenhum profissional cadastrado ainda.</p>
          ) : (
            professionals.map((p) => (
              <div key={p.id} className="py-3 flex items-center justify-between text-[14px] gap-4">
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">{p.name}</p>
                  <p className="text-[var(--text-muted)] mt-0.5">
                    {p.formation} · <span className="font-mono">{p.councilType} {p.registrationNumber}</span>
                    {p.defaultArtRrt ? ` · ART/RRT ${p.defaultArtRrt}` : ''}
                  </p>
                </div>
                {canManageProfessionals && (
                  <button
                    type="button"
                    aria-label={`Remover profissional ${p.name}`}
                    onClick={() =>
                      setPendingAction({
                        kind: 'delete_professional',
                        professional: p,
                        title: 'Confirmar remoção de profissional',
                        description: `Deseja remover "${p.name}" (${p.councilType} ${p.registrationNumber}) do cadastro de profissionais habilitados? Esta ação será registrada na auditoria.`,
                      })
                    }
                    className="text-[var(--text-muted)] hover:text-[var(--status-error-fg)] p-1 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {canManageMembers && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Convidar usuários para a empresa</h2>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">Gere um link de uso único que nunca expira. Compartilhe com a pessoa; você pode revogá-lo a qualquer momento.</p>
          </div>
          <form onSubmit={handleCreateInvitation} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px_auto]">
            <input type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="E-mail do usuário" className="min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm" />
            <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as Exclude<MemberRole, 'owner'>)} className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm">
              {(Object.keys(ROLE_LABELS) as MemberRole[]).filter((candidateRole) => candidateRole !== 'owner').map((candidateRole) => (
                <option key={candidateRole} value={candidateRole}>{ROLE_LABELS[candidateRole]}</option>
              ))}
            </select>
            <button type="submit" className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer">Gerar convite</button>
          </form>
          {inviteLink && (
            <div className="flex flex-col gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 sm:flex-row sm:items-center">
              <input readOnly value={inviteLink} aria-label="Link do convite criado" className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-secondary)] outline-none" />
              <button type="button" onClick={handleCopyInvitationLink} className="rounded-md border border-[var(--border-strong)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface)]">Copiar link</button>
            </div>
          )}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Convites recentes</h3>
            {invitations.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">Nenhum convite cadastrado.</p>
            ) : invitations.map((invitation) => (
              <div key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--text-primary)]">{invitation.email}</p>
                  <p className="text-xs text-[var(--text-muted)]">{ROLE_LABELS[invitation.role]} · {invitation.status} · {invitation.expiresAt ? `expira ${new Date(invitation.expiresAt).toLocaleDateString('pt-BR')}` : 'nunca expira'}</p>
                </div>
                {invitation.status === 'pendente' && (
                  <button type="button" onClick={() => void handleRevokeInvitation(invitation)} className="rounded-md border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error-fg)]">Revogar</button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {canManageMembers && (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Membros e permissões (RBAC)</h2>
          <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
            Administradores ativos: {activeAdminsCount}. Alterações de papel ou status exigem confirmação e preservam ao menos um administrador ativo.
          </p>
        </div>
        <table className="w-full text-[14px] text-left">
          <thead className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
            <tr>
              <th className="px-5 py-2.5 font-medium">Usuário</th>
              <th className="px-5 py-2.5 font-medium">E-mail</th>
              <th className="px-5 py-2.5 font-medium">Papel</th>
              <th className="px-5 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {members.map((m) => {
              const isSelf = currentUserUid === m.uid;
              const isLastActiveAdmin =
                (m.role === 'owner' || m.role === 'admin') && m.status === 'ativo' && activeAdminsCount <= 1;
              const lockAdminControls = isSelf || isLastActiveAdmin || m.role === 'owner';

              return (
                <tr key={m.uid}>
                  <td className="px-5 py-3 font-medium text-[var(--text-primary)]">
                    {m.displayName}
                    {isSelf ? ' (você)' : ''}
                  </td>
                  <td className="px-5 py-3 text-[var(--text-muted)]">{m.email}</td>
                  <td className="px-5 py-3">
                    {canManageMembers ? (
                      <select
                        value={m.role}
                        disabled={lockAdminControls}
                        title={
                          isSelf
                            ? 'Não é permitido alterar o próprio papel.'
                            : isLastActiveAdmin
                              ? 'Último administrador ativo protegido.'
                              : undefined
                        }
                        onChange={(e) =>
                          requestMemberChange(m, e.target.value as MemberRole, m.status)
                        }
                        className="rounded border border-[var(--border-strong)] px-2 py-1 text-[14px] disabled:bg-[var(--bg-surface-subtle)] disabled:text-[var(--text-muted)]"
                      >
                        {(Object.keys(ROLE_LABELS) as MemberRole[])
                          .filter((candidateRole) => candidateRole !== 'owner')
                          .map((r) => (
                            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                          ))}
                      </select>
                    ) : (
                      ROLE_LABELS[m.role]
                    )}
                  </td>
                  <td className="px-5 py-3">
                    {canManageMembers ? (
                      <select
                        value={m.status}
                        disabled={lockAdminControls}
                        title={
                          isSelf
                            ? 'Não é permitido suspender a própria conta.'
                            : isLastActiveAdmin
                              ? 'Último administrador ativo protegido.'
                              : undefined
                        }
                        onChange={(e) =>
                          requestMemberChange(m, m.role, e.target.value as 'ativo' | 'suspenso')
                        }
                        className="rounded border border-[var(--border-strong)] px-2 py-1 text-[14px] disabled:bg-[var(--bg-surface-subtle)] disabled:text-[var(--text-muted)]"
                      >
                        <option value="ativo">Ativo</option>
                        <option value="suspenso">Suspenso</option>
                      </select>
                    ) : (
                      m.status === 'ativo' ? 'Ativo' : 'Suspenso'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}

      {/* Audit Logs */}
      {canViewAudit && (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Trilha de auditoria imutável</h2>
          <p className="text-[14px] text-[var(--text-muted)] mt-0.5">Registros append-only com identificação do autor (não editáveis nem excluíveis).</p>
        </div>
        <table className="w-full text-[14px] text-left">
          <thead className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
            <tr>
              <th className="px-5 py-2.5 font-medium">Ação</th>
              <th className="px-5 py-2.5 font-medium">Entidade</th>
              <th className="px-5 py-2.5 font-medium">Descrição</th>
              <th className="px-5 py-2.5 font-medium">Responsável</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {auditLogs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-6 text-center text-[var(--text-muted)]">Nenhum evento registrado.</td>
              </tr>
            ) : (
              auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-5 py-2.5 font-mono text-[var(--text-secondary)]">{log.action}</td>
                  <td className="px-5 py-2.5 text-[var(--text-muted)]">{log.entityType}</td>
                  <td className="px-5 py-2.5 text-[var(--text-secondary)]">{log.summary}</td>
                  <td className="px-5 py-2.5 text-[var(--text-muted)]">{log.actorEmail || log.actorUid}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
