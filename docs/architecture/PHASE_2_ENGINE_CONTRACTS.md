# Fase 2 — Contratos dos motores técnicos legados

**Data:** 27/12/2026  
**Branch:** `main`  
**Referência:** `src/engine/` e testes existentes  
**Finalidade:** preservar os contratos observáveis para a substituição coordenada na Fase 3. Este documento não autoriza reutilização automática dos motores.

## 1. Regras comuns

- Cálculos e geração documental são determinísticos e não dependem de texto gerado por IA.
- Entradas inválidas devem produzir bloqueios/avisos explícitos; não preencher premissas ausentes com valores fictícios.
- Os cálculos guardam fingerprint/hash das entradas e data de cálculo.
- Dados de demonstração não podem ser confundidos com dados reais nem usados para emitir laudo real.
- Estimativas, intervalos e enquadramentos são resultados auxiliares. Não certificam automaticamente conformidade com a ABNT; a responsabilidade final permanece com o profissional habilitado.
- Resultados devem preservar avisos, premissas, proveniência e trilha de fórmulas.

## 2. Motor de avaliação — `valuationEngine.ts`

### 2.1. Tratamento por fatores

Entrada: amostras de mercado e área técnica do imóvel avaliando.

Regras e fórmulas observadas:
1. Amostra ativa precisa não estar excluída e ter preço total e área positivos.
2. Preço unitário observado: `PU_i = Preço_i / Área_i`.
3. Fator total: `F_total = F_oferta × F_localização × F_conservação × F_área`.
4. Preço unitário homogeneizado: `PU_hom,i = PU_i × F_total`.
5. Transações realizadas recebem fator de oferta 1,00. Ofertas usam fator positivo informado; a incorporação exige justificativa técnica.
6. O motor exige pelo menos três amostras válidas e área técnica positiva.
7. Saneamento principal: faixa fixa de ±30% sobre a média inicial dos preços homogeneizados. IQR e Chauvenet são diagnósticos complementares; a trilha registra sinalizações.
8. Se restarem menos de três amostras após o saneamento, não produz estimativa central.
9. Com amostra suficiente, calcula média, desvio-padrão amostral, erro-padrão da média, erro de predição, intervalo t de 80%, intervalo de predição de 80% e arbitramento auxiliar de ±15%.
10. Coeficiente de variação elevado gera aviso. Enquadramento Grau I/II/III é apenas potencial/indicativo e nunca certificação automática.

O resultado expõe contagem de ofertas/transações/demonstrações, amostras homogeneizadas, itens excluídos, diagnósticos, avisos, grau indicativo, precisão, intervalo de confiança, intervalo de predição, hash de entrada e trilha de fórmulas.

### 2.2. Regressão linear múltipla (OLS)

- Variável dependente: preço unitário da amostra, ajustado pelo fator de oferta; transações usam fator 1,00.
- Variáveis independentes possíveis: área, índice de localização e idade aparente.
- Uma variável só entra se houver dados completos e variação entre as amostras; localização/idade parcialmente preenchidas geram aviso, não pressuposto implícito.
- Área do avaliando é obrigatória; localização/idade do avaliando também são obrigatórias quando as respectivas variáveis entram no modelo.
- Exige `n ≥ p + 2`, em que `p` é o número de parâmetros incluindo intercepto. Matriz singular por multicolinearidade rejeita o modelo.
- Estima `β = (XᵀX)⁻¹XᵀY`, resíduos, R², R² ajustado, estatística F, erros-padrão e significância dos coeficientes a 90%.
- Resíduos padronizados acima de |2|, R² abaixo de 0,70 e amostra abaixo da referência de robustez `3 × (k+1)` geram avisos.
- Verifica extrapolação do avaliando fora dos limites amostrais para todas as variáveis independentes usadas.
- Diferencia intervalo de confiança da resposta média (`s × √h₀`) e intervalo de predição individual (`s × √(1+h₀)`); o intervalo de predição deve ser mais amplo.

### 2.3. Método evolutivo (Ross-Heidecke)

Premissas obrigatórias: valor do terreno, área construída, custo unitário de construção, idade aparente, vida útil, código Heidecke válido e fator de comercialização positivo.

Fórmulas:
- `x = idade aparente / vida útil`, limitado a [0,1].
- `r_Ross = 0,5 × (x + x²)`.
- `D = r_Ross + (1 - r_Ross) × c_Heidecke`, limitado a [0,0,95].
- `CRN = área construída × custo unitário`.
- `V_benfeitoria_depreciada = CRN × (1-D)`.
- `V_total = (V_terreno + V_benfeitoria_depreciada) × fator_comercialização`.

Fator de comercialização fora de 0,70–1,35 e idade acima da vida útil geram avisos.

### 2.4. Método involutivo

Premissas obrigatórias: VGV, área do terreno, área construída, custo de construção/m², BDI, tributos/comercialização, margem, prazo inteiro em meses e taxa mensal de desconto dentro dos limites.

Fórmulas:
- `Custo direto = área construída × custo de construção/m²`.
- `BDI = custo direto × BDI%`.
- `Tributos/comercialização = VGV × percentual`.
- `Margem do incorporador = VGV × percentual`.
- `Residual nominal = VGV - custos - BDI - tributos/comercialização - margem`.
- `Residual presente = residual nominal / (1 + taxa mensal)^prazo`.
- Valor unitário residual = residual presente / área do terreno.

Residual nominal nulo/negativo gera aviso de inviabilidade sob as premissas informadas.

### 2.5. Capitalização da renda e fluxo de caixa descontado

Premissas obrigatórias: aluguel bruto mensal, vacância, despesas operacionais, taxa mensal de capitalização, prazo de projeção, taxa mensal de desconto e valor residual.

Fórmulas:
- `Receita efetiva mensal = aluguel bruto × (1 - vacância)`.
- `NOI mensal = receita efetiva × (1 - despesas operacionais)`.
- `NOI anual = NOI mensal × 12`.
- Taxa anual equivalente é calculada por capitalização composta da taxa mensal.
- Capitalização direta: `NOI mensal / taxa mensal de capitalização`.
- FCD: soma dos NOIs mensais descontados mais valor residual descontado ao fim da projeção.
- O resultado também fornece curva de sensibilidade de taxas.

### 2.6. Contratos de saída e testes

Todos os métodos devem preservar:
- Método e nome do modelo.
- Valor total e unitário quando aplicável.
- Premissas, fórmulas e trilha de cálculo.
- Avisos e razões para bloqueio.
- Hash de entrada e instante do cálculo.

Teste de referência: `src/__tests__/valuationEngine.test.ts` — cobre amostra mínima, Student-t, limites de precisão, homogeneização, saneamento, fatores de oferta, regressão independente, extrapolação, graus de liberdade e os três métodos alternativos.

## 3. Pesquisa de mercado — `marketResearchEngine.ts`

### 3.1. Critérios derivados do imóvel

- Área de referência prioriza área privativa, depois útil, construída e terreno.
- Faixa inicial de área: aproximadamente 75% a 125% da área de referência.
- Raio inicial: 2 km para urbano e 25 km para rural.
- Janela padrão: 12 meses; mínimo configurado de seis amostras.
- Estado é normalizado para UF maiúscula.
- Raio e quantidade de amostras têm limites defensivos.
- Atributos ausentes são retornados como pendências, não inventados.

### 3.2. Normalização e comparabilidade

- Aceita somente URLs HTTP/HTTPS; remove parâmetros de rastreamento conhecidos.
- Preço e área precisam ser positivos para anúncio/transação individual.
- Referências agregadas/cadastrais são classificadas separadamente e não viram amostras individuais.
- Calcula preço unitário e distância geográfica Haversine quando coordenadas estão disponíveis.
- Tipologia/categoria incompatível é marcada para descarte.
- Score de comparabilidade (0–100) considera compatibilidade, diferença de área, distância/bairro/cidade, dormitórios, vagas e recência.
- Candidato incompleto, incompatível ou pendente mantém status e motivos de validação explícitos.

### 3.3. Deduplicação

Ordem de identificação:
1. Mesmo provedor + identificador externo.
2. Mesma URL canônica.
3. Atributos compostos com município, bairro ou endereço, tipo, dormitórios compatíveis, área com tolerância de ±3% e preço com tolerância de ±2%.

Preços semelhantes isoladamente não são motivo para descartar imóveis diferentes.

### 3.4. Relaxamento controlado

Quando autorizado:
- Primeiro amplia raio (urbano até pelo menos 5 km; rural até pelo menos 50 km).
- Segundo amplia raio (urbano até pelo menos 10 km; rural até pelo menos 80 km), faixa de área para ±40% e janela temporal para 24 meses.
- Não deve mudar a categoria/tipologia para conseguir artificialmente mais resultados.

### 3.5. Incorporação de amostras

- Referências de catálogo, estatísticas agregadas, cadastros imobiliários e outras referências não podem ser incorporadas como amostra individual.
- Candidato precisa ter preço e área positivos.
- Oferta exige fator de oferta positivo e justificativa técnica explícita.
- Transação concluída não pode receber fator de oferta diferente de 1,00.
- Preserva origem, URL, datas, snapshot, hash SHA-256, imagens, coordenadas, dados de tipologia e limitações.

Teste de referência: `src/__tests__/marketResearch.test.ts` — cobre critérios, área, compatibilidade, URLs, validação, deduplicação, relaxamento, justificativa de oferta, proveniência e separação de referências não individuais.

## 4. Inteligência do dossiê — `dossierIntelligence.ts`

Responsabilidades:
- Campos físicos adaptativos por categoria/tipologia.
- Plano progressivo de raio de pesquisa.
- Verificação de suficiência de localização.
- Fingerprint para detectar mudanças relevantes no imóvel e invalidar pesquisa desatualizada.
- Formatação estruturada de endereço.
- Completude informacional de 12 seções.
- Validação objetiva de prontidão para emissão.

As 12 seções de completude são: identificação, localização, características físicas, documentação, fotografias/evidências, pesquisa de mercado, amostras comparativas, tratamento estatístico, avaliação, metodologia, conclusões e laudo/documentos emitidos.

O percentual mede completude informacional; não representa aprovação técnica ou conformidade normativa automática.

### Bloqueios de emissão observados

- Imóvel demonstrativo não pode emitir laudo real.
- Contratante, objetivo, finalidade, data de referência, responsável, registro profissional e ART/RRT devem estar identificados.
- Seções obrigatórias do modelo precisam conter conteúdo técnico, não apenas texto de orientação.
- Trabalho não avaliativo exige imóvel, constatação e evidência fotográfica.
- Avaliação exige método, imóvel, município/UF, área, amostras válidas com origem verificável, cálculo salvo e amostras não demonstrativas.
- Comparativo direto exige ao menos três comparáveis independentes.
- Oferta ativa exige justificativa para fator de oferta; transação não pode ter fator diferente de 1,00.
- A memória mais recente deve corresponder ao método, ter valor numérico válido e não conter alertas pendentes.

Teste de referência: `src/__tests__/progressiveDossier.test.ts`.

## 5. Composição determinística do laudo — `deterministicReportComposer.ts`

- Constrói seções factuais a partir de dados persistidos do trabalho, imóvel, cliente, documentos, evidências, pesquisas, amostras e cálculos.
- Preserva seções redigidas manualmente pelo profissional.
- Constrói ledger de proveniência por seção para identificar os registros que fundamentam o conteúdo.
- Não deve inventar fatos ou transformar orientações de modelo em conclusões técnicas.

Teste de referência: `src/__tests__/deterministicReportComposer.test.ts`.

## 6. PDF do laudo — `reportPdfEngine.ts`

Entrada: organização, trabalho, laudo, cliente, imóvel, amostras, cálculos, constatações, fotografias e documentos.

Contratos observados:
- PDF A4 com identificação da organização, contratante, imóvel, modelo e versão, referência normativa, responsável e ART/RRT.
- Metadados do PDF usam a data de referência do trabalho e identificador de arquivo estável derivado de laudo/versão/trabalho/data.
- Amostras demonstrativas são filtradas antes de compor o relatório.
- Seções do laudo são renderizadas em ordem estruturada.
- O documento não reproduz integralmente textos protegidos das normas ABNT e explicita a responsabilidade do signatário.

## 7. Exportação do dossiê — `dossierExportEngine.ts`

### 7.1. ZIP

- Organiza documentos por categoria em pastas temáticas.
- Gera índice do dossiê.
- Inclui documentos originais e evidências somente quando há binário recuperável.
- Recalcula SHA-256 e compara com o hash registrado; divergência impede empacotamento do arquivo.
- Inclui extrações documentais vinculadas ao hash do original, JSON estruturado e texto extraído quando disponível.
- Inclui candidatos capturados, amostras incorporadas, snapshots de fonte e URLs de imagens.
- Registros sem binário são identificados como ignorados; falhas de recuperação aparecem no manifesto, não são ocultadas.

### 7.2. PDF consolidado

Tipos: dossiê completo, ficha cadastral, relatório fotográfico, resumo executivo e anexos técnicos.
- Apresenta identificação do imóvel, trabalhos vinculados, pesquisa/amostras, inventário documental e evidências conforme o tipo de saída.
- Declara que o PDF consolidado não substitui arquivos originais em seus formatos nativos.
- Marca o conjunto como demonstrativo se qualquer elemento relevante estiver marcado como demo.
- A geração do PDF para o mesmo snapshot e data de referência deve ser determinística.

Teste de referência: `src/__tests__/dossierAndExports.test.ts`.

## 8. Decisão de migração

Estes contratos e testes constituem a referência funcional observável para a nova arquitetura. Na Fase 3:
1. Reimplementar por domínio e contratos explícitos.
2. Reproduzir os resultados esperados dos fixtures de referência.
3. Criar novos testes independentes para cada regra.
4. Comparar os resultados da nova implementação com os casos de referência.
5. Só então remover os motores antigos e seus testes específicos.

Não copiar módulos inteiros, não criar wrappers de compatibilidade e não tratar o comportamento atual como correto apenas por existir. Cada fórmula e regra precisa ser revisada tecnicamente antes de ser adotada como regra definitiva.
