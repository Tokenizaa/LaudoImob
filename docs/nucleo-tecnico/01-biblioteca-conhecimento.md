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


## Estado consolidado da implementação — 2027-01-02

A arquitetura do Módulo 1 está consolidada conforme [ADR-0006](../adr/ADR-0006-biblioteca-conhecimento-pgvector-embeddings.md). O Supabase oficial (`feokrnmcqfgumlhqdaov`) é a única persistência vetorial; PGVector 0.8.2, colunas `extensions.vector(384)`, índices HNSW e RPCs técnica/jurídica foram aplicados e verificados. O código ativo usa NVIDIA NIM com `nvidia/nemotron-3.5-embed-1b`, solicita 384 dimensões, persiste vetores tipados e mantém FTS/`pg_trgm` como recuperação complementar e fallback lexical.

Os stores, indexadores, worker, reindexação jurídica, crawlers/API e consultas foram revisados para preservar o mesmo modelo e a política de licença fail-closed. Vetores fora de 384 dimensões são rejeitados antes de substituir fragmentos. Documentos com licença ausente, vaga, pendente ou restritiva permanecem em `revisao_licenca` e não podem ser promovidos automaticamente nem enviados ao provedor. Documentos e fragmentos são preservados para auditoria.

A CI #1621 passou no SHA `8eb7301b4391db9aceab6076e4cd467014e12b00`: TypeScript, 55 arquivos de teste / 460 testes e build de produção. Consultas lexicais técnica e jurídica foram verificadas diretamente no banco com URL, hash e localização.

### Gate de ativação operacional em produção

O deployment de produção observado ainda está no SHA `73b59ccf6afcd49552de93bd69e2c072bce0b967`, anterior ao código aprovado. O check Vercel da `main` está bloqueado por `build-rate-limit`; portanto, não há evidência de que o worker atualizado tenha executado em produção. No último inventário, os 15.593 fragmentos estavam sem embeddings persistidos: 14.292 elegíveis, 1.295 em revisão de licença e 6 duplicados excluídos da fila. O cron global permanece configurado, mas não se deve contabilizar backfill iniciado até a primeira execução bem-sucedida.

A conclusão arquitetural e de implementação do Módulo 1 está formalizada. A ativação vetorial integral em produção permanece como gate operacional objetivo, não como motivo para reabrir ou redesenhar o módulo. Quando a Vercel permitir a publicação do SHA aprovado, executar: (1) confirmar deployment/SHA; (2) testar chamada NVIDIA real e worker; (3) processar os 14.292 fragmentos elegíveis em lotes idempotentes; (4) verificar contagens e modelo/dimensão persistidos nas duas bibliotecas; (5) validar buscas semânticas técnica e jurídica combinadas com FTS, proveniência e filtros; (6) confirmar exclusão dos itens em revisão e duplicados.

O endpoint hospedado do Nemotron 3.5 Embed 1B é Preview API sob os termos aplicáveis da NVIDIA. Limites, condições comerciais e disponibilidade/SLA devem ser confirmados antes de compromisso operacional; se necessário, escolher implantação estável/self-hosted mantendo o contrato 384D. Não reintroduzir Render/FastEmbed, não alterar a dimensão sem ADR e migration, e não remover documentos, fragmentos ou histórico para acelerar o backfill.

**Status documental:** implementação arquitetural do Módulo 1 concluída e aceita conforme ADR-0006. **Status de produção:** ativação vetorial/backfill pendentes de publicação Vercel e validação operacional. A fase não será reaberta; o gate será executado como operação de ativação da solução já implementada.
