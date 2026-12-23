import {
  Activity,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  UserCheck,
  UserMinus,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AGENT_TALENT_CATALOG,
  PERMANENT_DEPARTMENTS,
  evaluateTalentFit,
  getAgentDefinition,
} from '../agents/catalog';
import { getAgentIdentity } from '../agents/identities';
import { getAgentPortrait } from '../agents/portraits';
import {
  bootstrapAgentOrganization,
  cancelAgentTask,
  createAgentProjectWithPlan,
  disableTalentAgent,
  hireTalentAgent,
  recoverExpiredAgentLeases,
  requestAgentPlan,
  resolveAgentApproval,
  retryAgentTask,
  runProjectNextBatch,
  subscribeAgentApprovals,
  subscribeAgentDepartments,
  subscribeAgentMemories,
  subscribeAgentProjects,
  subscribeAgentTaskEvents,
  subscribeAgentTasks,
  subscribeAgents,
  type AgentPropertyContextPayload,
} from '../lib/agentService';
import {
  listCalculations,
  listFindings,
  listPhotos,
  listPropertyDocuments,
  listPropertyEvidence,
  listPropertyResearchCandidates,
  listReports,
  listSamples,
} from '../lib/dataService';
import {
  PROJECT_STATUS_FRIENDLY_LABELS,
  toUserFriendlyError,
} from '../lib/userMessages';
import {
  AGENT_MEMORY_LAYER_LABELS,
  AGENT_STATUS_LABELS,
  AGENT_TASK_STATUS_LABELS,
  APPROVAL_ACTION_LABELS,
  DATA_CLASSIFICATION_LABELS,
  type AgentApproval,
  type AgentDepartmentId,
  type AgentDepartmentRecord,
  type AgentMemoryEntry,
  type AgentMemoryLayer,
  type AgentProject,
  type AgentRecord,
  type AgentStatus,
  type AgentTaskEvent,
  type AgentTaskRecord,
} from '../types/agents';
import type { MemberRole, Organization, Property, TechnicalJob } from '../types/domain';
import { AgentAvatar } from './intelligence/AgentAvatar';
import { ChatWorkspace } from './intelligence/ChatWorkspace';

export type IntelligenceSection = 'chat' | 'team' | 'activity' | 'approvals' | 'history';

export interface IntelligenceMetaCounts {
  activeAgents: number;
  tasks: number;
  pendingApprovals: number;
}

const TASK_STATUS_STYLE: Record<AgentTaskRecord['status'], string> = {
  queued: 'bg-surface-subtle text-ink-secondary border-line',
  assigned: 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)] border-[var(--status-info-border)]',
  running: 'bg-brand-soft text-brand-ink border-line-strong',
  waiting_dependency: 'bg-surface-subtle text-ink-muted border-line',
  waiting_approval: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)] border-[var(--status-warning-border)]',
  completed: 'bg-[var(--status-success-bg)] text-[var(--status-success-fg)] border-[var(--status-success-border)]',
  failed: 'bg-[var(--status-error-bg)] text-[var(--status-error-fg)] border-[var(--status-error-border)]',
  cancelled: 'bg-surface-subtle text-ink-muted border-line',
  retrying: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)] border-[var(--status-warning-border)]',
};

function formatDateTime(ts: unknown): string {
  if (!ts) return '—';
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed)
      ? new Date(parsed).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : ts;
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
  return '—';
}

interface IntelligenceCenterViewProps {
  org: Organization;
  role: MemberRole;
  currentUserName: string;
  properties: Property[];
  jobs: TechnicalJob[];
  activeSection?: IntelligenceSection;
  onSectionChange?: (section: IntelligenceSection) => void;
  onCountsChange?: (counts: IntelligenceMetaCounts) => void;
  initialPropertyId?: string | null;
  onOpenPropertyDossier?: (property: Property) => void;
  compact?: boolean;
}

export function IntelligenceCenterView({
  org,
  role,
  currentUserName,
  properties,
  jobs,
  activeSection = 'chat',
  onSectionChange,
  onCountsChange,
  initialPropertyId,
  onOpenPropertyDossier,
  compact = false,
}: IntelligenceCenterViewProps) {
  const canWrite =
    role === 'admin' ||
    role === 'revisor' ||
    role === 'profissional' ||
    role === 'avaliador' ||
    role === 'perito';
  const canApproveOrHire = role === 'admin' || role === 'revisor';

  const [internalSection, setInternalSection] = useState<IntelligenceSection>(activeSection);
  const currentSection = onSectionChange ? activeSection : internalSection;
  const goToSection = (next: IntelligenceSection) => {
    if (onSectionChange) {
      onSectionChange(next);
    } else {
      setInternalSection(next);
    }
  };
  const [requestedMentionAgentId, setRequestedMentionAgentId] = useState<string | null>(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>(initialPropertyId || '');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const [departments, setDepartments] = useState<AgentDepartmentRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [projects, setProjects] = useState<AgentProject[]>([]);
  const [tasks, setTasks] = useState<AgentTaskRecord[]>([]);
  const [events, setEvents] = useState<AgentTaskEvent[]>([]);
  const [approvals, setApprovals] = useState<AgentApproval[]>([]);
  const [memories, setMemories] = useState<AgentMemoryEntry[]>([]);

  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Team filters
  const [talentQuery, setTalentQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<AgentDepartmentId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<AgentStatus | 'all'>('all');
  const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null);

  // Approval notes
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});

  // History filter
  const [memoryLayerFilter, setMemoryLayerFilter] = useState<AgentMemoryLayer | 'all'>('all');

  useEffect(() => {
    if (initialPropertyId !== undefined && initialPropertyId !== null) {
      setSelectedPropertyId(initialPropertyId);
    }
  }, [initialPropertyId]);

  useEffect(() => {
    if (!canWrite) return;
    void bootstrapAgentOrganization(org.id).catch((err) => {
      console.error('Erro ao inicializar equipe:', err);
    });
  }, [org.id, canWrite]);

  useEffect(() => {
    const unsubs = [
      subscribeAgentDepartments(org.id, setDepartments),
      subscribeAgents(org.id, setAgents),
      subscribeAgentProjects(org.id, (items) => {
        setProjects(items);
        setSelectedProjectId((prev) => prev || items[0]?.projectId || null);
      }),
      subscribeAgentTaskEvents(org.id, setEvents),
      subscribeAgentApprovals(org.id, setApprovals),
      subscribeAgentMemories(org.id, setMemories),
    ];
    return () => unsubs.forEach((u) => u());
  }, [org.id]);

  useEffect(() => {
    return subscribeAgentTasks(org.id, selectedProjectId, setTasks);
  }, [org.id, selectedProjectId]);

  const activeProperty = useMemo(
    () => properties.find((p) => p.id === selectedPropertyId),
    [properties, selectedPropertyId],
  );

  const activeProject = useMemo(
    () => projects.find((p) => p.projectId === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'pending'),
    [approvals],
  );

  const effectiveDepartments = departments.length > 0
    ? departments
    : PERMANENT_DEPARTMENTS.map((d) => ({ ...d }));

  const effectiveAgents = useMemo<AgentRecord[]>(() => {
    const source = agents.length > 0
      ? agents
      : AGENT_TALENT_CATALOG.map((def) => ({
          id: def.id,
          name: def.name,
          roleTitle: def.roleTitle,
          departmentId: def.departmentId,
          reportsTo: def.reportsTo,
          mission: def.mission,
          specialties: def.specialties,
          instructions: def.instructions,
          authorizedTools: def.authorizedTools,
          accessLevel: def.accessLevel,
          successCriteria: def.successCriteria,
          limitations: def.limitations,
          version: def.version,
          status: def.defaultStatus,
          isCore: def.isCore,
          canDelegateTo: def.canDelegateTo,
          canAudit: def.canAudit,
          tasksCompleted: 0,
          tasksFailed: 0,
        }));

    // Always enrich with human identities and local portraits
    return source.map((ag) => {
      const identity = getAgentIdentity(ag.id);
      return {
        ...ag,
        name: identity.name,
        roleTitle: identity.roleTitle,
        shortBio: identity.shortBio,
        avatarUrl: getAgentPortrait(ag.id),
      };
    });
  }, [agents]);

  useEffect(() => {
    onCountsChange?.({
      activeAgents: effectiveAgents.filter((a) => a.status === 'hired').length,
      tasks: tasks.length,
      pendingApprovals: pendingApprovals.length,
    });
  }, [effectiveAgents, tasks.length, pendingApprovals.length, onCountsChange]);

  const filteredAgents = useMemo(() => {
    const q = talentQuery.trim().toLowerCase();
    return effectiveAgents.filter((ag) => {
      if (deptFilter !== 'all' && ag.departmentId !== deptFilter) return false;
      if (statusFilter !== 'all' && ag.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${ag.name} ${ag.roleTitle} ${ag.shortBio || ''} ${ag.mission} ${ag.specialties.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [effectiveAgents, deptFilter, statusFilter, talentQuery]);

  const filteredMemories = useMemo(() => {
    if (memoryLayerFilter === 'all') return memories;
    return memories.filter((m) => m.layer === memoryLayerFilter);
  }, [memories, memoryLayerFilter]);

  const loadPropertyContext = useCallback(
    async (propertyId?: string): Promise<AgentPropertyContextPayload> => {
      const prop = propertyId ? properties.find((p) => p.id === propertyId) : activeProperty;
      if (!prop) return {};
      const linkedJob = jobs.find((j) => j.propertyId === prop.id);
      const [docs, evs, cands] = await Promise.all([
        listPropertyDocuments(org.id, prop.id).catch(() => []),
        listPropertyEvidence(org.id, prop.id).catch(() => []),
        listPropertyResearchCandidates(org.id, prop.id).catch(() => []),
      ]);
      if (!linkedJob) {
        return { property: prop, documents: docs, evidence: evs, candidates: cands };
      }
      const [samples, calcs, findings, photos, reports] = await Promise.all([
        listSamples(org.id, linkedJob.id).catch(() => []),
        listCalculations(org.id, linkedJob.id).catch(() => []),
        listFindings(org.id, linkedJob.id).catch(() => []),
        listPhotos(org.id, linkedJob.id).catch(() => []),
        listReports(org.id, linkedJob.id).catch(() => []),
      ]);
      return {
        property: prop,
        job: linkedJob,
        documents: docs,
        evidence: evs,
        candidates: cands,
        samples,
        calculations: calcs,
        findings,
        photos,
        report: reports[0],
        hasInspectionRecord: findings.length > 0 || photos.length > 0,
      };
    },
    [org.id, properties, jobs, activeProperty],
  );

  const handleLaunchFromChat = useCallback(
    async (prompt: string): Promise<string | null> => {
      if (!canWrite) {
        setBanner({ type: 'err', text: 'Seu perfil está em modo de leitura e não pode iniciar novas tarefas.' });
        return null;
      }
      try {
        const plan = await requestAgentPlan({
          orgId: org.id,
          prompt,
          propertyId: activeProperty?.id,
          propertyTitle: activeProperty
            ? `${activeProperty.code || ''} ${activeProperty.title}`.trim()
            : undefined,
        });
        const linkedJob = activeProperty ? jobs.find((j) => j.propertyId === activeProperty.id) : undefined;
        const created = await createAgentProjectWithPlan({
          orgId: org.id,
          goal: prompt,
          workflowType: plan.workflowType,
          plannerMode: plan.plannerMode,
          rationale: plan.rationale,
          tasks: plan.tasks,
          propertyId: activeProperty?.id,
          propertyTitle: activeProperty?.title,
          jobId: linkedJob?.id,
          requestedByName: currentUserName,
        });
        setSelectedProjectId(created.projectId);

        const ctx = await loadPropertyContext(activeProperty?.id);
        let rounds = 0;
        while (rounds < 6) {
          const batch = await runProjectNextBatch({
            orgId: org.id,
            projectId: created.projectId,
            propertyContext: ctx,
            onProgress: (m) => setBusyMessage(m),
          });
          if (batch.executed === 0) break;
          rounds++;
        }
        return created.projectId;
      } catch (err) {
        console.error('Erro ao distribuir trabalho:', err);
        setBanner({ type: 'err', text: toUserFriendlyError(err, 'Não foi possível iniciar este trabalho agora.') });
        return null;
      } finally {
        setBusyMessage(null);
      }
    },
    [org.id, canWrite, activeProperty, jobs, currentUserName, loadPropertyContext],
  );

  const handleRunNextBatch = async () => {
    if (!selectedProjectId) return;
    setBusyMessage('Avançando etapas pendentes...');
    setBanner(null);
    try {
      const ctx = await loadPropertyContext(activeProject?.propertyId || activeProperty?.id);
      let rounds = 0;
      let totalExecuted = 0;
      let lastStatus: AgentProject['status'] = activeProject?.status || 'running';
      do {
        const res = await runProjectNextBatch({
          orgId: org.id,
          projectId: selectedProjectId,
          propertyContext: ctx,
          onProgress: (m) => setBusyMessage(m),
        });
        totalExecuted += res.executed;
        lastStatus = res.projectStatus;
        if (res.executed === 0) break;
        rounds++;
      } while (rounds < 6);
      setBanner({
        type: lastStatus === 'failed' ? 'warn' : 'ok',
        text:
          totalExecuted === 0
            ? lastStatus === 'waiting_approval'
              ? 'Este trabalho aguarda sua decisão na aba Aprovações.'
              : 'Nenhuma etapa pronta para avançar agora.'
            : `${totalExecuted} etapa(s) atualizada(s). Situação atual: ${PROJECT_STATUS_FRIENDLY_LABELS[lastStatus]}.`,
      });
    } catch (err) {
      console.error('Erro ao avançar etapas:', err);
      setBanner({ type: 'err', text: toUserFriendlyError(err, 'Não foi possível avançar as etapas agora.') });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRecoverTasks = async () => {
    setBusyMessage('Verificando etapas interrompidas...');
    try {
      const count = await recoverExpiredAgentLeases(org.id, selectedProjectId || undefined);
      setBanner({
        type: 'ok',
        text:
          count > 0
            ? `${count} etapa(s) interrompida(s) foram liberadas para retomada.`
            : 'Nenhuma etapa interrompida encontrada.',
      });
    } catch (err) {
      console.error('Erro ao recuperar etapas:', err);
      setBanner({ type: 'err', text: toUserFriendlyError(err, 'Não foi possível verificar as etapas agora.') });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleApprovalDecision = async (approval: AgentApproval, decision: 'approved' | 'rejected') => {
    if (!canApproveOrHire) return;
    setBusyMessage(decision === 'approved' ? 'Registrando aprovação...' : 'Registrando recusa...');
    try {
      await resolveAgentApproval({
        orgId: org.id,
        approval,
        decision,
        decisionNote: decisionNotes[approval.approvalId],
        decidedByName: currentUserName,
      });
      setBanner({
        type: 'ok',
        text:
          decision === 'approved'
            ? 'Aprovação registrada no histórico.'
            : 'Solicitação marcada como não aprovada.',
      });
    } catch (err) {
      console.error('Erro ao registrar decisão:', err);
      setBanner({ type: 'err', text: toUserFriendlyError(err, 'Não foi possível registrar sua decisão agora.') });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleHireOrDisable = async (agent: AgentRecord, action: 'hire' | 'disable') => {
    if (!canApproveOrHire) return;
    setBusyMessage(action === 'hire' ? `Ativando ${agent.name}...` : `Desativando ${agent.name}...`);
    try {
      if (action === 'hire') {
        await hireTalentAgent(org.id, agent.id, currentUserName);
        setBanner({ type: 'ok', text: `${agent.name} agora faz parte da equipe ativa.` });
      } else {
        await disableTalentAgent(org.id, agent.id, currentUserName);
        setBanner({ type: 'warn', text: `${agent.name} foi pausado. O histórico anterior continua salvo.` });
      }
    } catch (err) {
      console.error('Erro ao atualizar especialista:', err);
      setBanner({ type: 'err', text: toUserFriendlyError(err, 'Não foi possível atualizar este especialista.') });
    } finally {
      setBusyMessage(null);
    }
  };

  const SECTION_META: Record<IntelligenceSection, { title: string; subtitle: string }> = {
    chat: {
      title: 'Conversas',
      subtitle: 'Converse com a equipe técnica e coordene ações vinculadas aos imóveis.',
    },
    team: {
      title: 'Equipe de especialistas',
      subtitle: 'Consulte atribuições, ative especialistas e inicie conversas diretas.',
    },
    activity: {
      title: 'Atividades',
      subtitle: 'Acompanhe execuções, etapas em andamento e resultados vinculados aos trabalhos.',
    },
    approvals: {
      title: 'Aprovações',
      subtitle: 'Revise decisões sensíveis com contexto completo e registro auditável.',
    },
    history: {
      title: 'Histórico',
      subtitle: 'Registros salvos, delegações, aprovações e linha do tempo da equipe.',
    },
  };

  // Compact overlay or full-height Conversas workspace (edge-to-edge, ZERO redundant outer tabs/cards)
  if (compact || currentSection === 'chat') {
    return (
      <div className="flex h-full max-h-full min-h-0 w-full flex-col overflow-hidden">
        {banner && (
          <div
            className={`px-4 py-2 border-b text-xs flex items-center justify-between gap-2 shrink-0 ${
              banner.type === 'ok'
                ? 'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success-fg)]'
                : banner.type === 'warn'
                  ? 'bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning-fg)]'
                  : 'bg-[var(--status-error-bg)] border-[var(--status-error-border)] text-[var(--status-error-fg)]'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)} className="cursor-pointer font-medium shrink-0">
              Fechar
            </button>
          </div>
        )}
        {busyMessage && (
          <div className="px-4 py-1.5 border-b border-line bg-brand-soft text-brand-ink text-xs flex items-center gap-2 shrink-0">
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span>{busyMessage}</span>
          </div>
        )}
        <div className="flex min-h-0 flex-1 h-full max-h-full overflow-hidden">
          <ChatWorkspace
            orgId={org.id}
            currentUserName={currentUserName}
            userRole={role}
            canWrite={canWrite}
            canManageParticipants={canWrite}
            properties={properties}
            selectedPropertyId={selectedPropertyId}
            onChangePropertyId={setSelectedPropertyId}
            activeProperty={activeProperty}
            jobs={jobs}
            agents={effectiveAgents}
            projects={projects}
            tasks={tasks}
            approvals={approvals}
            events={events}
            pendingApprovalsCount={pendingApprovals.length}
            compact={compact}
            requestedMentionAgentId={requestedMentionAgentId}
            onClearRequestedMention={() => setRequestedMentionAgentId(null)}
            onOpenPropertyDossier={onOpenPropertyDossier}
            onStartWorkflow={canWrite ? (prompt) => handleLaunchFromChat(prompt) : undefined}
            onOpenActivity={(projId) => {
              setSelectedProjectId(projId);
              goToSection('activity');
            }}
            onOpenApprovals={() => goToSection('approvals')}
            onOpenHistory={() => goToSection('history')}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 space-y-5">
      {/* Compact section header synced with primary sidebar */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold text-ink tracking-tight">
            {SECTION_META[currentSection].title}
          </h1>
          <p className="text-sm text-ink-muted mt-0.5">
            {SECTION_META[currentSection].subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 h-9 text-xs">
            <Building2 className="h-3.5 w-3.5 text-ink-muted shrink-0" />
            <select
              aria-label="Imóvel em contexto"
              value={selectedPropertyId}
              onChange={(e) => setSelectedPropertyId(e.target.value)}
              className="bg-transparent text-ink focus:outline-none max-w-[210px] text-xs"
            >
              <option value="">Organização (geral)</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code ? `${p.code} — ` : ''}
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          {activeProperty && onOpenPropertyDossier && (
            <button
              type="button"
              onClick={() => onOpenPropertyDossier(activeProperty)}
              className="rounded-lg border border-line bg-surface px-3 h-9 text-xs font-medium text-ink-secondary hover:bg-surface-hover cursor-pointer"
            >
              Abrir dossiê
            </button>
          )}
        </div>
      </header>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-sm flex items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success-fg)]'
              : banner.type === 'warn'
                ? 'bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning-fg)]'
                : 'bg-[var(--status-error-bg)] border-[var(--status-error-border)] text-[var(--status-error-fg)]'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs font-medium cursor-pointer shrink-0">
            Fechar
          </button>
        </div>
      )}

      {busyMessage && (
        <div className="px-4 py-2 rounded-lg border border-line bg-brand-soft text-brand-ink text-xs flex items-center gap-2">
          <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
          <span>{busyMessage}</span>
        </div>
      )}

      {/* SECTION: EQUIPE DE ESPECIALISTAS */}
      {currentSection === 'team' && (
        <div className="space-y-4">
          {/* Departments filter */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {effectiveDepartments
              .filter((d) => d.id !== 'executive')
              .map((dept) => {
                const deptAgents = effectiveAgents.filter((a) => a.departmentId === dept.id);
                const activeCount = deptAgents.filter((a) => a.status === 'hired').length;
                const selected = deptFilter === dept.id;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => setDeptFilter(selected ? 'all' : dept.id)}
                    className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                      selected
                        ? 'border-brand bg-brand-soft'
                        : 'border-line bg-surface hover:bg-surface-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink">{dept.name}</span>
                      <span className="text-ink-muted tabular-nums shrink-0">
                        {activeCount}/{deptAgents.length}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted line-clamp-2">{dept.description}</p>
                  </button>
                );
              })}
          </div>

          {/* Search & filters */}
          <div className="rounded-xl border border-line bg-surface p-3 flex flex-wrap gap-2 items-center">
            <div className="flex items-center gap-2 flex-1 min-w-[200px] rounded-lg border border-line bg-surface-subtle px-3 py-1.5">
              <Search className="h-4 w-4 text-ink-muted shrink-0" />
              <input
                type="text"
                value={talentQuery}
                onChange={(e) => setTalentQuery(e.target.value)}
                placeholder="Buscar por nome ou especialidade..."
                className="w-full bg-transparent text-sm text-ink placeholder:text-[var(--text-placeholder)] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filtrar por área"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value as AgentDepartmentId | 'all')}
              className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink"
            >
              <option value="all">Todas as áreas</option>
              {effectiveDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por situação"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as AgentStatus | 'all')}
              className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink"
            >
              <option value="all">Todos</option>
              <option value="hired">Na equipe</option>
              <option value="available">Disponíveis para ativar</option>
              <option value="disabled">Inativos</option>
            </select>
          </div>

          {/* Human Specialist Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredAgents.map((ag) => {
              const expanded = expandedAgentId === ag.id;
              const def = getAgentDefinition(ag.id);
              const fit =
                talentQuery.trim() && def
                  ? evaluateTalentFit(def, talentQuery.split(/\s+/).filter(Boolean))
                  : null;
              const manager = getAgentIdentity(ag.reportsTo);

              return (
                <article
                  key={ag.id}
                  className="rounded-xl border border-line bg-surface p-4 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <AgentAvatar agentId={ag.id} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-[15px] font-semibold text-ink">{ag.name}</h3>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                            ag.status === 'hired'
                              ? 'bg-[var(--status-success-bg)] text-[var(--status-success-fg)] border-[var(--status-success-border)]'
                              : ag.status === 'disabled'
                                ? 'bg-surface-subtle text-ink-muted border-line'
                                : 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)] border-[var(--status-info-border)]'
                          }`}
                        >
                          {AGENT_STATUS_LABELS[ag.status]}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-ink-secondary mt-0.5">{ag.roleTitle}</p>
                      <p className="text-xs text-ink-muted mt-1.5 leading-relaxed">
                        {ag.shortBio || ag.mission}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
                    <div className="flex items-center gap-3 text-xs text-ink-muted">
                      <span>Responde a {manager.name}</span>
                      {fit && fit.score > 0 && (
                        <span className="font-medium text-brand-ink">Compatibilidade: {fit.score}%</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {canWrite && ag.status === 'hired' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRequestedMentionAgentId(ag.id);
                            goToSection('chat');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          Conversar
                        </button>
                      )}
                      {canApproveOrHire && ag.status !== 'hired' && (
                        <button
                          type="button"
                          disabled={Boolean(busyMessage)}
                          onClick={() => void handleHireOrDisable(ag, 'hire')}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1.5 text-xs font-medium text-white hover:bg-brand-hover cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Ativar
                        </button>
                      )}
                      {canApproveOrHire && ag.status === 'hired' && !ag.isCore && (
                        <button
                          type="button"
                          disabled={Boolean(busyMessage)}
                          onClick={() => void handleHireOrDisable(ag, 'disable')}
                          className="inline-flex items-center gap-1 rounded-lg border border-line-strong px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover cursor-pointer"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          Pausar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedAgentId(expanded ? null : ag.id)}
                        aria-label="Ver detalhes do especialista"
                        className="p-1.5 rounded-lg border border-line text-ink-muted hover:bg-surface-hover cursor-pointer"
                      >
                        {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="pt-2 border-t border-line space-y-2 text-xs text-ink-secondary">
                      <div>
                        <strong className="text-ink">Especialidades:</strong>{' '}
                        {ag.specialties.join(', ')}
                      </div>
                      <div>
                        <strong className="text-ink">Como atua:</strong> {ag.mission}
                      </div>
                      <div>
                        <strong className="text-ink">Limites de atuação:</strong>
                        <ul className="list-disc pl-4 mt-0.5 space-y-0.5 text-ink-muted">
                          {ag.limitations.slice(0, 4).map((l) => (
                            <li key={l}>{l}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION: ATIVIDADES */}
      {currentSection === 'activity' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-surface p-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <select
              aria-label="Selecionar trabalho"
              value={selectedProjectId || ''}
              onChange={(e) => setSelectedProjectId(e.target.value || null)}
              className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink max-w-md"
            >
              {projects.length === 0 ? (
                <option value="">Nenhuma atividade registrada ainda</option>
              ) : (
                projects.map((p) => (
                  <option key={p.projectId} value={p.projectId}>
                    {p.title} ({PROJECT_STATUS_FRIENDLY_LABELS[p.status]})
                  </option>
                ))
              )}
            </select>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!selectedProjectId || Boolean(busyMessage) || !canWrite}
                onClick={() => void handleRunNextBatch()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                Avançar etapas
              </button>
              <button
                type="button"
                disabled={Boolean(busyMessage) || !canWrite}
                onClick={() => void handleRecoverTasks()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retomar pendentes
              </button>
            </div>
          </div>

          {tasks.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">
              Quando você pedir para distribuir tarefas na aba Conversas, as etapas aparecerão aqui em tempo real.
            </div>
          ) : (
            <div className="space-y-2.5">
              {tasks.map((task) => {
                const owner = getAgentIdentity(task.agentId);
                return (
                  <div
                    key={task.taskId}
                    className="rounded-xl border border-line bg-surface p-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <AgentAvatar agentId={task.agentId} size="sm" />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-semibold text-ink">{task.title}</h3>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${TASK_STATUS_STYLE[task.status]}`}
                          >
                            {AGENT_TASK_STATUS_LABELS[task.status]}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted">
                          Responsável: <strong className="text-ink-secondary">{owner.name}</strong> ({owner.roleTitle})
                        </p>
                        <p className="text-xs text-ink-secondary leading-relaxed">{task.description}</p>
                        {task.error?.message && (
                          <p className="text-xs text-[var(--status-error-fg)]">
                            {toUserFriendlyError(task.error.message)}
                          </p>
                        )}
                      </div>
                    </div>

                    {canWrite && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {task.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => void retryAgentTask(org.id, task)}
                            className="inline-flex items-center gap-1 rounded-lg border border-line-strong px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Tentar novamente
                          </button>
                        )}
                        {['queued', 'waiting_dependency', 'retrying'].includes(task.status) && (
                          <button
                            type="button"
                            onClick={() => void cancelAgentTask(org.id, task)}
                            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancelar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION: APROVAÇÕES */}
      {currentSection === 'approvals' && (
        <div className="space-y-3">
          {approvals.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">
              Não há aprovações pendentes no momento. Decisões sensíveis sempre passam por você antes de serem concluídas.
            </div>
          ) : (
            approvals.map((apr) => {
              const requester = getAgentIdentity(apr.requestedByAgentId);
              return (
                <article
                  key={apr.approvalId}
                  className="rounded-xl border border-line bg-surface p-4 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <AgentAvatar agentId={apr.requestedByAgentId} size="md" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-[15px] font-semibold text-ink">{apr.title}</h3>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                            apr.status === 'pending'
                              ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)] border-[var(--status-warning-border)]'
                              : apr.status === 'approved'
                                ? 'bg-[var(--status-success-bg)] text-[var(--status-success-fg)] border-[var(--status-success-border)]'
                                : 'bg-[var(--status-error-bg)] text-[var(--status-error-fg)] border-[var(--status-error-border)]'
                          }`}
                        >
                          {apr.status === 'pending'
                            ? 'Aguardando decisão'
                            : apr.status === 'approved'
                              ? 'Aprovada'
                              : 'Recusada'}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted">
                        Solicitado por <strong className="text-ink-secondary">{requester.name}</strong> ·{' '}
                        {APPROVAL_ACTION_LABELS[apr.actionType]}
                      </p>
                      <p className="text-sm text-ink-secondary leading-relaxed">{apr.description}</p>
                    </div>
                  </div>

                  {apr.status === 'pending' && canApproveOrHire && (
                    <div className="space-y-2 pt-2 border-t border-line">
                      <input
                        type="text"
                        value={decisionNotes[apr.approvalId] || ''}
                        onChange={(e) =>
                          setDecisionNotes((prev) => ({ ...prev, [apr.approvalId]: e.target.value }))
                        }
                        placeholder="Observação opcional sobre sua decisão..."
                        className="w-full rounded-lg border border-line bg-surface-subtle px-3 py-2 text-sm text-ink placeholder:text-[var(--text-placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={Boolean(busyMessage)}
                          onClick={() => void handleApprovalDecision(apr, 'approved')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-hover cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Aprovar
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyMessage)}
                          onClick={() => void handleApprovalDecision(apr, 'rejected')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Recusar
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* SECTION: HISTÓRICO */}
      {currentSection === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-xl border border-line bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">Registros e aprendizados salvos</h2>
              <select
                aria-label="Filtrar categoria"
                value={memoryLayerFilter}
                onChange={(e) => setMemoryLayerFilter(e.target.value as AgentMemoryLayer | 'all')}
                className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink"
              >
                <option value="all">Todas categorias</option>
                {(Object.keys(AGENT_MEMORY_LAYER_LABELS) as AgentMemoryLayer[]).map((layer) => (
                  <option key={layer} value={layer}>
                    {AGENT_MEMORY_LAYER_LABELS[layer]}
                  </option>
                ))}
              </select>
            </div>

            {filteredMemories.length === 0 ? (
              <p className="text-xs text-ink-muted py-6 text-center">
                Nenhum registro salvo nesta categoria ainda.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
                {filteredMemories.map((mem) => (
                  <div key={mem.memoryId} className="rounded-lg border border-line bg-surface-subtle p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span>{AGENT_MEMORY_LAYER_LABELS[mem.layer]}</span>
                      <span>{DATA_CLASSIFICATION_LABELS[mem.dataClassification]}</span>
                    </div>
                    <p className="text-sm font-medium text-ink">{mem.title}</p>
                    <p className="text-xs text-ink-secondary leading-relaxed">{mem.content}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface p-4 space-y-3">
            <h2 className="text-sm font-semibold text-ink">Linha do tempo da equipe</h2>
            {events.length === 0 ? (
              <p className="text-xs text-ink-muted py-6 text-center">
                Nenhuma atividade recente registrada.
              </p>
            ) : (
              <div className="space-y-2 max-h-[500px] overflow-y-auto divide-y divide-line">
                {events.slice(0, 40).map((ev) => {
                  const actor = getAgentIdentity(ev.agentId);
                  return (
                    <div key={ev.eventId} className="pt-2.5 first:pt-0 flex items-start gap-2.5">
                      <AgentAvatar agentId={ev.agentId} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-ink truncate">{actor.name}</span>
                          <span className="text-[11px] text-ink-muted tabular-nums shrink-0">
                            {formatDateTime(ev.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                          {ev.summary}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
