# Plano fechado de execução — Módulo 2: Catálogo Metodológico

**Roadmap:** Núcleo Técnico do LaudoImob (cinco módulos)  
**Módulo:** 2 de 5 — Catálogo Metodológico  
**Estado:** EM EXECUÇÃO — plano e gates definidos; aceite final pendente  
**Versão-alvo do contrato:** `methodology-catalog/1.0.0` (revisar antes de congelar)  
**Repositório:** `Tokenizaa/LaudoImob`

> **Desambiguação importante:** este documento trata exclusivamente do Módulo 2 do roadmap do Núcleo Técnico (Biblioteca → Catálogo → Cálculo → Documental → Quality Gate). Ele não substitui nem altera `docs/architecture/PHASE_2_EXECUTION_PLAN.md`, que é a Fase 2 do roadmap de reconstrução da aplicação e trata da desmontagem controlada da operação legada. Os dois roadmaps têm numeração própria e não podem ser misturados.

## 1. Resultado final obrigatório

Entregar um catálogo metodológico executável, versionado, persistível, explicável e integrado ao Motor de Cálculo. Para cada trabalho técnico, o sistema deve:

1. Receber contexto técnico completo e identificar lacunas sem preencher valores ausentes.
2. Listar métodos candidatos de acordo com objetivo, tipologia, escopo, contexto urbano/rural e evidências disponíveis.
3. Avaliar critérios explícitos, versionados e vinculados a fontes verificáveis.
4. Separar impedimentos obrigatórios, condições, insuficiência de evidência e preferências.
5. Explicar por que cada método foi aceito como candidato, condicionado, rejeitado ou bloqueado.
6. Permitir que o responsável técnico escolha e justifique o método/modelo/tratamento.
7. Persistir decisão, fontes, critérios, versões, snapshot de contexto, responsável e histórico.
8. Entregar ao Motor de Cálculo um contrato validável; o cálculo não pode iniciar com decisão inexistente, incompatível ou desatualizada.
9. Reproduzir a mesma avaliação com o mesmo snapshot e as mesmas versões.
10. Expor resultados e limitações para os módulos 4 e 5 sem delegar ao catálogo a redação documental ou o Quality Gate final.

**Não é aceite:** apenas documentação, enum de métodos, checklist estático ou recomendação gerada por IA. O encerramento exige código, persistência, integração e testes executados com evidências.

## 2. Regras de execução — sem trabalho aleatório

- Executar as subfases na ordem 2.1 → 2.8. Não iniciar uma subfase dependente enquanto seu gate anterior não estiver aprovado.
- Cada subfase entrega código/documentação/testes necessários, evidência e commit identificado.
- Não fazer commits de funcionalidades parciais fora da sequência nem declarar conclusão com base em arquivos criados.
- Não modificar a Fase 1/Biblioteca durante este trabalho, exceto contrato de leitura estritamente necessário e previamente documentado.
- Não reescrever nem substituir o Motor de Cálculo legado nesta fase. Integrar por contrato, com compatibilidade explícita.
- Não inventar edição, cláusula, limite amostral, grau, faixa, fator, taxa ou requisito ABNT. Regra sem fonte primária adequada fica em `needs_source_validation` e não pode aprovar conformidade.
- Manuais institucionais só valem dentro do escopo do órgão e finalidade declarados. Estudos acadêmicos e laudos-exemplo são evidência auxiliar, não fonte normativa.
- Conteúdo em revisão de licença não pode ser usado por RAG/regra automatizada até liberação documentada.
- IA pode recuperar, classificar provisoriamente, explicar e apontar lacunas; não aprova regra, não substitui o responsável técnico e não supera bloqueios.
- Preservar dados reais, migrations, RLS e isolamento multi-tenant. Nenhuma limpeza destrutiva de banco.
- Não corrigir falhas preexistentes de outros módulos silenciosamente. Registrar o bloqueio, identificar o responsável e isolar a correção; se impedir a validação final, a fase permanece aberta.
- Não publicar em produção enquanto CI, testes e integração do módulo não estiverem verdes.

## 3. Subfases, entregas e gates

### 2.1 — Inventário e taxonomia metodológica congelada

**Objetivo:** estabelecer o universo de métodos, modelos, tratamentos e técnicas auxiliares sem confundi-los.

**Entregas**
- Inventário dos métodos de identificação de valor e de custo.
- Separação explícita entre avaliação, análise de custo e análise de viabilidade econômica.
- Taxonomia de método → modelo → tratamento → técnica auxiliar.
- IDs estáveis, descrições, objetivos, escopos e relação com os motores existentes.
- Matriz de compatibilidade/migração do tipo legado `ValuationMethod`, sem quebra de consumidores existentes.
- Registro de divergências terminológicas a validar em fonte primária.

**Gate 2.1**
- Todos os métodos e tratamentos têm identidade e categoria inequívocas.
- Regressão/OLS e tratamento por fatores não aparecem como métodos avaliatórios independentes.
- FCD/VPL/TIR/payback não são confundidos com Método Involutivo.
- Nenhum consumidor legado é quebrado.

### 2.2 — Evidências, fontes e governança de critérios

**Objetivo:** transformar biblioteca e documentação em evidências com autoridade, escopo, licença e estado explícitos.

**Entregas**
- Modelo de critério com ID, enunciado, tipo, severidade, escopo, fonte, edição, cláusula/item, página, vigência, licença, estado e revisão.
- Mapeamento de fontes disponíveis na Biblioteca por método e nível de autoridade.
- Identificação das fontes primárias ABNT necessárias e indisponíveis/licenciadas.
- Regras de promoção draft → needs_source_validation → reviewed → approved → deprecated.
- Bloqueio técnico de fontes não liberadas e de regras sem referência verificável.

**Gate 2.2**
- Nenhum critério normativo é aprovado sem fonte primária vigente e referência localizável.
- Fontes institucionais têm escopo limitado e declarado.
- Fontes com licença pendente não entram no mecanismo automático.
- Lacunas de evidência ficam explícitas; ausência de fonte nunca vira aprovação.

### 2.3 — Matriz de aplicabilidade por contexto

**Objetivo:** definir quais dados e condições precisam ser avaliados para cada método, sem criar limiares normativos não comprovados.

**Entregas**
- Contexto canônico: finalidade, objetivo, conceito de valor/custo, classe/tipologia, urbano/rural, escopo, componente avaliado, data-base, condicionantes, dados disponíveis e qualidade.
- Matriz por método: pré-condições, evidências, variáveis, pressupostos, exclusões, riscos, lacunas e dependências.
- Tratamento distinto para imóvel urbano, rural, direitos e componentes, quando sustentado.
- Regras para distinguir ofertas, transações, custos e dados referenciais.
- Estados de aplicabilidade: eligible, eligible_with_conditions, insufficient_evidence, not_applicable, blocked.
- Separação entre hard blockers e condições/preferências.

**Gate 2.3**
- Cada método tem matriz rastreável e testável.
- Dados ausentes/desconhecidos/conflitantes são estados distintos; nunca são convertidos em zero.
- Nenhum score compensa um bloqueio obrigatório.
- Sem fonte aprovada, o resultado não pode ser elegível normativamente.

### 2.4 — Motor determinístico de avaliação do catálogo

**Objetivo:** executar a matriz sem IA decisória e produzir resultado repetível.

**Entregas**
- Avaliador puro e determinístico de contexto + critérios + evidências.
- Validação de schema, tipos, unidades, campos obrigatórios e estados.
- Resultado por método e por critério, com razão, evidência e severidade.
- Resolução explícita de conflito de regras e precedência de bloqueios.
- Fingerprint do contexto e das versões usadas.
- Testes unitários e property/edge cases para determinismo e dados ausentes.

**Gate 2.4**
- Mesmo input/versionamento gera exatamente a mesma decisão.
- Regra draft/reviewed/needs_source_validation não aprova elegibilidade normativa.
- Hard blocker aprovado sempre prevalece.
- Erros e conflitos não são resolvidos por heurística ou IA.

### 2.5 — Recomendação explicável e decisão profissional

**Objetivo:** permitir avaliação técnica assistida sem retirar a autoridade do profissional.

**Entregas**
- Lista ordenada de candidatos com justificativas estruturadas.
- Critérios satisfeitos, ausentes, incertos, conflitantes e não aplicáveis.
- Alternativas rejeitadas e razões.
- Fluxo de seleção/confirmacão profissional com justificativa obrigatória.
- Identificação do responsável técnico e registro profissional, conforme o contexto.
- Reavaliação quando contexto, fonte ou versão mudar.

**Gate 2.5**
- IA não escolhe nem confirma o método definitivo.
- Toda decisão aplicada tem profissional, justificativa e timestamp.
- Mudanças relevantes invalidam ou sinalizam decisão anterior.
- A interface não transforma recomendação em aprovação automática.

### 2.6 — Persistência, versionamento e auditoria

**Objetivo:** tornar o catálogo institucional e multiempresa, não um estado local ou preferência de usuário.

**Entregas**
- Schema/migrations para definições publicadas, critérios, fontes vinculadas, decisões, itens de decisão e histórico.
- RLS e permissões: catálogo aprovado global compartilhado; propostas/revisões controladas; decisões pertencem à empresa/trabalho técnico.
- Publicações imutáveis e snapshots históricos.
- Auditoria de criação, revisão, aprovação, revogação e decisão.
- Idempotência e integridade referencial.

**Gate 2.6**
- Catálogo publicado é global e versionado; não pertence a um usuário isolado.
- Uma empresa não altera regras aprovadas globais.
- Decisões de uma empresa não são visíveis a outra.
- RLS testada com papéis globais, empresariais e usuário sem acesso.
- Migração preserva dados existentes e rollback é documentado.

### 2.7 — Contrato e integração com o Motor de Cálculo

**Objetivo:** impedir execução de cálculo desconectada da decisão metodológica.

**Entregas**
- Contrato tipado de decisão para cálculo com catalogVersion, decisionId, objectiveId, methodId, modelId, treatmentId, status, profissional, requisitos, parâmetros, unidades, pressupostos, fontes e fingerprint.
- Adaptador para os motores existentes, sem transportar suas heurísticas para o catálogo.
- Validação server-side antes da execução e associação do cálculo à decisão.
- Rejeição de decisão ausente, bloqueada, incompatível, revogada ou desatualizada.
- Retorno de memória de cálculo com IDs e versões de origem.

**Gate 2.7**
- Não existe caminho de execução produtiva sem decisão válida e confirmada.
- Método/modelo/tratamento do cálculo correspondem ao contrato aprovado.
- A decisão não pode ser forjada apenas pela interface.
- Reexecução preserva a cadeia de proveniência.

### 2.8 — Testes ponta a ponta, aceite e encerramento

**Objetivo:** comprovar o funcionamento completo e liberar formalmente o Módulo 2.

**Entregas**
- Testes unitários, integração, RLS, API, regressão de motores e E2E.
- Casos urbanos, rurais, valor, custo, dados insuficientes, fontes pendentes, conflito, bloqueio, oferta/transação, mudança de versão e isolamento multi-tenant.
- Teste de repetibilidade por fingerprint.
- Build, lint, CI verde e análise de segurança.
- Evidência de fluxo real em ambiente de teste: contexto → candidatos → decisão profissional → persistência → cálculo vinculado.
- Relatório de aceite com commits, migrations, execuções, evidências e limitações.

**Gate 2.8 — encerramento**
- Todos os gates 2.1 a 2.7 aprovados.
- CI verde no commit final, incluindo testes e build.
- E2E e RLS aprovados.
- Nenhum bloqueio crítico aberto.
- Documentação atualizada e links de evidência.
- Commit final em `main`.
- Declaração explícita de conclusão do Módulo 2.

## 4. Matriz de rastreabilidade entre módulos

| Origem | Consumo pelo Catálogo | Saída do Catálogo |
|---|---|---|
| Biblioteca (Módulo 1) | documentos, chunks, fontes, licença, estado de revisão e referências | evidências citáveis, com fonte e localização |
| Catálogo (Módulo 2) | contexto do trabalho, regras e evidências | decisão profissional versionada e contrato de método |
| Cálculo (Módulo 3) | contrato aprovado, parâmetros e unidades | cálculo vinculado à decisão e memória reproduzível |
| Documental (Módulo 4) | método, justificativa, fontes e resultados | blocos e conteúdo técnico rastreável |
| Quality Gate (Módulo 5) | decisão, critérios, fontes, cálculo e documentos | validação, avisos e bloqueios de emissão |

## 5. Estado real inicial (não confundir com aceite)

- Existe especificação inicial em `docs/nucleo-tecnico/02-catalogo-metodologico.md`.
- Existe estrutura TypeScript inicial em `src/catalog/methodologyCatalog.ts`.
- Existem testes iniciais em `src/__tests__/methodologyCatalog.test.ts`.
- Ainda não há persistência, aprovação de critérios, decisão profissional persistida, integração obrigatória com o Motor de Cálculo ou E2E comprovado.
- O CI consultado para os commits iniciais falhou antes de executar testes/build por incompatibilidade TypeScript preexistente em `src/server/ragEngine.ts:608` (`semantic_hybrid` não pertence à união de modos permitidos). Esse erro precisa ser resolvido no fluxo responsável e o CI integral reexecutado antes do aceite.
- A Fase 1 do Núcleo Técnico continua independente; o catálogo não pode declarar fontes normativas aprovadas com base apenas em chunks indexados.

## 6. Registro de execução

| Subfase | Estado | Evidência/commit | Gate |
|---|---|---|---|
| 2.1 Taxonomia | EM REVISÃO | estrutura inicial em `src/catalog/methodologyCatalog.ts` | pendente |
| 2.2 Evidências | NÃO INICIADA | inventário de biblioteca/documentos; aprovação de fontes pendente | pendente |
| 2.3 Matriz | PARCIAL | checklist inicial em `02-catalogo-metodologico.md` | pendente |
| 2.4 Motor determinístico | PARCIAL | `evaluateMethodologyCandidate` é verificação conservadora inicial | pendente |
| 2.5 Decisão profissional | NÃO INICIADA | — | pendente |
| 2.6 Persistência/RLS | NÃO INICIADA | — | pendente |
| 2.7 Integração Cálculo | NÃO INICIADA | — | pendente |
| 2.8 Aceite final | BLOQUEADA | CI falhou em erro TypeScript fora do catálogo | pendente |

**Regra de atualização:** atualizar esta tabela somente com evidência verificável. Não marcar gate como aprovado por inferência, por documentação criada ou por execução iniciada.
