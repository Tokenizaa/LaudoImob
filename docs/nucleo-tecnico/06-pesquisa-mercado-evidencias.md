# Módulo 6 — Pesquisa de Mercado e Evidências

**Status:** incluído no Plano Mestre; especificação e execução ainda pendentes. A entrega 3.P é o recorte antecipado para apoiar a validação da Fase 3.
**Repositório:** `Tokenizaa/LaudoImob`, branch `main`.
**Persistência oficial:** Supabase (não Firestore/Firebase).
**Abrangência pretendida:** nacional, condicionada à disponibilidade e às permissões de cada fonte.

## 1. Missão

Localizar, coletar, preservar, estruturar, qualificar e disponibilizar evidências imobiliárias verificáveis para trabalhos de avaliação e perícia. O módulo deve permitir demonstrar a origem, a natureza, a data, as transformações, as limitações e as decisões humanas associadas a cada dado.

O objetivo não é maximizar a quantidade de anúncios. É produzir amostras tecnicamente utilizáveis, com procedência demonstrável e sem transformar dados incompletos em fatos confirmados.

## 2. Limites e princípios obrigatórios

1. Oferta anunciada, transação efetivamente realizada, cadastro fiscal/imobiliário, estatística agregada e referência contextual são naturezas diferentes e nunca podem ser confundidas.
2. Preço anunciado não é preço de venda confirmado. Valor venal, base de ITBI e valor cadastral não são automaticamente valor de mercado.
3. Descobrir metadados de um conjunto de dados não equivale a obter registros individualizados.
4. Nenhum atributo ausente pode ser inventado, inferido silenciosamente ou preenchido por IA como fato.
5. Cada coleta preserva fonte, URL/identificador, instante da coleta, data de referência, conteúdo bruto permitido, hash e limitações.
6. A coleta deve respeitar termos de uso, licenças, direitos autorais, LGPD, robots/políticas aplicáveis, limites de taxa e controles de acesso. Não contornar autenticação, CAPTCHA, paywall ou anti-bot.
7. Fontes gratuitas são preferidas, mas gratuidade não implica autorização de reutilização nem confiabilidade automática.
8. A IA extrai, classifica e aponta inconsistências; validações determinísticas e revisão profissional governam a aprovação.
9. Candidato coletado não é amostra aprovada. A incorporação em `market_samples` exige critérios explícitos e revisão autorizada.
10. Dados de demonstração são segregados e jamais entram em avaliação real.
11. A indisponibilidade de uma fonte não deve impedir consulta às demais; a cobertura efetiva deve ser reportada sem promessas de disponibilidade nacional uniforme.
12. Reutilizar e evoluir `property_research_candidates` e `market_samples` existentes após auditoria de schema. Não criar cadastros paralelos sem justificativa arquitetural.

## 2.1. Documentação histórica e reaproveitamento

Os documentos `docs/PESQUISA_MERCADO_E_CORRECOES.md` e `RELATORIO_COLETORES_PORTAIS.md` registram trabalho e arquitetura de uma geração anterior do produto, incluindo referências a Firestore e coletores antigos. Devem ser tratados como material histórico para auditoria, não como prova de que os conectores ou fluxos estejam ativos no LaudoImob atual. Na fase 6.0, cada componente será localizado no repositório, testado e classificado como reutilizável, adaptável, obsoleto ou inexistente. Nenhuma dependência Firebase/Firestore será reintroduzida. O arquivo `docs/market-research-sources.md` é referência conceitual complementar e também deverá ser conferido contra as fontes e permissões atuais.

## 3. Naturezas de dados

| Código conceitual | Natureza | Uso permitido |
|---|---|---|
| `anuncio` | Oferta publicada para venda/locação | Evidência de oferta; não declarar transação |
| `transacao_confirmada` | Negociação/transmissão com evidência suficiente | Evidência de transação, conforme cobertura e limitações da fonte |
| `cadastro_imobiliario` | Cadastro fiscal, IPTU, PGV ou referência cadastral | Contexto/cadastro; não tratar automaticamente como preço negociado |
| `estatistica_agregada` | Índices, médias e dados populacionais/territoriais | Contextualização e análise agregada; não usar como comparável individual |
| `referencia_territorial` | Zoneamento, infraestrutura, mapas, equipamentos e entorno | Caracterização locacional |
| `documento_fornecido` | Contrato, escritura, matrícula, ficha ou evidência fornecida | Evidência documental, sujeita à verificação de autenticidade e pertinência |

A classificação técnica final deve preservar o valor original e a taxonomia efetivamente adotada no schema; este documento define a semântica, não autoriza renomear enums existentes sem migração compatível.

## 4. Catálogo inicial de fontes

### 4.1 Oficiais e públicas
- IBGE: localidades, códigos municipais, setores censitários, malhas e estatísticas territoriais.
- Geoportais e dados abertos municipais/estaduais: zoneamento, uso do solo, infraestrutura, cadastros e dados fiscais, conforme publicação.
- Portal Brasileiro de Dados Abertos e catálogos CKAN: descoberta de datasets, com inspeção do recurso e do conteúdo antes de qualquer uso.
- Bases públicas de transações/ITBI: somente quando o município disponibilizar dados individualizados, com campos, período, licença e metodologia compreendidos.
- OpenStreetMap: ruas e pontos de interesse como base colaborativa de contexto, observadas licença, atribuição e política dos serviços.

### 4.2 Ofertas de mercado
- Portais imobiliários e páginas de imobiliárias/corretores, somente por APIs, feeds, exportações, páginas ou mecanismos cuja coleta e reutilização sejam permitidas.
- Integrações/parcerias com imobiliárias para dados de ofertas e, quando possível, confirmação de negociações.
- Importação manual/CSV/documental com identificação do responsável e da origem.

Portais a investigar não são integrações garantidas. QuintoAndar, Chaves na Mão, Imovelweb, ZAP e Viva Real devem ter status individual de disponibilidade, autorização, cobertura, campos e limitações. Bloqueios não serão contornados.

### 4.3 Critério de priorização
Priorizar: fonte oficial e reutilizável; API/feed/documentação pública; cobertura e atualização demonstráveis; identificadores estáveis; campos necessários; licença compatível; custo operacional baixo. Registrar fonte indisponível ou não autorizada em vez de simular sucesso.

## 5. Fluxo funcional completo

1. Receber o imóvel avaliando e o escopo do trabalho técnico.
2. Validar os atributos disponíveis e separar confirmados, declarados, estimados e ausentes.
3. Definir estratégia de busca por tipologia, região de influência, período e características relevantes; raio fixo não deve ser a única regra.
4. Consultar catálogo de fontes e selecionar adaptadores disponíveis.
5. Executar coletas isoladas, com timeout, rate limit, cache, retry controlado e telemetria.
6. Preservar evidência original permitida e registrar execução, fonte, data e versão do coletor.
7. Extrair dados estruturados; manter bruto e normalizado separados.
8. Normalizar moeda, preço, áreas, unidades, endereço, tipologia e atributos.
9. Geocodificar com fonte e precisão declaradas; coordenadas aproximadas nunca devem ser exibidas como endereço confirmado.
10. Deduplicar por identificadores da fonte, URL canônica e similaridade de atributos, mantendo vínculos entre duplicatas e decisão.
11. Validar completude, consistência, temporalidade, localização, tipologia, preço/área e evidências.
12. Classificar qualidade/confiança e registrar motivos objetivos; score não substitui revisão.
13. Encaminhar candidatos para revisão profissional, com aprovação, rejeição ou solicitação de complementação.
14. Incorporar apenas os aprovados à estrutura de amostras utilizada pelo trabalho, preservando vínculo ao candidato e snapshot.
15. Expor amostras ao catálogo/motor de cálculo por contrato tipado, com natureza e proveniência.
16. Gerar relatório de cobertura, limitações, fontes consultadas, falhas e lacunas.

## 6. Modelo de evidência e rastreabilidade

Cada candidato deve preservar, conforme disponibilidade e permissões:
- fonte e tipo/natureza do dado;
- identificador externo e URL canônica;
- data/hora de coleta e data de referência/publicação/atualização;
- conteúdo bruto ou captura permitida, hash criptográfico e local privado no Supabase Storage;
- versão do adaptador, versão do extrator e modelo de IA quando utilizado;
- campos extraídos e campos normalizados, com origem por campo;
- estado de cada atributo: confirmado pela fonte, declarado, inferido, não informado ou conflitante;
- precisão geográfica e fonte da geocodificação;
- histórico de mudanças de preço/status e novas coletas;
- duplicatas relacionadas;
- erros, limitações e avisos de coleta;
- validações executadas, resultado e regras/versões;
- autor, data, justificativa e decisão da revisão profissional;
- vínculo ao imóvel avaliando, trabalho técnico, amostra e snapshot de cálculo.

Preservar o original sem sobrescrita. Nova coleta cria nova observação/versionamento; não apaga a evidência histórica.

## 7. Validação e governança

### Validações determinísticas mínimas
- preço total positivo, moeda identificada e coerência aritmética do preço/m²;
- área positiva com tipo de área explicitado (privativa, útil, construída, terreno, total ou outra);
- endereço/localização e precisão compatíveis com a afirmação;
- tipologia e finalidade compatíveis;
- dormitórios, banheiros, vagas, padrão, conservação e idade somente quando documentados;
- data de referência e atualidade dentro da política configurada;
- detecção de anúncio removido/inativo sem apagar histórico;
- identificação de preço/área divergentes entre título, descrição e campos estruturados;
- duplicidade e possível republicação;
- consistência entre moeda, unidade e valor;
- integridade de URL, hash e evidência.

### Estados recomendados
`coletado` → `extraido` → `normalizado` → `pendente_revisao` → `aprovado` ou `rejeitado`.
Estados de erro, bloqueio, incompleto e duplicado devem ser explícitos e não equivaler a aprovação.

### Confiança
Manter classificação explicável da evidência, separada de grau de fundamentação/precisão normativa. A pontuação deve indicar quais critérios foram satisfeitos e quais faltam; nunca converter automaticamente confiança em aprovação.

### Revisão profissional
Aprovar/rejeitar requer usuário autorizado, timestamp e justificativa. Alterações posteriores geram nova versão/decisão auditável. Outliers podem ser sinalizados, mas não excluídos automaticamente.

## 8. Arquitetura técnica pretendida

- Supabase/Postgres: catálogo de fontes, execuções, candidatos, observações históricas, revisões, amostras e vínculos.
- Supabase Storage privado: evidências e arquivos, com políticas RLS e URLs assinadas quando apropriado.
- Vercel: endpoints autenticados e execução assíncrona compatível com limites serverless; usar fila/persistência durável se a pesquisa exceder o tempo de uma requisição.
- Firecrawl: extração de páginas permitidas e acessíveis; não é autorização para contornar restrições do site.
- Adaptadores próprios: contratos comuns, isolamento por provedor, limites, timeout, cache, observabilidade e testes com fixtures.
- IBGE/geoportais/CKAN: conectores oficiais e genéricos, sem hardcode municipal quando houver padrão reutilizável.
- NVIDIA NIM: extração assistida e classificação de conteúdo não estruturado; saída sempre validada contra schema e evidência.
- Geocodificação: provedores escolhidos conforme política, cobertura, licença e limites; não realizar scraping/uso massivo de serviços públicos incompatível com seus termos.
- RAG: reservado à recuperação de documentos e conhecimento técnico; registros estruturados de mercado permanecem em tabelas relacionais e não dependem de embeddings para serem consultados.

### Regras de segurança
RLS por organização/trabalho; segredos somente no servidor; validação de URL para mitigar SSRF; allowlist de domínios quando aplicável; bloqueio de IPs privados/metadata endpoints; limites por usuário/empresa/fonte; sanitização de HTML; proteção contra conteúdo malicioso; retenção e exclusão conforme política; logs sem dados pessoais desnecessários.

## 9. Fases completas do Módulo 6

| Fase | Escopo | Critério de aceite |
|---|---|---|
| 6.0 — Inventário e contratos | Auditar tabelas e coletores existentes, legado e dependências; definir taxonomia, contratos e arquitetura Supabase/Vercel | Mapa de reaproveitamento, gaps, contratos versionados e decisão arquitetural |
| 6.1 — Catálogo e governança de fontes | Cadastro de fontes, natureza, licença, termos, cobertura, campos, limites, status e prioridade | Cada fonte possui ficha verificável e estado operacional; nenhuma integração presumida |
| 6.2 — Conectores oficiais e territoriais | IBGE, catálogos abertos, CKAN/geoportais e camadas de contexto; adaptadores municipais genéricos quando viáveis | Testes com fontes reais, metadados e limitações; sem confundir dataset descoberto com transação |
| 6.3 — Coletores de ofertas autorizados | APIs, feeds, exportações ou páginas com coleta permitida; conectores independentes e tolerantes a falhas | Coleta real demonstrada em fontes autorizadas; bloqueios reportados sem bypass |
| 6.4 — Extração, normalização e georreferenciamento | Bruto/normalizado, tipos de área, moeda, unidades, endereços, geocodificação e imagens permitidas | Fixtures e casos reais cobrem campos, ausências, conflitos e precisão geográfica |
| 6.5 — Deduplicação e validação | Duplicatas, qualidade, temporalidade, inconsistências, score explicável e estados | Casos de teste demonstram detecção sem exclusão silenciosa ou aprovação automática |
| 6.6 — Evidências e persistência Supabase | Execuções, snapshots, Storage privado, hashes, histórico, RLS e auditoria | Round-trip autenticado, isolamento entre empresas e reprodução da evidência |
| 6.7 — Workspace de revisão profissional | Busca, filtros, comparação lado a lado, evidências, histórico e decisões | Usuário autorizado aprova/rejeita com justificativa; trilha completa |
| 6.8 — Integração com amostras e motores | Promoção controlada para `market_samples`, contratos tipados e snapshots consumidos pela Fase 3 | Amostras aprovadas alimentam cálculo; rejeitadas/pendentes/demo não entram |
| 6.9 — Operação, cobertura e qualidade contínua | Observabilidade, filas/retries, limites, custos, monitoramento de fonte, relatórios e regressão | Falhas recuperáveis, cobertura mensurável, alertas e testes de regressão |
| 6.10 — Aceite integral | Auditoria de segurança, conformidade de uso, E2E autenticado, documentação e revisão profissional | Fluxo completo demonstrado com dados rastreáveis, sem bloqueios críticos e com limitações explícitas |

As fases 6.0–6.10 compõem a conclusão integral do módulo. A entrega 3.P não substitui nem encerra nenhuma delas.

## 10. Entrega antecipada 3.P — recorte mínimo para validar a Fase 3

A 3.P é uma entrega transversal, executada após estabilizar o conjunto de alterações já em curso na 3.1 e antes de declarar a validação integrada da 3.1 concluída. Não paralisa nem reescreve o motor.

Escopo estritamente necessário:
1. Auditar/reutilizar `property_research_candidates` e `market_samples` atuais.
2. Confirmar pelo menos um fluxo real de coleta permitido, com fonte, URL, data e campos extraídos; se uma fonte bloquear acesso ou não autorizar coleta, registrar bloqueio e usar outra fonte permitida.
3. Persistir candidato e evidência no Supabase, sem Firestore.
4. Normalizar preço, área com tipo explícito, tipologia, localização e natureza da informação.
5. Deduplicar e executar validações determinísticas mínimas.
6. Disponibilizar revisão humana e impedir promoção automática.
7. Promover apenas amostras aprovadas e elegíveis para um caso de teste controlado.
8. Executar o motor comparativo com esse snapshot, preservar memória e demonstrar persistência/reprodução.
9. Documentar lacunas de cobertura e dados reais que ainda dependam de confirmação profissional.

Aceite da 3.P:
- fonte e coleta reproduzíveis;
- candidato e evidência persistidos no Supabase;
- natureza oferta/transação preservada;
- dados ausentes permanecem ausentes;
- duplicatas e inconsistências sinalizadas;
- aprovação humana auditada;
- apenas amostras aprovadas alimentam o motor;
- snapshot e resultado reproduzíveis;
- CI e teste integrado aprovados.

A 3.P não exige cobertura nacional completa, integração de todos os portais ou UI final do Módulo 6. Esses itens pertencem às fases 6.x.

## 11. Dependências e integração com os demais módulos

- Módulo 1 fornece conhecimento técnico/normativo sobre fontes, métodos e tratamento, mas não substitui dados estruturados de mercado.
- Módulo 2 define requisitos metodológicos e suficiência de dados para cada método.
- Módulo 3 consome amostras aprovadas por contrato; não realiza coleta.
- Módulo 4 pode referenciar fontes e evidências no laudo/dossiê.
- Módulo 5 bloqueia emissão diante de proveniência ausente, duplicidade não resolvida, amostra não aprovada ou natureza de dado incompatível.
- O Módulo 6 mantém autonomia de coleta e gestão, sem criar uma segunda entidade de imóvel/trabalho.

## 12. Critério de conclusão do Módulo 6

O módulo só estará concluído quando as fases 6.0–6.10 forem aceitas individualmente, fontes estiverem documentadas, coletores permitidos funcionarem com cobertura real demonstrada, evidências estiverem preservadas e isoladas por RLS, revisão profissional estiver auditada, amostras aprovadas integrarem os motores e o fluxo ponta a ponta tiver evidência autenticada.

A existência de conectores no código, testes com fixtures, quantidade de anúncios ou uma coleta isolada não prova a conclusão integral.

## 13. Registro de execução antecipada 3.P — 29/12/2026

**Status: parcialmente implementada; o módulo completo 6.0–6.10 permanece não iniciado/concluído como trilha integral.**

Já implementado para suportar a validação da Fase 3:
- orquestração de pesquisa em passagem única;
- snapshot estruturado com hash SHA-256;
- classificação explícita de tipo de área e bloqueio de incorporação quando não identificado;
- exigência de município/UF explícitos e campos inequívocos para registros ITBI individualizados;
- histórico append-only de observações, com RLS e escopo por organização;
- verificação de permissão e vínculo do imóvel no endpoint de pesquisa;
- migration aplicada no Supabase do projeto.

**Evidência automatizada:** [GitHub Actions 52639882168](https://github.com/Tokenizaa/LaudoImob/actions/runs/52639882168), com TypeScript, 44 arquivos/398 testes e build aprovados. Uma fixture foi então ajustada para reproduzir exatamente a formatação observada na resposta real (espaço não separável no preço e área decimal); a CI dessa revisão está em execução.

**Ainda pendente:** pesquisa real executada em sessão autenticada, persistência demonstrada por leitura autenticada, revisão profissional e incorporação controlada. Os 27 candidatos existentes permanecem sem promoção e nenhuma amostra foi criada automaticamente. A aprovação do CI não substitui a prova operacional.


### Fonte pública confirmada durante a 3.P

O portal Chaves na Mão disponibiliza o endpoint público `https://www.chavesnamao.com.br/.well-known/search?q={consulta}`. A resposta real consultada em 29/12/2026 retornou 15 anúncios para Porto Alegre, com URL individual, preço anunciado, bairro/município, tipologia e características. O `robots.txt` permite `/.well-known/` e declara `Content-Signal: search=yes, ai-input=yes, ai-train=no`; a regra específica `Allow: /.well-known/` prevalece sobre `Disallow: /*?*` para esse caminho. O adaptador está implementado em `src/server/portalCollectors.ts`; o parser foi testado com os campos e a formatação real (incluindo preço com espaço não separável e área decimal).

A natureza desses registros é **oferta anunciada**, não transação confirmada. O endpoint não identifica se a metragem é área privativa, útil ou construída; o adaptador mantém `areaType = nao_identificada`, impedindo incorporação automática. A inspeção de uma página individual também mostrou divergência entre texto de indisponibilidade e JSON-LD `InStock`. O endpoint e as regras públicas foram confirmados, mas os termos contratuais/licença de reutilização em escala ainda precisam de revisão. A execução HTTP pelo runtime Vercel, persistência autenticada e revisão profissional continuam pendentes.

### Bloqueio de publicação e prova operacional

A correção de importações ESM sem extensão foi aplicada na `main` e passou pelo TypeScript/CI. Entretanto, o deployment ativo ainda aponta para o commit `30aa6e5`, anterior à correção. A API Vercel respondeu HTTP 402 com limite `api-deployments-free-per-day` e janela de 24 horas ao tentar publicar a revisão corrigida. Em nova consulta, `/api/health/ready` continua respondendo `503 BOOTSTRAP_FAILED`.

O Supabase confirma 27 candidatos existentes, 0 amostras em `market_samples` e 0 observações em `property_research_candidate_observations`: nenhuma coleta do novo adaptador foi persistida. A tabela de observações tem RLS habilitado e privilégios `authenticated` limitados a `SELECT` e `INSERT` (sem `UPDATE`/`DELETE`). Portanto, 3.P continua parcial. Após a janela de deploy: publicar a revisão, validar prontidão, executar pesquisa em sessão autenticada, comprovar snapshot/observação recuperáveis, revisão profissional e incorporação controlada somente se os dados atenderem aos critérios.
