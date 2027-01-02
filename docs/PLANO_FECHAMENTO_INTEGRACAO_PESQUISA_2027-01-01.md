# Plano de fechamento da integração de pesquisa de mercado

**Projeto:** LaudoImob  
**Branch canônica:** `main`  
**Data de abertura:** 2027-01-01  
**Escopo:** integração de fontes, coleta, evidências, persistência, revisão e liberação para cálculo.  
**Regra operacional:** durante a execução deste plano não iniciar pesquisa imobiliária real, não coletar anúncios reais e não promover dados sintéticos ou de teste para `market_samples`.

## Objetivo e critério de conclusão

Fechar uma única cadeia oficial de pesquisa, auditável e reproduzível, em que cada candidato tenha fonte autorizada, origem rastreável, snapshot imutável, campos com proveniência, validação determinística e decisão profissional explícita. O cálculo só poderá consumir amostras criadas a partir de candidatos oficiais aprovados.

A conclusão não será declarada por compilação isolada. Exige testes automatizados, validação de persistência, CI verde, deploy da `main` e verificação de saúde. Até todos os critérios críticos serem aprovados, a pesquisa/cálculo de produção permanece bloqueada.

## Princípios obrigatórios

1. Não inferir silenciosamente dados ausentes nem converter área total em útil/privativa/construída.
2. Não misturar anúncio, transação confirmada, cadastro imobiliário, estatística agregada, referência territorial e documento fornecido.
3. IBGE Localidades é validação territorial; estatísticas do IBGE são outra integração e não são amostras imobiliárias.
4. Dados.gov/CKAN fornece conjuntos e recursos; metadados de datasets não são candidatos nem amostras.
5. Somente fontes explicitamente registradas, autorizadas e habilitadas podem ser consultadas.
6. Não contornar CAPTCHA, login, paywall, robots ou mecanismos anti-bot. Fonte bloqueada permanece inativa.
7. Cada campo extraído deve preservar valor original, valor normalizado, fonte/caminho, data, confiança/estado de validação e limitações.
8. Amostras aprovadas devem apontar para candidato oficial, snapshot/hash e decisão de revisor. Nenhum caminho genérico de importação pode contornar isso.
9. A pesquisa deve persistir pelo backend e ser idempotente; o navegador não é responsável por concluir a gravação.
10. A quantidade-alvo de comparáveis válidos para revisão é definida pelo operador por trabalho; não há teto universal de cinco ou dez. A pesquisa itera até alcançar essa meta ou documentar o esgotamento das fontes permitidas. A meta não garante amostras aprovadas.

---

# Etapa 1 — Integridade do fluxo e barreiras de cálculo

**Resultado esperado:** um único fluxo oficial do endpoint à persistência, com evidência obrigatória e bloqueio de entradas não aprovadas.

### 1.1 Unificar endpoint e pipeline de evidências
- Fazer o endpoint oficial chamar o pipeline que anexa snapshot de evidência, hash SHA-256 e metadados de proveniência.
- Eliminar caminhos paralelos que retornem candidatos sem evidência equivalente.
- Manter a mesma implementação para interface e chamadas conversacionais.
- Critério: teste de contrato comprova que todo candidato persistível possui snapshot, hash, fonte e instante de coleta; falha fechada se faltar qualquer elemento obrigatório.

### 1.2 Persistência transacional no backend
- Criar/ajustar serviço server-side para abrir a execução, persistir candidatos e observações e finalizar estado/contagens.
- Usar idempotência por execução e canonical URL, respeitando organização, trabalho e imóvel.
- O navegador apenas acompanha o estado; não é responsável por salvar resultados.
- Critério: simular desconexão do navegador após a coleta e comprovar que execução, candidatos e snapshots permanecem no banco; repetir requisição não duplica dados.

### 1.3 Aprovação obrigatória antes de market_samples
- Centralizar criação de amostra em operação server-side que valida candidato, organização, trabalho, status aprovado, snapshot/hash e decisão de revisor.
- Rejeitar amostras sem `sourceCandidateId`, candidato inexistente, pendente/rejeitado, snapshot ausente ou divergência de escopo.
- Remover/fechar caminhos de gravação em lote que aceitem amostras livres sem vínculo aprovado.
- Critério: testes negativos para todos os bypasses e teste positivo apenas para candidato aprovado.

### 1.4 Barreira de procedência no motor determinístico
- O motor deve validar a procedência independentemente da UI e do serviço de persistência.
- Exigir vínculo candidato-amostra, snapshot/hash íntegro, decisão aprovada e consistência de organização/trabalho.
- Bloquear cálculo se qualquer amostra ativa não satisfizer os requisitos; não apenas emitir warning.
- Preservar regras de demonstração: dados `DEMO` nunca integram cálculo real.
- Critério: testes provam que amostra manual, sem fonte, sem snapshot, demo, pendente ou de outra organização impede o cálculo.

### 1.5 Corrigir catálogo e política de provedores
- Fazer catálogo de fontes ser a única autoridade para seleção dos coletores.
- Imovelweb com `blocked_without_bypass` não pode ser chamado pelo coletor genérico.
- Impedir fallback para busca irrestrita na internet fora de provedores cadastrados e habilitados.
- Critério: testes verificam que fonte desabilitada/bloqueada não é invocada e que nenhum domínio fora da allowlist entra como candidato.

**Gate da Etapa 1:** nenhum cálculo real pode ser iniciado antes dos cinco itens aprovados.

---

# Etapa 2 — Fontes oficiais, interpretação e cobertura

**Resultado esperado:** cada fonte tem adaptador explícito, contrato de dados, limitações e semântica verificável.

### 2.1 Unificar Dados.gov em um adaptador oficial
- Consolidar API REST autenticada e CKAN atrás de um único serviço de fonte, com configuração e telemetria coerentes.
- API key somente no backend; não expor segredo ao browser/logs.
- Separar descoberta de datasets, leitura de recursos, download e parsing em estados distintos.
- Critério: testes com respostas simuladas comprovam descoberta, paginação, download, erro, timeout, licença e limites sem depender de pesquisa real.

### 2.2 Separar catálogo de datasets de evidências imobiliárias
- Criar contratos/tipos e persistência próprios para dataset, resource, licença, dicionário, cobertura geográfica/temporal e versão.
- Dataset/resource nunca pode ser salvo como candidato individual nem como amostra.
- Critério: validação de schema e testes garantem que metadados estatísticos/territoriais não são convertidos em observações de imóveis.

### 2.3 Adaptadores de dicionário para ITBI
- Cada dataset precisa de mapeamento versionado de colunas, unidades, códigos, datas e semântica de valores.
- Distinguir preço declarado de valor venal, base tributária, valor de referência e demais campos.
- Preservar registro original permitido, licença, hash, dataset/resource, linha/chave e transformações.
- Não aceitar dataset sem dicionário validado.
- Critério: fixtures por dataset e testes de contrato cobrem campos ausentes, moeda, área, datas, códigos municipais e ambiguidades sem inferência.

### 2.4 Separar IBGE territorial de estatísticas oficiais
- Manter IBGE Localidades apenas para código/nome/UF/município.
- Criar adaptador separado para SIDRA/Censo ou outros produtos estatísticos oficiais, com período, unidade, agregação e geografia.
- Indicadores agregados contextualizam mercado, mas não são amostras comparáveis.
- Critério: testes demonstram que códigos territoriais e indicadores agregados não entram em `market_samples` nem no conjunto de comparáveis individuais.

### 2.5 Completar enriquecimento individual do Chaves na Mão
- Para cada resultado da busca, consultar a página individual somente quando permitido e dentro dos limites.
- Enriquecer campos publicados: endereço, CEP, preço, áreas tipificadas, características, custos, anunciante, datas, coordenadas, imagens e descrição.
- Guardar origem/caminho por campo, conflitos, indisponibilidade e ausência explicitamente.
- Critério: fixtures HTML/JSON-LD representam variações reais de layout; nenhum campo não publicado é preenchido por inferência.

**Gate da Etapa 2:** fonte só pode ser habilitada em produção quando adaptador, licença/acesso, contrato de extração, cobertura e testes estiverem documentados e aprovados.

---

# Etapa 3 — Qualidade, operação e aceite de produção

**Resultado esperado:** pesquisa controlável, deduplicada, observável e comprovadamente segura para alimentar os cálculos.

### 3.1 Consolidar deduplicação e identidade
- Canonicalizar URLs e IDs externos por portal.
- Detectar cross-posts e possíveis unidades duplicadas sem fundir registros apenas por semelhança de preço/área.
- Manter relações de duplicidade e evidências da decisão.
- Critério: fixtures de cross-post, URL repetida, mesmo endereço com unidades diferentes e anúncio relistado.

### 3.2 Consolidar pesquisa iterativa orientada à meta do operador
- Persistir a quantidade-alvo definida pelo operador por trabalho técnico; não impor teto universal nem default fixo de cinco/dez.
- Contabilizar candidatos válidos para revisão, não URLs, datasets, registros agregados ou duplicados.
- Continuar iterando consultas, páginas e fontes habilitadas; ampliar a abrangência mercadológica de forma justificada e registrada.
- Encerrar somente ao atingir a meta ou esgotar as fontes/consultas/abrangências permitidas, documentando progresso, limites e motivo da meta não atingida.
- Aplicar limites de requests, tempo, bytes, concorrência e orçamento por fonte; nunca relaxar validação para atingir quantidade.
- Critério: testes com meta acima de dez, esgotamento, reexecução, duplicidade e meta não atingida.

### 3.3 Histórico, snapshots e auditoria por fonte
- Preservar snapshots append-only, hash, horário de coleta, data de referência, versão do parser, termos/licença, warnings e alterações.
- Registrar proveniência por campo e decisões humanas imutáveis ou auditadas.
- Critério: reproduzir a transformação de um candidato a partir do snapshot e identificar a versão do coletor.

### 3.4 Testes integrados sem pesquisa real
- Construir fixtures controladas para portais, IBGE, Dados.gov/CKAN, ITBI, indisponibilidade, bloqueio, duplicidade e payload malformado.
- Testar fluxo API → coleta simulada → snapshot → persistência → revisão → aprovação → amostra → bloqueio/liberação do cálculo.
- Garantir isolamento por organização/trabalho e RLS.
- Critério: testes unitários, integração, E2E autenticado e regressão sem chamadas externas reais e sem dados de demonstração em tabelas produtivas.

### 3.5 Liberação controlada e monitoramento
- Confirmar CI, TypeScript, lint, testes, build e migrations.
- Confirmar commit em `main`, deploy Vercel no mesmo SHA e health check.
- Verificar logs, métricas por provedor, taxa de extração, falhas, latência, duplicidade e resultados vazios.
- Ativar fontes individualmente após aceite; manter bloqueio de cálculo até os gates críticos.
- Critério: checklist assinado com evidências e nenhum defeito crítico/alto aberto.

**Gate final:** somente liberar a pesquisa e os cálculos de produção após os três gates, com evidência de CI/deploy e aceite de cada fonte.

---

## Ordem de execução e dependências

1. Etapa 1 antes de qualquer promoção de candidatos ou cálculo.
2. Etapa 2 em seguida; cada fonte é habilitada individualmente após homologação.
3. Etapa 3 fecha qualidade, limites, histórico, E2E e deploy.
4. Nenhuma etapa pode ser marcada como concluída apenas por alteração de código; exige testes e evidências.
5. Se teste local, navegador autenticado ou operação de ambiente não puder ser executada neste ambiente, delegar somente essa parte ao agente local e retomar a auditoria aqui.

## Estado inicial

| Etapa | Estado |
|---|---|
| 1 — Integridade e barreiras | Implementação na main e migrations aplicadas; CI e E2E autenticado ainda pendentes |
| 2 — Fontes e interpretação | Implementação na main e catálogo ITBI semeado; CI e validação autenticada/deploy ainda pendentes |
| 3 — Qualidade e produção | Não iniciada |

**Auditoria prévia (revalidada no HEAD `9bd51db`):** o endpoint principal já chama `executeNationalMarketSearch()`, que anexa `sourceSnapshot` e `snapshotSha256` à resposta. Isso corrige a ausência de snapshot no retorno, mas não comprova persistência no servidor. O endpoint ainda mantém estado em memória e não grava a execução/candidatos/observações no banco. Permanecem as lacunas de aprovação obrigatória antes de `market_samples` e de validação de procedência no motor. O catálogo declarava Imovelweb como bloqueado, mas o coletor ainda o incluía. Essa última divergência foi corrigida nesta rodada: Imovelweb saiu da lista de coletores ativos, o catálogo passou a `configured: false` e o teste de regressão foi atualizado. O banco consultado estava sem execuções/candidatos/amostras nas tabelas verificadas.

## Diário de execução — 2027-01-01

- Revalidação do endpoint: `server.ts` já importa `executeNationalMarketSearch()` como pipeline oficial; `src/server/nationalMarketResearch.ts` anexa `sourceSnapshot` e `snapshotSha256` aos candidatos retornados. Isso confirma o snapshot no payload, mas ainda não resolve a persistência server-side.
- Correção executada: `src/server/portalCollectors.ts` mantém o parser legado do Imovelweb para fixtures, mas o exclui de `ACTIVE_PROVIDERS`; portanto não é consultado em runtime enquanto permanecer `blocked_without_bypass`.
- Catálogo corrigido: Imovelweb agora retorna `configured: false`, preservando `accessStatus: blocked_without_bypass`.
- Testes de regressão atualizados: a coleta pública deve retornar somente Chaves na Mão e QuintoAndar; a busca por transações não deve incluir Imovelweb.
- CI final: workflow `53229520899` aprovado — TypeScript, 46 arquivos de teste, 415 testes e build de produção.
- Deploy Vercel: `READY`, target `production`, branch `main`, commit `8a0372510423c69ff8026f1031210debbd871835`.
- Commits da correção: `62c5718`, `98aeed7`, `9bd51db`, `dadd785`, `8a03725` (todos em `main`).

**Proibição durante a execução:** não iniciar pesquisas reais, não chamar coletores externos para obter anúncios, não gravar amostras de teste em `market_samples` e não declarar produção homologada antes do gate final.


---

## Aditivo de governança e reconciliação — 2027-01-01 22:55 (America/Sao_Paulo)

Este aditivo prevalece sobre estados e parâmetros contraditórios das seções anteriores deste plano. O histórico anterior permanece preservado para auditoria.

### Meta de pesquisa — correção normativa do plano

A faixa fixa **3–10**, o default **5** e qualquer interpretação de cinco/dez como teto estão supersedidos pelo [ADR-0004](adr/ADR-0004-meta-de-pesquisa-definida-pelo-operador.md). A meta de comparáveis válidos para revisão é configurada pelo operador por trabalho. A orquestração continua iterando e expande fontes/consultas/abrangência de forma controlada até alcançar a meta ou documentar o esgotamento das fontes permitidas. A meta conta candidatos válidos para revisão, não amostras aprovadas. Não relaxar validações nem inventar, duplicar ou aprovar candidatos para atingir a meta.

### Reconciliação da Etapa 1 com os commits recentes

Na branch `main`, foram encontrados os seguintes commits posteriores ao último diário documentado neste arquivo:

- `1a8b3d5`: persistência server-side atômica dos resultados.
- `8b5568d`: remoção da persistência autoritativa no navegador.
- `27ddf64`: gravação de amostras encaminhada à RPC de candidato aprovado.
- `d9b2c36`: bloqueio de cálculo sem proveniência aprovada.
- `4addc8a`, `bd1b623`, `1c69aea`: RPC transacional, defaults e aprovação/incorporação atômicas.
- `cb91b82`: testes de proveniência no motor.
- `b3773ba`: persistência do cliente limitada à apresentação.
- `36e53c8`: recuperação de pesquisas concluídas a partir do PostgreSQL após cold start.

Esses commits alteram a avaliação anterior de 1.2, 1.3 e 1.4: há implementação relevante no código da `main`. Contudo, **não marcar os itens como homologados** até verificar migration aplicada no Supabase, CI do SHA correspondente, deploy no mesmo SHA, health check e fluxo autenticado ponta a ponta.

| Item | Estado reconciliado neste aditivo |
|---|---|
| 1.1 Pipeline e snapshot | Implementação anterior documentada; revisar contrato final e consumidores após os commits recentes |
| 1.2 Persistência server-side | Implementação presente na `main`; migration/round-trip autenticado ainda requerem prova |
| 1.3 Promoção transacional | RPC e chamadas atualizadas na `main`; aplicação da migration e testes negativos/positivos em ambiente requerem prova |
| 1.4 Gate no motor | bloqueio presente na `main`; validação integrada e autenticada requer prova |
| 1.5 Catálogo/provedores | Imovelweb permanece desabilitado conforme evidência anterior; revalidar catálogo/runtime no deploy atual |

**Etapa 1 permanece em execução**, até que todos os critérios acima sejam verificados no mesmo estado de código e ambiente. As Etapas 2 e 3 não são declaradas concluídas por este aditivo.

### Proibição operacional mantida

Não iniciar pesquisa imobiliária real nesta regularização documental. Antes disso, concluir a revisão da integração, fontes, persistência e bloqueios, conforme orientação do responsável do produto. Não promover dados sintéticos para `market_samples`.

### Evidência de release

A última CI/deploy historicamente registrada no texto anterior pertence ao SHA `8a03725...`, não aos commits `1a8b3d5`–`36e53c8`. O estado de CI, migrations aplicadas, Vercel e health check para `36e53c8` deve ser consultado e registrado separadamente. Não transportar a evidência verde anterior para um SHA posterior.

Consulte também [Governança](GOVERNANCA.md), [Estado atual auditado](ESTADO_ATUAL_2027-01-01.md) e [ADR-0004](adr/ADR-0004-meta-de-pesquisa-definida-pelo-operador.md).

---

## Aditivo de execução e validação — 2027-01-02

### Implementação consolidada da Etapa 1

A implementação dos cinco itens está presente na branch main e as migrations correspondentes foram aplicadas no Supabase de produção.

| Item | Implementação atual | Homologação |
|---|---|---|
| 1.1 | Pipeline nacional anexa snapshot, hash e proveniência ao candidato | Implementação confirmada; contrato integrado coberto pela CI pendente |
| 1.2 | RPC de persistência executada exclusivamente pelo service role; execução, candidatos e observações gravados em transação; status recuperável do PostgreSQL após cold start | Aplicação e privilégios verificados; teste autenticado ponta a ponta pendente |
| 1.3 | RPC de incorporação atômica; trigger valida candidato, aprovação, snapshot/hash, campos de origem e relação com o trabalho; gravações diretas foram revogadas | Migrations aplicadas; teste positivo/negativo autenticado pendente |
| 1.4 | Motor determinístico falha fechado quando amostras ativas não têm candidato, snapshot/hash e tipo de área | Testes de regressão adicionados; CI pendente |
| 1.5 | Imovelweb permanece fora dos coletores ativos enquanto blocked_without_bypass | Implementação e testes anteriores mantidos |

### Controles verificados no Supabase

- Persistência de pesquisas, candidatos e observações restrita ao RPC server-only.
- Usuários autenticados não possuem INSERT/UPDATE/DELETE direto nas tabelas de execução/candidatos/observações.
- Usuários autenticados não possuem INSERT/DELETE direto em market_samples; atualização permitida apenas com trigger de integridade.
- RPC de revisão e RPC de incorporação exigem permissões organizacionais.
- O trigger impede alteração dos campos extraídos em relação ao candidato e exige que o trabalho pertença ao imóvel do candidato.
- O RPC de incorporação grava a decisão e a amostra na mesma transação.
- Nenhum registro foi criado durante a implementação: property_research_runs, property_research_candidates, property_research_candidate_observations e market_samples continuam com zero linhas.

### Evidência de release desta rodada

- Código em main: commit 435b35b5084d0cfbc3d7a88567702d654dd7e81b.
- Vercel Production: deployment dpl_FzBw4rbe7CfnBDDTeB35MXSfRcbA, estado READY, mesmo SHA da main.
- /api/health/ready: HTTP 200.
- CI para o SHA 435b35b: workflow 53233688361 aguardando execução; workflow anterior permaneceu in_progress sem disponibilizar etapas/logs. Não declarar CI verde até obter conclusão explícita.
- Testes autenticados com servidor local ainda precisam validar pesquisa → persistência → leitura após cold start → revisão → incorporação → cálculo.

**Estado:** implementação da Etapa 1 concluída; gate de homologação ainda aberto por CI e E2E autenticado. Nenhuma pesquisa imobiliária real foi iniciada. Etapas 2 e 3 continuam pendentes.
---

## Aditivo de execução — Etapa 2 (2027-01-02)

**Estado de implementação:** os cinco itens da Etapa 2 foram implementados na branch `main`. A etapa ainda não deve ser declarada homologada até CI verde, deploy no mesmo SHA e validação autenticada do endpoint de catálogo. Nenhuma pesquisa imobiliária real foi executada.

### 2.1 — Dados.gov REST + CKAN

- Criado `src/server/dadosGovCatalog.ts`, serviço unificado para a API REST autenticada e CKAN público (`package_search`/`package_show`).
- A API REST usa `DADOS_GOV_API_KEY` exclusivamente no backend; CKAN público não depende dessa chave.
- Paginação limitada e concorrência limitada, detalhes separados, limite de datasets/recursos, timeout, validação HTTPS/DNS e download streaming com teto de 50 MiB.
- Download e parsing têm estados separados; conteúdo baixado recebe SHA-256, status, data e erro. Parsing ITBI exige recurso previamente baixado e com hash.
- Adicionado `GET /api/integrations/dados-gov/catalog`, protegido por autenticação e sem cache público.
- Dataset e recurso nunca são convertidos em `RawMarketListing` ou `market_samples`.

### 2.2 — Catálogo próprio e persistência

- Criadas `market_data_datasets`, `market_data_resources` e `market_data_dictionary_versions`.
- Persistidos metadados, publicador, licença, cobertura temporal/geográfica, tags, URLs, recursos, versões de dicionário, hashes e estados de processamento.
- RLS habilitada; `authenticated` possui somente leitura e `service_role` realiza sincronização.
- A sincronização preserva decisões de revisão e estados de download/parsing quando os metadados não mudam.
- O catálogo é global e contém somente metadados públicos; não contém registros individuais de imóveis.

### 2.3 — Dicionários ITBI versionados

- Adaptador `porto_alegre_itbi`, versão `published-current`: `base_de_calculo` é tratado como base da guia, não como preço declarado. `data_pagamento` não é assumida como data do negócio.
- Adaptador `belo_horizonte_itbi_reports`, versão `2025-01`: `Valor Declarado` separado de `Valor Base Cálculo`; `Área Construída Adquirida` e `Área Adquirida Unidades Somadas` não são assumidas como área integral de uma unidade.
- Parser CSV vinculado ao dicionário selecionado; preserva campos de origem em memória, número da linha e hash canônico do registro.
- Parsing grava somente resumo operacional; não grava linhas como candidatos nem amostras.
- Ambos os adaptadores estão em modo contextual (`eligibleForComparable=false`) até que licença, semântica e área integral sejam comprovadas. Nenhum comparável ITBI é liberado.

### 2.4 — IBGE territorial separado de estatísticas

- IBGE Localidades permanece somente como referência territorial para código, nome, município e UF; sua natureza foi corrigida para `outra_referencia`.
- Criado `src/server/ibgeOfficialData.ts` para SIDRA: metadados do agregado, períodos e valores por variável/localidade.
- Cada observação SIDRA carrega agregado, variável, período, código municipal, nível geográfico N6, unidade quando publicada, nome do agregado/variável e URL de origem.
- SIDRA é `estatistica_agregada`, possui `individualComparable=false` e não participa da geração de candidatos imobiliários.

### 2.5 — Enriquecimento individual Chaves na Mão

- O coletor consulta página individual de cada resultado elegível (até cinco por execução), respeitando robots, HTTPS, domínio permitido e timeout.
- Campos de preço, área/tipo de área, endereço, CEP, características, custos, anunciante, datas, coordenadas, imagens e descrição recebem origem/caminho por campo.
- Diferenças entre resultado de busca e página individual são preservadas como conflito; candidato fica incompleto e a incorporação é bloqueada.
- O snapshot/hash inclui `fieldEvidence`; trigger PostgreSQL adicional impede incorporar amostra quando houver conflito não resolvido.
- O fallback genérico de busca irrestrita na internet foi removido; demos usam os mesmos coletores de portais permitidos.

### Evidência Supabase

- Migrations remotas e nomes de arquivo reconciliados:
  - `20270102021619_create_public_market_data_catalog`
  - `20270102022340_version_itbi_dictionary_mapping_hashes`
  - `20270102022826_seed_municipal_itbi_dictionary_catalog`
  - `20270102023448_add_dataset_resource_processing_states`
  - `20270102024007_block_conflicted_portal_field_evidence`
- Catálogo municipal semeado: 2 datasets, 3 recursos e 2 versões de dicionário.
- Ambos os dicionários estão `pending`; licença está `unknown`; `source_sha256` permanece nulo até download verificável do PDF; `mapping_sha256` é válido.
- Recursos permanecem `not_started`/`not_started`; nenhum arquivo foi baixado ou processado nesta etapa.
- Tabelas `property_research_runs`, `property_research_candidates`, `property_research_candidate_observations` e `market_samples` não receberam registros desta execução.

### Gate e limitações

- A etapa está implementada, mas não homologada até obter CI verde e deploy do SHA atual.
- Testes com fixtures validam REST/CKAN, download com limites, dicionários ITBI, SIDRA, limites de fontes e enriquecimento/conflicto de página individual.
- A integração autenticada ao endpoint `/api/integrations/dados-gov/catalog` e o teste de servidor local após cold start permanecem no gate de ambiente.
- ITBI permanece contextual, não elegível para comparáveis; licenças ainda não foram aprovadas.
- Não houve coleta de anúncios, download de recursos, pesquisa real ou promoção de amostras.

**Status consolidado:** Etapa 1 — implementação concluída, homologação pendente; Etapa 2 — implementação concluída, homologação pendente; Etapa 3 — não iniciada.
---

## Aditivo de validação — CI e publicação (2027-01-02)

- SHA de código validado: `942be1edabb331d72fba1ec2fb0cebf5acef164e`.
- GitHub Actions: workflow `53237806012` concluído com sucesso; TypeScript aprovado; 50 arquivos de teste e 429 testes aprovados, zero falhas.
- Supabase: as cinco migrations de catálogo/ITBI/recursos/conflitos constam na tabela remota com as mesmas versões dos arquivos em `supabase/migrations/`.
- Produção Vercel ainda está no deployment `dpl_GeYThrf7cxzB2VLpzymBxPJRZf7Q`, commit `7894f13d7760c98861a02ee765d73db7a084c1e5`, estado READY. Health check HTTP 200; o endpoint novo de catálogo responde 401 sem autenticação, confirmando proteção da rota.
- Tentativa de publicar o SHA `942be1e` foi bloqueada pela Vercel com HTTP 402 `api-deployments-free-per-day`, limite de mais de 100 deployments/dia, com retry indicado de 86.400 segundos. Não há CLI Vercel instalada neste ambiente para fallback; nenhuma configuração de cobrança foi alterada.
- Portanto, o código está na main e passou CI, mas o deployment de produção ainda precisa receber o SHA atual quando a cota permitir.
- E2E autenticado com servidor local continua pendente; usar ambiente Supabase isolado/mock, nunca o banco produtivo para testes de escrita.

**Status após CI:** Etapa 1 — implementação e CI concluídos; E2E local pendente. Etapa 2 — implementação e CI concluídos; publicação do SHA atual bloqueada pela cota Vercel e E2E local pendente. Etapa 3 — não iniciada. Nenhuma pesquisa imobiliária real ou amostra foi criada.