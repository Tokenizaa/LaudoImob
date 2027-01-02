# Núcleo Técnico do LaudoImob

> Documento de referência permanente para arquitetura, implementação, auditoria e evolução dos seis módulos técnicos do produto.

- **Status:** Módulo 1 — arquitetura e implementação documentalmente concluídas e aceitas pelo ADR-0006; ativação vetorial em produção (deploy, worker, backfill e consultas semânticas) registrada como gate operacional pendente, sem reabrir a fase; Módulo 2 em revisão de conformidade, aceite pendente; fontes normativas primárias e critérios aprovados ainda não cadastrados no Supabase; Módulo 3 — implementação preexistente, com avanço e aceite suspensos até a conclusão do Módulo 2: 3.0 concluída e 3.1 parcialmente implementada (motor comparativo 2.1.0, estudos de fatores versionados, faixa de semelhança documentada, Chauvenet v1.0.0 opcional com hipótese de normalidade explícita, estatística/valor crítico iterativos e decisões profissionais no snapshot); ainda aguarda confirmação da fonte ABNT primária/licenciada, CI da revisão atual, dados reais e execução autenticada ponta a ponta; 3.2 e ondas seguintes permanecem abertas; Módulos 4–5 aguardam execução.
- **Repositório:** `Tokenizaa/LaudoImob`
- **Escopo:** seis módulos integrados, com IA como camada transversal de assistência.
- **Documento-mãe complementar:** [Núcleo Técnico Determinístico](../NUCLEO_TECNICO_DETERMINISTICO.md)

## Objetivo

Construir um núcleo técnico capaz de transformar a biblioteca completa do LaudoImob em conhecimento recuperável e verificável, aplicar critérios metodológicos explícitos, executar cálculos reproduzíveis, produzir laudos/dossiês rastreáveis e impedir emissões tecnicamente inconsistentes.

Não são cinco produtos ou áreas isoladas. São seis responsabilidades conectadas por contratos de dados e evidências:

1. [Biblioteca de Conhecimento](01-biblioteca-conhecimento.md)
2. [Catálogo Metodológico](02-catalogo-metodologico.md) — [plano fechado de execução 2.1–2.8](02-PLANO-EXECUCAO-CATALOGO.md)
3. [Motor de Cálculo](03-motor-calculo.md) — [plano mestre de execução 3.0–3.9](03-PLANO-EXECUCAO-MOTOR-CALCULO.md)
4. [Motor Documental](04-motor-documental.md)
5. [Quality Gate](05-quality-gate.md)
6. [Pesquisa de Mercado e Evidências](06-pesquisa-mercado-evidencias.md) — módulo completo, com entrega antecipada 3.P para validação do motor.

## Visão de arquitetura

```text
                       CAMADA TRANSVERSAL DE IA
       interpretação | recomendação | explicação | agentes
                                  |
                                  v
[6. Pesquisa de Mercado e Evidências] ---> candidatos e amostras rastreáveis
                                  |
                                  v
[1. Biblioteca] ---> [2. Catálogo Metodológico]
       |                       |
       | evidências             | método/modelo aprovado
       v                       v
[3. Motor de Cálculo] ---> resultados + memória de cálculo
                                  |
                                  v
                         [4. Motor Documental]
                         blocos + templates + dossiê
                                  |
                                  v
                           [5. Quality Gate]
                                  |
                       aprovado / bloqueado
                                  |
                                  v
                     revisão e emissão profissional
```

A biblioteca também alimenta diretamente o motor documental e o Quality Gate: referências, cláusulas, fontes e evidências devem ser verificáveis em todas as etapas.

## Limites entre os módulos

| Módulo | É responsável por | Não deve fazer |
|---|---|---|
| Biblioteca | preservar, classificar, indexar e recuperar fontes | decidir sozinha o método ou inventar conclusões |
| Catálogo | formalizar critérios de aplicabilidade e requisitos | executar fórmulas ou tratar recomendação da IA como aprovação |
| Cálculo | validar entradas e executar modelos matemáticos | buscar/inventar dados ou redigir laudo |
| Documental | compor blocos e versões a partir de dados/evidências | criar fatos sem origem ou liberar emissão |
| Quality Gate | verificar regras e bloquear inconsistências | corrigir silenciosamente dados ou aceitar justificativa gerada pela IA como validação |
| Pesquisa | descobrir fontes, coletar, preservar, normalizar, deduplicar e qualificar evidências de mercado | certificar transações sem prova, aprovar amostras sozinha ou substituir a revisão profissional |

## Fluxo operacional no domínio do produto

A estrutura administrativa continua sendo **Cliente → Projeto → Imóvel → Trabalho técnico**. Os cinco módulos atuam dentro do trabalho técnico, com acesso ao mesmo contexto persistido. Não criar cadastros paralelos por módulo nem bases isoladas por agente.

1. Receber dados do cliente, projeto, imóvel e escopo.
2. Reunir documentos, fotos e evidências.
3. Executar pesquisa de mercado pelo Módulo 6 e recuperar fontes técnicas pela Biblioteca.
4. Qualificar, deduplicar e revisar candidatos; somente amostras aprovadas alimentam o cálculo.
5. Recomendar método e modelo com justificativa.
6. Responsável técnico confirma a decisão.
7. Motor executa cálculo e registra memória.
8. Motor documental compõe laudo e dossiê.
9. Quality Gate valida o conjunto.
10. Responsável revisa e aprova a emissão.

## Contratos comuns

Todos os módulos devem respeitar:

- **Identidade:** cliente, projeto, imóvel e trabalho técnico associados.
- **Versionamento:** versão do módulo, regra, catálogo, modelo, template e documento.
- **Proveniência:** origem de todo dado/evidência usada.
- **Reprodutibilidade:** entradas, parâmetros, saídas e hashes preservados.
- **Auditoria:** ator, ação, data, justificativa e resultado.
- **Separação de estados:** rascunho, pendente de revisão, validado, bloqueado e emitido.
- **Isolamento:** dados de empresas/trabalhos não se misturam; biblioteca técnica global pode ser compartilhada conforme permissões.
- **Demonstração:** dados fictícios são identificados e nunca contaminam trabalhos reais.

## Papel transversal da IA

A IA pode pesquisar, interpretar documentos, resumir evidências, sugerir classificação, apontar lacunas, recomendar métodos, explicar resultados e produzir rascunhos. Deve sempre indicar as fontes e o estado de confiança.

A IA não pode:
- criar amostras, transações, documentos ou características inexistentes;
- substituir a fonte original por um resumo;
- alterar parâmetros de cálculo sem confirmação e registro;
- certificar conformidade normativa por conta própria;
- aprovar Quality Gate, assinar ou emitir laudo;
- transformar informação extraída em fato confirmado quando exigir revisão.

A execução matemática, as regras de bloqueio, a composição estrutural e as validações são determinísticas.

## Plano de implementação

| Fase | Entrega | Critério de encerramento |
|---|---|---|
| 1 | saneamento e validação da biblioteca | fontes classificadas, indexação íntegra e recuperação citável testada |
| 2 | catálogo metodológico | matriz de aplicabilidade testada e decisões explicáveis |
| 3 | motor de cálculo | fórmulas auditadas, memória reproduzível e testes independentes |
| 4 | motor documental | blocos/templates versionados e dossiê rastreável |
| 5 | Quality Gate e integração | bloqueios efetivos e fluxo ponta a ponta validado |
| 6 | Pesquisa de Mercado e Evidências | fontes catalogadas, coletores permitidos, evidências preservadas, candidatos validados e integração Supabase/cálculo comprovada |

Cada fase deve terminar com evidências de execução, testes, limitações conhecidas e decisão formal de aceite. Não marcar uma fase como concluída apenas porque o código foi escrito.

## Como evoluir esta documentação

- Alterações de arquitetura: atualizar este índice e o documento do módulo afetado.
- Nova regra normativa: registrar fonte, edição, cláusula, vigência e revisão técnica.
- Novo modelo matemático: registrar contrato, hipóteses, unidades, fórmulas, limites, casos de teste e versão.
- Novo bloco/template: registrar variáveis, origem, obrigatoriedade, condições e testes.
- Nova regra de bloqueio: registrar severidade, justificativa, cenário de teste e comportamento esperado.
- Mudança incompatível: criar plano de migração, preservar versões históricas e registrar decisão arquitetural.
- Não apagar histórico, documentos-fonte ou resultados emitidos.

## Estado atual

**Módulo 1 — Biblioteca de Conhecimento:** arquitetura, implementação de código/schema, política de licença, recuperação híbrida, testes e documentação estão concluídos e aceitos pelo ADR-0006. A ativação vetorial em produção permanece como gate operacional externo: a publicação do código aprovado depende da liberação de builds na Vercel; depois disso, executar worker, backfill dos 14.292 fragmentos elegíveis e buscas semânticas reais técnica e jurídica. Os 1.295 fragmentos em revisão e seis duplicados permanecem fora da fila. Esse gate não reabre o módulo nem autoriza redesenho da arquitetura. O Módulo 2 (Catálogo Metodológico) possui seis métodos, matriz determinística, persistência versionada, decisão profissional, integração com o cálculo e CI aprovada. A decisão profissional registra a ressalva quando não há fonte primária ABNT verificada; isso não declara conformidade normativa. O E2E autenticado permanece reservado à reconciliação local/localhost final. A Fase 3 está em execução: 3.0 concluída e 3.1 parcialmente implementada. A entrega transversal 3.P do Módulo 6 está parcialmente implementada: adaptador Chaves na Mão, snapshots, histórico append-only e controles Supabase; ainda sem coleta autenticada persistida, revisão profissional e prova integrada. A validação integrada final do comparativo permanece bloqueada até essas evidências. Consulte `03-PLANO-EXECUCAO-MOTOR-CALCULO.md` e `06-pesquisa-mercado-evidencias.md`.


---

## Atualização de estado e governança — 2027-01-01 22:55 (America/Sao_Paulo)

O status resumido no início e na seção anterior é histórico e não deve ser usado isoladamente para determinar o estado atual da pesquisa. A auditoria de 01/01/2027 identificou novos commits na `main` entre aproximadamente 22h52 e 22h55 locais: persistência server-side, remoção da persistência autoritativa no browser, RPC transacional para incorporação, bloqueio de cálculo sem proveniência aprovada e recuperação de execuções após cold starts.

A implementação está presente no código da `main`, mas migration aplicada, CI para o SHA atual, deploy correspondente e E2E autenticado ainda precisam de verificação específica. Portanto a Etapa 1 da integração de pesquisa continua em execução e o Módulo 6 não está homologado.

A quantidade de comparáveis não é limitada a 3–10 nem tem default universal 5. A meta é definida pelo operador; a pesquisa continua até atingi-la ou registrar esgotamento das fontes permitidas. Ver [ADR-0004](../adr/ADR-0004-meta-de-pesquisa-definida-pelo-operador.md) e o [aditivo ao plano de fechamento](../PLANO_FECHAMENTO_INTEGRACAO_PESQUISA_2027-01-01.md).

A partir deste marco, [Governança](../GOVERNANCA.md), [Estado atual auditado](../ESTADO_ATUAL_2027-01-01.md) e [Registro de ADRs](../adr/README.md) são as referências obrigatórias para mudanças. Este documento continua sendo a especificação do núcleo e dos limites dos seis módulos; não substitui o registro operacional de estado.


---

## Atualização da Biblioteca de Conhecimento — 2027-01-02

A arquitetura semântica foi reconciliada para Supabase PGVector no projeto oficial `feokrnmcqfgumlhqdaov`. A extensão `vector` (0.8.2), colunas `embedding_vector vector(384)`, índices HNSW e RPCs técnicas/jurídicas foram instalados. A revisão final também corrigiu a persistência das colunas tipadas nos dois stores e tornou a elegibilidade de licença explícita: documentos sem domínio público/licença permissiva comprovada permanecem em `revisao_licenca` e não são enviados à NVIDIA. O backfill e a homologação operacional continuam pendentes: em 02/01/2027, os 15.593 fragmentos ainda tinham zero embeddings; 14.299 estavam elegíveis para processamento, 1.288 permaneciam em revisão de licença e 6 pertenciam a documentos duplicados. O cron executa a cada minuto, mas a rota de produção ainda retorna `API_ROUTE_NOT_FOUND` por falha no bootstrap do deployment anterior. O CI do SHA `e2770bdf` estava verde, porém a Vercel bloqueou o deploy por limite de builds. Portanto, a Fase 1 não deve ser declarada homologada até publicação, backfill e consultas semânticas reais.
