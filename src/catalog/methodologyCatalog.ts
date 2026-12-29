export const METHODOLOGY_CATALOG_VERSION = 'methodology-catalog/1.0.0' as const;

export type TechnicalObjective = 'identify_value' | 'identify_cost' | 'economic_feasibility';
export type MethodologyId =
  | 'comparativo_direto'
  | 'involutivo'
  | 'evolutivo'
  | 'capitalizacao_renda'
  | 'comparacao_direta_custo'
  | 'quantificacao_custo';
export type MethodologyTreatmentId =
  | 'tratamento_por_fatores'
  | 'inferencia_estatistica'
  | 'residual_estatico'
  | 'residual_descontado'
  | 'ross_heidecke'
  | 'capitalizacao_direta'
  | 'fluxo_caixa_descontado'
  | 'comparacao_referencias_custo'
  | 'quantificacao_composicoes';
export type CatalogDecisionStatus =
  | 'eligible'
  | 'eligible_with_conditions'
  | 'insufficient_evidence'
  | 'not_applicable'
  | 'blocked';
export type CriterionLifecycle =
  | 'draft'
  | 'needs_source_validation'
  | 'reviewed'
  | 'approved'
  | 'deprecated';

export interface MethodologyDefinition {
  readonly id: MethodologyId;
  readonly label: string;
  readonly objective: Exclude<TechnicalObjective, 'economic_feasibility'>;
  readonly description: string;
  readonly modelIds: readonly string[];
  readonly treatmentIds: readonly MethodologyTreatmentId[];
  readonly evidenceChecklist: readonly string[];
  /** False until primary/adequate sources and scoped rules are reviewed and approved. */
  readonly hasApprovedApplicabilityRules: boolean;
}

export const METHODOLOGY_CATALOG = [
  {
    id: 'comparativo_direto',
    label: 'Método Comparativo Direto de Dados de Mercado',
    objective: 'identify_value',
    description: 'Identificação de valor com dados de mercado comparáveis e tratamento tecnicamente fundamentado.',
    modelIds: ['comparativo_direto'],
    treatmentIds: ['tratamento_por_fatores', 'inferencia_estatistica'],
    evidenceChecklist: ['fontes e datas das observações', 'preços e unidades', 'atributos e comparabilidade', 'natureza de oferta ou transação', 'variáveis e justificativa do tratamento'],
    hasApprovedApplicabilityRules: false,
  },
  {
    id: 'involutivo',
    label: 'Método Involutivo',
    objective: 'identify_value',
    description: 'Estudo de aproveitamento hipotético e resultado residual sustentado por premissas explícitas.',
    modelIds: ['involutivo_residual'],
    treatmentIds: ['residual_estatico', 'residual_descontado'],
    evidenceChecklist: ['condicionantes do terreno', 'cenário de aproveitamento', 'produto e absorção', 'receitas e custos', 'prazo, riscos e taxas'],
    hasApprovedApplicabilityRules: false,
  },
  {
    id: 'evolutivo',
    label: 'Método Evolutivo',
    objective: 'identify_value',
    description: 'Composição entre valor do terreno e valor das benfeitorias, com custos e depreciação sustentados.',
    modelIds: ['evolutivo_composicional'],
    treatmentIds: ['ross_heidecke'],
    evidenceChecklist: ['valor do terreno', 'identificação e quantificação das benfeitorias', 'fontes e data dos custos', 'idade e conservação', 'depreciação e fatores justificados'],
    hasApprovedApplicabilityRules: false,
  },
  {
    id: 'capitalizacao_renda',
    label: 'Método da Capitalização da Renda',
    objective: 'identify_value',
    description: 'Identificação de valor a partir de renda líquida sustentável e taxas justificadas.',
    modelIds: ['capitalizacao_direta', 'fluxo_caixa_descontado'],
    treatmentIds: ['capitalizacao_direta', 'fluxo_caixa_descontado'],
    evidenceChecklist: ['receita sustentável', 'vacância e inadimplência', 'despesas operacionais', 'taxas e riscos', 'horizonte e valor residual'],
    hasApprovedApplicabilityRules: false,
  },
  {
    id: 'comparacao_direta_custo',
    label: 'Método da Comparação Direta de Custo',
    objective: 'identify_cost',
    description: 'Comparação de custos com referências de escopo e especificações compatíveis.',
    modelIds: ['comparacao_referencias_custo'],
    treatmentIds: ['comparacao_referencias_custo'],
    evidenceChecklist: ['referências e fontes', 'escopo e especificações', 'localidade e data-base', 'quantidades', 'ajustes rastreáveis'],
    hasApprovedApplicabilityRules: false,
  },
  {
    id: 'quantificacao_custo',
    label: 'Método da Quantificação de Custo',
    objective: 'identify_cost',
    description: 'Quantificação por serviços, quantidades, composições e custos unitários documentados.',
    modelIds: ['quantificacao_composicoes'],
    treatmentIds: ['quantificacao_composicoes'],
    evidenceChecklist: ['levantamento de serviços', 'quantidades', 'composições e insumos', 'fontes e data-base', 'custos indiretos e BDI quando cabíveis'],
    hasApprovedApplicabilityRules: false,
  },
] as const satisfies readonly MethodologyDefinition[];

export interface MethodologyContext {
  purpose?: string | null;
  valueConcept?: string | null;
  propertyClass?: string | null;
  typology?: string | null;
  urbanRuralContext?: 'urban' | 'rural' | 'mixed' | null;
  scope?: string | null;
  referenceDate?: string | null;
}

export interface MethodologyCandidate {
  methodId: MethodologyId;
  objective: TechnicalObjective;
  catalogVersion: typeof METHODOLOGY_CATALOG_VERSION;
  decisionStatus: CatalogDecisionStatus;
  missingContext: string[];
  pendingEvidence: string[];
  reasons: string[];
  evidenceChecklist: readonly string[];
}

/**
 * Conservative catalog evaluation: it checks only context completeness and the
 * explicit approval flag. It deliberately does not infer applicability from
 * property type, geography, similarity scores, or unverified numeric heuristics.
 */
export function evaluateMethodologyCandidate(
  methodId: MethodologyId,
  context: MethodologyContext,
): MethodologyCandidate {
  const method = METHODOLOGY_CATALOG.find((entry) => entry.id === methodId);
  if (!method) {
    throw new Error(`Método não cadastrado no catálogo: ${methodId}`);
  }

  const requiredContext: Array<keyof Pick<
    MethodologyContext,
    'purpose' | 'propertyClass' | 'typology' | 'scope' | 'referenceDate'
  >> = ['purpose', 'propertyClass', 'typology', 'scope', 'referenceDate'];

  const missingContext = requiredContext.filter((key) => {
    const value = context[key];
    return typeof value !== 'string' || value.trim().length === 0;
  });

  const pendingEvidence = method.hasApprovedApplicabilityRules
    ? []
    : ['Critérios de aplicabilidade ainda não foram aprovados com fonte, edição, item e escopo verificáveis.'];

  const reasons: string[] = [];
  if (missingContext.length > 0) {
    reasons.push('Contexto técnico incompleto; não é possível concluir a aplicabilidade.');
  }
  if (pendingEvidence.length > 0) {
    reasons.push('A presença do método no catálogo não representa aprovação normativa nem recomendação automática.');
  }

  const decisionStatus: CatalogDecisionStatus =
    missingContext.length > 0 || pendingEvidence.length > 0
      ? 'insufficient_evidence'
      : 'eligible_with_conditions';

  return {
    methodId: method.id,
    objective: method.objective,
    catalogVersion: METHODOLOGY_CATALOG_VERSION,
    decisionStatus,
    missingContext,
    pendingEvidence,
    reasons,
    evidenceChecklist: method.evidenceChecklist,
  };
}

/** Economic feasibility is an auxiliary analysis, not a valuation method. */
export const ECONOMIC_FEASIBILITY_TECHNIQUES = [
  'fluxo_caixa_descontado',
  'valor_presente_liquido',
  'taxa_interna_retorno',
  'payback',
] as const;
