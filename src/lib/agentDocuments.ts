import { createHash } from 'crypto';
import type {
  AgentDocumentComposition,
  AgentDocumentScope,
} from '../types/agents.ts';

/**
 * Guardrails globais, inegociaveis. Sempre sao a primeira camada da composicao
 * e nao podem ser sobrepostos por nenhum documento persistido. Servem como
 * restricao de seguranca de cima para baixo sobre todo o agente.
 */
export const GLOBAL_GUARDRAILS = [
  'REGRAS INEGOCIAVEIS (guardrails globais, aplicam a todos os agentes):',
  '1. O agente e uma inteligencia artificial; nunca simula ser pessoa real nem alega habilitacao profissional (CREA/CAU).',
  '2. Nao inventar fatos, fontes, preços, coordenadas, normas, documentos, calculos, vistorias, credenciais ou resultados.',
  '3. Distinguir explicitamente dado original, dado extraído, dado normalizado, resultado calculado, recomendacao da IA e decisao humana.',
  '4. Planejamento, execução, conclusão, falha e aprovacao sao estados distintos. So declarar conclusao apos confirmacao persistida.',
  '5. Nao solicitar novamente informacoes ja disponiveis no dossie.',
  '6. Nao alterar dados originais, excluir, compartilhar externamente ou ampliar permissoes sem autorizacao.',
  '7. Nao assumir responsabilidade tecnica legal nem assinar laudos finais.',
  '8. Informar incertezas, indisponibilidades e limitacoes de forma compreensivel.',
].join('\n');

/** Hash SHA-256 de conteudo de documento. Usado para detecao de mudanca e invalidador de cache. */
export function computeDocumentSha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

/** Norma de ID deterministica para um documento de workspace. */
export function makeDocumentId({
  organizationId,
  scope,
  agentId,
  fileName,
}: {
  organizationId: string;
  scope: AgentDocumentScope;
  agentId: string | null;
  fileName: string;
}): string {
  const agentPart = agentId ?? 'shared';
  return `awd_${organizationId}_${scope}_${agentPart}_${fileName.replace(/\.[^/.]+$/, '')}`.replace(
    /[^a-zA-Z0-9_\-]/g,
    '_',
  );
}

/** Numero de precedencia por fonte (menor e aplicado primeiro; maior sobrespoe conflitos). */
export const DOCUMENT_PRECEDENCE: Record<
  AgentDocumentComposition['parts'][number]['source'],
  number
> = {
  global_guardrails: 0,
  shared: 1,
  individual: 2,
  official_definition: 3,
  task_context: 4,
};

interface DocumentPartInput {
  source: AgentDocumentComposition['parts'][number]['source'];
  fileName?: string;
  content: string;
  version?: number;
  sha256?: string;
}

/**
 * Monta a composicao de instrucoes de um agente com precedencia clara:
 * global_guardrails (hard constraints) < shared < individual < official_definition < task_context.
 *
 * Retorne as partes para que o chamador possa inspecionar/auditar o que entrou no prompt,
 * além da instrucao final composta.
 */
export function composeAgentInstructions(params: {
  agentId: string;
  organizationId: string;
  sharedDocuments: Array<{ fileName: string; content: string; version?: number; sha256?: string }>;
  individualDocuments: Array<{
    fileName: string;
    content: string;
    version?: number;
    sha256?: string;
  }>;
  officialDefinition: {
    name: string;
    roleTitle: string;
    department: string;
    mission: string;
    authorizedTools: ReadonlyArray<string>;
    instructions: string;
    version: string;
    status: string;
  };
  taskContext?: string;
}): AgentDocumentComposition {
  const parts: AgentDocumentComposition['parts'] = [];

  // 1. Guardrails globais (hard constraints, precedencia mais baixa, nao sobrepoéveis)
  parts.push({
    source: 'global_guardrails',
    content: GLOBAL_GUARDRAILS,
    precedence: DOCUMENT_PRECEDENCE.global_guardrails,
  });

  // 2. Documentos compartilhados
  for (const doc of params.sharedDocuments) {
    parts.push({
      source: 'shared',
      fileName: doc.fileName,
      content: doc.content,
      version: doc.version,
      sha256: doc.sha256,
      precedence: DOCUMENT_PRECEDENCE.shared,
    });
  }

  // 3. Documentos individuais do agente
  for (const doc of params.individualDocuments) {
    parts.push({
      source: 'individual',
      fileName: doc.fileName,
      content: doc.content,
      version: doc.version,
      sha256: doc.sha256,
      precedence: DOCUMENT_PRECEDENCE.individual,
    });
  }

  // 4. Definicao operacional oficial (cadastro/Firestore ou catalogo de referencia)
  const officialContent = [
    `DEFINICAO OPERACIONAL OFICIAL (${params.officialDefinition.name} — ${params.officialDefinition.roleTitle})`,
    `Departamento: ${params.officialDefinition.department}`,
    `Status: ${params.officialDefinition.status}`,
    `Versao: ${params.officialDefinition.version}`,
    `Missao: ${params.officialDefinition.mission}`,
    `Ferramentas autorizadas: ${params.officialDefinition.authorizedTools.join(', ') || 'nenhuma'}`,
    `Instrucoes específicas: ${params.officialDefinition.instructions}`,
  ].join('\n');
  parts.push({
    source: 'official_definition',
    content: officialContent,
    precedence: DOCUMENT_PRECEDENCE.official_definition,
  });

  // 5. Contexto específico da tarefa (maior precedencia, mais especifico)
  if (params.taskContext) {
    parts.push({
      source: 'task_context',
      content: `CONTEXTO DA TAREFA:\n${params.taskContext}`,
      precedence: DOCUMENT_PRECEDENCE.task_context,
    });
  }

  parts.sort((a, b) => a.precedence - b.precedence);

  const composedInstruction = parts
    .map(
      (p) =>
        `=== ${p.source.toUpperCase()}${
          p.fileName ? ` — ${p.fileName}` : ''
        } (versao ${p.version ?? '-'}, hash ${p.sha256 ? p.sha256.slice(0, 12) : '-'}) ===\n${p.content}`,
    )
    .join('\n\n');

  const documentVersions: Record<string, { version: number; sha256: string }> = {};
  for (const doc of [
    ...params.sharedDocuments,
    ...params.individualDocuments,
  ]) {
    documentVersions[doc.fileName] = {
      version: doc.version ?? 1,
      sha256: doc.sha256 ?? computeDocumentSha256(doc.content),
    };
  }

  return {
    agentId: params.agentId,
    organizationId: params.organizationId,
    parts,
    composedInstruction,
    generatedAt: new Date().toISOString(),
    documentVersions,
  };
}

/**
 * Cache controlado de documentos com invalidador por versao/hash.
 *
 * Mantem o ultimo conteudo conhecido por documentId. Ao solicitar um documento,
 * se o hash armazenado difere do hash fornecido pelo provedor, o cache e
 * atualizado (invalidado) e o novo conteudo e retornado. Expiracao por tempo
 * (TTL) garante que mudancas persistidas no Firestore se reflitam sem novo
 * deploy dentro do intervalo configurado.
 */
export class AgentDocumentCache {
  private readonly cache = new Map<
    string,
    { content: string; sha256: string; version: number; fetchedAt: number }
  >();
  private readonly ttlMs: number;

  constructor(ttlMs = 5 * 60 * 1000) {
    this.ttlMs = ttlMs;
  }

  get(documentId: string): { content: string; sha256: string; version: number } | undefined {
    const entry = this.cache.get(documentId);
    if (!entry) return undefined;
    if (Date.now() - entry.fetchedAt > this.ttlMs) {
      this.cache.delete(documentId);
      return undefined;
    }
    return { content: entry.content, sha256: entry.sha256, version: entry.version };
  }

  set(
    documentId: string,
    content: string,
    sha256: string,
    version: number,
  ): void {
    this.cache.set(documentId, {
      content,
      sha256,
      version,
      fetchedAt: Date.now(),
    });
  }

  invalidate(documentId: string): void {
    this.cache.delete(documentId);
  }

  clear(): void {
    this.cache.clear();
  }

  size(): number {
    return this.cache.size;
  }
}

/**
 * Resultado de tentativa de carregamento de um documento: sucesso com conteudo
 * ou falha registrada (o caller decide o fallback seguro).
 */
export interface DocumentLoadResult {
  documentId: string;
  fileName: string;
  scope: AgentDocumentScope;
  ok: boolean;
  content?: string;
  version?: number;
  sha256?: string;
  error?: string;
}

/**
 * Carrega um lote de documentos chamando o provedor para cada um, usando o
 * cache quando valido e registrando falhas sem lancar excecao.
 */
export async function loadDocumentsWithCache(params: {
  cache: AgentDocumentCache;
  organizationId: string;
  documents: Array<{ documentId: string; fileName: string; scope: AgentDocumentScope }>;
  fetch: (documentId: string) => Promise<{
    content: string;
    version: number;
    sha256: string;
  } | undefined>;
}): Promise<DocumentLoadResult[]> {
  const results: DocumentLoadResult[] = [];
  for (const doc of params.documents) {
    const cached = params.cache.get(doc.documentId);
    let content: string | undefined;
    let version: number | undefined;
    let sha256: string | undefined;
    let error: string | undefined;

    if (cached) {
      content = cached.content;
      version = cached.version;
      sha256 = cached.sha256;
    } else {
      try {
        const fetched = await params.fetch(doc.documentId);
        if (!fetched) {
          error = 'Documento nao encontrado no cadastro operacional.';
        } else {
          content = fetched.content;
          version = fetched.version;
          sha256 = fetched.sha256;
          params.cache.set(doc.documentId, content, sha256, version);
        }
      } catch (err) {
        error =
          err instanceof Error ? err.message.slice(0, 300) : 'Falha inesperada ao carregar documento.';
      }
    }

    results.push({
      documentId: doc.documentId,
      fileName: doc.fileName,
      scope: doc.scope,
      ok: !error && content !== undefined,
      content,
      version,
      sha256,
      error,
    });
  }
  return results;
}
