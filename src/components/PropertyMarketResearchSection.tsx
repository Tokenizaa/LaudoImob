import {
  AlertTriangle,
  CheckSquare,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  candidateToMarketSampleInput,
  canonicalizeUrl,
  summarizeCandidatesCounts,
} from '../engine/marketResearchEngine';
import {
  buildInitialResearchCriteria,
  triggerPropertyAutoResearch,
} from '../lib/autoResearchClient';
import { formatBRL, formatNumber } from '../engine/valuationEngine';
import {
  listSamples,
  saveSample,
  updatePropertyResearchCandidateReview,
} from '../lib/dataService';
import { getAccessToken } from '../lib/supabase';
import {
  DATA_NATURE_LABELS,
  RESEARCH_STATUS_LABELS,
  type MarketListingCandidate,
  type MarketProviderExecutionResult,
  type MarketProviderStatus,
  type MarketResearchLifecycleStatus,
  type MarketSearchCriteria,
  type Property,
  type PropertyResearchRun,
  type ReferenceDataNature,
  type TechnicalJob,
} from '../types/domain';

interface PropertyMarketResearchSectionProps {
  orgId: string;
  property: Property;
  valuationJobs: TechnicalJob[];
  runs: PropertyResearchRun[];
  candidates: MarketListingCandidate[];
  canWrite: boolean;
  onReload: () => Promise<void>;
  onCreateValuationJob: () => void;
}

const PROVIDER_EXEC_LABEL: Record<MarketProviderExecutionResult['status'], string> = {
  sucesso: 'Retornou dados',
  vazio: 'Sem resultados',
  nao_configurado: 'Não configurado',
  erro: 'Falha temporária',
};

const KIND_LABELS: Record<MarketProviderStatus['kind'], string> = {
  dados_abertos_publicos: 'Fonte pública aberta',
  catalogo_descoberta: 'Catálogo público CKAN',
  portais_imobiliarios: 'Portais imobiliários',
  estatistica_oficial: 'Estatística oficial',
  comercial_api: 'API comercial B2B',
};

function isIncorporable(c: MarketListingCandidate): boolean {
  const nature = c.dataNature ?? 'anuncio';
  const natureAllowed = nature === 'anuncio' || nature === 'transacao';
  return (
    natureAllowed &&
    (c.reviewStatus === 'pendente' || c.reviewStatus === 'incompleto') &&
    typeof c.totalPrice === 'number' &&
    c.totalPrice > 0 &&
    typeof c.area === 'number' &&
    c.area > 0
  );
}

export function PropertyMarketResearchSection({
  orgId,
  property,
  valuationJobs,
  runs,
  candidates,
  canWrite,
  onReload,
  onCreateValuationJob,
}: PropertyMarketResearchSectionProps) {
  const [providers, setProviders] = useState<MarketProviderStatus[]>([]);
  const [natureFilter, setNatureFilter] = useState<'all' | ReferenceDataNature>('all');
  const [showCriteria, setShowCriteria] = useState(false);
  const [criteria, setCriteria] = useState<MarketSearchCriteria>(() =>
    buildInitialResearchCriteria(property),
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [offerAdjustments, setOfferAdjustments] = useState<Record<string, { factor: string; justification: string }>>({});
  const [targetJobId, setTargetJobId] = useState<string>(valuationJobs[0]?.id ?? '');
  const [triggering, setTriggering] = useState(false);
  const [incorporating, setIncorporating] = useState(false);
  const [discardTargetId, setDiscardTargetId] = useState<string | null>(null);
  const [discardReason, setDiscardReason] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setCriteria(buildInitialResearchCriteria(property));
  }, [property]);

  useEffect(() => {
    if (!targetJobId && valuationJobs.length > 0) {
      setTargetJobId(valuationJobs[0].id);
    }
  }, [valuationJobs, targetJobId]);

  const loadProviders = useCallback(async () => {
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch('/api/market/providers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ orgId, city: property.city, state: property.state }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { providers?: MarketProviderStatus[] };
      if (Array.isArray(data.providers)) setProviders(data.providers);
    } catch {
      // silent provider metadata refresh
    }
  }, [orgId, property.city, property.state]);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  const latestRun = runs[0];
  const status: MarketResearchLifecycleStatus =
    property.marketResearchStatus ?? latestRun?.status ?? 'aguardando_pesquisa';
  const isRunning = status === 'pesquisando' || triggering;

  const natureCounts = useMemo(() => {
    const map: Record<string, number> = { all: candidates.length };
    for (const c of candidates) {
      const k = c.dataNature ?? 'anuncio';
      map[k] = (map[k] ?? 0) + 1;
    }
    return map;
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    if (natureFilter === 'all') return candidates;
    return candidates.filter((c) => (c.dataNature ?? 'anuncio') === natureFilter);
  }, [candidates, natureFilter]);

  const counts = useMemo(() => summarizeCandidatesCounts(candidates), [candidates]);
  const researchDataWarnings = useMemo(() => {
    const warnings: string[] = [];
    const hasCoordinates =
      typeof property.latitude === 'number' &&
      Number.isFinite(property.latitude) &&
      typeof property.longitude === 'number' &&
      Number.isFinite(property.longitude);
    if (!property.neighborhood) warnings.push('Bairro não informado: os resultados não podem ser refinados pelo entorno imediato.');
    if (!hasCoordinates) warnings.push('Coordenadas geográficas ausentes: a pesquisa fica em abrangência municipal, sem filtro espacial real por raio.');
    const areaUsed = property.privateArea || property.usefulArea || property.builtArea || property.landArea;
    const titleAreaMatch = property.title.match(/(\d+(?:[.,]\d+)?)\s*m(?:²|2)/i);
    const titleArea = titleAreaMatch ? Number(titleAreaMatch[1].replace(',', '.')) : undefined;
    if (
      property.category === 'urbano' &&
      /apartamento/i.test(property.propertyType) &&
      !property.privateArea &&
      !property.usefulArea &&
      property.builtArea
    ) {
      warnings.push(`Área privativa/útil não informada: a pesquisa utiliza a área construída cadastrada (${formatNumber(property.builtArea)} m²).`);
    }
    if (titleArea && areaUsed && Math.abs(titleArea - areaUsed) > Math.max(2, titleArea * 0.05)) {
      warnings.push(`Inconsistência cadastral: o título indica ${formatNumber(titleArea)} m², mas o campo de área utilizado na pesquisa contém ${formatNumber(areaUsed)} m². Confirme a metragem antes de avaliar comparabilidade.`);
    }
    return warnings;
  }, [property]);

  const handleRun = async (reason: PropertyResearchRun['triggerReason'], force = false) => {
    setTriggering(true);
    setFeedback(null);
    try {
      const res = await triggerPropertyAutoResearch({
        orgId,
        property,
        triggerReason: reason,
        criteriaOverrides: criteria,
        force,
      });
      if (!res.started) {
        setFeedback({ type: 'warn', text: res.reason || 'Não foi possível iniciar a pesquisa.' });
      } else if (res.status === 'sem_referencias' || (res.candidateCount ?? 0) === 0) {
        setFeedback({
          type: 'warn',
          text: res.coverageNote || 'Pesquisa executada e registrada, mas nenhuma referência foi retornada pelas fontes consultadas. Confira os diagnósticos por fonte e complete os dados do imóvel.',
        });
      } else if (res.status === 'parcial') {
        setFeedback({
          type: 'warn',
          text: res.coverageNote || `Pesquisa parcialmente concluída: ${res.candidateCount} referência(s) retornada(s). Revise os diagnósticos das fontes.`,
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `Pesquisa concluída e registrada: ${res.candidateCount ?? 0} referência(s) retornada(s). Revise os comparáveis antes de incorporá-los.`,
        });
      }
      await onReload();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao disparar pesquisa.',
      });
    } finally {
      setTriggering(false);
    }
  };

  const handleIncorporate = async () => {
    if (!targetJobId) {
      setFeedback({
        type: 'warn',
        text: 'Vincule ou crie um trabalho de avaliação para incorporar amostras comparativas.',
      });
      return;
    }
    const chosen = candidates.filter((c) => selectedIds.has(c.id) && isIncorporable(c));
    if (chosen.length === 0) return;
    const missingOfferReview = chosen.find((candidate) => {
      if (candidate.transactionType !== 'oferta') return false;
      const review = offerAdjustments[candidate.id];
      const factor = Number((review?.factor || '').replace(',', '.'));
      return !Number.isFinite(factor) || factor <= 0 || !review?.justification.trim();
    });
    if (missingOfferReview) {
      setFeedback({
        type: 'warn',
        text: `Informe o fator de oferta e a justificativa técnica para “${missingOfferReview.title || missingOfferReview.sourceName}” antes de incorporar os anúncios selecionados.`,
      });
      return;
    }
    setIncorporating(true);
    setFeedback(null);
    try {
      const existing = await listSamples(orgId, targetJobId);
      const existingByCandidateId = new Map(existing.filter((sample) => sample.sourceCandidateId).map((sample) => [sample.sourceCandidateId!, sample]));
      let count = 0;
      let nextSampleNumber = existing.length + 1;
      for (const cand of chosen) {
        const previousSample = existingByCandidateId.get(cand.id);
        const code = previousSample?.code || `AM-${String(nextSampleNumber++).padStart(2, '0')}`;
        const review = offerAdjustments[cand.id];
        const offerAdjustment = cand.transactionType === 'oferta'
          ? { factorOffer: Number((review?.factor ?? '').replace(',', '.')), justification: (review?.justification ?? '').trim() }
          : undefined;
        const sampleInput = candidateToMarketSampleInput(cand, code, offerAdjustment);
        const sampleId = await saveSample(orgId, targetJobId, sampleInput, previousSample?.id);
        await updatePropertyResearchCandidateReview(orgId, property.id, cand.id, {
          reviewStatus: 'incorporado',
          incorporatedSampleId: sampleId,
        });
        count++;
      }
      setSelectedIds(new Set());
      setOfferAdjustments({});
      await onReload();
      setFeedback({
        type: 'ok',
        text: `${count} referência(s) incorporada(s) como amostra(s) no trabalho selecionado.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao incorporar referências.',
      });
    } finally {
      setIncorporating(false);
    }
  };

  const handleDiscard = async (candidateId: string) => {
    try {
      await updatePropertyResearchCandidateReview(orgId, property.id, candidateId, {
        reviewStatus: 'descartado',
        exclusionReason: discardReason.trim() || 'Descartado manualmente pelo avaliador.',
      });
      setDiscardTargetId(null);
      setDiscardReason('');
      await onReload();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao descartar referência.',
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Status header */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Pesquisa imobiliária automática (fontes públicas gratuitas)
              </h2>
              <span
                className={`text-[14px] font-semibold ${
                  status === 'concluida'
                    ? 'text-[var(--status-success-fg)]'
                    : status === 'pesquisando'
                      ? 'text-[var(--accent-primary-fg)]'
                      : status === 'falha_temporaria' || status === 'desatualizada'
                        ? 'text-[var(--status-warning-fg)]'
                        : 'text-[var(--text-muted)]'
                }`}
              >
                · {RESEARCH_STATUS_LABELS[status]}
              </span>
            </div>
            <p className="text-[14px] text-[var(--text-muted)]">
              {property.marketResearchCoverageNote ||
                latestRun?.coverageNote ||
                'Abrangência territorial nacional via IBGE, dados.gov.br e catálogos municipais abertos (sem APIs comerciais pagas).'}
            </p>
            {(property.marketResearchError || latestRun?.errorMessage) && (
              <p className="text-[14px] text-[var(--status-warning-fg)]">
                Detalhe: {property.marketResearchError || latestRun?.errorMessage}
              </p>
            )}
          </div>

          {canWrite && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCriteria((v) => !v)}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer whitespace-nowrap"
              >
                {showCriteria ? 'Ocultar critérios' : 'Ajustar critérios'}
              </button>
              {status === 'falha_temporaria' ? (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => handleRun('retomada', true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B0B] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[#7D4908] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {isRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                  Retomar pesquisa
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => handleRun(status === 'desatualizada' ? 'atualizacao_cadastral' : 'manual', true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {isRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  {status === 'pesquisando'
                    ? 'Pesquisando...'
                    : status === 'desatualizada'
                      ? 'Atualizar pesquisa'
                      : runs.length > 0
                        ? 'Reexecutar pesquisa'
                        : 'Iniciar pesquisa'}
                </button>
              )}
            </div>
          )}
        </div>

        {researchDataWarnings.length > 0 && (
          <div className="rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 space-y-1.5 text-[13px] text-[var(--status-warning-fg)]">
            <p className="font-semibold">Qualidade dos dados do imóvel — impacto na pesquisa</p>
            <ul className="list-disc pl-5 space-y-1">
              {researchDataWarnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          </div>
        )}

        {/* Criteria editor */}
        {showCriteria && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 border-t border-[var(--border-subtle)] pt-4 text-[14px]">
            <div>
              <label className="block text-[13px] text-[var(--text-muted)] mb-1">Bairro</label>
              <input
                value={criteria.neighborhood ?? ''}
                onChange={(e) => setCriteria({ ...criteria, neighborhood: e.target.value || undefined })}
                className="w-full rounded border border-[var(--border-strong)] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-[13px] text-[var(--text-muted)] mb-1">Raio inicial (km)</label>
              <input
                type="number"
                min={0.5}
                max={200}
                step={0.5}
                value={criteria.radiusKm}
                onChange={(e) => setCriteria({ ...criteria, radiusKm: Number(e.target.value) || 2 })}
                className="w-full rounded border border-[var(--border-strong)] px-2.5 py-1.5 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[13px] text-[var(--text-muted)] mb-1">Área mín. (m²)</label>
              <input
                type="number"
                value={criteria.minArea ?? ''}
                onChange={(e) =>
                  setCriteria({ ...criteria, minArea: e.target.value === '' ? undefined : Number(e.target.value) })
                }
                className="w-full rounded border border-[var(--border-strong)] px-2.5 py-1.5 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[13px] text-[var(--text-muted)] mb-1">Área máx. (m²)</label>
              <input
                type="number"
                value={criteria.maxArea ?? ''}
                onChange={(e) =>
                  setCriteria({ ...criteria, maxArea: e.target.value === '' ? undefined : Number(e.target.value) })
                }
                className="w-full rounded border border-[var(--border-strong)] px-2.5 py-1.5 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[13px] text-[var(--text-muted)] mb-1">Filtro</label>
              <select
                value={criteria.transactionFilter}
                onChange={(e) =>
                  setCriteria({
                    ...criteria,
                    transactionFilter: e.target.value as MarketSearchCriteria['transactionFilter'],
                  })
                }
                className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1.5"
              >
                <option value="todos">Todos os tipos</option>
                <option value="transacao">Transações</option>
                <option value="oferta">Ofertas</option>
              </select>
            </div>
          </div>
        )}

        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-[14px] ${
              feedback.type === 'ok'
                ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]'
                : feedback.type === 'warn'
                  ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]'
                  : 'border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-fg)]'
            }`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Latest run summary */}
        {latestRun && (
          <div className="border-t border-[var(--border-subtle)] pt-4 space-y-2 text-[14px]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--text-muted)]">
              <span>
                Última execução: <strong className="text-[var(--text-primary)]">{new Date(latestRun.startedAtIso).toLocaleString('pt-BR')}</strong>
                {' '}· Origem: {latestRun.triggerReason.replace('_', ' ')}
              </span>
              <span className="font-mono text-[13px] text-[var(--text-muted)]">{latestRun.id}</span>
            </div>
            {latestRun.providersQueried && latestRun.providersQueried.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {latestRun.providersQueried.map((pq) => (
                  <div key={pq.providerId} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2">
                    <p className="font-medium text-[var(--text-primary)]">
                      {pq.name} · {PROVIDER_EXEC_LABEL[pq.status]} ({pq.returnedCount})
                    </p>
                    {pq.message && <p className="text-[13px] text-[var(--text-muted)] mt-0.5">{pq.message}</p>}
                  </div>
                ))}
              </div>
            )}
            {latestRun.adjustmentsApplied && latestRun.adjustmentsApplied.length > 0 && (
              <p className="text-[13px] text-[var(--status-warning-fg)] bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded px-3 py-2">
                <strong className="font-semibold">Expansão progressiva registrada:</strong>{' '}
                {latestRun.adjustmentsApplied.join(' · ')}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Results separated strictly by dataNature */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border-subtle)] pb-2 text-[14px]">
            {(
              [
                ['all', `Todos (${natureCounts.all ?? 0})`],
                ['transacao', `Transações (${natureCounts.transacao ?? 0})`],
                ['anuncio', `Anúncios (${natureCounts.anuncio ?? 0})`],
                ['cadastro_imobiliario', `Cadastros (${natureCounts.cadastro_imobiliario ?? 0})`],
                ['estatistica_agregada', `Estatísticas (${natureCounts.estatistica_agregada ?? 0})`],
                ['outra_referencia', `Outras fontes (${natureCounts.outra_referencia ?? 0})`],
              ] as Array<['all' | ReferenceDataNature, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setNatureFilter(key)}
                className={`px-2.5 py-1.5 rounded font-medium cursor-pointer whitespace-nowrap transition-colors ${
                  natureFilter === key
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <p className="text-[13px] text-[var(--text-muted)] tabular-nums">
            {counts.valid} válido(s) · {counts.incorporated} incorporado(s) · {counts.incomplete} informativo(s)/incompleto(s)
          </p>
        </div>

        {/* Incorporate action bar */}
        {canWrite && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2.5 text-[14px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[var(--text-muted)]">Incorporar amostras em:</span>
              {valuationJobs.length > 0 ? (
                <select
                  value={targetJobId}
                  onChange={(e) => setTargetJobId(e.target.value)}
                  className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[14px]"
                >
                  {valuationJobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.code || j.id} — {j.title}
                    </option>
                  ))}
                </select>
              ) : (
                <button
                  type="button"
                  onClick={onCreateValuationJob}
                  className="text-[var(--accent-primary-fg)] font-medium hover:underline cursor-pointer"
                >
                  Abrir trabalho de avaliação primeiro
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={selectedIds.size === 0 || incorporating || !targetJobId}
              onClick={handleIncorporate}
              className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {incorporating ? 'Incorporando...' : `Incorporar selecionados (${selectedIds.size})`}
            </button>
          </div>
        )}

        {canWrite && candidates.some((candidate) => selectedIds.has(candidate.id) && candidate.transactionType === 'oferta' && isIncorporable(candidate)) && (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3 space-y-3">
            <div>
              <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">Revisão dos fatores de oferta</h4>
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                Anúncios não são transações concluídas. Informe o fator de cada oferta e registre a justificativa técnica; o sistema não presume desconto.
                Use 1,00 quando não houver ajuste justificado.
              </p>
            </div>
            {candidates.filter((candidate) => selectedIds.has(candidate.id) && candidate.transactionType === 'oferta' && isIncorporable(candidate)).map((candidate) => (
              <div key={candidate.id} className="grid grid-cols-1 gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 md:grid-cols-[minmax(0,1fr)_130px_minmax(0,2fr)] md:items-start">
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-[var(--text-primary)]">{candidate.title || candidate.sourceName}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">{candidate.sourceName} · {formatBRL(candidate.totalPrice || 0)} · {formatNumber(candidate.area || 0)} m²</p>
                </div>
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--text-secondary)]">Fator de oferta</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={offerAdjustments[candidate.id]?.factor ?? ''}
                    onChange={(event) => setOfferAdjustments((current) => ({
                      ...current,
                      [candidate.id]: { factor: event.target.value, justification: current[candidate.id]?.justification ?? '' },
                    }))}
                    placeholder="Ex.: 0,95"
                    className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-[13px] text-[var(--text-primary)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--text-secondary)]">Justificativa técnica</span>
                  <textarea
                    value={offerAdjustments[candidate.id]?.justification ?? ''}
                    onChange={(event) => setOfferAdjustments((current) => ({
                      ...current,
                      [candidate.id]: { factor: current[candidate.id]?.factor ?? '', justification: event.target.value },
                    }))}
                    rows={2}
                    placeholder="Registre a fonte, evidência ou critério que sustenta o ajuste."
                    className="w-full resize-y rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-[13px] text-[var(--text-primary)]"
                  />
                </label>
              </div>
            ))}
          </div>
        )}

        {filteredCandidates.length === 0 ? (
          <div className="py-8 text-center text-[14px] text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] rounded-lg space-y-2">
            <Search className="h-5 w-5 mx-auto text-[var(--text-muted)]" />
            <p>
              {candidates.length === 0
                ? 'Nenhuma referência pública coletada ainda para este imóvel.'
                : 'Nenhum registro nesta natureza de dado.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-lg">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-2.5 py-2 w-8"></th>
                  <th className="px-2.5 py-2 font-medium">Fonte / Referência</th>
                  <th className="px-2.5 py-2 font-medium">Natureza do dado</th>
                  <th className="px-2.5 py-2 font-medium text-right">Preço</th>
                  <th className="px-2.5 py-2 font-medium text-right">Área</th>
                  <th className="px-2.5 py-2 font-medium text-right">R$/m²</th>
                  <th className="px-2.5 py-2 font-medium">Situação</th>
                  <th className="px-2.5 py-2 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredCandidates.slice(0, 100).map((c) => {
                  const nature = c.dataNature ?? 'anuncio';
                  const eligible = canWrite && isIncorporable(c);
                  const safeUrl = canonicalizeUrl(c.listingUrl);
                  return (
                    <tr
                      key={c.id}
                      className={c.reviewStatus === 'descartado' ? 'bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]' : 'hover:bg-[var(--bg-surface-hover)]'}
                    >
                      <td className="px-2.5 py-2.5">
                        {eligible && (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(c.id)) next.delete(c.id);
                                else next.add(c.id);
                                return next;
                              })
                            }
                            className="cursor-pointer"
                          >
                            {selectedIds.has(c.id) ? (
                              <CheckSquare className="h-3.5 w-3.5 text-[var(--accent-primary-fg)]" />
                            ) : (
                              <Square className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            )}
                          </button>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 max-w-[260px]">
                        <p className="font-medium text-[var(--text-primary)]">{c.title || c.sourceName}</p>
                        <p className="text-[13px] text-[var(--text-muted)]">{c.sourceName}</p>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--accent-primary-fg)] hover:underline mt-0.5"
                          >
                            Abrir fonte oficial <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {c.limitations && (
                          <p className="text-[13px] text-[var(--text-muted)] mt-0.5">{c.limitations}</p>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <p className="font-medium text-[var(--text-secondary)]">{DATA_NATURE_LABELS[nature]}</p>
                        <p className="text-[13px] text-[var(--text-muted)]">
                          {nature === 'anuncio' || nature === 'transacao'
                            ? 'Comparável individual'
                            : 'Informativa — não usar direto em regressão'}
                        </p>
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                        {c.totalPrice ? formatBRL(c.totalPrice) : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                        {c.area ? `${formatNumber(c.area)} m²` : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                        {c.unitPrice ? formatBRL(c.unitPrice) : '—'}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <p className="font-medium text-[var(--text-secondary)]">{c.reviewStatus}</p>
                        {c.exclusionReason && (
                          <p className="text-[13px] text-[var(--text-muted)] truncate max-w-[140px]" title={c.exclusionReason}>
                            {c.exclusionReason}
                          </p>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 text-right">
                        {canWrite && c.reviewStatus !== 'incorporado' && c.reviewStatus !== 'descartado' && (
                          <button
                            type="button"
                            onClick={() => {
                              setDiscardTargetId(c.id);
                              setDiscardReason('');
                            }}
                            className="text-[var(--status-error-fg)] hover:underline cursor-pointer"
                          >
                            Descartar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {discardTargetId && (
          <div className="rounded-lg border border-[var(--status-error-border)] bg-[var(--status-error-bg)] p-3 flex flex-col sm:flex-row sm:items-center gap-2 text-[14px]">
            <input
              value={discardReason}
              onChange={(e) => setDiscardReason(e.target.value)}
              placeholder="Justificativa do descarte..."
              className="flex-1 rounded border border-[var(--status-error-border)] bg-[var(--bg-surface)] px-3 py-1.5"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDiscardTargetId(null)}
                className="px-2.5 py-1.5 text-[var(--text-muted)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDiscard(discardTargetId)}
                className="rounded bg-[#991B1B] px-3 py-1.5 text-white font-medium hover:bg-[#7F1D1D] cursor-pointer"
              >
                Confirmar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Transparent Provider Coverage Table */}
      {providers.length > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div>
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Fontes públicas gratuitas consultadas e limitações reais
            </h3>
            <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
              O BaseTécnica aceita imóveis em todos os 5.570 municípios brasileiros, mas a existência de transações individuais estruturadas depende da publicação aberta por cada município.
            </p>
          </div>
          <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-lg">
            <table className="w-full text-[13px] text-left">
              <thead className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-3 py-2 font-medium">Fonte</th>
                  <th className="px-3 py-2 font-medium">Tipo</th>
                  <th className="px-3 py-2 font-medium">Natureza</th>
                  <th className="px-3 py-2 font-medium">Situação para {property.city}/{property.state}</th>
                  <th className="px-3 py-2 font-medium">Limitações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {providers.map((p) => (
                  <tr key={p.providerId}>
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{p.name}</td>
                    <td className="px-3 py-2 text-[var(--text-muted)]">{KIND_LABELS[p.kind]}</td>
                    <td className="px-3 py-2 text-[var(--text-muted)]">{DATA_NATURE_LABELS[p.dataNature]}</td>
                    <td className="px-3 py-2">
                      {!p.configured ? (
                        <span className="text-[var(--status-warning-fg)] font-medium">Opcional (não configurado)</span>
                      ) : (
                        <span className="text-[var(--status-success-fg)] font-medium">Ativa</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[var(--text-muted)]">{p.limitations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Run History */}
      {runs.length > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
          <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Histórico de execuções</h3>
          <div className="divide-y divide-[var(--border-subtle)] text-[14px]">
            {runs.map((r) => (
              <div key={r.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium text-[var(--text-primary)]">{RESEARCH_STATUS_LABELS[r.status]}</span>
                  <span className="text-[var(--text-muted)]"> · {r.triggerReason.replace('_', ' ')}</span>
                  <p className="text-[13px] text-[var(--text-muted)]">{r.coverageNote || r.errorMessage || '—'}</p>
                </div>
                <div className="text-right font-mono text-[13px] text-[var(--text-muted)] tabular-nums">
                  <p>{new Date(r.startedAtIso).toLocaleString('pt-BR')}</p>
                  <p>{r.counts.found} ref. encontrada(s)</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
