import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { validateReportReadinessForEmission } from './dossierIntelligence.ts';
import {
  MODALITY_LABELS,
  REPORT_STATUS_LABELS,
  SEVERITY_LABELS,
  type CalculationRecord,
  type Client,
  type InspectionFinding,
  type JobPhoto,
  type MarketSample,
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_CONFERENCE_LABELS,
  type Organization,
  type Property,
  type PropertyDocument,
  type TechnicalJob,
  type TechnicalReport,
} from '../types/domain.ts';
import { formatBRL, formatNumber } from '../lib/numberFormat.ts';
import { loadOriginalFileBlob, blobToDataUrl } from '../lib/fileStorage.ts';

export interface PdfBuildPayload {
  organization: Organization;
  job: TechnicalJob;
  report: TechnicalReport;
  client?: Client;
  property?: Property;
  samples: MarketSample[];
  calculations: CalculationRecord[];
  findings: InspectionFinding[];
  photos: JobPhoto[];
  documents?: PropertyDocument[];
  templateSections?: Array<{ id: string; content: string; title: string; required?: boolean }>;
  issued?: boolean;
  loadFileBlob?: (params: { storageBackend: string; storageBucket?: string; storagePath?: string }) => Promise<Blob>;
}

function stablePdfFileId(seed: string): string {
  const hashes = [2166136261, 2246822519, 3266489917, 668265263];
  for (let index = 0; index < seed.length; index += 1) {
    const code = seed.charCodeAt(index);
    for (let slot = 0; slot < hashes.length; slot += 1) {
      hashes[slot] = Math.imul(hashes[slot] ^ (code + slot), 16777619 + slot * 2);
    }
  }
  return hashes.map((hash) => (hash >>> 0).toString(16).padStart(8, '0')).join('').toUpperCase();
}

export async function generateTechnicalReportPdf(payload: PdfBuildPayload): Promise<jsPDF> {
  const { organization, job, report, client, property, samples, calculations, findings, photos, documents = [] } = payload;
  if (payload.issued) {
    if (!client || !property) throw new Error('PDF oficial bloqueado: contratante e imóvel precisam estar vinculados.');
    if (organization.isDemo || job.isDemo || client.isDemo || property.isDemo) throw new Error('PDF oficial bloqueado: o contexto contém dados de demonstração.');
    if (report.status !== 'emitido' && report.status !== 'retificado') {
      throw new Error('PDF oficial bloqueado: o laudo ainda não possui versão emitida ou retificada.');
    }
    const readiness = validateReportReadinessForEmission({
      property, samples, calculations, hasSavedCalculation: calculations.length > 0,
      valuationMethod: job.valuationMethod, modality: job.modality,
      findingsCount: findings.length, photoCount: photos.length,
      sections: (report.sections ?? []).map((section) => ({ id: section.id, title: section.title, content: section.content })),
      templateSections: payload.templateSections,
      referenceDate: job.referenceDate, clientName: client?.name,
      objective: job.objective, purpose: job.purpose,
      responsibleName: report.responsibleName, responsibleCouncil: report.responsibleCouncil,
      artRrtNumber: report.artRrtNumber ?? job.artRrtNumber,
    });
    if (!readiness.ready) throw new Error(`PDF oficial bloqueado: ${readiness.blockers.join(' ')}`);
  }
  // Demonstration records must never enter a real issued valuation report.
  const reportSamples = samples.filter((sample) => !sample.isDemo);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const referenceDate = job.referenceDate || '2000-01-01';
  doc.setCreationDate(`D:${referenceDate.replace(/-/g, '')}120000+00'00'`);
  doc.setFileId(stablePdfFileId(`${report.id}|${report.activeVersion}|${job.id}|${referenceDate}`));
  doc.setProperties({
    title: report.title || job.title,
    subject: `${MODALITY_LABELS[job.modality]} — ${job.code || job.id}`,
    author: report.responsibleName || organization.name,
    creator: 'LaudoImob Deterministic Report Engine 2.1.0',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 18;
  const usableWidth = pageWidth - margin * 2;
  let y = 26;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 24) {
      doc.addPage();
      y = 26;
    }
  };

  // --- Cover / Executive Header Page ---
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, pageWidth, 62, 'F');

  doc.setTextColor(147, 197, 253);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(organization.name.toUpperCase(), margin, 18);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(19);
  const titleLines = doc.splitTextToSize(report.title || job.title, usableWidth);
  doc.text(titleLines, margin, 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(226, 232, 240);
  doc.text(
    `${MODALITY_LABELS[job.modality]}  ·  Status: ${REPORT_STATUS_LABELS[report.status]}  ·  Versão v${report.activeVersion}`,
    margin,
    52,
  );

  y = 78;
  doc.setTextColor(15, 23, 42);

  // Identification table
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    head: [['Ficha de Identificação Técnica', 'Informações Registradas']],
    body: [
      ['Código do Trabalho', job.code || job.id.slice(0, 8).toUpperCase()],
      ['Organização / CNPJ', `${organization.name}${organization.cnpj ? ` — ${organization.cnpj}` : ''}`],
      ['Contratante', client ? `${client.name} (${client.type}${client.document ? ` · ${client.document}` : ''})` : 'Não vinculado'],
      ['Imóvel / Localização', property ? `${property.title} — ${property.city}/${property.state}` : 'Não vinculado'],
      ['Modelo Utilizado', `${report.templateId} · v${report.templateVersion}`],
      ['Referência Normativa', report.normativeEdition || job.normativeEdition || 'Verificar edição vigente'],
      ['Responsável Técnico', `${report.responsibleName || 'A definir'} ${report.responsibleCouncil ? `· ${report.responsibleCouncil}` : ''}`],
      ['ART / RRT', report.artRrtNumber || job.artRrtNumber || 'Não informado'],
      ['Data de Referência', job.referenceDate || 'Não informada — emissão bloqueada'],
    ],
  });

  // @ts-expect-error jspdf-autotable attaches lastAutoTable
  y = doc.lastAutoTable.finalY + 12;

  // Table of Contents
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Sumário Estruturado', margin, y);
  y += 6;
  const sections = report.sections ?? [];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  sections.forEach((sec) => {
    doc.setTextColor(51, 65, 85);
    doc.text(`${sec.number}. ${sec.title}`, margin + 2, y);
    y += 5.2;
  });

  // Notice about native template & draft status
  y += 8;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, usableWidth, 18, 'FD');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const disclaimer =
    'Documento gerado com modelo nativo da plataforma BaseTécnica. Os registros normativos citados correspondem à estrutura técnica de referência — textos integrais das normas ABNT não são reproduzidos. A validação técnica final e a responsabilidade legal pertencem exclusivamente ao profissional habilitado signatário.';
  doc.text(doc.splitTextToSize(disclaimer, usableWidth - 6), margin + 3, y + 6);

  // --- Body Sections ---
  doc.addPage();
  y = 26;

  for (const sec of sections) {
    ensureSpace(28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${sec.number}. ${sec.title}`, margin, y);
    y += 2;    doc.setDrawColor(29, 78, 216);
    doc.setLineWidth(0.5);
    doc.line(margin, y, margin + 28, y);
    y += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const bodyText = sec.content || 'Conteúdo em elaboração.';
    const lines = doc.splitTextToSize(bodyText, usableWidth);
    ensureSpace(lines.length * 4.8 + 4);
    doc.text(lines, margin, y);
    y += lines.length * 4.8 + 4;

    // Auto-insert Property Table
    if (sec.autoSource === 'property_details' && property) {
      ensureSpace(36);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 8.5, cellPadding: 2.5 },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
        head: [['Atributo Técnico', 'Valor', 'Atributo Técnico', 'Valor']],
        body: [
          ['Categoria', property.category === 'urbano' ? 'Urbano' : 'Rural', 'Tipo', property.propertyType],
          ['Área do Terreno', property.landArea ? `${formatNumber(property.landArea)} m²` : '—', 'Área Construída', property.builtArea ? `${formatNumber(property.builtArea)} m²` : '—'],
          ['Área Privativa', property.privateArea ? `${formatNumber(property.privateArea)} m²` : '—', 'Padrão Construtivo', property.constructiveStandard || '—'],
          ['Idade Aparente', property.apparentAge !== undefined ? `${property.apparentAge} anos` : '—', 'Conservação', property.conservationState || '—'],
          ['Matrícula', property.matricula || '—', 'Cartório', property.cartorio || '—'],
          ['Coordenadas', property.latitude && property.longitude ? `${property.latitude.toFixed(5)}, ${property.longitude.toFixed(5)}` : '—', 'Inscrição Imob.', property.inscricaoImobiliaria || '—'],
        ],
      });
      // @ts-expect-error jspdf-autotable attaches lastAutoTable
      y = doc.lastAutoTable.finalY + 8;
    }

    if (sec.autoSource === 'job_client') {
      ensureSpace(34);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 8.5, cellPadding: 2.5 },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
        head: [['Identificação complementar', 'Registro']],
        body: [
          ['Contratante / solicitante', client?.name || job.reviewerName || 'Não informado'],
          ['Finalidade', job.purpose || 'Não informada'],
          ['Objetivo', job.objective || 'Não informado'],
          ['Informações de mercado', job.marketInfo || 'Não informadas'],
          ['Restrições / pressupostos', job.restrictions || 'Não informados'],
          ['Prazo', job.dueDate || 'Não informado'],
        ],
      });
      // @ts-expect-error jspdf-autotable attaches lastAutoTable
      y = doc.lastAutoTable.finalY + 8;
    }

    if (sec.autoSource === 'property_docs') {
      ensureSpace(28);
      if (documents.length > 0) {
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          styles: { fontSize: 8, cellPadding: 2.2 },
          headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
          head: [['Documento', 'Categoria', 'Data', 'Conferência', 'Arquivo']],
          body: documents.map((item) => [
            item.name,
            DOCUMENT_CATEGORY_LABELS[item.category] || item.category,
            item.includedDate || item.issueDate || '—',
            DOCUMENT_CONFERENCE_LABELS[item.conferenceStatus] || item.conferenceStatus,
            item.storageBackend === 'metadata_only' ? 'Sem binário' : item.originalFileName || 'Arquivo anexado',
          ]),
        });
        // @ts-expect-error jspdf-autotable attaches lastAutoTable
        y = doc.lastAutoTable.finalY + 8;
      } else {
        doc.setFontSize(9);
        doc.text('Nenhum documento foi vinculado ao imóvel até a data de geração.', margin, y);
        y += 8;
      }
    }

    if (sec.autoSource === 'inspection_meta') {
      ensureSpace(24);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 8.5, cellPadding: 2.5 },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
        head: [['Dados da inspeção', 'Quantidade / Informação']],
        body: [
          ['Constatações registradas', String(findings.length)],
          ['Fotografias anexadas', String(photos.length)],
          ['Modalidade técnica', MODALITY_LABELS[job.modality]],
          ['Data de referência', job.referenceDate || 'Não informada'],
        ],
      });
      // @ts-expect-error jspdf-autotable attaches lastAutoTable
      y = doc.lastAutoTable.finalY + 8;
    }

    // Auto-insert Market Samples. Native templates and demo drafts use
    // distinct sources so each section renders only its own data.
    if (sec.autoSource === 'samples_and_calc' || sec.autoSource === 'samples') {
      if (reportSamples.length > 0) {
        ensureSpace(34);
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          styles: { fontSize: 8, cellPadding: 2.2 },
          headStyles: { fillColor: [29, 78, 216], textColor: [255, 255, 255] },
          head: [['Cód.', 'Fonte', 'Tipo', 'Área (m²)', 'Preço Total', 'Unit. (R$/m²)', 'Situação']],
          body: reportSamples.map((sample) => [
            sample.code,
            sample.source.slice(0, 22) + (sample.snapshotSha256 ? '\nSHA-256: ' + sample.snapshotSha256.slice(0, 12) : ''),
            sample.transactionType === 'transacao' ? 'Trans.' : 'Oferta',
            formatNumber(sample.area),
            formatBRL(sample.totalPrice),
            formatBRL(sample.area > 0 ? sample.totalPrice / sample.area : 0),
            sample.excluded ? 'Excluída' : 'Válida',
          ]),
        });
        // @ts-expect-error jspdf-autotable attaches lastAutoTable
        y = doc.lastAutoTable.finalY + 7;
      }
    }

    // Auto-insert the saved valuation calculation in its own section.
    if (sec.autoSource === 'samples_and_calc' || sec.autoSource === 'calculations') {
      const latestCalc = [...calculations].sort((a, b) => b.versionNumber - a.versionNumber)[0];
      if (latestCalc) {
        const resultData = latestCalc.results ?? {};
        const predictionInterval = resultData.predictionInterval80 as { min?: number; max?: number } | undefined;
        ensureSpace(32);
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          styles: { fontSize: 8.5, cellPadding: 2.5 },
          headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
          head: [['Parâmetro / Memória de Cálculo', 'Versão v' + latestCalc.versionNumber + ' — ' + latestCalc.modelName]],
          body: [
            ['Valor Total Estimado', formatBRL(latestCalc.estimatedValue)],
            ['Valor Unitário Estimado', latestCalc.estimatedUnitValue ? formatBRL(latestCalc.estimatedUnitValue) + '/m²' : '—'],
            ['Intervalo de Confiança 80% da média', latestCalc.minInterval80 && latestCalc.maxInterval80 ? formatBRL(latestCalc.minInterval80) + ' a ' + formatBRL(latestCalc.maxInterval80) : '—'],
            ['Intervalo de Predição Individual 80%', predictionInterval?.min !== undefined && predictionInterval?.max !== undefined ? formatBRL(predictionInterval.min) + ' a ' + formatBRL(predictionInterval.max) : '—'],
            ['Amostras válidas / excluídas', resultData.validSamplesCount !== undefined ? String(resultData.validSamplesCount) + ' / ' + String(resultData.excludedSamplesCount ?? 0) : 'Não aplicável'],
            ['R² / R² Ajustado', latestCalc.rSquared !== undefined ? latestCalc.rSquared.toFixed(4) + ' / ' + (latestCalc.adjustedRSquared ?? 0).toFixed(4) : 'Não aplicável'],
            ['Estatística F', latestCalc.fStatistic !== undefined ? formatNumber(latestCalc.fStatistic, 4) : 'Não aplicável'],
            ['Erro padrão', latestCalc.stdError !== undefined ? formatBRL(latestCalc.stdError) : 'Não aplicável'],
            ['Enquadramento Indicativo', latestCalc.framingGrade || 'Sujeito à validação técnica'],
            ['Precisão', latestCalc.precisionGrade || '—'],
            ['Hash da entrada', String(latestCalc.parameters?.inputHash || latestCalc.parameters?.hash || 'Não registrado')],
          ],
        });
        // @ts-expect-error jspdf-autotable attaches lastAutoTable
        y = doc.lastAutoTable.finalY + 8;

        const parameterData = latestCalc.parameters ?? {};
        const formulaTrace = Array.isArray(resultData.formulaTrace)
          ? resultData.formulaTrace.filter((item): item is string => typeof item === 'string')
          : [];
        const scalarParameters = Object.entries(parameterData).filter(([key, value]) =>
          !['hash', 'inputHash', 'sampleSnapshot', 'factors'].includes(key) &&
          (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'),
        );
        if (scalarParameters.length > 0) {
          ensureSpace(24);
          autoTable(doc, {
            startY: y,
            margin: { left: margin, right: margin },
            styles: { fontSize: 8, cellPadding: 2.2 },
            headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255] },
            head: [['Premissa de entrada', 'Valor registrado']],
            body: scalarParameters.map(([key, value]) => [key, String(value)]),
          });
          // @ts-expect-error jspdf-autotable attaches lastAutoTable
          y = doc.lastAutoTable.finalY + 7;
        }

        const factorRows = Array.isArray(parameterData.factors)
          ? parameterData.factors.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
          : [];
        if (factorRows.length > 0) {
          const sampleCodes = new Map(reportSamples.map((sample) => [sample.id, sample.code]));
          ensureSpace(24);
          autoTable(doc, {
            startY: y,
            margin: { left: margin, right: margin },
            styles: { fontSize: 7.5, cellPadding: 2 },
            headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255] },
            head: [['Amostra', 'Fator de oferta', 'Justificativa técnica', 'Fator localização', 'Fator conservação', 'Fator área']],
            body: factorRows.map((factor) => [
              sampleCodes.get(String(factor.id)) || String(factor.id || '—'),
              formatNumber(Number(factor.factorOffer ?? 1)),
              String(factor.factorOfferJustification || 'Não registrada'),
              formatNumber(Number(factor.factorLocation ?? 1)),
              formatNumber(Number(factor.factorConservation ?? 1)),
              formatNumber(Number(factor.factorArea ?? 1)),
            ]),
          });
          // @ts-expect-error jspdf-autotable attaches lastAutoTable
          y = doc.lastAutoTable.finalY + 7;
        }

        const coefficients = Array.isArray(resultData.coefficients)
          ? resultData.coefficients.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
          : [];
        if (coefficients.length > 0) {
          ensureSpace(24);
          autoTable(doc, {
            startY: y,
            margin: { left: margin, right: margin },
            styles: { fontSize: 7.8, cellPadding: 2 },
            headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255] },
            head: [['Variável', 'Coeficiente', 'Erro padrão', 'Estatística t', 'Significativo a 90%']],
            body: coefficients.map((coefficient) => [
              String(coefficient.name ?? '—'),
              formatNumber(Number(coefficient.estimate ?? 0), 5),
              formatNumber(Number(coefficient.stdError ?? 0), 5),
              formatNumber(Number(coefficient.tStatistic ?? 0), 4),
              coefficient.significantAt90 === true ? 'Sim' : 'Não',
            ]),
          });
          // @ts-expect-error jspdf-autotable attaches lastAutoTable
          y = doc.lastAutoTable.finalY + 7;
        }

        const residuals = Array.isArray(resultData.residuals)
          ? resultData.residuals.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
          : [];
        if (residuals.length > 0) {
          ensureSpace(24);
          autoTable(doc, {
            startY: y,
            margin: { left: margin, right: margin },
            styles: { fontSize: 7.2, cellPadding: 1.8 },
            headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255] },
            head: [['Amostra', 'Observado (R$/m²)', 'Previsto (R$/m²)', 'Resíduo', 'Resíduo padronizado', 'Atípico']],
            body: residuals.map((residual) => [
              String(residual.code ?? '—'),
              formatBRL(Number(residual.observed ?? 0)),
              formatBRL(Number(residual.predicted ?? 0)),
              formatBRL(Number(residual.residual ?? 0)),
              formatNumber(Number(residual.standardizedResidual ?? 0), 4),
              residual.isOutlier === true ? 'Sim' : 'Não',
            ]),
          });
          // @ts-expect-error jspdf-autotable attaches lastAutoTable
          y = doc.lastAutoTable.finalY + 7;
        }

        if (formulaTrace.length > 0) {
          ensureSpace(18);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(15, 23, 42);
          doc.text('Rastreabilidade das fórmulas e etapas', margin, y);
          y += 5;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.8);
          doc.setTextColor(51, 65, 85);
          for (const line of formulaTrace) {
            const wrapped = doc.splitTextToSize('• ' + line, usableWidth);
            ensureSpace(wrapped.length * 4 + 2);
            doc.text(wrapped, margin, y);
            y += wrapped.length * 4 + 2;
          }
        }

        if (latestCalc.warnings?.length) {
          ensureSpace(16);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(153, 27, 27);
          doc.text('Alertas técnicos registrados', margin, y + 4);
          y += 8;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.8);
          for (const warning of latestCalc.warnings) {
            const wrapped = doc.splitTextToSize('• ' + warning, usableWidth);
            ensureSpace(wrapped.length * 4 + 2);
            doc.text(wrapped, margin, y);
            y += wrapped.length * 4 + 2;
          }
        }
        y += 4;
      }
    }

    // Auto-insert Findings Table
    if ((sec.autoSource === 'findings' || sec.autoSource === 'inspection_meta') && findings.length > 0) {
      ensureSpace(30);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        styles: { fontSize: 8, cellPadding: 2.3 },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
        head: [['Item', 'Ambiente / Elemento', 'Tipo', 'Natureza', 'Sev.', 'Descrição']],
        body: findings.map((f, idx) => [
          `#${f.number ?? idx + 1}`,
          `${f.room}\n${f.element}`,
          f.category,
          f.statementType === 'hipotese' ? 'Hipótese' : 'Constatação',
          SEVERITY_LABELS[f.severity],
          f.description,
        ]),
      });
      // @ts-expect-error jspdf-autotable attaches lastAutoTable
      y = doc.lastAutoTable.finalY + 8;
    }

    // Auto-insert Photo Annex
    if (sec.autoSource === 'photos' && photos.length > 0) {
      for (const p of photos) {
        ensureSpace(72);
        doc.setDrawColor(226, 232, 240);
        doc.rect(margin, y, usableWidth, 62);
        let imageDataUrl: string | undefined;
        // Nova foto com arquivo no Storage: carrega o binario e converte para data URL.
        if (p.storagePath && p.storageBackend !== 'metadata_only') {
          try {
            const blob = await (payload.loadFileBlob ?? loadOriginalFileBlob)({
              storageBackend: p.storageBackend,
              storagePath: p.storagePath,
            });
            imageDataUrl = await blobToDataUrl(blob);
          } catch {
            imageDataUrl = undefined;
          }
        } else if (p.dataUrl && p.dataUrl.startsWith('data:image/')) {
          // Registro legado com dataUrl (Base64) — mantido para compatibilidade.
          imageDataUrl = p.dataUrl;
        }
        if (imageDataUrl) {
          try {
            const fmt = imageDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
            const imageProps = doc.getImageProperties(imageDataUrl);
            const maxWidth = 72;
            const maxHeight = 54;
            const ratio = imageProps.width / imageProps.height;
            const imageWidth = ratio > maxWidth / maxHeight ? maxWidth : maxHeight * ratio;
            const imageHeight = ratio > maxWidth / maxHeight ? maxWidth / ratio : maxHeight;
            const imageX = margin + 4 + (maxWidth - imageWidth) / 2;
            const imageY = y + 4 + (maxHeight - imageHeight) / 2;
            doc.addImage(imageDataUrl, fmt, imageX, imageY, imageWidth, imageHeight);
          } catch {
            doc.setFontSize(8);
            doc.text('[Imagem não renderizável]', margin + 12, y + 32);
          }
        } else {
          doc.setFontSize(8);
          doc.text('[Arquivo da foto não disponível]', margin + 12, y + 32);
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`Foto ${String(p.number ?? 0).padStart(2, '0')} — ${p.room}`, margin + 82, y + 12);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(51, 65, 85);
        doc.text(doc.splitTextToSize(p.caption, usableWidth - 88), margin + 82, y + 20);
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`Data do registro: ${p.takenDate || 'Não informada'}`, margin + 82, y + 52);
        y += 68;
      }
    }

    // Conclusion block highlight
    if (sec.autoSource === 'conclusion' && report.conclusions) {
      ensureSpace(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      const conclLines = doc.splitTextToSize(report.conclusions, usableWidth - 6);
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, usableWidth, conclLines.length * 4.8 + 8, 'F');
      doc.text(conclLines, margin + 3, y + 6);
      y += conclLines.length * 4.8 + 12;
    }

    y += 4;
  }

  // Signature block
  ensureSpace(32);
  y += 10;
  doc.setDrawColor(100, 116, 139);
  doc.line(margin + 25, y + 12, pageWidth - margin - 25, y + 12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(report.responsibleName || 'Responsável Técnico', pageWidth / 2, y + 17, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${report.responsibleCouncil || 'CREA/CAU'}${report.artRrtNumber ? ` · ART/RRT: ${report.artRrtNumber}` : ''}`,
    pageWidth / 2,
    y + 22,
    { align: 'center' },
  );

  // Headers & Footers with page numbering on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    if (i > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`${organization.name}  ·  ${job.code || job.title.slice(0, 40)}`, margin, 12);
      doc.text(`${REPORT_STATUS_LABELS[report.status]} · v${report.activeVersion}`, pageWidth - margin, 12, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, 14, pageWidth - margin, 14);
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Modelo ${report.templateId} v${report.templateVersion}  ·  ${report.normativeEdition || ''}`.slice(0, 92),
      margin,
      pageHeight - 9,
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - margin, pageHeight - 9, { align: 'right' });

    if (!payload.issued || report.status === 'rascunho' || report.status === 'em_revisao') {
      doc.setTextColor(226, 232, 240);
      doc.setFontSize(42);
      doc.setFont('helvetica', 'bold');
      const watermark = payload.issued
        ? (report.status === 'rascunho' ? 'RASCUNHO' : 'EM REVISÃO')
        : 'MINUTA — NÃO EMITIDO';
      doc.text(watermark, pageWidth / 2, pageHeight / 2, { align: 'center', angle: 35 });
    }
  }

  return doc;
}
