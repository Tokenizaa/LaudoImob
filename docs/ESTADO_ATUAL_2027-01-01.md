# Estado atual auditado — marco de 01/01/2027

**Data/hora local do marco:** 01/01/2027, aproximadamente 22h55 (America/Sao_Paulo).  
**Repositório:** `Tokenizaa/LaudoImob`  
**Branch canônica:** `main`  
**Commit de código que encerra a janela auditada:** `36e53c8167a382bbe44ecccbd5791519083ed145`  
**Commit de bootstrap documental/governança:** `317a2d11beeb226b8f081a5978411682d07969ac`  
**Natureza:** fotografia documental; não equivale a homologação de produção.

## 1. Janela recente de implementação

A consulta ao histórico do GitHub encontrou a seguinte sequência em 01/01/2027, entre aproximadamente 22h52 e 22h55 (horário local). Os horários do GitHub estão em UTC (02/01/2027, 01h52–01h55).

| Commit | Mudança registrada |
|---|---|
| `1a8b3d5` | Persistir resultados de pesquisa no servidor de forma atômica |
| `8b5568d` | Remover persistência autoritativa no navegador |
| `27ddf64` | Direcionar gravações de amostras para RPC de candidato aprovado |
| `d9b2c36` | Bloquear cálculos sem proveniência aprovada |
| `4addc8a` | Adicionar persistência atômica e gates de amostras aprovadas |
| `bd1b623` | Definir defaults da RPC para campos opcionais |
| `cb91b82` | Testar gate de proveniência de evidências |
| `1c69aea` | Tornar aprovação do revisor e incorporação de amostra atômicas |
| `b3773ba` | Manter persistência do cliente apenas para apresentação |
| `36e53c8` | Recuperar pesquisas concluídas do PostgreSQL após cold starts |

A branch `main` foi identificada como branch padrão e única branch retornada pela consulta de branches no instante da auditoria. Isso é uma observação daquele instante, não uma garantia permanente de que nenhuma branch será criada depois.

## 2. O que o código recente indica

- Resultados de pesquisa passam a ter persistência server-side, em vez de depender da sessão do navegador.
- O status de uma execução pode ser recuperado do PostgreSQL quando o cache em memória não está disponível.
- A incorporação de amostras está sendo centralizada em uma RPC transacional que verifica escopo organizacional, trabalho, candidato de origem, natureza do dado, tipo de área, snapshot/hash e estado de revisão.
- O motor de cálculo recebeu bloqueio para evidências sem proveniência aprovada.
- Imovelweb foi removido dos provedores ativos no marco anterior; parser legado mantido para fixtures não significa fonte habilitada.

Esses itens descrevem o conteúdo dos commits revisados. Não significam, isoladamente, que o fluxo inteiro foi executado em sessão autenticada ou que todas as alterações de banco foram aplicadas em produção.

## 3. Situação de validação

| Item | Situação neste marco |
|---|---|
| Branch padrão | `main`, verificada |
| Branches listadas | somente `main`, na consulta realizada |
| Commits recentes | identificados e revisados parcialmente |
| CI dos commits mais recentes | **não verificada neste registro** |
| Migration/RPC no Supabase de produção | **não verificada neste registro** |
| Deploy Vercel no SHA `36e53c8` | **não verificado neste registro** |
| Health check após esses commits | **não verificado neste registro** |
| E2E autenticado da pesquisa após as mudanças | **não verificado neste registro** |
| Pesquisa imobiliária real | não executada nesta etapa de documentação |
| Amostras reais aprovadas | não presumir; verificar no banco antes de qualquer cálculo |

A última evidência histórica encontrada no plano de fechamento era CI verde (run `53229520899`) e deploy Vercel READY no commit `8a037251...`, anterior aos commits acima. Essa evidência não pode ser atribuída ao SHA `36e53c8`.

## 4. Dívida documental observada

1. O README da raiz descrevia um aplicativo genérico do AI Studio e não apresentava a arquitetura atual do LaudoImob.
2. O índice do núcleo técnico continha estados antigos de módulos e da pesquisa.
3. O plano de fechamento da pesquisa ainda descrevia uma meta fixa de 3–10 candidatos, default 5. Isso foi supersedido pelo ADR-0004: a meta é definida pelo operador e não há teto universal de cinco ou dez.
4. Não havia registro central de ADRs e processo obrigatório de decisão arquitetural nos caminhos verificados.
5. Documentos históricos misturavam planos, evidências de execução e estado atual.

## 5. Decisões de governança instituídas

Foram criados:

- [Governança técnica e arquitetural](GOVERNANCA.md)
- [Índice oficial](INDICE.md)
- [Registro de ADRs](adr/README.md)
- ADR-0001 — `main` como linha canônica.
- ADR-0002 — Supabase/Postgres e isolamento organizacional.
- ADR-0003 — pipeline único, persistência e proveniência.
- ADR-0004 — meta de pesquisa definida pelo operador.
- ADR-0005 — fontes autorizadas e bloqueios fail-closed.

Esses ADRs registram decisões aceitas e regras a cumprir. A existência do documento não prova conformidade de todos os caminhos de código; cada critério precisa ser verificado.

## 6. Pendências imediatas de regularização

1. Verificar CI, migrations/RPC, deploy e health check associados ao SHA de código mais recente.
2. Auditar se todos os caminhos de escrita de `market_samples` passam pelo gate transacional e se o motor bloqueia todas as amostras inválidas.
3. Atualizar o plano de fechamento da pesquisa para remover a faixa fixa 3–10/default 5 e alinhar o estado de 1.2, 1.3 e 1.4 aos commits, sem marcar itens como concluídos antes de prova operacional.
4. Atualizar o índice do núcleo técnico com estados reais e data de auditoria.
5. Executar testes autenticados e verificar isolamento por organização quando o ambiente permitir.
6. Manter a pesquisa real suspensa até a revisão de integração, fontes, persistência e bloqueios solicitada pelo responsável do produto.

## 7. Regra para atualizar este marco

Não sobrescrever esta fotografia como se fosse histórico mutável. Em uma nova auditoria, criar novo registro de estado datado ou adicionar uma seção de atualização com timestamp, SHA, evidências e diferenças. Nunca transportar status verde de um SHA para outro sem evidência.


---

## Atualização da auditoria — 2027-01-01 23:02 (America/Sao_Paulo)

A branch `main` recebeu alterações adicionais após o marco de 22h55. O HEAD de código mais recente observado nesta atualização é `247ee2691c7b6a58900b97f6232dfaf9e5be252d` (GitHub timestamp 2027-01-02 02:01:26 UTC, correspondente a 23:01:26 local).

### Alterações adicionais observadas

- `cbe9494` e `f4da601`: migrations/documentação de gates para correspondência de campos e URL canônica da fonte na incorporação.
- `6d293ed`: endpoint passou a invocar persistência via cliente administrativo somente no servidor, passando identidade do ator validada.
- `93ff280`: RPC de persistência restrita à role `service_role`.
- `3d60568` e `f96cacc`: correção de nome de migration e remoção de acesso anônimo às tabelas de evidência.
- `247ee26`: remoção da RPC legada de persistência executável por `authenticated`.
- `aaa321a`: correção de bloco duplicado/malformado em `marketResearchEngine.ts`, identificado pelo build Vercel.
- `e50da57`: correção da tipagem discriminada `transactionType` nas fixtures de `valuationEngine.test.ts`.

### Validação e publicação

- Deployment do commit documental `1bc625c` falhou no build por erro de sintaxe em `src/engine/marketResearchEngine.ts` (linha 686 no log daquela compilação).
- O erro sintático foi removido em `aaa321a`; o build Vercel desse SHA concluiu a etapa Vite/PWA, mas a publicação foi superada por commits posteriores.
- A CI associada a `aaa321a` foi cancelada e seu log mostrou falha de TypeScript em `src/__tests__/valuationEngine.test.ts`: `transactionType: string` incompatível com a união literal. A fixture foi tipada em `e50da57`.
- Novos pushes consecutivos cancelaram execuções anteriores da CI. A execução associada a `247ee26` estava pendente na consulta.
- O deployment Vercel de `247ee26` estava em BUILDING. Não há confirmação neste registro de READY, alias de produção, health check ou teste autenticado.
- Migrations adicionais de pesquisa/security foram criadas na `main`; aplicação no projeto Supabase não foi verificada.

### Conclusão do marco

A documentação e os ADRs foram criados e a linha de código evoluiu com correções e reforço de segurança durante a mesma janela. A fotografia de 22h55 continua preservada como histórico; esta atualização passa a ser o estado mais recente observado. **A regularização documental está instituída, mas o aceite técnico/produção permanece aberto** até CI verde no HEAD estável, migrations aplicadas, deploy READY no mesmo SHA e E2E autenticado.

Não executar pesquisa imobiliária real nesta etapa. A revisão de fontes, persistência e bloqueios permanece pré-requisito.


---

## Atualização extraordinária — regularização da Biblioteca de Conhecimento — 2027-01-02

A auditoria confirmou que o projeto Supabase oficial é `feokrnmcqfgumlhqdaov`. O estado encontrado em produção não correspondia à arquitetura PGVector informada pelo responsável: a extensão `vector` não estava instalada, as colunas de embedding eram JSONB, a recuperação técnica/jurídica forçava `disableEmbeddings: true`, o worker dependia de um provider local configurado com URL da Render e o cron não estava ativo.

### Correções aplicadas

- Instalada a extensão PGVector 0.8.2 no schema `extensions`.
- Criadas colunas `embedding_vector vector(384)` nas tabelas técnica e jurídica, com índices HNSW.
- Criadas RPCs de busca vetorial para as duas bibliotecas, filtrando documentos por `status_processamento = 'indexado'`.
- Atualizados os stores, os fluxos de ingestão, o worker e a recuperação para o modelo canônico `intfloat/multilingual-e5-small` (384 dimensões).
- Worker ajustado para lotes de 16 e persistência dos vetores tipados no Supabase.
- Cron global `laudoimob-global-knowledge-embeddings` re-registrado e verificado ativo, com execução a cada minuto e autenticação por Supabase Vault.
- Removidos os arquivos do serviço local de embeddings da Render do repositório.
- Variáveis antigas `EMBEDDING_SERVICE_URL` e `EMBEDDING_SERVICE_SECRET` foram retiradas do ambiente Vercel de produção; permanecem restritas ao ambiente development por limitação da operação de edição disponível (a exclusão definitiva ainda não foi possível).
- Quatro documentos com licença pendente foram movidos para `revisao_licenca`, preservando seus 697 fragmentos.

### Testes e bloqueios encontrados

- A extensão, as colunas vetoriais e ambas as RPCs foram verificadas no banco; as RPCs responderam sem erro com vetor de teste de 384 dimensões.
- O primeiro disparo do worker revelou falha anterior no bootstrap global do Express: imports ESM sem extensão para `calculationCore`. Foram corrigidos os imports em `comparativeFactorEngine`, `evolutiveCalculationEngine`, `explicitFinancialEngines` e `statisticalRegressionEngine`.
- O worker ainda não completou o primeiro lote: o deployment em produção consultado continuou retornando `API_ROUTE_NOT_FOUND` porque a falha de bootstrap ainda estava presente no deployment anterior à última correção.
- A Vercel bloqueou novos builds por limite de builds da conta. O deploy READY anterior contém correções parciais, mas não inclui os últimos ajustes de imports e tipagem.
- CI executada até o SHA `7249d29` falhou em TypeScript por parâmetros `row` implicitamente `any`; as anotações foram corrigidas em commits posteriores. A execução da CI para o SHA subsequente ainda precisa ser concluída e verificada.
- O backfill dos embeddings existentes permanece pendente; nenhum vetor foi contabilizado como persistido na última consulta.

**Estado:** infraestrutura PGVector e cron restaurados; integração de código aplicada na `main`; aceite operacional da Fase 1 ainda aberto até CI verde, deploy com bootstrap saudável, execução efetiva do worker, backfill e consultas semânticas reais. Não declarar encerramento definitivo antes dessas evidências.

---

## Revisão final do Módulo 1 — 2027-01-02

A revisão integral dos fluxos de indexação, persistência, reindexação jurídica, recuperação, worker, tipos e migrations encontrou e corrigiu os seguintes pontos:

- Os stores técnico e jurídico recebiam embedding_vector dos indexadores, mas não o incluíam nos INSERTs. Ambos agora persistem o vetor tipado junto com JSONB e modelo.
- Os indexadores técnico e jurídico agora validam exatamente 384 dimensões antes de substituir fragmentos, evitando perda da versão anterior por uma resposta NVIDIA incompatível.
- Foi centralizada uma política conservadora de licença: apenas domínio público ou licença permissiva explicitamente reconhecida permite envio à NVIDIA. Licenças vagas, pendentes, NC/ND e documentos já em revisão de licença não são promovidos automaticamente nem enviados para embeddings.
- O worker de reindexação jurídica agora respeita a mesma trava e verifica a coluna PGVector como critério de existência de embeddings.
- Os tipos dos fragmentos técnico e jurídico agora representam embeddingVector.
- Testes unitários cobrem aprovação de domínio público/CC BY e rejeição de licenças ausentes, vagas ou restritivas.
- O documento técnico do Governo do RS cuja condição indicava apenas a origem governamental, sem declarar licença, foi movido para revisão de licença; seus sete fragmentos e o original foram preservados e a decisão foi registrada no histórico.

### Estado verificado após a revisão

| Estado | Fragmentos |
|---|---:|
| Biblioteca técnica total | 1.556 |
| Biblioteca jurídica total | 14.037 |
| Total | 15.593 |
| Elegíveis para o worker (indexado/baixado/processado) | 14.292 |
| Em revisão de licença | 1.295 |
| Duplicados excluídos | 6 |
| Embeddings JSONB persistidos | 0 |
| Embeddings PGVector persistidos | 0 |

A extensão PGVector 0.8.2, colunas tipadas, índices HNSW e RPCs técnicas/jurídicas estão presentes no Supabase oficial. As RPCs e grants foram verificados; somente service_role executa as RPCs vetoriais e as funções de lease. As políticas de leitura ampla das bibliotecas são intencionais e já constam nas migrations originais como acervo global compartilhado a usuários autenticados; escrita permanece restrita a Super Admin/service role.

O cron laudoimob-global-knowledge-embeddings está ativo a cada minuto e os três segredos necessários existem no Vault. Os registros recentes de net._http_response mostram, porém, HTTP 404 API_ROUTE_NOT_FOUND com bootstrap: minimal_fallback em todas as chamadas. O deployment READY publicado continua no SHA 905b36200c6c25ea064eccbde5b46568a8d35e8e, enquanto a main está no SHA 831d94d7b7e9c17f85087fd8e6dc671b689c7383. A CI deste último SHA concluiu com sucesso (TypeScript, testes unitários e build de produção). O check Vercel segue em falha por build-rate-limit, sem deployment correspondente ao SHA atual.

**Conclusão:** as pendências de código e consistência documental encontradas nesta revisão foram corrigidas e passaram pela CI. O Módulo 1 ainda não pode receber aceite de produção: falta publicar o bootstrap corrigido, comprovar a primeira execução do worker, processar os 14.292 fragmentos elegíveis e testar buscas semânticas reais técnica e jurídica. Os 1.295 fragmentos em revisão e 6 duplicados devem permanecer fora da fila de embeddings até regularização individual.
---

## Correção do provedor de embeddings — 2027-01-02

O primeiro disparo do worker após o deployment 73b59cc deixou de cair no fallback de bootstrap e passou a executar o handler, mas retornou HTTP 500. O estado interno registrou HTTP 404 da chamada NVIDIA. A investigação da documentação oficial confirmou que intfloat/multilingual-e5-small não é um modelo servido pelo endpoint NVIDIA NIM; o 404 era causado pelo identificador desconhecido, não por PGVector ou pelo worker.

O código da main foi atualizado para nvidia/nemotron-3.5-embed-1b. O endpoint oficial aceita dimensions=384 (dimensão solicitada explicitamente, com normalização da saída reduzida), mantém suporte a passage/query e lista português entre os idiomas de avaliação. A coluna vector(384), os índices HNSW e as RPCs permanecem compatíveis, sem alteração destrutiva no banco.

Para evitar que a variável antiga NVIDIA_EMBED_MODEL, ainda presente no ambiente de produção e não editável pela integração Vercel nesta sessão (HTTP 403), volte a selecionar o modelo inválido, os fluxos passaram a usar KNOWLEDGE_EMBED_MODEL e o fallback canônico em código. A variável antiga deixou de ser lida. O arquivo .env.example foi atualizado.

**Estado:** modelo corrigido no código, ainda aguardando deployment. O último deployment READY observado é 73b59cc; a main avançou depois dele. Os registros do worker mostram que o endpoint já alcança o handler, mas nenhum embedding foi persistido. A CI da revisão anterior passou; a nova CI após a troca do modelo precisa ser confirmada. O backfill dos 14.292 fragmentos elegíveis e as buscas semânticas reais continuam pendentes.
---

## Homologação de código após troca do modelo — 2027-01-02

A main está no SHA d9db378565a9abee9e0e424cf797c49741cd196e. A CI #1612 concluiu com sucesso: TypeScript, 55 arquivos de teste / 460 testes aprovados e build de produção.

Foi adicionado teste de contrato para garantir que a chamada NVIDIA use nvidia/nemotron-3.5-embed-1b, input_type passage/query e dimensions=384, além de rejeitar override incompatível com o schema PGVector. O teste passou. A recuperação lexical foi verificada diretamente no Supabase com uma consulta técnica sobre método comparativo direto e uma consulta jurídica sobre artigo/propriedade; ambas retornaram fragmentos com URL, SHA-256 e página/artigo.

O deployment de produção mais recente continua sendo 73b59ccf6afcd49552de93bd69e2c072bce0b967, anterior à troca do modelo. O check Vercel da main segue em falha build-rate-limit e não existe deployment para o SHA atual. Por isso, o worker em produção ainda tenta o identificador antigo e registra HTTP 404; o código corrigido ainda não está publicado.

O endpoint hospedado do Nemotron 3.5 Embed 1B é apresentado pela NVIDIA como Preview API sob Trial Terms. O modelo declara uso comercial permitido, mas a estabilidade/SLA do serviço hospedado deve ser validada antes de um compromisso de produção; se necessário, usar implantação estável ou self-hosted mantendo o contrato 384D.

Após a revisão de licença do documento do Governo do RS, o estado do banco é: 15.593 fragmentos totais; 14.292 elegíveis; 1.295 em revisão de licença; 6 duplicados; zero embeddings JSONB e zero embeddings PGVector. O cron continua ativo, mas o backfill não deve ser considerado iniciado até o deployment novo executar a primeira chamada NVIDIA com sucesso.
---

## Fechamento da auditoria de entrypoints — 2027-01-02

A última varredura de todos os arquivos de conhecimento/RAG identificou mais dois caminhos que poderiam contrariar a política de licença:

- knowledgeRetrieval.ts e knowledgeLegalRetrieval.ts ainda liam a variável antiga NVIDIA_EMBED_MODEL ao gerar embeddings de consulta. Ambos agora usam getKnowledgeEmbeddingModel(), garantindo que a consulta use o mesmo modelo 384D dos vetores persistidos.
- scripts/knowledge-crawl.ts, knowledgeApiHandlers.ts e knowledgeLegalApiHandlers.ts sobrescreviam o status devolvido pelos indexadores com indexado. Essas gravações foram removidas; agora o indexador é a única autoridade para decidir entre indexado e revisao_licenca.

Com isso, o fluxo técnico, o jurídico, os crawlers CLI/API, a reindexação jurídica, o worker e as consultas usam a mesma política de licença e o mesmo modelo canônico. A varredura dos arquivos ativos não encontrou referências a Render/FastEmbed, ao modelo E5 não suportado nem leituras da variável antiga NVIDIA_EMBED_MODEL.

A CI #1621 passou no SHA 8eb7301b4391db9aceab6076e4cd467014e12b00: TypeScript, 55 arquivos de teste, 460 testes aprovados e build de produção.

Os testes SQL de fallback lexical técnico e jurídico retornaram resultados reais com URL, SHA-256 e localização do fragmento. Os vetores continuam ausentes: 1.556 técnicos e 14.037 jurídicos, total 15.593; 14.292 elegíveis, 1.295 em revisão de licença e 6 duplicados.

O último deployment de produção continua no SHA 73b59ccf6afcd49552de93bd69e2c072bce0b967. O código 384D com Nemotron 3.5 Embed 1B está aprovado na CI, mas ainda não publicado; o check Vercel da main continua bloqueado por build-rate-limit. O cron permanece ativo e o deployment antigo continua falhando no modelo anterior. Nenhum backfill foi iniciado.

**Resultado da auditoria:** os defeitos de código, persistência, elegibilidade de licença, reindexação, consultas e documentação encontrados foram corrigidos na main e passaram pela CI. O Módulo 1 ainda não recebe aceite final de produção até deploy atualizado, teste real da API NVIDIA, backfill dos 14.292 fragmentos elegíveis, validação de buscas vetoriais técnica/jurídica e decisão sobre a estabilidade/SLA do endpoint NVIDIA Preview.

---

## Consolidação documental do Módulo 1 — 2027-01-02

Esta seção reconcilia os registros históricos anteriores e passa a ser a referência documental atual do Módulo 1. As atualizações antigas continuam preservadas como fotografias do momento em que foram produzidas; seus status de pendência não devem ser interpretados como estado posterior à consolidação aqui registrada.

### Decisão e documentação

- ADR-0006 — Biblioteca de Conhecimento: embeddings e recuperação vetorial no Supabase — criado e aceito.
- Governança atualizada para distinguir **implementação arquitetural concluída/aceita** de **ativação operacional em produção**.
- Documento do Módulo 1 atualizado com arquitetura canônica, critérios de licença, recuperação híbrida, modelo 384D e runbook do gate de ativação.
- Índice do núcleo técnico atualizado: Módulo 1 não será reaberto por bloqueio externo de publicação; o restante é gate operacional da solução implementada.
- Índice documental e registro de ADRs atualizados.

### Arquitetura consolidada

- Supabase oficial: `feokrnmcqfgumlhqdaov`.
- PGVector no schema `extensions`, vetor de 384 dimensões, HNSW e RPCs de busca técnica/jurídica.
- NVIDIA NIM / `nvidia/nemotron-3.5-embed-1b`, com solicitação explícita de 384 dimensões.
- Recuperação híbrida PGVector + FTS/`pg_trgm`, com fallback lexical.
- Worker global em lotes de 16, idempotente e autenticado por segredos no Supabase Vault.
- Política de licença fail-closed aplicada aos fluxos técnico, jurídico, CLI/API, reindexação e consultas.
- Render/FastEmbed e identificador E5 incompatível não fazem parte dos caminhos ativos.
- Não há autorização para reintroduzir serviço paralelo, alterar dimensão ou contornar a política de licença.

### Evidências de implementação

- Migration PGVector e RPCs aplicadas/verificadas no Supabase oficial.
- Stores persistem `embedding_vector` e metadados do modelo.
- Indexadores rejeitam vetores fora de 384 dimensões antes de substituir fragmentos.
- Consultas técnicas e jurídicas usam o helper canônico do modelo.
- Testes cobrem contrato NVIDIA, dimensão, persistência e política de licença.
- CI #1621 aprovada no SHA `8eb7301b4391db9aceab6076e4cd467014e12b00`: TypeScript, 55 arquivos de teste / 460 testes e build de produção.
- Recuperação lexical técnica e jurídica verificada diretamente no banco, com proveniência.
- A varredura final não encontrou referências ativas a Render/FastEmbed, ao modelo E5 não suportado nem leituras da variável antiga `NVIDIA_EMBED_MODEL`.

### Estado operacional separado

No último inventário de dados documentado:
- 15.593 fragmentos no total: 1.556 técnicos e 14.037 jurídicos.
- 14.292 elegíveis para backfill.
- 1.295 em revisão de licença e seis duplicados fora da fila.
- Zero embeddings JSONB e zero vetores PGVector persistidos.

O deployment de produção verificado estava no SHA `73b59ccf6afcd49552de93bd69e2c072bce0b967`, anterior ao código aprovado. O check Vercel da branch `main` estava bloqueado por `build-rate-limit`. Portanto, o backfill e a recuperação vetorial em produção não estão comprovados. O cron está configurado, mas não deve ser descrito como processando embeddings até que uma execução bem-sucedida seja observada.

### Gate remanescente — ativação, não reabertura

Quando a Vercel permitir novo build/publicação:
1. Confirmar deployment READY e SHA correspondente ao código aprovado.
2. Confirmar chamada real NVIDIA e resposta com dimensão 384.
3. Disparar/verificar o worker e seu estado persistido.
4. Processar os 14.292 fragmentos elegíveis, em lotes idempotentes, sem incluir revisão de licença ou duplicados.
5. Conferir contagens, modelo e dimensão em ambas as bibliotecas.
6. Executar consultas semânticas reais técnica e jurídica, validar combinação PGVector + FTS, proveniência e filtros.
7. Registrar a conclusão operacional e a avaliação dos limites/termos/SLA do endpoint Preview.

A estimativa nominal é de aproximadamente 894 lotes a 16 fragmentos por lote, cerca de 14h54 a um lote/minuto, sem considerar falhas, retries ou throttling. O endpoint hospedado do modelo está documentado como Preview API; confirmar termos, limites e estabilidade antes de assumir SLA, ou escolher implantação estável/self-hosted mantendo o contrato 384D.

### SHA documental

Esta consolidação foi aplicada sequencialmente em `main`; o SHA final deve ser obtido da referência remota após a última atualização. A CI de código #1621 refere-se ao SHA `8eb7301b4391db9aceab6076e4cd467014e12b00`; não atribuir esse resultado automaticamente aos commits documentais posteriores. O deployment de produção não foi alterado por esta consolidação documental.


---

## Revisão do Módulo 2 — 2027-01-02

A auditoria direta do repositório e do Supabase oficial identificou uma divergência entre a governança declarada e o gate efetivo de decisão. O catálogo tem seis métodos e versões publicadas até 1.3.1, mas o banco possui zero critérios cadastrados, zero decisões e zero eventos. A CI do SHA auditado inicialmente passou (#1633).

O fluxo de decisão tinha deixado de exigir fonte normativa primária e aceitava reconhecimento de ressalva pelo responsável técnico. Essa condição não comprova conformidade. A revisão reestabelece o princípio fail-closed no código e em trigger de banco, cria a versão 1.3.2 e formaliza a composição de fundamentações técnica, jurídica ou combinada. A fonte jurídica pode ser usada isoladamente para análise jurídica, mas não libera, sozinha, os seis métodos de avaliação de engenharia.

O ADR-0007 registra a hierarquia e os critérios de governança. O aceite do Módulo 2 permanece pendente até que os textos primários ABNT e as fontes jurídicas pertinentes sejam obtidos licitamente, licenciados, mapeados por dispositivo e aprovados por profissional habilitado; depois, devem passar os testes autenticados e a homologação integrada.

**Estado do banco nesta auditoria:** ACTIVE_HEALTHY; quatro versões publicadas (1.1.0, 1.2.0, 1.3.0 e 1.3.1); seis métodos por versão; zero critérios; zero decisões; zero eventos. A migration `methodology_normative_source_and_legal_basis_gate` foi aplicada no Supabase; a consulta posterior confirmou a quinta versão publicada (1.3.2), seis métodos e trigger normativo ativo. A migration `methodology_normative_source_historical_validity` reforçou o trigger para conferir vigência conforme a data-base, inclusive em avaliações retrospectivas.
