import { describe, expect, it, vi } from 'vitest';
import { isKnowledgeLicenseExplicitlyApproved } from '../server/knowledgeLicense.ts';
import {
  chunkExtractedDocument,
  classifyThemes,
  extractDocument,
  type ExtractedDocument,
} from '../server/knowledgeProcessor.ts';
import {
  retrieveGroundedEvidence,
  type RagInputRecord,
} from '../server/ragEngine.ts';

function makeRecord(content: string, title = 'Doc'): RagInputRecord {
  return {
    id: 'r1',
    sourceType: 'knowledge_document',
    sourceName: 'Instituicao Teste',
    title,
    content,
    isDemo: false,
  };
}

describe('Elegibilidade de licença da Biblioteca de Conhecimento', () => {
  it('aceita domínio público e licenças Creative Commons permissivas explícitas', () => {
    expect(isKnowledgeLicenseExplicitlyApproved('Domínio público / governo')).toBe(true);
    expect(isKnowledgeLicenseExplicitlyApproved('CC BY 4.0')).toBe(true);
    expect(isKnowledgeLicenseExplicitlyApproved('CC BY-SA 4.0')).toBe(true);
    expect(isKnowledgeLicenseExplicitlyApproved('Creative Commons Attribution 4.0 International')).toBe(true);
  });

  it('mantém em revisão licenças ausentes, vagas ou com restrições incompatíveis', () => {
    expect(isKnowledgeLicenseExplicitlyApproved(null)).toBe(false);
    expect(isKnowledgeLicenseExplicitlyApproved('Conteúdo da entidade técnica')).toBe(false);
    expect(isKnowledgeLicenseExplicitlyApproved('Verificar licença de cada documento')).toBe(false);
    expect(isKnowledgeLicenseExplicitlyApproved('Domínio público - verificar licença individual')).toBe(false);
    expect(isKnowledgeLicenseExplicitlyApproved('CC BY-NC-SA 4.0')).toBe(false);
    expect(isKnowledgeLicenseExplicitlyApproved('CC BY-ND 4.0')).toBe(false);
  });
});

describe('Biblioteca Documental — processamento de documentos', () => {
  it('extrai TXT preservando conteudo', async () => {
    const texto = 'Conteudo de teste do documento textual.';
    const buffer = Buffer.from(texto, 'utf8');
    const extracted = await extractDocument(buffer, 'text/plain', 'teste.txt');
    expect(extracted.metodo).toBe('txt');
    expect(extracted.textoIntegral).toContain('Conteudo de teste');
    expect(extracted.paginasExtraidas[0].pagina).toBe(1);
  });

  it('fragmenta preservando pagina, secao e ordem', () => {
    const extracted: ExtractedDocument = {
      paginas: 2,
      textoIntegral: 'Secao 1\nTexto da secao um.\n\nSecao 2\nTexto da secao dois.',
      paginasExtraidas: [
        {
          pagina: 1,
          texto: 'Secao 1\nTexto da secao um.',
          secoes: [
            { secao: 'Secao 1', subsecao: null, texto: 'Secao 1\nTexto da secao um.' },
          ],
          tabelas: [],
        },
        {
          pagina: 2,
          texto: 'Secao 2\nTexto da secao dois.',
          secoes: [
            { secao: 'Secao 2', subsecao: null, texto: 'Secao 2\nTexto da secao dois.' },
          ],
          tabelas: [],
        },
      ],
      metodo: 'txt',
      metadados: {},
    };
    const chunks = chunkExtractedDocument(extracted, { documentoTitulo: 'Doc Teste' });
    expect(chunks.length).toBeGreaterThan(0);
    // Primeiro chunk deve ser da pagina 1, secao 'Secao 1'
    expect(chunks[0].pagina).toBe(1);
    expect(chunks[0].secao).toBe('Secao 1');
    expect(chunks[0].ordem).toBe(0);
    // Ordem cresce
    const ordens = chunks.map((c) => c.ordem);
    expect(ordens).toEqual([...ordens].sort((a: number, b: number) => a - b));
  });

  it('classifica temas tecnicos do dominio de avaliacoes', () => {
    const temas = classifyThemes(
      'Laudo de avaliacao urbana de imoveis e terrenos',
      'Este documento trata do metodo comparativo direto de dados de mercado para imoveis urbanos e terrenos.',
      [],
    );
    expect(temas).toContain('comparativo_direto');
    expect(temas).toContain('terrenos');
  });

  it('classifica metodo evolutivo e pericia judicial', () => {
    const temas = classifyThemes(
      'Metodo evolutivo e pericia judicial imobiliaria',
      'Aplicacao do metodo evolutivo em pericia judicial de imovel.',
      [],
    );
    expect(temas).toContain('evolutivo');
    expect(temas).toContain('pericia_judicial');
  });

  it('retrieveGroundedEvidence retorna chunks com citacoes (modo lexical)', async () => {
    const records: RagInputRecord[] = [
      makeRecord(
        'O metodo comparativo direto utiliza dados de mercado para estimar o valor do imóvel.',
        'Manual de Avaliacao',
      ),
      makeRecord(
        'O grau de fundamentacao deve ser documentado no laudo de avaliacao.',
        'Manual SPU',
      ),
      makeRecord(
        'Conteudo nao relacionado sobre jardinagem.',
        'Revista Jardinagem',
      ),
    ];
    const res = await retrieveGroundedEvidence(records, {
      query: 'metodo comparativo direto dados de mercado valor imovel',
      topK: 5,
      excludeDemo: true,
    });
    expect(res.totalConsidered).toBe(3);
    expect(res.chunks.length).toBeGreaterThan(0);
    // O chunk mais relevante deve ser o manual de avaliacao
    const top = res.chunks[0];
    expect(top.sourceName).toBe('Instituicao Teste');
    expect(top.title).toBe('Manual de Avaliacao');
    expect(top.content).toContain('comparativo');
    // Cada chunk deve ter sourceName (referencia de origem)
    for (const c of res.chunks) {
      expect(c.sourceName).toBeTruthy();
      expect(c.title).toBeTruthy();
    }
  });

  it('usa a similaridade pré-calculada pelo Supabase PGVector sem regenerar embeddings', async () => {
    const embedFn = vi.fn(async () => ({ model: 'intfloat/multilingual-e5-small', vectors: [[1, 0, 0]] }));
    const records: RagInputRecord[] = [
      { ...makeRecord('Texto com baixa correspondência lexical.', 'Documento lexical'), vectorSimilarity: 0.22, embeddingModel: 'intfloat/multilingual-e5-small' },
      { ...makeRecord('Conteúdo técnico sobre avaliação imobiliária.', 'Documento semântico'), id: 'r2', vectorSimilarity: 0.94, embeddingModel: 'intfloat/multilingual-e5-small' },
    ];
    const result = await retrieveGroundedEvidence(records, {
      query: 'metodologia de avaliação imobiliária',
      topK: 2,
      nvidiaApiKey: '',
      embedFn,
    });
    expect(embedFn).not.toHaveBeenCalled();
    expect(result.mode).toBe('semantic_hybrid');
    expect(result.chunks[0].sourceId).toBe('r2');
    expect(result.chunks[0].vectorScore).toBe(0.94);
  });

  it('retrieveGroundedEvidence filtra demonstracoes DEMO quando solicitado', async () => {
    const records: RagInputRecord[] = [
      makeRecord('Conteudo real do documento.', 'Doc Real'),
      makeRecord('Conteudo de demostracao.', '[DEMO] Doc Demo'),
    ];
    records[1].isDemo = true;
    const res = await retrieveGroundedEvidence(records, {
      query: 'conteudo documento',
      topK: 5,
      excludeDemo: true,
    });
    const demoChunks = res.chunks.filter((c) => c.isDemo);
    expect(demoChunks.length).toBe(0);
  });
});
