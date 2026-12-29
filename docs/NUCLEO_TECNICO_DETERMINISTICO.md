# Núcleo Técnico Determinístico do LaudoImob

Status: especificação de execução aprovada como base de implementação.
Escopo: biblioteca de conhecimento, catálogo metodológico, motor de cálculo, motor documental, Quality Gate e assistência por IA.
Princípio: conhecimento rastreável + regras explícitas + cálculo determinístico + revisão profissional.

## 1. Diagnóstico de partida (29/12/2026)

Inspeção do repositório `Tokenizaa/LaudoImob`, branch `main`, e do projeto Supabase `feokrnmcqfgumlhqdaov`.

- Código existente: `src/engine/valuationEngine.ts` (métodos comparativo por fatores, regressão, evolutivo, involutivo e capitalização de renda).
- Código existente: `src/engine/deterministicReportComposer.ts` (composição de seções e ledger de proveniência).
- Código existente: `src/server/knowledgeProcessor.ts`, `ragEngine.ts`, `knowledgeIndex.ts`, `knowledgeRetrieval.ts` e handlers de biblioteca.
- Código existente: templates nativos urbanos, rurais, perícias e vistorias; referências normativas em `src/data/normativeReferences.ts`.
- Banco: 17 documentos na biblioteca geral, 1.085 chunks; 17 documentos na biblioteca jurídica, 33 chunks.
- Banco: nenhum embedding persistido nos campos consultados dos chunks gerais ou jurídicos.
- Banco: 16 documentos gerais com status indexado e um modelo DOCX de laudo MG apenas baixado.
- Banco: 13 registros de templates, com os templates nativos replicados por organização.
- Banco: tabelas `calculations`, `report_versions` e `market_samples` sem registros na consulta de partida.

Este inventário descreve o estado observado, não certifica a qualidade técnica dos cálculos ou a vigência das normas.

## 2. Regras arquiteturais inegociáveis

1. A biblioteca de conhecimento é compartilhada e governada centralmente; organizações podem manter extensões e personalizações sem duplicar a base normativa.
2. Toda afirmação técnica derivada da biblioteca deve manter documento, versão, página/seção, trecho, URL/origem, data de consulta e classificação da fonte.
3. Norma vigente, manual institucional, artigo acadêmico, TCC, laudo de exemplo e modelo de formulário são classes distintas. Não têm o mesmo peso probatório.
4. O sistema deve registrar vigência, jurisdição, edição, autoridade emissora e estado de verificação. Documento sem esses dados não pode fundamentar regra normativa automática.
5. Nenhum cálculo depende de texto gerado pela IA. A entrada é um contrato tipado, validado e versionado; a saída é determinística, com fórmulas, parâmetros, unidades, arredondamentos, hash e versão do motor.
6. A IA pode resumir evidências, sugerir variáveis, recomendar método e explicar alertas. Não pode criar dados de mercado, alterar parâmetros silenciosamente, certificar grau normativo ou liberar laudo.
7. Dados de demonstração nunca podem integrar uma avaliação real.
8. Nenhum laudo pode ser emitido como concluído se houver bloqueio no Quality Gate.
9. A escolha do método deve ser contextual: finalidade, objetivo, tipologia, natureza do valor, disponibilidade e qualidade de dados, restrições e parte normativa aplicável.
10. Templates são estruturas versionadas de blocos. A seleção opcional de blocos nunca remove silenciosamente conteúdo obrigatório.

## 3. Fluxo integrado

Cliente → Projeto → Imóvel → Trabalho técnico.

Dentro do trabalho técnico:
1. Receber e validar dados, documentos, fotografias e evidências.
2. Pesquisar mercado e fontes técnicas/documentais.
3. Qualificar, deduplicar, classificar e revisar dados.
4. Selecionar método e modelo com justificativa registrada.
5. Executar cálculo determinístico e salvar memória imutável/versionada.
6. Montar dossiê e laudo por blocos vinculados às fontes e resultados.
7. Executar Quality Gate.
8. Submeter para revisão e aprovação do responsável técnico.
9. Emitir versão final e pacote de dossiê com hashes e manifesto.

## 4. Núcleo A — Biblioteca de conhecimento

### Classes de acervo
- Normas técnicas: edição, parte, publicação, vigência, situação e fonte oficial/licenciada.
- Regulamentos e legislação: jurisdição, ato, publicação, vigência, consolidação e alterações.
- Manuais e orientações institucionais.
- Publicações técnicas e científicas.
- Laudos e estudos de caso.
- Modelos e formulários.
- Documentos e evidências específicos do trabalho.

### Pipeline
Captura → validação do arquivo → hash → extração → páginas/seções/tabelas → classificação → revisão de metadados → fragmentação → embeddings → indexação lexical/vetorial → verificação → publicação no acervo.

### Metadados mínimos
Título, instituição/autor, classe documental, tema, método relacionado, tipologia, jurisdição, edição/versão, datas de publicação e vigência, estado de verificação, URL original, hash, licença/condições de uso, storage, páginas, idioma e relações com outros documentos.

### Recuperação
Busca híbrida lexical + vetorial + filtros de autoridade, vigência, jurisdição, tipologia e método. Reranking é auxiliar, nunca substitui filtros mandatórios. Cada resultado deve retornar evidência citável e localização no documento. Não recuperar conteúdo de demonstração em trabalhos reais.

### Ação de saneamento prioritária
Classificar os 34 documentos existentes, revisar status e metadados, indexar o DOCX de Minas Gerais, verificar conteúdo e cobertura dos 1.118 chunks e consolidar embeddings com modelo/versionamento explícitos. Não descartar nem substituir arquivos originais.

## 5. Núcleo B — Catálogo metodológico

Cada método/modelo deve declarar:
- Identificador e versão.
- Finalidades e tipos de valor compatíveis.
- Tipologias e segmentos aplicáveis.
- Dados mínimos e variáveis requeridas.
- Condições de aplicabilidade e critérios de suficiência.
- Restrições, hipóteses e situações de não aplicação.
- Tratamentos/modelos matemáticos disponíveis.
- Regras normativas vinculadas por edição e cláusula identificável.
- Evidências de referência que sustentam a regra.
- Justificativa exigida e responsável pela confirmação.

O catálogo não será um menu plano. O motor de recomendação recebe o contexto do imóvel/trabalho e retorna métodos candidatos, razões, requisitos atendidos, lacunas, riscos e referências. A decisão aplicada fica registrada com autor, data, justificativa e versão do catálogo.

## 6. Núcleo C — Motor de cálculo

### Métodos/modelos previstos
- Comparativo direto: tratamento por fatores e tratamento científico/inferência estatística, quando a amostra e as premissas sustentarem.
- Evolutivo: terreno + benfeitorias/custo depreciado + fator de comercialização, com componentes e hipóteses rastreáveis.
- Involutivo: cenário de aproveitamento eficiente, receitas, custos, prazos, riscos e desconto, com fluxos explícitos.
- Renda: capitalização direta e fluxo de caixa descontado, conforme dados e premissas.
- Custo: quantificação e composição de custos, quando aplicável.

### Contrato de execução
Entrada validada + versão do modelo + edição normativa referenciada + parâmetros explícitos + unidades.
Saída: estimativa, intervalos quando cabíveis, diagnósticos, memória algébrica, dados usados/excluídos, justificativas, alertas, hash de entrada, versão do motor, data/hora e hash de saída.

### Controles
- Separar ofertas, transações confirmadas e referências sem natureza comprovada.
- Não presumir fatores nem justificativas ausentes.
- Não transformar amostra insuficiente em estimativa.
- Não aplicar saneamento automático como exclusão definitiva sem trilha e revisão.
- Não certificar graus de fundamentação/precisão apenas por quantidade de amostras ou amplitude estatística; exigir todos os critérios aplicáveis.
- Testes de referência independentes, casos-limite, propriedades matemáticas e regressão.
- Resultados antigos permanecem reproduzíveis pela versão exata do motor.

O código atual é ponto de partida para auditoria, não prova de conformidade normativa. Fórmulas, tabelas, limites, pressupostos e enquadramentos devem ser confrontados com a edição vigente e referências técnicas verificáveis antes de serem habilitados para produção.

## 7. Núcleo D — Motor documental por blocos

Cada bloco tem ID estável, versão, categoria, título, finalidade, conteúdo/estrutura, variáveis, regras de inclusão, fonte de dados, referências normativas, obrigatoriedade, condição de aplicabilidade e validações.

Templates compõem blocos em ordem e condicionais por modalidade, tipologia, finalidade e método. O motor:
- Resolve apenas variáveis com origem identificada.
- Gera conteúdo factual deterministicamente quando possível.
- Usa IA apenas para rascunhos interpretativos claramente marcados e sujeitos a revisão.
- Preserva texto manual e histórico de alterações.
- Mantém ledger por seção com fontes, documentos, amostras, cálculos e hashes.
- Gera laudo e dossiê a partir do mesmo snapshot consistente.
- Bloqueia emissão se houver bloco obrigatório ausente ou não validado.

A referência SEPLAG/MG é um modelo estrutural adaptável, não regra universal. Seu DOCX deve ser extraído e revisado antes de ser declarado integralmente incorporado.

## 8. Núcleo E — Quality Gate

### Portões impeditivos
A. Entrada e evidências: vínculo correto cliente/projeto/imóvel/trabalho, campos obrigatórios, documentos íntegros, fontes identificadas, amostras sem duplicidade não resolvida e dados de demonstração excluídos.
B. Metodologia: compatibilidade com finalidade/tipologia, requisitos atendidos, justificativa registrada, norma/edição identificada e aprovação do responsável.
C. Matemática: execução válida, parâmetros e unidades coerentes, sem NaN/Infinity, memória completa, hash e testes de consistência.
D. Normativa: regras aplicáveis verificadas na edição correta; itens de fundamentação/precisão demonstrados sem inferência indevida.
E. Documento: todos os blocos obrigatórios aplicáveis presentes, coerência entre texto e cálculo, anexos existentes, referências e proveniência completas.
F. Emissão: revisão humana, identidade e responsabilidade técnica, snapshot congelado e hashes de integridade.

### Severidades
- BLOCKER: impede salvar como pronto ou emitir.
- ERROR: impede emissão até correção ou decisão formal prevista na regra.
- WARNING: permite continuidade apenas quando a regra permitir, com justificativa e registro.
- INFO: informativo.

A IA pode explicar um bloqueio e sugerir correção; não pode rebaixar sua severidade nem aprová-lo.

## 9. Papel da IA e dos agentes

Os agentes operam sobre o mesmo contexto persistido do trabalho, com permissões por ação e domínio. Podem:
- Pesquisar e recuperar fontes.
- Extrair e classificar informações, mantendo evidência e confiança.
- Recomendar métodos e apontar requisitos faltantes.
- Preparar análises e rascunhos com citações.
- Solicitar validação humana.
- Explicar falhas do Quality Gate.

Ações de cálculo, mudança de método, alteração de premissas, aprovação e emissão exigem contratos e permissões explícitos. A IA não grava fatos extraídos como confirmados sem revisão quando a natureza do dado exigir validação humana.

## 10. Sequência de implementação e critérios de aceite

### Fase 1 — Pesquisa e saneamento do conhecimento
- Auditar todos os documentos, versões, arquivos e fragmentos.
- Classificar fontes e hierarquia de autoridade.
- Indexar documentos pendentes, inclusive modelo SEPLAG/MG.
- Corrigir metadados e embeddings; testar busca com perguntas de referência e citações.
Aceite: toda evidência recuperada aponta para documento e localização; fontes inadequadas são filtradas; cobertura e lacunas são mensuráveis.

### Fase 2 — Catálogo metodológico
- Construir matriz método × finalidade × tipologia × tipo de valor × dados mínimos × restrições.
- Vincular critérios a referências verificadas.
- Implementar recomendação explicável e confirmação profissional.
Aceite: casos de teste recomendam, recusam ou pedem dados adicionais com justificativa e referências.

### Fase 3 — Motor de cálculo
- Auditar fórmulas existentes e confrontá-las com fontes vigentes.
- Separar cada modelo em contratos tipados, validações e memória.
- Corrigir cálculos e criar testes independentes.
Aceite: resultados reproduzíveis, entradas inválidas bloqueadas e nenhuma classificação normativa automática sem matriz completa.

### Fase 4 — Motor documental
- Consolidar catálogo de blocos e templates globais versionados.
- Adaptar modelo urbano MG e estrutura rural sem duplicação por organização.
- Compor laudo/dossiê com snapshots e ledger de proveniência.
Aceite: cada afirmação automatizada é rastreável; conteúdo obrigatório não pode desaparecer; versões são reproduzíveis.

### Fase 5 — Quality Gate e integração
- Implementar portões, severidades e trilha de auditoria.
- Integrar IA/agentes como assistentes com limites de permissão.
- Executar cenários ponta a ponta com dados sintéticos identificados e, depois, casos reais revisados.
Aceite: nenhum cenário com bloqueio consegue emitir laudo como final; o fluxo completo produz dossiê e laudo consistentes.

## 11. Regra de governança

Não realizar migrações destrutivas, apagar documentos, substituir templates existentes ou mudar a estrutura operacional sem inventário, plano de migração, preservação de histórico e testes de compatibilidade. A implementação deve reutilizar os componentes comprovadamente úteis e eliminar duplicações por consolidação controlada, não por exclusão cega.


## 12. Documentação modular de referência

A especificação foi desdobrada em documentos permanentes, um por módulo, para facilitar consulta, auditoria e evolução sem perder a arquitetura integrada:

- [Índice e arquitetura geral](nucleo-tecnico/README.md)
- [Módulo 1 — Biblioteca de Conhecimento](nucleo-tecnico/01-biblioteca-conhecimento.md)
- [Módulo 2 — Catálogo Metodológico](nucleo-tecnico/02-catalogo-metodologico.md)
- [Módulo 3 — Motor de Cálculo](nucleo-tecnico/03-motor-calculo.md)
- [Módulo 4 — Motor Documental](nucleo-tecnico/04-motor-documental.md)
- [Módulo 5 — Quality Gate](nucleo-tecnico/05-quality-gate.md)

O índice define limites, contratos comuns, papel transversal da IA, dependências, fases e critérios de encerramento. Cada documento de módulo descreve missão, entradas, responsabilidades, limites, contratos, testes e critérios de aceite. Em caso de divergência, registrar a decisão e atualizar os documentos relacionados; não manter regras contraditórias.


## 13. Módulo 6 — Pesquisa de Mercado e Evidências

A arquitetura passa a conter seis módulos técnicos. O novo **Módulo 6 — Pesquisa de Mercado e Evidências** é uma responsabilidade permanente e completa do produto, distinta da pesquisa de conhecimento/RAG da Biblioteca.

Sua missão é descobrir fontes, coletar dados imobiliários e territoriais, preservar evidências, normalizar, deduplicar, validar, permitir revisão profissional e disponibilizar amostras aprovadas aos motores. A especificação e o plano integral estão em [Módulo 6 — Pesquisa de Mercado e Evidências](nucleo-tecnico/06-pesquisa-mercado-evidencias.md).

### Entrega antecipada na Fase 3

A entrega transversal **3.P** será executada antes da validação integrada final da 3.1, sem interromper as correções já em andamento. Ela cobre apenas o caminho mínimo: fonte permitida → coleta → evidência → candidato Supabase → normalização/validação → revisão humana → amostra aprovada → motor → snapshot reproduzível.

A 3.P não substitui as fases 6.0–6.10, não representa conclusão do Módulo 6 e não promete cobertura nacional imediata. O plano da Fase 3 foi atualizado em [Plano Mestre de Execução do Motor](nucleo-tecnico/03-PLANO-EXECUCAO-MOTOR-CALCULO.md).

### Governança

- Reutilizar e auditar `property_research_candidates` e `market_samples` antes de qualquer nova tabela.
- Supabase é a persistência oficial do projeto; não reintroduzir Firestore/Firebase a partir de documentação histórica.
- Nenhum candidato é amostra aprovada sem revisão profissional auditada.
- Preservar natureza, fonte, data, URL, evidência e histórico; não inventar campos ausentes.
- Respeitar termos, licenças, LGPD e limites de acesso das fontes.
