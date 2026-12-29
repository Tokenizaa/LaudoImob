import {
  METHOD_APPLICABILITY_MATRIX,
  type ApplicabilityCriterion,
  type MethodologyContext,
  type MethodologyEvidenceItem,
  type TechnicalObjective,
} from './methodologyCatalog';
import type { Property, TechnicalJob } from '../types/domain';

export interface MethodologyContextFormValues {
  purpose: string;
  objective: TechnicalObjective | '';
  valueConcept: string;
  component: string;
  scope: string;
  constraints: string;
}

export interface MethodologySampleEvidenceInput {
  id: string;
  totalPrice: number;
  area: number;
  transactionType?: 'oferta' | 'transacao';
  isDemo?: boolean;
  excluded?: boolean;
}

export function initialMethodologyContextForm(job: TechnicalJob): MethodologyContextFormValues {
  const objectiveText = `${job.objective ?? ''} ${job.purpose ?? ''}`.toLocaleLowerCase('pt-BR');
  const objective: TechnicalObjective | '' = /custo|quantifica|or[cç]amento/.test(objectiveText)
    ? 'identify_cost'
    : job.modality.startsWith('avaliacao')
      ? 'identify_value'
      : '';
  return {
    purpose: job.purpose ?? '',
    objective,
    valueConcept: '',
    component: '',
    scope: '',
    constraints: job.restrictions ?? '',
  };
}

export function buildMethodologyContext(
  job: TechnicalJob,
  property: Property | undefined,
  form: MethodologyContextFormValues,
): MethodologyContext {
  const location = [property?.city, property?.state].filter(Boolean).join('/');
  const constraints = form.constraints
    .split(/[;,\\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return {
    purpose: form.purpose.trim() || null,
    objective: form.objective || null,
    valueConcept: form.valueConcept.trim() || null,
    propertyClass: property?.category ?? null,
    typology: property?.propertyType?.trim() || null,
    urbanRuralContext: property?.category === 'urbano'
      ? 'urban'
      : property?.category === 'rural'
        ? 'rural'
        : null,
    component: form.component.trim() || null,
    scope: form.scope.trim() || null,
    referenceDate: job.referenceDate || null,
    location: location || null,
    constraints,
  };
}

/**
 * Registros de amostras são apenas dados declarados do trabalho.
 * Nunca são elevados automaticamente a evidência verificada ou completa.
 */
export function buildMethodologyEvidence(
  samples: readonly MethodologySampleEvidenceInput[],
): MethodologyEvidenceItem[] {
  const keys = [...new Set(Object.values(METHOD_APPLICABILITY_MATRIX)
    .flatMap((matrix) => matrix.requiredEvidence))].sort();
  const evidence = new Map<string, MethodologyEvidenceItem>(
    keys.map((key) => [key, { key, status: 'missing' }]),
  );
  const validSamples = samples.filter((sample) =>
    sample.isDemo !== true &&
    sample.excluded !== true &&
    Number.isFinite(sample.totalPrice) && sample.totalPrice > 0 &&
    Number.isFinite(sample.area) && sample.area > 0,
  );
  if (validSamples.length > 0) {
    const ids = validSamples.map((sample) => sample.id);
    evidence.set('market_observations', {
      key: 'market_observations',
      status: 'present',
      quality: 'declared',
      coverage: 'partial',
      sourceIds: ids,
      dataNature: validSamples.every((sample) => sample.transactionType === 'transacao')
        ? 'transaction'
        : validSamples.every((sample) => sample.transactionType === 'oferta')
          ? 'offer'
          : 'other',
      note: 'Amostras registradas no trabalho; aguardam revisão de origem, natureza e comparabilidade.',
    });
    evidence.set('data_nature_classification', {
      key: 'data_nature_classification',
      status: validSamples.every((sample) => Boolean(sample.transactionType)) ? 'present' : 'unknown',
      quality: 'declared',
      coverage: 'partial',
      sourceIds: ids,
      note: 'Classificação informada no cadastro das amostras; não equivale a validação documental.',
    });
    evidence.set('price_and_unit_basis', {
      key: 'price_and_unit_basis',
      status: 'present',
      quality: 'declared',
      coverage: 'partial',
      sourceIds: ids,
      note: 'Preço e área registrados; base e consistência ainda exigem conferência.',
    });
  }
  return [...evidence.values()];
}

export function mapMethodologyCriteriaRows(
  rows: readonly Record<string, unknown>[],
): ApplicabilityCriterion[] {
  return rows.flatMap((row) => {
    const criterion = row.criterion;
    if (!criterion || typeof criterion !== 'object' || Array.isArray(criterion)) return [];
    const definition = criterion as Record<string, unknown>;
    const sources = Array.isArray(row.source_references)
      ? row.source_references
      : Array.isArray(definition.sources)
        ? definition.sources
        : [];
    return [{
      ...definition,
      criterionId: String(row.id ?? definition.criterionId ?? ''),
      version: String(row.criterion_version ?? definition.version ?? ''),
      methodId: String(row.method_id ?? definition.methodId ?? ''),
      lifecycle: String(row.lifecycle ?? definition.lifecycle ?? ''),
      severity: String(row.severity ?? definition.severity ?? ''),
      sources,
    } as unknown as ApplicabilityCriterion];
  });
}
