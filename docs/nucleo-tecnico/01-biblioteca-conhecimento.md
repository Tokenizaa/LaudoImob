# Módulo 1 — Biblioteca de Conhecimento

[← Índice do Núcleo Técnico](README.md)

## Missão

Transformar o acervo do LaudoImob em uma base de conhecimento íntegra, organizada, pesquisável e citável. A biblioteca preserva os documentos originais e permite recuperar evidências com contexto suficiente para uso técnico.

## Entradas

- Normas técnicas e suas partes/edições.
- Legislação e regulamentos.
- Manuais e orientações institucionais.
- Artigos, livros e publicações técnico-científicas.
- Trabalhos acadêmicos, incluindo TCCs.
- Laudos e estudos de caso.
- Modelos e formulários.
- Documentos, fotografias e evidências vinculados a trabalhos específicos.

## Classificação e autoridade

Cada documento deve ter uma classe explícita. Norma, lei, manual, artigo, TCC, laudo-exemplo e formulário não são equivalentes. A recuperação deve permitir filtros por autoridade, tipo de fonte, jurisdição, vigência, edição, modalidade, tipologia e método.

Metadados mínimos:
- título, autores/instituição e classe documental;
- assunto, disciplina, método e tipologia relacionados;
- jurisdição e autoridade emissora;
- edição, versão, publicação, vigência e situação;
- URL de origem, data de coleta e condições de uso/licença;
- hash do arquivo original, formato, tamanho e localização no storage;
- idioma, número de páginas e estado de extração/indexação;
- relações: substitui, complementa, retifica, cita ou deriva de.

Não presumir vigência pela data de upload. Metadados desconhecidos devem permanecer desconhecidos, não receber valores inventados.

## Pipeline de ingestão

1. Registrar origem e permissões de uso.
2. Baixar/receber o arquivo e calcular hash.
3. Preservar o original imutável.
4. Extrair texto, tabelas, páginas e estrutura.
5. Verificar integridade e qualidade da extração.
6. Classificar documento e preencher metadados.
7. Revisar metadados críticos e autoridade.
8. Fragmentar preservando página, seção, tabela e contexto.
9. Gerar embeddings com o modelo canônico `nvidia/nemotron-3.5-embed-1b` com saída de 384 dimensões solicitada explicitamente ao endpoint NVIDIA NIM, registrando modelo e versão.
10. Persistir os vetores em colunas tipadas `extensions.vector(384)` no Supabase PGVector e manter os índices lexicais PostgreSQL como canal complementar.
11. Executar testes de recuperação e cobertura.
12. Publicar no acervo somente após validações.

Falha de extração não pode produzir status de documento plenamente indexado. PDFs digitalizados, DOCX com tabelas e documentos com imagens exigem inspeção visual quando o texto extraído não for suficiente.

### Elegibilidade de uso e publicação

- Documento com licença, autorização ou condição de uso ainda não verificada deve permanecer em `revisao_licenca`; seus fragmentos podem ser preservados para auditoria, mas não participam da recuperação técnica publicada.
- O status `indexado` só pode ser atribuído depois da verificação das condições de uso e das validações de integridade, extração, classificação e indexação.
- A recuperação de documentos técnicos deve filtrar estritamente `status_processamento = 'indexado'`. Não usar apenas a existência de fragmentos ou de índice lexical como prova de elegibilidade.
- A revisão de licença não apaga o documento, os fragmentos, os arquivos originais nem o histórico. Após a verificação, um responsável autorizado pode atualizar o status com a decisão e a evidência correspondentes.

## Fragmentos e embeddings

Cada fragmento deve apontar para o documento e sua versão, com página/seção, posição, texto original extraído, hash, estratégia de chunking e versão do extrator. O vetor semântico é persistido no Supabase PostgreSQL usando a extensão PGVector, em `embedding_vector extensions.vector(384)`. O modelo canônico atual é `nvidia/nemotron-3.5-embed-1b`, com parâmetro `dimensions=384` e normalização da saída reduzida pelo endpoint NVIDIA NIM e persistência/busca vetorial dentro do Supabase. O worker global processa lotes idempotentes e grava `embedding_vector` e `embedding_model`. Trocar modelo ou dimensão exige migração/reindexação controlada, sem apagar a versão anterior até a validação. O endpoint hospedado do Nemotron 3.5 Embed 1B está documentado pela NVIDIA como Preview API sob NVIDIA API Trial Terms; antes de assumir SLA de produção, validar limites e condições comerciais do endpoint ou contratar uma implantação estável/self-hosted.

## Recuperação híbrida

- Busca lexical para termos, números, cláusulas e nomes.
- Busca vetorial por similaridade de cosseno no PGVector do Supabase, usando índices HNSW e RPCs filtradas por elegibilidade documental.
- A busca técnica e jurídica deve consultar PGVector e FTS/`pg_trgm`, combinar candidatos sem duplicação e manter o fallback lexical quando o provedor de embeddings estiver indisponível.
- Filtros obrigatórios antes/depois da busca: jurisdição, vigência, classe, autoridade e escopo.
- Reranking para ordenar candidatos, não para alterar autoridade ou vigência.
- Deduplicação e agrupamento de trechos adjacentes.
- Retorno de evidência citável: documento, edição, página/seção, trecho, URL/origem e estado de verificação.

Toda resposta técnica baseada na biblioteca deve distinguir: texto explícito da fonte, síntese/interpretacão e inferência. Se a evidência não foi localizada, declarar lacuna.

## Saída contratual

Uma consulta retorna uma coleção de evidências tipadas. Cada evidência contém, no mínimo:
- identificador do documento e versão;
- identificador do fragmento;
- trecho e localização;
- classificação/autoridade da fonte;
- vigência e estado de verificação;
- origem e hash;
- score lexical/vetorial/reranking, sem tratá-lo como verdade ou autoridade.

## Segurança e isolamento

Biblioteca normativa global é compartilhada conforme governança. Documentos de clientes e trabalhos permanecem privados e vinculados ao seu escopo. A recuperação nunca pode cruzar dados de empresas sem autorização. Conteúdo de demonstração fica marcado e excluído de fluxos reais.

## Auditoria inicial do acervo

A primeira tarefa é inventariar documentos, arquivos, versões, metadados, fragmentos e embeddings já existentes. Corrigir status e indexação sem apagar originais. Processar o modelo SEPLAG/MG integralmente antes de declarar sua estrutura incorporada. Verificar os 34 documentos e os 1.118 fragmentos observados no diagnóstico inicial.

## Testes e aceite

- Documento original preservado e hash verificável.
- Extração com páginas/seções corretas.
- Chunk sempre ligado à versão do documento.
- Busca por cláusula/número e busca semântica retornam fontes adequadas.
- Documento vencido ou não verificado é filtrado quando a regra exigir vigência.
- Evidências citadas abrem a fonte e a localização correspondente.
- Reindexação mantém histórico e é reproduzível.
- Falha de extração, embedding ou armazenamento é visível e não vira falso sucesso.

## Fora de escopo

A biblioteca não escolhe método, não executa cálculo, não compõe o laudo final e não declara conformidade. Ela fornece fontes e evidências para os demais módulos.


## Estado da regularização PGVector — 2027-01-02

A extensão `vector` foi instalada no schema `extensions` do projeto Supabase oficial (`feokrnmcqfgumlhqdaov`). As tabelas técnicas e jurídicas receberam `embedding_vector vector(384)`, índices HNSW e RPCs de busca semântica com filtros de elegibilidade. O worker foi ajustado para persistir vetores tipados e o código de recuperação passou a consultar as RPCs PGVector. A remoção do provedor Render também foi iniciada. O backfill do acervo existente, a validação de busca real e a homologação de CI/deploy permanecem necessários antes de declarar a regularização concluída.
