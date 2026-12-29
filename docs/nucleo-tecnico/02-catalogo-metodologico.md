# Módulo 2 — Catálogo Metodológico

[← Índice do Núcleo Técnico](README.md) · [Plano de execução 2.1–2.8](02-PLANO-EXECUCAO-CATALOGO.md)

**Estado:** subfases 2.1–2.4 implementadas; aprovação normativa bloqueada até validação de fontes primárias.  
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

## 6. Limitações e fronteiras das próximas subfases

- 2.5 ainda deverá implementar seleção/justificativa profissional persistida e reavaliação.
- 2.6 deverá implementar persistência global do catálogo, versões imutáveis, decisões por empresa, RLS e auditoria.
- 2.7 deverá integrar o contrato ao Motor de Cálculo e bloquear execução sem decisão confirmada.
- 2.8 deverá executar testes E2E, RLS, regressão, CI e aceite final.
- A matriz atual é um contrato operacional de contexto/evidência. Regras técnicas e normativas específicas só entram após revisão de fonte primária e aprovação formal.

## 7. Testes

Os 20 testes em `src/__tests__/methodologyCatalog.test.ts` cobrem taxonomia, compatibilidade legada, seis matrizes, inventário de fontes, ciclo de vida e validação de aprovação, estados de evidência, hard blockers e sua precedência, conflitos e duplicidades, incompatibilidade de objetivo, fingerprint e avaliação do catálogo completo. Validação executada em sandbox isolado a partir do commit `c9ff9515dcf90de953e9169de5eb82000a4cda1c`: `npm run lint` aprovado; 113 suítes e 357 testes aprovados; `npm run build` aprovado. O build emitiu apenas aviso não bloqueante de chunk acima de 500 kB.
