export const METHODOLOGY_CATALOG_VERSION = 'methodology-catalog/1.3.2' as const;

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
  | 'depreciation_explicit'
  | 'capitalizacao_direta'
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

export type ContextField =
  | 'purpose'
  | 'objective'
  | 'valueConcept'
  | 'propertyClass'
  | 'typology'
  | 'urbanRuralContext'
  | 'component'
  | 'scope'
  | 'referenceDate'
  | 'location'
  | 'constraints';

export type EvidenceStatus = 'present' | 'missing' | 'unknown' | 'conflicting' | 'not_applicable';
export type EvidenceDataNature = 'offer' | 'transaction' | 'cost_reference' | 'documentary' | 'technical_observation' | 'other';

export interface MethodologyDefinition {
  readonly id: MethodologyId;
  readonly label: string;
  readonly objective: Exclude<TechnicalObjective, 'economic_feasibility'>;
  readonly description: string;
  readonly modelIds: readonly string[];
  readonly treatmentIds: readonly MethodologyTreatmentId[];
  readonly evidenceChecklist: readonly string[];
  readonly hasApprovedApplicabilityRules: boolean;
}

export interface MethodologyModelDefinition {
  readonly id: string;
  readonly label: string;
  readonly methodId: MethodologyId;
  readonly description: string;
}

export interface MethodologyTreatmentDefinition {
  readonly id: MethodologyTreatmentId;
  readonly label: string;
  readonly category: 'data_treatment' | 'cost_treatment' | 'income_treatment' | 'residual_treatment' | 'depreciation';
  readonly description: string;
}

export interface AuxiliaryTechniqueDefinition {
  readonly id: string;
  readonly label: string;
  readonly purpose: 'economic_feasibility' | 'statistical_support' | 'other_support';
  readonly description: string;
}

export const METHODOLOGY_CATALOG = [
  {
    id: 'comparativo_direto',
    label: 'Método Comparativo Direto de Dados de Mercado',
    objective: 'identify_value',
    description: 'Identificação de valor com dados de mercado comparáveis e tratamento tecnicamente fundamentado.',
    modelIds: ['comparativo_direto_dados_mercado'],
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
    treatmentIds: ['depreciation_explicit'],
    evidenceChecklist: ['valor do terreno', 'identificação e quantificação das benfeitorias', 'fontes e data dos custos', 'idade e conservação', 'depreciação e fatores justificados'],
    hasApprovedApplicabilityRules: false,
  },
  {
    id: 'capitalizacao_renda',
    label: 'Método da Capitalização da Renda',
    objective: 'identify_value',
    description: 'Identificação de valor a partir de renda líquida sustentável e taxas justificadas.',
    modelIds: ['capitalizacao_renda_direta'],
    treatmentIds: ['capitalizacao_direta'],
    evidenceChecklist: ['receita sustentável', 'vacância e inadimplência', 'despesas operacionais', 'taxas e riscos', 'horizonte e valor residual'],
    hasApprovedApplicabilityRules: false,
  },
  {
    id: 'comparacao_direta_custo',
    label: 'Método da Comparação Direta de Custo',
    objective: 'identify_cost',
    description: 'Comparação de custos com referências de escopo e especificações compatíveis.',
    modelIds: ['comparacao_direta_referencias_custo'],
    treatmentIds: ['comparacao_referencias_custo'],
    evidenceChecklist: ['referências e fontes', 'escopo e especificações', 'localidade e data-base', 'quantidades', 'ajustes rastreáveis'],
    hasApprovedApplicabilityRules: false,
  },
  {
    id: 'quantificacao_custo',
    label: 'Método da Quantificação de Custo',
    objective: 'identify_cost',
    description: 'Quantificação por serviços, quantidades, composições e custos unitários documentados.',
    modelIds: ['quantificacao_custo_composicoes'],
    treatmentIds: ['quantificacao_composicoes'],
    evidenceChecklist: ['levantamento de serviços', 'quantidades', 'composições e insumos', 'fontes e data-base', 'custos indiretos e BDI quando cabíveis'],
    hasApprovedApplicabilityRules: false,
  },
] as const satisfies readonly MethodologyDefinition[];

export const METHODOLOGY_MODELS: readonly MethodologyModelDefinition[] = [
  { id: 'comparativo_direto_dados_mercado', label: 'Dados de mercado comparáveis', methodId: 'comparativo_direto', description: 'Estrutura de análise de observações de mercado individualizadas.' },
  { id: 'involutivo_residual', label: 'Modelo residual de aproveitamento', methodId: 'involutivo', description: 'Estrutura de receitas, custos, prazos e riscos de cenário hipotético.' },
  { id: 'evolutivo_composicional', label: 'Modelo composicional terreno + benfeitorias', methodId: 'evolutivo', description: 'Composição rastreável dos componentes avaliados.' },
  { id: 'capitalizacao_renda_direta', label: 'Capitalização direta da renda', methodId: 'capitalizacao_renda', description: 'Estrutura de renda líquida e taxa fundamentada.' },
  { id: 'comparacao_direta_referencias_custo', label: 'Comparação de referências de custo', methodId: 'comparacao_direta_custo', description: 'Comparação de custos com escopo e data-base compatíveis.' },
  { id: 'quantificacao_custo_composicoes', label: 'Quantificação por composições', methodId: 'quantificacao_custo', description: 'Quantidades, serviços, composições e custos unitários.' },
];

export const METHODOLOGY_TREATMENTS: readonly MethodologyTreatmentDefinition[] = [
  { id: 'tratamento_por_fatores', label: 'Tratamento por fatores', category: 'data_treatment', description: 'Tratamento de dados comparáveis por fatores justificados.' },
  { id: 'inferencia_estatistica', label: 'Inferência estatística', category: 'data_treatment', description: 'Tratamento estatístico dos dados; regressão/OLS permanece técnica ou implementação interna, não método avaliatório.' },
  { id: 'residual_estatico', label: 'Tratamento residual estático', category: 'residual_treatment', description: 'Tratamento residual em estrutura estática, com premissas documentadas.' },
  { id: 'residual_descontado', label: 'Tratamento residual descontado', category: 'residual_treatment', description: 'Tratamento residual com consideração temporal explicitada.' },
  { id: 'depreciation_explicit', label: 'Depreciação explicitamente fundamentada', category: 'depreciation', description: 'Taxa/critério informados e justificados pelo profissional com fonte rastreável; não aplica tabelas automáticas.' },
  { id: 'capitalizacao_direta', label: 'Capitalização direta', category: 'income_treatment', description: 'Tratamento de renda líquida e taxa.' },
  { id: 'comparacao_referencias_custo', label: 'Comparação de referências de custo', category: 'cost_treatment', description: 'Tratamento de referências de custo comparáveis.' },
  { id: 'quantificacao_composicoes', label: 'Quantificação por composições', category: 'cost_treatment', description: 'Tratamento de serviços, quantitativos e composições.' },
];

export const AUXILIARY_TECHNIQUES: readonly AuxiliaryTechniqueDefinition[] = [
  { id: 'regressao_linear_ols', label: 'Regressão linear / OLS', purpose: 'statistical_support', description: 'Implementação estatística subordinada ao tratamento por inferência; não é método avaliatório autônomo.' },
  { id: 'fluxo_caixa_descontado', label: 'Fluxo de Caixa Descontado (FCD)', purpose: 'economic_feasibility', description: 'Técnica de análise econômica; não constitui método avaliatório independente nem substitui a classificação do método.' },
  { id: 'valor_presente_liquido', label: 'Valor Presente Líquido (VPL)', purpose: 'economic_feasibility', description: 'Indicador auxiliar de análise econômica.' },
  { id: 'taxa_interna_retorno', label: 'Taxa Interna de Retorno (TIR)', purpose: 'economic_feasibility', description: 'Indicador auxiliar de análise econômica.' },
  { id: 'payback', label: 'Payback', purpose: 'economic_feasibility', description: 'Indicador auxiliar de análise econômica.' },
];

export const COST_METHOD_IDS: readonly MethodologyId[] = ['comparacao_direta_custo', 'quantificacao_custo'];

export interface MethodologyContext {
  purpose?: string | null;
  objective?: TechnicalObjective | null;
  valueConcept?: string | null;
  propertyClass?: string | null;
  typology?: string | null;
  urbanRuralContext?: 'urban' | 'rural' | 'mixed' | null;
  component?: string | null;
  scope?: string | null;
  referenceDate?: string | null;
  location?: string | null;
  constraints?: string[] | null;
  conflictingContextFields?: ContextField[];
}

export interface MethodologyEvidenceItem {
  key: string;
  status: EvidenceStatus;
  quality?: 'verified' | 'declared' | 'unverified' | 'conflicting';
  coverage?: 'complete' | 'partial' | 'unknown';
  dataNature?: EvidenceDataNature;
  sourceIds?: string[];
  note?: string;
  observedAt?: string;
}

export interface MethodApplicabilityMatrix {
  methodId: MethodologyId;
  requiredContext: readonly ContextField[];
  preconditions: readonly string[];
  requiredEvidence: readonly string[];
  conditionalEvidence: readonly string[];
  variablesToValidate: readonly string[];
  assumptionsToDocument: readonly string[];
  exclusions: readonly string[];
  dependencies: readonly string[];
  risksToReview: readonly string[];
  interpretationNotes: readonly string[];
  normativeApprovalRequired: true;
}

export const METHOD_APPLICABILITY_MATRIX: Readonly<Record<MethodologyId, MethodApplicabilityMatrix>> = {
  comparativo_direto: {
    methodId: 'comparativo_direto',
    preconditions: ['Objetivo do trabalho compatível com identificação de valor.', 'Observações de mercado individualizáveis e com origem rastreável.'],
    variablesToValidate: ['preço e unidade', 'área e atributos físicos', 'localização e data', 'natureza da observação (oferta/transação)', 'variáveis de comparação'],
    assumptionsToDocument: ['comparabilidade das observações', 'representatividade do conjunto de dados', 'confiabilidade e atualidade das fontes'],
    exclusions: ['não converter oferta em transação', 'não aplicar ajuste de oferta a transação concluída', 'não presumir equivalência urbano/rural'],
    dependencies: ['pesquisa de mercado do trabalho', 'metadados e proveniência das observações na Biblioteca'],
    requiredContext: ['purpose', 'objective', 'valueConcept', 'propertyClass', 'typology', 'urbanRuralContext', 'component', 'scope', 'referenceDate'],
    requiredEvidence: ['market_observations', 'data_nature_classification', 'comparability_analysis', 'price_and_unit_basis'],
    conditionalEvidence: ['statistical_model_diagnostics', 'factor_adjustment_justification'],
    risksToReview: ['amostra enviesada ou insuficiente', 'duplicidade de observações', 'extrapolação sem suporte', 'mistura não explicada de ofertas e transações'],
    interpretationNotes: ['Preservar a natureza de cada observação (oferta ou transação).', 'Não aplicar ajuste de oferta a transação concluída.', 'Não introduzir limites amostrais ou estatísticos sem fonte aprovada.'],
    normativeApprovalRequired: true,
  },
  involutivo: {
    methodId: 'involutivo',
    preconditions: ['Objetivo do trabalho compatível com identificação de valor.', 'Cenário hipotético de aproveitamento passível de demonstração no caso concreto.'],
    variablesToValidate: ['restrições legais e físicas', 'produto imobiliário hipotético', 'receitas', 'custos', 'absorção e prazo', 'riscos e taxas'],
    assumptionsToDocument: ['premissas de aproveitamento', 'cenário de comercialização', 'premissas temporais e econômicas'],
    exclusions: ['não presumir potencial construtivo ou uso permitido', 'não usar premissa sem fonte como fato', 'não confundir indicadores econômicos auxiliares com método'],
    dependencies: ['documentação e condicionantes do imóvel', 'dados de mercado', 'fontes de custos e premissas econômicas'],
    requiredContext: ['purpose', 'objective', 'valueConcept', 'propertyClass', 'typology', 'urbanRuralContext', 'component', 'scope', 'referenceDate', 'constraints'],
    requiredEvidence: ['land_constraints', 'feasible_use_scenario', 'market_absorption', 'revenue_cost_assumptions', 'timeline_risk_rate_basis'],
    conditionalEvidence: ['sensitivity_analysis', 'scenario_alternatives'],
    risksToReview: ['cenário não demonstrado', 'premissas especulativas', 'ausência de suporte de mercado', 'custos, prazos ou taxas sem fundamentação'],
    interpretationNotes: ['Documentar restrições físicas, legais e de uso.', 'Não confundir FCD/VPL/TIR/payback com método avaliatório independente.', 'Premissas não comprovadas permanecem explicitamente incertas.'],
    normativeApprovalRequired: true,
  },
  evolutivo: {
    methodId: 'evolutivo',
    preconditions: ['Objetivo do trabalho compatível com identificação de valor.', 'Componentes terreno e benfeitorias identificáveis e tratáveis separadamente.'],
    variablesToValidate: ['base do valor do terreno', 'inventário e quantificação das benfeitorias', 'fontes e data-base dos custos', 'idade e conservação', 'depreciação'],
    assumptionsToDocument: ['critério de separação dos componentes', 'premissas de custo', 'fundamentação de depreciação e fatores condicionais'],
    exclusions: ['não duplicar componentes', 'não presumir depreciação sem evidência', 'não aplicar fator de comercialização sem justificativa'],
    dependencies: ['base metodológica para valor do terreno', 'levantamento das benfeitorias', 'fontes documentadas de custos e conservação'],
    requiredContext: ['purpose', 'objective', 'valueConcept', 'propertyClass', 'typology', 'urbanRuralContext', 'component', 'scope', 'referenceDate'],
    requiredEvidence: ['land_value_basis', 'improvements_inventory', 'cost_sources_and_base_date', 'depreciation_evidence'],
    conditionalEvidence: ['commercialization_factor_basis'],
    risksToReview: ['dupla contagem de componentes', 'custo sem fonte ou data-base', 'depreciação sem evidência', 'fator de comercialização arbitrário'],
    interpretationNotes: ['Tratar terreno e benfeitorias separadamente.', 'Fator de comercialização é condicional e exige justificativa própria.', 'Não presumir método de depreciação ou parâmetros sem fonte.'],
    normativeApprovalRequired: true,
  },
  capitalizacao_renda: {
    methodId: 'capitalizacao_renda',
    preconditions: ['Objetivo do trabalho compatível com identificação de valor.', 'Existência de base de renda que possa ser examinada quanto à sustentabilidade.'],
    variablesToValidate: ['receitas', 'vacância e inadimplência', 'despesas operacionais', 'renda líquida', 'taxas e riscos', 'horizonte e valor residual quando pertinentes'],
    assumptionsToDocument: ['sustentabilidade da renda', 'tratamento de despesas e perdas', 'premissas de projeção e taxa'],
    exclusions: ['não tratar renda bruta como líquida', 'não aceitar taxa arbitrária', 'não presumir horizonte ou valor residual'],
    dependencies: ['contratos e histórico de renda', 'fontes de despesas', 'dados de risco e taxa com escopo declarado'],
    requiredContext: ['purpose', 'objective', 'valueConcept', 'propertyClass', 'typology', 'urbanRuralContext', 'component', 'scope', 'referenceDate'],
    requiredEvidence: ['sustainable_income', 'operating_expenses', 'vacancy_and_default_basis', 'rate_and_risk_basis'],
    conditionalEvidence: ['projection_horizon', 'residual_value_basis'],
    risksToReview: ['receita não recorrente', 'renda bruta tratada como líquida', 'despesas omitidas', 'taxa arbitrária', 'dupla contagem'],
    interpretationNotes: ['Separar receita, despesas e renda líquida.', 'Taxas e projeções devem ter fonte e premissas explícitas.', 'Não presumir horizonte ou taxa padrão.'],
    normativeApprovalRequired: true,
  },
  comparacao_direta_custo: {
    methodId: 'comparacao_direta_custo',
    preconditions: ['Objetivo do trabalho compatível com identificação de custo.', 'Referências de custo com escopo passível de comparação.'],
    variablesToValidate: ['escopo e especificações', 'localidade', 'data-base', 'quantidades', 'unidades e ajustes'],
    assumptionsToDocument: ['equivalência do escopo', 'pertinência de ajustes', 'atualidade das referências'],
    exclusions: ['não confundir custo com preço de mercado', 'não comparar escopos incompatíveis', 'não presumir índice de atualização'],
    dependencies: ['referências de custo rastreáveis', 'documentação do escopo e das especificações'],
    requiredContext: ['purpose', 'objective', 'propertyClass', 'typology', 'urbanRuralContext', 'component', 'scope', 'referenceDate'],
    requiredEvidence: ['cost_references', 'scope_and_specifications', 'cost_base_date', 'quantity_basis'],
    conditionalEvidence: ['adjustment_justification'],
    risksToReview: ['escopos não equivalentes', 'fonte desatualizada', 'ajustes sem evidência', 'mistura de custo com preço de mercado'],
    interpretationNotes: ['Distinguir custo de preço de mercado.', 'Comparar escopos e especificações documentados.', 'Não presumir índices de atualização.'],
    normativeApprovalRequired: true,
  },
  quantificacao_custo: {
    methodId: 'quantificacao_custo',
    preconditions: ['Objetivo do trabalho compatível com identificação de custo.', 'Serviços e componentes passíveis de levantamento e quantificação.'],
    variablesToValidate: ['serviços', 'quantidades medidas', 'unidades', 'composições e insumos', 'fontes e data-base', 'custos indiretos quando pertinentes'],
    assumptionsToDocument: ['critérios de medição', 'composições selecionadas', 'itens indiretos e depreciação quando aplicáveis'],
    exclusions: ['não preencher quantitativos ausentes por estimativa oculta', 'não duplicar serviços', 'não aplicar BDI/encargos sem justificativa'],
    dependencies: ['levantamento técnico', 'composições e fontes de custo', 'documentos e evidências de medição'],
    requiredContext: ['purpose', 'objective', 'propertyClass', 'typology', 'urbanRuralContext', 'component', 'scope', 'referenceDate'],
    requiredEvidence: ['services_inventory', 'measured_quantities', 'cost_compositions', 'cost_sources_and_base_date'],
    conditionalEvidence: ['indirect_costs_and_bdi_basis', 'depreciation_basis'],
    risksToReview: ['quantitativos incompletos', 'composição incompatível', 'itens omitidos ou duplicados', 'encargos/BDI sem justificativa'],
    interpretationNotes: ['Registrar fonte, composição e data-base.', 'Custos indiretos, BDI e depreciação dependem da pertinência e justificativa no caso.'],
    normativeApprovalRequired: true,
  },
};

export type SourceAuthority =
  | 'primary_normative'
  | 'primary_legal'
  | 'official_institutional'
  | 'technical_literature'
  | 'case_study';
export type SourceVerificationStatus = 'verified' | 'unverified' | 'superseded' | 'conflicting';
export type SourceLicenseStatus = 'cleared' | 'restricted' | 'pending' | 'unknown';
export type MethodologySourceComposition = 'none' | 'technical_only' | 'legal_only' | 'combined';

export interface CatalogSourceReference {
  sourceId: string;
  title: string;
  publisher: string;
  authority: SourceAuthority;
  edition?: string;
  clauseOrItem?: string;
  page?: string;
  scope: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  publishedAt?: string;
  verificationStatus: SourceVerificationStatus;
  licenseStatus: SourceLicenseStatus;
  documentId?: string;
  excerptId?: string;
  verifiedAt?: string;
}

export interface CriterionRule {
  kind: 'context_equals' | 'evidence_status';
  field?: ContextField;
  expectedValue?: string;
  evidenceKey?: string;
  expectedEvidenceStatus?: EvidenceStatus;
  onFailure: 'blocked' | 'not_applicable' | 'insufficient_evidence' | 'eligible_with_conditions';
}

export interface ApplicabilityCriterion {
  criterionId: string;
  version: string;
  methodId: MethodologyId;
  label: string;
  statement: string;
  kind: 'normative' | 'legal_regulatory' | 'institutional' | 'technical' | 'operational';
  severity: 'hard_blocker' | 'requirement' | 'condition' | 'preference';
  lifecycle: CriterionLifecycle;
  rule: CriterionRule;
  sources: readonly CatalogSourceReference[];
  conflictGroup?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export type CriterionEvaluationStatus =
  | 'satisfied'
  | 'not_satisfied'
  | 'unknown'
  | 'conflict'
  | 'not_applicable'
  | 'pending_source';

export interface CriterionEvaluation {
  criterionId: string;
  status: CriterionEvaluationStatus;
  severity: ApplicabilityCriterion['severity'];
  reason: string;
  sourceIds: string[];
  onFailure: CriterionRule['onFailure'];
}

export interface MethodologyCandidate {
  methodId: MethodologyId;
  objective: TechnicalObjective;
  catalogVersion: typeof METHODOLOGY_CATALOG_VERSION;
  decisionStatus: CatalogDecisionStatus;
  missingContext: ContextField[];
  missingEvidence: string[];
  unknownEvidence: string[];
  unverifiedEvidence: string[];
  conflictingEvidence: string[];
  pendingEvidence: string[];
  criteriaEvaluations: CriterionEvaluation[];
  conflicts: string[];
  reasons: string[];
  risksToReview: readonly string[];
  evidenceChecklist: readonly string[];
  contextFingerprint: string;
  sourceComposition: MethodologySourceComposition;
}

export interface MethodologyCatalogEvaluation {
  catalogVersion: typeof METHODOLOGY_CATALOG_VERSION;
  contextFingerprint: string;
  candidates: MethodologyCandidate[];
}

export interface RequiredPrimarySourceTarget {
  sourceId: string;
  title: string;
  authority: 'primary_normative';
  status: 'not_loaded' | 'license_pending' | 'under_review' | 'verified';
  note: string;
}

/** Inventário de fontes a localizar/licenciar; não representa cópias disponíveis nem critérios aprovados. */
export const REQUIRED_PRIMARY_SOURCE_TARGETS: readonly RequiredPrimarySourceTarget[] = [
  { sourceId: 'abnt-nbr-14653-1', title: 'ABNT NBR 14653-1 — Avaliação de bens: procedimentos gerais', authority: 'primary_normative', status: 'not_loaded', note: 'Localizar edição vigente, confirmar licença e mapear itens aplicáveis.' },
  { sourceId: 'abnt-nbr-14653-2', title: 'ABNT NBR 14653-2 — Imóveis urbanos', authority: 'primary_normative', status: 'not_loaded', note: 'Localizar edição vigente, confirmar licença e mapear itens aplicáveis.' },
  { sourceId: 'abnt-nbr-14653-3', title: 'ABNT NBR 14653-3 — Imóveis rurais', authority: 'primary_normative', status: 'not_loaded', note: 'Localizar edição vigente, confirmar licença e mapear itens aplicáveis.' },
  { sourceId: 'abnt-nbr-14653-4', title: 'ABNT NBR 14653-4 — Empreendimentos', authority: 'primary_normative', status: 'not_loaded', note: 'Incluir somente quando a natureza do bem e a finalidade envolverem avaliação de empreendimentos.' },
  { sourceId: 'abnt-nbr-14653-5', title: 'ABNT NBR 14653-5 — Máquinas, equipamentos, instalações e bens industriais', authority: 'primary_normative', status: 'not_loaded', note: 'Incluir somente quando o objeto envolver máquinas, equipamentos, instalações ou bens industriais.' },
  { sourceId: 'abnt-nbr-14653-6', title: 'ABNT NBR 14653-6 — Recursos naturais e ambientais', authority: 'primary_normative', status: 'not_loaded', note: 'Incluir somente quando o objeto envolver recursos naturais ou ambientais.' },
  { sourceId: 'abnt-nbr-14653-7', title: 'ABNT NBR 14653-7 — Patrimônios históricos e artísticos', authority: 'primary_normative', status: 'not_loaded', note: 'Incluir somente quando o objeto envolver patrimônio histórico ou artístico.' },
  { sourceId: 'abnt-nbr-13752-2024', title: 'ABNT NBR 13752:2024 — Perícias de engenharia na construção civil', authority: 'primary_normative', status: 'not_loaded', note: 'Aplicar quando o escopo for perícia de engenharia na construção civil; confirmar texto licenciado e itens pertinentes.' },
];

export interface CriterionApprovalValidation {
  canApprove: boolean;
  reasons: string[];
}

export const CRITERION_LIFECYCLE_TRANSITIONS: Readonly<Record<CriterionLifecycle, readonly CriterionLifecycle[]>> = {
  draft: ['needs_source_validation', 'deprecated'],
  needs_source_validation: ['reviewed', 'deprecated'],
  reviewed: ['needs_source_validation', 'approved', 'deprecated'],
  approved: ['deprecated'],
  deprecated: [],
};

export function validateCriterionForApproval(criterion: ApplicabilityCriterion): CriterionApprovalValidation {
  const reasons: string[] = [];
  if (!criterion.criterionId.trim() || !criterion.version.trim()) reasons.push('Critério sem identificador ou versão.');
  if (!criterion.statement.trim() || !criterion.rule) reasons.push('Enunciado ou regra verificável ausente.');
  if (!criterion.reviewedBy?.trim()) reasons.push('Responsável pela revisão técnica não identificado.');
  if (!criterion.reviewedAt?.trim()) reasons.push('Data da revisão técnica ausente.');
  if (criterion.sources.length === 0) reasons.push('Critério sem fonte vinculada.');
  for (const source of criterion.sources) {
    if (!source.sourceId.trim() || !source.title.trim() || !source.publisher.trim()) reasons.push('Fonte sem identificador, título ou emissor.');
    if (!['verified', 'superseded'].includes(source.verificationStatus)) reasons.push(`Fonte ${source.sourceId}: verificação não concluída.`);
    if (source.verificationStatus === 'superseded' && !source.effectiveTo?.trim()) reasons.push(`Fonte ${source.sourceId}: fonte superada sem data final de vigência.`);
    if (source.licenseStatus !== 'cleared') reasons.push(`Fonte ${source.sourceId}: licença/condição de uso não liberada.`);
    if (!source.scope.trim()) reasons.push(`Fonte ${source.sourceId}: escopo não declarado.`);
    if (!source.documentId?.trim()) reasons.push(`Fonte ${source.sourceId}: documento de origem da Biblioteca não vinculado.`);
    if (!source.excerptId?.trim()) reasons.push(`Fonte ${source.sourceId}: trecho/página de origem da Biblioteca não vinculado.`);
    if (criterion.kind === 'normative') {
      if (source.authority !== 'primary_normative') reasons.push(`Fonte ${source.sourceId}: critério normativo exige fonte primária normativa.`);
      if (!source.edition?.trim()) reasons.push(`Fonte ${source.sourceId}: edição não identificada.`);
      if (!source.clauseOrItem?.trim()) reasons.push(`Fonte ${source.sourceId}: item/cláusula não localizado.`);
      if (!source.page?.trim()) reasons.push(`Fonte ${source.sourceId}: página não localizada.`);
      if (!source.verifiedAt?.trim()) reasons.push(`Fonte ${source.sourceId}: data da verificação ausente.`);
    }
    if (criterion.kind === 'legal_regulatory') {
      if (source.authority !== 'primary_legal') reasons.push(`Fonte ${source.sourceId}: critério jurídico-regulatório exige fonte jurídica primária.`);
      if (!source.clauseOrItem?.trim()) reasons.push(`Fonte ${source.sourceId}: artigo, dispositivo ou item jurídico não identificado.`);
      if (!source.effectiveFrom?.trim() && !source.publishedAt?.trim()) reasons.push(`Fonte ${source.sourceId}: início de vigência ou data de publicação não identificados.`);
      if (!source.verifiedAt?.trim()) reasons.push(`Fonte ${source.sourceId}: data da verificação jurídica ausente.`);
    }
  }
  if (criterion.lifecycle === 'deprecated') reasons.push('Critério obsoleto não pode ser aprovado.');
  return { canApprove: reasons.length === 0, reasons };
}

export function validateCriterionLifecycleTransition(
  criterion: ApplicabilityCriterion,
  nextLifecycle: CriterionLifecycle,
): { canTransition: boolean; reasons: string[] } {
  const allowed = CRITERION_LIFECYCLE_TRANSITIONS[criterion.lifecycle].includes(nextLifecycle);
  const reasons = allowed ? [] : [`Transição não permitida: ${criterion.lifecycle} → ${nextLifecycle}.`];
  if (allowed && nextLifecycle === 'approved') {
    reasons.push(...validateCriterionForApproval({ ...criterion, lifecycle: 'approved' }).reasons);
  }
  return { canTransition: allowed && reasons.length === 0, reasons };
}

export function isCriterionSourceApproved(criterion: ApplicabilityCriterion): boolean {
  return criterion.lifecycle === 'approved' && validateCriterionForApproval(criterion).canApprove;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record).sort().reduce<Record<string, unknown>>((result, key) => {
      const item = record[key];
      if (item !== undefined) result[key] = canonicalize(item);
      return result;
    }, {});
  }
  return value;
}

function stableSerialize(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

/** Fingerprint canônico de uma avaliação individual, compartilhado pelo motor e pela decisão profissional. */
export function createMethodologyCandidateFingerprint(
  methodId: MethodologyId,
  context: MethodologyContext,
  evidence: readonly MethodologyEvidenceItem[],
  criteria: readonly ApplicabilityCriterion[],
): string {
  const sortedEvidence = evidence.slice().sort((a, b) =>
    a.key.localeCompare(b.key) || a.status.localeCompare(b.status),
  );
  const sortedCriteria = criteria.slice().sort((a, b) =>
    a.criterionId.localeCompare(b.criterionId) ||
    a.version.localeCompare(b.version) ||
    stableSerialize(a).localeCompare(stableSerialize(b)),
  );
  return createMethodologyFingerprint({
    catalogVersion: METHODOLOGY_CATALOG_VERSION,
    methodId,
    context,
    evidence: sortedEvidence,
    criteria: sortedCriteria,
  });
}

/** FNV-1a 64-bit determinístico para identificação de snapshot; não é assinatura criptográfica. */
export function createMethodologyFingerprint(value: unknown): string {
  const input = stableSerialize(value);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= BigInt(input.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * prime);
  }
  return `fnv1a64:${hash.toString(16).padStart(16, '0')}`;
}

function getContextValue(context: MethodologyContext, field: ContextField): unknown {
  return context[field];
}

function hasText(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function isSourceEffectiveOnDate(source: CatalogSourceReference, referenceDate?: string | null): boolean {
  const startsAt = source.effectiveFrom ?? source.publishedAt;
  if (!startsAt && !source.effectiveTo) return true;
  if (!referenceDate) return false;
  const referenceTimestamp = Date.parse(referenceDate);
  const effectiveFrom = startsAt ? Date.parse(startsAt) : Number.NEGATIVE_INFINITY;
  const effectiveTo = source.effectiveTo ? Date.parse(source.effectiveTo) : Number.POSITIVE_INFINITY;
  const validFrom = !startsAt || Number.isFinite(effectiveFrom);
  const validTo = !source.effectiveTo || Number.isFinite(effectiveTo);
  return Number.isFinite(referenceTimestamp) && validFrom && validTo
    && effectiveFrom <= referenceTimestamp && effectiveTo >= referenceTimestamp;
}

function evaluateCriterionRule(
  criterion: ApplicabilityCriterion,
  context: MethodologyContext,
  evidence: readonly MethodologyEvidenceItem[],
): CriterionEvaluation {
  const sourceIds = criterion.sources.map((source) => source.sourceId).sort();
  const sourceApproval = isCriterionSourceApproved(criterion);
  if (criterion.lifecycle !== 'approved' || !sourceApproval) {
    return {
      criterionId: criterion.criterionId,
      status: 'pending_source',
      severity: criterion.severity,
      reason: 'Critério não está aprovado com fonte verificada, escopo explícito e licença liberada.',
      sourceIds,
      onFailure: criterion.rule.onFailure,
    };
  }
  const ineffectiveSources = criterion.sources.filter((source) => !isSourceEffectiveOnDate(source, context.referenceDate));
  if (ineffectiveSources.length) {
    return {
      criterionId: criterion.criterionId,
      status: 'pending_source',
      severity: criterion.severity,
      reason: `Fonte(s) fora da vigência aplicável à data-base: ${ineffectiveSources.map((source) => source.sourceId).sort().join(', ')}.`,
      sourceIds,
      onFailure: criterion.rule.onFailure,
    };
  }

  if (criterion.rule.kind === 'context_equals') {
    const field = criterion.rule.field;
    if (!field) {
      return { criterionId: criterion.criterionId, status: 'unknown', severity: criterion.severity, reason: 'Regra sem campo de contexto.', sourceIds, onFailure: criterion.rule.onFailure };
    }
    if (context.conflictingContextFields?.includes(field)) {
      return { criterionId: criterion.criterionId, status: 'conflict', severity: criterion.severity, reason: `Campo ${field} possui valores conflitantes.`, sourceIds, onFailure: criterion.rule.onFailure };
    }
    const actual = getContextValue(context, field);
    if (actual === null || actual === undefined || (typeof actual === 'string' && !actual.trim())) {
      return { criterionId: criterion.criterionId, status: 'unknown', severity: criterion.severity, reason: `Campo ${field} ausente ou desconhecido.`, sourceIds, onFailure: criterion.rule.onFailure };
    }
    const matches = String(actual) === criterion.rule.expectedValue;
    return {
      criterionId: criterion.criterionId,
      status: matches ? 'satisfied' : 'not_satisfied',
      severity: criterion.severity,
      reason: matches ? `Campo ${field} atende ao critério.` : `Campo ${field} diverge do valor exigido pelo critério.`,
      sourceIds,
      onFailure: criterion.rule.onFailure,
    };
  }

  const item = evidence.find((entry) => entry.key === criterion.rule.evidenceKey);
  if (!item) {
    return { criterionId: criterion.criterionId, status: 'unknown', severity: criterion.severity, reason: `Evidência ${criterion.rule.evidenceKey ?? '(não definida)'} não informada.`, sourceIds, onFailure: criterion.rule.onFailure };
  }
  if (item.status === 'conflicting') {
    return { criterionId: criterion.criterionId, status: 'conflict', severity: criterion.severity, reason: `Evidência ${item.key} possui informações conflitantes.`, sourceIds, onFailure: criterion.rule.onFailure };
  }
  if (item.status === 'unknown' || item.status === 'missing' || item.quality !== 'verified' || item.coverage === 'partial' || item.coverage === 'unknown' || !item.sourceIds?.length) {
    return { criterionId: criterion.criterionId, status: 'unknown', severity: criterion.severity, reason: `Evidência ${item.key} está ausente, parcial ou sem proveniência verificada na Biblioteca.`, sourceIds, onFailure: criterion.rule.onFailure };
  }
  if (item.status === 'not_applicable') {
    return { criterionId: criterion.criterionId, status: 'not_applicable', severity: criterion.severity, reason: `Evidência ${item.key} foi declarada não aplicável.`, sourceIds, onFailure: criterion.rule.onFailure };
  }
  const matches = item.status === criterion.rule.expectedEvidenceStatus;
  return {
    criterionId: criterion.criterionId,
    status: matches ? 'satisfied' : 'not_satisfied',
    severity: criterion.severity,
    reason: matches ? `Evidência ${item.key} atende ao critério.` : `Evidência ${item.key} não atende ao estado requerido.`,
    sourceIds,
    onFailure: criterion.rule.onFailure,
  };
}

function detectCriterionConflicts(evaluations: readonly CriterionEvaluation[], criteria: readonly ApplicabilityCriterion[]): string[] {
  const conflicts = new Set<string>();
  for (const evaluation of evaluations) {
    if (evaluation.status === 'conflict') conflicts.add(`Conflito de evidência/contexto no critério ${evaluation.criterionId}.`);
  }
  const groups = new Map<string, CriterionEvaluation[]>();
  for (const evaluation of evaluations) {
    const criterion = criteria.find((entry) => entry.criterionId === evaluation.criterionId);
    if (!criterion?.conflictGroup) continue;
    const group = groups.get(criterion.conflictGroup) ?? [];
    group.push(evaluation);
    groups.set(criterion.conflictGroup, group);
  }
  for (const [groupName, group] of groups) {
    const hasSatisfied = group.some((item) => item.status === 'satisfied');
    const hasRejected = group.some((item) => item.status === 'not_satisfied');
    if (hasSatisfied && hasRejected) conflicts.add(`Critérios aprovados conflitantes no grupo ${groupName}.`);
  }
  return [...conflicts].sort();
}

export function evaluateMethodologyCandidate(
  methodId: MethodologyId,
  context: MethodologyContext,
  evidence: readonly MethodologyEvidenceItem[] = [],
  criteria: readonly ApplicabilityCriterion[] = [],
): MethodologyCandidate {
  const method = METHODOLOGY_CATALOG.find((entry) => entry.id === methodId);
  if (!method) throw new Error(`Método não cadastrado no catálogo: ${methodId}`);

  const matrix = METHOD_APPLICABILITY_MATRIX[methodId];
  const missingContext = matrix.requiredContext.filter((field) => {
    const value = getContextValue(context, field);
    return field === 'constraints'
      ? !Array.isArray(value) || value.length === 0
      : !hasText(value);
  });
  const sortedEvidence = evidence.slice().sort((a, b) => a.key.localeCompare(b.key) || a.status.localeCompare(b.status));
  const evidenceByKey = new Map(sortedEvidence.map((item) => [item.key, item]));
  const duplicateEvidenceKeys = [...new Set(sortedEvidence
    .filter((item, index) => index > 0 && item.key === sortedEvidence[index - 1].key)
    .map((item) => item.key))];
  const missingEvidence = matrix.requiredEvidence.filter((key) => !evidenceByKey.has(key) || evidenceByKey.get(key)?.status === 'missing');
  const unverifiedEvidence = matrix.requiredEvidence.filter((key) => {
    const item = evidenceByKey.get(key);
    return Boolean(item && item.status === 'present' && (
      item.quality !== 'verified' || item.coverage === 'partial' || item.coverage === 'unknown' || !item.sourceIds?.length
    ));
  });
  const unknownEvidence = matrix.requiredEvidence.filter((key) =>
    evidenceByKey.get(key)?.status === 'unknown' || unverifiedEvidence.includes(key),
  );
  const conflictingEvidence = [...new Set([
    ...matrix.requiredEvidence.filter((key) => evidenceByKey.get(key)?.status === 'conflicting'),
    ...duplicateEvidenceKeys,
  ])].sort();
  const notApplicableEvidence = matrix.requiredEvidence.filter((key) => evidenceByKey.get(key)?.status === 'not_applicable');
  const applicableCriteria = criteria.filter((criterion) => criterion.methodId === methodId);
  const sortedCriteria = applicableCriteria.slice().sort((a, b) =>
    a.criterionId.localeCompare(b.criterionId) ||
    a.version.localeCompare(b.version) ||
    stableSerialize(a).localeCompare(stableSerialize(b)),
  );
  const criteriaEvaluations = sortedCriteria.map((criterion) => evaluateCriterionRule(criterion, context, sortedEvidence));
  const duplicateCriterionIds = [...new Set(sortedCriteria
    .filter((criterion, index) => index > 0 && criterion.criterionId === sortedCriteria[index - 1].criterionId)
    .map((criterion) => criterion.criterionId))];
  const conflicts = [...new Set([
    ...detectCriterionConflicts(criteriaEvaluations, sortedCriteria),
    ...duplicateCriterionIds.map((criterionId) => `Identificador de critério duplicado: ${criterionId}.`),
  ])].sort();
  const pendingEvidence = criteriaEvaluations
    .filter((item) => item.status === 'pending_source')
    .map((item) => `Critério ${item.criterionId}: fonte/estado de aprovação pendente.`);
  const hasApprovedPrimaryNormativeCriterion = applicableCriteria.some((criterion) =>
    criterion.kind === 'normative' &&
    isCriterionSourceApproved(criterion) &&
    criterion.sources.some((source) => source.authority === 'primary_normative'),
  );
  const approvedCriteria = sortedCriteria.filter((criterion, index) =>
    isCriterionSourceApproved(criterion) && criteriaEvaluations[index]?.status !== 'pending_source',
  );
  const hasTechnicalBasis = approvedCriteria.some((criterion) =>
    ['normative', 'technical', 'institutional'].includes(criterion.kind),
  );
  const hasLegalBasis = approvedCriteria.some((criterion) => criterion.kind === 'legal_regulatory');
  const sourceComposition: MethodologySourceComposition = hasTechnicalBasis && hasLegalBasis
    ? 'combined'
    : hasTechnicalBasis
      ? 'technical_only'
      : hasLegalBasis
        ? 'legal_only'
        : 'none';

  const reasons: string[] = [];
  if (context.objective && context.objective !== method.objective) {
    reasons.push(`Objetivo ${context.objective} incompatível com o objetivo cadastrado para ${method.id}.`);
  }
  if (missingContext.length) reasons.push(`Contexto incompleto: ${missingContext.join(', ')}.`);
  if (missingEvidence.length) reasons.push(`Evidências obrigatórias ausentes: ${missingEvidence.join(', ')}.`);
  if (unknownEvidence.length) reasons.push(`Evidências obrigatórias não verificadas: ${unknownEvidence.join(', ')}.`);
  if (unverifiedEvidence.length) reasons.push(`Evidências sem proveniência/qualidade confirmada: ${unverifiedEvidence.join(', ')}.`);
  if (conflictingEvidence.length || conflicts.length) reasons.push('Há evidências ou critérios conflitantes; a avaliação exige resolução documentada.');
  if (notApplicableEvidence.length) reasons.push(`Evidências marcadas como não aplicáveis: ${notApplicableEvidence.join(', ')}; justificar no contexto do trabalho.`);
  if (pendingEvidence.length) reasons.push('Há critérios cadastrados cuja fonte ou aprovação ainda precisa ser validada.');
  if (!hasApprovedPrimaryNormativeCriterion) reasons.push('Fonte normativa técnica primária pendente: o catálogo pode exibir análise exploratória, mas não pode confirmar decisão profissional nem liberar cálculo. A biblioteca jurídica é complementar e não substitui a fundamentação técnica exigida.');

  const failedBlockers = criteriaEvaluations.filter((item) =>
    item.status === 'not_satisfied' && (item.severity === 'hard_blocker' || item.onFailure === 'blocked'),
  );
  const notApplicableCriteria = criteriaEvaluations.filter((item) =>
    item.status === 'not_applicable' || (item.status === 'not_satisfied' && item.onFailure === 'not_applicable'),
  );
  const failedConditions = criteriaEvaluations.filter((item) =>
    item.status === 'not_satisfied' && item.severity !== 'hard_blocker' && item.onFailure === 'eligible_with_conditions',
  );
  const hasUnknownCriteria = criteriaEvaluations.some((item) => item.status === 'unknown' || item.status === 'pending_source');
  const objectiveMismatch = Boolean(context.objective && context.objective !== method.objective);
  const hasIncompleteEvidence = missingEvidence.length > 0 || unknownEvidence.length > 0 || unverifiedEvidence.length > 0 || conflictingEvidence.length > 0 || notApplicableEvidence.length > 0;

  let decisionStatus: CatalogDecisionStatus;
  if (failedBlockers.length > 0) {
    decisionStatus = 'blocked';
  } else if (objectiveMismatch || notApplicableCriteria.length > 0) {
    decisionStatus = 'not_applicable';
  } else if (conflicts.length > 0 || hasUnknownCriteria || missingContext.length > 0 || hasIncompleteEvidence || pendingEvidence.length > 0) {
    decisionStatus = 'insufficient_evidence';
  } else if (criteriaEvaluations.length === 0 || !hasApprovedPrimaryNormativeCriterion) {
    decisionStatus = 'insufficient_evidence';
  } else if (failedConditions.length > 0) {
    decisionStatus = 'eligible_with_conditions';
  } else if (criteriaEvaluations.length > 0 && criteriaEvaluations.every((item) => item.status === 'satisfied')) {
    decisionStatus = 'eligible';
  } else {
    decisionStatus = 'insufficient_evidence';
  }

  const fingerprint = createMethodologyCandidateFingerprint(
    methodId,
    context,
    sortedEvidence,
    sortedCriteria,
  );

  return {
    methodId,
    objective: method.objective,
    catalogVersion: METHODOLOGY_CATALOG_VERSION,
    decisionStatus,
    missingContext,
    missingEvidence,
    unknownEvidence,
    unverifiedEvidence,
    conflictingEvidence,
    pendingEvidence,
    criteriaEvaluations,
    conflicts,
    reasons,
    risksToReview: matrix.risksToReview,
    evidenceChecklist: method.evidenceChecklist,
    contextFingerprint: fingerprint,
    sourceComposition,
  };
}

export function evaluateMethodologyCatalog(
  context: MethodologyContext,
  evidence: readonly MethodologyEvidenceItem[] = [],
  criteria: readonly ApplicabilityCriterion[] = [],
): MethodologyCatalogEvaluation {
  const candidates = METHODOLOGY_CATALOG.map((method) =>
    evaluateMethodologyCandidate(method.id, context, evidence, criteria),
  );
  return {
    catalogVersion: METHODOLOGY_CATALOG_VERSION,
    contextFingerprint: createMethodologyFingerprint({
      catalogVersion: METHODOLOGY_CATALOG_VERSION,
      context,
      evidence: evidence.slice().sort((a, b) => a.key.localeCompare(b.key) || a.status.localeCompare(b.status)),
      criteria: criteria.slice().sort((a, b) => a.criterionId.localeCompare(b.criterionId) || a.version.localeCompare(b.version) || stableSerialize(a).localeCompare(stableSerialize(b))),
    }),
    candidates,
  };
}

/** Economic feasibility is auxiliary analysis, not an independent valuation method. */
export const ECONOMIC_FEASIBILITY_TECHNIQUES = AUXILIARY_TECHNIQUES
  .filter((technique) => technique.purpose === 'economic_feasibility')
  .map((technique) => technique.id);
