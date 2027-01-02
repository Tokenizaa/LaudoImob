import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import {
  blobToDataUrl,
  formatFileSize,
  loadOriginalFileBlob,
  sanitizeFileName,
} from '../lib/fileStorage.ts';
import {
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_CONFERENCE_LABELS,
  EVIDENCE_KIND_LABELS,
  MODALITY_LABELS,
  STATEMENT_NATURE_LABELS,
  STATUS_LABELS,
  STORAGE_BACKEND_LABELS,
  VERIFICATION_LABELS,
  type Organization,
  type Property,
  type PropertyDocument,
  type PropertyDocumentCategory,
  type PropertyEvidence,
  type CalculationRecord,
  type InspectionFinding,
  type InspectionRecord,
  type JobPhoto,
  type ReportVersion,
  type TechnicalReport,
  type TechnicalJob,
  type MarketSample,
  type MarketListingCandidate,
} from '../types/domain.ts';
import { formatBRL, formatNumber } from '../lib/numberFormat.ts';
import { computeSha256Hex } from '../lib/fileStorage.ts';

const DEMO_DOCUMENT_BANNER = 'DOCUMENTO DE DEMONSTRAÇÃO — DADOS FICTÍCIOS — SEM VALIDADE OFICIAL.';

function isDemoMarked(item: { isDemo?: boolean }): boolean {
  return Boolean(item?.isDemo);
}

function csvEscape(value: unknown): string {
  const text = Array.isArray(value) ? value.join(' | ') : value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function sampleSnapshotForRecords(samples: MarketSample[]): Array<Omit<MarketSample, 'createdBy' | 'createdAt' | 'updatedAt'>> {
  return samples.map(({ createdBy: _createdBy, createdAt: _createdAt, updatedAt: _updatedAt, ...sample }) => sample);
}

export function mapDocumentCategoryToFolder(category: PropertyDocumentCategory): string {
  switch (category) {
    case 'matricula_registro':
    case 'certidao':
    case 'escritura':
    case 'alvara_licenca':
    case 'habite_se':
    case 'documento_municipal':
    case 'documento_ambiental':
      return '02_DOCUMENTACAO';
    case 'planta':
    case 'projeto_arquitetonico':
    case 'projeto_complementar':
      return '03_PLANTAS_E_PROJETOS';
    case 'vistoria':
      return '05_VISTORIAS';
    case 'avaliacao':
      return '06_AVALIACOES';
    case 'pericia':
      return '07_PERICIAS';
    case 'laudo_parecer':
      return '08_LAUDOS_E_PARECERES';
    case 'memoria_calculo':
      return '09_MEMORIAS_DE_CALCULO';
    case 'outro':
    default:
      return '02_DOCUMENTACAO';
  }
}

export interface DossierZipResult {
  blob: Blob;
  fileName: string;
  packedCount: number;
  skippedItems: Array<{ name: string; reason: string }>;
  foldersCreated: string[];
}

export interface DossierTechnicalArtifact {
  job: TechnicalJob;
  inspections: InspectionRecord[];
  findings: InspectionFinding[];
  photos: JobPhoto[];
  calculations: CalculationRecord[];
  reports: TechnicalReport[];
  reportVersions: ReportVersion[];
  issuedReportFiles?: Array<{ id: string; reportId: string; versionNumber: number; fileName: string; storageBucket: string; storagePath: string; sha256?: string }>;
  samples?: MarketSample[];
}

export async function buildDossierZip(params: {
  property?: Property;
  documents: PropertyDocument[];
  evidence: PropertyEvidence[];
  technicalArtifacts?: DossierTechnicalArtifact[];
  marketCandidates?: MarketListingCandidate[];
  includeIdentificationSummary?: boolean;
  onProgress?: (label: string, current: number, total: number) => void;
}): Promise<DossierZipResult> {
  const { property, documents, evidence, technicalArtifacts = [], marketCandidates = [], includeIdentificationSummary = false, onProgress } = params;
  const zip = new JSZip();
  const root = zip.folder('DOSSIE_IMOVEL');
  if (!root) throw new Error('Falha ao inicializar estrutura do arquivo ZIP.');

  const extractionArtifactCount = documents.reduce((sum, document) => {
    if (!document.extraction || document.extraction.sourceSha256 !== document.sha256) return sum;
    return sum + 1 + (document.extraction.extractedText ? 1 : 0);
  }, 0);
  const total = documents.length + extractionArtifactCount + evidence.length + (includeIdentificationSummary && property ? 1 : 0) + (marketCandidates.length > 0 ? 2 : 0) + technicalArtifacts.reduce((sum, item) => sum + 1 + item.photos.length + (item.issuedReportFiles?.length ?? 0) + ((item.samples?.length ?? 0) > 0 ? 2 : 0), 0);
  let done = 0;
  let packedCount = 0;
  const foldersUsed = new Set<string>();
  const skippedItems: Array<{ name: string; reason: string }> = [];
  const isDemoBundle =
    Boolean(property && isDemoMarked(property)) ||
    documents.some((d) => isDemoMarked(d)) ||
    evidence.some((e) => isDemoMarked(e)) ||
    technicalArtifacts.some((item) => Boolean(item.job.isDemo) || (item.samples ?? []).some((sample) => isDemoMarked(sample))) ||
    marketCandidates.some((candidate) => isDemoMarked(candidate));
  const manifestLines: string[] = [
    ...(isDemoBundle ? [DEMO_DOCUMENT_BANNER, ''] : []),
    'ÍNDICE DO PACOTE DE DOSSIÊ TÉCNICO — BASETÉCNICA',
    `Gerado em: ${new Date().toISOString()}`,
    property ? `Imóvel: ${property.code || property.id} — ${property.title} (${property.city}/${property.state})` : 'Escopo: Seleção multi-imóveis',
    '----------------------------------------------------------------',
    '',
  ];

  if (includeIdentificationSummary && property) {
    onProgress?.('Gerando ficha de identificação...', done, total);
    const idFolder = root.folder('01_IDENTIFICACAO');
    const summaryLines = [
      ...(isDemoBundle ? [DEMO_DOCUMENT_BANNER, ''] : []),
      `Código: ${property.code || property.id}`,
      `Identificação: ${property.title}`,
      `Categoria / Tipologia: ${property.category === 'urbano' ? 'Urbano' : 'Rural'} / ${property.propertyType}`,
      `Endereço: ${property.address || 'Não informado'}`,
      `Bairro/Distrito: ${property.neighborhood || 'Não informado'}`,
      `Município/UF: ${property.city}/${property.state}`,
      `Matrícula: ${property.matricula || 'Não informada'} (${VERIFICATION_LABELS[property.fieldVerification?.matricula || 'nao_verificado']})`,
      `Cartório: ${property.cartorio || 'Não informado'}`,
      `Inscrição imobiliária: ${property.inscricaoImobiliaria || 'Não informada'}`,
      `Titularidade informada: ${property.ownerName || 'Não informada'}`,
      `Área do terreno: ${property.landArea ? `${formatNumber(property.landArea)} m²` : '—'}`,
      `Área construída: ${property.builtArea ? `${formatNumber(property.builtArea)} m²` : '—'}`,
      `Área privativa: ${property.privateArea ? `${formatNumber(property.privateArea)} m²` : '—'}`,
      `Padrão construtivo: ${property.constructiveStandard || '—'}`,
      `Sistema estrutural: ${property.structuralSystem || '—'}`,
      `Cobertura: ${property.roofType || '—'}`,
      `Conservação: ${property.conservationState || '—'}`,
    ];
    idFolder?.file('FICHA_IDENTIFICACAO.txt', summaryLines.join('\n'));
    foldersUsed.add('01_IDENTIFICACAO');
    packedCount += 1;
    done += 1;
    manifestLines.push(`[01_IDENTIFICACAO] FICHA_IDENTIFICACAO.txt — Gerada automaticamente`);
  }

  const usedNamesByFolder = new Map<string, Set<string>>();
  const uniqueName = (folder: string, preferred: string): string => {
    const clean = sanitizeFileName(preferred);
    const set = usedNamesByFolder.get(folder) ?? new Set<string>();
    usedNamesByFolder.set(folder, set);
    if (!set.has(clean)) {
      set.add(clean);
      return clean;
    }
    const dot = clean.lastIndexOf('.');
    const base = dot > 0 ? clean.slice(0, dot) : clean;
    const ext = dot > 0 ? clean.slice(dot) : '';
    let i = 2;
    while (set.has(`${base}_${i}${ext}`)) i += 1;
    const candidate = `${base}_${i}${ext}`;
    set.add(candidate);
    return candidate;
  };

  for (const doc of documents) {
    done += 1;
    onProgress?.(`Empacotando documento: ${doc.name}`, done, total);
    if (doc.storageBackend === 'metadata_only' || !doc.storagePath) {
      skippedItems.push({ name: doc.name, reason: 'Registro apenas cadastral (sem arquivo binário anexado).' });
      manifestLines.push(`[IGNORADO] ${doc.name} — Sem arquivo binário anexado.`);
      continue;
    }
    try {
      const blob = await loadOriginalFileBlob({
        storageBackend: doc.storageBackend,
        storagePath: doc.storagePath,
      });
      const actualHash = await computeSha256Hex(blob);
      if (!/^[a-f0-9]{64}$/.test(actualHash)) throw new Error('Não foi possível verificar a integridade SHA-256 do documento.');
      if (doc.sha256 && actualHash !== doc.sha256) throw new Error('O SHA-256 do documento diverge do registro original.');
      const folderName = mapDocumentCategoryToFolder(doc.category);
      const folder = root.folder(folderName);
      const fileName = uniqueName(folderName, doc.originalFileName || `${doc.name}`);
      folder?.file(fileName, blob);
      foldersUsed.add(folderName);
      packedCount += 1;
      manifestLines.push(
        `[${folderName}] ${fileName} | ${DOCUMENT_CATEGORY_LABELS[doc.category]} | ${DOCUMENT_CONFERENCE_LABELS[doc.conferenceStatus]} | ${formatFileSize(doc.fileSizeBytes)} | Origem: ${doc.sourceOrigin || 'Não informada'} | SHA-256: ${actualHash}`,
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Falha ao recuperar arquivo original.';
      skippedItems.push({ name: doc.name, reason });
      manifestLines.push(`[FALHA] ${doc.name} — ${reason}`);
    }
  }

  const extractionFolder = root.folder('10_EXTRACOES_DOCUMENTAIS');
  for (const doc of documents) {
    const extraction = doc.extraction;
    if (!extraction || extraction.sourceSha256 !== doc.sha256) continue;
    done += 1;
    onProgress?.(`Empacotando leitura documental: ${doc.name}`, done, total);
    const extractionRecord = {
      documentId: doc.id,
      documentName: doc.name,
      originalFileName: doc.originalFileName,
      originalSha256: doc.sha256,
      extractionId: extraction.id,
      extractionSourceSha256: extraction.sourceSha256,
      status: extraction.status,
      reviewStatus: extraction.reviewStatus,
      extractorVersion: extraction.extractorVersion,
      modelName: extraction.modelName,
      pageCount: extraction.pageCount,
      structuredData: extraction.structuredData,
      fieldEvidence: extraction.fieldEvidence,
      warnings: extraction.warnings,
      createdAt: extraction.createdAt,
      reviewedAt: extraction.reviewedAt,
    };
    const jsonName = uniqueName('10_EXTRACOES_DOCUMENTAIS', `${doc.name}_EXTRACAO.json`);
    extractionFolder?.file(jsonName, JSON.stringify(extractionRecord, null, 2));
    foldersUsed.add('10_EXTRACOES_DOCUMENTAIS');
    packedCount += 1;
    manifestLines.push(`[10_EXTRACOES_DOCUMENTAIS] ${jsonName} | Revisão: ${extraction.reviewStatus} | Status: ${extraction.status} | SHA-256 original: ${extraction.sourceSha256}`);

    if (extraction.extractedText) {
      done += 1;
      onProgress?.(`Empacotando texto extraído: ${doc.name}`, done, total);
      const textName = uniqueName('10_EXTRACOES_DOCUMENTAIS', `${doc.name}_TEXTO_EXTRAIDO.txt`);
      extractionFolder?.file(textName, extraction.extractedText);
      packedCount += 1;
      manifestLines.push(`[10_EXTRACOES_DOCUMENTAIS] ${textName} | Texto auxiliar extraído do original SHA-256 ${extraction.sourceSha256}`);
    }
  }

  for (const ev of evidence) {
    done += 1;
    onProgress?.(`Empacotando evidência: ${ev.title}`, done, total);
    if (ev.storageBackend === 'metadata_only' || !ev.storagePath) {
      skippedItems.push({ name: ev.title, reason: 'Registro de evidência sem arquivo binário anexado.' });
      manifestLines.push(`[IGNORADO] ${ev.title} — Sem arquivo binário anexado.`);
      continue;
    }
    try {
      const blob = await loadOriginalFileBlob({
        storageBackend: ev.storageBackend,
        storagePath: ev.storagePath,
      });
      const actualHash = await computeSha256Hex(blob);
      if (!/^[a-f0-9]{64}$/.test(actualHash)) throw new Error('Não foi possível verificar a integridade SHA-256 da evidência.');
      if (ev.sha256 && actualHash !== ev.sha256) throw new Error('O SHA-256 da evidência diverge do registro original.');
      const folderName = '04_EVIDENCIAS';
      const folder = root.folder(folderName);
      const fileName = uniqueName(folderName, ev.originalFileName || `${ev.title}`);
      folder?.file(fileName, blob);
      foldersUsed.add(folderName);
      packedCount += 1;
      manifestLines.push(
        `[${folderName}] ${fileName} | ${EVIDENCE_KIND_LABELS[ev.kind]} | ${STATEMENT_NATURE_LABELS[ev.statementNature]} | ${formatFileSize(ev.fileSizeBytes)} | SHA-256: ${actualHash}`,
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Falha ao recuperar evidência original.';
      skippedItems.push({ name: ev.title, reason });
      manifestLines.push(`[FALHA] ${ev.title} — ${reason}`);
    }
  }

  if (marketCandidates.length > 0) {
    const folderName = '11_PESQUISA_DE_MERCADO';
    const folder = root.folder(folderName);
    const candidatesSnapshot = marketCandidates.map(({ createdBy: _createdBy, createdAt: _createdAt, updatedAt: _updatedAt, ...candidate }) => candidate);
    folder?.file('CANDIDATOS_COLETADOS.json', JSON.stringify({
      propertyId: property?.id,
      capturedAt: new Date().toISOString(),
      total: candidatesSnapshot.length,
      candidates: candidatesSnapshot,
      note: 'Ofertas públicas não equivalem a transações concluídas. Consulte reviewStatus, confidenceLevel, limitations, source URL e snapshotSha256 antes de usar qualquer referência.',
    }, null, 2));
    folder?.file('LEIA-ME_PESQUISA.txt', [
      'PESQUISA DE MERCADO — RASTREABILIDADE',
      '',
      'Este conjunto preserva os candidatos coletados, sua origem, situação de revisão, limitações, hash do snapshot e referências de imagens.',
      'Anúncios são preços ofertados, não valores efetivamente transacionados.',
      'As imagens de anúncios são preservadas como URLs de origem; não são copiadas para o pacote nem substituem fotografias técnicas do imóvel.',
      'Candidatos descartados, duplicados ou incompletos permanecem no histórico para permitir auditoria da seleção.',
    ].join('\n'));
    foldersUsed.add(folderName);
    packedCount += 2;
    done += 2;
    onProgress?.('Incluindo candidatos e proveniência da pesquisa de mercado...', done, total);
    manifestLines.push('[' + folderName + '] CANDIDATOS_COLETADOS.json | ' + candidatesSnapshot.length + ' candidato(s), incluindo status de revisão, fonte e imagens de referência.');
    manifestLines.push('[' + folderName + '] LEIA-ME_PESQUISA.txt | Regras de interpretação e rastreabilidade.');
  }

  for (const artifact of technicalArtifacts) {
    const issuedVersions = artifact.reportVersions.filter((version) => version.status === 'emitido' || version.status === 'retificado');
    const issuedReports = artifact.reports.filter((report) => report.status === 'emitido' || report.status === 'retificado');
    for (const report of issuedReports) {
      const version = issuedVersions.find((item) => item.id === `${report.id}_v${report.activeVersion}`);
      if (!version) {
        throw new Error(`O laudo ${report.id} está marcado como emitido, mas não possui versão imutável correspondente no histórico.`);
      }
      if (!(artifact.issuedReportFiles ?? []).some((file) => file.reportId === report.id && file.versionNumber === version.versionNumber)) {
        throw new Error(`O laudo ${report.id} v${version.versionNumber} não possui PDF original catalogado. O dossiê não pode ser considerado completo.`);
      }
    }
    for (const version of issuedVersions) {
      const owningReport = issuedReports.find((report) => version.id === `${report.id}_v${version.versionNumber}`);
      if (!owningReport) {
        throw new Error(`A versão emitida ${version.id} não está vinculada ao laudo ativo. O dossiê não pode ser considerado completo.`);
      }
      if (!(artifact.issuedReportFiles ?? []).some((file) => file.reportId === owningReport.id && file.versionNumber === version.versionNumber)) {
        throw new Error(`A versão histórica ${version.id} não possui seu PDF original catalogado. O dossiê não pode ser considerado completo.`);
      }
    }
    const job = artifact.job;
    const jobName = sanitizeFileName(job.code || job.title || job.id);
    const samples = artifact.samples ?? [];
    if (samples.length > 0) {
      const folderName = '11_PESQUISA_DE_MERCADO';
      const folder = root.folder(folderName);
      const sampleSnapshot = sampleSnapshotForRecords(samples);
      const jsonName = jobName + '_AMOSTRAS_DE_MERCADO.json';
      folder?.file(jsonName, JSON.stringify({
        jobId: job.id,
        propertyId: job.propertyId,
        capturedAt: new Date().toISOString(),
        total: sampleSnapshot.length,
        samples: sampleSnapshot,
      }, null, 2));
      const csvRows = [
        ['Código', 'Fonte', 'Natureza', 'Tipo de dado', 'Preço total', 'Área m²', 'Preço unitário', 'Fator de oferta', 'Justificativa do fator', 'Endereço', 'Bairro', 'Município', 'UF', 'URL da origem', 'ID do candidato', 'SHA-256 do snapshot', 'URLs de imagens'],
        ...sampleSnapshot.map((sample) => [
          sample.code,
          sample.source,
          (sample.sourceSnapshot as Record<string, unknown> | undefined)?.dataNature || '',
          sample.transactionType || '',
          sample.totalPrice,
          sample.area,
          sample.unitPrice ?? (sample.area > 0 ? sample.totalPrice / sample.area : ''),
          sample.factorOffer ?? '',
          sample.factorOfferJustification || '',
          sample.address || '',
          sample.neighborhood || '',
          sample.city || '',
          sample.state || '',
          sample.listingUrl || '',
          sample.sourceCandidateId || '',
          sample.snapshotSha256 || '',
          (sample.images ?? []).map((image) => image.url).join(' | '),
        ]),
      ];
      const csv = '\uFEFF' + csvRows.map((row) => row.map(csvEscape).join(';')).join('\r\n');
      const csvName = jobName + '_AMOSTRAS_DE_MERCADO.csv';
      folder?.file(csvName, csv);
      foldersUsed.add(folderName);
      packedCount += 2;
      done += 2;
      onProgress?.('Incluindo ' + samples.length + ' amostra(s) e seus dados de origem...', done, total);
      manifestLines.push('[' + folderName + '] ' + jsonName + ' | ' + samples.length + ' amostra(s) com proveniência e referências de imagens.');
      manifestLines.push('[' + folderName + '] ' + csvName + ' | Dados tabulares para conferência e reprocessamento.');
    }
    const recordsFolderName = '10_TRABALHOS_TECNICOS';
    const recordsFolder = root.folder(recordsFolderName);
    const snapshot = {
      job,
      inspections: artifact.inspections,
      findings: artifact.findings,
      calculations: artifact.calculations,
      reports: artifact.reports,
      reportVersions: artifact.reportVersions,
      issuedReportFiles: artifact.issuedReportFiles ?? [],
      photos: artifact.photos.map(({ dataUrl: _dataUrl, ...photo }) => photo),
      samples: sampleSnapshotForRecords(artifact.samples ?? []),
    };
    recordsFolder?.file(`${jobName}_REGISTROS_TECNICOS.json`, JSON.stringify(snapshot, null, 2));
    foldersUsed.add(recordsFolderName);
    packedCount += 1;
    done += 1;
    manifestLines.push(`[${recordsFolderName}] ${jobName}_REGISTROS_TECNICOS.json | ${MODALITY_LABELS[job.modality]} | ${artifact.findings.length} constatação(ões) | ${artifact.calculations.length} cálculo(s) | ${artifact.reports.length} laudo(s)`);

    for (const issuedFile of artifact.issuedReportFiles ?? []) {
      done += 1;
      onProgress?.(`Incluindo laudo emitido: ${issuedFile.fileName}`, done, total);
      try {
        const blob = await loadOriginalFileBlob({
          storageBackend: 'supabase_storage',
          storageBucket: issuedFile.storageBucket,
          storagePath: issuedFile.storagePath,
        });
        const actualHash = await computeSha256Hex(blob);
        if (issuedFile.sha256 && actualHash && actualHash !== issuedFile.sha256) {
          throw new Error('A verificação SHA-256 do PDF emitido não confere com o catálogo.');
        }
        const folderName = '08_LAUDOS_E_PARECERES';
        const folder = root.folder(folderName);
        const fileName = uniqueName(folderName, issuedFile.fileName);
        folder?.file(fileName, blob);
        foldersUsed.add(folderName);
        packedCount += 1;
        manifestLines.push(`[${folderName}] ${fileName} | Laudo emitido v${issuedFile.versionNumber} | SHA-256: ${actualHash || issuedFile.sha256 || 'n/d'}`);
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Falha ao recuperar o PDF emitido.';
        skippedItems.push({ name: issuedFile.fileName, reason });
        manifestLines.push(`[FALHA] ${issuedFile.fileName} — ${reason}`);
        throw new Error(`Não foi possível incluir o laudo emitido ${issuedFile.fileName}: ${reason}`);
      }
    }

    for (const photo of artifact.photos) {
      done += 1;
      onProgress?.(`Empacotando fotografia: ${photo.caption || photo.originalFileName || photo.id}`, done, total);
      if (!photo.storagePath || photo.storageBackend === 'metadata_only') {
        skippedItems.push({ name: photo.caption || photo.id, reason: 'Fotografia registrada sem arquivo binário disponível.' });
        manifestLines.push(`[IGNORADO] Foto ${photo.id} — Sem arquivo binário anexado.`);
        continue;
      }
      try {
        const blob = await loadOriginalFileBlob({
          storageBackend: photo.storageBackend,
          storagePath: photo.storagePath,
        });
        const actualHash = await computeSha256Hex(blob);
        if (!/^[a-f0-9]{64}$/.test(actualHash)) throw new Error('Não foi possível verificar a integridade SHA-256 da fotografia.');
        if (photo.sha256 && actualHash !== photo.sha256) throw new Error('O SHA-256 da fotografia diverge do registro original.');
        const photoFolderName = `05_VISTORIAS/${jobName}_FOTOGRAFIAS`;
        const photoFolder = root.folder(photoFolderName);
        const photoName = uniqueName(photoFolderName, photo.originalFileName || `foto_${photo.number ?? photo.id}.jpg`);
        photoFolder?.file(photoName, blob);
        foldersUsed.add(photoFolderName);
        packedCount += 1;
        manifestLines.push(`[${photoFolderName}] ${photoName} | ${photo.room} | ${photo.caption} | SHA-256: ${actualHash}`);
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Falha ao recuperar fotografia original.';
        skippedItems.push({ name: photo.caption || photo.id, reason });
        manifestLines.push(`[FALHA] Foto ${photo.id} — ${reason}`);
      }
    }
  }

  if (packedCount === 0) {
    throw new Error(
      skippedItems.length > 0
        ? `Nenhum arquivo binário pôde ser recuperado (${skippedItems[0].reason}).`
        : 'Selecione ao menos um documento ou evidência com arquivo anexado para gerar o pacote ZIP.',
    );
  }

  root.file('INDICE_DOSSIE.txt', manifestLines.join('\n'));
  onProgress?.('Compactando pacote ZIP...', total, total);
  const blob = await zip.generateAsync({ type: 'blob' });
  const slug = property ? sanitizeFileName(property.code || property.title) : 'CENTRAL_DOCUMENTOS';
  return {
    blob,
    fileName: `DOSSIE_${slug}_${new Date().toISOString().slice(0, 10)}.zip`,
    packedCount,
    skippedItems,
    foldersCreated: Array.from(foldersUsed).sort(),
  };
}

export type StandaloneDocType =
  | 'dossie_completo'
  | 'ficha_cadastral'
  | 'relatorio_fotografico'
  | 'resumo_executivo'
  | 'anexos_tecnicos';

export async function generateConsolidatedDossierPdf(params: {
  organization: Organization;
  property?: Property;
  title?: string;
  docType?: StandaloneDocType;
  documents: PropertyDocument[];
  evidence: PropertyEvidence[];
  jobs: TechnicalJob[];
  marketSamples?: MarketSample[];
  marketCandidates?: MarketListingCandidate[];
}): Promise<jsPDF> {
  const { organization, property, docType = 'dossie_completo', documents, evidence, jobs, marketSamples = [], marketCandidates = [] } = params;
  const isDemoDossier =
    Boolean(organization && isDemoMarked(organization)) ||
    Boolean(property && isDemoMarked(property)) ||
    documents.some((d) => isDemoMarked(d)) ||
    evidence.some((e) => isDemoMarked(e)) ||
    jobs.some((j) => isDemoMarked(j)) ||
    marketSamples.some((sample) => isDemoMarked(sample)) ||
    marketCandidates.some((candidate) => isDemoMarked(candidate));
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 16;
  const usableWidth = pageWidth - margin * 2;
  let y = 24;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 20) {
      pdf.addPage();
      y = 22;
    }
  };

  const docLabels: Record<StandaloneDocType, string> = {
    dossie_completo: 'Dossiê Técnico Consolidado',
    ficha_cadastral: 'Ficha Cadastral do Imóvel',
    relatorio_fotografico: 'Relatório Fotográfico Técnico',
    resumo_executivo: 'Resumo Executivo do Dossiê',
    anexos_tecnicos: 'Caderno de Anexos Técnicos',
  };

  const mainTitle = params.title || `${docLabels[docType]}${property ? ` — ${property.title}` : ''}`;

  // Cover header
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageWidth, 56, 'F');
  pdf.setTextColor(147, 197, 253);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.text(organization.name.toUpperCase(), margin, 16);
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(17);
  pdf.text(pdf.splitTextToSize(mainTitle, usableWidth), margin, 28);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(226, 232, 240);
  pdf.text(
    `Gerado em ${new Date().toLocaleDateString('pt-BR')}  ·  ${documents.length} documento(s)  ·  ${evidence.length} evidência(s)  ·  ${jobs.length} trabalho(s)  ·  ${marketSamples.length} amostra(s) de mercado`,
    margin,
    47,
  );

  y = 68;
  pdf.setTextColor(15, 23, 42);

  // Sumário
  const toc: string[] = [];
  if (property) toc.push('1. Identificação e caracterização do imóvel');
  if (docType !== 'relatorio_fotografico' && docType !== 'ficha_cadastral') {
    toc.push(`${toc.length + 1}. Trabalhos técnicos vinculados (${jobs.length})`);
  }
  if (docType === 'dossie_completo' || docType === 'anexos_tecnicos') {
    toc.push(`${toc.length + 1}. Pesquisa de mercado (${marketSamples.length} amostra(s) / ${marketCandidates.length} candidato(s))`);
  }
  if (docType !== 'relatorio_fotografico' && docType !== 'ficha_cadastral') {
    toc.push(`${toc.length + 1}. Inventário de documentos selecionados (${documents.length})`);
  }
  if (docType === 'dossie_completo' || docType === 'relatorio_fotografico' || docType === 'anexos_tecnicos') {
    toc.push(`${toc.length + 1}. Evidências e registros fotográficos (${evidence.length})`);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('Sumário', margin, y);
  y += 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  toc.forEach((line) => {
    pdf.text(line, margin + 2, y);
    y += 5;
  });
  y += 4;

  // Notice
  pdf.setDrawColor(203, 213, 225);
  pdf.setFillColor(248, 250, 252);
  pdf.rect(margin, y, usableWidth, 16, 'FD');
  pdf.setFontSize(8);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    pdf.splitTextToSize(
      'Este PDF consolidado não substitui os arquivos originais (DOCX, XLSX, DWG, PDF nativo, vídeos ou fotografias em resolução original), que permanecem preservados para download individual ou em pacote ZIP.',
      usableWidth - 6,
    ),
    margin + 3,
    y + 6,
  );
  y += 24;

  let sectionNum = 1;

  // Section 1: Property Identification & Characterization
  if (property) {
    ensureSpace(40);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${sectionNum}. Identificação e caracterização do imóvel`, margin, y);
    sectionNum += 1;
    y += 5;

    autoTable(pdf, {
      startY: y,
      margin: { left: margin, right: margin },
      styles: { fontSize: 8.3, cellPadding: 2.5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42] },
      head: [['Campo', 'Valor', 'Verificação']],
      body: [
        ['Código / Identificação', `${property.code || '—'} — ${property.title}`, 'Cadastro'],
        ['Categoria / Tipologia', `${property.category === 'urbano' ? 'Urbano' : 'Rural'} / ${property.propertyType}`, 'Cadastro'],
        ['Endereço', `${property.address || '—'}${property.neighborhood ? ` · ${property.neighborhood}` : ''}`, VERIFICATION_LABELS[property.fieldVerification?.address || 'nao_verificado']],
        ['Município / UF', `${property.city}/${property.state}`, VERIFICATION_LABELS[property.fieldVerification?.city || 'nao_verificado']],
        ['Coordenadas', property.latitude && property.longitude ? `${property.latitude.toFixed(6)}, ${property.longitude.toFixed(6)}` : '—', VERIFICATION_LABELS[property.fieldVerification?.coordinates || 'nao_verificado']],
        ['Matrícula / Cartório', `${property.matricula || '—'} · ${property.cartorio || '—'}`, VERIFICATION_LABELS[property.fieldVerification?.matricula || 'nao_verificado']],
        ['Inscrição imobiliária', property.inscricaoImobiliaria || '—', VERIFICATION_LABELS[property.fieldVerification?.inscricaoImobiliaria || 'nao_verificado']],
        ['Titularidade informada', property.ownerName || '—', VERIFICATION_LABELS[property.fieldVerification?.ownerName || 'declarado']],
        ['Áreas (Terr. / Constr. / Priv.)', `${property.landArea ? formatNumber(property.landArea) : '—'} / ${property.builtArea ? formatNumber(property.builtArea) : '—'} / ${property.privateArea ? formatNumber(property.privateArea) : '—'} m²`, VERIFICATION_LABELS[property.fieldVerification?.areas || 'nao_verificado']],
        ['Topografia / Padrão', `${property.topography || '—'} · ${property.constructiveStandard || '—'}`, 'Técnico'],
        ['Sistema estrutural / Cobertura', `${property.structuralSystem || '—'} · ${property.roofType || '—'}`, 'Técnico'],
        ['Fachada / Esquadrias', `${property.facadeMaterial || '—'} · ${property.windowFrames || '—'}`, 'Técnico'],
        ['Acabamentos / Instalações', `${property.finishes || '—'} · ${property.installations || '—'}`, 'Técnico'],
        ['Conservação / Idade aparente', `${property.conservationState || '—'} · ${property.apparentAge !== undefined ? `${property.apparentAge} anos` : '—'}`, 'Técnico'],
        ['Infraestrutura / Região', `${property.infrastructure || '—'} | ${property.regionCharacteristics || property.surroundings || '—'}`, 'Técnico'],
      ],
    });
    // @ts-expect-error jspdf-autotable attaches lastAutoTable
    y = pdf.lastAutoTable.finalY + 10;
  }

  // Section 2: Linked Technical Jobs
  if (docType !== 'relatorio_fotografico' && docType !== 'ficha_cadastral') {
    ensureSpace(26);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${sectionNum}. Trabalhos técnicos vinculados`, margin, y);
    sectionNum += 1;
    y += 5;

    if (jobs.length === 0) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(100, 116, 139);
      pdf.text('Nenhum trabalho técnico selecionado ou vinculado até o momento.', margin, y + 4);
      y += 12;
    } else {
      autoTable(pdf, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 8, cellPadding: 2.3 },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
        head: [['Código', 'Trabalho', 'Modalidade', 'Etapa', 'Data-base', 'Valor estimado']],
        body: jobs.map((j) => [
          j.code || j.id.slice(0, 8),
          j.title,
          MODALITY_LABELS[j.modality],
          STATUS_LABELS[j.status],
          j.referenceDate || '—',
          j.estimatedValue ? formatBRL(j.estimatedValue) : '—',
        ]),
      });
      // @ts-expect-error jspdf-autotable attaches lastAutoTable
      y = pdf.lastAutoTable.finalY + 10;
    }
  }

  // Market research and incorporated samples
  if (docType === 'dossie_completo' || docType === 'anexos_tecnicos') {
    ensureSpace(30);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(String(sectionNum) + '. Pesquisa de mercado e amostras incorporadas', margin, y);
    sectionNum += 1;
    y += 6;
    const counts = marketCandidates.reduce((acc, candidate) => {
      acc[candidate.reviewStatus] = (acc[candidate.reviewStatus] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(71, 85, 105);
    const countText = 'Candidatos coletados: ' + marketCandidates.length + ' · Pendentes: ' + (counts.pendente || 0) + ' · Incorporados: ' + (counts.incorporado || 0) + ' · Descartados: ' + (counts.descartado || 0) + ' · Duplicados: ' + (counts.duplicado || 0) + ' · Incompletos: ' + (counts.incompleto || 0);
    pdf.text(pdf.splitTextToSize(countText, usableWidth), margin, y);
    y += 8;
    if (marketSamples.length === 0) {
      pdf.setFontSize(9);
      pdf.text('Nenhuma amostra foi incorporada a um trabalho técnico. Os candidatos coletados permanecem disponíveis no arquivo ZIP do dossiê.', margin, y);
      y += 10;
    } else {
      autoTable(pdf, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 7.2, cellPadding: 2, overflow: 'linebreak' },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
        head: [['Código', 'Fonte', 'Natureza', 'Preço', 'Área', 'R$/m²', 'Fator oferta', 'Imagens', 'Situação']],
        body: marketSamples.map((sample) => [
          sample.code,
          sample.source,
          sample.transactionType === 'transacao' ? 'Transação' : 'Oferta',
          formatBRL(sample.totalPrice),
          formatNumber(sample.area) + ' m²',
          formatBRL(sample.unitPrice ?? sample.totalPrice / sample.area),
          sample.transactionType === 'transacao' ? '—' : sample.factorOffer !== undefined ? sample.factorOffer.toFixed(3) : 'Pendente',
          String(sample.images?.length ?? 0),
          sample.isDemo ? 'Demonstração' : sample.excluded ? 'Excluída' : 'Ativa',
        ]),
      });
      // @ts-expect-error jspdf-autotable attaches lastAutoTable
      y = pdf.lastAutoTable.finalY + 5;
      const offerJustifications = marketSamples
        .filter((sample) => sample.transactionType === 'oferta')
        .map((sample) => [
          sample.code,
          'Fator ' + (sample.factorOffer !== undefined ? sample.factorOffer.toFixed(3) : 'não informado') + ': ' + (sample.factorOfferJustification || 'Justificativa não registrada.'),
        ]);
      if (offerJustifications.length > 0) {
        ensureSpace(18);
        autoTable(pdf, {
          startY: y,
          margin: { left: margin, right: margin },
          styles: { fontSize: 7.2, cellPadding: 2, overflow: 'linebreak' },
          headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42] },
          head: [['Amostra', 'Justificativa do fator de oferta']],
          body: offerJustifications,
        });
        // @ts-expect-error jspdf-autotable attaches lastAutoTable
        y = pdf.lastAutoTable.finalY + 5;
      }
      ensureSpace(18);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text(
        pdf.splitTextToSize(
          'Os preços de anúncios representam ofertas, não transações efetivamente realizadas. O fator de oferta e sua justificativa devem ser avaliados pelo responsável técnico. As URLs e imagens de origem, hashes e snapshots completos são preservados no pacote ZIP.',
          usableWidth,
        ),
        margin,
        y,
      );
      y += 12;
    }
  }

  // Section 3: Documents Inventory grouped by category
  if (docType !== 'relatorio_fotografico' && docType !== 'ficha_cadastral') {
    ensureSpace(26);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${sectionNum}. Inventário de documentos selecionados`, margin, y);
    sectionNum += 1;
    y += 5;

    if (documents.length === 0) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(100, 116, 139);
      pdf.text('Nenhum documento selecionado.', margin, y + 4);
      y += 12;
    } else {
      autoTable(pdf, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 7.7, cellPadding: 2.2 },
        headStyles: { fillColor: [29, 78, 216], textColor: [255, 255, 255] },
        head: [['Documento', 'Categoria', 'Emissão', 'Situação', 'Arquivo / Armazenamento', 'Tam.']],
        body: documents.map((d) => [
          d.name,
          DOCUMENT_CATEGORY_LABELS[d.category],
          d.issueDate || '—',
          DOCUMENT_CONFERENCE_LABELS[d.conferenceStatus],
          `${d.originalFileName || 'Sem anexo'} (${STORAGE_BACKEND_LABELS[d.storageBackend]})`,
          formatFileSize(d.fileSizeBytes),
        ]),
      });
      // @ts-expect-error jspdf-autotable attaches lastAutoTable
      y = pdf.lastAutoTable.finalY + 10;
    }
  }

  // Section 4: Evidences (embed JPEG/PNG when available)
  if (docType === 'dossie_completo' || docType === 'relatorio_fotografico' || docType === 'anexos_tecnicos') {
    ensureSpace(28);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(15, 23, 42);
    pdf.text(`${sectionNum}. Evidências e registros fotográficos`, margin, y);
    y += 6;

    if (evidence.length === 0) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(100, 116, 139);
      pdf.text('Nenhuma evidência selecionada.', margin, y + 4);
      y += 10;
    } else {
      for (let i = 0; i < evidence.length; i += 1) {
        const ev = evidence[i];
        const isImage = Boolean(ev.mimeType && (ev.mimeType.includes('jpeg') || ev.mimeType.includes('png') || ev.mimeType.includes('jpg')));
        ensureSpace(isImage ? 58 : 20);
        pdf.setDrawColor(226, 232, 240);
        pdf.rect(margin, y, usableWidth, isImage ? 50 : 16);

        let embedded = false;
        if (isImage && ev.storagePath && ev.storageBackend !== 'metadata_only') {
          try {
            const blob = await loadOriginalFileBlob({
              storageBackend: ev.storageBackend,
              storagePath: ev.storagePath,
            });
            const dataUrl = await blobToDataUrl(blob);
            const fmt = ev.mimeType?.includes('png') ? 'PNG' : 'JPEG';
            pdf.addImage(dataUrl, fmt, margin + 3, y + 3, 56, 44);
            embedded = true;
          } catch {
            embedded = false;
          }
        }

        const textX = isImage && embedded ? margin + 63 : margin + 3;
        const textWidth = isImage && embedded ? usableWidth - 66 : usableWidth - 6;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(15, 23, 42);
        pdf.text(`Evidência ${String(i + 1).padStart(2, '0')} — ${ev.title}`, textX, y + 7);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.8);
        pdf.setTextColor(71, 85, 105);
        pdf.text(
          `${EVIDENCE_KIND_LABELS[ev.kind]} · ${STATEMENT_NATURE_LABELS[ev.statementNature]} · ${ev.recordedDate || 'Data não informada'}`,
          textX,
          y + 12,
        );
        if (ev.description) {
          pdf.text(pdf.splitTextToSize(ev.description, textWidth), textX, y + 18);
        }
        if (isImage && !embedded) {
          pdf.setTextColor(148, 163, 184);
          pdf.text('Imagem original não disponível neste dispositivo (consulte o pacote ZIP).', textX, y + 40);
        }
        y += isImage ? 55 : 20;
      }
    }
  }

  // Page numbering & running headers
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    pdf.setPage(i);
    if (i > 1) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`${organization.name} · ${property?.code || property?.title || 'Central de Documentos'}`, margin, 11);
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, 13, pageWidth - margin, 13);
    }
    pdf.setDrawColor(226, 232, 240);
    pdf.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    pdf.setFontSize(7.5);
    if (isDemoDossier) {
      pdf.setFillColor(180, 83, 9);
      pdf.rect(0, 0, pageWidth, 8.5, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.6);
      pdf.setTextColor(255, 255, 255);
      pdf.text(DEMO_DOCUMENT_BANNER, pageWidth / 2, 5.7, { align: 'center' });
    }
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      isDemoDossier
        ? `${DEMO_DOCUMENT_BANNER}`
        : 'BaseTécnica — Dossiê Técnico Imobiliário (documento consolidado)',
      margin,
      pageHeight - 8,
    );
    pdf.text(`Página ${i} de ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  return pdf;
}
