import { jsPDF } from 'jspdf';
import {
  FULL_COURSE_META,
  getCategoryMeta,
  type TutorialItem,
} from '../data/tutorialsCatalog';

export interface GeneratedTutorialPdf {
  blob: Blob;
  url: string;
  fileName: string;
  sizeBytes: number;
}

const PAGE_WIDTH = 210; // A4 mm
const PAGE_HEIGHT = 297;
const MARGIN_X = 16;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const FOOTER_LIMIT_Y = PAGE_HEIGHT - 20;

export function getTutorialPdfFileName(tutorial: TutorialItem): string {
  return `laudo-facil-tutorial-${tutorial.id}-v${tutorial.version}.pdf`;
}

function drawFooter(doc: jsPDF, tutorial: TutorialItem, pageNum: number, totalPages: number) {
  doc.setDrawColor(215, 222, 232);
  doc.setLineWidth(0.25);
  doc.line(MARGIN_X, PAGE_HEIGHT - 14, PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Laudo Fácil · BaseTécnica | Versão ${tutorial.version} · Atualizado em ${tutorial.lastUpdatedIso}`,
    MARGIN_X,
    PAGE_HEIGHT - 9,
  );
  doc.text(`Página ${pageNum} de ${totalPages}`, PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 9, {
    align: 'right',
  });
}

function ensureSpace(doc: jsPDF, cursorY: number, neededHeight: number): number {
  if (cursorY + neededHeight <= FOOTER_LIMIT_Y) return cursorY;
  doc.addPage();
  return 20;
}

function writeWrappedText(
  doc: jsPDF,
  text: string,
  x: number,
  cursorY: number,
  maxWidth: number,
  lineHeight: number,
): number {
  const lines = doc.splitTextToSize(text, maxWidth) as string[];
  let y = cursorY;
  for (const line of lines) {
    y = ensureSpace(doc, y, lineHeight);
    doc.text(line, x, y);
    y += lineHeight;
  }
  return y;
}

function writeSectionHeading(doc: jsPDF, title: string, cursorY: number): number {
  let y = ensureSpace(doc, cursorY, 14);
  y += 3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(title, MARGIN_X, y);
  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(0.5);
  doc.line(MARGIN_X, y + 1.8, MARGIN_X + 26, y + 1.8);
  return y + 7.5;
}

/**
 * Builds a complete, structured A4 PDF document for a tutorial using jsPDF.
 * Safe in both browser and Node.js environments (no DOM dependency).
 */
export function buildTutorialPdfDocument(tutorial: TutorialItem): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const category = getCategoryMeta(tutorial.category);

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, PAGE_WIDTH, 38, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 38, PAGE_WIDTH, 2.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(191, 219, 254);
  doc.text('LAUDO FÁCIL · BASETÉCNICA — CENTRAL DE TUTORIAIS', MARGIN_X, 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(
    `Aula ${String(tutorial.order).padStart(2, '0')} · ${tutorial.title}`,
    CONTENT_WIDTH,
  ) as string[];
  doc.text(titleLines.slice(0, 2), MARGIN_X, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  const metaLine = [
    category ? `Categoria: ${category.label}` : '',
    `Duração estimada: ${tutorial.estimatedMinutes} min`,
    `Versão ${tutorial.version}`,
  ]
    .filter(Boolean)
    .join('  |  ');
  doc.text(metaLine, MARGIN_X, 33);

  let y = 49;

  // Objective & Course context box
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  const objectiveLines = doc.splitTextToSize(tutorial.objective, CONTENT_WIDTH - 10) as string[];
  const boxHeight = Math.max(18, 11 + objectiveLines.length * 4.8);
  doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(30, 64, 175);
  doc.text('Objetivo do tutorial', MARGIN_X + 5, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  doc.text(objectiveLines, MARGIN_X + 5, y + 12);
  y += boxHeight + 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  y = writeWrappedText(
    doc,
    `Curso: ${FULL_COURSE_META.title}`,
    MARGIN_X,
    y,
    CONTENT_WIDTH,
    4.6,
  );
  y += 2;

  // Prerequisites
  y = writeSectionHeading(doc, 'Pré-requisitos', y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  for (const prereq of tutorial.prerequisites) {
    y = writeWrappedText(doc, `• ${prereq}`, MARGIN_X + 2, y, CONTENT_WIDTH - 4, 5);
  }
  y += 2;

  // Step-by-step Visual Guide
  y = writeSectionHeading(doc, 'Guia passo a passo', y);
  for (const step of tutorial.visualGuideSteps) {
    y = ensureSpace(doc, y, 28);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);

    const actionLines = doc.splitTextToSize(`Ação: ${step.action}`, CONTENT_WIDTH - 10) as string[];
    const resultLines = doc.splitTextToSize(
      `Resultado esperado: ${step.expectedResult}`,
      CONTENT_WIDTH - 10,
    ) as string[];
    const elementsLine = `Elementos na tela: ${step.uiElements.join(' · ')}`;
    const elemLines = doc.splitTextToSize(elementsLine, CONTENT_WIDTH - 10) as string[];
    const calloutLines = step.callout
      ? (doc.splitTextToSize(`Dica: ${step.callout}`, CONTENT_WIDTH - 10) as string[])
      : [];

    const totalLines =
      actionLines.length + resultLines.length + elemLines.length + calloutLines.length;
    const cardHeight = 14 + totalLines * 4.6 + (calloutLines.length ? 3 : 0);

    y = ensureSpace(doc, y, cardHeight + 3);
    doc.roundedRect(MARGIN_X, y, CONTENT_WIDTH, cardHeight, 1.8, 1.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${step.stepNumber}. ${step.title}`, MARGIN_X + 5, y + 6.5);

    let sy = y + 12;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(71, 85, 105);
    doc.text(elemLines, MARGIN_X + 5, sy);
    sy += elemLines.length * 4.6 + 1;

    doc.setTextColor(30, 41, 59);
    doc.text(actionLines, MARGIN_X + 5, sy);
    sy += actionLines.length * 4.6 + 1;

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(21, 128, 61);
    doc.text(resultLines, MARGIN_X + 5, sy);
    sy += resultLines.length * 4.6;

    if (calloutLines.length > 0) {
      sy += 1.5;
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(30, 64, 175);
      doc.text(calloutLines, MARGIN_X + 5, sy);
    }

    y += cardHeight + 4;
  }

  // Important notes
  if (tutorial.notes.length > 0) {
    y = writeSectionHeading(doc, 'Observações importantes', y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.8);
    doc.setTextColor(51, 65, 85);
    for (const note of tutorial.notes) {
      y = writeWrappedText(doc, `• ${note}`, MARGIN_X + 2, y, CONTENT_WIDTH - 4, 4.9);
      y += 0.8;
    }
    y += 1.5;
  }

  // Troubleshooting
  if (tutorial.troubleshooting.length > 0) {
    y = writeSectionHeading(doc, 'Problemas comuns e soluções', y);
    for (const item of tutorial.troubleshooting) {
      y = ensureSpace(doc, y, 16);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.8);
      doc.setTextColor(180, 83, 9);
      y = writeWrappedText(doc, `Problema: ${item.problem}`, MARGIN_X + 2, y, CONTENT_WIDTH - 4, 4.8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      y = writeWrappedText(doc, `Solução: ${item.solution}`, MARGIN_X + 2, y, CONTENT_WIDTH - 4, 4.8);
      y += 2;
    }
  }

  // Video script status note (transparent & honest)
  y = writeSectionHeading(doc, 'Status do vídeo explicativo', y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  writeWrappedText(
    doc,
    tutorial.videoStatus === 'disponivel'
      ? `Vídeo disponível na Central de Tutoriais (duração estimada: ${tutorial.videoDurationEstimate}).`
      : `Vídeo explicativo em produção (${tutorial.videoDurationEstimate}). O roteiro completo de narração, legendas e destaques cena a cena já está disponível dentro da plataforma na aba "Vídeo / Roteiro".`,
    MARGIN_X,
    y,
    CONTENT_WIDTH,
    4.8,
  );

  // Add page footers on every generated page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    drawFooter(doc, tutorial, i, totalPages);
  }

  return doc;
}

export function generateTutorialPdfBytes(tutorial: TutorialItem): Uint8Array {
  const doc = buildTutorialPdfDocument(tutorial);
  const buffer = doc.output('arraybuffer');
  return new Uint8Array(buffer);
}

export function generateTutorialPdfBlob(tutorial: TutorialItem): GeneratedTutorialPdf {
  const doc = buildTutorialPdfDocument(tutorial);
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  return {
    blob,
    url,
    fileName: getTutorialPdfFileName(tutorial),
    sizeBytes: blob.size,
  };
}

export function downloadTutorialPdf(tutorial: TutorialItem): string {
  const doc = buildTutorialPdfDocument(tutorial);
  const fileName = getTutorialPdfFileName(tutorial);
  doc.save(fileName);
  return fileName;
}
