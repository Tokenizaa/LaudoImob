/**
 * Crawler da Biblioteca Documental Técnica do LaudoImob.
 *
 * Mecanismo reutilizável (não descartável):
 *  - cadastro de fontes (knowledge_sources)
 *  - descoberta de links (HTTP direto, Firecrawl opcional, Playwright opcional)
 *  - identificação de arquivos PDF, DOCX, XLSX, PPTX e TXT
 *  - download HTTP direto com validação de MIME, tamanho e hash SHA-256
 *  - detecção de duplicidades por hash e retomada de execuções interrompidas
 *  - processamento assíncrono por lotes (knowledge_ingestion_runs + histórico)
 *
 * Segurança: HTTPS apenas, bloqueio de IPs privados/loopback (SSRF),
 * bloqueio de arquivos executáveis/suspeitos, respeito ao robots.txt quando
 * disponível, sem paywalls/autenticação, arquivos originais preservados.
 *
 * O processamento de cada arquivo (extração, fragmentação, embeddings) é
 * injetado via callback para não acoplar o crawler ao pipeline de indexação.
 */

import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  validateSafeOutboundHttpsUrl,
} from './marketResearch.ts';
import {
  createIngestionRun,
  completeIngestionRun,
  getKnowledgeSource,
  recordProcessingHistory,
  upsertKnowledgeDocument,
} from './knowledgeStore.ts';
import type { CrawledFile, CrawlSummary, KnowledgeSource } from '../types/knowledge.ts';
export type { CrawledFile };

const USER_AGENT =
  'LaudoImob/1.0 (crawler documental técnico institucional; coleta de fontes públicas)';
const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_DISCOVERY_PAGES = 40;
const DEFAULT_TIMEOUT_MS = 45_000;

const ALLOWED_EXTENSIONS = [
  '.pdf', '.docx', '.doc', '.xlsx', '.xls', '.pptx', '.ppt', '.txt', '.csv',
];

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
];

// Magias de arquivo para rejeitar executáveis disfarçados e confirmar o tipo real.
const MAGIC_BYTES: Array<{ signature: Buffer; mime: string }> = [
  { signature: Buffer.from('%PDF', 'ascii'), mime: 'application/pdf' },
  { signature: Buffer.from([0x50, 0x4b, 0x03, 0x04]), mime: 'application/zip' },
  {
    signature: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    mime: 'application/ms-office-ole',
  },
];

export interface CrawlerOptions {
  sourceId: string;
  sourceUrl: string;
  executionId?: string;
  batchLimit?: number;
  firecrawlApiKey?: string;
  usePlaywright?: boolean;
}

/* ------------------------------------------------------------------ */
/*  Download e validação                                              */
/* ------------------------------------------------------------------ */

async function safeFetch(url: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const parsed = validateSafeOutboundHttpsUrl(url);
  if (!parsed) {
    throw new Error('URL bloqueada pela política de segurança (SSRF/HTTP inseguro).');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: '*/*',
        'Accept-Encoding': 'gzip, deflate',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readResponseBodyLimited(response: Response, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let received = 0;
  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Resposta sem corpo leitível.');
  }
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const buffer = Buffer.from(value);
    received += buffer.length;
    if (received > maxBytes) {
      throw new Error(`Arquivo excede o limite de ${Math.round(maxBytes / 1024 / 1024)} MB.`);
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function extensionOf(url: string): string {
  try {
    const dot = new URL(url).pathname.lastIndexOf('.');
    if (dot < 0) return '';
    return new URL(url).pathname.slice(dot).toLowerCase();
  } catch {
    return '';
  }
}

function mimeFromExtension(ext: string): string | null {
  const map: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.doc': 'application/msword',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xls': 'application/vnd.ms-excel',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.txt': 'text/plain',
    '.csv': 'text/csv',
  };
  return map[ext] ?? null;
}

function isAllowedExtension(ext: string): boolean {
  return ALLOWED_EXTENSIONS.includes(ext);
}

function isSuspiciousMime(mimeType: string): boolean {
  const lower = (mimeType || '').toLowerCase();
  const dangerous = [
    'application/x-msdownload', 'application/x-executable',
    'application/x-ms-dos-executable', 'text/x-script',
    'application/javascript', 'text/html', 'application/x-sh',
    'application/x-apple-diskimage',
  ];
  return dangerous.includes(lower);
}

function detectMimeByMagic(buffer: Buffer): string | null {
  for (const { signature, mime } of MAGIC_BYTES) {
    if (
      buffer.length >= signature.length &&
      buffer.subarray(0, signature.length).equals(signature)
    ) {
      return mime;
    }
  }
  return null;
}

export async function downloadAndValidate(
  url: string,
  sourcePage: string,
): Promise<CrawledFile> {
  const response = await safeFetch(url);

  const contentType = (response.headers.get('content-type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const ext = extensionOf(url);

  if (contentType.includes('text/html')) {
    throw new Error('URL aponta para uma página HTML, não para um documento baixável.');
  }
  if (isSuspiciousMime(contentType)) {
    throw new Error(`Tipo de conteúdo não permitido: ${contentType || '(indeterminado)'}`);
  }

  const buffer = await readResponseBodyLimited(response, MAX_DOWNLOAD_BYTES);
  const magicMime = detectMimeByMagic(buffer);
  const extMime = isAllowedExtension(ext) ? mimeFromExtension(ext) : null;

  let resolvedMime = contentType || extMime || magicMime || 'application/octet-stream';
  if ((contentType === 'application/octet-stream' || !contentType) && !extMime && !magicMime) {
    throw new Error(`Tipo de arquivo não identificado (extensão ${ext || '(nenhuma)'}).`);
  }
  if (!contentType) resolvedMime = magicMime || extMime!;

  if (!ALLOWED_MIME_TYPES.includes(resolvedMime)) {
    throw new Error(`Tipo de MIME não permitido: ${resolvedMime}.`);
  }
  if (magicMime && extMime && magicMime !== extMime && resolvedMime !== extMime) {
    throw new Error(`Extensão (${ext}) diverge do conteúdo detectado (${magicMime}).`);
  }

  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const baseName = path.basename(new URL(url).pathname) || `documento_${sha256.slice(0, 12)}`;
  const fileName =
    baseName.length > 120 ? `doc_${sha256.slice(0, 12)}${ext}` : baseName;

  return {
    url,
    sourceUrl: sourcePage,
    fileName,
    mimeType: resolvedMime,
    sizeBytes: buffer.length,
    sha256,
    buffer: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer,
  };
}

/* ------------------------------------------------------------------ */
/*  Descoberta de links                                               */
/* ------------------------------------------------------------------ */

function resolveUrl(base: string, href: string): string | null {
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}

function sameHost(a: string, b: string): boolean {
  try {
    return new URL(a).hostname === new URL(b).hostname;
  } catch {
    return false;
  }
}

function extractUrlsFromHtml(html: string, baseUrl: string): string[] {
  const urls: string[] = [];
  const attrRegex = /(?:href|src)\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(html)) !== null) {
    const resolved = resolveUrl(baseUrl, match[1]);
    if (resolved) urls.push(resolved);
  }
  return urls;
}

function isFileUrl(url: string): boolean {
  return isAllowedExtension(extensionOf(url));
}

function isPageUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    return /\.html?$|\/$|^[^.]*$/.test(pathname) || !/\.[a-z0-9]{2,5}$/.test(pathname);
  } catch {
    return false;
  }
}

async function readRobotsTxt(baseUrl: string): Promise<{ disallowed: string[] }> {
  try {
    const parsed = new URL(baseUrl);
    const robotsUrl = `${parsed.origin}/robots.txt`;
    const response = await safeFetch(robotsUrl, 15_000);
    if (!response.ok) return { disallowed: [] };
    const text = await response.text();
    const disallowed: string[] = [];
    let inRelevantGroup = false;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const [key, ...valueParts] = line.split(':');
      const value = valueParts.join(':').trim();
      if (key.toLowerCase() === 'user-agent') {
        inRelevantGroup =
          value === '*' ||
          value.toLowerCase().includes('laudoimob') ||
          value.toLowerCase().includes('bot');
        continue;
      }
      if (!inRelevantGroup) continue;
      if (key.toLowerCase() === 'disallow' && value) {
        disallowed.push(value);
      }
    }
    return { disallowed };
  } catch {
    return { disallowed: [] };
  }
}

function isDisallowed(urlPath: string, disallowed: string[]): boolean {
  return disallowed.some((rule) => urlPath.startsWith(rule));
}

/* ------------------------------------------------------------------ */
/*  Firecrawl (opcional)                                              */
/* ------------------------------------------------------------------ */

async function scrapeWithFirecrawl(
  apiKey: string,
  url: string,
): Promise<{ markdown?: string; links?: string[] }> {
  const parsed = validateSafeOutboundHttpsUrl(url);
  if (!parsed) throw new Error('URL bloqueada para Firecrawl.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetch('https://api.firecrawl.dev/v1/scrape', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: parsed.toString(),
        formats: ['markdown', 'links'],
        onlyMainContent: true,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Firecrawl HTTP ${response.status}`);
    }
    const data = (await response.json()) as {
      success?: boolean;
      data?: { markdown?: string; links?: string[] };
      error?: string;
    };
    if (!data.success) throw new Error(data.error || 'Falha no Firecrawl.');
    return { markdown: data.data?.markdown, links: data.data?.links };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/*  Playwright (opcional, nunca dependência obrigatória de produção) */
/* ------------------------------------------------------------------ */

async function scrapeWithPlaywright(url: string): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const playwright = require('playwright') as { chromium: unknown };
    const browser = await (playwright.chromium as { launch: (o?: unknown) => unknown }).launch({
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const page = await (browser as { newPage: () => unknown }).newPage();
    await (page as { goto: (u: string, o?: unknown) => Promise<unknown> }).goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: DEFAULT_TIMEOUT_MS,
    });
    const content = await (page as { content: () => Promise<string> }).content();
    await (browser as { close: () => Promise<unknown> }).close();
    return content;
  } catch (err) {
    console.warn('[knowledge-crawler] Playwright indisponível ou falhou:', err);
    return null;
  }
}

async function fetchPageHtml(url: string, usePlaywright: boolean): Promise<string> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await safeFetch(url, DEFAULT_TIMEOUT_MS);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) {
        throw new Error(`Conteúdo não é HTML: ${contentType}`);
      }
      return await response.text();
    } catch (err) {
      lastError = err;
    }
  }
  if (usePlaywright) {
    const content = await scrapeWithPlaywright(url);
    if (content) return content;
  }
  throw new Error(lastError instanceof Error ? lastError.message : 'Falha ao buscar a página.');
}

/* ------------------------------------------------------------------ */
/*  Crawler de uma fonte                                              */
/* ------------------------------------------------------------------ */

/**
 * Executa a coleta de uma fonte.
 *
 * @param processDocument - recebe o arquivo baixado, a fonte e o executionId.
 *   Deve retornar { chunksIndexed, skippedDuplicate? } e tratar a gravação
 *   do documento no Storage e no banco (upsert por SHA-256).
 */
export async function crawlSource(
  options: CrawlerOptions,
  processDocument: (
    file: CrawledFile,
    source: KnowledgeSource,
    executionId: string,
  ) => Promise<{ chunksIndexed: number; skippedDuplicate?: boolean }>,
): Promise<CrawlSummary> {
  const {
    sourceId,
    sourceUrl,
    batchLimit = 50,
    firecrawlApiKey,
    usePlaywright = false,
  } = options;
  const executionId = options.executionId || `exec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const source = await getKnowledgeSource(sourceId);
  if (!source) {
    throw new Error(`Fonte não encontrada: ${sourceId}`);
  }

  const errors: Array<{ url: string; error: string }> = [];
  let documentsFound = 0;
  let documentsDownloaded = 0;
  let documentsProcessed = 0;
  let chunksIndexed = 0;
  let skippedDuplicates = 0;

  const run = await createIngestionRun({ source_id: sourceId });

  await recordProcessingHistory({
    execution_id: executionId,
    source_id: sourceId,
    operacao: 'cadastro_fonte',
    resultado: 'sucesso',
    metadados: { executionId, sourceUrl, runId: run.id },
  });

  // Descobrir páginas e arquivos (BFS limitado, mesmo host)
  const visitedPages = new Set<string>();
  const discoveredFiles = new Map<string, string>(); // url -> sourcePage
  const pageQueue: string[] = [sourceUrl];
  const { disallowed } = await readRobotsTxt(sourceUrl);

  while (pageQueue.length > 0 && visitedPages.size < MAX_DISCOVERY_PAGES) {
    const pageUrl = pageQueue.shift()!;
    if (visitedPages.has(pageUrl)) continue;
    const parsedPage = validateSafeOutboundHttpsUrl(pageUrl);
    if (!parsedPage) continue;
    if (isDisallowed(parsedPage.pathname, disallowed)) continue;

    visitedPages.add(pageUrl);

    let html: string;
    try {
      html = await fetchPageHtml(pageUrl, usePlaywright);
    } catch (err) {
      const message = String(err instanceof Error ? err.message : 'erro desconhecido');
      await recordProcessingHistory({
        execution_id: executionId,
        source_id: sourceId,
        operacao: 'descoberta',
        resultado: 'falha',
        erro: message,
        metadados: { url: pageUrl },
      });
      errors.push({ url: pageUrl, error: message });
      continue;
    }

    // Firecrawl enriquece descoberta quando configurado (links da página).
    if (firecrawlApiKey) {
      try {
        const scraped = await scrapeWithFirecrawl(firecrawlApiKey, pageUrl);
        for (const link of scraped.links ?? []) {
          if (sameHost(sourceUrl, link) && isFileUrl(link) && !discoveredFiles.has(link)) {
            discoveredFiles.set(link, pageUrl);
          }
        }
      } catch {
        // Firecrawl falhou: continua com a descoberta HTTP simples.
      }
    }

    const links = extractUrlsFromHtml(html, pageUrl);
    for (const link of links) {
      if (!sameHost(sourceUrl, link)) continue; // escopo institucional da fonte
      if (isFileUrl(link) && !discoveredFiles.has(link)) {
        discoveredFiles.set(link, pageUrl);
      } else if (
        isPageUrl(link) &&
        !visitedPages.has(link) &&
        !pageQueue.includes(link)
      ) {
        pageQueue.push(link);
      }
    }
  }

  documentsFound = discoveredFiles.size;

  // Processar arquivos descobertos (lote limitado por invocação)
  let processedThisRun = 0;
  for (const [fileUrl, sourcePage] of discoveredFiles) {
    if (processedThisRun >= batchLimit) break;
    processedThisRun++;

    let file: CrawledFile;
    try {
      file = await downloadAndValidate(fileUrl, sourcePage);
    } catch (err) {
      const message = String(err instanceof Error ? err.message : 'erro desconhecido');
      await recordProcessingHistory({
        execution_id: executionId,
        source_id: sourceId,
        operacao: 'download',
        resultado: 'falha',
        erro: message,
        tentativas: 1,
        metadados: { url: fileUrl },
      });
      errors.push({ url: fileUrl, error: message });
      continue;
    }
    documentsDownloaded++;

    try {
      const result = await processDocument(file, source, executionId);
      if (result.skippedDuplicate) {
        skippedDuplicates++;
      } else {
        documentsProcessed++;
        chunksIndexed += result.chunksIndexed;
      }
      await recordProcessingHistory({
        execution_id: executionId,
        source_id: sourceId,
        operacao: result.skippedDuplicate ? 'descoberta' : 'indexacao',
        resultado: 'sucesso',
        tentativas: 1,
        metadados: {
          url: fileUrl,
          sha256: file.sha256,
          chunksIndexed: result.chunksIndexed,
          skippedDuplicate: result.skippedDuplicate,
        },
      });
    } catch (err) {
      const message = String(err instanceof Error ? err.message : 'erro desconhecido');
      await recordProcessingHistory({
        execution_id: executionId,
        source_id: sourceId,
        operacao: 'indexacao',
        resultado: 'falha',
        erro: message,
        tentativas: 1,
        metadados: { url: fileUrl },
      });
      errors.push({ url: fileUrl, error: message });
    }
  }

  await completeIngestionRun(run.id, {
    status: errors.length > 0 && documentsProcessed === 0 ? 'falhou' : 'concluido',
    documentos_encontrados: documentsFound,
    documentos_baixados: documentsDownloaded,
    documentos_processados: documentsProcessed,
    trechos_indexados: chunksIndexed,
  });

  return {
    executionId,
    sourceId,
    documentsFound,
    documentsDownloaded,
    documentsProcessed,
    chunksIndexed,
    skippedDuplicates,
    errors,
    resumed: false,
  };
}
