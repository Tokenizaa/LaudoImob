import { NORMATIVE_REFERENCES } from '../data/normativeReferences.ts';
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
import {
  classifyPrecision,
  computeInputHash,
  runCapitalizacaoRenda,
  runEvolutivo,
  runFactorHomogenization,
  runInvolutivo,
  runMultipleLinearRegression,
} from '../engine/valuationEngine.ts';
import type {
  AgentToolId,
  MarketPriceNature,
} from '../types/agents.ts';
import type {
  CalculationRecord,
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
import { executeNationalMarketSearch, listNationalMarketProviderStatuses } from './nationalMarketResearch.ts';
import { isDemoMarketSample } from '../engine/valuationEngine.ts';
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
}

export interface AgentToolExecutionResult {
  toolId: AgentToolId;
  ok: boolean;
  summary: string;
  data: Record<string, unknown>;
  sources: string[];
  limitations: string[];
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
        samplesCount: samples.filter((s) => !s.excluded && !isDemoMarketSample(s)).length,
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
      if (ctx.methodologyDecisionVerified !== true) {
        return {
          toolId, ok: false,
          summary: 'Cálculo bloqueado: não existe decisão metodológica profissional confirmada, compatível e vigente para este trabalho.',
          data: { blocked: true, reason: 'METHODOLOGY_DECISION_REQUIRED' },
          sources: ['public.methodology_decisions', 'public.methodology_decision_events'],
          limitations: ['Confirme a metodologia com o responsável técnico e reavalie se a decisão tiver sido invalidada.'],
        };
      }
      const method = (typeof args.method === 'string' ? args.method : ctx.job?.valuationMethod) || 'comparativo_direto';
      if (!['comparativo_direto', 'evolutivo', 'involutivo', 'capitalizacao_renda'].includes(method)) {
        return {
          toolId, ok: false,
          summary: 'Cálculo bloqueado: o Motor de Cálculo ainda não implementa este método. Nenhum método alternativo será executado em substituição.',
          data: { blocked: true, reason: 'METHOD_ENGINE_NOT_IMPLEMENTED', requestedMethod: method },
          sources: ['src/engine/valuationEngine.ts'],
          limitations: ['Os métodos de custo permanecem cadastrados no catálogo, mas dependem da implementação específica no Módulo 3.'],
        };
      }
      const targetArea = prop?.privateArea || prop?.usefulArea || prop?.builtArea || prop?.landArea || 0;
      const validSamples = samples.filter((s) => !s.excluded && !isDemoMarketSample(s) && s.totalPrice > 0 && s.area > 0);

      if (method === 'evolutivo' && args.evolutivoInput && typeof args.evolutivoInput === 'object') {
        const result = runEvolutivo(args.evolutivoInput as Parameters<typeof runEvolutivo>[0]);
        const inputHash = computeInputHash(args.evolutivoInput);
        return {
          toolId,
          ok: true,
          summary: `Método Evolutivo calculado pelo motor oficial (hash ${inputHash}).`,
          data: { method: 'evolutivo', inputHash, result },
          sources: ['src/engine/valuationEngine.ts (runEvolutivo)'],
          limitations: ['Resultado depende de validação humana das premissas e custo unitário.'],
        };
      }
      if (method === 'involutivo' && args.involutivoInput && typeof args.involutivoInput === 'object') {
        const result = runInvolutivo(args.involutivoInput as Parameters<typeof runInvolutivo>[0]);
        const inputHash = computeInputHash(args.involutivoInput);
        return {
          toolId,
          ok: true,
          summary: `Método Involutivo calculado pelo motor oficial (hash ${inputHash}).`,
          data: { method: 'involutivo', inputHash, result },
          sources: ['src/engine/valuationEngine.ts (runInvolutivo)'],
          limitations: ['Requer aprovação humana de BDI, despesas e taxa de comercialização.'],
        };
      }
      if (method === 'capitalizacao_renda' && args.capitalizacaoInput && typeof args.capitalizacaoInput === 'object') {
        const result = runCapitalizacaoRenda(args.capitalizacaoInput as Parameters<typeof runCapitalizacaoRenda>[0]);
        const inputHash = computeInputHash(args.capitalizacaoInput);
        return {
          toolId,
          ok: true,
          summary: `Capitalização da Renda calculada pelo motor oficial (hash ${inputHash}).`,
          data: { method: 'capitalizacao_renda', inputHash, result },
          sources: ['src/engine/valuationEngine.ts (runCapitalizacaoRenda)'],
          limitations: ['Requer validação humana da taxa de capitalização e vacância.'],
        };
      }

      if (validSamples.length < 3 || targetArea <= 0) {
        return {
          toolId,
          ok: false,
          summary: `Dados insuficientes para cálculo comparativo: ${validSamples.length} amostra(s) válida(s) e área-alvo ${targetArea} m².`,
          data: { validSamplesCount: validSamples.length, targetArea },
          sources: ['src/engine/valuationEngine.ts'],
          limitations: ['São necessárias ao menos 3 amostras válidas (não excluídas, com preço e área) e área-alvo > 0.'],
        };
      }

      const useRegression = args.useRegression === true && validSamples.length >= 6;
      const calcResult = useRegression
        ? runMultipleLinearRegression(validSamples, {
            area: targetArea,
            locationIndex: typeof args.locationIndex === 'number' ? args.locationIndex : 3,
            ageYears: prop?.apparentAge ?? 10,
          })
        : runFactorHomogenization(validSamples, targetArea);
      const inputHash = computeInputHash({
        method: useRegression ? 'regressao_linear_multipla' : 'homogeneizacao_fatores',
        targetArea,
        sampleIds: validSamples.map((s) => s.id),
      });

      return {
        toolId,
        ok: true,
        summary: `Cálculo oficial concluído (${useRegression ? 'Regressão Linear' : 'Homogeneização por Fatores'}) com ${validSamples.length} amostra(s) (hash ${inputHash}).`,
        data: { method: 'comparativo_direto', inputHash, result: calcResult },
        sources: ['src/engine/valuationEngine.ts'],
        limitations: [
          ...(calcResult.warnings ?? []),
          'Resultado classificado como cálculo preliminar até aprovação formal do responsável técnico humano.',
        ],
      };
    }

    case 'reviewCalculation': {
      const latest = calcs[0];
      if (!latest) {
        return {
          toolId,
          ok: false,
          summary: 'Nenhuma memória de cálculo persistida encontrada para revisão.',
          data: { calculationCount: 0 },
          sources: [],
          limitations: ['Execute ou registre um cálculo antes de solicitar revisão estatística.'],
        };
      }
      const issues: string[] = [];
      if (latest.minInterval80 && latest.maxInterval80 && latest.estimatedValue) {
        const ampPct = ((latest.maxInterval80 - latest.minInterval80) / latest.estimatedValue) * 100;
        const precision = classifyPrecision(ampPct);
        if (ampPct > 40) {
          issues.push(`Amplitude do intervalo (80%) elevada: ${ampPct.toFixed(1)}% (${precision}).`);
        }
        return {
          toolId,
          ok: true,
          summary: `Revisão do cálculo v${latest.versionNumber}: amplitude ${ampPct.toFixed(1)}% (${precision}).`,
          data: {
            versionNumber: latest.versionNumber,
            method: latest.method,
            estimatedValue: latest.estimatedValue,
            amplitudePct: Number(ampPct.toFixed(2)),
            precision,
            rSquared: latest.rSquared,
            warnings: latest.warnings ?? [],
            issues,
          },
          sources: [`Cálculo v${latest.versionNumber}`, 'src/engine/valuationEngine.ts'],
          limitations: issues,
        };
      }
      return {
        toolId,
        ok: true,
        summary: `Revisão estrutural do cálculo v${latest.versionNumber} concluída (sem intervalo de confiança registrado).`,
        data: {
          versionNumber: latest.versionNumber,
          method: latest.method,
          estimatedValue: latest.estimatedValue,
          warnings: latest.warnings ?? [],
        },
        sources: [`Cálculo v${latest.versionNumber}`],
        limitations: ['Intervalo de confiança 80% não disponível nesta versão de cálculo.'],
      };
    }

    case 'checkTechnicalCompliance': {
      if (!ctx.job || !ctx.report) {
        return {
          toolId,
          ok: true,
          summary: `Catálogo normativo consultado (${NORMATIVE_REFERENCES.length} referência(s)). Trabalho/laudo não vinculados para checagem de emissão.`,
          data: {
            normativeReferences: NORMATIVE_REFERENCES.map((n) => ({
              code: n.code,
              title: n.title,
              edition: n.edition,
              scope: n.scope,
            })),
          },
          sources: ['src/data/normativeReferences.ts'],
          limitations: [
            'Não há acesso direto à íntegra licenciada das normas ABNT. O responsável técnico deve conferir as edições vigentes diretamente na fonte oficial.',
          ],
        };
      }
      const readiness = validateReportReadinessForEmission({
        property: prop,
        samples,
        hasSavedCalculation: calcs.length > 0,
        valuationMethod: ctx.job.valuationMethod,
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
        amostrasValidas: samples.filter((s) => !s.excluded && !isDemoMarketSample(s)).length,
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
      const demoSamples = samples.filter(isDemoMarketSample);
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
