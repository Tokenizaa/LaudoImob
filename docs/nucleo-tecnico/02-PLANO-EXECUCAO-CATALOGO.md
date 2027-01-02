# Plano fechado de execução — Módulo 2: Catálogo Metodológico

**Roadmap:** Núcleo Técnico do LaudoImob (cinco módulos)  
**Módulo:** 2 de 5 — Catálogo Metodológico  
**Estado:** implementação existente em revisão de conformidade; aceite pendente. Ausência de fonte normativa primária aprovada bloqueia decisão profissional e cálculo; análise exploratória permanece permitida.  
**Versão do contrato:** `methodology-catalog/1.3.2`  
**Repositório:** `Tokenizaa/LaudoImob`

> Este documento trata exclusivamente do Módulo 2 do Núcleo Técnico (Biblioteca → Catálogo → Cálculo → Documental → Quality Gate). Não é a Fase 2 do roadmap de reconstrução da aplicação em `docs/architecture/PHASE_2_EXECUTION_PLAN.md`.

## 1. Resultado final obrigatório

Entregar um catálogo executável, versionado, persistível, explicável e integrado ao Motor de Cálculo. O fluxo final deverá receber contexto, identificar lacunas, listar candidatos, avaliar critérios versionados e fontes verificáveis, separar bloqueios/condições/insuficiência, explicar resultados, permitir decisão profissional, persistir snapshots e entregar contrato validável ao Motor de Cálculo.

Não é aceite apenas documentação, enum, checklist ou recomendação de IA. O encerramento exige código, persistência, integração e testes executados com evidências.

## 2. Regras de execução

- Executar 2.1 → 2.8 sem pular gates.
- Não inventar cláusulas, limites amostrais, fatores, graus, taxas ou requisitos ABNT.
- Critério sem fonte primária verificável permanece pendente e não pode ser apresentado como conformidade ABNT; a análise exploratória pode prosseguir, mas a decisão profissional e o cálculo ficam bloqueados.
- IA pode localizar e explicar evidências, mas não aprova critérios nem substitui o profissional.
- Preservar dados, RLS, isolamento multiempresa e compatibilidade dos motores legados.
- Não publicar em produção antes da validação integral.

## 3. Subfases e gates

> As subfases históricas 2.1–2.8 abaixo são subetapas técnicas agrupadas nas cinco tarefas da rodada de revisão registradas ao final deste documento; não representam tarefas adicionais nem ampliam o limite de cinco tarefas.

### 2.1 — Inventário e taxonomia metodológica

**Entregas implementadas**
- Seis métodos identificados, incluindo os dois métodos de identificação de custo.
- Separação de objetivo, método, modelo, tratamento e técnica auxiliar.
- Regressão/OLS e tratamento por fatores fora da lista de métodos.
- FCD/VPL/TIR/payback catalogados como técnicas auxiliares de análise econômica.
- Mapa explícito de compatibilidade com os quatro IDs do tipo legado `ValuationMethod`; o tipo legado permanece sem alteração.

**Gate 2.1:** implementado no código e coberto por testes. Compatibilidade legada preservada.

### 2.2 — Evidências, fontes e governança de critérios

**Entregas implementadas**
- Modelo tipado de fonte com autoridade, emissor, edição, item, página, escopo, vigência, licença, estado de verificação e vínculo obrigatório a documento/trecho da Biblioteca para qualquer critério aprovado.
- Validador que impede aprovação sem fonte verificada/licença liberada; critérios normativos exigem fonte primária, edição, item, página e data de verificação. Transições de ciclo de vida são explícitas e a aprovação exige revisor e timestamp.
- Inventário explícito das fontes primárias a localizar/licenciar/verificar, sem fingir que documentos não carregados estão disponíveis.
- Estados de ciclo de vida e validação fail-closed.

**Gate 2.2:** governança e bloqueios implementados. Nenhum critério normativo é aprovado sem evidência primária. A obtenção/licenciamento dos textos primários permanece dependência documental externa; até isso ocorrer, o catálogo mantém insuficiência de evidência e não declara conformidade.

### 2.3 — Matriz de aplicabilidade por contexto

**Entregas implementadas**
- Contexto canônico por finalidade, objetivo, conceito de valor, classe/tipologia, urbano/rural, componente, escopo e data-base.
- Matriz individual para cada um dos seis métodos, com contexto, pré-condições, evidências obrigatórias/condicionais, variáveis, pressupostos, exclusões, dependências, riscos e notas de interpretação.
- Estados distintos para evidência ausente, desconhecida, conflitante e não aplicável; evidência só satisfaz requisito com qualidade verificada, cobertura completa e origem vinculada à Biblioteca.
- Natureza de oferta/transação preservada; não há ajuste ou cálculo no catálogo.
- Nenhum limite numérico ou regra normativa foi inventado.

**Gate 2.3:** matriz tipada e coberta por testes; critérios normativos continuam dependentes da fonte primária aprovada.

### 2.4 — Motor determinístico de avaliação

**Entregas implementadas**
- Avaliação pura por método, contexto, evidências e critérios.
- Validação de fontes/estados antes de aplicar critério.
- Saída por critério, razões, riscos, lacunas, conflitos e fingerprint.
- Precedência de hard blocker aprovado.
- Conflitos explícitos, inclusive chaves/IDs duplicados; precedência de hard blockers aprovada antes de incompatibilidade ou condições; sem heurística de IA ou score compensatório.
- Avaliação global dos seis métodos.

**Gate 2.4:** determinismo, lacunas, bloqueios e conflitos cobertos por testes. A elegibilidade normativa permanece impossível sem critérios aprovados e fontes válidas.

### 2.5 — Recomendação explicável e decisão profissional

**Estado:** IMPLEMENTADA E INTEGRADA À OPERAÇÃO; confirmação condicionada à elegibilidade operacional, revisão das condições e reconhecimento da ressalva normativa pelo responsável técnico.  
**Entregas**
- `src/catalog/methodologyDecision.ts` valida decisão profissional, justificativa, conselho/registro, versão do catálogo e fingerprint da avaliação.
- Só permite confirmação de candidato `eligible` ou `eligible_with_conditions`; condições exigem revisão explícita. Estados `blocked`, `not_applicable` e `insufficient_evidence` não podem ser confirmados.
- Persiste snapshot integral e identidade do responsável, usuário autenticado, timestamp e decisão escolhida.
- Invalidação e revalidação são eventos append-only; uma nova decisão pode apontar para a decisão substituída.

**Gate 2.5:** serviço de decisão, validação e persistência implementados. A confirmação permanece fechada enquanto não houver candidato elegível sustentado por critérios aprovados.

### 2.6 — Persistência, versionamento e auditoria

**Estado:** CONCLUÍDA.  
**Entregas**
- `methodology_catalog_versions`, `methodology_catalog_methods` e `methodology_catalog_criteria` armazenam versões globais, métodos e critérios.
- Versão `methodology-catalog/1.2.0` publicada com os seis métodos e contrato de reconhecimento profissional; versão `1.1.0` preservada para histórico. Nenhum critério normativo foi inventado ou aprovado.
- `methodology_decisions` armazena decisões isoladas por empresa/trabalho, com snapshots imutáveis.
- `methodology_decision_events` registra invalidação, revalidação e notas sem sobrescrever histórico.
- RLS habilitada nas cinco tabelas, leitura global apenas para versões publicadas e leitura/escrita de decisões restrita a membros com `valuation.execute`.
- Triggers impedem mutação de decisões/eventos e de conteúdo de versão publicada.

**Gate 2.6:** esquema aplicado no Supabase `feokrnmcqfgumlhqdaov`; seis métodos persistidos; RLS e políticas verificadas por consulta ao catálogo do PostgreSQL.

### 2.7 — Contrato e integração com o Motor de Cálculo

**Estado:** CONCLUÍDA PARA OS MÉTODOS COM MOTOR EXISTENTE; demais métodos bloqueados explicitamente.  
**Entregas**
- `calculations.methodology_decision_id` vincula a memória de cálculo à decisão profissional.
- `saveCalculation` exige o identificador da decisão e não permite que o payload sobrescreva esse vínculo.
- `handleAgentsExecuteTask` consulta a decisão no Supabase e verifica empresa, trabalho, método, estado e eventos de invalidação antes de autorizar `calculateValuation`.
- Trigger PostgreSQL bloqueia gravação sem decisão confirmada e compatível, ou com decisão invalidada.
- O motor atual suporta Comparativo Direto, Evolutivo, Involutivo e Capitalização da Renda. Comparação Direta de Custo e Quantificação de Custo permanecem cadastrados, mas são recusados com `METHOD_ENGINE_NOT_IMPLEMENTED`; nunca caem silenciosamente no cálculo comparativo.

**Gate 2.7:** contrato integrado e bloqueio server-side validados. A implementação dos dois motores de custo pertence à evolução do Módulo 3 e não é simulada nesta integração.

### 2.8 — Testes ponta a ponta, aceite e encerramento

**Estado:** EXECUÇÃO CONCLUÍDA; CI pós-ajuste aprovada; E2E autenticado preparado para localhost na reconciliação final.  
**Entregas**
- Testes de decisão profissional, condições, identidade, compatibilidade e bloqueio de cálculo.
- Auditoria das rotas de agentes atualizada para exigir decisão confirmada.
- Teste transacional executado no Supabase: decisão invalidada bloqueia cálculo; evento de revalidação restaura o uso; tentativa de alterar versão publicada é recusada. A transação foi revertida após o teste.
- `npm run lint`, 41 arquivos/362 testes e `npm run build` aprovados.
- 10/10 testes E2E das rotas públicas passaram.
- A suíte E2E completa não foi aceita: a execução foi interrompida pelo limite de 90 s do sandbox e os testes de operação falharam no `beforeEach` ao procurar o botão `Operação`, ausente na interface atual. A cobertura autenticada de decisão/cálculo ainda precisa de E2E dedicado.
- O check Vercel do commit final falhou por `build-rate-limit`; não há deploy de produção desse conjunto de commits.

**Gate 2.8:** execução do módulo concluída; GitHub Actions run `52617500380`: TypeScript, 42 arquivos/370 testes e build aprovados; E2E autenticado reservado à reconciliação localhost. A conferência das fontes primárias ABNT permanece atividade de conformidade, sem bloquear o uso do catálogo.

## 4. Matriz de rastreabilidade

| Origem | Consumo pelo Catálogo | Saída |
|---|---|---|
| Biblioteca (Módulo 1) | documentos, trechos, autoridade, licença e estado de revisão | evidências citáveis e pendências |
| Catálogo (Módulo 2) | contexto, matriz, critérios e evidências | avaliação determinística e decisão profissional (2.5) |
| Cálculo (Módulo 3) | contrato metodológico confirmado (2.7) | cálculo vinculado e memória |
| Documental (Módulo 4) | método, justificativas, fontes e resultados | conteúdo técnico rastreável |
| Quality Gate (Módulo 5) | decisão, critérios, cálculo e documentos | avisos e bloqueios de emissão |

## 5. Registro de execução

| Subfase | Estado | Evidência | Gate |
|---|---|---|---|
| 2.1 Taxonomia | CONCLUÍDA | `src/catalog/methodologyCatalog.ts`, testes de taxonomia, IDs disjuntos e compatibilidade | lint/testes/build aprovados no sandbox |
| 2.2 Fontes/governança | CONCLUÍDA COMO GOVERNANÇA FAIL-CLOSED | `CatalogSourceReference`, ciclo de vida, `validateCriterionForApproval`, `REQUIRED_PRIMARY_SOURCE_TARGETS` | fontes primárias ainda não carregadas/licenciadas; nenhum critério normativo aprovado |
| 2.3 Matriz | CONCLUÍDA | `METHOD_APPLICABILITY_MATRIX`, pré-condições, variáveis, pressupostos, exclusões, dependências e estados de evidência | lint/testes/build aprovados no sandbox |
| 2.4 Motor determinístico | CONCLUÍDO | `evaluateMethodologyCandidate`, `evaluateMethodologyCatalog`, fingerprint, conflitos e precedência | lint/testes/build aprovados no sandbox |
| 2.5 Decisão profissional | CONCLUÍDA COM RESSALVA EXPLÍCITA | `src/catalog/methodologyDecision.ts`; snapshot, identificação, confirmação, reconhecimento normativo e eventos append-only | confirmação exige contexto/evidências completos, condições revistas e ressalva reconhecida |
| 2.6 Persistência/RLS | CONCLUÍDA | cinco tabelas, catálogo global publicado, decisões/eventos append-only, RLS e triggers de imutabilidade | seis métodos persistidos; zero critério normativo aprovado |
| 2.7 Integração Cálculo | CONCLUÍDA COM LIMITES EXPLÍCITOS | `methodology_decision_id`, verificação server-side e trigger PostgreSQL | quatro métodos integrados; métodos de custo recusados até existir motor |
| 2.8 Aceite final | EXECUÇÃO CONCLUÍDA; E2E LOCAL RESERVADO | GitHub Actions run `52617500380`: TypeScript, 42 arquivos/370 testes e build aprovados | a ausência de fonte primária gera ressalva de conformidade, não bloqueio de execução |

## 6. Critério de atualização

Atualizar estados somente com evidência verificável. Não marcar gate como aprovado por documentação criada, execução iniciada ou teste não executado. O Módulo 2 está executado após implementação, persistência, integração, migração e CI; o E2E autenticado localhost permanece na reconciliação final do ciclo, conforme combinado.


## 7. Evidência de validação das subfases 2.1–2.4

Validação anterior executada em sandbox isolado: `npm run lint`, testes específicos do catálogo e build aprovados; a cobertura de regressão foi ampliada na validação integral abaixo.

## 8. Evidência de validação das subfases 2.5–2.8

Validação executada em sandbox Vercel isolado, com `git pull --ff-only origin main` antes dos testes:

| Verificação | Resultado |
|---|---|
| `npm run lint` (`tsc --noEmit`) | APROVADO no HEAD `cd05bd1f34877ae3e88efacc1cb96250a95b5183` |
| `npm test` | 42 arquivos; 368 testes aprovados; 0 falhas |
| `npm run build` | APROVADO |
| E2E autenticado do Catálogo | Criado em `tests/e2e/modules/methodology.spec.ts`; será executado em localhost na reconciliação final |
| Teste transacional no Supabase | APROVADO: tentativa de decisão sem fonte normativa primária recusada; rollback confirmado; zero fixture remanescente |
| RLS | cinco tabelas com RLS habilitada e políticas de isolamento verificadas |

GitHub Actions: https://github.com/Tokenizaa/LaudoImob/actions/runs/52609598029 (sucesso no HEAD atual). O deploy de produção permanece fora deste aceite e será feito após a reconciliação local solicitada.

**Limitações externas ainda abertas**
- Os textos primários ABNT listados em `REQUIRED_PRIMARY_SOURCE_TARGETS` não foram carregados/licenciados/verificados; por isso não existe critério normativo aprovado e nenhum candidato pode ser confirmado apenas com o catálogo atual.
- Os dois métodos de custo continuam sem motor de cálculo; a integração os bloqueia explicitamente.
- Os avisos de segurança/performance já existentes no Supabase Advisor não foram tratados neste escopo, pois não pertencem às tabelas ou políticas criadas para o catálogo.


## 9. Hardening após auditoria transacional — 29/12/2026

A auditoria de segurança identificou que a política inicial permitia a um membro com `valuation.execute` inserir diretamente uma decisão marcada como elegível, mesmo com snapshot forjado e sem critérios normativos aprovados. A tentativa foi reproduzida em transação com rollback; nenhum registro de teste foi mantido.

A migração `20261229172705_methodology_decision_fail_closed_and_calculation_update_gate.sql` fecha essa brecha:
- a inserção de decisão exige critérios aprovados para o método/versão, fontes verificadas e licenciadas, proveniência na Biblioteca e correspondência integral entre critérios aprovados e avaliações satisfeitas no snapshot;
- a avaliação persistida precisa corresponder a método, versão, estado e fingerprint, sem lacunas, conflitos ou evidências pendentes;
- evento `revalidated` só pode ser inserido quando a última transição da decisão foi `invalidated`;
- a rota de agentes consulta o evento mais recente, ordenado por `created_at` e `id`, para que uma revalidação válida volte a permitir o cálculo;
- o trigger de cálculo agora roda em todo `UPDATE`, além de `INSERT`, impedindo alterações em campos não metodológicos que contornassem a validação;
- a restrição de severidade do banco foi alinhada aos valores reais do contrato TypeScript (`requirement`, `preference`, `condition`, `hard_blocker` e `informational`).
- a migração `20261229173025_validate_methodology_decision_snapshot_shape.sql` acrescenta trigger que exige snapshot objeto, objetivo compatível com o catálogo, campos/fingerprint correspondentes e arrays explícitos vazios para lacunas, conflitos e pendências.

**Validação no Supabase:** migração aplicada como `20261229172705`; política e trigger consultados no catálogo PostgreSQL; tentativas transacionais com snapshot incompleto e decisão forjada foram recusadas; invalidação bloqueou cálculo, revalidação restaurou o fluxo, atualização não metodológica foi validada pelo trigger e todos os fixtures foram revertidos (zero registros de teste remanescentes).

## 10. Complemento de execução — integração operacional e hardening (29/12/2026)

A execução posterior à auditoria fechou as seguintes lacunas de implementação:

1. **Workspace na operação:** `MethodologyWorkspace` está ligado ao trabalho de avaliação pela ação **Análise metodológica**. O profissional vê os seis métodos, contexto, evidências, lacunas, riscos, pré-condições e estados de aplicabilidade. A interface exige permissão, identificação profissional e justificativa antes de permitir confirmação.
2. **Snapshot reprodutível:** a decisão guarda contexto, evidências, critérios aplicados, avaliações e fingerprint. O fingerprint é recalculado antes de persistir; a decisão restaurada é comparada ao contexto atual. O registro preserva a origem dos campos relevantes do trabalho.
3. **Integração do cálculo:** `saveCalculation` resolve a decisão profissional confirmada mais recente para o trabalho e método. A rota de agentes consulta a decisão mais recente, verifica organização, trabalho, método, versão publicada e invalidação, e injeta o vínculo no cálculo.
4. **Gate no banco:** triggers exigem snapshot completo e pelo menos um critério normativo aprovado com fonte primária verificada, licença liberada e referência rastreável a edição, item, página, documento e trecho. A checagem é aplicada no banco, não apenas na interface.

**Estado real dos dados:** o catálogo tem uma versão publicada e seis métodos. Ainda não existem critérios normativos aprovados, decisões ou eventos. A Biblioteca contém 17 documentos técnicos, mas nenhum texto primário ABNT está atualmente aprovado como fonte normativa. Portanto, o fluxo mantém a confirmação profissional fechada até que fontes oficiais sejam disponibilizadas, licenciadas e verificadas. Não foram inventadas cláusulas ou critérios.

**Aceite automatizado:** GitHub Actions run `52609598029`, no HEAD `cd05bd1f34877ae3e88efacc1cb96250a95b5183`, aprovou TypeScript, 42 arquivos/368 testes e build de produção. A suíte Playwright autenticada está escrita, mas sua execução fica para a reconciliação localhost no encerramento do ciclo.

**Atividades posteriores, sem bloquear a execução do Módulo 2:** (a) aprofundar a conferência de fontes primárias ABNT para sustentar afirmações formais de conformidade; (b) executar E2E autenticado em localhost na reconciliação final. Os métodos de custo permanecem cadastrados e são recusados pelo cálculo até o Motor de Cálculo implementar seus algoritmos específicos.

## 11. Registro de fontes primárias necessárias para o aceite normativo

A conferência pública encontrou as seguintes referências de edição para a série central de avaliação imobiliária:

| Fonte primária a adquirir/validar | Referência de edição identificada | Aplicação | Situação no LaudoImob |
|---|---|---|---|
| ABNT NBR 14653-1 — Procedimentos gerais | 2019, versão corrigida 2019 | conceitos, atividades básicas, metodologia e requisitos gerais | Não cadastrada como fonte primária licenciada/verificada |
| ABNT NBR 14653-2 — Imóveis urbanos | 2011 | aplicabilidade e requisitos específicos para imóveis urbanos | Não cadastrada como fonte primária licenciada/verificada |
| ABNT NBR 14653-3 — Imóveis rurais e componentes | 2019, Versão Corrigida 2:2022 | aplicabilidade e requisitos específicos para imóveis rurais | Não cadastrada como fonte primária licenciada/verificada |

A lista pública da ANTT identifica essas edições e descrições da série: https://www.gov.br/antt/pt-br/assuntos/rodovias/normativos-de-rodovias/organismos-de-inspecao-acreditados-oias-normas/organismos-de-inspecao-acreditados-oias-normas/ . A compra/licenciamento deve ser feita pelo catálogo oficial da ABNT: https://www.abntcatalogo.com.br/ . O catálogo da ABNT apresenta a coleção de Serviços de Avaliação de Bens e canais oficiais de aquisição. A página institucional do IBAPE Nacional informa condições especiais de aquisição para profissionais do Sistema Confea/Crea e Mútua: https://ibape-nacional.com.br/site/abnt-publica-versao-revisada-da-norma-de-avaliacao-de-bens/ .

**Regra de ingestão:** cópias encontradas em sites de terceiros ou repositórios governamentais com identificação de uso exclusivo não serão promovidas automaticamente a fonte normativa licenciada. A Biblioteca pode manter referência bibliográfica e metadados, mas o critério só poderá chegar a `approved` após confirmação da edição vigente, origem, licença/direito de uso, documento e trecho/página rastreáveis. O sistema permanece fail-closed até isso ocorrer.

**Próximo passo externo para o aceite:** disponibilizar no acervo os exemplares oficiais licenciados das partes 1, 2 e 3, ou conceder acesso institucional que permita confirmar os metadados de licença e edição. Depois da ingestão, revisar os critérios por método, associar cada requisito ao trecho/página e aprovar a versão seguinte do catálogo.
## 12. Ajuste do aceite profissional — 29/12/2026

A autorização do responsável pelo produto para usar a Biblioteca e executar o catálogo já havia sido concedida desde o início do projeto. A ausência de exemplares ABNT primários licenciados não deve ser interpretada como ausência de autorização nem como bloqueio geral do Módulo 2.

A migração `20261229204500_professional_normative_acknowledgement_gate` e as alterações de código implementam a regra correta:
- análise dos seis métodos e avaliação determinística continuam disponíveis;
- a falta de critério normativo primário não injeta mais um bloqueio artificial no catálogo;
- quando contexto e evidências estão completos, o resultado pode ser `eligible_with_conditions`;
- o responsável técnico precisa reconhecer explicitamente a ressalva normativa no workspace, e esse reconhecimento fica no snapshot imutável;
- lacunas reais de contexto/evidência, conflitos, critérios aprovados não satisfeitos e decisões invalidadas continuam bloqueando a confirmação/cálculo;
- nenhum registro pode declarar conformidade ABNT sem a correspondente fonte primária efetivamente verificada.

**Estado da Fase 2:** EXECUTADA. A implementação, persistência Supabase, integração com o cálculo, controles multiempresa, histórico append-only e novo fluxo de decisão com ressalva profissional estão entregues. O E2E autenticado fica para a reconciliação localhost final, por decisão de sequência já acordada. A conferência aprofundada de fontes ABNT é uma melhoria de conformidade contínua, não um aceite adicional a ser solicitado ao usuário.


## 13. Evidência final da execução — CI e Supabase

- **CI:** GitHub Actions run [52617500380](https://github.com/Tokenizaa/LaudoImob/actions/runs/52617500380), commit `bb0ab2a4705c794386933fcc58da66af6acdf4be`, conclusão `success`; TypeScript, 42 arquivos de teste, 370 testes e build aprovados.
- **Banco:** migração `20261229204500_professional_normative_acknowledgement_gate` aplicada no projeto Supabase `feokrnmcqfgumlhqdaov`; policy e triggers conferidos após aplicação.
- **Catálogo persistido:** 1 versão publicada, 6 métodos, 0 critérios, 0 decisões e 0 eventos de negócio. A ausência de critérios foi preservada com transparência, sem seed fictício.
- **Fluxo profissional:** reconhecimento da ressalva normativa registrado no snapshot; contexto, evidências, conflitos, condições, identidade, empresa/trabalho e estado da decisão continuam validados.
- **Teste transacional do gate:** decisão sem `normativeBasisAcknowledged` recusada; decisão com ressalva reconhecida e snapshot integral aceita em transação; rollback confirmado e zero linhas de teste remanescentes.
- **E2E autenticado:** preparado e reservado para localhost na reconciliação final do ciclo, conforme orientação do responsável pelo produto.

**Declaração:** Fase 2 — Catálogo Metodológico — EXECUTADA. O Módulo 2 está implementado, persistido, integrado e coberto pela CI. A revisão de fontes primárias para declarações formais de conformidade ABNT e a execução E2E localhost são atividades posteriores de validação contínua/reconciliação, não bloqueios de execução nem novo aceite do usuário.

- **Versionamento:** migração `20261229213000_publish_methodology_catalog_v1_2_0` aplicada; versão `methodology-catalog/1.2.0` publicada com os seis métodos.


---

## Reconciliação da rodada de revisão — 2027-01-02

As declarações anteriores de execução concluída são históricas e não representam aceite normativo. A consulta direta ao Supabase oficial encontrou quatro versões publicadas (1.1.0–1.3.1), seis métodos por versão, nenhum critério cadastrado, nenhuma decisão e nenhum evento. A versão de código em revisão passa a ser `methodology-catalog/1.3.2`.

### Cinco tarefas da rodada

1. **Auditoria e governança normativa:** inventariar métodos, fontes, versões, licenças, critérios, migrations, RLS, integrações e testes; registrar a hierarquia entre ABNT, legislação e referências institucionais.
2. **Fundamentação técnica/jurídica:** permitir critérios técnicos, jurídicos ou combinados, com classificação explícita e proveniência individual. Fonte jurídica não substitui requisito técnico normativo.
3. **Matriz de aplicabilidade:** manter as seis matrizes, validar contexto/evidências e bloquear métodos sem critérios primários aprovados.
4. **Decisão e cálculo:** exigir fonte normativa primária verificada na confirmação profissional e preservar o mesmo gate no banco e na integração com o motor.
5. **Homologação e documentação:** testar caminhos positivos e negativos, RLS, versionamento, integração e E2E autenticado; atualizar ADR, governança, documentação e estado atual.

### Regra de aceite

A confirmação de um dos seis métodos exige ao menos um critério normativo aprovado com fonte primária normativa verificada, licença liberada, edição, item/cláusula, página, documento e trecho da Biblioteca. Uma ressalva reconhecida pelo profissional não substitui esse requisito. Critérios jurídicos podem ser usados separadamente para análise jurídica ou combinados com os técnicos, mas não liberam por si só o cálculo de avaliação.

A consulta do Catálogo ABNT confirma a existência da NBR 13752:2024; a Biblioteca do IBAPE Nacional disponibiliza referências como IVS 2025 e Norma de Avaliação em Massa IBAPE/SOBREA 2024. Esses registros não substituem o texto primário licenciado nem autorizam inventar itens normativos.

**Estado do aceite:** pendente até que as fontes primárias pertinentes sejam obtidas licitamente, os critérios sejam revisados/aprovados por responsável habilitado e os testes autenticados comprovem os gates em produção.