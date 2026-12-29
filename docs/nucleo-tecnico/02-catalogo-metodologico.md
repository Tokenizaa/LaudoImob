# Módulo 2 — Catálogo Metodológico

[← Índice do Núcleo Técnico](README.md) · [Plano de execução 2.1–2.8](02-PLANO-EXECUCAO-CATALOGO.md)

**Estado:** 2.1–2.7 implementadas; 2.8 com aceite unitário/integração e E2E público aprovados; E2E integral e aceite técnico-normativo pendentes.  
**Versão do esquema:** `methodology-catalog/1.1.0`  
**Regra de segurança:** nenhum método é recomendado como tecnicamente conforme apenas por estar cadastrado neste catálogo.

## 1. Missão e limites

Formalizar o conhecimento técnico em critérios explícitos, versionados, rastreáveis e auditáveis para apoiar a seleção metodológica. O catálogo conecta a Biblioteca de Conhecimento ao Motor de Cálculo e registra a decisão do responsável técnico.

O catálogo:
- identifica métodos, modelos, tratamentos e técnicas auxiliares sem confundi-los;
- verifica completude do contexto e requisitos declarados;
- apresenta candidatos, lacunas, restrições e evidências;
- registra a decisão profissional e a versão utilizada;
- entrega ao Motor de Cálculo um contrato tipado e verificável.

O catálogo **não** calcula valor, cria amostras, escolhe automaticamente um método definitivo, certifica atendimento à ABNT, redige conclusões ou aprova emissão.

## 2. Taxonomia metodológica — subfase 2.1

As dimensões são distintas:
1. **Objetivo técnico:** identificar valor, identificar custo ou analisar viabilidade econômica.
2. **Método:** abordagem avaliatória.
3. **Modelo:** estrutura operacional dentro do método.
4. **Tratamento:** forma de tratar dados dentro do modelo.
5. **Técnica auxiliar:** ferramenta analítica de apoio, sem identidade de método avaliatório.

### Métodos catalogados

| ID | Método | Objetivo |
|---|---|---|
| `comparativo_direto` | Comparativo Direto de Dados de Mercado | Identificar valor |
| `involutivo` | Involutivo | Identificar valor |
| `evolutivo` | Evolutivo | Identificar valor |
| `capitalizacao_renda` | Capitalização da Renda | Identificar valor |
| `comparacao_direta_custo` | Comparação Direta de Custo | Identificar custo |
| `quantificacao_custo` | Quantificação de Custo | Identificar custo |

Tratamentos estatísticos e por fatores permanecem subordinados ao método. Regressão linear/OLS é implementação/técnica estatística, não método independente. FCD, VPL, TIR e payback são técnicas auxiliares de análise econômica; não substituem nem se confundem com o Método Involutivo.

### Compatibilidade legada

O tipo legado `ValuationMethod` continua intacto. O mapa `LEGACY_VALUATION_METHOD_COMPATIBILITY` registra explicitamente os quatro IDs legados. Os dois métodos de custo permanecem no novo catálogo sem serem forçados para o tipo antigo. Nenhuma migração de dados ou alteração de consumidores legados ocorre nesta subfase.

## 3. Matriz de aplicabilidade — subfase 2.3

A matriz executável está em `src/catalog/methodologyCatalog.ts`, em `METHOD_APPLICABILITY_MATRIX`. Cada um dos seis métodos possui:
- campos de contexto necessários;
- pré-condições;
- evidências obrigatórias e condicionais;
- variáveis a validar;
- pressupostos a documentar;
- exclusões e dependências;
- riscos que devem ser revisados;
- notas de interpretação;
- declaração explícita de que a aprovação normativa continua necessária.

Os conjuntos de evidências são requisitos operacionais de completude e investigação, não limites ou cláusulas normativas. Não foram inventados tamanhos mínimos de amostra, fatores, taxas, graus, faixas ou tolerâncias.

### Chaves de evidência por método

| Método | Evidências obrigatórias |
|---|---|
| Comparativo Direto | observações de mercado; natureza dos dados; comparabilidade; preço e unidade |
| Involutivo | restrições do terreno; cenário viável; absorção; receitas/custos; prazo, risco e taxas |
| Evolutivo | base do valor do terreno; inventário de benfeitorias; fontes/data-base dos custos; evidência de depreciação |
| Capitalização da Renda | renda sustentável; despesas; vacância/inadimplência; taxas e riscos |
| Comparação Direta de Custo | referências; escopo/especificações; data-base; quantidades |
| Quantificação de Custo | serviços; quantidades medidas; composições; fontes/data-base |

Oferta, transação, referência de custo e evidência documental são naturezas distintas e precisam permanecer identificadas. A matriz não aplica ajustes nem calcula valores.

## 4. Fontes e governança — subfase 2.2

O modelo `CatalogSourceReference` registra autoridade, emissor, edição, item/cláusula, página, escopo, vigência, estado de verificação, licença, documento e trecho de origem. Todo critério exige vínculo explícito da fonte ao documento e ao trecho da Biblioteca; uma fonte sem essa proveniência não pode ser aprovada. Critérios normativos também exigem edição, item/cláusula, página e data de verificação. O ciclo de vida `draft → needs_source_validation → reviewed → approved → deprecated` é controlado por transições explícitas; a promoção para `approved` exige revisor, data e fonte validada.

A aprovação de um critério exige:
- ciclo de vida `approved`;
- fonte verificada e com licença liberada;
- escopo declarado;
- para critério normativo: autoridade primária normativa, edição, item/cláusula, página e data da verificação.

O inventário `REQUIRED_PRIMARY_SOURCE_TARGETS` registra como não carregadas as referências primárias ABNT que precisam ser localizadas, licenciadas e verificadas. Isso é um registro de lacuna, não uma afirmação de que os textos estão disponíveis na Biblioteca.

**Estado seguro atual:** nenhum critério normativo é promovido ou presumido como aprovado. Critérios sem fonte primária verificável permanecem pendentes e não podem produzir elegibilidade ou bloqueio normativo automático. Manuais institucionais e literatura técnica só podem sustentar critérios no escopo próprio e com licença/autoridade registradas.

## 5. Motor determinístico — subfase 2.4

A função pura `evaluateMethodologyCandidate` recebe método, contexto, evidências e critérios. Ela:
1. valida campos de contexto específicos do método;
2. diferencia evidência ausente, desconhecida, conflitante e não aplicável; exige qualidade verificada, cobertura completa e referência de origem da Biblioteca para satisfazer evidência obrigatória;
3. considera apenas critérios aprovados com fontes válidas;
4. aplica incompatibilidade de objetivo;
5. dá precedência a hard blockers aprovados;
6. expõe conflito de evidências e de critérios;
7. retorna razões, critérios avaliados, riscos, pendências e fingerprint.

`evaluateMethodologyCatalog` avalia os seis métodos sem ordenar por similaridade ou pontuação de IA.

O fingerprint é FNV-1a 64-bit sobre representação canônica e ordenada do snapshot. Ele serve para identidade/reprodutibilidade, não é assinatura criptográfica nem mecanismo de integridade contra adulteração.

### Estados

| Estado | Regra |
|---|---|
| `eligible` | Contexto/evidências completos e critérios aplicáveis aprovados satisfeitos. Não confirma método profissional. |
| `eligible_with_conditions` | Critério aprovado de condição não satisfeito, com demais verificações suficientes. |
| `insufficient_evidence` | Lacuna de contexto/evidência, fonte pendente ou conflito não resolvido. |
| `not_applicable` | Objetivo incompatível ou critério aprovado declara não aplicabilidade. |
| `blocked` | Hard blocker aprovado e com fonte válida não satisfeito. |

Nenhum score compensa bloqueio obrigatório. Sem critério aprovado, o resultado permanece insuficiente.

## 6. Decisão profissional — subfase 2.5

`src/catalog/methodologyDecision.ts` implementa a validação e persistência da decisão. O registro exige empresa, trabalho, candidato elegível, justificativa, nome do profissional, conselho e número de registro. A decisão guarda a versão do catálogo, fingerprint e snapshot integral da avaliação, usuário autenticado e timestamp.

A confirmação é recusada para candidatos bloqueados, não aplicáveis ou com evidência insuficiente. `eligible_with_conditions` exige revisão explícita das condições. Invalidação e revalidação são eventos append-only; uma nova decisão pode apontar para a anterior por `supersedes_decision_id`.

## 7. Persistência, versionamento e RLS — subfase 2.6

O Supabase contém as tabelas `methodology_catalog_versions`, `methodology_catalog_methods`, `methodology_catalog_criteria`, `methodology_decisions` e `methodology_decision_events`. A versão `methodology-catalog/1.1.0` foi publicada com os seis métodos; nenhum critério normativo foi semeado como aprovado.

As cinco tabelas têm RLS habilitada. Usuários autenticados leem apenas versões publicadas e métodos correspondentes; critérios são legíveis apenas quando aprovados e vinculados a uma versão publicada. Decisões e eventos são restritos a membros ativos da organização, e a inserção exige `valuation.execute`. Triggers impedem atualização/exclusão de decisões e eventos e mutação de conteúdo de versão publicada. A política de inserção de decisões também exige critérios aprovados com fontes verificadas/licenciadas e snapshot que corresponda à versão, método, fingerprint e avaliações de todos os critérios; sem esses requisitos, mesmo uma chamada direta ao Data API é recusada. A severidade persistida acompanha os valores do contrato TypeScript. Um trigger adicional rejeita snapshots incompletos, objetivos divergentes e arrays de lacunas/conflitos ausentes ou não vazios.

## 8. Integração com cálculo — subfase 2.7

A coluna `calculations.methodology_decision_id` relaciona cada memória à decisão profissional. `saveCalculation` exige esse identificador. Antes de `calculateValuation`, a rota de agentes consulta no Supabase se a decisão está confirmada, corresponde à organização/trabalho/método e não está invalidada. O trigger PostgreSQL repete a validação no momento da gravação, como defesa adicional. A validação do agente usa o evento mais recente (`invalidated`/`revalidated`) em ordem temporal; o trigger também protege todos os `UPDATE` da tabela de cálculos, não apenas alterações de método ou vínculo.

O motor atual implementa Comparativo Direto, Evolutivo, Involutivo e Capitalização da Renda. Comparação Direta de Custo e Quantificação de Custo permanecem no catálogo, mas o sistema bloqueia sua execução com `METHOD_ENGINE_NOT_IMPLEMENTED`; não substitui esses métodos por cálculo comparativo.

## 9. Aceite e limitações — subfase 2.8

A validação aprovou `npm run lint`, 41 arquivos/362 testes e `npm run build`. Os 10 testes E2E de rotas públicas passaram. Um teste transacional no Supabase confirmou que uma decisão invalidada bloqueia o cálculo, um evento de revalidação restaura o uso e uma versão publicada não pode ser alterada. A transação de teste foi revertida.

A suíte E2E completa permanece pendente: os testes autenticados de operação falharam no `beforeEach` ao procurar o botão `Operação`, que não está presente na interface atual, e a execução completa excedeu o limite de 90 s do sandbox. Ainda não há E2E dedicado cobrindo a confirmação profissional até a gravação de cálculo. O check Vercel do commit final falhou por `build-rate-limit`; não há deploy de produção deste conjunto de alterações.

O aceite técnico-normativo continua bloqueado até que os textos primários ABNT de `REQUIRED_PRIMARY_SOURCE_TARGETS` sejam carregados, licenciados e verificados na Biblioteca, com trechos citáveis. Sem isso, não há critérios normativos aprovados e nenhuma recomendação pode ser confirmada como conforme. Os dois motores de custo também permanecem dependência do Módulo 3.

A matriz atual é um contrato operacional de contexto/evidência. Regras técnicas e normativas específicas só entram após revisão de fonte primária e aprovação formal.

## 10. Testes

`src/__tests__/methodologyCatalog.test.ts` cobre taxonomia, compatibilidade legada, seis matrizes, inventário de fontes, ciclo de vida e validação de aprovação, estados de evidência, hard blockers, conflitos, incompatibilidade de objetivo, fingerprint e avaliação completa. `src/__tests__/methodologyDecision.test.ts` cobre decisão profissional, elegibilidade, condições, identificação e compatibilidade da decisão. Os testes de agentes e rotas garantem que cálculo sem decisão seja bloqueado e que métodos sem motor não caiam em método alternativo.

Validação executada em sandbox isolado após sincronização com `main`: `npm run lint` aprovado; 41 arquivos de teste e 362 testes aprovados; `npm run build` aprovado. O build emitiu apenas aviso não bloqueante de chunk acima de 500 kB.
