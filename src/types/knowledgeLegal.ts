/**
 * Biblioteca Jurídica e Judicial do LaudoImob.
 *
 * Entidades do acervo de conhecimento jurídico (legislação, jurisprudência,
 * atos normativos, processos públicos) que, juntas com a Biblioteca Documental
 * Técnico-Científica (knowledge.ts), formam o conhecimento integrado da
 * plataforma para fundamentação de laudos, perícias e avaliações.
 *
 * Nao duplica as tabelas existentes (knowledge_*, agent_*, property_*, etc.).
 * Reutiliza a mesma infraestrutura de storage, processamento, embeddings e RAG.
 */

export type KnowledgeLegalSourceCategory =
  | 'legislacao_federal'
  | 'legislacao_estadual'
  | 'legislacao_municipal'
  | 'cnj'
  | 'stf'
  | 'stj'
  | 'trf'
  | 'tj'
  | 'tribunal'
  | 'diario_oficial'
  | 'camara_deputados'
  | 'senado_federal'
  | 'lexml'
  | 'outra';

export type KnowledgeLegalSourceType =
  | 'portal_legislacao'
  | 'portal_tribunal'
  | 'repositorio'
  | 'diario_oficial'
  | 'api_publica'
  | 'site_institucional'
  | 'outra';

export type KnowledgeLegalSourceStatus = 'ativa' | 'pausada' | 'inativa' | 'erro';

export type KnowledgeLegalDocumentType =
  | 'constitucao'
  | 'lei'
  | 'decreto_lei'
  | 'decreto'
  | 'medida_provisoria'
  | 'resolucao'
  | 'portaria'
  | 'instrucao_normativa'
  | 'acordao'
  | 'decisao_monocratica'
  | 'súmula'
  | 'tema'
  | 'orientacao_jurisprudencial'
  | 'informativo'
  | 'processo_judicial'
  | 'laudo_pericial_judicial'
  | 'parecer_tecnico'
  | 'quesitos'
  | 'impugnacao'
  | 'esclarecimento'
  | 'doutrina'
  | 'outro';

export type KnowledgeLegalDocumentStatus =
  | 'vigente'
  | 'revogado'
  | 'parcialmente_revogado'
  | 'alterado'
  | 'historico'
  | 'suspendido';

export type KnowledgeLegalJurisdiction = 'federal' | 'estadual' | 'municipal';

export type KnowledgeLegalOperation =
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

export type KnowledgeLegalResult = 'sucesso' | 'falha' | 'aviso' | 'pulado';

export interface KnowledgeLegalSource {
  id: string;
  nome: string;
  instituicao: string;
  url: string;
  categoria: KnowledgeLegalSourceCategory;
  tipo_fonte: KnowledgeLegalSourceType;
  frequencia_verificacao: string;
  ultima_coleta?: string | null;
  situacao: KnowledgeLegalSourceStatus;
  condicoes_acesso?: string | null;
  licenca?: string | null;
  observacoes?: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface KnowledgeLegalSourceCreateInput {
  nome: string;
  instituicao: string;
  url: string;
  categoria: KnowledgeLegalSourceCategory;
  tipo_fonte: KnowledgeLegalSourceType;
  frequencia_verificacao?: string;
  condicoes_acesso?: string;
  licenca?: string;
  observacoes?: string;
}

export interface KnowledgeLegalDocument {
  id: string;
  source_id: string;
  source_nome?: string;
  numero_ato?: string | null;
  ano_ato?: number | null;
  tipo_ato: KnowledgeLegalDocumentType;
  ementa?: string | null;
  titulo: string;
  autor_orgao?: string | null;
  juriscao: KnowledgeLegalJurisdiction;
  uf?: string | null;
  data_publicacao?: string | null;
  data_vigencia?: string | null;
  texto_consolidado: boolean;
  versao?: string | null;
  situacao: KnowledgeLegalDocumentStatus;
  assunto_juridico: string[];
  ramo_direito: string[];
  numero_processo?: string | null;
  classe_processual?: string | null;
  tribunal?: string | null;
  relator?: string | null;
  data_julgamento?: string | null;
  tipo_decisao?: string | null;
  repercussao_geral: boolean;
  repetitivo: boolean;
  url_original: string;
  sha256: string;
  storage_bucket: string;
  storage_path: string;
  tamanho_bytes: number;
  mime_type: string;
  paginas?: number | null;
  condicoes_uso?: string | null;
  status_processamento: string;
  indexado_em?: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface KnowledgeLegalDocumentCreateInput {
  source_id: string;
  numero_ato?: string;
  ano_ato?: number;
  tipo_ato: KnowledgeLegalDocumentType;
  ementa?: string;
  titulo: string;
  autor_orgao?: string;
  juriscao?: KnowledgeLegalJurisdiction;
  uf?: string;
  data_publicacao?: string;
  data_vigencia?: string;
  texto_consolidado?: boolean;
  versao?: string;
  situacao?: KnowledgeLegalDocumentStatus;
  assunto_juridico?: string[];
  ramo_direito?: string[];
  numero_processo?: string;
  classe_processual?: string;
  tribunal?: string;
  relator?: string;
  data_julgamento?: string;
  tipo_decisao?: string;
  repercussao_geral?: boolean;
  repetitivo?: boolean;
  url_original: string;
  sha256: string;
  storage_bucket: string;
  storage_path: string;
  tamanho_bytes: number;
  mime_type: string;
  paginas?: number;
  condicoes_uso?: string;
  status_processamento?: string;
}

export interface KnowledgeLegalDocumentVersion {
  id: string;
  document_id: string;
  versao: string;
  texto_consolidado: boolean;
  norma_modificadora?: string | null;
  data_publicacao?: string | null;
  url_original?: string | null;
  sha256?: string | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  criado_em?: string;
}

export interface KnowledgeLegalDocumentVersionCreateInput {
  document_id: string;
  versao: string;
  texto_consolidado?: boolean;
  norma_modificadora?: string;
  data_publicacao?: string;
  url_original?: string;
  sha256?: string;
  storage_bucket?: string;
  storage_path?: string;
}

export interface KnowledgeLegalChunk {
  id: string;
  document_id: string;
  document_titulo?: string;
  artigo?: string | null;
  paragrafo?: string | null;
  inciso?: string | null;
  alinea?: string | null;
  capitulo?: string | null;
  secao?: string | null;
  pagina?: number | null;
  ordem: number;
  conteudo: string;
  conteudo_estruturado: Record<string, unknown>;
  metadados: Record<string, unknown>;
  embedding?: number[] | null;
  embeddingVector?: string | null;
  embeddingModel?: string | null;
  criado_em?: string;
}

export interface KnowledgeLegalChunkCreateInput {
  document_id?: string;
  artigo?: string | null;
  paragrafo?: string | null;
  inciso?: string | null;
  alinea?: string | null;
  capitulo?: string | null;
  secao?: string | null;
  pagina?: number | null;
  ordem: number;
  conteudo: string;
  conteudo_estruturado?: Record<string, unknown>;
  metadados?: Record<string, unknown>;
  embedding?: number[] | null;
  embedding_vector?: string | null;
  embedding_model?: string | null;
}

export interface KnowledgeLegalProcessingHistory {
  id: string;
  execution_id?: string | null;
  source_id?: string | null;
  document_id?: string | null;
  operacao: KnowledgeLegalOperation;
  resultado: KnowledgeLegalResult;
  erro?: string | null;
  tentativas: number;
  tempo_processamento_ms?: number | null;
  metadados: Record<string, unknown>;
  criado_em?: string;
}

export interface KnowledgeLegalProcessingHistoryCreateInput {
  execution_id?: string;
  source_id?: string;
  document_id?: string;
  operacao: KnowledgeLegalOperation;
  resultado: KnowledgeLegalResult;
  erro?: string;
  tentativas?: number;
  tempo_processamento_ms?: number;
  metadados?: Record<string, unknown>;
}

export interface KnowledgeLegalIngestionRun {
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

export interface KnowledgeLegalIngestionRunCreateInput {
  source_id?: string;
  documentos_encontrados?: number;
  documentos_baixados?: number;
  documentos_processados?: number;
  trechos_indexados?: number;
  erro?: string;
}

export interface KnowledgeLegalSearchOptions {
  query: string;
  categoria?: KnowledgeLegalSourceCategory;
  tipo_ato?: KnowledgeLegalDocumentType;
  juriscao?: KnowledgeLegalJurisdiction;
  uf?: string;
  tribunal?: string;
  assunto_juridico?: string;
  ramo_direito?: string;
  numero_processo?: string;
  texto_consolidado?: boolean;
  situacao?: KnowledgeLegalDocumentStatus;
  repercussao_geral?: boolean;
  repetitivo?: boolean;
  topK?: number;
}

export interface KnowledgeLegalSearchResult {
  id: string;
  documentId: string;
  documentTitulo: string;
  tipoAto: KnowledgeLegalDocumentType;
  numeroAto?: string | null;
  anoAto?: number | null;
  ementa?: string | null;
  autorOrgao?: string | null;
  juriscao: KnowledgeLegalJurisdiction;
  uf?: string | null;
  dataPublicacao?: string | null;
  dataVigencia?: string | null;
  versao?: string | null;
  situacao: KnowledgeLegalDocumentStatus;
  artigo?: string | null;
  paragrafo?: string | null;
  inciso?: string | null;
  alinea?: string | null;
  pagina?: number | null;
  conteudo: string;
  score: number;
  lexicalScore?: number;
  vectorScore?: number;
  fonte?: string;
  urlOriginal: string;
  metadados?: Record<string, unknown>;
}
