# Fase 3 — Plano Mestre de Execução do Motor de Cálculo

**Status:** onda 3.0 concluída na camada de contrato, baseline e persistência. O round-trip transacional do schema, o bloqueio de mutação, os fingerprints e a CI foram validados. Integração dos motores a um workspace de cálculo operacional permanece nas ondas de implementação/UX, pois o workspace atual ainda não executa cálculo.  
**Repositório:** `Tokenizaa/LaudoImob`, branch `main`.  
**Módulo:** 3 de 5 do Núcleo Técnico Determinístico.  
**Dependências:** Biblioteca de Conhecimento (Fase 1), Catálogo Metodológico 1.2.0 (Fase 2), contratos de dados de mercado e persistência Supabase.

## 1. Objetivo

Transformar o motor atual em um núcleo de cálculo avaliatório confiável, versionado, explicável e reproduzível. Cada execução deverá ser reconstruível a partir de um snapshot imutável das entradas, dados de mercado, premissas, fontes, configuração, versão matemática e decisão metodológica profissional.

O resultado numérico nunca será apresentado como prova automática de conformidade normativa. A classificação normativa só poderá ser calculada por regras versionadas e rastreadas a fontes primárias verificadas, com revisão profissional.

## 2. Princípios de arquitetura

1. **Determinismo real:** a função matemática não lê relógio, estado global, rede, IA ou banco. Mesmas entradas canônicas + mesmas versões + mesma configuração produzem a mesma saída matemática.
2. **Separação cálculo/execução:** timestamp, usuário, ID de execução e estado de persistência ficam no envelope de execução; não contaminam o resultado matemático canônico.
3. **Snapshot imutável:** preservar entradas originais, transformações, amostras, exclusões, parâmetros, unidades, evidências, fontes e versão do método.
4. **Proveniência por variável:** cada dado usado tem origem, natureza, data de referência/coleta, unidade, forma de obtenção, estado de verificação e responsável pela validação.
5. **Sem defaults silenciosos:** fator, taxa, variável, custo, data ou unidade ausente não pode virar 1, zero, média ou valor presumido sem regra explícita e confirmação registrada.
6. **Sem automação normativa fictícia:** critérios, graus, tolerâncias e limites só serão executados quando houver fonte primária licenciada/verificada e matriz versionada.
7. **IA fora do caminho matemático:** IA pode sugerir, explicar e apontar inconsistências; nunca inventa amostras, define taxas sem evidência, altera fórmulas, exclui dados ou aprova cálculo.
8. **Separação de severidade:** alertas informativos, pendências de revisão e bloqueios impeditivos serão códigos estruturados; texto livre de warning não será o único mecanismo de bloqueio.
9. **Auditoria independente:** casos de referência calculados por implementação independente, com resultados esperados revisados por profissional habilitado.
10. **Compatibilidade histórica:** cálculos já salvos continuam associados à versão original do motor; mudanças matemáticas criam nova versão, sem reescrever resultados emitidos.

## 3. Escopo funcional

### 3.1 Método Comparativo Direto de Dados de Mercado

**A. Tratamento por fatores**
- Cadastro de fatores individualizados e tipados: oferta, localização, área, padrão, conservação e outros fatores aprovados para a tipologia.
- Cada fator exige valor, sentido de aplicação, justificativa, fonte/estudo, abrangência geográfica, tipologia, intervalo de validade e responsável pela confirmação.
- Preservar preço original, preço unitário, cada fator aplicado, produto/conjunto de fatores e preço homogeneizado.
- Distinguir oferta, transação confirmada e dado de natureza desconhecida. Oferta pode exigir ajuste sustentado; transação não recebe fator de oferta.
- Diagnóstico de semelhança, faixa de aplicação, efeito conjunto e heterogeneização.
- Saneamento estatístico documentado, um elemento por vez, com motivo, ordem, possibilidade de reintrodução e comparação antes/depois.
- Não adotar faixa fixa universal de ±30% nem aplicar fatores padrão iguais a 1 por falta de informação.
- Não reutilizar fatores fora da tipologia, região, campo de aplicação e validade temporal documentados.

**B. Tratamento científico / inferência**
- Especificação de variável dependente e independentes, hipótese teórica, codificação, transformações e justificativa.
- Regressão linear com implementação numericamente estável (preferência por QR/SVD, não inversão direta de X'X como único caminho).
- Estatísticas descritivas, coeficientes, erros-padrão, testes t e F, significâncias/p-valores, R² e R² ajustado.
- Diagnósticos de resíduos: distribuição/normalidade, homocedasticidade, independência/autocorrelação quando pertinente, observações influentes e pontos atípicos.
- Multicolinearidade (correlação, FIV/VIF e diagnóstico de matriz), micronumerosidade, equilíbrio/representatividade da amostra e extrapolação.
- Intervalo de confiança da tendência central separado do intervalo de predição individual.
- Análise de sensibilidade e avaliação do imóvel em todas as variáveis do modelo.
- Transformações funcionais só entram com justificativa, domínio válido e teste; transformações inválidas não podem substituir nulos automaticamente.
- Não selecionar “melhor modelo” apenas por R², significância isolada ou busca automática sem critérios técnicos explícitos.

### 3.2 Método Evolutivo
- Separar valor do terreno, custo de reedição/reprodução das benfeitorias, depreciação física/funcional/econômica quando aplicável e fator de comercialização.
- Inventariar benfeitorias por componente, quantidade, unidade, padrão, fonte de custo e data-base.
- Ross-Heidecke será uma opção parametrizada, não uma fórmula rígida universal. Registrar idade efetiva, vida útil, estado de conservação, tabela/edição da fonte e valor residual, quando aplicável.
- Fator de comercialização deve ser justificado por evidência de mercado e não assumir faixa genérica como regra.
- Evitar multiplicar o valor do terreno pelo fator de comercialização sem regra técnica expressa e justificativa para a composição adotada.
- Saída discrimina todos os componentes e seus efeitos no valor final.

### 3.3 Método Involutivo
- Modelo de aproveitamento eficiente explicitado: restrições legais/físicas, produto hipotético, área vendável, unidades, fases, absorção e cronograma.
- Fluxo de caixa por período, não apenas um residual nominal descontado uma única vez.
- Receitas, velocidade/preço de vendas, custos diretos e indiretos, projetos, aprovações, infraestrutura, tributos, comercialização, despesas, riscos, margem, capital e prazos com fonte e premissa.
- Taxas nominais/reais, periodicidade e datas coerentes; conversões de taxa explícitas.
- Cenários base/otimista/conservador e sensibilidades; premissas críticas destacadas.
- Valor residual do terreno, valor presente e valor unitário apresentados separadamente.
- Cenário inviável ou residual negativo não pode produzir recomendação positiva.

### 3.4 Método da Capitalização da Renda
- Distinguir capitalização direta e fluxo de caixa descontado; não tratar como saídas equivalentes.
- Renda potencial, vacância, inadimplência, concessões, despesas recuperáveis/não recuperáveis, NOI, crescimento, reinvestimentos, CAPEX, horizonte e valor terminal.
- Taxa de capitalização e taxa de desconto com base, data, risco, periodicidade e fonte explícitos.
- Fluxo por período, calendário de recebimentos/pagamentos e convenção de fim/início de período.
- Sensibilidade a taxa, crescimento, vacância, despesas e valor terminal.
- Não assumir renda constante, despesas constantes ou valor residual arbitrário sem declarar a hipótese.

### 3.5 Métodos de custo — lacuna obrigatória da Fase 3
- **Comparação Direta de Custo:** amostras de custos comparáveis, escopo/especificação, unidade, data-base, localização, fonte e tratamento.
- **Quantificação de Custo:** serviços/itens, quantidades, composições, custos unitários, encargos/BDI quando aplicáveis, data-base, fontes e memória analítica/sintética.
- Separar custo de reprodução e custo de reedição; depreciação e componentes devem ser aplicados conforme o modelo e a fonte técnica correspondente.
- Até a implementação e validação, manter `METHOD_ENGINE_NOT_IMPLEMENTED`; nunca redirecionar silenciosamente para método comparativo de valor.

## 4. Auditoria preliminar do código atual

Arquivo principal: `src/engine/valuationEngine.ts` (1.165 linhas). Testes: `src/__tests__/valuationEngine.test.ts`.

| Área observada | Situação no código atual | Diretriz de correção/auditoria |
|---|---|---|
| Fingerprint | FNV-1a de 32 bits sobre JSON.stringify | Canonicalizar snapshot e usar hash criptográfico SHA-256; versionar algoritmo |
| Determinismo | Resultado inclui `calculatedAt = new Date()` | Separar resultado puro do envelope de execução |
| Fatores | Valores ausentes podem virar 1,0 | Exigir fator explícito ou estado não aplicável fundamentado |
| Saneamento por fatores | Faixa fixa ±30% em torno da média; IQR/Chauvenet apenas complementares | Substituir por procedimento configurável, rastreável e validado contra fonte aplicável; exclusão individual revisável |
| Quantidade mínima | Regra genérica de 3 amostras no tratamento por fatores | Enquadrar quantidade conforme tipologia, tratamento e tabela normativa aplicável; não confundir mínimo operacional com grau |
| Faixa dos fatores | Aviso de produto do fator total fora de 0,50–2,00 | Verificar fator individual/conjunto e contexto exato; não transformar aviso em regra universal |
| Regressão | OLS por inversão de X'X; métricas parciais | Avaliar QR/SVD, VIF, diagnósticos completos, p-valores e estabilidade |
| Resíduos | Resíduo padronizado simplificado e corte fixo | Distinguir resíduo bruto, padronizado, studentizado e influência; não excluir automaticamente |
| Extrapolação | Comparação univariada com mínimos/máximos | Implementar critérios aplicáveis à edição normativa e ao modelo, inclusive limites específicos por variável |
| Graus de fundamentação | Rótulos “potencial” por heurísticas de n e R² | Calcular tabela item a item, somente com regras normativas verificadas; sem heurística de certificação |
| Precisão | Usa IC de 80% e limites 30/40/50 como referência | Preservar IC da tendência central, validar cálculo e tabela/edição oficial; separar de intervalo de predição |
| Evolutivo | Ross-Heidecke simplificado, idade/vida útil e tabela fixa A–H | Auditar tabela, residual, componentes, custo de reedição e fator comercialização com fontes |
| Involutivo | Residual estático e desconto único no fim do prazo | Construir fluxo de caixa periódico e premissas completas |
| Renda | NOI constante, capitalização e FCD simplificado | Modelar fluxos, crescimento, CAPEX, valor terminal, convenções e sensibilidade |
| Métodos de custo | Não implementados | Implementar dois motores dedicados |
| Memória | `formulaTrace` em texto e resultados agregados | Criar ledger estruturado de fórmulas, etapas, entradas, unidades, resultados e proveniência |
| Testes | Casos de referência parciais no mesmo módulo | Criar fixtures independentes, propriedades matemáticas, casos adversos e revisão profissional |

Esta é uma auditoria estática preliminar do código e dos testes consultados. Não é ainda uma certificação matemática de cada fórmula; cada item será confirmado com testes independentes e fontes técnicas.

## 5. Contrato canônico proposto

### Entrada
- `workId`, `propertyId`, organização e snapshot do imóvel;
- decisão metodológica confirmada e versão do catálogo;
- método, modelo, tratamento e versão do modelo;
- versão do motor e configuração;
- referências normativas/técnicas vinculadas e status de verificação;
- amostras originais e suas naturezas, fontes, datas, unidades e snapshots;
- variáveis do avaliando e da amostra;
- transformações, fatores, parâmetros e premissas explícitas;
- decisões humanas: inclusão/exclusão, justificativa e responsável;
- estado de validação de cada campo.

### Saída matemática
- estimativas, unidades e componentes;
- equações e etapas estruturadas;
- dados usados e não usados, com motivo;
- parâmetros e transformações;
- estatísticas, diagnósticos e intervalos aplicáveis;
- limitações, pressupostos e severidades;
- classificação técnica/normativa apenas quando autorizada por regra verificada;
- versão de motor/modelo/catálogo/regras;
- hash SHA-256 do snapshot canônico de entrada e saída.

### Envelope de execução
- ID da execução, empresa, trabalho, ator, horário, estado, logs e persistência;
- ligação à decisão metodológica e à versão da memória anterior;
- status: rascunho, calculado, pendente de revisão, revisado, invalidado ou supersedido.

## 6. Memória de cálculo estruturada

A memória deixa de depender de frases concatenadas. Cada etapa deve conter:
- `stepId`, ordem e nome;
- expressão/fórmula em representação legível e identificador da regra;
- referências de entrada e respectivos valores/unidades;
- operação e precisão interna;
- resultado e unidade;
- origem e justificativa dos parâmetros;
- avisos/erros e severidade;
- versão do motor e fingerprint da etapa.

O relatório poderá renderizar essa estrutura em tabelas, fórmulas, gráficos e narrativa. A memória preserva precisão interna; arredondamento ocorre apenas na apresentação segundo política versionada.

## 7. Referências técnicas e normativas a verificar

### Referências normativas principais
- ABNT NBR 14653-1 — Procedimentos gerais.
- ABNT NBR 14653-2 — Imóveis urbanos.
- ABNT NBR 14653-3 — Imóveis rurais e seus componentes.
- ABNT NBR 14653-4 — Empreendimentos, quando o objeto/escopo exigir.
- Outras partes da série e normas específicas somente quando o tipo de bem e finalidade demandarem.

**Regra de governança:** confirmar edição vigente, erratas, emendas, cancelamento/substituição e licença de uso no catálogo oficial da ABNT antes de converter cláusulas em regras. As edições estruturais atualmente registradas em referências públicas são 14653-1:2019, 14653-2:2011 e 14653-3:2019 Versão Corrigida 2:2022; essa indicação não substitui confirmação oficial atualizada.

### Referências complementares públicas
- Manual de Avaliação de Imóveis da Secretaria do Patrimônio da União (SPU), edição 2024: apoio técnico para procedimentos, custos, depreciação e exemplos; não substitui ABNT.
- Publicações técnicas do IBAPE e IBAPE-RS: apoio e discussão profissional, identificando edição, escopo e autoridade.
- Artigos e estudos acadêmicos: apoio metodológico e validação, não fonte normativa.
- Documentação técnica dos softwares SisDEA, CastleR, DataWarp e Avaliador Estatístico: benchmarking funcional, não validação de conformidade.
- RICS/IVS: referência internacional complementar de governança e transparência, não substitui a série ABNT no contexto brasileiro.

## 8. Benchmark funcional

| Referência | Capacidades publicamente descritas | Aprendizado para o LaudoImob |
|---|---|---|
| SisDEA | Importação CSV/Excel, configuração/transformação de variáveis, estatística descritiva, regressões e diagnóstico | Ferramentas robustas de modelagem e exploração da amostra |
| CastleR | Diagnósticos estatísticos, multicolinearidade, influência, extrapolação, intervalos e sensibilidade | Transparência analítica por variável e por modelo |
| DataWarp | Acervo de comparáveis separado de comparativo, involutivo, renda e benfeitorias | Fluxo modular conectado, sem misturar coleta com cálculo |
| Avaliador Estatístico | Amostras, regressão, evolutivo, vistoria rastreável e laudo | Continuidade entre coleta, cálculo e relatório |
| RICS — uso responsável de software | Explicitação de cálculos, premissas, comparação entre métodos e supervisão do avaliador | Software apoia o profissional; não substitui julgamento e competência |

Não replicar automaticamente algoritmos, tabelas, dados, interfaces ou afirmações comerciais de terceiros. O benchmarking orienta requisitos de produto, não regras matemáticas.

## 9. Plano de execução em ondas

| Onda | Entrega | Evidência de encerramento |
|---|---|---|
| 3.0 — Contratos e baseline | **Concluída:** contrato canônico; inventário dos consumidores centrais; API `saveDeterministicCalculation`; persistência Supabase de snapshot, referências, decisões e ledger; fingerprints SHA-256 de entrada/saída; imutabilidade integral da versão; smoke test transacional com rollback; compatibilidade de linhas legadas e CI verde. Não existe ainda workspace de cálculo operacional no fluxo atual; a chamada efetiva da API será conectada quando os motores forem integrados ao fluxo/UX nas ondas seguintes. | Contrato e persistência versionados; constraints/trigger validados; round-trip JSONB e imutabilidade testados; TypeScript, unit tests e build aprovados |
| 3.1 — Comparativo por fatores | **Primeira implementação isolada:** exige fatores explícitos, justificativa, fonte e aplicabilidade; bloqueia defaults silenciosos; preserva ledger e exclusões humanas sem descarte estatístico automático. Ainda falta integração com amostras reais, critérios normativos verificados e validação profissional. | Fixtures independentes, matriz de cenários, revisão normativa e E2E integrado |
| 3.2 — Inferência estatística | **Primeira implementação isolada:** OLS por QR Householder, bloqueio de posto deficiente, coeficientes/erros-padrão, R², R² ajustado, RMSE/MAE, resíduos, alavancagem, Cook, VIF, faixa observada e intervalo da média. Ainda falta diagnóstico completo de pressupostos, validação independente ampla, regra normativa e integração. | Fixtures independentes ampliadas, comparação com software estatístico, diagnóstico de pressupostos, revisão profissional e E2E |
| 3.3 — Evolutivo | Terreno, custos, componentes, depreciação e comercialização | Casos de referência com cada parcela auditável |
| 3.4 — Involutivo | Aproveitamento eficiente e fluxo de caixa por período | Fluxos reconciliados, cenários e sensibilidade |
| 3.5 — Renda | Capitalização direta e FCD com fluxo, taxas e valor terminal | Casos independentes e reconciliação de taxas/períodos |
| 3.6 — Custo | Comparação direta e quantificação de custo | Composições, fontes, unidades e memórias testadas |
| 3.7 — Persistência e memória | Complementar a fundação criada em 3.0: round-trip completo, histórico reproduzível, auditoria, RLS, isolamento e reconciliação com documentos | Testes transacionais, isolamento e reprodução de versão histórica |
| 3.8 — Integração e UX | Workspace de cálculo dentro do trabalho, gráficos, memória e revisão profissional | E2E dos métodos, fluxo real e dossiê/relatório coerentes |
| 3.9 — Gate final | Regras de bloqueio e reconciliação com Catálogo, Motor Documental e Quality Gate | CI, testes matemáticos independentes, E2E autenticado e aceite profissional |

As ondas podem ser reorganizadas após o baseline, mas não se deve pular a auditoria dos contratos ou a validação independente.

## 10. Critérios de aceite da Fase 3

A fase só será declarada concluída quando:
1. todos os métodos no escopo tiverem motor executável ou bloqueio formalmente justificado e aprovado; os dois métodos de custo não podem permanecer esquecidos;
2. cada fórmula e tabela tiver fonte técnica, versão e revisão;
3. nenhum parâmetro essencial assumir valor silencioso;
4. o resultado for reproduzível por snapshot, versão e hash;
5. a memória detalhar cada etapa e origem;
6. os testes independentes e casos adversos passarem;
7. os resultados forem reconciliados com referência matemática independente;
8. RLS, vínculo à decisão metodológica e imutabilidade forem testados no Supabase;
9. a interface permitir revisar entradas, premissas, fatores, exclusões e diagnósticos;
10. o laudo/dossiê refletir exatamente o cálculo persistido;
11. Quality Gate distinguir alertas informativos de bloqueios;
12. E2E autenticado for executado na reconciliação local/localhost final, sem declarar teste ou deploy que não tenha sido realizado.

## 11. Riscos e decisões técnicas que não podem ser escondidos

- **Normas ABNT:** o acesso público a excertos e manuais não autoriza declarar texto integral revisado nem vigência certificada. Regras normativas dependem de cópia licenciada/verificada e revisão técnica.
- **Amostra de mercado:** disponibilidade de anúncios não garante comparabilidade, independência ou confirmação de transação.
- **Estatística:** um bom R² não comprova modelo adequado; significância individual isolada não resolve pressupostos; outlier não é sinônimo de erro.
- **Fatores:** fator sem estudo, validade, abrangência e justificativa não pode ser aplicado como constante padrão.
- **Fluxos financeiros:** taxa e fluxo precisam compartilhar periodicidade, convenção e data-base.
- **Precisão:** intervalo de confiança da tendência central não é intervalo de predição individual.
- **Depreciação:** idade cronológica, idade efetiva, vida útil e conservação são variáveis distintas; tabelas exigem fonte.
- **Histórico:** nenhuma mudança de fórmula deve recalcular silenciosamente uma memória anterior.
- **Emissão:** alertas críticos devem impedir emissão, mas alertas informativos não podem ser convertidos automaticamente em falha sem regra explícita.

## 12. Fontes consultadas nesta preparação

### Normas e referências públicas
- ABNT NBR 14653-1:2019 — registro e trechos públicos: https://memoria-spu.gestao.gov.br/normas-e-documentos/abnt-nbr-14653-12019-avaliacao-de-bens/
- Relação de partes da série em órgão público (referência bibliográfica, não catálogo oficial de vigência): https://www.gov.br/antt/pt-br/assuntos/rodovias/normativos-de-rodovias/organismos-de-inspecao-acreditados-oias-normas
- Manual de Avaliação de Imóveis SPU 2024: https://www.gov.br/gestao/pt-br/assuntos/patrimonio-da-uniao/avaliacao-de-imoveis-da-uniao/manual-de-avaliacao-de-imoveis-2024-r3-final.pdf
- Revista Avalia SPU: https://www.gov.br/gestao/pt-br/assuntos/patrimonio-da-uniao/avaliacao-de-imoveis-da-uniao/revista-avalia-spu-3o-edicao.pdf
- IBAPE-RS, Revista Técnica 2024: https://ibape-rs.org.br/wp-content/uploads/2024/07/Revista-Tecnica-IBAPE-RS-2024.pdf

### Benchmark
- SisDEA: https://pellisistemas.com/sisdea-descricao-do-software-e-recursos/
- CastleR: https://www.castler.com.br/caract.aspx
- DataWarp: https://www.datawarp.com.br/tutorial
- Avaliador Estatístico: https://avaliadorestatistico.com.br/
- RICS — uso responsável de software de avaliação: https://ww3.rics.org/uk/en/journals/property-journal/using-valuation-software-responsibly.html

### Código e documentação interna examinados
- `docs/NUCLEO_TECNICO_DETERMINISTICO.md`
- `docs/nucleo-tecnico/README.md`
- `docs/nucleo-tecnico/02-catalogo-metodologico.md`
- `docs/nucleo-tecnico/03-motor-calculo.md`
- `docs/PESQUISA_MERCADO_E_CORRECOES.md`
- `src/engine/valuationEngine.ts`
- `src/__tests__/valuationEngine.test.ts`
- `src/catalog/methodologyCatalog.ts`
- `src/catalog/methodologyDecision.ts`
- documentos dos agentes de método comparativo, análise estatística, evolutivo e auditoria de cálculo;
- migrações Supabase de vínculo e bloqueio de cálculos pela decisão metodológica.

---

**Regra de encerramento:** a Fase 3 não será aceita por volume de código, quantidade de testes ou aparência de laudo. Será aceita quando cada modelo produzir resultados matematicamente validados, rastreáveis e revisáveis, sem esconder premissas nem declarar conformidade que não foi demonstrada.


## 13. Diário de execução inicial — ondas 3.0 a 3.2

**Commits iniciais em `main`:**
- `168caa78670437ad73c77f8ed9da572ab26db23f` — contrato canônico, canonicalização e SHA-256.
- `07855e308c0d5d9daf0338adc47cb72e58d254f4` — motor isolado de tratamento por fatores.
- `2e3eadc8e39dd44b96a3b97abf00206df84830b7` — motor isolado de regressão OLS por QR.
- `22d1c03775f9bd3aef6e1e79cfa62121361dd2ee` — testes da primeira entrega.
- `e8af20b9fbf0bb47aea384eb9aeeaf85cbe44638` — inclusão do intervalo de confiança no resultado estatístico.
- `eff15bc63d509488cb97164d84e3b54657037d0c` — ajuste da expectativa do fixture independente.
- `8e51d98e38606bcfc88a33b23d093ad76a742c51` — correção da transformação ortogonal acumulada no QR (a primeira execução CI detectou erro no estimador e o teste independente impediu a promoção de resultado incorreto).

### Limites explícitos desta entrega
- Os motores novos ainda não substituem `src/engine/valuationEngine.ts` e não estão ligados ao workspace nem à persistência `calculations`.
- O motor de fatores exige todos os fatores obrigatórios explicitamente informados. Isso é uma política conservadora de integridade, não uma afirmação de que todos os fatores sejam obrigatórios em toda avaliação; a aplicabilidade deverá ser parametrizada e validada por tipologia/modelo.
- O motor estatístico ainda não implementa testes formais completos de normalidade, heterocedasticidade, autocorrelação, intervalos de predição, influência studentizada, transformações funcionais ou classificação normativa.
- O intervalo t é uma aproximação Cornish-Fisher e não deve ser usado para certificação de precisão normativa.
- O hash SHA-256 foi implementado em código puro síncrono para compatibilidade do contrato atual; deve ser confrontado com vetores oficiais adicionais e implementação independente.
- **CI validada para o commit de código `8e51d98e38606bcfc88a33b23d093ad76a742c51`:** TypeScript aprovado; 43 arquivos de teste e 380 testes aprovados; build de produção aprovado. Run GitHub Actions `52623081745`. Isso valida compilação e fixtures da primeira entrega, não certifica aderência normativa nem encerra as ondas 3.0–3.2. Nenhuma destas ondas está declarada concluída.



## 14. Diário de execução — fechamento técnico parcial da onda 3.0

**Schema Supabase aplicado**
- Migração `20261229220828_deterministic_calculation_snapshot_persistence`.
- Migração `20261229221024_harden_deterministic_calculation_snapshot_constraints`.
- A tabela `public.calculations` agora comporta contrato/canonicalização/hash, motor e versão, modelo e versão, catálogo metodológico, data de referência, instante de execução, estado, fingerprints SHA-256, snapshot de entrada, referências, decisões humanas e etapas.
- As linhas históricas permanecem intactas: colunas novas aceitam `NULL` no legado e não foi fabricado snapshot retroativo.
- Constraint valida a coerência entre metadados e JSONB; trigger impede alterar snapshot, referências, decisões, etapas e fingerprints depois da gravação.

**Código**
- `src/lib/dataService.ts`: adicionada `saveDeterministicCalculation`, com validação de versão do catálogo/decisão confirmada, método, data de referência, referências únicas, etapas ordenadas e referências cruzadas; calcula SHA-256 canônico de entrada e do payload completo de saída (estimativas, intervalos, métricas, graus, resultados e etapas) e grava o pacote completo.
- `listCalculations` já lê `select('*')` e converte snake_case para camelCase, portanto passa a devolver os campos novos sem quebrar a leitura histórica.
- `saveCalculation` permanece como caminho legado para não falsificar proveniência nem quebrar registros anteriores. Novas integrações dos motores devem chamar `saveDeterministicCalculation`.
- `src/types/domain.ts`: `CalculationRecord` ampliado com os campos de proveniência persistida.

**Mapa confirmado dos consumidores e contratos**
- `src/engine/valuationEngine.ts`: motor legado; resultados têm `inputHash` FNV-1a, `calculatedAt`, `formulaTrace` e métricas por método. Não foi alterado nem declarado substituído.
- `src/engine/calculationCore.ts`: contrato do snapshot, referência de entrada, etapa de cálculo e envelope de execução.
- `src/types/domain.ts`: `CalculationRecord`, representação de domínio consumida pela persistência.
- `src/lib/dataService.ts`: `listCalculations` e `saveCalculation` são a fronteira atual de leitura/gravação; a nova API determinística foi adicionada ao lado do legado.
- `src/catalog/methodologyDecision.ts` e `src/domains/operacao/MethodologyWorkspace.tsx`: decisão profissional confirmada e vinculada ao trabalho/método; a nova persistência confere também a versão do catálogo.
- `src/App.tsx` e `src/domains/operacao/OperationFoundationView.tsx`: roteamento e workspace operacional; o workspace metodológico é visível, mas não se deve confundi-lo com um workspace de cálculo integrado.
- `supabase/migrations/20261227183000_require_current_calculation_snapshot_before_issue.sql` e gates subsequentes: emissão consulta a memória salva e compara amostras/fatores atuais com o snapshot existente em resultados. A nova estrutura não remove nem enfraquece esse gate.

**Teste transacional realizado:** fixture temporária passou pelo gate metodológico, INSERT de snapshot, validação de shape, leitura dos JSONB e bloqueio de UPDATE; rollback confirmado sem resíduos. O smoke test não substitui o round-trip pela API TypeScript nem a verificação criptográfica independente.

**Encerramento da onda 3.0:** fundação de contrato e persistência aprovada. O workspace operacional não é declarado integrado; seu desenvolvimento e ligação aos motores pertencem às ondas de integração/UX.
1. Conectar a API TypeScript ao workspace de cálculo quando esse consumidor operacional for implementado; recalcular fingerprints no fluxo de leitura nessa integração.
2. Provar round-trip de `CalculationSnapshot` e `CalculationStep[]` pela camada TypeScript/Supabase.
3. Fechar o inventário de todos os call sites operacionais de gravação e conectar o chamador efetivo à nova API sem migrar automaticamente resultados legados.
4. Validar a compatibilidade com o gate de emissão e com os cálculos já registrados.
5. CI do commit `ff7efb73701c5e7777ff67eec70ff17c5cfeabb5` foi disparada; resultado ainda pendente no momento desta atualização.

**Regra:** existência de colunas e função de persistência não equivale a integração de ponta a ponta. A onda 3.0 só fecha após evidência de gravação, leitura, integridade e consumo operacional.
