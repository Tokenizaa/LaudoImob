import * as mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { callNvidiaAgentModel } from './agentNvidiaClient.ts';

export const DOCUMENT_EXTRACTION_VERSION = '1.1.0';
const MAX_TEXT_CHARS = 100_000;
const MAX_VISION_PAGES = 4;

export interface ExtractedDocumentPayload {
  text: string;
  pageCount: number | null;
  images: Array<{ dataUrl: string; detail: 'low' | 'high' }>;
  warnings: string[];
  supported: boolean;
}

export interface DocumentExtractionResult {
  status: 'concluido' | 'revisao_necessaria' | 'nao_suportado';
  extractedText: string;
  structuredData: Record<string, unknown>;
  fieldEvidence: Array<Record<string, unknown>>;
  warnings: string[];
  pageCount: number | null;
  modelName?: string;
  extractorVersion: string;
}

function normalizeText(value: string): string {
  return value.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
}

function toDataUrl(buffer: Buffer, mimeType: string): string {
  return 'data:' + mimeType + ';base64,' + buffer.toString('base64');
}

async function extractPdf(buffer: Buffer): Promise<ExtractedDocumentPayload> {
  // PDF.js avalia DOMMatrix durante o import. Carregue o runtime nativo e
  // instale os globais antes de importar pdf-parse para evitar falha no bootstrap Vercel.
  const { DOMMatrix, ImageData, Path2D, Image } = await import('@napi-rs/canvas');
  const pdfGlobals = globalThis as unknown as Record<string, unknown>;
  pdfGlobals.DOMMatrix ??= DOMMatrix;
  pdfGlobals.ImageData ??= ImageData;
  pdfGlobals.Path2D ??= Path2D;
  pdfGlobals.Image ??= Image;

  const { CanvasFactory } = await import('pdf-parse/worker');
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buffer), CanvasFactory });
  try {
    const result = await parser.getText() as {
      text?: string;
      total?: number;
      pages?: Array<{ num?: number; pageNumber?: number; text?: string }>;
    };
    const pageCount = Number.isFinite(result.total) ? Number(result.total) : result.pages?.length ?? null;
    const pageText = result.pages?.map((page, index) =>
      '[PÁGINA ' + String(page.num ?? page.pageNumber ?? index + 1) + ']\n' + (page.text ?? ''),
    ).join('\n\n');
    let text = normalizeText(pageText || result.text || '');
    const warnings: string[] = [];
    const images: Array<{ dataUrl: string; detail: 'low' | 'high' }> = [];

    if (text.length > MAX_TEXT_CHARS) warnings.push('O texto excedeu o limite de processamento e foi truncado. Confira as páginas finais no original antes de validar a extração.');

    if (text.length < 120 && pageCount && pageCount > 0) {
      try {
        const screenshot = await parser.getScreenshot({
          first: Math.min(pageCount, MAX_VISION_PAGES),
          scale: 1.1,
          imageDataUrl: true,
          imageBuffer: true,
        }) as {
          pages?: Array<{ dataUrl?: string; data?: Buffer | Uint8Array; pageNumber?: number }>;
        };
        for (const page of screenshot.pages ?? []) {
          const dataUrl = page.dataUrl || (page.data
            ? 'data:image/png;base64,' + Buffer.from(page.data).toString('base64')
            : '');
          if (dataUrl.startsWith('data:image/')) images.push({ dataUrl, detail: 'high' });
        }
        if (images.length > 0) {
          warnings.push('O PDF não possui camada de texto suficiente. As páginas iniciais foram encaminhadas para leitura visual assistida; confira os números e citações no original.');
          if (pageCount > MAX_VISION_PAGES) {
            warnings.push(`A leitura visual processou apenas as primeiras ${MAX_VISION_PAGES} de ${pageCount} páginas. As páginas restantes precisam ser conferidas ou processadas em lotes adicionais.`);
          }
        }
      } catch {
        warnings.push('O PDF parece digitalizado, mas não foi possível renderizar páginas para leitura visual.');
      }
    }

    if (!text && images.length === 0) warnings.push('Nenhum texto foi extraído do PDF. A leitura do original precisa ser conferida manualmente.');
    return { text: text.slice(0, MAX_TEXT_CHARS), pageCount, images, warnings, supported: true };
  } finally {
    await parser.destroy();
  }
}

async function extractTextByMime(buffer: Buffer, mimeType: string, fileName: string): Promise<ExtractedDocumentPayload> {
  const extension = fileName.toLowerCase().split('.').pop() || '';
  if (mimeType === 'application/pdf' || extension === 'pdf') return extractPdf(buffer);

  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    extension === 'docx'
  ) {
    const result = await mammoth.extractRawText({ buffer });
    const rawText = normalizeText(result.value);
    const warnings = result.messages.map((message) => message.message).slice(0, 20);
    if (rawText.length > MAX_TEXT_CHARS) warnings.push('O texto excedeu o limite de processamento e foi truncado. Confira o documento original antes de validar a extração.');
    return {
      text: rawText.slice(0, MAX_TEXT_CHARS),
      pageCount: null,
      images: [],
      warnings,
      supported: true,
    };
  }

  if (
    mimeType.includes('spreadsheetml') ||
    mimeType === 'application/vnd.ms-excel' ||
    ['xlsx', 'xls'].includes(extension)
  ) {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const sheets = workbook.SheetNames.map((name) => {
      const sheet = workbook.Sheets[name];
      return '[PLANILHA: ' + name + ']\n' + XLSX.utils.sheet_to_csv(sheet, { FS: ';' });
    });
    const rawText = normalizeText(sheets.join('\n\n'));
    const warnings = rawText.length > MAX_TEXT_CHARS
      ? ['O conteúdo da planilha excedeu o limite de processamento e foi truncado. Confira as abas e linhas finais no original.']
      : [];
    return { text: rawText.slice(0, MAX_TEXT_CHARS), pageCount: null, images: [], warnings, supported: true };
  }

  if (mimeType === 'text/csv' || mimeType === 'text/plain' || ['csv', 'txt', 'tsv'].includes(extension)) {
    const rawText = normalizeText(buffer.toString('utf8').replace(/^\uFEFF/, ''));
    return {
      text: rawText.slice(0, MAX_TEXT_CHARS),
      pageCount: null,
      images: [],
      warnings: rawText.length > MAX_TEXT_CHARS
        ? ['O texto excedeu o limite de processamento e foi truncado. Confira o arquivo original antes de validar a extração.']
        : [],
      supported: true,
    };
  }

  if (mimeType === 'image/jpeg' || mimeType === 'image/png' || ['jpg', 'jpeg', 'png'].includes(extension)) {
    const normalizedMime = mimeType === 'image/png' || extension === 'png' ? 'image/png' : 'image/jpeg';
    return {
      text: '',
      pageCount: 1,
      images: [{ dataUrl: toDataUrl(buffer, normalizedMime), detail: 'high' }],
      warnings: ['Imagem enviada para leitura visual assistida. Todos os campos extraídos permanecem pendentes de conferência humana.'],
      supported: true,
    };
  }

  return {
    text: '',
    pageCount: null,
    images: [],
    warnings: ['Formato não suportado para extração automática. O arquivo original foi preservado.'],
    supported: false,
  };
}

function normalizeEvidenceText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function safeFields(value: unknown, sourceText: string, pageCount: number | null): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) return [];
  const normalizedSource = normalizeEvidenceText(sourceText);
  return value.slice(0, 250).filter((item) => item && typeof item === 'object').map((item) => {
    const field = item as Record<string, unknown>;
    const quote = typeof field.quote === 'string' ? field.quote.slice(0, 1200) : '';
    const page = Number(field.page);
    const pageValid = pageCount === null || (Number.isInteger(page) && page > 0 && page <= pageCount);
    const evidenceVerified = Boolean(quote) && pageValid && normalizedSource.includes(normalizeEvidenceText(quote));
    return {
      key: typeof field.key === 'string' ? field.key.slice(0, 100) : 'campo',
      label: typeof field.label === 'string' ? field.label.slice(0, 160) : 'Campo extraído',
      value: field.value === null || field.value === undefined ? null : String(field.value).slice(0, 2000),
      page: Number.isInteger(page) && page > 0 ? page : null,
      quote,
      confidence: Number.isFinite(Number(field.confidence)) ? Math.max(0, Math.min(1, Number(field.confidence))) : null,
      evidenceVerified,
    };
  });
}

export async function extractPropertyDocument(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  modelExecutor?: typeof callNvidiaAgentModel;
}): Promise<DocumentExtractionResult> {
  const payload = await extractTextByMime(params.buffer, params.mimeType, params.fileName);
  if (!payload.supported) {
    return {
      status: 'nao_suportado',
      extractedText: payload.text,
      structuredData: {},
      fieldEvidence: [],
      warnings: payload.warnings,
      pageCount: payload.pageCount,
      extractorVersion: DOCUMENT_EXTRACTION_VERSION,
    };
  }

  const warnings = [...payload.warnings];
  if (!payload.text && payload.images.length === 0) {
    return {
      status: 'revisao_necessaria',
      extractedText: '',
      structuredData: {},
      fieldEvidence: [],
      warnings,
      pageCount: payload.pageCount,
      extractorVersion: DOCUMENT_EXTRACTION_VERSION,
    };
  }

  const systemInstruction = [
    'Você é um extrator documental técnico para engenharia de avaliações imobiliárias no Brasil.',
    'Extraia somente informações que estejam explicitamente presentes no documento. Nunca estime, complete ou deduza valores ausentes.',
    'Não transforme preço anunciado em valor de transação. Não confunda área de terreno, área construída, área privativa e área total.',
    'Retorne JSON estrito com: documentType, documentNumber, issueDate, referenceDate, propertyAddress, municipality, registrationNumber, ownerNames, areas, propertyTax, restrictions, transcription, fields e warnings.',
    'Cada item de fields deve conter key, label, value, page, quote e confidence (0 a 1).',
    'Para cada campo, copie um trecho curto literal do documento em quote e indique a página. Se não houver trecho literal, use quote=null e page=null.',
    'Se o documento for imagem ou PDF digitalizado, transcreva apenas o que for legível e marque dúvidas em warnings.',
    'Use null para campos ausentes. Não invente CPF, CNPJ, matrícula, endereço, área, datas, valores ou proprietários.',
    'Todos os dados retornados são sugestões pendentes de revisão humana; não afirme conformidade jurídica ou registral.',
  ].join('\n');

  const userPrompt = [
    'Nome do arquivo: ' + params.fileName,
    'Tipo MIME: ' + params.mimeType,
    'Texto extraído deterministicamente:',
    payload.text || '[Sem camada de texto; use as imagens anexadas.]',
    'Responda com o objeto JSON solicitado. Preserve unidades e a distinção entre áreas.',
  ].join('\n\n');

  const modelExecutor = params.modelExecutor ?? callNvidiaAgentModel;
  const model = await modelExecutor({
    systemInstruction,
    userPrompt,
    expectJson: true,
    timeoutMs: 18_000,
    maxTokens: 4096,
    images: payload.images,
  });

  if (model.status !== 'success' || !model.parsedJson) {
    warnings.push(model.error || 'A leitura estruturada por IA não foi concluída.');
    return {
      status: 'revisao_necessaria',
      extractedText: payload.text,
      structuredData: {},
      fieldEvidence: [],
      warnings,
      pageCount: payload.pageCount,
      extractorVersion: DOCUMENT_EXTRACTION_VERSION,
    };
  }

  const parsed = model.parsedJson;
  const transcription = typeof parsed.transcription === 'string' ? normalizeText(parsed.transcription) : '';
  const extractedText = (payload.text || transcription).slice(0, MAX_TEXT_CHARS);
  const fields = safeFields(parsed.fields, payload.text, payload.pageCount);
  const unverifiableCount = fields.filter((field) => field.evidenceVerified !== true).length;
  if (fields.length === 0) warnings.push('Nenhum campo estruturado com evidência foi retornado. Revise o texto extraído e os dados do documento manualmente.');
  if (unverifiableCount > 0) warnings.push(unverifiableCount + ' campo(s) não possuem citação literal verificável no texto extraído; confira o original antes de validar.');

  const structuredData: Record<string, unknown> = {
    documentType: parsed.documentType ?? null,
    documentNumber: parsed.documentNumber ?? null,
    issueDate: parsed.issueDate ?? null,
    referenceDate: parsed.referenceDate ?? null,
    propertyAddress: parsed.propertyAddress ?? null,
    municipality: parsed.municipality ?? null,
    registrationNumber: parsed.registrationNumber ?? null,
    ownerNames: Array.isArray(parsed.ownerNames) ? parsed.ownerNames.slice(0, 30) : [],
    areas: parsed.areas && typeof parsed.areas === 'object' ? parsed.areas : {},
    propertyTax: parsed.propertyTax && typeof parsed.propertyTax === 'object' ? parsed.propertyTax : {},
    restrictions: Array.isArray(parsed.restrictions) ? parsed.restrictions.slice(0, 100) : [],
    transcription: transcription || null,
  };
  if (Array.isArray(parsed.warnings)) {
    warnings.push(...parsed.warnings.filter((item): item is string => typeof item === 'string').slice(0, 30));
  }

  return {
    status: fields.length > 0 && unverifiableCount === 0 ? 'concluido' : 'revisao_necessaria',
    extractedText,
    structuredData,
    fieldEvidence: fields,
    warnings: [...new Set(warnings)].slice(0, 50),
    pageCount: payload.pageCount,
    modelName: model.model,
    extractorVersion: DOCUMENT_EXTRACTION_VERSION,
  };
}
