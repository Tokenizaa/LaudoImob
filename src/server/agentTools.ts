import { NORMATIVE_REFERENCES } from '../data/normativeReferences.ts';
import { isActiveCalculationEngine } from '../engine/calculationCore.ts';
import {
  evaluateDossierCompleteness,
  hasSufficientLocationForSearch,
  validateReportReadinessForEmission,
} from '../engine/dossierIntelligence.ts';
import {
  buildSearchCriteriaFromProperty,
  deduplicateCandidates,
  haversineDistanceKm,
  isCompatiblePropertyCategory,
  normalizeAndScoreCandidate,
} from '../engine/marketResearchEngine.ts';

import type {
  AgentToolId,
  MarketPriceNature,
} from '../types/agents.ts';
import type {
  CalculationRecord,
  Client,
  Organization,
  InspectionFinding,
  JobPhoto,
  MarketListingCandidate,
  MarketSample,
  Property,
  PropertyDocument,
  PropertyEvidence,
  TechnicalJob,
  TechnicalReport,
} from '../types/domain.ts';
import { lookupAndGeocodeBrazilianAddress } from './geocodeService.ts';
import { executeComparativeFactorCalculation } from '../lib/factorCalculationService.ts';
import { executeEvolutiveCalculation, parseEvolutiveCalculationArguments, executeStatisticalRegressionCalculation, executeExplicitFinancialMethod, parseExplicitFinancialArguments } from '../lib/deterministicMethodService.ts';
import { reviewDeterministicCalculation, issueReportVersion as persistReportIssue, storeIssuedReportPdf, finalizeIssuedReportPdf, getPendingIssuedReportPdf, discardPendingIssuedReportPdf, listReportVersions, type DataExecutionContext } from '../lib/dataService.ts';
import { generateTechnicalReportPdf } from '../engine/reportPdfEngine.ts';
import { loadOriginalFileBlob } from '../lib/fileStorage.ts';
import { executeNationalMarketSearch, listNationalMarketProviderStatuses } from './nationalMarketResearch.ts';
import { retrieveGroundedEvidence, type RagInputRecord } from './ragEngine.ts';
import { searchKnowledge } from './knowledgeRetrieval.ts';
import { searchLegalKnowledge } from './knowledgeLegalRetrieval.ts';

export interface AgentToolContextSnapshot {
  property?: Property;
  job?: TechnicalJob;
  documents?: PropertyDocument[];
  evidence?: PropertyEvidence[];
  samples?: MarketSample[];
  candidates?: MarketListingCandidate[];
  calculations?: CalculationRecord[];
  findings?: InspectionFinding[];
  photos?: JobPhoto[];
  report?: TechnicalReport;
  hasInspectionRecord?: boolean;
  methodologyDecisionVerified?: boolean;
  organizationId?: string;
  organization?: Organization;
  client?: Client;
  templateSections?: Array<{ id: string; content: string; title: string; required?: boolean }>;
  explicitReportIssuanceConfirmed?: boolean;
  explicitReportIssuanceReason?: string;
  explicitReportIssuanceStatus?: 'emitido' | 'retificado';
  explicitCalculationConfirmed?: boolean;
  explicitCalculationReason?: string;
  explicitRegressionSpecConfirmed?: boolean;
  explicitReviewConfirmed?: boolean;
  explicitReviewDecision?: 'approved' | 'rejected' | 'returned_for_correction';
  explicitReviewReason?: string;
  reviewerIdentity?: { name: string; council: string; registration: string };
  responsibleProfessionalVerified?: boolean;
  executionContext?: DataExecutionContext;
}

export interface AgentToolExecutionResult {
  toolId: AgentToolId;
  ok: boolean;
  summary: string;
  data: Record<string, unknown>;
  sources: string[];
  limitations: string[];
}

function isDemoSample(sample: Pick<MarketSample, 'isDemo' | 'source'>): boolean {
  return Boolean(sample.isDemo) || sample.source.trim().toUpperCase().startsWith('[DEMO]');
}

export function classifyPriceNature(input: {
  dataNature?: string;
  transactionType?: string;
  sourceName?: string;
  isUserProvided?: boolean;
}): MarketPriceNature {
  if (input.isUserProvided) return 'informacao_usuario';
  if (input.dataNature === 'transacao' || input.transactionType === 'transacao') {
    return 'valor_transacionado';
  }
  if (input.dataNature === 'cadastro_imobiliario') {
    return 'valor_fiscal_cadastral';
  }
  if (input.dataNature === 'estatistica_agregada' || input.dataNature === 'outra_referencia') {
    return 'estimativa';
  }
  return 'preco_anunciado';
}

export async function runAuthorizedAgentTool(
  toolId: AgentToolId,
  ctx: AgentToolContextSnapshot,
  args: Record<string, unknown> = {},
): Promise<AgentToolExecutionResult> {
  const prop = ctx.property;
  const docs = ctx.documents ?? [];
  const evs = ctx.evidence ?? [];
  const samples = ctx.samples ?? [];
  const cands = ctx.candidates ?? [];
  const calcs = ctx.calculations ?? [];
  const findings = ctx.findings ?? [];
  const photos = ctx.photos ?? [];

  switch (toolId) {
    case 'listMarketProviders': {
      const providers = listNationalMarketProviderStatuses(prop?.city, prop?.state);
      const activeCount = providers.filter((p) => p.configured).length;
      return {
        toolId,
        ok: true,
        summary: `${activeCount} de ${providers.length} conector(es) tecnicamente implementado(s); a permissão de reutilização é informada separadamente por fonte.`,
        data: { providers },
        sources: providers.map((p) => p.name),
        limitations: providers
          .filter((p) => !p.configured)
          .map((p) => `${p.name}: ${p.limitations || 'indisponível sem credencial/configuração'}`),
      };
    }

    case 'geocodeProperty': {
      if (!prop) {
        return {
          toolId,
          ok: false,
          summary: 'Nenhum imóvel selecionado para geocodificação.',
          data: {},
          sources: [],
          limitations: ['Imóvel não informado no contexto da tarefa.'],
        };
      }
      const res = await lookupAndGeocodeBrazilianAddress({
        zipCode: prop.zipCode,
        street: prop.street || prop.address,
        streetNumber: prop.streetNumber,
        neighborhood: prop.neighborhood,
        city: prop.city,
        state: prop.state,
      });
      return {
        toolId,
        ok: Boolean(res.latitude && res.longitude) || Boolean(res.normalizedAddress),
        summary: res.latitude && res.longitude
          ? `Endereço geocodificado com precisão "${res.precision}" (${res.sources.join(', ') || 'serviço público'}).`
          : 'Não foi possível obter coordenadas exatas para o endereço informado.',
        data: res as unknown as Record<string, unknown>,
        sources: res.sources.length > 0 ? res.sources : ['ViaCEP/BrasilAPI/IBGE/Nominatim'],
        limitations: res.warnings ?? [],
      };
    }

    case 'searchMarketEvidence': {
      if (!prop) {
        return {
          toolId,
          ok: false,
          summary: 'Imóvel ausente para execução da pesquisa de mercado.',
          data: {},
          sources: [],
          limitations: ['Selecione um imóvel antes de pesquisar comparáveis.'],
        };
      }
      const loc = hasSufficientLocationForSearch(prop);
      if (!loc.sufficient) {
        return {
          toolId,
          ok: false,
          summary: `Localização insuficiente para pesquisa automática: ${loc.missing.join(', ')}.`,
          data: { missing: loc.missing },
          sources: [],
          limitations: [`Complete os campos obrigatórios: ${loc.missing.join(', ')}.`],
        };
      }
      const built = buildSearchCriteriaFromProperty(prop);
      const searchRes = await executeNationalMarketSearch(built.criteria);
      const segregated = searchRes.candidates.map((c) => ({
        id: c.id,
        title: c.title,
        sourceName: c.sourceName,
        priceNature: classifyPriceNature({
          dataNature: c.dataNature,
          transactionType: c.transactionType,
          sourceName: c.sourceName,
        }),
        totalPrice: c.totalPrice,
        area: c.area,
        unitPrice: c.unitPrice,
        distanceKm: c.distanceKm,
        comparabilityScore: c.comparabilityScore,
        collectedAt: c.collectedAt,
        listingUrl: c.listingUrl,
        dataNature: c.dataNature,
        transactionType: c.transactionType,
        areaType: c.areaType,
        snapshotSha256: c.snapshotSha256,
      }));
      return {
        toolId,
        ok: true,
        summary: `Pesquisa executada (${searchRes.lifecycleStatus}): ${searchRes.candidates.length} candidato(s) retornado(s), com natureza e snapshot estruturado por registro.`,
        data: {
          searchId: searchRes.searchId,
          lifecycleStatus: searchRes.lifecycleStatus,
          counts: searchRes.counts,
          coverageNote: searchRes.coverageNote,
          providersQueried: searchRes.providersQueried,
          segregatedCandidates: segregated.slice(0, 25),
        },
        sources: searchRes.providersQueried.map((p) => p.name),
        limitations: [...searchRes.warnings, 'A pesquisa iniciada no chat ainda depende da persistência server-side compartilhada para integrar a execução ao histórico do trabalho.'],
      };
    }

    case 'normalizeMarketData': {
      const built = prop ? buildSearchCriteriaFromProperty(prop).criteria : undefined;
      if (!built) {
        return {
          toolId,
          ok: true,
          summary: `${cands.length} candidato(s) já registrados (sem critérios do imóvel para re-pontuação).`,
          data: { count: cands.length },
          sources: ['marketResearchEngine'],
          limitations: ['Imóvel avaliando não fornecido para re-pontuação espacial.'],
        };
      }
      const rescored = cands.map((c) =>
        normalizeAndScoreCandidate(
          {
            providerId: c.providerId,
            sourceName: c.sourceName,
            externalId: c.externalId,
            listingUrl: c.listingUrl,
            title: c.title,
            description: c.description,
            propertyCategory: c.propertyCategory,
            propertyType: c.propertyType,
            transactionType: c.transactionType,
            dataNature: c.dataNature,
            totalPrice: c.totalPrice,
            area: c.area,
            address: c.address,
            neighborhood: c.neighborhood,
            city: c.city,
            state: c.state,
            latitude: c.latitude,
            longitude: c.longitude,
            bedrooms: c.bedrooms,
            bathrooms: c.bathrooms,
            parkingSpaces: c.parkingSpaces,
            ageYears: c.ageYears,
            standard: c.standard,
            conservation: c.conservation,
            publishedAt: c.publishedAt,
            isDemo: c.isDemo,
          },
          built,
          c.searchId,
          'agent_orchestrator',
        ),
      );
      const deduped = deduplicateCandidates(rescored);
      const duplicates = deduped.filter((d) => d.isDuplicate).length;
      const byNature = deduped.reduce<Record<string, number>>((acc, item) => {
        const key = classifyPriceNature({
          dataNature: item.dataNature,
          transactionType: item.transactionType,
          sourceName: item.sourceName,
        });
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {});
      return {
        toolId,
        ok: true,
        summary: `${deduped.length} referência(s) normalizada(s) e deduplicada(s) (${duplicates} duplicidade(s) sinalizada(s)).`,
        data: { total: deduped.length, duplicates, byPriceNature: byNature },
        sources: ['src/engine/marketResearchEngine.ts'],
        limitations:
          deduped.length === 0
            ? ['Nenhum candidato disponível para normalização.']
            : [],
      };
    }

    case 'analyzeComparable': {
      const compatible = cands.filter((c) => {
        if (!prop) return true;
        return isCompatiblePropertyCategory(
          prop.category,
          prop.propertyType,
          c.propertyCategory,
          c.propertyType,
        ).compatible;
      });
      const distances = compatible
        .map((c) => {
          if (
            prop?.latitude !== undefined &&
            prop?.longitude !== undefined &&
            c.latitude !== undefined &&
            c.longitude !== undefined
          ) {
            return haversineDistanceKm(prop.latitude, prop.longitude, c.latitude, c.longitude);
          }
          return c.distanceKm;
        })
        .filter((d): d is number => typeof d === 'number' && Number.isFinite(d));
      const avgDist = distances.length > 0 ? distances.reduce((a, b) => a + b, 0) / distances.length : undefined;
      return {
        toolId,
        ok: true,
        summary: `${compatible.length} de ${cands.length} candidato(s) tipologicamente compatível(is).`,
        data: {
          compatibleCount: compatible.length,
          totalCandidates: cands.length,
          avgDistanceKm: avgDist !== undefined ? Number(avgDist.toFixed(2)) : undefined,
        },
        sources: ['src/engine/marketResearchEngine.ts'],
        limitations:
          compatible.length < 3
            ? ['Menos de 3 comparáveis compatíveis disponíveis para análise estatística.']
            : [],
      };
    }

    case 'inspectDossierCompleteness': {
      if (!prop) {
        return {
          toolId,
          ok: false,
          summary: 'Nenhum imóvel informado para avaliação de completude.',
          data: {},
          sources: [],
          limitations: ['Imóvel obrigatório para verificar completude do dossiê.'],
        };
      }
      const res = evaluateDossierCompleteness({
        property: prop,
        documents: docs,
        evidence: evs,
        jobs: ctx.job ? [ctx.job] : [],
        researchRuns: [],
        researchCandidates: cands,
        samplesCount: samples.filter((s) => !s.excluded && !isDemoSample(s)).length,
        hasCalculation: calcs.length > 0,
        reports: ctx.report ? [ctx.report] : [],
      });
      return {
        toolId,
        ok: true,
        summary: `Completude do dossiê: ${res.completionPct}% (${res.pendingItems.length} pendência(s) identificada(s)).`,
        data: {
          completionPct: res.completionPct,
          sections: res.sections,
          pendingItems: res.pendingItems,
          disclaimer: res.disclaimer,
        },
        sources: ['src/engine/dossierIntelligence.ts'],
        limitations: res.pendingItems.slice(0, 10),
      };
    }

    case 'analyzePropertyDocument': {
      const pending = docs.filter((d) => d.conferenceStatus === 'pendente');
      const inconsistent = docs.filter((d) => d.conferenceStatus === 'inconsistente');
      const verified = docs.filter((d) => d.conferenceStatus === 'conferido');
      const metadataOnly = docs.filter((d) => d.storageBackend === 'metadata_only');
      const extracted = docs.filter((d) => d.extraction?.status === 'concluido');
      const validatedExtractions = docs.filter((d) =>
        d.extraction?.status === 'concluido' &&
        d.extraction.reviewStatus === 'validado' &&
        d.extraction.sourceSha256 === d.sha256,
      );
      const pendingExtractions = docs.filter((d) => d.extraction && d.extraction.reviewStatus === 'pendente');
      return {
        toolId,
        ok: true,
        summary: `${docs.length} documento(s): ${verified.length} conferido(s), ${pending.length} pendente(s), ${inconsistent.length} inconsistente(s); ${validatedExtractions.length} extração(ões) validada(s) de ${extracted.length} leitura(s) concluída(s).`,
        data: {
          totalDocuments: docs.length,
          verifiedCount: verified.length,
          pendingCount: pending.length,
          inconsistentCount: inconsistent.length,
          metadataOnlyCount: metadataOnly.length,
          extractedCount: extracted.length,
          validatedExtractionCount: validatedExtractions.length,
          pendingExtractionCount: pendingExtractions.length,
          evidenceCount: evs.length,
          documents: docs.slice(0, 30).map((d) => ({
            id: d.id,
            name: d.name,
            category: d.category,
            conferenceStatus: d.conferenceStatus,
            storageBackend: d.storageBackend,
            sha256: d.sha256,
            statementNature: d.statementNature,
            extraction: d.extraction ? {
              id: d.extraction.id,
              sourceSha256: d.extraction.sourceSha256,
              status: d.extraction.status,
              reviewStatus: d.extraction.reviewStatus,
              fields: d.extraction.reviewStatus === 'validado' && d.extraction.sourceSha256 === d.sha256
                ? d.extraction.fieldEvidence.slice(0, 40)
                : [],
              warnings: d.extraction.warnings.slice(0, 12),
              extractedText: d.extraction.reviewStatus === 'validado' && d.extraction.sourceSha256 === d.sha256
                ? d.extraction.extractedText?.slice(0, 8000)
                : undefined,
            } : null,
          })),
        },
        sources: docs.map((d) => `${d.name} (${d.id})${d.extraction?.id ? ' · extração ' + d.extraction.id : ''}`),
        limitations: [
          ...(metadataOnly.length > 0
            ? [`${metadataOnly.length} documento(s) possui(em) apenas metadado sem binário acessível.`]
            : []),
          ...(inconsistent.length > 0
            ? [`${inconsistent.length} documento(s) sinalizado(s) com inconsistência.`]
            : []),
          ...(pendingExtractions.length > 0
            ? [`${pendingExtractions.length} extração(ões) aguardam conferência humana e não devem ser tratadas como fatos.`]
            : []),
        ],
      };
    }

    case 'calculateValuation': {
      const requestedMethod = typeof args.requestedTechnique === 'string' ? args.requestedTechnique : typeof args.method === 'string' ? args.method : ctx.job?.valuationMethod ?? null;
      const requireHumanCalculationConfirmation = (): AgentToolExecutionResult | null => {
        if (!ctx.explicitCalculationConfirmed || (ctx.explicitCalculationReason ?? '').trim().length < 20) {
          return {
            toolId, ok: false,
            summary: 'Cálculo bloqueado: exige confirmação expressa do profissional autenticado, fora dos argumentos gerados pela IA, e justificativa das premissas.',
            data: { blocked: true, reason: 'EXPLICIT_HUMAN_CALCULATION_CONFIRMATION_REQUIRED', requestedMethod },
            sources: ['src/server/agentApiHandlers.ts', 'src/lib/deterministicMethodService.ts'],
            limitations: ['A confirmação enviada pelo modelo não é aceita como autorização humana. Nenhum cálculo ou gravação foi realizado.'],
          };
        }
        if (!ctx.executionContext) {
          return {
            toolId, ok: false,
            summary: 'Cálculo bloqueado: não foi possível criar o cliente Supabase autenticado desta requisição.',
            data: { blocked: true, reason: 'AUTHENTICATED_SUPABASE_CONTEXT_REQUIRED', requestedMethod },
            sources: ['src/server/supabaseAdmin.ts'],
            limitations: ['Nenhuma gravação é realizada com cliente global de navegador ou credencial não vinculada ao usuário.'],
          };
        }
        return null;
      };
      if (!ctx.methodologyDecisionVerified) {
        return {
          toolId, ok: false,
          summary: 'Cálculo bloqueado: não existe decisão metodológica profissional confirmada e vigente para este trabalho.',
          data: { blocked: true, reason: 'METHODOLOGY_DECISION_REQUIRED', requestedMethod },
          sources: ['src/catalog/methodologyDecision.ts'],
          limitations: ['Confirme a decisão metodológica antes de qualquer execução. Nenhum cálculo ou gravação foi realizado.'],
        };
      }
      if (requestedMethod === 'involutivo' || requestedMethod === 'capitalizacao_renda'
        || requestedMethod === 'quantificacao_custo' || requestedMethod === 'comparacao_direta_custo') {
        if (!isActiveCalculationEngine(requestedMethod, 'explicit-financial-engine')) {
          return {
            toolId, ok: false,
            summary: `Método ${requestedMethod} bloqueado: não existe motor ativo homologado para esta metodologia.`,
            data: { blocked: true, reason: 'METHOD_ENGINE_NOT_ACTIVE', requestedMethod, engineId: 'explicit-financial-engine' },
            sources: ['src/engine/calculationCore.ts', 'src/engine/explicitFinancialEngines.ts'],
            limitations: ['O motor financeiro explícito permanece inativo no catálogo. Nenhuma operação matemática, consulta de dados ou gravação foi executada. Não existe fallback para o legado.'],
          };
        }
        const organizationId = ctx.organizationId;
        const jobId = ctx.job?.id;
        const parsed = parseExplicitFinancialArguments(requestedMethod, args);
        if (!organizationId || !jobId || !parsed) {
          return {
            toolId, ok: false,
            summary: `Método ${requestedMethod} bloqueado: faltam premissas financeiras, quantidades, taxas, períodos ou fontes explícitas.`,
            data: { blocked: true, reason: 'EXPLICIT_FINANCIAL_INPUT_REQUIRED', requestedMethod },
            sources: ['src/engine/explicitFinancialEngines.ts', 'src/lib/deterministicMethodService.ts'],
            limitations: ['Nenhuma taxa, custo, receita, fator, período ou fonte é presumido. Nenhum cálculo ou gravação foi realizado.'],
          };
        }
        const confirmationBlock = requireHumanCalculationConfirmation();
        if (confirmationBlock) return confirmationBlock;
        const execution = await executeExplicitFinancialMethod({
          ...parsed, organizationId, jobId, professionalConfirmation: true,
          premisesRationale: ctx.explicitCalculationReason!,
          referenceDate: typeof args.referenceDate === 'string' ? args.referenceDate : ctx.job?.referenceDate ?? '',
          methodologyDecisionId: typeof args.methodologyDecisionId === 'string' ? args.methodologyDecisionId : undefined,
        }, ctx.executionContext);
        return {
          toolId, ok: true,
          summary: `Cálculo ${requestedMethod} executado e persistido; valor estimado R$ ${execution.result.estimate?.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}; pendente de revisão profissional.`,
          data: { calculationId: execution.id, inputFingerprint: execution.inputFingerprint, outputFingerprint: execution.outputFingerprint,
            engineId: 'explicit-financial-engine', engineVersion: execution.result.engineVersion,
            technique: execution.technique, runStatus: 'pending_review', estimate: execution.result.estimate,
            steps: execution.result.steps, details: execution.result.details },
          sources: ['src/engine/explicitFinancialEngines.ts', 'src/lib/deterministicMethodService.ts', 'Supabase:calculations'],
          limitations: ['Cálculo aritmético rastreável sujeito à revisão profissional e à conferência da fundamentação normativa aplicável.'],
        };
      }
      if (requestedMethod === 'regressao_linear_multipla') {
        const organizationId = ctx.organizationId;
        const jobId = ctx.job?.id;
        const observations = Array.isArray(args.observations) ? args.observations : [];
        const subjectPredictors = args.subjectPredictors && typeof args.subjectPredictors === 'object' && !Array.isArray(args.subjectPredictors)
          ? args.subjectPredictors as Record<string, number> : {};
        const sampleIds = Array.isArray(args.sampleIds) ? args.sampleIds.filter((id): id is string => typeof id === 'string') : [];
        if (!organizationId || !jobId || !observations.length || !sampleIds.length
          || !ctx.explicitRegressionSpecConfirmed || typeof args.subjectArea !== 'number' || typeof args.subjectAreaType !== 'string'
          || ![0.8, 0.9, 0.95].includes(Number(args.confidenceLevel))) {
          return {
            toolId, ok: false,
            summary: 'Regressão não executada: exige amostras e variáveis explícitas, área adotada e confirmação profissional da especificação do modelo.',
            data: { blocked: true, reason: 'REGRESSION_INPUT_AND_REVIEW_REQUIRED', requestedMethod },
            sources: ['src/engine/statisticalRegressionEngine.ts'],
            limitations: ['OLS é técnica estatística subordinada ao método comparativo, não método avaliatório autônomo. Nenhum preditor ou valor é inferido.'],
          };
        }
        const confirmationBlock = requireHumanCalculationConfirmation();
        if (confirmationBlock) return confirmationBlock;
        const execution = await executeStatisticalRegressionCalculation({
          organizationId, jobId, sampleIds,
          observations: observations as Array<{ sampleId: string; predictors: Record<string, number> }>,
          subjectPredictors, subjectArea: args.subjectArea,
          subjectAreaType: args.subjectAreaType as 'privativa' | 'util' | 'construida' | 'terreno',
          confidenceLevel: args.confidenceLevel as 0.8 | 0.9 | 0.95,
          referenceDate: typeof args.referenceDate === 'string' ? args.referenceDate : ctx.job?.referenceDate ?? '',
          professionalConfirmation: true, predictorsRationale: ctx.explicitCalculationReason!,
          methodologyDecisionId: typeof args.methodologyDecisionId === 'string' ? args.methodologyDecisionId : undefined,
        }, ctx.executionContext);
        return {
          toolId, ok: true,
          summary: `Regressão OLS executada e persistida como tratamento estatístico do método comparativo; valor estimado R$ ${(execution.result.estimate! * args.subjectArea).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}; pendente de revisão.`,
          data: { calculationId: execution.id, inputFingerprint: execution.inputFingerprint, outputFingerprint: execution.outputFingerprint,
            engineId: 'statistical-regression-engine', engineVersion: execution.result.engineVersion,
            runStatus: 'pending_review', estimateUnitValue: execution.result.estimate,
            diagnostics: execution.result.diagnostics, coefficients: execution.result.coefficients,
            residuals: execution.result.residuals, warnings: execution.result.warnings },
          sources: ['src/engine/statisticalRegressionEngine.ts', 'src/lib/deterministicMethodService.ts', 'Supabase:calculations'],
          limitations: ['Requer revisão profissional da especificação, diagnósticos e extrapolações antes de emissão.'],
        };
      }
      if (requestedMethod === 'evolutivo') {
        const organizationId = ctx.organizationId;
        const jobId = ctx.job?.id;
        const parsed = parseEvolutiveCalculationArguments(args);
        if (!organizationId || !jobId || !parsed) {
          return {
            toolId, ok: false,
            summary: 'Método evolutivo não executado: informe valor do terreno e fonte, componentes quantificados, custos e fontes, depreciações justificadas e fonte, fator de comercialização fundamentado, área adotada e data de referência.',
            data: { blocked: true, reason: 'EVOLUTIVE_INPUT_REQUIRED', requestedMethod },
            sources: ['src/engine/evolutiveCalculationEngine.ts', 'src/lib/deterministicMethodService.ts'],
            limitations: ['Nenhum custo, depreciação, fator ou área é presumido. Nenhum cálculo ou gravação foi realizado.'],
          };
        }
        const confirmationBlock = requireHumanCalculationConfirmation();
        if (confirmationBlock) return confirmationBlock;
        const execution = await executeEvolutiveCalculation({
          ...parsed, organizationId, jobId, professionalConfirmation: true,
          premisesRationale: ctx.explicitCalculationReason!,
          methodologyDecisionId: typeof args.methodologyDecisionId === 'string' ? args.methodologyDecisionId : undefined,
        }, ctx.executionContext);
        return {
          toolId, ok: true,
          summary: `Método evolutivo executado e persistido com valor estimado de R$ ${execution.result.estimatedTotalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}; pendente de revisão profissional.`,
          data: {
            calculationId: execution.id, inputFingerprint: execution.inputFingerprint,
            outputFingerprint: execution.outputFingerprint, engineId: 'evolutive-calculation-engine',
            engineVersion: execution.result.engineVersion, runStatus: 'pending_review',
            estimatedTotalValue: execution.result.estimatedTotalValue,
            estimatedUnitValue: execution.result.estimatedUnitValue,
            components: execution.result.components, steps: execution.result.steps,
          },
          sources: ['src/engine/evolutiveCalculationEngine.ts', 'src/lib/deterministicMethodService.ts', 'Supabase:calculations'],
          limitations: ['A memória permanece pendente de revisão profissional antes de integrar o laudo ou ser emitida.'],
        };
      }
      if (requestedMethod === 'comparativo_direto') {
        const organizationId = ctx.organizationId;
        const jobId = ctx.job?.id;
        const factorStudyId = typeof args.factorStudyId === 'string' ? args.factorStudyId.trim() : '';
        const sampleIds = Array.isArray(args.sampleIds) && args.sampleIds.every((id) => typeof id === 'string')
          ? [...new Set(args.sampleIds as string[])]
          : [];
        const subjectArea = typeof args.subjectArea === 'number' ? args.subjectArea : Number.NaN;
        const subjectRegionCode = typeof args.subjectRegionCode === 'string' ? args.subjectRegionCode.trim() : '';
        const referenceDate = typeof args.referenceDate === 'string'
          ? args.referenceDate
          : ctx.job?.referenceDate ?? '';
        if (!organizationId || !jobId || !factorStudyId || sampleIds.length < 3
          || !Number.isFinite(subjectArea) || typeof args.subjectAreaType !== 'string' || !subjectRegionCode || !/^\\d{4}-\\d{2}-\\d{2}$/.test(referenceDate)) {
          return {
            toolId, ok: false,
            summary: 'Comparativo não executado: informe estudo de fatores confirmado, ao menos três amostras selecionadas, área adotada, código regional IBGE e data de referência.',
            data: { blocked: true, reason: 'COMPARATIVE_INPUT_REQUIRED', requestedMethod },
            sources: ['src/lib/factorCalculationService.ts'],
            limitations: ['A seleção de amostras e a área adotada não são inferidas pelo agente. Nenhum cálculo ou gravação foi realizado.'],
          };
        }
        const confirmationBlock = requireHumanCalculationConfirmation();
        if (confirmationBlock) return confirmationBlock;
        const execution = await executeComparativeFactorCalculation({
          organizationId, jobId, factorStudyId, sampleIds, subjectArea, subjectAreaType: args.subjectAreaType as 'privativa' | 'util' | 'construida' | 'terreno', subjectRegionCode, referenceDate,
          professionalConfirmation: true, premisesRationale: ctx.explicitCalculationReason!,
          methodologyDecisionId: typeof args.methodologyDecisionId === 'string' ? args.methodologyDecisionId : undefined,
        }, ctx.executionContext);
        return {
          toolId, ok: true,
          summary: `Comparativo por fatores executado e persistido. Valor estimado: R$ ${execution.result.estimateTotalValue?.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
          data: {
            calculationId: execution.calculationId,
            inputFingerprint: execution.inputFingerprint,
            outputFingerprint: execution.outputFingerprint,
            engineId: 'comparative-factor-engine',
            engineVersion: execution.result.engineVersion,
            runStatus: execution.result.status,
            estimateTotalValue: execution.result.estimateTotalValue,
            estimateUnitValue: execution.result.estimateUnitValue,
            estimateStatistics: execution.result.estimateStatistics,
            sampleLedger: execution.result.sampleLedger,
            warnings: execution.result.warnings,
          },
          sources: ['src/engine/comparativeFactorEngine.ts', 'src/lib/factorCalculationService.ts', 'Supabase:calculations'],
          limitations: ['Resultado sujeito à revisão profissional independente antes de integrar o laudo ou ser emitido.'],
        };
      }
      return {
        toolId, ok: false,
        summary: 'Método não reconhecido pelo executor determinístico ativo.',
        data: { blocked: true, reason: 'UNSUPPORTED_METHOD', requestedMethod },
        sources: ['src/engine/calculationCore.ts'],
        limitations: ['Nenhum fallback para o legado é permitido. Nenhum cálculo ou gravação foi realizado.'],
      };
    }

    case 'reviewCalculation': {
      const calculationId = typeof args.calculationId === 'string' ? args.calculationId.trim() : '';
      const decision = ctx.explicitReviewDecision;
      const reviewer = ctx.reviewerIdentity;
      if (!ctx.organizationId || !ctx.job?.id || !calculationId
        || !ctx.explicitReviewConfirmed || !decision || !reviewer || !ctx.executionContext
        || (ctx.explicitReviewReason ?? '').trim().length < 20) {
        return {
          toolId, ok: false,
          summary: 'Revisão não registrada: exige cálculo ativo identificado, decisão explícita e confirmação expressa do responsável técnico.',
          data: { blocked: true, reason: 'EXPLICIT_PROFESSIONAL_REVIEW_REQUIRED' },
          sources: ['src/lib/dataService.ts'],
          limitations: ['A IA não pode aprovar nem assinar uma memória de cálculo em nome do profissional.'],
        };
      }
      const reviewId = await reviewDeterministicCalculation(ctx.organizationId, ctx.job.id, calculationId, {
        decision: decision as 'approved' | 'rejected' | 'returned_for_correction',
        rationale: ctx.explicitReviewReason!,
        reviewerName: reviewer.name,
        reviewerCouncil: reviewer.council,
        reviewerRegistration: reviewer.registration,
        professionalConfirmation: true,
      }, ctx.executionContext);
      return {
        toolId, ok: true,
        summary: 'Revisão profissional registrada e vinculada aos fingerprints da memória determinística.',
        data: { reviewId, calculationId, decision },
        sources: ['src/lib/dataService.ts', 'Supabase:calculation_reviews'],
        limitations: ['A aprovação não substitui as verificações normativas e o Quality Gate integral para emissão.'],
      };
    }

    case 'checkTechnicalCompliance': {
      if (!ctx.job || !ctx.report) {
        return {
          toolId,
          ok: false,
          summary: `Quality Gate não executado: trabalho técnico e laudo precisam estar vinculados (${NORMATIVE_REFERENCES.length} referências normativas disponíveis para consulta).`,
          data: { blocked: true, reason: 'REPORT_CONTEXT_REQUIRED', normativeReferences: NORMATIVE_REFERENCES.map((n) => ({ code: n.code, edition: n.edition })) },
          sources: ['src/engine/dossierIntelligence.ts', 'src/data/normativeReferences.ts'],
          limitations: ['Sem contexto completo de trabalho/laudo, nenhuma conclusão de prontidão ou emissão é permitida.'],
        };
      }
      const readiness = validateReportReadinessForEmission({
        property: prop,
        samples,
        calculations: calcs,
        hasSavedCalculation: calcs.length > 0,
        valuationMethod: ctx.job.valuationMethod,
        modality: ctx.job.modality,
        findingsCount: findings.length,
        photoCount: photos.length,
        sections: (ctx.report.sections ?? []).map((section) => ({ id: section.id, title: section.title, content: section.content })),
        templateSections: ctx.templateSections,
        referenceDate: ctx.job.referenceDate,
        clientName: ctx.client?.name,
        objective: ctx.job.objective,
        purpose: ctx.job.purpose,
        responsibleName: ctx.report.responsibleName,
        responsibleCouncil: ctx.report.responsibleCouncil,
        artRrtNumber: ctx.report.artRrtNumber ?? ctx.job.artRrtNumber,
      });
      return {
        toolId,
        ok: readiness.ready,
        summary: readiness.ready
          ? 'Requisitos verificados atendidos para encaminhamento à revisão humana.'
          : `Prontidão incompleta: ${readiness.blockers.length} bloqueio(s).`,
        data: {
          readiness,
          normativeReferences: NORMATIVE_REFERENCES.map((n) => ({
            code: n.code,
            edition: n.edition,
          })),
        },
        sources: ['src/engine/dossierIntelligence.ts', 'src/data/normativeReferences.ts'],
        limitations: [
          ...readiness.blockers,
          'Verificação automatizada não substitui avaliação normativa integral pelo profissional habilitado (CREA/CAU).',
        ],
      };
    }

    case 'issueReportVersion': {
      const nextStatus = ctx.explicitReportIssuanceStatus;
      const reason = ctx.explicitReportIssuanceReason?.trim() ?? '';
      if (!ctx.organizationId || !ctx.organization || !ctx.job || !ctx.report || !ctx.property || !ctx.client || !ctx.executionContext
        || ctx.explicitReportIssuanceConfirmed !== true || !ctx.responsibleProfessionalVerified || reason.length < 20
        || (nextStatus !== 'emitido' && nextStatus !== 'retificado')) {
        return { toolId, ok: false, summary: 'Emissão bloqueada: exige contexto persistido completo, confirmação humana e que o usuário autenticado seja o profissional responsável cadastrado para este trabalho.',
          data: { blocked: true, reason: 'EXPLICIT_REPORT_ISSUANCE_CONFIRMATION_REQUIRED' },
          sources: ['src/lib/dataService.ts', 'src/engine/dossierIntelligence.ts'],
          limitations: ['A IA nunca emite laudo autonomamente. A confirmação expressa do profissional é obrigatória.'] };
      }
      try {
        const pendingPdf = await getPendingIssuedReportPdf(ctx.organizationId, ctx.job.id, ctx.report.id, ctx.executionContext);
        if (pendingPdf) {
          await finalizeIssuedReportPdf(ctx.organizationId, pendingPdf.documentId, ctx.report.id, pendingPdf.versionNumber, ctx.executionContext);
          return { toolId, ok: true, summary: `PDF oficial pendente finalizado e vinculado à versão ${pendingPdf.versionNumber}; nenhuma nova versão foi criada.`,
            data: { reportId: ctx.report.id, versionNumber: pendingPdf.versionNumber, status: ctx.report.status, pdfStored: true, pdfFinalized: true, retried: true, documentId: pendingPdf.documentId },
            sources: ['src/lib/dataService.ts', 'Supabase:report_versions', 'Supabase:report_files'],
            limitations: ['A versão já havia sido emitida; esta ação apenas concluiu a vinculação do PDF pendente.'] };
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha ao verificar PDF de emissão pendente.';
        return { toolId, ok: false, summary: 'Não foi possível validar uma eventual emissão pendente; nenhuma nova versão foi criada.',
          data: { blocked: true, reason: 'PENDING_ISSUANCE_RECONCILIATION_REQUIRED' }, sources: ['src/lib/dataService.ts'], limitations: [message] };
      }
      const firstIssue = nextStatus === 'emitido' && ['rascunho', 'em_revisao'].includes(ctx.report.status);
      const retification = nextStatus === 'retificado' && ['emitido', 'retificado'].includes(ctx.report.status);
      if (!firstIssue && !retification) {
        return { toolId, ok: false, summary: 'Transição inválida: a primeira emissão exige minuta em rascunho/revisão; versões posteriores exigem retificação explícita.',
          data: { blocked: true, reason: 'INVALID_REPORT_STATUS_TRANSITION' }, sources: ['src/lib/dataService.ts'], limitations: ['Nenhum PDF ou versão foi criado.'] };
      }
      const activeVersion = Number(ctx.report.activeVersion ?? 0);
      const versionNumber = firstIssue ? 1 : activeVersion + 1;
      if (!Number.isInteger(versionNumber) || versionNumber < 1) {
        return { toolId, ok: false, summary: 'Número de versão inválido no registro persistido do laudo.',
          data: { blocked: true, reason: 'INVALID_REPORT_VERSION' }, sources: ['Supabase:reports'], limitations: ['Nenhuma versão foi criada.'] };
      }
      const issuedReport: TechnicalReport = { ...ctx.report, status: nextStatus as TechnicalReport['status'], activeVersion: versionNumber };
      let documentId: string;
      try {
        const pdf = await generateTechnicalReportPdf({
          organization: ctx.organization, job: ctx.job, report: issuedReport, client: ctx.client,
          property: ctx.property, samples, calculations: calcs, findings, photos, documents: docs,
          templateSections: ctx.templateSections, issued: true,
          loadFileBlob: (params) => loadOriginalFileBlob(params as Parameters<typeof loadOriginalFileBlob>[0], ctx.executionContext?.client),
        });
        const pdfBlob = pdf.output('blob') as Blob;
        const latestCalculation = [...calcs].sort((left, right) => right.versionNumber - left.versionNumber)[0];
        documentId = await storeIssuedReportPdf(ctx.organizationId, ctx.job.id, ctx.property.id, ctx.report.id, versionNumber, pdfBlob,
          { issuedBy: 'responsible_professional_confirmation', professionalReason: reason, calculationId: latestCalculation?.id, inputFingerprint: latestCalculation?.inputFingerprint, outputFingerprint: latestCalculation?.outputFingerprint, reportUpdatedAt: ctx.report.updatedAt },
          ctx.executionContext);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha desconhecida ao gerar ou preparar o PDF.';
        return { toolId, ok: false, summary: 'Emissão bloqueada antes da criação da versão: o PDF oficial não pôde ser preparado e armazenado.',
          data: { blocked: true, reason: 'OFFICIAL_PDF_STAGING_FAILED', pdfStored: false },
          sources: ['src/engine/reportPdfEngine.ts', 'src/lib/dataService.ts'], limitations: [message, 'Nenhuma versão foi emitida.'] };
      }
      let persistedVersion: number;
      try {
        persistedVersion = await persistReportIssue(ctx.organizationId, ctx.job.id, ctx.report, nextStatus, reason,
          {
            property: ctx.property, samples, calculations: calcs, hasSavedCalculation: calcs.length > 0,
            valuationMethod: ctx.job.valuationMethod, modality: ctx.job.modality,
            findingsCount: findings.length, photoCount: photos.length,
            sections: (ctx.report.sections ?? []).map((section) => ({ id: section.id, title: section.title, content: section.content })),
            templateSections: ctx.templateSections, referenceDate: ctx.job.referenceDate, clientName: ctx.client.name,
            objective: ctx.job.objective, purpose: ctx.job.purpose, responsibleName: ctx.report.responsibleName,
            responsibleCouncil: ctx.report.responsibleCouncil, artRrtNumber: ctx.report.artRrtNumber ?? ctx.job.artRrtNumber,
          }, ctx.executionContext);
        if (persistedVersion !== versionNumber) throw new Error(`O banco registrou a versão ${persistedVersion}, mas o PDF foi preparado para a versão ${versionNumber}.`);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha ao registrar a versão oficial.';
        let cleanupWarning = '';
        try { await discardPendingIssuedReportPdf(ctx.organizationId, documentId, ctx.report.id, versionNumber, ctx.executionContext); }
        catch (cleanupError) { cleanupWarning = cleanupError instanceof Error ? cleanupError.message : 'Falha ao remover o PDF pendente.'; }
        return { toolId, ok: false, summary: 'Emissão não concluída: o PDF preparado foi descartado ou requer reconciliação; a versão não foi registrada.',
          data: { blocked: true, reason: 'REPORT_VERSION_PERSISTENCE_FAILED', pdfStored: false },
          sources: ['src/lib/dataService.ts', 'Supabase:issue_report_version_atomic'], limitations: [message, cleanupWarning].filter(Boolean) };
      }
      try {
        await finalizeIssuedReportPdf(ctx.organizationId, documentId, ctx.report.id, persistedVersion, ctx.executionContext);
        return { toolId, ok: true, summary: `Laudo ${nextStatus === 'emitido' ? 'emitido' : 'retificado'} na versão ${persistedVersion}; PDF oficial armazenado, validado e vinculado ao dossiê.`,
          data: { reportId: ctx.report.id, versionNumber: persistedVersion, status: nextStatus, pdfStored: true, pdfFinalized: true, documentId },
          sources: ['src/lib/dataService.ts', 'src/engine/reportPdfEngine.ts', 'Supabase:report_versions', 'Supabase:report_files'],
          limitations: ['A assinatura digital e a validação final de ART/RRT permanecem sob responsabilidade do profissional.'] };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha ao finalizar o vínculo do PDF.';
        return { toolId, ok: true, summary: `Versão ${persistedVersion} emitida e PDF armazenado; a finalização do documento ficou pendente e pode ser retomada sem criar outra versão.`,
          data: { reportId: ctx.report.id, versionNumber: persistedVersion, status: nextStatus, pdfStored: true, pdfFinalized: false, pendingFinalization: true, documentId },
          sources: ['src/lib/dataService.ts', 'Supabase:report_versions', 'Supabase:report_files'], limitations: [message] };
      }
    }

    case 'analyzeInspectionEvidence': {
      const hasInspection = Boolean(ctx.hasInspectionRecord) || findings.length > 0 || photos.length > 0;
      const constatacoes = findings.filter((f) => f.statementType === 'constatacao');
      const hipoteses = findings.filter((f) => f.statementType === 'hipotese');
      const critical = findings.filter((f) => f.severity === 'critica' || f.severity === 'alta');
      return {
        toolId,
        ok: true,
        summary: hasInspection
          ? `${findings.length} achado(s) (${constatacoes.length} constatação(ões), ${hipoteses.length} hipótese(s)) e ${photos.length} foto(s) organizada(s).`
          : 'Nenhuma vistoria física registrada no sistema para este imóvel.',
        data: {
          physicalInspectionRecorded: hasInspection,
          findingsCount: findings.length,
          constatacoesCount: constatacoes.length,
          hipotesesCount: hipoteses.length,
          criticalCount: critical.length,
          photosCount: photos.length,
        },
        sources: [
          ...findings.slice(0, 10).map((f) => `Achado: ${f.room} / ${f.element}`),
          ...photos.slice(0, 10).map((p) => `Foto: ${p.room} — ${p.caption}`),
        ],
        limitations: [
          ...(hasInspection
            ? ['A análise de IA organiza apenas registros e evidências fornecidos; não realiza vistoria presencial.']
            : ['Nenhuma vistoria física confirmada nos registros do sistema. Não presumir inspeção presencial.']),
        ],
      };
    }

    case 'prepareTechnicalReport': {
      const sectionsSummary = {
        imovel: prop ? `${prop.code || prop.id} — ${prop.title} (${prop.city}/${prop.state})` : 'Não informado',
        documentos: docs.length,
        evidencias: evs.length,
        amostrasValidas: samples.filter((s) => !s.excluded && !isDemoSample(s)).length,
        calculosRegistrados: calcs.length,
        achadosVistoria: findings.length,
        fotosVistoria: photos.length,
      };
      return {
        toolId,
        ok: true,
        summary: 'Estrutura preliminar de minuta e memória consolidada preparada para revisão humana (não emitida).',
        data: {
          reportDraftStatus: 'aguardando_revisao_humana',
          sectionsSummary,
          emittedAutonomously: false,
        },
        sources: ['Dados persistidos do dossiê e trabalho técnico'],
        limitations: [
          'Proibido emitir, bloquear ou assinar laudos autonomamente. Aguardando revisão e assinatura do responsável técnico.',
        ],
      };
    }

    case 'auditValuation': {
      const contradictions: string[] = [];
      const pendingDocs = docs.filter((d) => d.conferenceStatus === 'pendente' || d.conferenceStatus === 'inconsistente');
      if (pendingDocs.length > 0) {
        contradictions.push(`${pendingDocs.length} documento(s) ainda pendente(s) ou inconsistente(s).`);
      }
      const unlinkedCands = cands.filter((c) => !c.sourceName || !c.collectedAt);
      if (unlinkedCands.length > 0) {
        contradictions.push(`${unlinkedCands.length} candidato(s) sem identificação completa de fonte ou data.`);
      }
      const demoSamples = samples.filter(isDemoSample);
      if (demoSamples.length > 0) {
        contradictions.push(`${demoSamples.length} amostra(s) marcada(s) como [DEMO] não podem compor laudo real.`);
      }
      if (calcs.length === 0) {
        contradictions.push('Nenhum cálculo oficial persistido encontrado para auditoria numérica.');
      }
      if (prop && !prop.matricula) {
        contradictions.push('Matrícula/registro do imóvel não informado no cadastro.');
      }
      return {
        toolId,
        ok: true,
        summary: contradictions.length === 0
          ? 'Auditoria independente sem divergências críticas nas verificações automatizadas (revisão humana ainda obrigatória).'
          : `Auditoria independente identificou ${contradictions.length} ponto(s) de atenção para decisão humana.`,
        data: {
          independentAudit: true,
          contradictions,
          checkedDocuments: docs.length,
          checkedCandidates: cands.length,
          checkedSamples: samples.length,
          checkedCalculations: calcs.length,
        },
        sources: ['Auditoria cruzada D07 (documentos, candidatos, amostras e cálculos)'],
        limitations: [
          'Auditoria automatizada de apoio não substitui revisão técnica e responsabilidade legal do avaliador.',
        ],
      };
    }

    case 'searchKnowledgeBase': {
      const query =
        typeof args.query === 'string' && args.query.trim()
          ? args.query
          : undefined;
      if (!query) {
        return {
          toolId,
          ok: false,
          summary: 'Informe o termo de busca na base de conhecimento.',
          data: {},
          sources: [],
          limitations: ['Termo de busca obrigatório.'],
        };
      }
      const tema =
        typeof args.tema === 'string' ? args.tema : undefined;
      const metodo =
        typeof args.metodo === 'string' ? args.metodo : undefined;
      const tipoDocumental =
        typeof args.tipo_documental === 'string' ? args.tipo_documental : undefined;
      const instituicao =
        typeof args.instituicao === 'string' ? args.instituicao : undefined;
      const topK =
        typeof args.top_k === 'number' ? args.top_k : 10;
      try {
        const search = await searchKnowledge({
          query,
          tema,
          metodo,
          tipoDocumental,
          instituicao,
          topK,
        });
        return {
          toolId,
          ok: true,
          summary: `Busca na base de conhecimento (${search.mode}): ${search.chunks.length} trecho(s) recuperado(s) de ${search.totalConsidered} registro(s).`,
          data: {
            mode: search.mode,
            totalConsidered: search.totalConsidered,
            chunks: search.chunks.map((c) => ({
              id: c.id,
              documentId: c.documentId,
              documentTitulo: c.documentTitulo,
              instituicao: c.instituicao,
              versao: c.versao,
              tipoDocumental: c.tipoDocumental,
              pagina: c.pagina,
              secao: c.secao,
              subsecao: c.subsecao,
              conteudo: c.conteudo,
              score: c.score,
              fonte: c.fonte,
            })),
          },
          sources: search.chunks.map(
            (c) => `${c.documentTitulo} (p. ${c.pagina ?? '?'})`,
          ),
          limitations: search.warnings,
        };
      } catch (err) {
        return {
          toolId,
          ok: false,
          summary: `Falha na busca na base de conhecimento: ${err instanceof Error ? err.message : 'erro desconhecido'}`,
          data: {},
          sources: [],
          limitations: [],
        };
      }
    }

    case 'searchLegalBase': {
      const query =
        typeof args.query === 'string' && args.query.trim()
          ? args.query
          : undefined;
      if (!query) {
        return {
          toolId,
          ok: false,
          summary: 'Informe o termo de busca na biblioteca jurídica.',
          data: {},
          sources: [],
          limitations: ['Termo de busca obrigatório.'],
        };
      }
      const tipoAto =
        typeof args.tipo_ato === 'string' ? args.tipo_ato : undefined;
      const juriscao =
        typeof args.juriscao === 'string' ? args.juriscao : undefined;
      const uf = typeof args.uf === 'string' ? args.uf : undefined;
      const tribunal =
        typeof args.tribunal === 'string' ? args.tribunal : undefined;
      const assuntoJuridico =
        typeof args.assunto_juridico === 'string' ? args.assunto_juridico : undefined;
      const ramoDireito =
        typeof args.ramo_direito === 'string' ? args.ramo_direito : undefined;
      const situacao =
        typeof args.situacao === 'string' ? args.situacao : undefined;
      const textoConsolidado =
        typeof args.texto_consolidado === 'boolean' ? args.texto_consolidado : undefined;
      const topK =
        typeof args.top_k === 'number' ? args.top_k : 10;
      try {
        const search = await searchLegalKnowledge({
          query,
          tipoAto,
          juriscao,
          uf,
          tribunal,
          assuntoJuridico,
          ramoDireito,
          situacao,
          textoConsolidado,
          topK,
        });
        return {
          toolId,
          ok: true,
          summary: `Busca jurídica (${search.mode}): ${search.chunks.length} trecho(s) recuperado(s) de ${search.totalConsidered} registro(s).`,
          data: {
            mode: search.mode,
            totalConsidered: search.totalConsidered,
            chunks: search.chunks.map((c) => ({
              id: c.id,
              documentId: c.documentId,
              documentTitulo: c.documentTitulo,
              tipoAto: c.tipoAto,
              numeroAto: c.numeroAto,
              anoAto: c.anoAto,
              ementa: c.ementa,
              autorOrgao: c.autorOrgao,
              juriscao: c.juriscao,
              uf: c.uf,
              dataPublicacao: c.dataPublicacao,
              dataVigencia: c.dataVigencia,
              versao: c.versao,
              situacao: c.situacao,
              artigo: c.artigo,
              paragrafo: c.paragrafo,
              inciso: c.inciso,
              alinea: c.alinea,
              pagina: c.pagina,
              conteudo: c.conteudo,
              score: c.score,
              fonte: c.fonte,
              urlOriginal: c.urlOriginal,
            })),
          },
          sources: search.chunks.map(
            (c) => `${c.documentTitulo} (${c.tipoAto} ${c.numeroAto ?? ''}/${c.anoAto ?? ''})`,
          ),
          limitations: search.warnings,
        };
      } catch (err) {
        return {
          toolId,
          ok: false,
          summary: `Falha na busca jurídica: ${err instanceof Error ? err.message : 'erro desconhecido'}`,
          data: {},
          sources: [],
          limitations: [],
        };
      }
    }

    case 'retrieveGroundedEvidence': {
      const query =
        typeof args.query === 'string' && args.query.trim()
          ? args.query
          : `${prop?.propertyType || 'imovel'} ${prop?.neighborhood || ''} ${prop?.city || ''}`;
      const records: RagInputRecord[] = [
        ...docs.map((d) => ({
          id: d.id,
          sourceType: 'property_document' as const,
          sourceName: d.sourceOrigin || 'Documento do dossiê',
          title: d.name,
          content: `${d.category} | conferência documental: ${d.conferenceStatus} | ${d.notes || ''} | ${d.extraction?.reviewStatus === 'validado' && d.extraction.sourceSha256 === d.sha256 ? 'EXTRAÇÃO VALIDADA POR PESSOA: ' + (d.extraction.extractedText || JSON.stringify(d.extraction.fieldEvidence)) : 'CONTEÚDO EXTRAÍDO NÃO VALIDADO; não utilizar como fato: ' + (d.extraction?.warnings.join('; ') || 'sem extração estruturada')}`,
          isDemo: d.isDemo,
        })),
        ...cands.map((c) => ({
          id: c.id,
          sourceType: 'research_candidate' as const,
          sourceName: c.sourceName,
          title: c.title || c.sourceName,
          content: `${c.neighborhood || ''} ${c.city || ''} ${c.description || ''}`,
          dataNature: c.dataNature,
          propertyCategory: c.propertyCategory,
          propertyType: c.propertyType,
          city: c.city,
          state: c.state,
          neighborhood: c.neighborhood,
          totalPrice: c.totalPrice,
          area: c.area,
          unitPrice: c.unitPrice,
          distanceKm: c.distanceKm,
          listingUrl: c.listingUrl,
          collectedAt: c.collectedAt,
          comparabilityScore: c.comparabilityScore,
          isDemo: c.isDemo,
        })),
        ...samples.map((s) => ({
          id: s.id,
          sourceType: 'market_sample' as const,
          sourceName: s.source,
          title: s.code,
          content: `${s.address || ''} ${s.notes || ''}`,
          propertyCategory: s.propertyCategory,
          propertyType: s.propertyType,
          city: s.city,
          state: s.state,
          neighborhood: s.neighborhood,
          totalPrice: s.totalPrice,
          area: s.area,
          unitPrice: s.unitPrice,
          distanceKm: s.distanceKm,
          listingUrl: s.listingUrl,
          collectedAt: s.collectedAt,
          isDemo: s.isDemo,
        })),
      ];

      const rag = await retrieveGroundedEvidence(records, {
        query,
        subjectCategory: prop?.category,
        subjectType: prop?.propertyType,
        subjectCity: prop?.city,
        subjectState: prop?.state,
        subjectNeighborhood: prop?.neighborhood,
        topK: 10,
      });

      return {
        toolId,
        ok: true,
        summary: `RAG (${rag.mode}): ${rag.chunks.length} evidência(s) recuperada(s) de ${rag.totalConsidered} registro(s).`,
        data: {
          mode: rag.mode,
          totalConsidered: rag.totalConsidered,
          filteredOutByComparability: rag.filteredOutByComparability,
          chunks: rag.chunks.map((c) => ({
            id: c.id,
            title: c.title,
            sourceName: c.sourceName,
            dataNature: c.dataNature,
            score: c.score,
          })),
        },
        sources: rag.chunks.map((c) => c.sourceName),
        limitations: rag.warnings,
      };
    }

    default: {
      return {
        toolId,
        ok: false,
        summary: `A ferramenta "${toolId}" é executada diretamente pela camada autenticada de operações do cliente (com validação RBAC e auditoria).`,
        data: {},
        sources: [],
        limitations: ['Execução server-side não realiza gravações privilegiadas no Supabase PostgreSQL.'],
      };
    }
  }
}
