# Módulo 2 — Catálogo Metodológico

[← Índice do Núcleo Técnico](README.md) · [Plano de execução (cinco tarefas)](02-PLANO-EXECUCAO-CATALOGO.md)

**Estado:** IMPLEMENTAÇÃO EXISTENTE EM REVISÃO DE CONFORMIDADE; aceite pendente. A ausência de fonte normativa primária aprovada bloqueia a confirmação profissional e a execução de cálculo. A análise exploratória pode continuar, sem ser apresentada como método aprovado.  
**Versão do esquema:** `methodology-catalog/1.3.2`  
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
- declaração explícita de que a revisão normativa primária continua necessária para afirmar conformidade ABNT, sem impedir a análise metodológica ou a decisão profissional com ressalva.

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

**Estado seguro atual:** nenhum critério normativo é promovido ou presumido como aprovado. A ausência de fonte primária é exibida como ressalva; a decisão do responsável técnico pode ser registrada com reconhecimento explícito dessa ressalva. Isso não equivale a declarar conformidade ABNT. Manuais institucionais e literatura técnica só podem sustentar critérios no escopo próprio e com licença/autoridade registradas.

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

Nenhum score compensa bloqueio obrigatório. Sem critério aprovado, o resultado pode ser `eligible_with_conditions` quando contexto e evidências estiverem completos; a ressalva normativa exige reconhecimento explícito do responsável técnico.

## 6. Decisão profissional — subfase 2.5

`src/catalog/methodologyDecision.ts` implementa a validação e persistência da decisão. O registro exige empresa, trabalho, candidato elegível, justificativa, identificação profissional e reconhecimento explícito da ressalva normativa quando não houver fonte primária aprovada. A decisão guarda versão do catálogo, fingerprint, contexto integral, evidências, critérios aplicados, avaliações por critério, origem dos dados, usuário autenticado e timestamp. O fingerprint é recalculado antes da gravação para confirmar que contexto, evidências e critérios correspondem à avaliação apresentada.

A interface `src/domains/operacao/MethodologyWorkspace.tsx` é aberta pelo botão **Análise metodológica** em cada trabalho de avaliação, dentro da estrutura Cliente → Projeto → Trabalho. Ela apresenta os seis métodos, contexto, evidências disponíveis, lacunas, riscos e pré-condições; permite confirmar, invalidar e revalidar quando permitido. A confirmação é recusada para candidatos bloqueados, não aplicáveis ou com evidência insuficiente. `eligible_with_conditions` exige revisão explícita das condições e reconhecimento da ressalva normativa pelo responsável técnico. Invalidação e revalidação são eventos append-only; uma nova decisão pode apontar para a anterior por `supersedes_decision_id`.

## 7. Persistência, versionamento e RLS — subfase 2.6

O Supabase contém as tabelas `methodology_catalog_versions`, `methodology_catalog_methods`, `methodology_catalog_criteria`, `methodology_decisions` e `methodology_decision_events`. A versão `methodology-catalog/1.2.0` está publicada com os seis métodos e o contrato de reconhecimento profissional; a versão `1.1.0` permanece imutável para rastreabilidade histórica. Nenhum critério normativo foi semeado como aprovado.

As cinco tabelas têm RLS habilitada. Usuários autenticados leem apenas versões publicadas e métodos correspondentes; critérios são legíveis apenas quando aprovados e vinculados a uma versão publicada. Decisões e eventos são restritos a membros ativos da organização, e a inserção exige `valuation.execute`. Triggers impedem atualização/exclusão de decisões e eventos e mutação de conteúdo de versão publicada. A política de inserção exige permissão `valuation.execute`, usuário autenticado, vínculo correto com empresa/trabalho e snapshot íntegro. A confirmação exige reconhecimento explícito da ressalva normativa pelo responsável técnico. Critérios e fontes continuam versionados e auditáveis; a ausência de fonte primária não paralisa a decisão, mas impede que ela seja apresentada como conformidade ABNT. Triggers protegem snapshot e histórico também contra gravação direta via Data API.

## 8. Integração com cálculo — subfase 2.7

A coluna `calculations.methodology_decision_id` relaciona cada memória à decisão profissional. `saveCalculation` resolve automaticamente a decisão confirmada mais recente do trabalho e método; um ID explícito, se fornecido, também é verificado contra a decisão mais recente. Antes de `calculateValuation`, a rota de agentes consulta no Supabase a última decisão do trabalho, valida organização, trabalho, método, versão publicada, estado e evento de invalidação e injeta método/ID automaticamente no tool input. O trigger PostgreSQL repete a validação no momento da gravação, como defesa adicional. A validação do agente usa o evento mais recente (`invalidated`/`revalidated`) em ordem temporal; o trigger também protege todos os `UPDATE` da tabela de cálculos, não apenas alterações de método ou vínculo.

O motor atual implementa Comparativo Direto, Evolutivo, Involutivo e Capitalização da Renda. Comparação Direta de Custo e Quantificação de Custo permanecem no catálogo, mas o sistema bloqueia sua execução com `METHOD_ENGINE_NOT_IMPLEMENTED`; não substitui esses métodos por cálculo comparativo.

## 9. Aceite e limitações — subfase 2.8

A validação CI pós-ajuste no commit `bb0ab2a4705c794386933fcc58da66af6acdf4be` aprovou TypeScript, 42 arquivos/370 testes e build de produção. Foram adicionados testes unitários para contexto/evidências, fingerprint, snapshot profissional e gate de fonte normativa. Também foi criada a suíte `tests/e2e/modules/methodology.spec.ts` para os seis métodos e o bloqueio sem critérios normativos; ela depende das variáveis `TEST_EMPRESA_EMAIL`, `TEST_EMPRESA_PASSWORD`, `TEST_METHODOLOGY_CLIENT_NAME` e `TEST_METHODOLOGY_JOB_TITLE` e será executada na reconciliação local/localhost ao final do ciclo. A migração `20261229204500_professional_normative_acknowledgement_gate` substituiu o bloqueio por fonte primária pelo reconhecimento explícito da ressalva no snapshot. A policy e os triggers atualizados foram consultados no banco.

A suíte E2E autenticada foi criada, mas ainda não executada; fica para a reconciliação local/localhost solicitada para o encerramento do ciclo. A Vercel havia recusado o deploy anterior por limite diário `api-deployments-free-per-day`; este conjunto está na `main`, mas não se declara publicado em produção.

A conformidade normativa ABNT continua condicionada à revisão dos textos primários de `REQUIRED_PRIMARY_SOURCE_TARGETS`; isso não bloqueia a execução do catálogo nem o registro de decisão profissional com ressalva explícita. Os dois motores de custo também permanecem dependência do Módulo 3.

Estado atual do banco: 1 versão publicada, 6 métodos, 0 critérios, 0 decisões e 0 eventos. A Biblioteca possui 17 documentos técnicos: 6 indexados, 10 em revisão de licença e 1 baixado; nenhum texto primário ABNT está disponível como fonte normativa aprovada. Portanto, o catálogo apresenta métodos e lacunas e permite decisão profissional condicional mediante reconhecimento explícito da ressalva normativa. A matriz atual é um contrato operacional de contexto/evidência. Regras técnicas e normativas específicas só entram após revisão de fonte primária e aprovação formal.

## 10. Testes

`src/__tests__/methodologyCatalog.test.ts` cobre taxonomia, compatibilidade legada, seis matrizes, inventário de fontes, ciclo de vida e validação de aprovação, estados de evidência, hard blockers, conflitos, incompatibilidade de objetivo, fingerprint e avaliação completa. `src/__tests__/methodologyDecision.test.ts` cobre decisão profissional, elegibilidade, condições, identificação e compatibilidade da decisão. Os testes de agentes e rotas garantem que cálculo sem decisão seja bloqueado e que métodos sem motor não caiam em método alternativo.

Validação executada por GitHub Actions no commit `e71d2d2d22dfc1e75c5ed2a4d6eb0b4a29543ed9`: `npm run lint` aprovado; 42 arquivos de teste e 368 testes aprovados; `npm run build` aprovado. O E2E autenticado de metodologia está escrito, mas será executado na reconciliação local/localhost ao final do ciclo. O build emitiu apenas aviso não bloqueante de chunk acima de 500 kB.


## 9. Integração operacional e estado do aceite — 29/12/2026

O workspace metodológico está integrado a cada trabalho de avaliação pela ação **Análise metodológica**. O fluxo apresenta os seis métodos, contexto, evidências, lacunas, riscos, pré-condições e estado de aplicabilidade. A confirmação exige permissão, identificação profissional, justificativa, contexto/evidências completos e reconhecimento da ressalva normativa quando aplicável.

A decisão profissional persiste snapshot integral de contexto, evidências, critérios, avaliações, fingerprint e origem dos dados. O fingerprint é recalculado antes da gravação. O cálculo e a rota de agentes resolvem a decisão confirmada mais recente e verificam empresa, trabalho, método, versão publicada e invalidação antes de gravar ou executar.

O banco exige snapshot estruturado, vínculo correto entre organização/trabalho/método e reconhecimento explícito da ressalva normativa; a ausência de fonte primária não impede uma decisão condicional.

**Estado real do catálogo no Supabase antes da migração de aceite:** uma versão publicada, seis métodos, zero critérios normativos aprovados, zero decisões e zero eventos. A migração `20261229204500_professional_normative_acknowledgement_gate` removeu o bloqueio geral por fonte primária e passou a exigir reconhecimento explícito da ressalva normativa no snapshot profissional. Não foram criados critérios normativos sintéticos.

**CI:** GitHub Actions run `52609598029`, HEAD `cd05bd1f34877ae3e88efacc1cb96250a95b5183`: TypeScript aprovado, 42 arquivos/368 testes aprovados e build aprovado. A suíte Playwright autenticada de metodologia foi criada em `tests/e2e/modules/methodology.spec.ts` e será executada na reconciliação localhost. Métodos de custo continuam bloqueados até implementação dos algoritmos correspondentes no Motor de Cálculo.


## 11. Declaração final de execução da Fase 2

**Fase 2 — Catálogo Metodológico: EXECUTADA.** A implementação inclui os seis métodos, taxonomia, matrizes, avaliação determinística, workspace na operação, decisão profissional versionada, snapshot, invalidação/revalidação append-only, persistência Supabase com RLS e integração com o Motor de Cálculo.

A migração `20261229204500_professional_normative_acknowledgement_gate` reflete o aceite já concedido pelo responsável do produto: a ausência de fonte primária ABNT não paralisa a análise. O responsável técnico reconhece a ressalva no momento da confirmação. Isso não falsifica a existência de fonte normativa nem permite declarar conformidade ABNT sem verificação real. Lacunas de contexto/evidências e conflitos continuam sendo bloqueios efetivos.

**CI comprovada:** [GitHub Actions run 52617500380](https://github.com/Tokenizaa/LaudoImob/actions/runs/52617500380), commit `bb0ab2a4705c794386933fcc58da66af6acdf4be`: TypeScript, 42 arquivos/370 testes e build aprovados. E2E autenticado permanece para localhost na reconciliação final, conforme combinado.


**Teste transacional adicional do gate:** a inserção sem `normativeBasisAcknowledged` foi recusada; a inserção com reconhecimento explícito e snapshot integral foi aceita dentro da transação de teste; `ROLLBACK` confirmou zero linhas residuais.

**Versionamento final:** a migração `20261229213000_publish_methodology_catalog_v1_2_0` publicou a versão `methodology-catalog/1.2.0`; os seis métodos foram copiados da versão anterior, preservando o histórico `1.1.0` sem mutação.

---

## Revisão de conformidade e composição de fontes — 2027-01-02

Esta seção prevalece sobre declarações históricas de aceite ou de que a ressalva normativa, isoladamente, permitiria confirmar decisões.

### Estado comprovado no repositório e no Supabase

- O código define seis métodos, matrizes de aplicabilidade, avaliação determinística, decisões profissionais versionadas e integração com os motores ativos.
- A versão de código em revisão é `methodology-catalog/1.3.2`.
- A consulta ao projeto Supabase oficial `feokrnmcqfgumlhqdaov` encontrou quatro versões publicadas (1.1.0, 1.2.0, 1.3.0 e 1.3.1), seis métodos em cada versão, zero critérios cadastrados, zero decisões e zero eventos.
- Os métodos sem motor ativo permanecem bloqueados. Os motores ativos não são prova de conformidade normativa.
- O gate antigo de fonte normativa primária foi removido do fluxo de confirmação em `20261229204500_professional_normative_acknowledgement_gate`. Reconhecer uma ressalva não substitui uma fonte primária nem comprova conformidade.

### Composição das bibliotecas técnica e jurídica

O catálogo deve permitir três composições de fundamentação:

1. **Técnica:** critérios apoiados na Biblioteca Técnica, incluindo normas primárias aplicáveis e referências técnicas complementares.
2. **Jurídica:** critérios apoiados na Biblioteca Jurídica, para análises de legislação, regulação, competência, restrições, direitos e questões jurídicas pertinentes.
3. **Combinada:** critérios técnicos e jurídicos avaliados em conjunto, preservando a origem e a autoridade de cada fonte.

A composição é determinada por critérios aprovados e suas fontes, não por inferência da IA. A fundamentação jurídica pode existir de forma independente para uma análise jurídica; contudo, nos seis métodos avaliatórios deste catálogo, a fundamentação exclusivamente jurídica não substitui a aprovação técnica normativa exigida para confirmar o método e liberar cálculo. Referência institucional ou literatura técnica também não substitui uma norma primária quando o critério é normativo.

### Gate de decisão e cálculo

- Cada método exige ao menos um critério normativo aprovado, sustentado por fonte primária normativa verificada, com licença liberada, edição, item/cláusula, página, documento e trecho da Biblioteca.
- Critérios jurídicos exigem fonte jurídica primária, dispositivo identificável, vigência/publicação, verificação, licença e proveniência na Biblioteca Jurídica.
- Fontes superadas podem fundamentar avaliações retrospectivas somente quando a data final de vigência estiver registrada e a data-base do trabalho estiver dentro do período aplicável; para datas posteriores, permanecem pendentes/bloqueadas.
- Critérios legais podem ser utilizados isoladamente para análise jurídica ou combinados com critérios técnicos; nunca satisfazem o gate de fonte normativa técnica.
- Ausência de critério normativo, fonte pendente, licença não liberada, conflito ou evidência insuficiente resulta em `insufficient_evidence` ou `blocked`. Não pode ser convertida em elegibilidade por reconhecimento de ressalva.
- O banco deve repetir o gate no momento da persistência da decisão profissional. A migration `20270102144534_methodology_normative_source_historical_validity` também verifica a data-base e a vigência da fonte, admitindo fonte superada apenas em avaliação retrospectiva dentro do período documentado. A camada de interface não é autoridade de segurança.
- Somente decisão profissional confirmada e compatível com a versão ativa pode chegar ao motor de cálculo.

### Referências institucionais identificadas

- **ABNT NBR 14653:** a série possui sete partes — procedimentos gerais, imóveis urbanos, imóveis rurais, empreendimentos, máquinas/equipamentos/instalações/bens industriais, recursos naturais/ambientais e patrimônio histórico/artístico. A seleção é condicional à natureza do bem e ao escopo. A listagem pública da ANTT ajuda a localizar edições de partes 1 a 6, mas a confirmação de vigência deve ser feita no Catálogo ABNT.
- **ABNT NBR 13752:2024:** consta no Catálogo oficial da ABNT como “Perícias de engenharia na construção civil”. A segunda edição é de 22/10/2024 e substitui a edição de 1996; seu escopo deve ser aplicado quando o trabalho estiver dentro de perícias de engenharia na construção civil, e não indiscriminadamente a qualquer avaliação.
- **IBAPE Nacional:** a Biblioteca de Normas Técnicas lista IVS 2025, Norma de Avaliação em Massa para fins tributários e de políticas urbanas (IBAPE/SOBREA, 2024), e Norma de Inspeção Predial 2025. São referências complementares; IVS não substitui automaticamente a ABNT nem se torna obrigatória para todo trabalho.
- **IBAPE estaduais:** verificar as publicações do IBAPE da UF pertinente (incluindo IBAPE-RS quando o trabalho for no RS), registrando o caráter regional, a edição e o escopo. Não atribuir alcance nacional a norma regional.
- **Fontes jurídicas candidatas, conforme a finalidade:** legislação de habilitação profissional e ART/RRT; CPC (Lei 13.105/2015, prova pericial); Código Civil; Lei do Inquilinato (Lei 8.245/1991); desapropriações (Decreto-Lei 3.365/1941 e Lei 4.132/1962); Estatuto da Cidade (Lei 10.257/2001); legislação tributária federal e municipal; e legislação rural, ambiental ou de patrimônio histórico quando pertinente. Esta lista é um roteiro de busca, não uma declaração de aplicabilidade universal. Jurisprudência deve ser vinculada ao tribunal, processo, data de julgamento/publicação, tese pertinente e estado atual.

- ABNT Catálogo: [ABNT NBR 13752:2024 — Perícias de engenharia na construção civil](https://www.abntcatalogo.com.br/).
- IBAPE Nacional: [Biblioteca de Normas Técnicas](https://biblioteca.ibape-nacional.com.br/categoria/normas/), incluindo IVS 2025 e a Norma de Avaliação em Massa IBAPE/SOBREA 2024. São referências complementares; o escopo de cada documento deve ser verificado antes de convertê-lo em critério.
- A série ABNT NBR 14653 deve ser mapeada por parte e tipologia. Não se presume que uma parte, edição ou item se aplique indistintamente a todos os métodos e bens.

### Pendências que impedem o aceite

1. Obter licitamente as edições vigentes e licenciadas das partes pertinentes da ABNT NBR 14653 e da ABNT NBR 13752:2024, sem copiar material protegido de fonte não autorizada.
2. Identificar e validar os documentos primários jurídicos pertinentes na Biblioteca Jurídica.
3. Mapear cada requisito para método, tipologia, finalidade e dispositivo exato, com revisão profissional.
4. Popular e aprovar os critérios no catálogo versionado.
5. Homologar os fluxos autenticados e comprovar os gates no Supabase e no motor de cálculo.

**Conclusão:** a arquitetura pode ser corrigida e os gates podem ser homologados nesta rodada, mas o aceite normativo final não pode ser concedido enquanto os textos primários licenciados e os critérios específicos não estiverem disponíveis e aprovados.