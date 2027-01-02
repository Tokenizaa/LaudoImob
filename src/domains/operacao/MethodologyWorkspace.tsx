import { useEffect, useMemo, useState } from 'react';
import { LockKeyhole, X } from 'lucide-react';
import { Button, Card } from '../../components/ui/DesignSystem';
import {
  METHODOLOGY_CATALOG,
  METHODOLOGY_CATALOG_VERSION,
  METHOD_APPLICABILITY_MATRIX,
  evaluateMethodologyCatalog,
  type ApplicabilityCriterion,
  type CatalogDecisionStatus,
  type MethodologyContext,
  type MethodologyId,
} from '../../catalog/methodologyCatalog';
import {
  buildMethodologyContext,
  buildMethodologyEvidence,
  initialMethodologyContextForm,
  mapMethodologyCriteriaRows,
  type MethodologyContextFormValues,
} from '../../catalog/methodologyWorkspace';
import {
  invalidateProfessionalMethodologyDecision,
  isLatestMethodologyDecisionInvalidated,
  persistProfessionalMethodologyDecision,
  revalidateProfessionalMethodologyDecision,
} from '../../catalog/methodologyDecision';
import { getSupabaseClient } from '../../lib/supabase';
import { listSamples } from '../../lib/dataService';
import type { MarketSample, Professional, Property, TechnicalJob } from '../../types/domain';

interface Props {
  orgId: string;
  job: TechnicalJob;
  property?: Property;
  professionals: Professional[];
  canConfirm: boolean;
  onClose: () => void;
}

interface DecisionRow {
  id: string;
  organization_id: string;
  job_id: string;
  method_id: string;
  catalog_version: string;
  candidate_status: string;
  decision_status: string;
  rationale: string;
  professional_name: string;
  professional_council: string;
  professional_registration: string;
  context_fingerprint: string;
  evaluation_snapshot: Record<string, unknown>;
  created_at: string;
}

interface DecisionEventRow {
  event_type: string;
  reason?: string | null;
  created_at: string;
}

const STATUS_LABEL: Record<CatalogDecisionStatus, string> = {
  eligible: 'Elegível para confirmação profissional',
  eligible_with_conditions: 'Elegível com condições',
  insufficient_evidence: 'Evidência insuficiente',
  not_applicable: 'Não aplicável',
  blocked: 'Bloqueado por critério',
};

function methodLabel(methodId: string): string {
  return METHODOLOGY_CATALOG.find((method) => method.id === methodId)?.label ?? methodId;
}

function statusTone(status: CatalogDecisionStatus): string {
  if (status === 'eligible') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  if (status === 'eligible_with_conditions') return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
  if (status === 'blocked') return 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
  return 'border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]';
}

export function MethodologyWorkspace({ orgId, job, property, professionals, canConfirm, onClose }: Props) {
  const [form, setForm] = useState<MethodologyContextFormValues>(() => initialMethodologyContextForm(job));
  const [criteria, setCriteria] = useState<ApplicabilityCriterion[]>([]);
  const [samples, setSamples] = useState<MarketSample[]>([]);
  const [decision, setDecision] = useState<DecisionRow | null>(null);
  const [latestEvent, setLatestEvent] = useState<DecisionEventRow | null>(null);
  const [selectedMethodId, setSelectedMethodId] = useState<MethodologyId>(job.valuationMethod ?? 'comparativo_direto');
  const [professionalId, setProfessionalId] = useState(job.responsibleProfId ?? '');
  const [professionalName, setProfessionalName] = useState('');
  const [professionalCouncil, setProfessionalCouncil] = useState('');
  const [professionalRegistration, setProfessionalRegistration] = useState('');
  const [rationale, setRationale] = useState('');
  const [conditionsReviewed, setConditionsReviewed] = useState(false);
  const [normativeBasisAcknowledged, setNormativeBasisAcknowledged] = useState(false);
  const [invalidationReason, setInvalidationReason] = useState('');
  const [revalidationReason, setRevalidationReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedProfessional = professionals.find((professional) => professional.id === professionalId);

  useEffect(() => {
    if (!selectedProfessional) return;
    setProfessionalName(selectedProfessional.name);
    setProfessionalCouncil(selectedProfessional.councilType);
    setProfessionalRegistration(selectedProfessional.registrationNumber);
  }, [selectedProfessional]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const client = getSupabaseClient();
        const [criteriaResult, sampleResult, decisionResult] = await Promise.all([
          client.from('methodology_catalog_criteria')
            .select('id,method_id,criterion_version,lifecycle,severity,criterion,source_references')
            .eq('catalog_version', METHODOLOGY_CATALOG_VERSION)
            .eq('lifecycle', 'approved'),
          listSamples(orgId, job.id),
          client.from('methodology_decisions')
            .select('id,organization_id,job_id,method_id,catalog_version,candidate_status,decision_status,rationale,professional_name,professional_council,professional_registration,context_fingerprint,evaluation_snapshot,created_at')
            .eq('organization_id', orgId)
            .eq('job_id', job.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);
        if (criteriaResult.error) throw criteriaResult.error;
        if (decisionResult.error) throw decisionResult.error;
        if (!active) return;
        setCriteria(mapMethodologyCriteriaRows((criteriaResult.data ?? []) as Array<Record<string, unknown>>));
        setSamples(sampleResult.filter((sample) => sample.isDemo !== true));
        setDecision((decisionResult.data ?? null) as DecisionRow | null);
        const savedSnapshot = decisionResult.data?.evaluation_snapshot as Record<string, unknown> | undefined;
        const savedContext = savedSnapshot?.context as Record<string, unknown> | undefined;
        const savedJobContextSource = savedSnapshot?.jobContextSource as Record<string, string | null> | undefined;
        const currentJobContextSource = {
          purpose: job.purpose ?? null,
          objective: job.objective ?? null,
          restrictions: job.restrictions ?? null,
          referenceDate: job.referenceDate ?? null,
        };
        const restoreJobFields = Boolean(savedJobContextSource) &&
          Object.keys(currentJobContextSource).every((key) =>
            savedJobContextSource?.[key] === currentJobContextSource[key as keyof typeof currentJobContextSource],
          );
        if (savedContext) {
          const currentJobForm = initialMethodologyContextForm(job);
          setForm({
            purpose: restoreJobFields ? String(savedContext.purpose ?? '') : currentJobForm.purpose,
            objective: restoreJobFields && ['identify_value', 'identify_cost'].includes(String(savedContext.objective))
              ? savedContext.objective as MethodologyContextFormValues['objective']
              : currentJobForm.objective,
            valueConcept: String(savedContext.valueConcept ?? ''),
            component: String(savedContext.component ?? ''),
            scope: String(savedContext.scope ?? ''),
            constraints: restoreJobFields
              ? Array.isArray(savedContext.constraints) ? savedContext.constraints.map(String).join('; ') : ''
              : currentJobForm.constraints,
          });
        }
        if (decisionResult.data?.id) {
          const eventResult = await client.from('methodology_decision_events')
            .select('event_type,reason,created_at')
            .eq('organization_id', orgId)
            .eq('decision_id', decisionResult.data.id)
            .in('event_type', ['invalidated', 'revalidated'])
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (eventResult.error) throw eventResult.error;
          if (active) setLatestEvent((eventResult.data ?? null) as DecisionEventRow | null);
        } else {
          setLatestEvent(null);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os dados metodológicos.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [orgId, job.id]);

  const context: MethodologyContext = useMemo(
    () => buildMethodologyContext(job, property, form),
    [job, property, form],
  );
  const evidence = useMemo(
    () => buildMethodologyEvidence(samples.map((sample) => ({
      id: sample.id,
      totalPrice: sample.totalPrice,
      area: sample.area,
      transactionType: sample.transactionType,
      isDemo: sample.isDemo,
      excluded: sample.excluded,
    }))),
    [samples],
  );
  const evaluation = useMemo(
    () => evaluateMethodologyCatalog(context, evidence, criteria),
    [context, evidence, criteria],
  );
  const selectedCandidate = evaluation.candidates.find((candidate) => candidate.methodId === selectedMethodId);
  const decisionCandidate = decision
    ? evaluation.candidates.find((candidate) => candidate.methodId === decision.method_id)
    : undefined;
  const decisionContextUnchanged = Boolean(
    decision && decisionCandidate &&
    decision.catalog_version === decisionCandidate.catalogVersion &&
    decision.context_fingerprint === decisionCandidate.contextFingerprint,
  );
  const invalidated = isLatestMethodologyDecisionInvalidated(latestEvent);

  const reloadDecision = async () => {
    const client = getSupabaseClient();
    const { data, error: decisionError } = await client.from('methodology_decisions')
      .select('id,organization_id,job_id,method_id,catalog_version,candidate_status,decision_status,rationale,professional_name,professional_council,professional_registration,context_fingerprint,evaluation_snapshot,created_at')
      .eq('organization_id', orgId)
      .eq('job_id', job.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (decisionError) throw decisionError;
    setDecision((data ?? null) as DecisionRow | null);
    if (data?.id) {
      const eventResult = await client.from('methodology_decision_events')
        .select('event_type,reason,created_at')
        .eq('organization_id', orgId)
        .eq('decision_id', data.id)
        .in('event_type', ['invalidated', 'revalidated'])
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (eventResult.error) throw eventResult.error;
      setLatestEvent((eventResult.data ?? null) as DecisionEventRow | null);
    } else {
      setLatestEvent(null);
    }
  };

  const confirmDecision = async () => {
    if (!selectedCandidate) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const id = await persistProfessionalMethodologyDecision({
        organizationId: orgId,
        jobId: job.id,
        candidate: selectedCandidate,
        context,
        evidence,
        criteria: criteria.filter((criterion) => criterion.methodId === selectedCandidate.methodId),
        normativeBasisAcknowledged,
        jobContextSource: {
          purpose: job.purpose ?? null,
          objective: job.objective ?? null,
          restrictions: job.restrictions ?? null,
          referenceDate: job.referenceDate ?? null,
        },
        rationale,
        professionalId: professionalId || undefined,
        professionalName,
        professionalCouncil,
        professionalRegistration,
        conditionsReviewed,
        supersedesDecisionId: decision?.id,
      });
      await reloadDecision();
      setNotice(`Decisão profissional registrada: ${id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível confirmar a metodologia.');
    } finally {
      setSaving(false);
    }
  };

  const invalidateDecision = async () => {
    if (!decision) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await invalidateProfessionalMethodologyDecision({
        organizationId: orgId,
        decisionId: decision.id,
        reason: invalidationReason,
        payload: { contextFingerprint: decision.context_fingerprint },
      });
      await reloadDecision();
      setInvalidationReason('');
      setNotice('Decisão metodológica invalidada e registrada no histórico.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível invalidar a decisão.');
    } finally {
      setSaving(false);
    }
  };

  const revalidateDecision = async () => {
    if (!decision || !decisionContextUnchanged) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await revalidateProfessionalMethodologyDecision({
        organizationId: orgId,
        decisionId: decision.id,
        reason: revalidationReason,
        payload: { contextFingerprint: decision.context_fingerprint },
      });
      await reloadDecision();
      setRevalidationReason('');
      setNotice('Decisão metodológica revalidada; o cálculo poderá voltar a utilizá-la.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível revalidar a decisão.');
    } finally {
      setSaving(false);
    }
  };

  const updateForm = (key: keyof MethodologyContextFormValues, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="methodology-workspace-title" className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Catálogo metodológico · {METHODOLOGY_CATALOG_VERSION}</p>
            <h2 id="methodology-workspace-title" className="mt-1 text-lg font-semibold text-[var(--text-primary)]">Análise metodológica</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{job.title}{property ? ` · ${property.title}` : ''}</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Fechar análise metodológica" className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"><X className="h-5 w-5" /></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
          {notice && <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
          {loading ? <p className="py-8 text-center text-sm text-[var(--text-secondary)]">Carregando catálogo, evidências e decisões...</p> : (
            <>
              <section className="space-y-3">
                <div>
                  <h3 className="font-semibold text-[var(--text-primary)]">Contexto do trabalho</h3>
                  <p className="text-sm text-[var(--text-secondary)]">Complete os campos que não estão cadastrados no trabalho. O snapshot da avaliação guardará o contexto utilizado.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Finalidade</span><input value={form.purpose} onChange={(event) => updateForm('purpose', event.target.value)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]" /></label>
                  <label className="space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Objetivo técnico</span><select value={form.objective} onChange={(event) => updateForm('objective', event.target.value)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]"><option value="">Não definido</option><option value="identify_value">Identificar valor</option><option value="identify_cost">Identificar custo</option></select></label>
                  <label className="space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Conceito de valor</span><input value={form.valueConcept} onChange={(event) => updateForm('valueConcept', event.target.value)} placeholder="Ex.: valor de mercado" className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]" /></label>
                  <label className="space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Classe do imóvel</span><input readOnly value={property?.category ?? 'Não informada'} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2 text-[var(--text-secondary)]" /></label>
                  <label className="space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Tipologia</span><input readOnly value={property?.propertyType ?? 'Não informada'} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2 text-[var(--text-secondary)]" /></label>
                  <label className="space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Componente avaliado</span><input value={form.component} onChange={(event) => updateForm('component', event.target.value)} placeholder="Ex.: imóvel completo" className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]" /></label>
                  <label className="space-y-1 text-sm sm:col-span-2"><span className="font-medium text-[var(--text-secondary)]">Escopo</span><input value={form.scope} onChange={(event) => updateForm('scope', event.target.value)} placeholder="Descreva o escopo contratado" className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]" /></label>
                  <label className="space-y-1 text-sm sm:col-span-2 lg:col-span-1"><span className="font-medium text-[var(--text-secondary)]">Restrições / condicionantes</span><input value={form.constraints} onChange={(event) => updateForm('constraints', event.target.value)} placeholder="Separe por ponto e vírgula" className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]" /></label>
                </div>
                <p className="text-xs text-[var(--text-muted)]">Imóvel: {[property?.city, property?.state].filter(Boolean).join('/') || 'localização não informada'} · Data-base: {job.referenceDate || 'não informada'}</p>
              </section>

              <section className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div><h3 className="font-semibold text-[var(--text-primary)]">Métodos e aplicabilidade</h3><p className="text-sm text-[var(--text-secondary)]">Os seis métodos são avaliados individualmente, sem pontuação artificial ou escolha automática.</p></div>
                  <span className="text-xs text-[var(--text-muted)]">{criteria.length} critério(s) aprovado(s) carregado(s) · {samples.length} amostra(s) não demonstrativa(s)</span>
                </div>
                {criteria.length === 0 && (
                  <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">
                    <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0" />
                    <div><p className="font-semibold">Gate de fonte normativa primária</p><p className="mt-1">A análise exploratória pode prosseguir, mas a confirmação profissional e a execução de cálculo estão bloqueadas até que exista critério normativo aprovado com fonte técnica primária verificada, licenciada e vinculada à Biblioteca.</p></div>
                  </div>
                )}
                <div className="grid gap-3 md:grid-cols-2">
                  {evaluation.candidates.map((candidate) => {
                    const method = METHODOLOGY_CATALOG.find((item) => item.id === candidate.methodId)!;
                    const selected = selectedMethodId === candidate.methodId;
                    return (
                      <button key={candidate.methodId} type="button" onClick={() => setSelectedMethodId(candidate.methodId)} aria-pressed={selected} className={`rounded-xl border p-4 text-left transition-colors ${selected ? 'border-[var(--focus-ring)] bg-[var(--accent-primary-soft)]' : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]'}`}>
                        <div className="flex flex-wrap items-start justify-between gap-2"><span className="font-semibold text-[var(--text-primary)]">{method.label}</span><span className={`rounded-full border px-2 py-1 text-[11px] font-medium ${statusTone(candidate.decisionStatus)}`}>{STATUS_LABEL[candidate.decisionStatus]}</span></div>
                        <p className="mt-2 text-xs text-[var(--text-secondary)]">{method.description}</p>
                        <p className="mt-2 text-xs text-[var(--text-secondary)]">Fundamentação: {candidate.sourceComposition === 'combined' ? 'técnica + jurídica' : candidate.sourceComposition === 'technical_only' ? 'técnica' : candidate.sourceComposition === 'legal_only' ? 'jurídica' : 'nenhuma fonte aprovada'}.</p>
                        <p className="mt-2 text-xs text-[var(--text-muted)]">{candidate.missingContext.length} campo(s) de contexto · {candidate.missingEvidence.length} evidência(s) ausente(s) · {candidate.pendingEvidence.length} pendência(s) de critério/fonte</p>
                      </button>
                    );
                  })}
                </div>
                {selectedCandidate && (
                  <Card className="p-4 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-semibold text-[var(--text-primary)]">{methodLabel(selectedCandidate.methodId)}</h4><p className="text-xs text-[var(--text-muted)]">Matriz de aplicabilidade · {selectedCandidate.catalogVersion}</p><p className="text-xs text-[var(--text-muted)]">Composição das fontes: {selectedCandidate.sourceComposition === 'combined' ? 'técnica + jurídica' : selectedCandidate.sourceComposition === 'technical_only' ? 'técnica' : selectedCandidate.sourceComposition === 'legal_only' ? 'jurídica' : 'nenhuma fonte aprovada'}.</p></div><span className={`rounded-full border px-2 py-1 text-xs font-medium ${statusTone(selectedCandidate.decisionStatus)}`}>{STATUS_LABEL[selectedCandidate.decisionStatus]}</span></div>
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div><p className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Razões e lacunas</p><ul className="space-y-1 text-sm text-[var(--text-secondary)]">{selectedCandidate.reasons.map((reason) => <li key={reason}>• {reason}</li>)}{selectedCandidate.missingContext.map((field) => <li key={field}>• Contexto ausente: {field}</li>)}{selectedCandidate.missingEvidence.map((key) => <li key={key}>• Evidência ausente: {key}</li>)}{selectedCandidate.unverifiedEvidence.map((key) => <li key={key}>• Evidência ainda não verificada: {key}</li>)}</ul></div>
                      <div><p className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Riscos a revisar</p><ul className="space-y-1 text-sm text-[var(--text-secondary)]">{selectedCandidate.risksToReview.map((risk) => <li key={risk}>• {risk}</li>)}</ul></div>
                    </div>
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div><p className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Pré-condições</p><ul className="space-y-1 text-sm text-[var(--text-secondary)]">{METHOD_APPLICABILITY_MATRIX[selectedCandidate.methodId].preconditions.map((item) => <li key={item}>• {item}</li>)}</ul></div>
                      <div><p className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Evidências exigidas</p><ul className="space-y-1 text-sm text-[var(--text-secondary)]">{selectedCandidate.evidenceChecklist.map((item) => <li key={item}>• {item}</li>)}</ul></div>
                    </div>
                  </Card>
                )}
              </section>

              {decision && (
                <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold text-[var(--text-primary)]">Última decisão profissional</h3><p className="text-sm text-[var(--text-secondary)]">{methodLabel(decision.method_id)} · {decision.professional_name} · {decision.professional_council} {decision.professional_registration}</p></div><span className={`rounded-full border px-2 py-1 text-xs ${invalidated ? 'border-rose-500/30 bg-rose-500/10 text-rose-700' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700'}`}>{invalidated ? 'Invalidada' : 'Confirmada'}</span></div>
                  <p className="text-sm text-[var(--text-secondary)]">{decision.rationale}</p>
                  {!decisionContextUnchanged && <p className="text-xs text-amber-700 dark:text-amber-300">O contexto, as evidências ou a versão do catálogo mudaram desde a decisão. Revalidação não está disponível; uma nova confirmação será necessária quando houver candidato elegível.</p>}
                  {canConfirm && !invalidated && <div className="space-y-2"><label className="block text-sm font-medium text-[var(--text-secondary)]">Motivo para invalidar esta decisão</label><textarea value={invalidationReason} onChange={(event) => setInvalidationReason(event.target.value)} rows={2} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-primary)]" placeholder="Explique a alteração que exige nova análise (mínimo 10 caracteres)." /><Button variant="secondary" disabled={saving || invalidationReason.trim().length < 10} onClick={() => void invalidateDecision()}>Invalidar decisão</Button></div>}
                  {canConfirm && invalidated && <div className="space-y-2"><label className="block text-sm font-medium text-[var(--text-secondary)]">Motivo para revalidar</label><textarea value={revalidationReason} onChange={(event) => setRevalidationReason(event.target.value)} rows={2} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-primary)]" placeholder="Confirme que a situação foi revisada (mínimo 10 caracteres)." /><Button variant="secondary" disabled={saving || !decisionContextUnchanged || revalidationReason.trim().length < 10} onClick={() => void revalidateDecision()}>Revalidar decisão</Button></div>}
                </section>
              )}

              <section className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
                <div><h3 className="font-semibold text-[var(--text-primary)]">Confirmação do responsável técnico</h3><p className="text-sm text-[var(--text-secondary)]">A recomendação não substitui a decisão do profissional. A confirmação só é liberada quando contexto, evidências e critérios aprovados permitem elegibilidade.</p></div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="space-y-1 text-sm sm:col-span-2 lg:col-span-1"><span className="font-medium text-[var(--text-secondary)]">Profissional cadastrado</span><select value={professionalId} onChange={(event) => setProfessionalId(event.target.value)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]"><option value="">Informar manualmente</option>{professionals.map((professional) => <option key={professional.id} value={professional.id}>{professional.name} · {professional.councilType}</option>)}</select></label>
                  <label className="space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Nome do responsável</span><input value={professionalName} onChange={(event) => setProfessionalName(event.target.value)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]" /></label>
                  <label className="space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Conselho</span><input value={professionalCouncil} onChange={(event) => setProfessionalCouncil(event.target.value)} placeholder="CREA, CAU..." className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]" /></label>
                  <label className="space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Registro profissional</span><input value={professionalRegistration} onChange={(event) => setProfessionalRegistration(event.target.value)} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)]" /></label>
                </div>
                <label className="block space-y-1 text-sm"><span className="font-medium text-[var(--text-secondary)]">Justificativa profissional</span><textarea value={rationale} onChange={(event) => setRationale(event.target.value)} rows={3} className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-[var(--text-primary)]" placeholder="Registre a análise do contexto, evidências, restrições e motivo da escolha (mínimo 20 caracteres)." /></label>
                {selectedCandidate?.decisionStatus === 'eligible_with_conditions' && <label className="flex items-start gap-2 text-sm text-[var(--text-secondary)]"><input type="checkbox" checked={conditionsReviewed} onChange={(event) => setConditionsReviewed(event.target.checked)} className="mt-1" />Revisei e aceito explicitamente as condições pendentes.</label>}
                {!canConfirm && <p className="text-xs text-[var(--text-muted)]">Seu perfil não possui a permissão necessária para confirmar uma metodologia.</p>}
                <label className="flex items-start gap-2 text-sm text-[var(--text-secondary)]"><input type="checkbox" checked={normativeBasisAcknowledged} onChange={(event) => setNormativeBasisAcknowledged(event.target.checked)} className="mt-1" />Como responsável técnico, confirmo que analisei a fundamentação técnica primária aprovada e sua aplicabilidade à data-base e ao objeto deste trabalho.</label>
                {selectedCandidate && !['eligible', 'eligible_with_conditions'].includes(selectedCandidate.decisionStatus) && <p className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-300"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" />Confirmação bloqueada: este candidato ainda não está elegível. Corrija as lacunas e obtenha fontes verificadas antes de confirmar.</p>}
                <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-[var(--text-muted)]">Fingerprint do contexto: {selectedCandidate?.contextFingerprint ?? 'indisponível'}</p><Button variant="primary" disabled={!canConfirm || saving || !selectedCandidate || !['eligible', 'eligible_with_conditions'].includes(selectedCandidate.decisionStatus) || rationale.trim().length < 20 || professionalName.trim().length < 3 || professionalCouncil.trim().length < 2 || professionalRegistration.trim().length < 2 || (selectedCandidate.decisionStatus === 'eligible_with_conditions' && !conditionsReviewed) || !normativeBasisAcknowledged} onClick={() => void confirmDecision()}>{saving ? 'Salvando...' : 'Confirmar metodologia'}</Button></div>
              </section>
            </>
          )}
        </div>
        <footer className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-5 py-3 sm:px-6">
          <span className="text-xs text-[var(--text-muted)]">Decisão versionada e imutável · Histórico append-only</span>
          <Button variant="secondary" onClick={onClose}>Fechar</Button>
        </footer>
      </section>
    </div>
  );
}
