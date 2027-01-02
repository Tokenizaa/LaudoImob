# Módulo 3 — Motor de Cálculo

> **Arquitetura ativa:** exclusivamente os motores determinísticos versionados em `src/engine/` e os serviços de execução/persistência correspondentes. O motor legado foi removido. Nenhuma regra, fórmula, fallback, import ou resultado do legado pode ser reutilizado. A seção de auditoria preliminar ao final é registro histórico, não especificação ativa.

[← Índice do Núcleo Técnico](README.md)

## Missão

Executar modelos matemáticos de avaliação de forma determinística, reproduzível, testável e auditável. O motor recebe dados e parâmetros validados e devolve resultados acompanhados de memória de cálculo e proveniência.

## Princípios obrigatórios

- A mesma entrada, versão do motor e configuração devem produzir a mesma saída.
- IA não executa nem altera silenciosamente fórmulas ou parâmetros.
- Cada variável tem nome, unidade, tipo, origem e estado de validação.
- Ausência de dados não pode ser substituída por estimativa inventada.
- Dados excluídos, transformações e arredondamentos ficam registrados.
- Resultado matemático não equivale automaticamente a conformidade normativa.

## Modelos no escopo inicial

### Comparativo Direto de Dados de Mercado
- Tratamento por fatores: dados comparáveis, variáveis, fatores, limites, homogeneização e estatística descritiva, conforme requisitos aplicáveis.
- Tratamento científico: especificação do modelo, variáveis, amostra, diagnóstico, pressupostos, testes e validação da inferência.
- O sistema não deve executar regressão apenas porque existe uma função matemática. A amostra e as premissas precisam sustentar o modelo.

### Evolutivo
Composição do valor do terreno e das benfeitorias/custos depreciados, acrescida dos componentes aplicáveis, como fator de comercialização. Cada parcela e premissa deve ser explícita.

### Involutivo
Cenário de aproveitamento eficiente, receitas, custos, prazos, riscos, tributos e fluxo de caixa. Hipóteses e taxas devem ser justificadas e versionadas.

### Renda
Capitalização direta ou fluxo de caixa descontado, conforme natureza e qualidade dos dados de renda, vacância, despesas, crescimento, risco e taxa.

### Custo
Quantificação e composição de custos, quantitativos, fontes de preços e depreciação quando aplicável.

## Contrato de entrada

- trabalho, imóvel e snapshot de dados;
- método/modelo e versão do catálogo;
- versão do motor e configuração;
- edição normativa/referências relevantes;
- dados de mercado e identificadores das fontes;
- variáveis, unidades e transformações;
- parâmetros e premissas explícitas;
- confirmação do responsável técnico;
- estado de validação dos dados.

Entradas devem ser tipadas e validadas. Não usar texto livre como parâmetro matemático sem conversão revisada.

## Contrato de saída

- resultado e unidade;
- estimativas/intervalos e estatísticas aplicáveis;
- memória algébrica passo a passo;
- dados incluídos, excluídos e motivos;
- parâmetros, premissas e transformações;
- diagnósticos e limitações;
- avisos e erros;
- versão do motor/modelo/catálogo;
- hash do snapshot de entrada e da saída;
- data, autor/ator e vínculo ao trabalho.

## Precisão, unidades e arredondamento

Definir política única e explícita para precisão numérica, unidades, conversões e arredondamento. Não arredondar valores intermediários de forma oculta. Guardar precisão interna suficiente e exibir casas decimais conforme regra documentada. Rejeitar unidade incompatível e conversão não definida.

## Tratamento de dados

Ofertas, transações confirmadas e referências sem natureza comprovada devem permanecer diferenciadas. Deduplicação, exclusão, winsorização, transformação e tratamento de outliers exigem registro e justificativa. A IA pode sugerir revisão; não pode descartar definitivamente amostras sem decisão autorizada.

## Auditoria do código existente

Não importar, adaptar ou reutilizar o motor legado. Cada motor ativo deve ter contrato próprio, fórmulas explícitas, unidades, limites, exceções, fonte técnica, fingerprint e testes independentes. Implementações aritméticas iniciais não equivalem a conformidade normativa.

## Testes

- testes unitários de fórmulas e validação de entrada;
- casos de referência calculados independentemente;
- casos-limite e entradas inválidas;
- propriedades matemáticas/invariantes;
- estabilidade numérica e arredondamento;
- regressão para versões anteriores;
- reprodutibilidade por hash e versão;
- testes de amostra insuficiente e dados contraditórios.

## Critério de aceite

Um resultado só pode ser usado no laudo quando sua execução é reproduzível, a memória é completa, as fontes dos dados estão identificadas e o método/modelo foi aprovado. O Quality Gate ainda verifica o conjunto.

## Fora de escopo

O motor não pesquisa mercado, não decide o método sozinho, não escreve laudo, não atribui grau normativo automaticamente e não libera emissão.


## Registro histórico — auditoria do motor legado removido

**Não usar esta seção para implementar, validar ou orientar cálculos ativos.** O arquivo `src/engine/valuationEngine.ts` e seus testes foram removidos da árvore executável. Os achados abaixo explicam a decisão de desmobilização e não são regras a serem portadas para o novo núcleo:

- o hash atual é FNV-1a de 32 bits sobre `JSON.stringify`, e não hash criptográfico de snapshot canônico;
- o resultado matemático incorpora `calculatedAt`, misturando cálculo puro com metadados de execução;
- o tratamento por fatores preenche fatores ausentes com 1,0 e aplica saneamento fixo de ±30%;
- a quantidade mínima genérica de três amostras não substitui o enquadramento por tratamento, tipologia e grau;
- a regressão usa inversão de matriz normal e não expõe o conjunto completo de diagnósticos estatísticos;
- o enquadramento de fundamentação usa heurísticas de quantidade e R², não uma tabela normativa integral verificada;
- o evolutivo usa uma tabela de depreciação fixa e um conjunto limitado de premissas;
- o involutivo calcula residual estático e o desconta em um único ponto temporal, sem fluxo por período;
- a capitalização de renda presume NOI constante e oferece FCD simplificado;
- comparação direta de custo e quantificação de custo ainda não têm motores;
- a memória é predominantemente uma lista de textos `formulaTrace`, insuficiente como ledger matemático estruturado.

Esses pontos são achados históricos usados para justificar a remoção. Nenhum algoritmo, regra ou resultado do legado integra o novo motor.

O documento [Plano Mestre de Execução da Fase 3](03-PLANO-EXECUCAO-MOTOR-CALCULO.md) especifica escopo, arquitetura, referências, benchmarking, ondas 3.0–3.9 e critérios de encerramento. O novo núcleo deve evoluir exclusivamente a partir de especificações normativas verificadas, decisões profissionais explícitas e benchmarks independentes; não existe coexistência com o legado.
