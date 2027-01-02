# ADR-0006 — Biblioteca de Conhecimento: embeddings e recuperação vetorial no Supabase

- **Estado:** Aceito
- **Data:** 2027-01-02
- **Decisão:** arquitetura canônica de embeddings, persistência vetorial, recuperação híbrida e elegibilidade por licença do Módulo 1.
- **Substitui:** decisões operacionais anteriores que apontavam para serviço local/Render ou modelo incompatível; não altera ADR-0002, que permanece como decisão geral de persistência Supabase.

## Contexto

A Biblioteca de Conhecimento reúne acervo técnico e jurídico e precisa oferecer recuperação lexical e semântica com proveniência, controle de elegibilidade e operação independente de serviço de embeddings hospedado na Render. A regularização identificou que a arquitetura documentada e a produção divergiam: PGVector não estava instalado, os vetores tipados não eram persistidos pelos stores, a recuperação semântica estava desabilitada e o worker não conseguia completar a geração de embeddings.

A revisão também identificou que o primeiro identificador de modelo escolhido não era servido pelo endpoint NVIDIA utilizado. O contrato de persistência existente é de 384 dimensões e deve ser preservado.

## Decisão

1. **Persistência vetorial:** Supabase PostgreSQL é a única fonte de persistência vetorial. A extensão PGVector fica no schema `extensions`; os fragmentos técnico e jurídico usam `embedding_vector extensions.vector(384)`, índices HNSW e RPCs próprias de busca vetorial.
2. **Provedor de embeddings:** a integração ativa usa NVIDIA NIM com o modelo canônico `nvidia/nemotron-3.5-embed-1b`, solicitando explicitamente `dimensions=384`. O modelo e a versão devem ser registrados junto ao embedding. O código ativo não pode consultar as variáveis/modelos antigos nem depender de endpoint local/Render.
3. **Contrato de vetores:** documentos e consultas usam o mesmo modelo e dimensão. Os fluxos de consulta distinguem `query` e `passage`. Vetores com dimensão diferente de 384 são rejeitados antes de substituir fragmentos existentes.
4. **Recuperação:** a recuperação combina PGVector com PostgreSQL FTS/`pg_trgm`, deduplica resultados e preserva fallback lexical quando o provedor vetorial estiver indisponível. Score não substitui autoridade, vigência, elegibilidade ou julgamento técnico.
5. **Worker:** o processamento é idempotente, em lotes de 16 por execução, com lease/estado persistido e agendamento pelo cron global `laudoimob-global-knowledge-embeddings`. Segredos são obtidos do Supabase Vault e nunca documentados em texto.
6. **Licenciamento fail-closed:** apenas documentos com condição de uso explicitamente aprovada pela política vigente podem ser enviados ao provedor e publicados na recuperação. Licença ausente, vaga, pendente, NC/ND ou estado `revisao_licenca` bloqueiam geração/publicação. A origem governamental, por si só, não prova domínio público ou autorização.
7. **Preservação:** mudança de modelo/dimensão exige reindexação controlada, sem apagar originais, fragmentos, histórico ou embeddings anteriores antes da validação. Documentos em revisão e duplicados permanecem preservados, mas fora da fila.
8. **Serviço antigo:** Render/FastEmbed não integra a arquitetura ativa. Código, imports, configuração e caminhos executáveis não podem depender desse serviço. Variáveis antigas remanescentes em ambientes não produtivos devem ser tratadas como obsoletas e removidas quando a plataforma permitir, sem reativar o serviço.
9. **Condição comercial/operacional:** o endpoint hospedado do Nemotron 3.5 Embed 1B é identificado pela NVIDIA como Preview API e sujeito aos termos de trial aplicáveis. Antes de assumir SLA, volume ou compromisso comercial, validar limites e termos vigentes ou adotar implantação estável/self-hosted compatível com o contrato 384D.

## Alternativas consideradas

- **Serviço local/Render:** rejeitado como arquitetura ativa por criar dependência operacional separada e divergir do requisito de execução via Supabase PGVector.
- **JSONB como armazenamento vetorial primário:** rejeitado; JSONB pode permanecer para compatibilidade/auditoria, mas busca vetorial usa coluna tipada PGVector.
- **Somente busca lexical:** insuficiente para recuperação semântica; permanece como canal complementar e fallback.
- **Modelo E5 no endpoint NVIDIA utilizado:** rejeitado porque o identificador não era reconhecido pelo endpoint e produzia HTTP 404.
- **Alterar dimensão do banco para outro modelo:** rejeitado nesta decisão; 384 dimensões preservam compatibilidade dos índices, RPCs e contrato implementado.

## Consequências

- Supabase é o único backend vetorial; não existe serviço Render paralelo.
- A recuperação semântica pode operar sobre os acervos técnico e jurídico com filtros de elegibilidade.
- O worker pode ser retomado sem alterar a arquitetura quando a publicação da API estiver disponível.
- A disponibilidade do endpoint Preview continua sendo risco operacional a monitorar.
- Fallback lexical mantém a biblioteca consultável durante indisponibilidade do provedor, mas não equivale à homologação da busca semântica.

## Implementação de referência

- Migration: `supabase/migrations/20270102093000_restore_supabase_pgvector_knowledge_search.sql`.
- Worker: `src/server/knowledgeEmbeddingWorker.ts`.
- Recuperação: `src/server/knowledgeRetrieval.ts`, `src/server/knowledgeLegalRetrieval.ts`.
- Persistência: `src/server/knowledgeStore.ts`, `src/server/knowledgeLegalStore.ts`.
- Indexadores: `src/server/knowledgeIndex.ts`, `src/server/knowledgeLegalIndex.ts`.
- Modelo/configuração: helper canônico de embeddings e `.env.example`.
- Especificação: `docs/nucleo-tecnico/01-biblioteca-conhecimento.md`.

## Critérios de conformidade e aceite

- [x] PGVector, colunas 384D, índices HNSW e RPCs técnica/jurídica aplicados no projeto Supabase oficial.
- [x] Stores persistem `embedding_vector` e modelo.
- [x] Indexadores validam dimensão antes de substituir fragmentos.
- [x] Worker e consultas usam o mesmo modelo canônico 384D.
- [x] Entrypoints de ingestão/reindexação preservam a política de licença fail-closed.
- [x] Render/FastEmbed e identificador E5 inválido removidos dos caminhos ativos.
- [x] CI #1621: TypeScript, 55 arquivos de teste / 460 testes e build de produção aprovados no SHA `8eb7301b4391db9aceab6076e4cd467014e12b00`.
- [x] Recuperação lexical técnica e jurídica verificada diretamente no banco, com proveniência.
- [ ] Deployment atualizado contendo o código aprovado.
- [ ] Chamada real do modelo NVIDIA no deployment atual e primeira execução bem-sucedida do worker.
- [ ] Backfill dos 14.292 fragmentos elegíveis, mantendo 1.295 em revisão e 6 duplicados fora da fila.
- [ ] Consultas semânticas reais técnica e jurídica, incluindo combinação vetorial + lexical e filtros de licença.
- [ ] Avaliação formal de limites/termos/SLA do endpoint Preview ou escolha de implantação estável.

## Estado da decisão

A arquitetura e a implementação de código/schema estão aceitas e documentadas. A homologação operacional do backfill e da recuperação vetorial em produção permanece como gate externo de ativação, condicionado à publicação do SHA aprovado e à execução do worker. Essa pendência não autoriza reintroduzir Render nem criar uma segunda arquitetura.

## Referências relacionadas

- [ADR-0002 — Supabase/Postgres e isolamento organizacional](ADR-0002-persistencia-supabase-e-isolamento-organizacional.md)
- [ADR-0005 — Governança de fontes e bloqueios](ADR-0005-governanca-de-fontes-e-bloqueios.md)
- [Módulo 1 — Biblioteca de Conhecimento](../nucleo-tecnico/01-biblioteca-conhecimento.md)
