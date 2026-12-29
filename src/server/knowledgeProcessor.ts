/**
 * Extração e processamento de documentos da Biblioteca Documental Técnica.
 *
 * Suporta PDF (pdf-parse PDFParse, com paginação e tabelas), DOCX (mammoth
 * convertToHtml, tags removidas), XLSX (xlsx, preservação de planilhas),
 * PPTX (jszip, slide a slide via XML) e TXT.
 * A fragmentação é semântica: respeita seções, páginas e ordem original.
 */

import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';

/**
 * Carrega pdf-parse de forma preguiçosa (somente quando um PDF realmente
 * precisar ser processado). Evita que pdfjs-dist (dependencia do pdf-parse)
 * seja carregado durante o bootstrap do servidor em ambientes Node.js
 * (ex: Vercel Functions), onde APIs de navegador como DOMMatrix nao estao
 * disponiveis e causariam ReferenceError ao inicializar a aplicacao.
 */
async function loadPdfParse(): Promise<typeof import('pdf-parse')> {
  return await import('pdf-parse');
}

import type {
  KnowledgeChunkCreateInput,
  KnowledgeTheme,
} from '../types/knowledge.ts';
import { normalizeText } from '../engine/marketResearchEngine.ts';

const MAX_CHUNK_CHARS = 1600;
const CHUNK_OVERLAP_CHARS = 200;

export interface ExtractedPage {
  pagina: number;
  texto: string;
  secoes: Array<{ secao: string | null; subsecao: string | null; texto: string }>;
  tabelas: Array<{ linha: string[]; colunas?: string[] }>;
}

export interface ExtractedDocument {
  paginas: number;
  textoIntegral: string;
  paginasExtraidas: ExtractedPage[];
  metodo: 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'txt';
  metadados: Record<string, unknown>;
}

/* ------------------------------------------------------------------ */
/*  Extratores por formato                                            */
/* ------------------------------------------------------------------ */

export async function extractPdf(buffer: Buffer): Promise<ExtractedDocument> {
  const { PDFParse } = await loadPdfParse();
  const parser = new PDFParse({ data: buffer });
  const data = await parser.getText();
  const textoIntegral: string = data.text || '';
  const pagesFromLib: Array<{ num?: number; text?: string } | null> =
    Array.isArray(data.pages) ? data.pages : [];
  const paginasExtraidas: ExtractedPage[] = pagesFromLib.map((page, index) => {
    const pagina = typeof page?.num === 'number' ? page.num : index + 1;
    const texto: string = typeof page?.text === 'string' ? page.text : '';
    return {
      pagina,
      texto,
      secoes: [{ secao: null, subsecao: null, texto: texto }],
      tabelas: [],
    };
  });
  return {
    paginas: typeof data.total === 'number' ? data.total : paginasExtraidas.length,
    textoIntegral,
    paginasExtraidas,
    metodo: 'pdf',
    metadados: { extractionMethod: 'pdf-parse', hasTextLayer: textoIntegral.length > 0 },
  };
}

export async function extractDocx(buffer: Buffer): Promise<ExtractedDocument> {
  const result = await mammoth.convertToHtml({ buffer });
  const html: string = result.value || '';
  const messages = result.messages || [];

  // Preserva títulos, parágrafos, listas e tabelas para manter a estrutura
  // documental disponível à fragmentação semântica.
  const text = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n\n$1\n\n')
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '$1\n\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<t[dh][^>]*>/gi, ' | ')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const paginasExtraidas: ExtractedPage[] = [
    {
      pagina: 1,
      texto: text,
      secoes: [{ secao: null, subsecao: null, texto: text }],
      tabelas: [],
    },
  ];
  return {
    paginas: 1,
    textoIntegral: text,
    paginasExtraidas,
    metodo: 'docx',
    metadados: {
      extractionMethod: 'mammoth-html-structure-preserving',
      warnings: messages.map((m) => String(m)),
    },
  };
}
export async function extractXlsx(buffer: Buffer): Promise<ExtractedDocument> {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const pages: ExtractedPage[] = [];
  const parts: string[] = [];
  let pagina = 0;
  for (const sheetName of workbook.SheetNames) {
    pagina++;
    const sheet = workbook.Sheets[sheetName];
    const json: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, {
      defval: '',
      blankrows: false,
    });
    const header = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
    const colunas: string[] = [];
    for (let c = header.s.c; c <= header.e.c; c++) {
      const cellAddress = XLSX.utils.encode_cell({ r: header.s.r, c });
      const cell = sheet[cellAddress];
      colunas.push(cell ? String(cell.v) : `coluna_${c + 1}`);
    }
    const linhas: Array<{ linha: string[]; colunas?: string[] }> = json.map((row) => ({
      linha: colunas.map((col) => String(row[col] ?? '')),
      colunas,
    }));
    const texto = [
      `Planilha: ${sheetName}`,
      `Colunas: ${colunas.join(' | ')}`,
      ...linhas.map((l) => l.linha.join(' | ')),
    ].join('\n');
    pages.push({
      pagina,
      texto,
      secoes: [{ secao: sheetName, subsecao: null, texto }],
      tabelas: linhas,
    });
    parts.push(texto);
  }
  return {
    paginas: pagina,
    textoIntegral: parts.join('\n\n'),
    paginasExtraidas: pages,
    metodo: 'xlsx',
    metadados: {
      extractionMethod: 'xlsx',
      sheets: workbook.SheetNames,
    },
  };
}

export async function extractPptx(buffer: Buffer): Promise<ExtractedDocument> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles: Array<{ nome: string; pagina: number }> = [];
  zip.forEach((relativePath: string, _file: unknown) => {
    if (/^ppt\/slides\/slide\d+\.xml$/i.test(relativePath)) {
      const m = relativePath.match(/slide(\d+)\.xml$/i);
      if (m) {
        slideFiles.push({ nome: relativePath, pagina: Number(m[1]) });
      }
    }
  });
  slideFiles.sort((a, b) => a.pagina - b.pagina);

  const pages: ExtractedPage[] = [];
  const parts: string[] = [];
  for (const { nome, pagina } of slideFiles) {
    const xml: string = (await zip.file(nome)?.async('text')) || '';
    const texto = extrairTextoDoXml(xml);
    pages.push({
      pagina,
      texto,
      secoes: [{ secao: `Slide ${pagina}`, subsecao: null, texto }],
      tabelas: [],
    });
    parts.push(`Slide ${pagina}\n${texto}`);
  }
  if (pages.length === 0) {
    pages.push({ pagina: 1, texto: '', secoes: [], tabelas: [] });
  }
  return {
    paginas: pages.length,
    textoIntegral: parts.join('\n\n'),
    paginasExtraidas: pages,
    metodo: 'pptx',
    metadados: { extractionMethod: 'jszip', slides: pages.length },
  };
}


function decodeHtmlEntities(value: string): string {
  const named: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    ordm: 'º', ordf: 'ª', sect: '§', deg: '°', copy: '©', reg: '®',
    mdash: '—', ndash: '–', hellip: '…', ldquo: '“', rdquo: '”',
    lsquo: '‘', rsquo: '’', bull: '•', trade: '™',
    aacute: 'á', agrave: 'à', acirc: 'â', atilde: 'ã', auml: 'ä',
    eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë',
    iacute: 'í', igrave: 'ì', icirc: 'î', iuml: 'ï',
    oacute: 'ó', ograve: 'ò', ocirc: 'ô', otilde: 'õ', ouml: 'ö',
    uacute: 'ú', ugrave: 'ù', ucirc: 'û', uuml: 'ü',
    ccedil: 'ç', ntilde: 'ñ', yacute: 'ý', yuml: 'ÿ',
  };
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_match, code: string) => {
      const point = Number.parseInt(code, 16);
      return Number.isFinite(point) ? String.fromCodePoint(point) : _match;
    })
    .replace(/&#([0-9]+);?/g, (_match, code: string) => {
      const point = Number.parseInt(code, 10);
      return Number.isFinite(point) ? String.fromCodePoint(point) : _match;
    })
    .replace(/&([a-z][a-z0-9]+);/gi, (match, entity: string) => {
      const decoded = named[entity.toLowerCase()];
      if (decoded === undefined) return match;
      return /^[A-Z]/.test(entity) && decoded.length === 1 ? decoded.toUpperCase() : decoded;
    });
}

function decodeHtmlBuffer(buffer: Buffer): { html: string; charset: string } {
  const head = buffer.subarray(0, 8192).toString('latin1');
  const declared = head.match(/(?:charset\s*=\s*["']?\s*)([a-z0-9._-]+)/i)?.[1]?.toLowerCase();
  const charset =
    declared === 'iso-8859-1' || declared === 'latin1' || declared === 'latin-1'
      ? 'windows-1252'
      : declared || 'utf-8';
  try {
    const decoded = new TextDecoder(charset).decode(buffer);
    if (charset === 'utf-8' && decoded.includes('\uFFFD')) {
      const legacyDecoded = new TextDecoder('windows-1252').decode(buffer);
      if (!legacyDecoded.includes('\uFFFD')) {
        return { html: legacyDecoded, charset: 'windows-1252-fallback' };
      }
    }
    return { html: decoded, charset };
  } catch {
    return { html: new TextDecoder('windows-1252').decode(buffer), charset: 'windows-1252-fallback' };
  }
}

export async function extractHtml(buffer: Buffer): Promise<ExtractedDocument> {
  const decoded = decodeHtmlBuffer(buffer);
  const text = decodeHtmlEntities(
    decoded.html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?\s*>/gi, '\n')
      .replace(/<\/(p|div|section|article|li|tr|h[1-6]|table|blockquote|pre|hr)>/gi, '\n\n')
      .replace(/<(p|div|section|article|li|tr|h[1-6]|table|blockquote|pre)[^>]*>/gi, '\n')
      .replace(/<t[dh][^>]*>/gi, ' | ')
      .replace(/<\/t[dh]>/gi, ' | ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\u00a0/g, ' ')
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const paginasExtraidas: ExtractedPage[] = [{
    pagina: 1,
    texto: text,
    secoes: [{ secao: null, subsecao: null, texto: text }],
    tabelas: [],
  }];
  return {
    paginas: 1,
    textoIntegral: text,
    paginasExtraidas,
    metodo: 'txt',
    metadados: {
      extractionMethod: 'html-block-preserving',
      charset: decoded.charset,
      hasText: text.length > 0,
    },
  };
}

export async function extractTxt(buffer: Buffer): Promise<ExtractedDocument> {
  const texto = buffer.toString('utf8');
  return {
    paginas: 1,
    textoIntegral: texto,
    paginasExtraidas: [
      { pagina: 1, texto, secoes: [{ secao: null, subsecao: null, texto }], tabelas: [] },
    ],
    metodo: 'txt',
    metadados: { extractionMethod: 'utf8-decode' },
  };
}

export async function extractDocument(
  buffer: Buffer,
  mimeType: string,
  fileName: string,
): Promise<ExtractedDocument> {
  const ext = fileName.toLowerCase();
  const dot = ext.lastIndexOf('.');
  const extension = dot < 0 ? '' : ext.slice(dot);
  if (mimeType === 'application/pdf' || extension === '.pdf') return extractPdf(buffer);
  const signature = buffer.subarray(0, 1024).toString('utf8').trimStart().toLowerCase();
  const looksLikeHtml = /^(?:<!doctype html|<html|<head|<body)/i.test(signature) || /&(?:nbsp|amp|lt|gt|ordm|ordf);/i.test(signature);
  if (mimeType.toLowerCase().includes('text/html') || extension === '.html' || extension === '.htm' || looksLikeHtml) return extractHtml(buffer);
  if (
    mimeType.includes('wordprocessingml') ||
    extension === '.docx' ||
    (extension === '.doc' && mimeType.includes('msword'))
  ) {
    return extractDocx(buffer);
  }
  if (
    mimeType.includes('spreadsheetml') ||
    mimeType.includes('vnd.ms-excel') ||
    extension === '.xlsx' ||
    extension === '.xls'
  ) {
    return extractXlsx(buffer);
  }
  if (
    mimeType.includes('presentationml') ||
    mimeType.includes('vnd.ms-powerpoint') ||
    extension === '.pptx' ||
    extension === '.ppt'
  ) {
    return extractPptx(buffer);
  }
  return extractTxt(buffer);
}

function extrairTextoDoXml(xml: string): string {
  const texts: string[] = [];
  const regex = /<a:t[^>]*>([\s\S]*?)<\/a:t>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    texts.push(match[1]);
  }
  let texto = texts.join(' ');
  texto = texto.replace(/<[^>]+>/g, ' ');
  return texto.replace(/\s+/g, ' ').trim();
}

/* ------------------------------------------------------------------ */
/*  Detecção de cabeçalhos e fragmentação semântica                   */
/* ------------------------------------------------------------------ */

const HEADING_REGEX = /^(\d{1,3}(?:\.\d{1,3})*\s+|[IVXLCDM]+\.\s+|[A-Z]\.\s+|Artigo\s+\d+|§\s*\d+)/;
const ALL_CAPS_SHORT = /^[A-ZÀ-Ú][A-ZÀ-Ú0-9\s,;:()\-–]{3,70}$/;

function isLikelyHeading(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 90) return false;
  if (/^\s*\d+\s*[\.\-/]\s*\d+\s*$/.test(trimmed)) return false;
  if (HEADING_REGEX.test(trimmed)) return true;
  if (ALL_CAPS_SHORT.test(trimmed) && !/[.?!:]$/.test(trimmed)) return true;
  return false;
}

function splitOversizedBlock(block: string): string[] {
  if (block.length <= MAX_CHUNK_CHARS) return [block];
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < block.length) {
    let end = Math.min(cursor + MAX_CHUNK_CHARS, block.length);
    if (end < block.length) {
      const window = block.slice(cursor, end);
      const boundary = Math.max(
        window.lastIndexOf('. '),
        window.lastIndexOf('; '),
        window.lastIndexOf(': '),
        window.lastIndexOf(' '),
      );
      if (boundary >= Math.floor(MAX_CHUNK_CHARS * 0.65)) {
        end = cursor + boundary + 1;
      }
    }
    const part = block.slice(cursor, end).trim();
    if (part) parts.push(part);
    if (end >= block.length) break;
    cursor = end;
  }
  return parts;
}

function splitIntoBlocks(text: string): string[] {
  return text
    .split(/\r?\n\r?\n|\n\s*\n/)
    .map((b) => b.replace(/\s+/g, ' ').trim())
    .filter((b) => b.length > 0);
}

/**
 * Fragmenta um documento extraído em trechos preservando:
 * ordem de leitura, página, seção/subseção e sobreposição de caractere
 * entre trechos adjacentes para não cortar frases no meio.
 */
export function chunkExtractedDocument(
  extracted: ExtractedDocument,
  options: { documentoTitulo?: string; arquivo?: string } = {},
): KnowledgeChunkCreateInput[] {
  const chunks: KnowledgeChunkCreateInput[] = [];
  let ordem = 0;

  for (const page of extracted.paginasExtraidas) {
    let secaoAtual: string | null = null;
    let subsecaoAtual: string | null = null;
    let buffer = '';

    const flush = (): void => {
      const trimmed = buffer.trim();
      if (!trimmed) return;
      chunks.push({
        pagina: page.pagina,
        secao: secaoAtual ?? null,
        subsecao: subsecaoAtual ?? null,
        ordem: ordem++,
        conteudo: trimmed,
        conteudo_estruturado: {
          tabelas: page.tabelas.slice(0, 5),
          documento: options.documentoTitulo ?? null,
          pagina: page.pagina,
          secao: secaoAtual ?? null,
        },
        metadados: {
          metodo: extracted.metodo,
          arquivo: options.arquivo ?? null,
          extraidoEm: new Date().toISOString(),
        },
      });
      buffer = '';
    };

    for (const secao of page.secoes) {
      if (secao.secao) {
        flush();
        secaoAtual = secao.secao;
        subsecaoAtual = secao.subsecao ?? null;
      }
      const texto = secao.texto || '';
      const blocks = splitIntoBlocks(texto).flatMap((block) => splitOversizedBlock(block));
      for (const block of blocks) {
        const hasPrevious = buffer.length > 0;
        const candidate = hasPrevious ? `${buffer}\n${block}` : block;
        if (isLikelyHeading(block) && block.length < 80 && hasPrevious) {
          flush();
          secaoAtual = block;
          subsecaoAtual = null;
          continue;
        }
        if (candidate.length > MAX_CHUNK_CHARS && hasPrevious) {
          // Captura a sobreposição antes do flush, pois flush zera o buffer.
          const overlap = buffer.slice(-CHUNK_OVERLAP_CHARS);
          flush();
          buffer = overlap;
        }
        buffer = block ? (buffer ? `${buffer}\n${block}` : block) : buffer;
        if (buffer.length > MAX_CHUNK_CHARS * 1.5 && block.length > 0) {
          flush();
          buffer = block;
        }
      }
    }
    flush();
  }

  if (chunks.length === 0 && extracted.textoIntegral.trim()) {
    for (const [index, conteudo] of splitOversizedBlock(extracted.textoIntegral.trim()).entries()) {
      chunks.push({
        pagina: 1,
        secao: undefined,
        subsecao: undefined,
        ordem: index,
        conteudo,
        conteudo_estruturado: {
          tabelas: [],
          documento: options.documentoTitulo ?? null,
          fragmento: index + 1,
        },
        metadados: { metodo: extracted.metodo, arquivo: options.arquivo ?? null },
      });
    }
  }

  return chunks;
}

/**
 * Classifica temas técnicos com base em palavras-chave do texto e título.
 * São temas do domínio de avaliações/perícias (não confirma norma).
 */
export function classifyThemes(
  title: string,
  content: string,
  existing: KnowledgeTheme[] = [],
): KnowledgeTheme[] {
  const text = normalizeText(`${title} ${content}`);
  const found = new Set<KnowledgeTheme>(existing);

  const rules: Record<KnowledgeTheme, RegExp[]> = {
    avaliacao_urbana: [/avalia.?o urbana/, /imovel urbano/, /zona urbana/],
    avaliacao_rural: [/avalia.?o rural/, /imovel rural/, /propriedade rural/],
    avaliacao_comercial: [/avalia.?o comercial/, /imovel comercial/],
    avaliacao_industrial: [/avalia.?o industrial/, /imovel industrial/],
    avaliacao_residencial: [/avalia.?o residencial/, /casa|apartamento/],
    terrenos: [/terreno/, /lote urbano/],
    benfeitorias: [/benfeitoria/],
    servidoes: [/servidao/],
    valor_locativo: [/valor locativo/, /aluguel|locacao/],
    comparativo_direto: [/comparativo direto/, /metodo comparativo/],
    tratamento_por_fatores: [/tratamento por fatores/, /fatores de correcao/],
    inferencia_estatistica: [/inferencia estatistica/, /estatistica/],
    evolutivo: [/metodo evolutivo/],
    involutivo: [/metodo involutivo/],
    renda: [/metodo da renda/, /capitalizacao da renda/],
    custo: [/metodo de custo/, /custo de reproducao/],
    pericia_judicial: [/pericia judicial/],
    pericia_extrajudicial: [/pericia extrajudicial/],
    vistoria: [/vistoria tecnica/],
    inspecao_predial: [/inspecao predial/],
    patologias: [/patologia construtiva/, /patologias/],
    danos_construtivos: [/danos construtivos/],
    engenharia_diagnostica: [/engenharia diagnostica/],
    art_rrt: [/art|rrt/, /anotacao de responsabilidade/],
    documentacao_imobiliaria: [/documentacao imobiliaria/],
    matricula_registro: [/matricula/, /registro de imoveis/],
    legislação: [/lei|decreto|normativo/],
    norma_tecnica: [/abnt|nbr [0-9]/],
    outro: [],
  };

  for (const [theme, patterns] of Object.entries(rules)) {
    const t = theme as KnowledgeTheme;
    if (found.has(t)) continue;
    if (patterns.some((re) => re.test(text))) {
      found.add(t);
    }
  }
  if (found.size === 0) found.add('outro');
  return Array.from(found);
}

export { MAX_CHUNK_CHARS };
