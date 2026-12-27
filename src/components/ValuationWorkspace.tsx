import { ExternalLink, Plus, Save, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { canonicalizeUrl } from '../engine/marketResearchEngine';
import {
  formatBRL,
  formatNumber,
  runCapitalizacaoRenda,
  runEvolutivo,
  runFactorHomogenization,
  runInvolutivo,
  runMultipleLinearRegression,
  type EvolutivoInput,
} from '../engine/valuationEngine';
import { deleteSample, isDemoSample, listPropertyResearchCandidates, listPropertyResearchRuns, saveCalculation, saveSample, saveSamplesBatch } from '../lib/dataService';
import type { CalculationRecord, MarketSample, Property, TechnicalJob } from '../types/domain';
import { PropertyMarketResearchSection } from './PropertyMarketResearchSection';
import { parseMarketSampleCsv } from '../lib/marketSampleCsv';

interface ValuationWorkspaceProps {
  orgId: string;
  job: TechnicalJob;
  property?: Property;
  samples: MarketSample[];
  calculations: CalculationRecord[];
  canWrite: boolean;
  onRefresh: () => Promise<void>;
}

type SubTab = 'amostras' | 'comparativo' | 'metodos' | 'memoria';

export function ValuationWorkspace({
  orgId,
  job,
  property,
  samples,
  calculations,
  canWrite,
  onRefresh,
}: ValuationWorkspaceProps) {
  const [subTab, setSubTab] = useState<SubTab>('amostras');
  const [compMode, setCompMode] = useState<'homogeneizacao_fatores' | 'regressao_linear'>('regressao_linear');
  const [subjectArea, setSubjectArea] = useState(
    String(property?.privateArea || property?.builtArea || property?.landArea || ''),
  );
  const [subjectLoc, setSubjectLoc] = useState('');
  const [subjectAge, setSubjectAge] = useState(property?.apparentAge !== undefined ? String(property.apparentAge) : '');

  // New sample form
  const [smp, setSmp] = useState({
    code: `AM-${String(samples.length + 1).padStart(2, '0')}`,
    source: '',
    transactionType: 'oferta' as 'oferta' | 'transacao',
    totalPrice: '',
    area: '',
    locationIndex: '',
    ageYears: '',
    factorOffer: '',
    factorOfferJustification: '',
    factorLocation: '1.0',
    factorConservation: '1.0',
    factorArea: '1.0',
    notes: '',
  });
  const [csvText, setCsvText] = useState('');
  const [showCsv, setShowCsv] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [editingSampleId, setEditingSampleId] = useState<string | null>(null);
  const [sanitizationAcknowledgedHash, setSanitizationAcknowledgedHash] = useState<string | null>(null);
  const [propertyResearchRuns, setPropertyResearchRuns] = useState<import('../types/domain').PropertyResearchRun[]>([]);
  const [propertyResearchCandidates, setPropertyResearchCandidates] = useState<import('../types/domain').MarketListingCandidate[]>([]);

  const loadPropertyResearch = useCallback(async () => {
    if (!property) {
      setPropertyResearchRuns([]);
      setPropertyResearchCandidates([]);
      return;
    }
    const [runs, candidates] = await Promise.all([
      listPropertyResearchRuns(orgId, property.id),
      listPropertyResearchCandidates(orgId, property.id),
    ]);
    setPropertyResearchRuns(runs);
    setPropertyResearchCandidates(candidates);
  }, [orgId, property?.id]);

  useEffect(() => {
    void loadPropertyResearch().catch((error) => {
      console.error('Falha ao carregar a pesquisa do imóvel:', error);
    });
  }, [loadPropertyResearch]);

  const refreshPropertyResearch = async () => {
    await loadPropertyResearch();
    await onRefresh();
  };

  // Alternative methods state
  const [evol, setEvol] = useState({
    landValue: '',
    builtArea: property?.builtArea ? String(property.builtArea) : '',
    unitConstructionCost: '',
    apparentAge: property?.apparentAge !== undefined ? String(property.apparentAge) : '',
    usefulLife: '',
    heideckeCode: '' as EvolutivoInput['heideckeCode'],
    commercializationFactor: '',
  });
  const [invol, setInvol] = useState({
    vgvTotal: '',
    landArea: property?.landArea ? String(property.landArea) : '',
    builtArea: property?.builtArea ? String(property.builtArea) : '',
    constructionCostPerSqm: '',
    bdiPct: '',
    taxesAndSalesPct: '',
    developerMarginPct: '',
    projectMonths: '',
    monthlyDiscountRatePct: '',
  });
  const [renda, setRenda] = useState({
    monthlyGrossRent: '',
    vacancyRatePct: '',
    operatingExpensesPct: '',
    monthlyCapRatePct: '',
    projectionMonths: '',
    discountRateMonthlyPct: '',
    residualSaleValue: '',
  });

  const num = (v: string, fallback = 0) => {
    if (!v.trim()) return fallback;
    const parsed = Number(v.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  const comparativeResult = useMemo(() => {
    const area = num(subjectArea, Number.NaN);
    if (compMode === 'homogeneizacao_fatores') {
      return runFactorHomogenization(samples, area);
    }
    return runMultipleLinearRegression(samples, {
      area,
      locationIndex: num(subjectLoc, Number.NaN),
      ageYears: num(subjectAge, Number.NaN),
    });
  }, [samples, compMode, subjectArea, subjectLoc, subjectAge]);

  const sanitizationExcludedItems = comparativeResult.sanitizationDiagnostics?.excludedItems ?? [];
  const hasSanitizationExclusions = sanitizationExcludedItems.length > 0;
  const sanitizationReviewed = !hasSanitizationExclusions || sanitizationAcknowledgedHash === comparativeResult.inputHash;

  useEffect(() => {
    if (sanitizationAcknowledgedHash && sanitizationAcknowledgedHash !== comparativeResult.inputHash) {
      setSanitizationAcknowledgedHash(null);
    }
  }, [comparativeResult.inputHash, sanitizationAcknowledgedHash]);

  const evolResult = useMemo(
    () =>
      runEvolutivo({
        landValue: num(evol.landValue),
        builtArea: num(evol.builtArea, Number.NaN),
        unitConstructionCost: num(evol.unitConstructionCost),
        apparentAge: num(evol.apparentAge, Number.NaN),
        usefulLife: num(evol.usefulLife, Number.NaN),
        heideckeCode: evol.heideckeCode,
        commercializationFactor: num(evol.commercializationFactor, Number.NaN),
      }),
    [evol],
  );

  const involResult = useMemo(
    () =>
      runInvolutivo({
        vgvTotal: num(invol.vgvTotal, Number.NaN),
        landArea: num(invol.landArea, Number.NaN),
        builtArea: num(invol.builtArea, Number.NaN),
        constructionCostPerSqm: num(invol.constructionCostPerSqm, Number.NaN),
        bdiPct: num(invol.bdiPct, Number.NaN),
        taxesAndSalesPct: num(invol.taxesAndSalesPct, Number.NaN),
        developerMarginPct: num(invol.developerMarginPct, Number.NaN),
        projectMonths: num(invol.projectMonths, Number.NaN),
        monthlyDiscountRatePct: num(invol.monthlyDiscountRatePct, Number.NaN),
      }),
    [invol],
  );

  const rendaResult = useMemo(
    () =>
      runCapitalizacaoRenda({
        monthlyGrossRent: num(renda.monthlyGrossRent, Number.NaN),
        vacancyRatePct: num(renda.vacancyRatePct, Number.NaN),
        operatingExpensesPct: num(renda.operatingExpensesPct, Number.NaN),
        monthlyCapRatePct: num(renda.monthlyCapRatePct, Number.NaN),
        projectionMonths: num(renda.projectionMonths, Number.NaN),
        discountRateMonthlyPct: num(renda.discountRateMonthlyPct, Number.NaN),
        residualSaleValue: num(renda.residualSaleValue, Number.NaN),
      }),
    [renda],
  );

  const handleAddSample = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalPrice = num(smp.totalPrice);
    const area = num(smp.area);
    const factorOffer = smp.transactionType === 'transacao' ? 1 : num(smp.factorOffer, Number.NaN);
    if (!smp.source.trim() || totalPrice <= 0 || area <= 0) {
      setFeedback('Informe fonte, preço total (> 0) e área (> 0).');
      return;
    }
    if (smp.transactionType === 'oferta' && (!Number.isFinite(factorOffer) || factorOffer <= 0)) {
      setFeedback('Informe um fator de oferta válido para esta amostra.');
      return;
    }
    if (smp.transactionType === 'oferta' && !smp.factorOfferJustification.trim()) {
      setFeedback('Registre a justificativa técnica do fator de oferta. Um desconto padrão não será presumido.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await saveSample(orgId, job.id, {
        code: smp.code.trim() || `AM-${samples.length + 1}`,
        source: smp.source.trim(),
        collectionDate: new Date().toISOString().slice(0, 10),
        transactionType: smp.transactionType,
        totalPrice,
        area,
        locationIndex: smp.locationIndex.trim() ? num(smp.locationIndex, 1) : undefined,
        ageYears: smp.ageYears.trim() ? num(smp.ageYears, 0) : undefined,
        factorOffer,
        factorOfferJustification: smp.transactionType === 'oferta' ? smp.factorOfferJustification.trim() : undefined,
        factorLocation: num(smp.factorLocation, 1),
        factorConservation: num(smp.factorConservation, 1),
        factorArea: num(smp.factorArea, 1),
        notes: smp.notes.trim() || undefined,
        excluded: false,
      }, editingSampleId ?? undefined);
      setEditingSampleId(null);
      setSmp({
        code: `AM-${String(samples.length + 2).padStart(2, '0')}`,
        source: '',
        transactionType: 'oferta',
        totalPrice: '',
        area: '',
        locationIndex: '',
        ageYears: '',
        factorOffer: '',
        factorOfferJustification: '',
        factorLocation: '1.0',
        factorConservation: '1.0',
        factorArea: '1.0',
        notes: '',
      });
      setFeedback(editingSampleId ? 'Amostra atualizada com sucesso.' : 'Amostra registrada com sucesso.');
      await onRefresh();
    } catch (err) {
      console.error(err);
      setFeedback('Falha ao registrar amostra.');
    } finally {
      setSaving(false);
    }
  };

  const handleImportCsv = async () => {
    const parsed = parseMarketSampleCsv(csvText);
    if (parsed.errors.length > 0) {
      setFeedback(`Importação cancelada: ${parsed.errors.slice(0, 5).join(' ')}${parsed.errors.length > 5 ? ` E mais ${parsed.errors.length - 5} erro(s).` : ''}`);
      return;
    }
    if (parsed.rows.length === 0) {
      setFeedback('Nenhuma amostra válida foi encontrada na planilha.');
      return;
    }

    const existingCodes = new Set(samples.map((sample) => sample.code.trim().toLowerCase()));
    const existingExternalIds = new Set(samples.map((sample) => sample.externalId).filter((value): value is string => Boolean(value)));
    const existingUrls = new Set(samples.map((sample) => canonicalizeUrl(sample.listingUrl)).filter((value): value is string => Boolean(value)));
    const incomingCodes = new Set<string>();
    const incomingExternalIds = new Set<string>();
    const incomingUrls = new Set<string>();
    const duplicates: number[] = [];

    for (const row of parsed.rows) {
      const code = row.code?.trim().toLowerCase();
      const url = canonicalizeUrl(row.listingUrl);
      const duplicate =
        (code && (existingCodes.has(code) || incomingCodes.has(code))) ||
        (row.externalId && (existingExternalIds.has(row.externalId) || incomingExternalIds.has(row.externalId))) ||
        (url && (existingUrls.has(url) || incomingUrls.has(url)));
      if (duplicate) duplicates.push(row.lineNumber);
      if (code) incomingCodes.add(code);
      if (row.externalId) incomingExternalIds.add(row.externalId);
      if (url) incomingUrls.add(url);
    }
    if (duplicates.length > 0) {
      setFeedback(`Importação cancelada para evitar duplicações. Revise as linhas ${duplicates.join(', ')}.`);
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const collectionDate = new Date().toISOString().slice(0, 10);
      const batch = parsed.rows.map((row, index) => ({
        code: row.code?.trim() || `IMP-${String(samples.length + index + 1).padStart(2, '0')}`,
        source: row.source,
        collectionDate,
        transactionType: row.transactionType,
        totalPrice: row.totalPrice,
        area: row.area,
        locationIndex: row.locationIndex,
        ageYears: row.ageYears,
        factorOffer: row.factorOffer,
        factorOfferJustification: row.factorOfferJustification,
        factorLocation: row.factorLocation,
        factorConservation: row.factorConservation,
        factorArea: row.factorArea,
        listingUrl: row.listingUrl,
        externalId: row.externalId,
        excluded: false,
      }));
      await saveSamplesBatch(orgId, job.id, batch);
      setCsvText('');
      setShowCsv(false);
      setFeedback(`${batch.length} amostra(s) importada(s) em uma única gravação. Nenhuma linha foi ignorada.`);
      await onRefresh();
    } catch (err) {
      console.error(err);
      setFeedback(err instanceof Error ? err.message : 'Erro ao importar planilha. Nenhuma linha foi confirmada.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveComparative = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const nextVer = (calculations[0]?.versionNumber ?? 0) + 1;
      if (comparativeResult.warnings.length > 0) throw new Error(`Resolva os alertas técnicos antes de registrar: ${comparativeResult.warnings.join(' ')}`);
      if (!comparativeResult.canReportCentralEstimate) throw new Error('A análise ainda não possui evidência suficiente para registrar um valor central.');
      if (hasSanitizationExclusions && !sanitizationReviewed) throw new Error('Revise as amostras fora da faixa de saneamento e confirme a decisão antes de registrar a memória de cálculo.');
      await saveCalculation(orgId, job.id, {
        versionNumber: nextVer,
        method: 'comparativo_direto',
        modelName: comparativeResult.modelName,
        summary: `Hash ${comparativeResult.inputHash} · ${comparativeResult.formulaTrace.join(' | ')}`.slice(0, 1950),
        estimatedValue: comparativeResult.canReportCentralEstimate
          ? comparativeResult.estimatedTotalValue
          : undefined,
        estimatedUnitValue: comparativeResult.canReportCentralEstimate
          ? comparativeResult.estimatedUnitValue
          : undefined,
        minInterval80: comparativeResult.canReportCentralEstimate
          ? comparativeResult.interval80.min
          : undefined,
        maxInterval80: comparativeResult.canReportCentralEstimate
          ? comparativeResult.interval80.max
          : undefined,
        rSquared: comparativeResult.rSquared,
        adjustedRSquared: comparativeResult.adjustedRSquared,
        fStatistic: comparativeResult.fStatistic,
        stdError: comparativeResult.stdError,
        framingGrade: comparativeResult.framingGrade,
        precisionGrade: comparativeResult.precisionGrade,
        parameters: {
          mode: comparativeResult.mode,
          subjectArea: num(subjectArea),
          subjectLoc: num(subjectLoc),
          subjectAge: num(subjectAge),
          inputHash: comparativeResult.inputHash,
          sampleSnapshot: samples.map((sample) => ({ ...sample })),
          factors: samples.map((sample) => ({
            id: sample.id,
            factorOffer: sample.factorOffer,
            factorOfferJustification: sample.factorOfferJustification,
            factorLocation: sample.factorLocation,
            factorConservation: sample.factorConservation,
            factorArea: sample.factorArea,
          })),
        },
        results: {
          inputHash: comparativeResult.inputHash,
          formulaTrace: comparativeResult.formulaTrace,
          canReportCentralEstimate: comparativeResult.canReportCentralEstimate,
          validSamplesCount: comparativeResult.validSamplesCount,
          excludedSamplesCount: comparativeResult.excludedSamplesCount,
          offerCount: comparativeResult.offerCount,
          transactionCount: comparativeResult.transactionCount,
          demoSamplesCount: comparativeResult.demoSamplesCount,
          interval80: comparativeResult.interval80,
          confidenceInterval80: comparativeResult.confidenceInterval80,
          predictionInterval80: comparativeResult.predictionInterval80,
          meanSe: comparativeResult.meanSe,
          predictionSe: comparativeResult.predictionSe,
          sanitizationRange: comparativeResult.sanitizationRange,
          sanitizationDiagnostics: comparativeResult.sanitizationDiagnostics,
          sanitizationReviewAcknowledged: hasSanitizationExclusions ? sanitizationReviewed : null,
          sanitizationReviewHash: hasSanitizationExclusions && sanitizationReviewed ? comparativeResult.inputHash : null,
          sanitizationReviewedAt: hasSanitizationExclusions && sanitizationReviewed ? new Date().toISOString() : null,
          coefficients: comparativeResult.coefficients,
          residuals: comparativeResult.residuals,
          extrapolatedVariables: comparativeResult.extrapolatedVariables,
          framingGrade: comparativeResult.framingGrade,
          precisionGrade: comparativeResult.precisionGrade,
        },
        warnings: comparativeResult.warnings.slice(0, 20),
      });
      setFeedback(`Memória de cálculo v${nextVer} salva com hash ${comparativeResult.inputHash}.`);
      await onRefresh();
    } catch (err) {
      console.error(err);
      setFeedback(err instanceof Error ? err.message : 'Erro ao salvar memória de cálculo.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMethodCalc = async (
    method: 'evolutivo' | 'involutivo' | 'capitalizacao_renda',
    modelName: string,
    estimatedValue: number,
    trace: string[],
    warnings: string[],
    hash: string,
    parameters: Record<string, unknown> = {},
    resultSnapshot: Record<string, unknown> = {},
  ) => {
    setSaving(true);
    setFeedback(null);
    try {
      if (warnings.length > 0) throw new Error(`Resolva os alertas antes de registrar: ${warnings.join(' ')}`);
      if (!Number.isFinite(estimatedValue) || estimatedValue <= 0) throw new Error('Informe dados reais válidos para obter um valor positivo.');
      const nextVer = (calculations[0]?.versionNumber ?? 0) + 1;
      await saveCalculation(orgId, job.id, {
        versionNumber: nextVer,
        method,
        modelName,
        summary: `Hash ${hash} · ${trace.join(' | ')}`.slice(0, 1950),
        estimatedValue,
        parameters: { ...parameters, hash },
        results: { ...resultSnapshot, formulaTrace: trace },
        warnings: warnings.slice(0, 20),
      });
      setFeedback(`Cálculo v${nextVer} (${modelName}) registrado.`);
      await onRefresh();
    } catch (err) {
      console.error(err);
      setFeedback(err instanceof Error ? err.message : 'Erro ao salvar cálculo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="space-y-3">
        <div>
          <h2 className="text-[18px] font-semibold text-[var(--text-primary)]">Avaliação do imóvel</h2>
          <p className="mt-1 text-[14px] text-[var(--text-muted)]">Organize os dados de mercado, escolha o método e registre a memória de cálculo.</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-subtle)]">
          {([
            ['amostras', 'Pesquisa de mercado'],
            ['comparativo', 'Comparativo Direto'],
            ['metodos', 'Outros métodos'],
            ['memoria', 'Memória de cálculo'],
          ] as Array<[SubTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 rounded-md text-[14px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                subTab === id ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {feedback && <p className="text-[14px] font-medium text-[var(--accent-primary-fg)]">{feedback}</p>}
        </div>
      </div>

      {/* TAB 1: MARKET SAMPLES */}
      {subTab === 'amostras' && (
        <div className="space-y-5">
          {samples.some((s) => isDemoSample(s)) && (
            <div className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-[14px] text-[var(--status-warning-fg)]">
              <strong className="font-semibold">Amostras demonstrativas [DEMO] detectadas:</strong>{' '}
              este trabalho contém dados ilustrativos marcados como <code className="font-mono">[DEMO]</code>. Eles servem apenas para testar o sistema e <strong>não devem</strong> ser usados em avaliações reais.
            </div>
          )}

          {property ? (
            <PropertyMarketResearchSection
              orgId={orgId}
              property={property}
              valuationJobs={[job]}
              runs={propertyResearchRuns}
              candidates={propertyResearchCandidates}
              canWrite={canWrite}
              onReload={refreshPropertyResearch}
              onCreateValuationJob={() => undefined}
            />
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-[14px] text-[var(--text-muted)]">
              Vincule um imóvel a este trabalho para pesquisar, revisar e incorporar referências de mercado.
            </div>
          )}

          {canWrite && (
            <details open={Boolean(editingSampleId)} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <summary className="cursor-pointer text-[15px] font-semibold text-[var(--text-primary)]">{editingSampleId ? 'Editar comparável' : 'Adicionar comparável manualmente'}</summary>
              <div className="mt-4">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-[14px] font-medium text-[var(--text-primary)]">Dados do comparável</h3>
                  <p className="text-[13px] text-[var(--text-muted)]">Use quando coletar dados diretamente em cartório, imobiliárias ou pesquisa de campo.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCsv(!showCsv)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-[14px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Importar planilha (CSV/TSV)
                </button>
              </div>

              {showCsv && (
                <div className="mb-5 p-4 rounded-lg bg-[var(--bg-surface-subtle)] border border-[var(--border-subtle)] space-y-2.5">
                  <p className="text-[14px] text-[var(--text-muted)]">
                    Cole CSV/TSV com cabeçalho: <code className="font-mono">codigo;fonte;preco_total;area_m2;tipo;indice_localizacao;idade_anos;fator_oferta;justificativa_fator_oferta;fator_localizacao;fator_conservacao;fator_area;url;id_externo</code>. Para ofertas, fator e justificativa são obrigatórios; transações usam fator 1,00.
                  </p>
                  <textarea
                    rows={4}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder={'codigo;fonte;preco_total;area_m2;tipo;indice_localizacao;idade_anos;fator_oferta;justificativa_fator_oferta\nAM-10;Portal X;950000;95;oferta;1,02;12;0,92;Ajuste sustentado por pesquisa local'}
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] font-mono text-[var(--text-primary)]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCsv(false)}
                      className="text-[14px] text-[var(--text-muted)] px-3 py-1.5 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleImportCsv}
                      className="rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                    >
                      Processar importação
                    </button>
                  </div>
                </div>
              )}

              <form onSubmit={handleAddSample} className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">Código</label>
                  <input
                    value={smp.code}
                    onChange={(e) => setSmp({ ...smp, code: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">Fonte *</label>
                  <input
                    required
                    value={smp.source}
                    onChange={(e) => setSmp({ ...smp, source: e.target.value })}
                    placeholder="Portal / Cartório / Imobiliária"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px]"
                  />
                </div>
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">Tipo</label>
                  <select
                    value={smp.transactionType}
                    onChange={(e) =>
                      setSmp({
                        ...smp,
                        transactionType: e.target.value as 'oferta' | 'transacao',
                        factorOffer: e.target.value === 'transacao' ? '1.0' : '',
                        factorOfferJustification: '',
                      })
                    }
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px]"
                  >
                    <option value="oferta">Oferta</option>
                    <option value="transacao">Transação</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">Preço total (R$) *</label>
                  <input
                    required
                    value={smp.totalPrice}
                    onChange={(e) => setSmp({ ...smp, totalPrice: e.target.value })}
                    placeholder="1250000"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">Área (m²) *</label>
                  <input
                    required
                    value={smp.area}
                    onChange={(e) => setSmp({ ...smp, area: e.target.value })}
                    placeholder="110"
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">Índ. localiz.</label>
                  <input
                    value={smp.locationIndex}
                    onChange={(e) => setSmp({ ...smp, locationIndex: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">Idade (anos)</label>
                  <input
                    value={smp.ageYears}
                    onChange={(e) => setSmp({ ...smp, ageYears: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">Fator de oferta {smp.transactionType === 'oferta' ? '*' : ''}</label>
                  <input
                    value={smp.transactionType === 'transacao' ? '1.00' : smp.factorOffer}
                    disabled={smp.transactionType === 'transacao'}
                    required={smp.transactionType === 'oferta'}
                    onChange={(e) => setSmp({ ...smp, factorOffer: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono disabled:opacity-60"
                  />
                </div>
                {smp.transactionType === 'oferta' && (
                  <div className="col-span-2 sm:col-span-4 lg:col-span-6">
                    <label className="block text-[13px] text-[var(--text-muted)] mb-1">Justificativa técnica do fator de oferta *</label>
                    <textarea
                      required
                      rows={2}
                      value={smp.factorOfferJustification}
                      onChange={(e) => setSmp({ ...smp, factorOfferJustification: e.target.value })}
                      placeholder="Informe a fonte, análise ou evidência que sustenta o ajuste aplicado ao preço anunciado."
                      className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">F. localiz.</label>
                  <input
                    value={smp.factorLocation}
                    onChange={(e) => setSmp({ ...smp, factorLocation: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">F. conserv.</label>
                  <input
                    value={smp.factorConservation}
                    onChange={(e) => setSmp({ ...smp, factorConservation: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[13px] text-[var(--text-muted)] mb-1">F. área</label>
                  <input
                    value={smp.factorArea}
                    onChange={(e) => setSmp({ ...smp, factorArea: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-strong)] px-2.5 py-2 text-[14px] font-mono"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
                  >
                    {editingSampleId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    {editingSampleId ? 'Salvar alterações' : 'Adicionar'}
                  </button>
                </div>
                {editingSampleId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSampleId(null);
                      setSmp({
                        code: `AM-${String(samples.length + 1).padStart(2, '0')}`,
                        source: '',
                        transactionType: 'oferta',
                        totalPrice: '',
                        area: '',
                        locationIndex: '',
                        ageYears: '',
                        factorOffer: '',
                        factorOfferJustification: '',
                        factorLocation: '1.0',
                        factorConservation: '1.0',
                        factorArea: '1.0',
                        notes: '',
                      });
                    }}
                    className="col-span-2 sm:col-span-4 lg:col-span-6 text-[13px] text-[var(--text-muted)] hover:underline"
                  >
                    Cancelar edição
                  </button>
                )}
              </form>
              </div>
            </details>
          )}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
            <table className="w-full text-[14px] text-left">
              <thead className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">Código</th>
                  <th className="px-3.5 py-2.5 font-medium">Fonte</th>
                  <th className="px-3.5 py-2.5 font-medium">Tipo</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Preço total</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Área (m²)</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Unitário (R$/m²)</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Localiz.</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Idade</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Situação</th>
                  <th className="px-3.5 py-2.5 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {samples.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-[var(--text-muted)]">
                      Nenhuma amostra cadastrada. Insira amostras reais ou importe uma planilha acima.
                    </td>
                  </tr>
                ) : (
                  samples.map((s) => {
                    const safeUrl = canonicalizeUrl(s.listingUrl);
                    const mainImage = s.images?.find((image) => image.isMain) ?? s.images?.[0];
                    const safeImageUrl = mainImage?.url ? canonicalizeUrl(mainImage.url) : undefined;
                    const demoFlag = isDemoSample(s);
                    return (
                    <tr key={s.id} className={s.excluded ? 'bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]' : 'hover:bg-[var(--bg-surface-hover)]'}>
                      <td className="px-3.5 py-2.5 font-mono font-medium">
                        {s.code}
                        {demoFlag ? ' [DEMO]' : ''}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-start gap-2.5">
                          {safeImageUrl && (
                            <a href={safeImageUrl} target="_blank" rel="noopener noreferrer" className="shrink-0" title="Abrir imagem de referência">
                              <img
                                src={safeImageUrl}
                                alt={`Imagem de referência da amostra ${s.code}`}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="h-12 w-14 rounded-md border border-[var(--border-subtle)] object-cover"
                              />
                            </a>
                          )}
                          <div className="min-w-0">
                            <p>{s.source}</p>
                            {(s.images?.length ?? 0) > 0 && (
                              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{s.images?.length} imagem(ns) de referência</p>
                            )}
                        {s.transactionType === 'oferta' && (
                          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                            Fator de oferta {formatNumber(s.factorOffer ?? 1)} · {s.factorOfferJustification || 'Justificativa técnica pendente'}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--text-muted)] mt-0.5">
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-[var(--accent-primary-fg)] hover:underline"
                            >
                              Link <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                          {s.distanceKm !== undefined && <span className="tabular-nums">{s.distanceKm.toFixed(2)} km</span>}
                          {s.collectionDate && <span>{s.collectionDate}</span>}
                        </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">{s.transactionType === 'transacao' ? 'Transação' : 'Oferta'}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">{formatBRL(s.totalPrice)}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">{formatNumber(s.area)}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        {formatBRL(s.area > 0 ? s.totalPrice / s.area : 0)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">{formatNumber(s.locationIndex ?? 1)}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">{s.ageYears ?? '—'}</td>
                      <td className="px-3.5 py-2.5 text-right">
                        {s.excluded ? 'Excluída' : 'Válida'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        {canWrite && (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSmp({
                                  code: s.code,
                                  source: s.source,
                                  transactionType: s.transactionType ?? 'oferta',
                                  totalPrice: String(s.totalPrice),
                                  area: String(s.area),
                                  locationIndex: s.locationIndex === undefined ? '' : String(s.locationIndex),
                                  ageYears: s.ageYears === undefined ? '' : String(s.ageYears),
                                  factorOffer: String(s.factorOffer ?? 1),
                                  factorOfferJustification: s.factorOfferJustification ?? '',
                                  factorLocation: String(s.factorLocation ?? 1),
                                  factorConservation: String(s.factorConservation ?? 1),
                                  factorArea: String(s.factorArea ?? 1),
                                  notes: s.notes ?? '',
                                });
                                setEditingSampleId(s.id);
                                setShowCsv(false);
                              }}
                              className="text-[var(--accent-primary-fg)] hover:underline cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await saveSample(
                                  orgId,
                                  job.id,
                                  {
                                    code: s.code,
                                    source: s.source,
                                    totalPrice: s.totalPrice,
                                    area: s.area,
                                    excluded: !s.excluded,
                                    exclusionReason: !s.excluded ? 'Desativada manualmente para análise de saneamento' : undefined,
                                  },
                                  s.id,
                                );
                                await onRefresh();
                              }}
                              className="text-[var(--accent-primary-fg)] hover:underline cursor-pointer"
                            >
                              {s.excluded ? 'Reativar' : 'Saneamento'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteSample(orgId, job.id, s.id);
                                await onRefresh();
                              }}
                              className="text-[var(--text-muted)] hover:text-[var(--status-error-fg)] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: COMPARATIVE DIRECT (FACTORS & OLS) */}
      {subTab === 'comparativo' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-subtle)]">
                <button
                  type="button"
                  onClick={() => setCompMode('regressao_linear')}
                  className={`px-3 py-1.5 rounded-md text-[14px] font-medium cursor-pointer ${
                    compMode === 'regressao_linear' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Regressão Linear Múltipla (OLS)
                </button>
                <button
                  type="button"
                  onClick={() => setCompMode('homogeneizacao_fatores')}
                  className={`px-3 py-1.5 rounded-md text-[14px] font-medium cursor-pointer ${
                    compMode === 'homogeneizacao_fatores' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Homogeneização por Fatores
                </button>
              </div>
              {canWrite && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveComparative}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  Salvar memória de cálculo
                </button>
              )}
            </div>

            <div className="grid sm:grid-cols-3 gap-3 border-t border-[var(--border-subtle)] pt-4">
              <div>
                <label className="block text-[14px] text-[var(--text-muted)] mb-1">Área do imóvel avaliando (m²)</label>
                <input
                  value={subjectArea}
                  onChange={(e) => setSubjectArea(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono"
                />
              </div>
              <div>
                <label className="block text-[14px] text-[var(--text-muted)] mb-1">Índice de localização do avaliando</label>
                <input
                  value={subjectLoc}
                  onChange={(e) => setSubjectLoc(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono"
                />
              </div>
              <div>
                <label className="block text-[14px] text-[var(--text-muted)] mb-1">Idade aparente do avaliando (anos)</label>
                <input
                  value={subjectAge}
                  onChange={(e) => setSubjectAge(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-strong)] px-3 py-2 text-[15px] font-mono"
                />
              </div>
            </div>
          </div>

          {/* Warnings */}
          {comparativeResult.warnings.length > 0 && (
            <div className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4 space-y-1.5">
              <p className="text-[14px] font-semibold text-[var(--status-warning-fg)]">Alertas técnicos e pressupostos</p>
              {comparativeResult.warnings.map((w, idx) => (
                <p key={idx} className="text-[14px] text-[var(--status-warning-fg)]">• {w}</p>
              ))}
            </div>
          )}

          {/* KPI Output */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] rounded-xl overflow-hidden">
            <div className="bg-[var(--bg-surface)] p-4">
              <p className="text-[14px] text-[var(--text-muted)]">Valor total estimado</p>
              <p className="mt-1.5 font-display text-[22px] font-semibold text-[var(--text-primary)] tabular-nums">
                {comparativeResult.canReportCentralEstimate ? formatBRL(comparativeResult.estimatedTotalValue) : 'Insuficiente'}
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] p-4">
              <p className="text-[14px] text-[var(--text-muted)]">Valor unitário estimado</p>
              <p className="mt-1.5 font-mono text-[19px] font-semibold text-[var(--text-primary)] tabular-nums">
                {comparativeResult.canReportCentralEstimate ? `${formatBRL(comparativeResult.estimatedUnitValue)}/m²` : '—'}
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] p-4">
              <p className="text-[14px] text-[var(--text-muted)]">
                {compMode === 'regressao_linear' ? 'IP 80% individual (amplitude)' : 'IC 80% média (amplitude)'}
              </p>
              <p className="mt-1.5 font-mono text-[15px] font-medium text-[var(--text-primary)] tabular-nums">
                {comparativeResult.canReportCentralEstimate
                  ? `${formatBRL(comparativeResult.interval80.min)} – ${formatBRL(comparativeResult.interval80.max)} (${comparativeResult.interval80.amplitudePct.toFixed(1)}%)`
                  : '—'}
              </p>
              {compMode === 'regressao_linear' && comparativeResult.confidenceInterval80 && comparativeResult.canReportCentralEstimate && (
                <p className="mt-1 font-mono text-[13px] text-[var(--text-muted)] tabular-nums">
                  IC 80% média: {formatBRL(comparativeResult.confidenceInterval80.min)} – {formatBRL(comparativeResult.confidenceInterval80.max)} ({comparativeResult.confidenceInterval80.amplitudePct.toFixed(1)}%)
                </p>
              )}
            </div>
            <div className="bg-[var(--bg-surface)] p-4">
              <p className="text-[14px] text-[var(--text-muted)]">Campo de arbítrio (±15%)</p>
              <p className="mt-1.5 font-mono text-[15px] font-medium text-[var(--text-primary)] tabular-nums">
                {comparativeResult.canReportCentralEstimate
                  ? `${formatBRL(comparativeResult.arbitrio15.min)} – ${formatBRL(comparativeResult.arbitrio15.max)}`
                  : '—'}
              </p>
            </div>
          </div>

          {/* Framing & Precision */}
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-[14px] text-[var(--text-muted)]">Enquadramento indicativo (requer validação técnica)</p>
              <p className="mt-1 text-[15px] font-semibold text-[var(--text-primary)]">{comparativeResult.framingGrade}</p>
              <p className="mt-2 text-[14px] text-[var(--text-muted)] tabular-nums">
                Precisão: {comparativeResult.precisionGrade} · Válidas: {comparativeResult.validSamplesCount} ({comparativeResult.offerCount} ofertas / {comparativeResult.transactionCount} transações) · Excluídas: {comparativeResult.excludedSamplesCount}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-[14px] text-[var(--text-muted)]">Rastreabilidade determinística</p>
              <p className="mt-1 font-mono text-[14px] text-[var(--text-primary)]">{comparativeResult.inputHash}</p>
              {comparativeResult.rSquared !== undefined && (
                <p className="mt-2 font-mono text-[14px] text-[var(--text-secondary)] tabular-nums">
                  R² = {comparativeResult.rSquared.toFixed(4)} · R² ajust. = {(comparativeResult.adjustedRSquared ?? 0).toFixed(4)} · F = {(comparativeResult.fStatistic ?? 0).toFixed(2)}
                </p>
              )}
              {comparativeResult.sanitizationDiagnostics && (
                <p className="mt-1.5 text-[13px] text-[var(--text-muted)] tabular-nums">
                  IQR ref.: [{formatBRL(comparativeResult.sanitizationDiagnostics.iqrLower)} ; {formatBRL(comparativeResult.sanitizationDiagnostics.iqrUpper)}]/m² · Chauvenet |z| &gt; {comparativeResult.sanitizationDiagnostics.chauvenetThreshold.toFixed(2)}
                </p>
              )}
            </div>
          </div>

          {sanitizationExcludedItems.length > 0 && (
            <div className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-4 space-y-3">
              <div>
                <h4 className="text-[14px] font-semibold text-[var(--text-primary)]">Amostras fora da faixa de saneamento</h4>
                <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                  O método por fatores sinalizou estas referências por estarem fora da faixa fixa de ±30% da média homogeneizada. Elas não entram na estimativa central. Confira os dados e os fatores antes de registrar o cálculo.
                </p>
              </div>
              <div className="space-y-1.5">
                {sanitizationExcludedItems.map((item) => (
                  <div key={item.code} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                    <span className="text-[12px] font-medium text-[var(--text-primary)]">{item.code}</span>
                    <span className="text-[12px] tabular-nums text-[var(--text-secondary)]">{formatBRL(item.unitPrice)}/m²</span>
                    <span className="text-[11px] text-[var(--text-muted)]">{item.reason}</span>
                  </div>
                ))}
              </div>
              {Boolean(comparativeResult.sanitizationDiagnostics?.chauvenetFlaggedCodes?.length) && (
                <p className="text-[12px] text-[var(--text-secondary)]">
                  Diagnóstico complementar de Chauvenet também sinalizou: {(comparativeResult.sanitizationDiagnostics?.chauvenetFlaggedCodes ?? []).join(', ')}.
                </p>
              )}
              <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={sanitizationAcknowledgedHash === comparativeResult.inputHash}
                  onChange={(event) => setSanitizationAcknowledgedHash(event.target.checked ? comparativeResult.inputHash : null)}
                  className="mt-0.5"
                />
                <span>Revisei as referências listadas e confirmo a aplicação do critério de saneamento ±30% nesta memória de cálculo.</span>
              </label>
            </div>
          )}

          {/* OLS Charts & Coefficients */}
          {compMode === 'regressao_linear' && comparativeResult.residuals && comparativeResult.residuals.length > 0 && (
            <div className="grid lg:grid-cols-2 gap-5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <h4 className="text-[16px] font-semibold text-[var(--text-primary)] mb-3">Aderência: Observado vs. Previsto (R$/m²)</h4>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                      <XAxis dataKey="observed" name="Observado" tick={{ fontSize: 13, fill: 'var(--chart-axis)' }} axisLine={{ stroke: 'var(--border-subtle)' }} />
                      <YAxis dataKey="predicted" name="Previsto" tick={{ fontSize: 13, fill: 'var(--chart-axis)' }} axisLine={{ stroke: 'var(--border-subtle)' }} />
                      <Tooltip
                        formatter={(val) => formatBRL(Number(val))}
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg)',
                          borderColor: 'var(--chart-tooltip-border)',
                          borderRadius: 10,
                          fontSize: 14,
                          color: 'var(--text-primary)',
                        }}
                        labelStyle={{ color: 'var(--text-primary)', fontWeight: 600 }}
                        itemStyle={{ color: 'var(--text-secondary)' }}
                      />
                      <Scatter data={comparativeResult.residuals} fill="var(--chart-bar)" />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <h4 className="text-[16px] font-semibold text-[var(--text-primary)] mb-3">Resíduos padronizados (alerta |z| &gt; 2,0)</h4>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={comparativeResult.residuals} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                      <XAxis dataKey="code" tick={{ fontSize: 13, fill: 'var(--chart-axis)' }} axisLine={{ stroke: 'var(--border-subtle)' }} />
                      <YAxis domain={[-3, 3]} tick={{ fontSize: 13, fill: 'var(--chart-axis)' }} axisLine={{ stroke: 'var(--border-subtle)' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg)',
                          borderColor: 'var(--chart-tooltip-border)',
                          borderRadius: 10,
                          fontSize: 14,
                          color: 'var(--text-primary)',
                        }}
                        labelStyle={{ color: 'var(--text-primary)', fontWeight: 600 }}
                        itemStyle={{ color: 'var(--text-secondary)' }}
                      />
                      <ReferenceLine y={2} stroke="var(--status-error-fg)" strokeDasharray="4 4" />
                      <ReferenceLine y={-2} stroke="var(--status-error-fg)" strokeDasharray="4 4" />
                      <Bar dataKey="standardizedResidual" name="Resíduo z" fill="var(--chart-bar)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {comparativeResult.coefficients && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
              <table className="w-full text-[14px] text-left">
                <thead className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Variável</th>
                    <th className="px-4 py-2.5 font-medium text-right">Coeficiente (β)</th>
                    <th className="px-4 py-2.5 font-medium text-right">Erro padrão</th>
                    <th className="px-4 py-2.5 font-medium text-right">Estatística t</th>
                    <th className="px-4 py-2.5 font-medium text-right">Signif. 90%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {comparativeResult.coefficients.map((c) => (
                    <tr key={c.name}>
                      <td className="px-4 py-2.5 font-medium text-[var(--text-primary)]">{c.name}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{c.estimate.toFixed(4)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{c.stdError.toFixed(4)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{c.tStatistic.toFixed(3)}</td>
                      <td className="px-4 py-2.5 text-right">{c.significantAt90 ? 'Sim' : 'Não'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: EVOLUTIVO, INVOLUTIVO, RENDA */}
      {subTab === 'metodos' && (
        <div className="grid lg:grid-cols-3 gap-5">
          {/* Evolutivo */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col">
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Método Evolutivo (Ross-Heidecke)</h3>
            <div className="mt-4 space-y-2.5 text-[14px]">
              <div className="grid grid-cols-2 gap-2">
                <label>Terreno (R$)<input value={evol.landValue} onChange={(e) => setEvol({ ...evol, landValue: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
                <label>Área constr. (m²)<input value={evol.builtArea} onChange={(e) => setEvol({ ...evol, builtArea: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
                <label>Custo unit. (R$/m²)<input value={evol.unitConstructionCost} onChange={(e) => setEvol({ ...evol, unitConstructionCost: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
                <label>Idade / Vida útil<div className="flex gap-1 mt-1"><input value={evol.apparentAge} onChange={(e) => setEvol({ ...evol, apparentAge: e.target.value })} className="w-1/2 rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /><input value={evol.usefulLife} onChange={(e) => setEvol({ ...evol, usefulLife: e.target.value })} className="w-1/2 rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></div></label>
                <label>Conservação Heidecke
                  <select value={evol.heideckeCode} onChange={(e) => setEvol({ ...evol, heideckeCode: e.target.value as EvolutivoInput['heideckeCode'] })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5">
                    <option value="">Selecione o estado</option>
                    {(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const).map((k) => <option key={k} value={k}>Estado {k}</option>)}
                  </select>
                </label>
                <label>Fator comercializ.<input value={evol.commercializationFactor} onChange={(e) => setEvol({ ...evol, commercializationFactor: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              </div>
            </div>
            <div className="mt-auto pt-4 border-t border-[var(--border-subtle)] space-y-2">
              <p className="text-[14px] text-[var(--text-muted)]">Depreciação: {(evolResult.depreciationCoeff * 100).toFixed(1)}% · CRN: {formatBRL(evolResult.reproductionCostNew)}</p>
              <p className="font-display text-[19px] font-semibold text-[var(--text-primary)] tabular-nums">{formatBRL(evolResult.estimatedTotalValue)}</p>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => handleSaveMethodCalc('evolutivo', evolResult.modelName, evolResult.estimatedTotalValue, evolResult.formulaTrace, evolResult.warnings, evolResult.inputHash, { ...evol }, { ...evolResult })}
                  className="w-full rounded-lg bg-[var(--accent-primary)] px-3 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                >
                  Registrar memória v{(calculations[0]?.versionNumber ?? 0) + 1}
                </button>
              )}
            </div>
          </div>

          {/* Involutivo */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col">
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Método Involutivo (Residual)</h3>
            <div className="mt-4 grid grid-cols-2 gap-2 text-[14px]">
              <label className="col-span-2">VGV Total (R$)<input value={invol.vgvTotal} onChange={(e) => setInvol({ ...invol, vgvTotal: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Área do terreno (m²)<input value={invol.landArea} onChange={(e) => setInvol({ ...invol, landArea: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Área obra (m²)<input value={invol.builtArea} onChange={(e) => setInvol({ ...invol, builtArea: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Custo obra/m²<input value={invol.constructionCostPerSqm} onChange={(e) => setInvol({ ...invol, constructionCostPerSqm: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>BDI (%)<input value={invol.bdiPct} onChange={(e) => setInvol({ ...invol, bdiPct: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Impostos/Vendas (%)<input value={invol.taxesAndSalesPct} onChange={(e) => setInvol({ ...invol, taxesAndSalesPct: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Margem (%)<input value={invol.developerMarginPct} onChange={(e) => setInvol({ ...invol, developerMarginPct: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Prazo / Taxa % a.m.<div className="flex gap-1 mt-1"><input value={invol.projectMonths} onChange={(e) => setInvol({ ...invol, projectMonths: e.target.value })} className="w-1/2 rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /><input value={invol.monthlyDiscountRatePct} onChange={(e) => setInvol({ ...invol, monthlyDiscountRatePct: e.target.value })} className="w-1/2 rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></div></label>
            </div>
            <div className="mt-auto pt-4 border-t border-[var(--border-subtle)] space-y-2">
              <p className="text-[14px] text-[var(--text-muted)]">Residual nominal: {formatBRL(involResult.nominalResidualLand)}</p>
              <p className="font-display text-[19px] font-semibold text-[var(--text-primary)] tabular-nums">{formatBRL(involResult.presentResidualLand)}</p>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => handleSaveMethodCalc('involutivo', involResult.modelName, involResult.presentResidualLand, involResult.formulaTrace, involResult.warnings, involResult.inputHash, { ...invol }, { ...involResult })}
                  className="w-full rounded-lg bg-[var(--accent-primary)] px-3 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                >
                  Registrar memória v{(calculations[0]?.versionNumber ?? 0) + 1}
                </button>
              )}
            </div>
          </div>

          {/* Capitalização da Renda */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col">
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">Capitalização da Renda (FCD)</h3>
            <div className="mt-4 grid grid-cols-2 gap-2 text-[14px]">
              <label className="col-span-2">Aluguel bruto mensal (R$)<input value={renda.monthlyGrossRent} onChange={(e) => setRenda({ ...renda, monthlyGrossRent: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Vacância (%)<input value={renda.vacancyRatePct} onChange={(e) => setRenda({ ...renda, vacancyRatePct: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Despesas (%)<input value={renda.operatingExpensesPct} onChange={(e) => setRenda({ ...renda, operatingExpensesPct: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Cap rate % a.m.<input value={renda.monthlyCapRatePct} onChange={(e) => setRenda({ ...renda, monthlyCapRatePct: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
              <label>Meses / Desc. %<div className="flex gap-1 mt-1"><input value={renda.projectionMonths} onChange={(e) => setRenda({ ...renda, projectionMonths: e.target.value })} className="w-1/2 rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /><input value={renda.discountRateMonthlyPct} onChange={(e) => setRenda({ ...renda, discountRateMonthlyPct: e.target.value })} className="w-1/2 rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></div></label>
              <label className="col-span-2">Valor residual (R$)<input value={renda.residualSaleValue} onChange={(e) => setRenda({ ...renda, residualSaleValue: e.target.value })} className="mt-1 w-full rounded border border-[var(--border-strong)] px-2 py-1.5 font-mono" /></label>
            </div>
            <div className="mt-auto pt-4 border-t border-[var(--border-subtle)] space-y-2">
              <p className="text-[14px] text-[var(--text-muted)]">NOI anual: {formatBRL(rendaResult.annualNetOperatingIncome)} · Cap. direta: {formatBRL(rendaResult.directCapitalizationValue)}</p>
              <p className="font-display text-[19px] font-semibold text-[var(--text-primary)] tabular-nums">{formatBRL(rendaResult.dcfPresentValue)}</p>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => handleSaveMethodCalc('capitalizacao_renda', rendaResult.modelName, rendaResult.dcfPresentValue, rendaResult.formulaTrace, rendaResult.warnings, rendaResult.inputHash, { ...renda }, { ...rendaResult })}
                  className="w-full rounded-lg bg-[var(--accent-primary)] px-3 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                >
                  Registrar memória v{(calculations[0]?.versionNumber ?? 0) + 1}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: IMMUTABLE CALCULATION MEMORY */}
      {subTab === 'memoria' && (
        <div className="space-y-3">
          {calculations.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-[15px] text-[var(--text-muted)]">
              Nenhuma versão de memória de cálculo registrada ainda. Execute um modelo e salve a memória para auditoria reproduzível.
            </div>
          ) : (
            calculations.map((c) => (
              <div key={c.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                      Versão v{c.versionNumber} — {c.modelName}
                    </p>
                    <p className="text-[14px] text-[var(--text-muted)] mt-0.5">
                      {c.framingGrade || 'Sem enquadramento adicional'} · {c.precisionGrade || ''}
                    </p>
                  </div>
                  <p className="font-display text-[19px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatBRL(c.estimatedValue)}
                  </p>
                </div>
                {c.summary && (
                  <p className="font-mono text-[13px] bg-[var(--bg-surface-subtle)] border border-[var(--border-subtle)] rounded-lg p-3 text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                    {c.summary}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
