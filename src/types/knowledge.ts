/**
 * Biblioteca Documental Técnica do LaudoImob.
 *
 * Entidades do acervo de conhecimento técnico compartilhado entre os agentes
 * autorizados da plataforma. Nao duplica as tabelas operacionais dos agentes
 * (agent_workspace_documents, property_documents, etc.): aqui fica o acervo
 * institucional de fontes públicas, manuais, normas, laudos referenciais e
 * estudos acadêmicos que fundamentam as respostas RAG dos agentes.
 */

export type KnowledgeSourceCategory =
  | 'governo_federal'
  | 'governo_estadual'
  | 'governo_municipal'
  | 'ibape_nacional'
  | 'ibape_estadual'
  | 'abnt'
  | 'universidade'
  | 'tribunal'
  | 'entidade_tecnica'
  | 'outra';

export type KnowledgeSourceType =
  | 'portal'
  | 'repositorio'
  | 'biblioteca'
  | 'downloads'
  | 'site_institucional'
  | 'outra';

export type KnowledgeSourceStatus = 'ativa' | 'pausada' | 'inativa' | 'erro';

export type KnowledgeDocumentType =
  | 'laudo_completo'
  | 'laudo_simplificado'
  | 'parecer'
  | 'relatorio'
  | 'manual'
  | 'modelo'
  | 'estudo'
  | 'artigo'
  | 'norma'
  | 'cartilha'
  | 'apresentacao'
  | 'dissertacao'
  | 'tese'
  | 'outro';

export type KnowledgeProcessingStatus =
  | 'recebido'
  | 'baixado'
  | 'processado'
  | 'indexado'
  | 'erro'
  | 'revisao_licenca';

export type KnowledgeOperation =
  | 'cadastro_fonte'
  | 'descoberta'
  | 'download'
  | 'validacao'
  | 'extracao'
  | 'fragmentacao'
  | 'embedding'
  | 'indexacao'
  | 'atualizacao'
  | 'reprocessamento';

export type KnowledgeResult = 'sucesso' | 'falha' | 'aviso' | 'pulado';

export type KnowledgeTheme =
  | 'avaliacao_urbana'
  | 'avaliacao_rural'
  | 'avaliacao_comercial'
  | 'avaliacao_industrial'
  | 'avaliacao_residencial'
  | 'terrenos'
  | 'benfeitorias'
  | 'servidoes'
  | 'valor_locativo'
  | 'comparativo_direto'
  | 'tratamento_por_fatores'
  | 'inferencia_estatistica'
  | 'evolutivo'
  | 'involutivo'
  | 'renda'
  | 'custo'
  | 'pericia_judicial'
  | 'pericia_extrajudicial'
  | 'vistoria'
  | 'inspecao_predial'
  | 'patologias'
  | 'danos_construtivos'
  | 'engenharia_diagnostica'
  | 'art_rrt'
  | 'documentacao_imobiliaria'
  | 'matricula_registro'
  | 'legislação'
  | 'norma_tecnica'
  | 'outro';

export interface KnowledgeSource {
  id: string;
  nome: string;
  instituicao: string;
  url: string;
  categoria: KnowledgeSourceCategory;
  tipo_fonte: KnowledgeSourceType;
  frequencia_verificacao: string;
  ultima_coleta?: string | null;
  situacao: KnowledgeSourceStatus;
  condicoes_acesso?: string | null;
  licenca?: string | null;
  observacoes?: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface KnowledgeSourceCreateInput {
  nome: string;
  instituicao: string;
  url: string;
  categoria: KnowledgeSourceCategory;
  tipo_fonte: KnowledgeSourceType;
  frequencia_verificacao?: string;
  condicoes_acesso?: string;
  licenca?: string;
  observacoes?: string;
}

export interface KnowledgeDocument {
  id: string;
  source_id: string;
  source_nome?: string;
  titulo: string;
  descricao?: string | null;
  autor?: string | null;
  instituicao?: string | null;
  data_publicacao?: string | null;
  versao?: string | null;
  tipo_documental: KnowledgeDocumentType;
  assunto_tecnico: KnowledgeTheme[];
  metodo_avaliacao: string[];
  url_original: string;
  sha256: string;
  storage_bucket: string;
  storage_path: string;
  tamanho_bytes: number;
  mime_type: string;
  paginas?: number | null;
  status_processamento: KnowledgeProcessingStatus;
  condicoes_uso?: string | null;
  indexado_em?: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface KnowledgeDocumentCreateInput {
  source_id: string;
  titulo: string;
  descricao?: string;
  autor?: string;
  instituicao?: string;
  data_publicacao?: string;
  versao?: string;
  tipo_documental: KnowledgeDocumentType;
  assunto_tecnico?: KnowledgeTheme[];
  metodo_avaliacao?: string[];
  url_original: string;
  sha256: string;
  storage_bucket: string;
  storage_path: string;
  tamanho_bytes: number;
  mime_type: string;
  paginas?: number;
  condicoes_uso?: string;
  status_processamento?: KnowledgeProcessingStatus;
}

export interface KnowledgeChunk {
  id: string;
  document_id: string;
  document_titulo?: string;
  pagina?: number | null;
  secao?: string | null;
  subsecao?: string | null;
  ordem: number;
  conteudo: string;
  conteudo_estruturado: Record<string, unknown>;
  metadados: Record<string, unknown>;
  embedding?: number[] | null;
  embeddingVector?: string | null;
  embeddingModel?: string | null;
  criado_em?: string;
}

export interface KnowledgeChunkCreateInput {
  document_id?: string;
  pagina?: number;
  secao?: string | null;
  subsecao?: string | null;
  ordem: number;
  conteudo: string;
  conteudo_estruturado?: Record<string, unknown>;
  metadados?: Record<string, unknown>;
  embedding?: number[] | null;
  embedding_vector?: string | null;
  embedding_model?: string | null;
}

export interface KnowledgeProcessingHistory {
  id: string;
  execution_id?: string | null;
  source_id?: string | null;
  document_id?: string | null;
  operacao: KnowledgeOperation;
  resultado: KnowledgeResult;
  erro?: string | null;
  tentativas: number;
  tempo_processamento_ms?: number | null;
  metadados: Record<string, unknown>;
  criado_em?: string;
}

export interface KnowledgeProcessingHistoryCreateInput {
  execution_id?: string;
  source_id?: string;
  document_id?: string;
  operacao: KnowledgeOperation;
  resultado: KnowledgeResult;
  erro?: string;
  tentativas?: number;
  tempo_processamento_ms?: number;
  metadados?: Record<string, unknown>;
}

export interface KnowledgeIngestionRun {
  id: string;
  source_id?: string | null;
  status: 'em_andamento' | 'concluido' | 'falhou' | 'parcial';
  documentos_encontrados: number;
  documentos_baixados: number;
  documentos_processados: number;
  trechos_indexados: number;
  erro?: string | null;
  iniciado_em?: string;
  finalizado_em?: string | null;
}

export interface KnowledgeIngestionRunCreateInput {
  source_id?: string;
  documentos_encontrados?: number;
  documentos_baixados?: number;
  documentos_processados?: number;
  trechos_indexados?: number;
  erro?: string;
}

export interface CrawledFile {
  url: string;
  sourceUrl: string; // pagina onde o link foi descoberto
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  buffer: ArrayBuffer;
}

export interface KnowledgeSearchOptions {
  query: string;
  tema?: KnowledgeTheme;
  metodo?: string;
  tipo_documental?: KnowledgeDocumentType;
  instituicao?: string;
  sourceId?: string;
  topK?: number;
  excludeErrors?: boolean;
}

export interface KnowledgeSearchResult {
  id: string;
  documentId: string;
  documentTitulo: string;
  instituicao?: string | null;
  versao?: string | null;
  tipoDocumental: KnowledgeDocumentType;
  urlOriginal: string;
  pagina?: number | null;
  secao?: string | null;
  subsecao?: string | null;
  conteudo: string;
  score: number;
  lexicalScore?: number;
  vectorScore?: number;
  fonte?: string;
  metadados?: Record<string, unknown>;
}

export interface CrawlSummary {
  executionId: string;
  sourceId: string;
  documentsFound: number;
  documentsDownloaded: number;
  documentsProcessed: number;
  chunksIndexed: number;
  skippedDuplicates: number;
  errors: Array<{ url: string; error: string }>;
  resumed: boolean;
}

export interface CrawlerOptions {
  sourceId: string;
  sourceUrl: string;
  executionId?: string;
  batchLimit?: number;
  firecrawlApiKey?: string;
  usePlaywright?: boolean;
}
