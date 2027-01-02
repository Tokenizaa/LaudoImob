/**
 * Indexação vetorial da Biblioteca Jurídica e Judicial.
 *
 * Executa, para cada arquivo coletado:
 * 1. Extração de texto por formato (PDF/DOCX/HTML/TXT)
 * 2. Fragmentação semântica jurídica (artigo, parágrafo, inciso, alínea)
 * 3. Classificação de temas e ramos do direito
 * 4. Geração de embeddings via NVIDIA NIM apenas com licença explicitamente aprovada e credencial disponível
 * 5. Persistência de trechos em knowledge_legal_chunks
 *
 * Reutiliza extractDocument de knowledgeProcessor.ts e
 * embedTextsWithNvidia de ragEngine.ts.
 */

import {
  DEFAULT_NVIDIA_EMBED_DIMENSIONS,
  DEFAULT_NVIDIA_EMBED_URL,
  embedTextsWithNvidia,
  getKnowledgeEmbeddingModel,
} from './ragEngine.ts';
import { extractDocument, type ExtractedDocument } from './knowledgeProcessor.ts';
import {
  completeLegalIngestionRun,
  createLegalIngestionRun,
  documentExistsByLegalSha256,
  getKnowledgeLegalDocument,
  listKnowledgeLegalChunksByDocument,
  recordLegalProcessingHistory,
  replaceLegalDocumentChunks,
  updateLegalDocumentProcessing,
  upsertKnowledgeLegalDocument,
} from './knowledgeLegalStore.ts';
import type { CrawledFile, KnowledgeSource } from '../types/knowledge.ts';
import type { KnowledgeLegalDocument } from '../types/knowledgeLegal.ts';
import { isKnowledgeLicenseExplicitlyApproved } from './knowledgeLicense.ts';

const EMBED_BATCH = 16;
const EMBED_TIMEOUT_MS = 60_000;

function apiKeyFromEnv(): string | undefined {
  const key = process.env.NVIDIA_API_KEY?.trim();
  return key && !key.startsWith('SUA_') && key.length > 10 ? key : undefined;
}

const ARTIGO_REGEX = /^(?:Art\.?\s*|Artigo\s+)(\d+(?:\.\d+)?(?:[ªº°])?(?:-[A-Z])?)/i;
const PARAGRAFO_REGEX = /^§\s*(\d+(?:[ªº°])?(?:-[A-Z])?)/i;
const PARAGRAFO_UNICO_REGEX = /^Parágrafo\s+único\b/i;
const INCISO_REGEX = /^([IVXLCDM]+)\s*[-–—]\s*/i;
const ALINEA_REGEX = /^([a-z])\)\s*/i;

function extractLegalReference(block: string): {
  artigo?: string | null;
  paragrafo?: string | null;
  inciso?: string | null;
  alinea?: string | null;
  texto: string;
} {
  const trimmed = block.trim();
  const artigoMatch = trimmed.match(ARTIGO_REGEX);
  const paragrafoMatch = trimmed.match(PARAGRAFO_REGEX);
  const incisoMatch = trimmed.match(INCISO_REGEX);
  const alineaMatch = trimmed.match(ALINEA_REGEX);
  return {
    artigo: artigoMatch ? artigoMatch[1] : null,
    paragrafo: paragrafoMatch ? paragrafoMatch[1] : PARAGRAFO_UNICO_REGEX.test(trimmed) ? 'único' : null,
    inciso: incisoMatch ? incisoMatch[1].toUpperCase() : null,
    alinea: alineaMatch ? alineaMatch[1].toLowerCase() : null,
    texto: trimmed,
  };
}

function splitOversizedLegalBlock(block: string, maxChars: number): string[] {
  if (block.length <= maxChars) return [block];
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < block.length) {
    let end = Math.min(cursor + maxChars, block.length);
    if (end < block.length) {
      const window = block.slice(cursor, end);
      const boundary = Math.max(
        window.lastIndexOf('. '),
        window.lastIndexOf('; '),
        window.lastIndexOf(': '),
        window.lastIndexOf(' '),
      );
      if (boundary >= Math.floor(maxChars * 0.65)) end = cursor + boundary + 1;
    }
    const part = block.slice(cursor, end).trim();
    if (part) parts.push(part);
    if (end >= block.length) break;
    cursor = end;
  }
  return parts;
}

function splitInlineArticleBlocks(line: string): string[] {
  const marker = /\bArt(?:igo)?\.?\s*(\d+(?:\.\d+)?(?:[ªº°])?(?:-[A-Z])?)(?=[\s.])/g;
  const matches = [...line.matchAll(marker)];
  if (matches.length === 0) return [line];

  const boundaries: number[] = [];
  let previousNumber: number | null = null;
  for (const match of matches) {
    const start = match.index ?? -1;
    if (start < 0) continue;
    const before = line.slice(0, start).trimEnd();
    const after = line.slice(start + match[0].length).trimStart();
    const number = Number(match[1].replace(/\D/g, ''));
    const isSentenceBoundary = start === 0 || /[.;:)\]]$/.test(before);
    const isArticleBody =
      after.length > 0 &&
      !/^(?:da|do|de|desta|deste|dos|das|no|na|nos|nas|conforme|referido|referida|inciso|§)\b/i.test(after);
    const isSequential =
      previousNumber === null
        ? number > 0 && (number <= 10 || /(?:RESOLVE|CAP[IÍ]TULO|T[IÍ]TULO)\s*:?$/i.test(before))
        : number > previousNumber && number - previousNumber <= 10;

    if (isSentenceBoundary && isArticleBody && isSequential) {
      boundaries.push(start);
      previousNumber = number;
    }
  }

  if (boundaries.length === 0) return [line];
  const blocks: string[] = [];
  for (let index = 0; index < boundaries.length; index += 1) {
    const start = boundaries[index];
    const end = boundaries[index + 1] ?? line.length;
    const block = line.slice(start, end).trim();
    if (block) blocks.push(block);
  }
  const prefix = line.slice(0, boundaries[0]).trim();
  if (prefix) blocks.unshift(prefix);
  return blocks;
}

function splitIntoLegalBlocks(text: string): string[] {
  // HTML extraction preserves paragraph/article boundaries as newlines. Some
  // government crawlers flatten HTML into a single text line, so sequential
  // "Art. N" provisions are also separated when they form article starts.
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((block) => block.replace(/[ \t]+/g, ' ').trim())
    .filter((block) => block.length > 0)
    .flatMap(splitInlineArticleBlocks);
}

/**
 * Fragmenta um documento jurídico em trechos preservando:
 * ordem de leitura, página, artigo, parágrafo, inciso, alínea.
 */
export function chunkLegalDocument(
  extracted: ExtractedDocument,
  options: { documentoTitulo?: string; arquivo?: string } = {},
): Array<{
  pagina: number | null;
  artigo?: string | null;
  paragrafo?: string | null;
  inciso?: string | null;
  alinea?: string | null;
  ordem: number;
  conteudo: string;
  conteudo_estruturado: Record<string, unknown>;
  metadados: Record<string, unknown>;
}> {
  const MAX_CHUNK_CHARS = 1600;
  const CHUNK_OVERLAP_CHARS = 200;
  const chunks: Array<{
    pagina: number | null;
    artigo?: string | null;
    paragrafo?: string | null;
    inciso?: string | null;
    alinea?: string | null;
    ordem: number;
    conteudo: string;
    conteudo_estruturado: Record<string, unknown>;
    metadados: Record<string, unknown>;
  }> = [];
  let ordem = 0;

  for (const page of extracted.paginasExtraidas) {
    let artigoAtual: string | null = null;
    let paragrafoAtual: string | null = null;
    let incisoAtual: string | null = null;
    let alineaAtual: string | null = null;
    let buffer = '';

    const flush = (): void => {
      const trimmed = buffer.trim();
      if (!trimmed) return;
      chunks.push({
        pagina: page.pagina ?? null,
        artigo: artigoAtual,
        paragrafo: paragrafoAtual,
        inciso: incisoAtual,
        alinea: alineaAtual,
        ordem: ordem++,
        conteudo: trimmed,
        conteudo_estruturado: {
          dispositivo: {
            artigo: artigoAtual ?? null,
            paragrafo: paragrafoAtual ?? null,
            inciso: incisoAtual ?? null,
            alinea: alineaAtual ?? null,
          },
          pagina: page.pagina ?? null,
          documento: options.documentoTitulo ?? null,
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
      const texto = secao.texto || '';
      const blocks = splitIntoLegalBlocks(texto).flatMap((block) => splitOversizedLegalBlock(block, MAX_CHUNK_CHARS));
      for (const block of blocks) {
        const ref = extractLegalReference(block);
        const hasPrevious = buffer.length > 0;

        if (ref.artigo && ref.artigo !== artigoAtual && hasPrevious) {
          flush();
          artigoAtual = ref.artigo;
          paragrafoAtual = null;
          incisoAtual = null;
          alineaAtual = null;
        } else if (ref.paragrafo && ref.paragrafo !== paragrafoAtual && hasPrevious) {
          flush();
          paragrafoAtual = ref.paragrafo;
          incisoAtual = null;
          alineaAtual = null;
        } else if (ref.inciso && ref.inciso !== incisoAtual && hasPrevious) {
          flush();
          incisoAtual = ref.inciso;
          alineaAtual = null;
        } else if (ref.alinea && ref.alinea !== alineaAtual && hasPrevious) {
          flush();
          alineaAtual = ref.alinea;
        }

        artigoAtual = ref.artigo ?? artigoAtual;
        paragrafoAtual = ref.paragrafo ?? paragrafoAtual;
        incisoAtual = ref.inciso ?? incisoAtual;
        alineaAtual = ref.alinea ?? alineaAtual;

        const candidate = hasPrevious ? `${buffer}\n${block}` : block;
        if (candidate.length > MAX_CHUNK_CHARS && hasPrevious) {
          const overlap = buffer.slice(-CHUNK_OVERLAP_CHARS);
          flush();
          buffer = overlap;
        }
        buffer = candidate ? (buffer ? `${buffer}\n${block}` : block) : buffer;
        if (buffer.length > MAX_CHUNK_CHARS * 1.5 && block.length > 0) {
          flush();
          buffer = block;
        }
      }
    }
    flush();
  }

  if (chunks.length === 0 && extracted.textoIntegral.trim()) {
    for (const [index, conteudo] of splitOversizedLegalBlock(extracted.textoIntegral.trim(), MAX_CHUNK_CHARS).entries()) {
      chunks.push({
        pagina: 1,
        artigo: null,
        paragrafo: null,
        inciso: null,
        alinea: null,
        ordem: index,
        conteudo,
        conteudo_estruturado: {
          dispositivo: { artigo: null, paragrafo: null, inciso: null, alinea: null },
          pagina: 1,
          documento: options.documentoTitulo ?? null,
          fragmento: index + 1,
        },
        metadados: { metodo: extracted.metodo, arquivo: options.arquivo ?? null },
      });
    }
  }

  return chunks;
}

export function classifyLegalThemes(
  title: string,
  content: string,
  existing: string[] = [],
): string[] {
  const text = `${title} ${content}`.toLowerCase();
  const found = new Set<string>(existing);

  const rules: Record<string, RegExp[]> = {
    propriedade: [/propriedade/, /direito de propriedade/, /imóvel/, /imovel/],
    desapropriacao: [/desapropriação/, /desapropriacao/, /utilidade pública/, /interesse social/],
    pericia: [/perícia/, /pericia/, /perito/, /assistente técnico/],
    laudo: [/laudo/, /laudo pericial/],
    quesitos: [/quesitos/, /quesito/],
    locacao: [/locação/, /locacao/, /inquilinato/, /aluguel/],
    contrato: [/contrato/, /contratos/],
    registro: [/registro de imóveis/, /matrícula/, /cartório/],
    usucapiiao: [/usucapião/, /usucapiiao/],
    servidao: [/servidão/, /servidao/],
    responsabilidade: [/responsabilidade civil/, /dano moral/, /dano material/],
    compra_venda: [/compra e venda/, /compravenda/],
    estatuto_cidade: [/estatuto da cidade/, /10\.257/],
    estatuto_terra: [/estatuto da terra/, /4\.504/],
    lgpd: [/LGPD/, /13\.709/],
    lei_acesso_informacao: [/lei de acesso à informação/, /12\.527/],
    processo_judicial: [/processo judicial/, /ação/, /apelacão/, /recurso/],
    honorarios_periciais: [/honorários periciais/, /honorario pericial/, /remuneração pericial/],
    outro: [],
  };

  for (const [theme, patterns] of Object.entries(rules)) {
    if (found.has(theme)) continue;
    if (patterns.some((re) => re.test(text))) {
      found.add(theme);
    }
  }
  if (found.size === 0) found.add('outro');
  return Array.from(found);
}

function classifyLegalBranches(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  const probes: Array<[string, RegExp]> = [
    ['civil', /direito civil/],
    ['processual_civil', /processo civil|processual/],
    ['administrativo', /direito administrativo/],
    ['constitucional', /direito constitucional/],
    ['tributario', /direito tributário|tributario/],
    ['ambiental', /direito ambiental/],
    ['consumidor', /direito do consumidor|CDC/],
    ['trabalho', /direito do trabalho|CLT/],
    ['outro', /.*/],
  ];
  for (const [name, re] of probes) {
    if (re.test(lower)) found.push(name);
  }
  return found;
}

function detectLegalDocumentType(
  fileName: string,
  text: string,
): 'constitucao' | 'lei' | 'decreto_lei' | 'decreto' | 'medida_provisoria' | 'resolucao' | 'portaria' | 'instrucao_normativa' | 'acordao' | 'decisao_monocratica' | 'súmula' | 'tema' | 'orientacao_jurisprudencial' | 'informativo' | 'processo_judicial' | 'laudo_pericial_judicial' | 'parecer_tecnico' | 'quesitos' | 'impugnacao' | 'esclarecimento' | 'doutrina' | 'outro' {
  const lower = `${fileName} ${text}`.toLowerCase();
  if (/constituição|constituicao/.test(lower)) return 'constitucao';
  if (/lei nº|lei n°|lei [0-9]/.test(lower)) return 'lei';
  if (/decreto-lei/.test(lower)) return 'decreto_lei';
  if (/decreto nº|decreto n°|decreto [0-9]/.test(lower)) return 'decreto';
  if (/medida provisória|medida provisoria|MP [0-9]/.test(lower)) return 'medida_provisoria';
  if (/resolução|resolucao/.test(lower)) return 'resolucao';
  if (/portaria/.test(lower)) return 'portaria';
  if (/instrução normativa|instrucao normativa|IN [0-9]/.test(lower)) return 'instrucao_normativa';
  if (/acórdão|acordao/.test(lower)) return 'acordao';
  if (/decisão monocrática|decisao monocratica/.test(lower)) return 'decisao_monocratica';
  if (/súmula|sumula/.test(lower)) return 'súmula';
  if (/tema [0-9]/.test(lower)) return 'tema';
  if (/orientação jurisprudencial|orientacao jurisprudencial/.test(lower)) return 'orientacao_jurisprudencial';
  if (/informativo/.test(lower)) return 'informativo';
  if (/processo|apelação|apelacao|recurso/.test(lower)) return 'processo_judicial';
  if (/laudo pericial/.test(lower)) return 'laudo_pericial_judicial';
  if (/parecer/.test(lower)) return 'parecer_tecnico';
  if (/quesito/.test(lower)) return 'quesitos';
  if (/impugnação|impugnacao/.test(lower)) return 'impugnacao';
  if (/esclarecimento/.test(lower)) return 'esclarecimento';
  if (/doutrina/.test(lower)) return 'doutrina';
  return 'outro';
}

/**
 * Processa um arquivo baixado pelo crawler até a indexação dos trechos jurídicos.
 * Retorna { chunksIndexed, skippedDuplicate } para o relatório do crawl.
 */
export async function indexLegalDocumentFile(
  file: CrawledFile,
  source: KnowledgeSource,
  executionId: string,
): Promise<{ chunksIndexed: number; skippedDuplicate?: boolean }> {
  const t0 = Date.now();

  const existingId = await documentExistsByLegalSha256(file.sha256);
  if (existingId) {
    const existing = await getKnowledgeLegalDocument(existingId);
    if (existing?.status_processamento === 'revisao_licenca') {
      await recordLegalProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: existingId,
        operacao: 'validacao',
        resultado: 'aviso',
        erro: 'Documento mantido em revisão de licença; a ingestão automática não pode promovê-lo.',
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: { motivo: 'revisao_licenca' },
      });
      return { chunksIndexed: 0, skippedDuplicate: true };
    }
    if (existing?.status_processamento === 'indexado') {
      const persistedChunks = await listKnowledgeLegalChunksByDocument(existingId);
      // Embeddings são opcionais: chunks existentes já tornam o documento pesquisável.
      if (persistedChunks.length > 0) {
        await recordLegalProcessingHistory({
          execution_id: executionId,
          source_id: source.id,
          document_id: existingId,
          operacao: 'descoberta',
          resultado: 'pulado',
          tentativas: 1,
          tempo_processamento_ms: Date.now() - t0,
          metadados: {
            url: file.url,
            motivo: 'sha256_ja_indexado_com_chunks_pesquisaveis',
            chunks: persistedChunks.length,
          },
        });
        return { chunksIndexed: 0, skippedDuplicate: true };
      }

      await recordLegalProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: existingId,
        operacao: 'reprocessamento',
        resultado: 'aviso',
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: {
          motivo: 'reindexacao_obrigatoria',
          chunksExistentes: persistedChunks.length,
          chunksComEmbedding: persistedChunks.filter(
            (chunk) => Array.isArray(chunk.embedding) && chunk.embedding.length > 0,
          ).length,
        },
      });
    }
  }

  // 1. Extração
  let extracted: ExtractedDocument;
  try {
    extracted = await extractDocument(Buffer.from(file.buffer), file.mimeType, file.fileName);
  } catch (err) {
    await recordLegalProcessingHistory({
      execution_id: executionId,
      source_id: source.id,
      operacao: 'extracao',
      resultado: 'falha',
      erro: String(err instanceof Error ? err.message : 'erro desconhecido'),
      tentativas: 1,
      tempo_processamento_ms: Date.now() - t0,
      metadados: { url: file.url, mimeType: file.mimeType },
    });
    throw err;
  }

  const extractedText = extracted.textoIntegral.replace(/\s+/g, ' ').trim();
  if (
    extractedText.length < 120 ||
    /ocorreu um erro.{0,180}conte[uú]do n[aã]o foi encontrado/i.test(extractedText)
  ) {
    await recordLegalProcessingHistory({
      execution_id: executionId,
      source_id: source.id,
      operacao: 'extracao',
      resultado: 'falha',
      erro: 'A fonte retornou uma página de erro ou conteúdo insuficiente; documento não será indexado.',
      tentativas: 1,
      tempo_processamento_ms: Date.now() - t0,
      metadados: { url: file.url, metodo: extracted.metodo, caracteres: extractedText.length },
    });
    throw new Error('A fonte jurídica retornou uma página de erro ou conteúdo insuficiente.');
  }

  await recordLegalProcessingHistory({
    execution_id: executionId,
    source_id: source.id,
    operacao: 'extracao',
    resultado: 'sucesso',
    tentativas: 1,
    tempo_processamento_ms: Date.now() - t0,
    metadados: {
      url: file.url,
      metodo: extracted.metodo,
      paginas: extracted.paginas,
      tamanhoBytes: file.sizeBytes,
    },
  });

  // 2. Fragmentação jurídica
  const chunks = chunkLegalDocument(extracted, {
    documentoTitulo: file.fileName,
    arquivo: file.fileName,
  });

  if (chunks.length === 0) {
    await recordLegalProcessingHistory({
      execution_id: executionId,
      source_id: source.id,
      operacao: 'fragmentacao',
      resultado: 'falha',
      erro: 'A extração jurídica não produziu fragmentos pesquisáveis.',
      tentativas: 1,
      tempo_processamento_ms: Date.now() - t0,
      metadados: { url: file.url, metodo: extracted.metodo, paginas: extracted.paginas },
    });
    throw new Error('Documento jurídico sem conteúdo pesquisável após a extração.');
  }

  // 3. Classificação de temas e ramos do direito
  const temas = classifyLegalThemes(file.fileName, extracted.textoIntegral);
  const ramos = classifyLegalBranches(extracted.textoIntegral);

  // 4. Registro/atualização do documento
  const licenseApproved = isKnowledgeLicenseExplicitlyApproved(source.licenca);
  const licenseStatus = licenseApproved ? 'indexado' : 'revisao_licenca';
  const { document: documentRow } = await upsertKnowledgeLegalDocument({
    source_id: source.id,
    tipo_ato: detectLegalDocumentType(file.fileName, extracted.textoIntegral),
    ementa: undefined,
    titulo: file.fileName,
    autor_orgao: source.instituicao,
    juriscao: 'federal',
    texto_consolidado: false,
    situacao: 'vigente',
    assunto_juridico: temas,
    ramo_direito: ramos,
    url_original: file.url,
    sha256: file.sha256,
    storage_bucket: 'knowledge-documents',
    storage_path: `legal/${source.id}/${file.sha256}_${file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
    tamanho_bytes: file.sizeBytes,
    mime_type: file.mimeType,
    paginas: extracted.paginas,
    condicoes_uso: source.licenca ?? undefined,
    status_processamento: licenseStatus,
  });
  const documentId = documentRow.id;

  // 5. Embeddings (opcional)
  const apiKey = licenseApproved && process.env.KNOWLEDGE_ENABLE_EMBEDDINGS === 'true' ? apiKeyFromEnv() : undefined;
  let embeddingModel: string | null = null;
  let vectors: number[][] | null = null;

  if (!licenseApproved) {
    await recordLegalProcessingHistory({
      execution_id: executionId,
      source_id: source.id,
      document_id: documentId,
      operacao: 'validacao',
      resultado: 'aviso',
      erro: 'Condições de uso/licença não comprovadas; documento retido em revisão e não enviado ao provedor de embeddings.',
      tentativas: 0,
      tempo_processamento_ms: Date.now() - t0,
      metadados: { chunks: chunks.length, condicoesUso: source.licenca ?? null },
    });
  } else if (!apiKey) {
    await recordLegalProcessingHistory({
      execution_id: executionId,
      source_id: source.id,
      document_id: documentId,
      operacao: 'embedding',
      resultado: 'aviso',
      erro: 'KNOWLEDGE_ENABLE_EMBEDDINGS está desativado ou NVIDIA_API_KEY não configurada; documento ficará disponível apenas para busca lexical até a geração dos vetores.',
      tentativas: 0,
      tempo_processamento_ms: Date.now() - t0,
      metadados: { chunks: chunks.length, motivo: 'embedding_desativado_ou_chave_ausente' },
    });
  }

  if (apiKey && chunks.length > 0) {
    try {
      const texts = chunks.map((c) => c.conteudo);
      const result = await embedTextsInBatches(texts, 'passage', apiKey);
      if (
        result.vectors.length !== chunks.length ||
        result.vectors.some((vector) =>
          !Array.isArray(vector) ||
          vector.length !== DEFAULT_NVIDIA_EMBED_DIMENSIONS ||
          vector.some((value) => !Number.isFinite(value)),
        )
      ) {
        throw new Error(`A NVIDIA retornou vetores jurídicos inválidos; eram esperadas ${DEFAULT_NVIDIA_EMBED_DIMENSIONS} dimensões.`);
      }
      vectors = result.vectors;
      embeddingModel = result.model;
      await recordLegalProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: documentId,
        operacao: 'embedding',
        resultado: 'sucesso',
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: { modelo: embeddingModel, vetores: vectors.length, url: file.url },
      });
    } catch (err) {
      await recordLegalProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: documentId,
        operacao: 'embedding',
        resultado: 'falha',
        erro: String(err instanceof Error ? err.message : 'erro desconhecido'),
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: { url: file.url },
      });
    }
  }

  // Preserva a versão jurídica semântica anterior se a nova chamada NVIDIA falhar.
  if (!licenseApproved) {
    const previousChunks = await listKnowledgeLegalChunksByDocument(documentId);
    if (previousChunks.length > 0) {
      await updateLegalDocumentProcessing(documentId, { status_processamento: 'revisao_licenca' });
      return { chunksIndexed: 0, skippedDuplicate: true };
    }
  }

  if (!vectors) {
    const previousChunks = await listKnowledgeLegalChunksByDocument(documentId);
    const previousHasEmbeddings = previousChunks.some(
      (chunk) => Array.isArray(chunk.embedding) && chunk.embedding.length > 0,
    );
    if (previousHasEmbeddings) {
      await recordLegalProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: documentId,
        operacao: 'reprocessamento',
        resultado: 'falha',
        erro: 'Reprocessamento interrompido para preservar os fragmentos jurídicos e embeddings válidos existentes.',
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: { chunksPreservados: previousChunks.length, motivo: 'embedding_novo_indisponivel' },
      });
      throw new Error('Embeddings jurídicos indisponíveis. A versão anterior foi preservada.');
    }
  }

  // 6. Grava trechos
  const chunkInputs = chunks.map((chunk, idx) => ({
    document_id: documentId,
    artigo: chunk.artigo ?? null,
    paragrafo: chunk.paragrafo ?? null,
    inciso: chunk.inciso ?? null,
    alinea: chunk.alinea ?? null,
    pagina: chunk.pagina ?? null,
    ordem: chunk.ordem,
    conteudo: chunk.conteudo,
    conteudo_estruturado: chunk.conteudo_estruturado,
    metadados: chunk.metadados,
    embedding: vectors?.[idx] ?? null,
    embedding_vector: vectors?.[idx] ? `[${vectors[idx].join(',')}]` : null,
    embedding_model: embeddingModel,
  }));
  await replaceLegalDocumentChunks(documentId, chunkInputs);

  await updateLegalDocumentProcessing(documentId, {
    status_processamento: licenseStatus,
    paginas: extracted.paginas,
    indexado_em: new Date().toISOString(),
  });

  await recordLegalProcessingHistory({
    execution_id: executionId,
    source_id: source.id,
    document_id: documentId,
    operacao: 'indexacao',
    resultado: 'sucesso',
    tentativas: 1,
    tempo_processamento_ms: Date.now() - t0,
    metadados: {
      url: file.url,
      chunks: chunkInputs.length,
      embeddings: vectors ? chunkInputs.length : 0,
      modelo: embeddingModel,
    },
  });

  return { chunksIndexed: chunkInputs.length };
}

async function embedTextsInBatches(
  texts: string[],
  inputType: 'query' | 'passage',
  nvidiaApiKey: string,
): Promise<{ model: string; vectors: number[][] }> {
  const model = getKnowledgeEmbeddingModel();
  const allVectors: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH);
    const result = await embedTextsWithNvidia({
      texts: batch.map((t) => t.slice(0, 2000)),
      inputType,
      apiKey: nvidiaApiKey,
      model,
      endpointUrl: DEFAULT_NVIDIA_EMBED_URL,
      timeoutMs: EMBED_TIMEOUT_MS,
    });
    allVectors.push(...result.vectors);
  }
  const dimensions = allVectors[0]?.length ?? 0;
  if (
    allVectors.length !== texts.length ||
    dimensions !== DEFAULT_NVIDIA_EMBED_DIMENSIONS ||
    allVectors.some((vector) =>
      vector.length !== dimensions ||
      vector.some((value) => !Number.isFinite(value)),
    )
  ) {
    throw new Error(`Lotes de embeddings jurídicos retornaram quantidade inconsistente ou dimensão diferente de ${DEFAULT_NVIDIA_EMBED_DIMENSIONS}.`);
  }
  return { model, vectors: allVectors };
}
