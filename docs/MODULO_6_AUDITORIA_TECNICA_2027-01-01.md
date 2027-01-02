# Módulo 6 — Auditoria técnica e operacional

**Data:** 01/01/2027  
**Repositório:** Tokenizaa/LaudoImob · `main`  
**Commit auditado:** `abc934281f1a4ef1d7f1db2e2c7fe9d7195533bb`  
**Supabase:** `feokrnmcqfgumlhqdaov`  
**Produção:** `https://laudoimob.vercel.app`

## Veredito

O Módulo 6 **não está concluído**. Existe uma base funcional de descoberta/coleta, normalização, classificação de oferta, snapshots SHA-256 e persistência de candidatos. Ainda faltam elementos centrais de governança, revisão profissional, promoção controlada, persistência atômica, evidência privada e operação durável.

A 3.P permanece parcial. Não há prova de coleta do novo fluxo persistida no Supabase, revisão autenticada ou amostra aprovada alimentando o motor.

## 1. Estado verificado no Supabase

Consulta direta ao projeto em 01/01/2027:

| Estrutura | Registros |
|---|---:|
| `property_research_runs` | 1 |
| `property_research_candidates` | 27 |
| `property_research_candidate_observations` | 0 |
| `market_samples` | 0 |
| `valuation_evidence_links` | 0 |

Os 27 candidatos são todos de demonstração (`is_demo=true`), da fonte legada `quintoandar-com-br`, distribuídos entre `pendente`, `incompleto` e `descartado`. A única execução está `parcial` e é manual. Portanto, esses registros não demonstram coleta real nem persistência da 3.P.

RLS está habilitado nas quatro tabelas centrais. As observações têm apenas políticas/grants de SELECT e INSERT para `authenticated`, sem UPDATE/DELETE. Porém:

- `property_research_runs` e `property_research_candidates` ainda permitem DELETE por usuários com `properties.write`.
- `market_samples` permite INSERT/UPDATE/DELETE por `valuation.execute`.
- `market_samples.source_candidate_id` não possui FK para o candidato.
- `property_research_candidates.search_id` não possui FK para a execução.
- Não há índice único por organização/imóvel/URL canônica; a reconciliação por URL ocorre no cliente e pode sofrer corrida concorrente.
- `market_samples.area_type` aceita NULL e não há gate no banco que impeça promover candidato com área não identificada.
- O CHECK atual de `review_status` só aceita `pendente`, `incorporado`, `descartado`, `duplicado` e `incompleto`; não existe estado explícito `aprovado`.
- Não foi localizada tabela de eventos de revisão com ator, data, justificativa e versão da decisão.

Os buckets existentes (`attachments`, `documents`, `knowledge-documents`, `property-images`, `reports` e `avatars`) são privados. Não existe bucket específico de evidências de pesquisa. A reutilização de um bucket existente exige política de caminho e retenção claramente definida.

## 2. Persistência e revisão — gaps de implementação

O endpoint autenticado `POST /api/market/auto-search` verifica permissão e vínculo do imóvel, executa `executeNationalMarketSearch` e devolve o resultado. O cliente em `src/lib/autoResearchClient.ts` grava depois:

1. a execução em `property_research_runs`;
2. candidatos por upsert em `property_research_candidates`;
3. observações em uma segunda operação;
4. estado e histórico do imóvel.

Essas gravações não são uma transação única. Uma falha intermediária pode deixar execução, candidato e observação inconsistentes. A persistência ainda depende do navegador concluir a sequência.

Existe `updatePropertyResearchCandidateReview` em `dataService.ts`, mas ela apenas atualiza o candidato diretamente. Não exige justificativa para toda decisão, não registra evento imutável e não foi localizado uso em uma tela/workspace de revisão. Não há evidência de um fluxo profissional de aprovação ponta a ponta.

A promoção para `market_samples` não está protegida por uma operação transacional que confira, no banco, aprovação, natureza do dado, área tipada, preço, área, duplicidade, snapshot, organização e vínculo ao trabalho. A existência de `source_candidate_id` não constitui esse gate.

## 3. Fontes e coleta

### Chaves na Mão

Em 01/01/2027, o endpoint público `/.well-known/search` respondeu HTTP 200 em consulta de leitura básica. A resposta observada trouxe 15 resultados individuais com URL, preço anunciado, localização, tipo e características. Um título declarava explicitamente “77,00m² privativos”; outros resultados apresentavam metragem sem indicar a natureza da área.

Correções feitas nesta rodada:

- o parser só classifica a área quando o título/características contêm indicação textual explícita; caso contrário mantém `nao_identificada`;
- a mensagem do provedor distingue resultados com tipo de área explícito dos que continuam pendentes;
- o endpoint completo, já com query string, é validado antes da consulta;
- a regra robots é comparada com sensibilidade a maiúsculas/minúsculas.

A coleta representa **oferta anunciada**, não transação. O endpoint não fornece endereço completo e a revisão dos termos/licença de reutilização em escala continua pendente. A resposta HTTP observada pelo Firecrawl não substitui teste de execução no runtime Vercel.

### Outras fontes

- **IBGE:** útil para localidades e contexto territorial; não fornece preço individual de imóvel.
- **Dados.gov.br/CKAN:** a integração autenticada existe, mas metadados de catálogo não são registros individualizados. Cada recurso exige inspeção de conteúdo, dicionário, licença e campos antes de classificar uma linha como transação.
- **QuintoAndar:** páginas individuais públicas foram observadas em testes anteriores; isso não comprova cobertura nacional nem licença de reutilização em escala.
- **Imovelweb:** permanece bloqueado quando a página exige anti-bot; não usar stealth, CAPTCHA bypass ou outra forma de contorno.
- **Busca genérica na internet:** é descoberta de URLs, não uma fonte transacional nem uma autorização geral para coletar qualquer domínio.

## 4. Segurança, operação e migrações

- A validação de destinos externos agora inclui resolução DNS e rejeição de endereços privados/reservados antes de requisições dinâmicas.
- O Nominatim público direto foi desabilitado. A utilização depende de proxy único, cache e limite global compatível com a política do provedor.
- Ainda faltam fila durável, rate limit distribuído por fonte, retries controlados, telemetria por execução e monitoramento de cobertura.
- Os advisors do Supabase também apontaram alertas globais não específicos deste módulo: 17 funções SECURITY DEFINER executáveis por authenticated, extensão `pg_trgm` no schema public, proteção contra senhas vazadas desabilitada e 124 FKs sem índice de cobertura. Devem ser tratados em uma auditoria de segurança/plataforma, sem presumir que todos sejam causados pelo Módulo 6.
- O histórico de migrações do Supabase e os arquivos do repositório divergem em versões/nomenclaturas. Nesta rodada, os dois arquivos da 3.P foram renomeados para corresponder às versões registradas no banco (`20261229232742` e `20261229234306`). O restante da divergência precisa ser reconciliado antes de executar `db push`; não aplicar migrations em lote por suposição.

A criação de uma branch de desenvolvimento do Supabase foi tentada, mas a plataforma respondeu que Database Branching exige plano Pro ou superior. Nenhuma branch foi criada e nenhuma alteração estrutural experimental foi aplicada ao banco de produção.

## 5. Status por fase

| Fase | Status verificado | Trabalho que falta |
|---|---|---|
| 6.0 — Inventário e contratos | Parcial | Fechar inventário de legado, contratos versionados e reconciliação integral das migrations |
| 6.1 — Catálogo e governança | Não implementada no banco | Catálogo persistente com licença, termos, cobertura, campos, limites, status e prioridade |
| 6.2 — Conectores oficiais/territoriais | Parcial | Homologar recursos reais e dicionários; separar metadados de registros individualizados |
| 6.3 — Ofertas autorizadas | Parcial | Homologação de termos/licença e runtime para cada portal; manter bloqueios sem bypass |
| 6.4 — Extração/normalização/georreferenciamento | Parcial | Proveniência por campo, múltiplas áreas, geocodificação licenciada e imagens permitidas |
| 6.5 — Deduplicação/validação | Parcial | Deduplicação concorrente entre execuções, histórico de republicação e regras versionadas |
| 6.6 — Evidências/persistência | Parcial | RPC transacional, observações imutáveis, Storage privado, hashes e round-trip autenticado |
| 6.7 — Revisão profissional | Não implementada | Workspace, permissão específica, justificativa e trilha imutável |
| 6.8 — Integração com amostras/motores | Bloqueada/incompleta | Gate no banco e promoção transacional só após aprovação; vínculo e snapshot reproduzíveis |
| 6.9 — Operação contínua | Não implementada | Fila durável, retry, rate limit, telemetria, custo e alertas |
| 6.10 — Aceite integral | Não iniciado | E2E autenticado, segurança, conformidade e reprodução completa |

## 6. Próxima sequência de implementação

1. Fechar o contrato de fonte e o catálogo persistente (6.0–6.1), sem criar uma segunda entidade de imóvel/trabalho.
2. Reconciliar as migrations com o estado real do Supabase antes de qualquer publicação de DDL.
3. Implementar persistência atômica de execução + candidatos + observações, mantendo RLS e escopo por organização.
4. Implementar eventos imutáveis de revisão e uma permissão específica de revisão profissional.
5. Criar promoção transacional que exija decisão humana, natureza compatível, área tipada, preço/área válidos, proveniência e vínculo ao trabalho.
6. Integrar Storage privado e demonstrar round-trip.
7. Homologar fontes individualmente e executar E2E autenticado em ambiente isolado.

**Critério de conclusão:** não declarar o Módulo 6 nem a 3.P concluídos com base em CI, fixtures, uma consulta pública isolada ou existência de tabelas. É necessária prova operacional autenticada de coleta, persistência, revisão, promoção e reprodução pelo motor.
