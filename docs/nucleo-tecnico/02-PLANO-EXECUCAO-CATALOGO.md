# Plano fechado de execução — Módulo 2: Catálogo Metodológico

**Roadmap:** Núcleo Técnico do LaudoImob (cinco módulos)  
**Módulo:** 2 de 5 — Catálogo Metodológico  
**Estado:** SUBFASES 2.1–2.4 IMPLEMENTADAS E TESTADAS; aceite integral do Módulo 2 pendente  
**Versão do contrato:** `methodology-catalog/1.1.0`  
**Repositório:** `Tokenizaa/LaudoImob`

> Este documento trata exclusivamente do Módulo 2 do Núcleo Técnico (Biblioteca → Catálogo → Cálculo → Documental → Quality Gate). Não é a Fase 2 do roadmap de reconstrução da aplicação em `docs/architecture/PHASE_2_EXECUTION_PLAN.md`.

## 1. Resultado final obrigatório

Entregar um catálogo executável, versionado, persistível, explicável e integrado ao Motor de Cálculo. O fluxo final deverá receber contexto, identificar lacunas, listar candidatos, avaliar critérios versionados e fontes verificáveis, separar bloqueios/condições/insuficiência, explicar resultados, permitir decisão profissional, persistir snapshots e entregar contrato validável ao Motor de Cálculo.

Não é aceite apenas documentação, enum, checklist ou recomendação de IA. O encerramento exige código, persistência, integração e testes executados com evidências.

## 2. Regras de execução

- Executar 2.1 → 2.8 sem pular gates.
- Não inventar cláusulas, limites amostrais, fatores, graus, taxas ou requisitos ABNT.
- Critério sem fonte primária verificável permanece pendente e não aprova conformidade.
- IA pode localizar e explicar evidências, mas não aprova critérios nem substitui o profissional.
- Preservar dados, RLS, isolamento multiempresa e compatibilidade dos motores legados.
- Não publicar em produção antes da validação integral.

## 3. Subfases e gates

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

**Estado:** NÃO INICIADA.  
**Entrega futura:** seleção/justificativa do profissional, identificação e registro profissional, timestamp e invalidação/reavaliação.

### 2.6 — Persistência, versionamento e auditoria

**Estado:** NÃO INICIADA.  
**Entrega futura:** catálogo global publicado, critérios, fontes, decisões por empresa, snapshots imutáveis, RLS, histórico e auditoria.

### 2.7 — Contrato e integração com o Motor de Cálculo

**Estado:** NÃO INICIADA.  
**Entrega futura:** contrato validável e bloqueio server-side de cálculo sem decisão válida e confirmada.

### 2.8 — Testes ponta a ponta, aceite e encerramento

**Estado:** BLOQUEADA ATÉ 2.5–2.7.  
**Entrega futura:** testes unitários, integração, RLS, API, regressão, E2E, build, CI verde e relatório formal.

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
| 2.5 Decisão profissional | NÃO INICIADA | — | pendente |
| 2.6 Persistência/RLS | NÃO INICIADA | — | pendente |
| 2.7 Integração Cálculo | NÃO INICIADA | — | pendente |
| 2.8 Aceite final | BLOQUEADA | depende de 2.5–2.7 | pendente |

## 6. Critério de atualização

Atualizar estados somente com evidência verificável. Não marcar gate como aprovado por documentação criada, execução iniciada ou teste não executado. O Módulo 2 só será concluído depois dos gates 2.1–2.8.


## 7. Evidência de validação das subfases 2.1–2.4

Validação executada em sandbox Vercel isolado, com checkout do repositório atualizado até o commit `c9ff9515dcf90de953e9169de5eb82000a4cda1c` (29/12/2026):

| Verificação | Resultado |
|---|---|
| `npm run lint` | APROVADO |
| `npm test` | 113 suítes; 357 testes aprovados; 0 falhas |
| `npm run build` | APROVADO |
| Testes específicos do catálogo | 20 aprovados; 0 falhas |

O build reportou aviso não bloqueante de chunk acima de 500 kB. Não foi realizado deploy de produção nesta etapa.

**Limitação documental:** os textos primários ABNT listados em `REQUIRED_PRIMARY_SOURCE_TARGETS` continuam não carregados/licenciados/verificados. O catálogo permanece fechado para aprovação normativa automática até que a Biblioteca forneça os documentos e trechos com proveniência verificável. Isso não impede a conclusão da implementação de governança e do mecanismo fail-closed da subfase 2.2.
