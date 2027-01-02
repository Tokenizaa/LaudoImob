import {
  DOCUMENT_CATEGORY_LABELS,
  METHOD_LABELS,
  type CalculationRecord,
  type Client,
  type InspectionFinding,
  type JobPhoto,
  type MarketSample,
  type Property,
  type PropertyDocument,
  type ReportSectionContent,
  type TechnicalJob,
} from '../types/domain.ts';
import { formatBRL, formatNumber } from '../lib/numberFormat.ts';

const textValue = (value: string | number | undefined | null) =>
  value === undefined || value === null || value === '' ? 'Não informado' : String(value);

const dateValue = (value?: string) => {
  if (!value) return 'Não informada';
  const dateOnly = value.slice(0, 10);
  const parts = dateOnly.split('-');
  return parts.length === 3 ? parts.reverse().join('/') : value;
};

function composeContent(source: string, p: {
  job: TechnicalJob; client?: Client; property?: Property; documents: PropertyDocument[];
  samples: MarketSample[]; calculations: CalculationRecord[]; findings: InspectionFinding[];
  photos: JobPhoto[]; responsibleName?: string; responsibleCouncil?: string;
  artRrtNumber?: string; conclusions?: string;
}): string {
  const calc = [...p.calculations].sort((a, b) => b.versionNumber - a.versionNumber)[0];
  const samples = p.samples.filter((s) => !s.excluded && !s.isDemo && s.totalPrice > 0 && s.area > 0);
  const photos = p.photos.filter((photo) => Boolean(photo.storagePath) && photo.storageBackend !== 'metadata_only');
  switch (source) {
    case 'job_client':
    case 'inspection_meta':
      return [
        `Contratante: ${textValue(p.client?.name)}.`,
        `CPF/CNPJ: ${textValue(p.client?.document)}.`,
        `Objeto: ${p.job.title}. Objetivo: ${textValue(p.job.objective)}. Finalidade: ${textValue(p.job.purpose)}.`,
        `Data de referência: ${dateValue(p.job.referenceDate)}.`,
        `Responsável técnico: ${textValue(p.responsibleName)} — ${textValue(p.responsibleCouncil)}. ART/RRT: ${textValue(p.artRrtNumber || p.job.artRrtNumber)}.`,
        `Constatações registradas: ${p.findings.length}; fotografias com arquivo anexado: ${photos.length}.`,
      ].join(' ');
    case 'property_docs': {
      if (!p.documents.length) return 'Nenhum documento técnico ou registral foi anexado para exame nesta versão. A ausência documental deve ser tratada como limitação e não autoriza presumir matrícula, titularidade ou regularidade urbanística/ambiental.';
      const documentSummaries = p.documents.map((document) => {
        const extraction = document.extraction;
        const header = `${document.name} (${DOCUMENT_CATEGORY_LABELS[document.category]}, conferência documental: ${document.conferenceStatus}, arquivo original: ${document.storagePath ? 'anexado' : 'não anexado'})`;
        if (!extraction || extraction.sourceSha256 !== document.sha256) {
          return header + '. Extração estruturada ausente ou vinculada a outra versão do arquivo; conteúdo não utilizado como fato.';
        }
        if (extraction.reviewStatus !== 'validado') {
          return header + `. Extração ${extraction.status}, revisão ${extraction.reviewStatus}; os campos extraídos não foram utilizados como fatos no laudo.`;
        }
        const verifiedFields = extraction.fieldEvidence
          .filter((field) => field.value !== null && field.value !== undefined && String(field.value).trim())
          .slice(0, 40)
          .map((field) => {
            const label = String(field.label || field.key || 'Campo').slice(0, 120);
            const value = String(field.value).slice(0, 500);
            const page = field.page ? `, página ${String(field.page)}` : '';
            const quote = typeof field.quote === 'string' && field.quote ? `, trecho conferido: "${field.quote.slice(0, 400)}"` : '';
            return `${label}: ${value}${page}${quote}`;
          });
        return header + `. Extração validada por revisão humana, versão ${extraction.extractorVersion}, hash original ${extraction.sourceSha256}. Campos conferidos: ${verifiedFields.length ? verifiedFields.join('; ') : 'nenhum campo estruturado'}.`;
      });
      return `Documentos cadastrados para exame: ${p.documents.length}. ${documentSummaries.join(' ')}. A análise deve respeitar o conteúdo efetivamente disponível e as ressalvas registradas.`;
    }
    case 'assumptions': {
      const registeredLimits = [p.job.restrictions, p.job.notes, p.property?.notes].filter((value) => Boolean(value?.trim()));
      const missingDocuments = p.documents.length === 0;
      return [
        registeredLimits.length
          ? `Ressalvas e limitações registradas nos cadastros: ${registeredLimits.join(' | ')}.`
          : 'Não há ressalvas específicas registradas nos campos do trabalho ou do imóvel; isso não significa comprovação de inexistência de limitações.',
        missingDocuments
          ? 'Não foram anexados documentos para exame nesta versão; titularidade, regularidade registral, urbanística e ambiental não devem ser presumidas.'
          : `Foram cadastrados ${p.documents.length} documento(s); a extensão das conclusões documentais fica limitada ao conteúdo efetivamente examinado.`,
        'Premissas não confirmadas por documento, vistoria ou fonte identificada devem permanecer explicitamente qualificadas como premissas e não como fatos.',
      ].join(' ');
    }
    case 'methodology':
      return calc
        ? `Método registrado no trabalho: ${METHOD_LABELS[calc.method]}; modelo de cálculo: ${calc.modelName}; versão da memória: v${calc.versionNumber}. O método e os parâmetros apresentados são os efetivamente registrados pelo motor de cálculo. A justificativa técnica de escolha do método deve ser apresentada separadamente pelo responsável técnico.`
        : 'Método de avaliação e memória de cálculo ainda não registrados. A metodologia não pode ser presumida nem definida automaticamente.';
    case 'property_details':
      if (!p.property) return 'Imóvel não vinculado ao trabalho técnico. A caracterização física e locacional permanece pendente.';
      return [
        `Imóvel: ${p.property.title}; tipologia: ${p.property.category === 'urbano' ? 'urbana' : 'rural'} — ${p.property.propertyType}.`,
        `Endereço: ${textValue(p.property.address)}; bairro/distrito: ${textValue(p.property.neighborhood)}; município/UF: ${p.property.city}/${p.property.state}.`,
        `Proprietário informado no cadastro: ${textValue(p.property.ownerName)}. Matrícula: ${textValue(p.property.matricula)}; cartório: ${textValue(p.property.cartorio)}; inscrição imobiliária: ${textValue(p.property.inscricaoImobiliaria)}.`,
        `Área do terreno: ${p.property.landArea ? `${formatNumber(p.property.landArea)} m²` : 'não informada'}; construída: ${p.property.builtArea ? `${formatNumber(p.property.builtArea)} m²` : 'não informada'}; privativa: ${p.property.privateArea ? `${formatNumber(p.property.privateArea)} m²` : 'não informada'}; útil: ${p.property.usefulArea ? `${formatNumber(p.property.usefulArea)} m²` : 'não informada'}; área rural: ${p.property.ruralAreaHa ? `${formatNumber(p.property.ruralAreaHa)} ha` : 'não informada/não aplicável'}.`,
        `Padrão construtivo: ${textValue(p.property.constructiveStandard)}; conservação: ${textValue(p.property.conservationState)}; idade aparente: ${p.property.apparentAge === undefined ? 'não informada' : `${p.property.apparentAge} anos`}.`,
        `Verificações cadastrais: ${p.property.fieldVerification ? Object.entries(p.property.fieldVerification).map(([k, v]) => `${k}: ${v}`).join('; ') : 'não registradas'}.`,
      ].join(' ');
    case 'market_diagnosis': {
      if (!samples.length) return 'Não há amostras de mercado incorporadas para caracterizar quantitativamente o mercado local. Não é possível inferir liquidez, velocidade de absorção ou relação oferta/procura sem dados adicionais.';
      const unitPrices = samples.map((sample) => sample.unitPrice || sample.totalPrice / sample.area).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
      const median = unitPrices.length
        ? unitPrices.length % 2
          ? unitPrices[Math.floor(unitPrices.length / 2)]
          : (unitPrices[unitPrices.length / 2 - 1] + unitPrices[unitPrices.length / 2]) / 2
        : 0;
      const offers = samples.filter((sample) => sample.transactionType === 'oferta').length;
      const transactions = samples.filter((sample) => sample.transactionType === 'transacao').length;
      const unclassified = samples.length - offers - transactions;
      const demoCount = p.samples.filter((sample) => sample.isDemo).length;
      const locations = [...new Set(samples.map((sample) => [sample.neighborhood, sample.city, sample.state].filter(Boolean).join('/')).filter(Boolean))];
      return `A pesquisa incorporada contém ${samples.length} referências válidas, sendo ${offers} oferta(s) declarada(s), ${transactions} transação(ões) identificada(s) e ${unclassified} referência(s) sem natureza classificada; ${demoCount} registro(s) demonstrativo(s). Os preços unitários observados variam de ${formatBRL(unitPrices[0] || 0)}/m² a ${formatBRL(unitPrices[unitPrices.length - 1] || 0)}/m², com mediana de ${formatBRL(median)}/m². Localidades representadas: ${locations.length ? locations.join('; ') : 'não individualizadas nos registros'}. A amostra descreve apenas os dados efetivamente coletados; anúncios de oferta não comprovam negócios concluídos e, isoladamente, não permitem afirmar liquidez, velocidade de absorção ou equilíbrio entre oferta e procura.`;
    }
    case 'calculation_summary': {
      if (!calc) return 'Não existe memória de cálculo versionada vinculada ao trabalho. O resultado não pode ser concluído até que o cálculo seja executado, revisado e salvo.';
      const prediction = calc.results?.predictionInterval80 as { min?: number; max?: number } | undefined;
      return `Método: ${METHOD_LABELS[calc.method]}; modelo: ${calc.modelName}; versão: v${calc.versionNumber}; valor estimado: ${calc.estimatedValue ? formatBRL(calc.estimatedValue) : 'não calculado'}; valor unitário: ${calc.estimatedUnitValue ? `${formatBRL(calc.estimatedUnitValue)}/m²` : 'não calculado'}; intervalo de confiança de 80% da média: ${calc.minInterval80 && calc.maxInterval80 ? `${formatBRL(calc.minInterval80)} a ${formatBRL(calc.maxInterval80)}` : 'não disponível'}; intervalo de predição individual de 80%: ${prediction?.min !== undefined && prediction?.max !== undefined ? `${formatBRL(prediction.min)} a ${formatBRL(prediction.max)}` : 'não disponível'}; R²: ${calc.rSquared === undefined ? 'não disponível' : calc.rSquared.toFixed(4)}.`;
    }
    case 'samples_and_calc':
      return samples.length
        ? `Foram incorporadas ${samples.length} amostras válidas à pesquisa. ${samples.map((s) => `${s.code}: ${s.source}; natureza: ${s.transactionType === 'transacao' ? 'transação' : 'oferta'}; preço: ${formatBRL(s.totalPrice)}; área: ${formatNumber(s.area)} m²; preço unitário: ${formatBRL(s.unitPrice || s.totalPrice / s.area)}/m²; fator de oferta: ${s.transactionType === 'oferta' ? textValue(s.factorOffer) : 'não aplicável a transação'}; justificativa do fator: ${s.transactionType === 'oferta' ? textValue(s.factorOfferJustification) : 'não aplicável'}; imagens de referência: ${s.images?.length ?? 0}; candidato de origem: ${textValue(s.sourceCandidateId)}; hash da captura: ${textValue(s.snapshotSha256)}; coleta: ${dateValue(s.collectionDate || s.collectedAt)}; referência: ${s.listingUrl || s.externalId || 'não informada'}`).join(' | ')}. Conferir seleção e tratamento na memória de cálculo.`
        : 'Não há amostras de mercado válidas incorporadas. A pesquisa e a memória de cálculo permanecem pendentes.';
    case 'framing':
      return calc
        ? `Grau de fundamentação registrado: ${textValue(calc.framingGrade)}; grau de precisão: ${textValue(calc.precisionGrade)}; alertas do cálculo: ${calc.warnings?.length ? calc.warnings.join('; ') : 'nenhum alerta registrado pelo motor'} . O enquadramento deve ser conferido pelo responsável técnico frente à parte normativa aplicável.`
        : 'Enquadramento de fundamentação e precisão não calculado. Não atribuir grau sem memória de cálculo e verificação dos critérios aplicáveis.';
    case 'conclusion':
      return calc
        ? `Resultado matemático registrado: ${calc.estimatedValue ? formatBRL(calc.estimatedValue) : 'não disponível'}; valor unitário: ${calc.estimatedUnitValue ? `${formatBRL(calc.estimatedUnitValue)}/m²` : 'não disponível'}; intervalo de 80%: ${calc.minInterval80 && calc.maxInterval80 ? `${formatBRL(calc.minInterval80)} a ${formatBRL(calc.maxInterval80)}` : 'não calculado'}. ${p.conclusions?.trim() ? `Considerações do responsável técnico: ${p.conclusions.trim()}` : 'A interpretação final e o valor adotado dependem da revisão expressa do responsável técnico.'}`
        : 'Conclusão de valor não gerada: inexiste memória de cálculo versionada e validada.';
    case 'annexes': {
      const calc = [...p.calculations].sort((a, b) => b.versionNumber - a.versionNumber)[0];
      const actualPhotos = p.photos.filter((photo) => Boolean(photo.storagePath) && photo.storageBackend !== 'metadata_only');
      const actualDocuments = p.documents.filter((doc) => Boolean(doc.storagePath));
      const activeSamples = p.samples.filter((sample) => !sample.excluded && !sample.isDemo);
      const sampleImageCount = activeSamples.reduce((sum, sample) => sum + (sample.images?.length ?? 0), 0);
      return [
        `Anexo I — memória de cálculo: ${calc ? `versão v${calc.versionNumber}, método ${METHOD_LABELS[calc.method]}` : 'pendente'}.`,
        `Anexo II — pesquisa de mercado: ${activeSamples.length} referência(s) ativa(s) não demonstrativa(s), com ${sampleImageCount} URL(s) de imagem de origem preservada(s) no dossiê.`,
        `Anexo III — documentação: ${actualDocuments.length} arquivo(s) binário(s) anexado(s) de ${p.documents.length} documento(s) cadastrado(s).`,
        `Anexo IV — registro fotográfico: ${actualPhotos.length} arquivo(s) original(is) armazenado(s).`,
        `Anexo V — localização: ${p.property?.latitude != null && p.property?.longitude != null ? 'coordenadas cadastradas' : 'coordenadas não cadastradas'}.`,
        'Os arquivos originais e as versões emitidas integram o dossiê eletrônico; esta relação não substitui a conferência de integridade do pacote.',
      ].join(' ');
    }
    case 'photos':
      return photos.length
        ? `O anexo contém ${photos.length} fotografia(s) com arquivo armazenado. ${photos.map((photo, i) => `Foto ${photo.number ?? i + 1}: ${photo.caption || photo.originalFileName || 'sem legenda'}; ambiente: ${photo.room}; data: ${dateValue(photo.takenDate)}`).join('; ')}.`
        : 'Não há fotografias com arquivo binário anexado. O registro fotográfico permanece pendente e não pode ser substituído por imagens ilustrativas.';
    case 'findings':
      return p.findings.length
        ? `Foram registradas ${p.findings.length} constatação(ões). ${p.findings.map((f, i) => `Item ${f.number ?? i + 1} — ${f.room}/${f.element}; tipo: ${f.statementType}; severidade: ${f.severity}; descrição: ${f.description}; recomendação: ${f.recommendation || 'não registrada'}`).join(' | ')}. Hipóteses permanecem identificadas como hipóteses.`
        : 'Nenhuma constatação técnica foi registrada no trabalho até o momento.';
    default:
      return '';
  }
}

export interface ReportSectionProvenance {
  sectionId: string;
  sourceType: string;
  generatedBy: 'deterministic' | 'manual' | 'template';
  sourceReferences: Array<{ type: string; id: string; sha256?: string; origin?: string }>;
  requiresHumanReview: boolean;
}

export function buildReportProvenanceLedger(params: {
  sections: ReportSectionContent[];
  job: TechnicalJob;
  client?: Client;
  property?: Property;
  documents: PropertyDocument[];
  samples: MarketSample[];
  calculations: CalculationRecord[];
  findings: InspectionFinding[];
  photos: JobPhoto[];
}): ReportSectionProvenance[] {
  return params.sections.map((section) => {
    const refs: ReportSectionProvenance['sourceReferences'] = [];
    switch (section.autoSource) {
      case 'job_client':
      case 'inspection_meta':
        refs.push({ type: 'technical_job', id: params.job.id });
        if (params.client) refs.push({ type: 'client', id: params.client.id });
        if (params.property) refs.push({ type: 'property', id: params.property.id });
        break;
      case 'property_docs':
        refs.push(...params.documents.map((doc) => ({
          type: 'property_document',
          id: doc.id,
          sha256: doc.extraction?.sourceSha256 || doc.sha256,
          origin: `${doc.name} | extração: ${doc.extraction?.id || 'ausente'} | revisão: ${doc.extraction?.reviewStatus || 'ausente'}`,
        })));
        break;
      case 'property_details':
      case 'assumptions':
        refs.push({ type: 'technical_job', id: params.job.id });
        if (params.property) refs.push({ type: 'property', id: params.property.id });
        refs.push(...params.documents.map((doc) => ({
          type: 'property_document',
          id: doc.id,
          sha256: doc.extraction?.sourceSha256 || doc.sha256,
          origin: `${doc.name} | extração: ${doc.extraction?.id || 'ausente'} | revisão: ${doc.extraction?.reviewStatus || 'ausente'}`,
        })));
        break;
      case 'methodology':
        refs.push(...params.calculations.map((calculation) => ({ type: 'calculation', id: calculation.id })));
        break;
      case 'annexes':
        if (params.property) refs.push({ type: 'property', id: params.property.id });
        refs.push(...params.documents.map((doc) => ({
          type: 'property_document',
          id: doc.id,
          sha256: doc.extraction?.sourceSha256 || doc.sha256,
          origin: `${doc.name} | extração: ${doc.extraction?.id || 'ausente'} | revisão: ${doc.extraction?.reviewStatus || 'ausente'}`,
        })));
        refs.push(...params.samples.filter((sample) => !sample.excluded && !sample.isDemo).map((sample) => ({
          type: 'market_sample',
          id: sample.id,
          sha256: sample.snapshotSha256,
          origin: `${sample.listingUrl || (sample.externalId ? `${sample.providerId || sample.source}:${sample.externalId}` : sample.source)} | candidato: ${sample.sourceCandidateId || 'não vinculado'} | imagens: ${sample.images?.length ?? 0} | fator de oferta: ${sample.transactionType === 'oferta' ? textValue(sample.factorOffer) : 'não aplicável'} | justificativa: ${sample.transactionType === 'oferta' ? textValue(sample.factorOfferJustification) : 'não aplicável'}`,
        })));
        refs.push(...params.calculations.map((calculation) => ({ type: 'calculation', id: calculation.id })));
        refs.push(...params.photos.map((photo) => ({ type: 'job_photo', id: photo.id, sha256: photo.sha256 })));
        break;
      case 'market_diagnosis':
      case 'samples_and_calc':
        refs.push(...params.samples.filter((sample) => !sample.excluded && !sample.isDemo).map((sample) => ({
          type: 'market_sample',
          id: sample.id,
          sha256: sample.snapshotSha256,
          origin: `${sample.listingUrl || (sample.externalId ? `${sample.providerId || sample.source}:${sample.externalId}` : sample.source)} | fator de oferta: ${sample.transactionType === 'oferta' ? textValue(sample.factorOffer) : 'não aplicável'} | justificativa: ${sample.transactionType === 'oferta' ? textValue(sample.factorOfferJustification) : 'não aplicável'}`,
        })));
        break;
      case 'calculation_summary':
      case 'framing':
      case 'conclusion':
        refs.push(...params.calculations.map((calculation) => ({ type: 'calculation', id: calculation.id })));
        break;
      case 'findings':
        refs.push(...params.findings.map((finding) => ({ type: 'inspection_finding', id: finding.id })));
        break;
      case 'photos':
        refs.push(...params.photos.map((photo) => ({ type: 'job_photo', id: photo.id, sha256: photo.sha256 })));
        break;
      default:
        break;
    }
    return {
      sectionId: section.id,
      sourceType: section.autoSource || 'manual_content',
      generatedBy: section.generatedBy || (section.autoSource ? 'template' : 'manual'),
      sourceReferences: refs,
      requiresHumanReview: true,
    };
  });
}

export function buildDeterministicReportSections(params: {
  templateSections: ReportSectionContent[]; currentSections: ReportSectionContent[];
  job: TechnicalJob; client?: Client; property?: Property; documents: PropertyDocument[];
  samples: MarketSample[]; calculations: CalculationRecord[]; findings: InspectionFinding[];
  photos: JobPhoto[]; responsibleName?: string; responsibleCouncil?: string;
  artRrtNumber?: string; conclusions?: string;
}): ReportSectionContent[] {
  const current = new Map(params.currentSections.map((section) => [section.id, section]));
  return params.templateSections.map((templateSection) => {
    const existing = current.get(templateSection.id);
    const content = existing?.content?.trim() ?? '';
    const isAuthored = content.length > 0 && content !== templateSection.content.trim() && existing?.generatedBy !== 'deterministic';
    if (!templateSection.autoSource || isAuthored) return { ...templateSection, ...(existing ?? {}) };
    const generated = composeContent(templateSection.autoSource, params);
    return { ...templateSection, ...(existing ?? {}), content: generated || content, generatedBy: 'deterministic' };
  });
}
