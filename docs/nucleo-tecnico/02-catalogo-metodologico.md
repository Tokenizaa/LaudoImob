# Módulo 2 — Catálogo Metodológico

[← Índice do Núcleo Técnico](README.md) · [Plano de execução 2.1–2.8](02-PLANO-EXECUCAO-CATALOGO.md)

**Estado:** estrutura operacional inicial; critérios normativos ainda em validação de fonte primária.  
**Versão do esquema:** `methodology-catalog/1.0.0`  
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

## 2. Taxonomia obrigatória

São dimensões distintas e não devem ser achatadas em um único campo:

1. **Objetivo técnico:** identificar valor, identificar custo ou analisar viabilidade econômica.
2. **Método:** abordagem avaliatória.
3. **Modelo:** formulação ou estrutura operacional dentro do método.
4. **Tratamento:** forma de tratar os dados dentro do modelo.
5. **Técnica auxiliar:** ferramenta analítica que pode apoiar um estudo, mas não constitui por si só método avaliatório.

### 2.1 Métodos para identificação de valor

| ID estável | Método | Observação de escopo |
|---|---|---|
| `comparativo_direto` | Comparativo Direto de Dados de Mercado | Depende de dados de mercado comparáveis e de tratamento tecnicamente justificado. |
| `involutivo` | Involutivo | Estuda aproveitamento eficiente hipotético e resultado residual, conforme contexto e premissas demonstráveis. |
| `evolutivo` | Evolutivo | Compõe terreno e benfeitorias, com custos, depreciação e fatores sustentados. |
| `capitalizacao_renda` | Capitalização da Renda | Depende de renda sustentável, despesas, riscos e taxas justificadas. |

### 2.2 Métodos para identificação de custo

| ID estável | Método | Observação de escopo |
|---|---|---|
| `comparacao_direta_custo` | Comparação Direta de Custo | Compara custos de referências compatíveis e documentadas. |
| `quantificacao_custo` | Quantificação de Custo | Quantifica serviços, quantidades, composições, custos unitários e componentes indiretos aplicáveis. |

### 2.3 Tratamentos e técnicas auxiliares

- No Comparativo Direto, os tratamentos iniciais catalogados são **tratamento por fatores** e **tratamento científico por inferência estatística**.
- Regressão linear, incluindo OLS, é tratamento/modelo estatístico dentro do Comparativo Direto; não é um método avaliatório independente.
- Homogeneização por fatores também é tratamento, não método autônomo.
- Fluxo de Caixa Descontado (FCD), análise de cenários, VPL, TIR e payback podem integrar análise econômica. Não devem ser confundidos com o Método Involutivo nem promovidos isoladamente a método de avaliação.
- Método/modelo/tratamento deve ser identificado por ID estável, nunca apenas por rótulo textual.

## 3. Eixos de contexto

Toda análise de aplicabilidade deve receber, quando pertinentes:

- finalidade e problema técnico;
- tipo/conceito de valor ou objetivo de custo;
- classe e tipologia do bem;
- contexto urbano ou rural;
- componente avaliado: imóvel completo, terreno, benfeitoria, direito ou parte;
- data de referência;
- localização e condicionantes físicas, legais e de uso;
- disponibilidade, origem, atualidade, quantidade e qualidade das informações;
- variáveis observadas, unidades, completude e comparabilidade;
- pressupostos explicitamente adotados e limitações conhecidas.

Não presumir equivalência entre tipologias urbanas e rurais. Em contexto rural, identificar a natureza do ativo e, conforme o caso, uso, aptidão, produtividade, exploração, recursos naturais, benfeitorias e restrições. A pertinência de cada variável precisa ser demonstrada para o caso concreto.

## 4. Matriz técnica inicial por método

Esta matriz é um checklist de investigação e não uma declaração de requisitos normativos completos.

| Método | Evidências e dados a examinar | Riscos/lacunas a explicitar |
|---|---|---|
| Comparativo Direto | Dados individualizados; fonte e data; preço e unidade; localização; atributos relevantes; condição de oferta/transação; justificativa de comparabilidade; variáveis e tratamento escolhido. | Amostra enviesada ou insuficiente; dados incompletos; duplicidade; extrapolação; fatores sem suporte; mistura não explicada de ofertas e transações. |
| Involutivo | Características e restrições do terreno; cenário de aproveitamento; uso eficiente hipotético; produto imobiliário; absorção; receitas; custos; prazo; riscos; taxas e fontes. | Cenário não permitido ou não demonstrado; premissas especulativas; ausência de estudo de mercado; custos, prazo ou taxa sem fundamentação. |
| Evolutivo | Valor do terreno sustentado; identificação e quantificação das benfeitorias; custos de reprodução/reedição; fontes e data dos custos; depreciação; estado de conservação; fator de comercialização quando aplicável. | Dupla contagem; custo sem composição/fonte; depreciação sem vistoria/evidência; fator de comercialização arbitrário. |
| Capitalização da Renda | Receita efetiva sustentável; contratos e histórico; vacância; inadimplência; despesas; investimentos; risco; taxa; horizonte; valor residual e sua fundamentação. | Receita não recorrente; despesas omitidas; taxa arbitrária; projeção sem suporte; dupla contagem entre fluxo e residual. |
| Comparação Direta de Custo | Referências de custo comparáveis; escopo; especificações; localidade; data-base; quantidades e ajustes rastreáveis. | Escopos não equivalentes; fonte desatualizada; ajustes sem evidência; mistura de custo e preço de mercado. |
| Quantificação de Custo | Levantamento de serviços e quantidades; composições; insumos; fontes e data-base; custos diretos/indiretos; encargos e BDI quando cabíveis; depreciação quando aplicável. | Quantitativos incompletos; composição incompatível; itens omitidos ou duplicados; encargos/BDI sem justificativa. |

### 4.1 Regras específicas de interpretação

- O método Evolutivo exige que terreno e benfeitorias sejam tratados separadamente e que custos, depreciação e eventual fator de comercialização tenham suporte identificável.
- O Involutivo exige cenário hipotético tecnicamente viável, premissas de aproveitamento, absorção, receitas, custos, prazo e risco explicitados.
- A Capitalização da Renda exige renda líquida sustentável e taxas justificadas; não aceitar taxa arbitrária ou renda bruta tratada como renda líquida.
- Métodos de custo exigem rastreabilidade de fonte, data-base, escopo, quantidades e composições. BDI e depreciação só entram quando pertinentes e justificados.
- Para ofertas e transações concluídas, preservar a natureza de cada observação. Não aplicar ajuste de oferta a transação concluída.
- A ausência de localização, idade ou outra variável não pode ser convertida silenciosamente em zero ou em valor neutro.
- Critérios numéricos, limites de amostra, faixas, graus e limiares não são definidos por esta matriz. Devem ser vinculados à fonte primária, edição, item e escopo de aplicação antes de serem automatizados.

## 5. Evidência, autoridade e estado de validação

Cada critério precisa conter:
- ID estável e versão;
- enunciado verificável;
- tipo: normativo, legal/regulatório, institucional, técnico ou operacional;
- severidade e lógica de avaliação;
- método/modelo/tipologia/objetivo aos quais se aplica;
- fonte, emissor, edição, vigência, item/cláusula e página;
- documento e trecho de origem na Biblioteca;
- licença/condição de uso;
- responsável pela revisão, data e estado.

Hierarquia de evidência:
1. Texto primário ABNT vigente e fonte oficial/licenciada, para critérios normativos.
2. Lei, regulamento ou ato vinculante aplicável, dentro de sua jurisdição e vigência.
3. Manuais institucionais oficiais, limitados ao seu órgão, finalidade e escopo.
4. Literatura acadêmica e técnica, como apoio, não como substituta automática da norma.
5. Laudos de exemplo e estudos de caso, como referência ilustrativa, não como regra normativa.

O Manual da SPU e o manual do IFB são referências institucionais úteis, mas não devem ser universalizados para todo imóvel, finalidade ou contratante. Estudos acadêmicos e laudos-exemplo também não criam, isoladamente, requisitos normativos.

Documentos em revisão de licença não podem alimentar recuperação automatizada ou regras de produção até que a condição de uso seja esclarecida. A existência de chunks indexados não significa que o conteúdo foi validado como fonte normativa.

Estados de critério:
- `draft`: proposto, ainda não revisado;
- `needs_source_validation`: fonte, edição, licença ou aplicabilidade ainda não confirmada;
- `reviewed`: revisado tecnicamente, mas ainda não liberado;
- `approved`: aprovado por autoridade técnica designada;
- `deprecated`: substituído, preservado para histórico.

Somente critérios `approved`, com fonte adequada e escopo explícito, podem participar de decisões automáticas normativas. A IA pode localizar e resumir evidências, mas não alterar o estado de aprovação.

## 6. Motor determinístico de aplicabilidade

O processo deve ser reprodutível:

1. Validar identidade do trabalho, finalidade, objetivo, tipologia, escopo e data de referência.
2. Distinguir valores informados, ausentes, desconhecidos e conflitantes.
3. Carregar somente regras aprovadas e compatíveis com a versão do catálogo.
4. Aplicar primeiro bloqueios normativos/legais explícitos; preferências não podem compensar um bloqueio.
5. Avaliar requisitos e suficiência dos dados, mantendo lacunas e conflitos visíveis.
6. Apresentar métodos candidatos e alternativas, com critérios satisfeitos, ausentes, incertos e não aplicáveis.
7. Exigir justificativa e confirmação do responsável técnico para a escolha aplicada.
8. Persistir a decisão e o snapshot de regras/fontes utilizado.

Não usar score de similaridade, probabilidade de IA ou pontuação agregada para superar bloqueio obrigatório ou decidir conformidade.

### 6.1 Estados de decisão

| Estado | Significado |
|---|---|
| `eligible` | Critérios aprovados e aplicáveis foram satisfeitos; ainda depende da confirmação profissional. |
| `eligible_with_conditions` | Há condições ou pendências explícitas que precisam ser resolvidas/aceitas tecnicamente antes da execução. |
| `insufficient_evidence` | Faltam dados ou fontes para concluir a aplicabilidade. |
| `not_applicable` | O método não se aplica ao objetivo/contexto por critério explícito e fundamentado. |
| `blocked` | Existe impedimento normativo, legal, contratual ou de integridade de dados aprovado e aplicável. |

Ausência de regra aprovada nunca equivale a `eligible`. Regra em revisão não pode produzir bloqueio normativo automático; deve gerar insuficiência de evidência/revisão humana.

## 7. Decisão profissional e trilha de auditoria

A decisão persistida deve registrar:
- contexto e snapshot dos dados considerados;
- métodos/modelos/tratamentos avaliados;
- estado e razões de cada candidato;
- requisitos atendidos, ausentes, incertos e conflitantes;
- critérios, fontes, versões e trechos utilizados;
- método/modelo/tratamento escolhido;
- alternativas rejeitadas e justificativas;
- pressupostos, limitações e ressalvas;
- responsável técnico, registro profissional, instante e versão do catálogo;
- histórico de alterações e reavaliações.

Alteração de finalidade, tipologia, escopo, data-base, dados essenciais, regra ou fonte deve permitir reabrir a decisão e identificar o que ficou desatualizado.

## 8. Contrato com o Motor de Cálculo

O catálogo deve entregar um objeto estruturado com, no mínimo:

- `catalogVersion` e `decisionId`;
- `objectiveId`, `methodId`, `modelId` e `treatmentId`;
- `decisionStatus` e confirmação profissional;
- requisitos, unidades, parâmetros e campos obrigatórios;
- pressupostos confirmados e limitações;
- critérios e referências aprovados;
- fingerprint do contexto e instante da decisão.

O Motor de Cálculo deve rejeitar contrato ausente, incompatível, desatualizado ou sem confirmação exigida. Deve validar novamente tipos, unidades, intervalos explicitamente aprovados e premissas; nunca confiar apenas no nome do método ou em campos enviados pela interface.

## 9. Versionamento e governança

- Versões publicadas são imutáveis.
- Alterações de regra geram nova versão e registro de impacto.
- Trabalhos existentes preservam a versão e o snapshot utilizados.
- Mudança normativa exige análise de impacto por método, modelo, tratamento, formulário, cálculo e documento.
- Regras sugeridas por IA permanecem em rascunho.
- Aprovação/revogação exige usuário autorizado e trilha de auditoria.
- Fontes com restrição de licença são excluídas de indexação/uso automatizado até liberação documentada.

## 10. Cenários mínimos de aceite

1. Contexto completo, critério aprovado e evidência suficiente: candidato pode ficar elegível, sem escolha automática.
2. Contexto sem finalidade, tipo de valor, tipologia, escopo ou data-base: insuficiência de evidência.
3. Regra normativa sem edição/item/fonte verificável: não pode aprovar elegibilidade normativa.
4. Regra em revisão de licença: não pode ser usada como evidência automatizada.
5. Método incompatível com objetivo, com critério aprovado: não aplicável, com justificativa.
6. Bloqueio obrigatório aprovado: bloqueado, mesmo que outros critérios sejam favoráveis.
7. Dados conflitantes ou variável essencial ausente: pendência explícita; não preencher com zero.
8. Oferta e transação: natureza preservada e ajuste de oferta não aplicado à transação.
9. Imóvel rural: não herdar automaticamente parâmetros urbanos.
10. Mudança de finalidade, escopo, referência ou versão: decisão anterior sinalizada para reavaliação.
11. Reexecução com mesmo snapshot e versão: mesma decisão determinística.
12. Escolha aplicada: profissional, justificativa, timestamp e versão obrigatórios.

## 11. Estado atual e lacunas conhecidas

- O tipo legado `ValuationMethod` cobre Comparativo Direto, Evolutivo, Involutivo e Capitalização da Renda; não representa ainda os métodos de identificação de custo.
- O motor legado possui rotinas de homogeneização por fatores, regressão OLS, Evolutivo, Involutivo e Capitalização da Renda. Isso é inventário de comportamento existente, não aprovação normativa de suas fórmulas, limites ou heurísticas.
- A Biblioteca contém materiais institucionais, técnicos e exemplos com diferentes estados de licença/revisão. Indexação não equivale a validação normativa.
- As referências estáticas a NBR 14653-1/-2/-3 e NBR 13752 não substituem o texto primário vigente, nem comprovam edição/item.
- Até que fontes primárias licenciadas e regras sejam revisadas, a implementação deve manter os critérios como `needs_source_validation` e retornar insuficiência de evidência para qualquer decisão normativa automatizada.

## 12. Fora de escopo

O catálogo não calcula valor/custo, não faz pesquisa de mercado, não classifica automaticamente grau de fundamentação ou precisão, não redige laudo e não autoriza emissão.


## 13. Implementação inicial no repositório

A primeira implementação tipada está em `src/catalog/methodologyCatalog.ts`, com testes em `src/__tests__/methodologyCatalog.test.ts`.

Ela estabelece:
- IDs estáveis para os seis métodos catalogados;
- separação de objetivo, método, modelo e tratamento;
- lista própria de técnicas de análise de viabilidade econômica;
- versão explícita do catálogo;
- checklist de evidências por método;
- verificação conservadora de completude do contexto;
- estado `insufficient_evidence` enquanto não houver critérios de aplicabilidade aprovados.

Essa implementação **não** substitui o tipo legado `ValuationMethod` nem altera o motor de cálculo existente. A ampliação do contrato legado deve ocorrer na migração coordenada dos domínios, evitando quebra de trabalhos e cálculos existentes. Também não há ainda persistência de decisões, editor de critérios, regras aprovadas ou integração de interface; esses itens permanecem como entregas posteriores desta fase.

**Validação CI:** a execução disparada pelos commits desta entrega chegou à validação TypeScript e falhou em erro preexistente fora dos arquivos desta implementação: `src/server/ragEngine.ts:608`, incompatibilidade entre `semantic_hybrid` e o tipo permitido `lexical_spatial_fallback | nvidia_hybrid`. Por isso, a etapa de testes unitários e build foi ignorada pelo workflow. A falha não foi corrigida aqui para manter o escopo do trabalho separado da Fase 1.
