# Fase 3 — Plano Mestre de Execução do Motor de Cálculo

**Status de execução em 02/01/2027:** motor legado removido fisicamente; comparativo, OLS auxiliar, evolutivo, involutivo, renda e custo encaminhados exclusivamente pelos serviços determinísticos novos, com persistência única e revisão profissional separada. Quality Gate, emissão humana explícita e proteção de PDF estão implementados. A migration `20270102024500_calculation_professional_reviews.sql` está preparada, mas ainda não aplicada; round-trip Supabase, homologação local e benchmarks independentes permanecem pendentes. Nenhuma conformidade normativa automática é declarada.
**Repositório:** `Tokenizaa/LaudoImob`, branch `main`.

## Objetivo
Construir um único motor matemático ativo, versionado, explicável e reproduzível. O motor legado é passado histórico, sem dependências, execução, fallback ou gravações. Cada execução deve preservar entradas, fontes, premissas, decisões humanas, versões e memória estruturada.

## Princípios
1. Determinismo matemático sem I/O, relógio, rede ou IA no núcleo puro.
2. Snapshot imutável e fingerprints SHA-256.
3. Proveniência por variável e por amostra.
4. Nenhum fator, taxa, unidade ou parâmetro presumido silenciosamente.
5. Critérios normativos somente com fonte primária verificada e matriz versionada.
6. IA sugere e explica; não altera fórmulas, amostras ou decisões profissionais.
7. Exclusões e revisões são humanas, identificadas e justificadas.
8. O novo núcleo determinístico é a única arquitetura ativa; o legado não participa de nenhum fluxo executável.

## Ondas
| Onda | Entrega | Evidência exigida | Estado auditado |
|---|---|---|---|
| 3.0 — Contratos e baseline | Contrato canônico, fingerprints, persistência determinística, constraints e imutabilidade Supabase. | CI e smoke transacional com rollback; sem E2E autenticado declarado. | Concluída conforme registro anterior; não revalidada nesta entrega. |
| 3.1 — Comparativo por fatores | Tratamento por fatores, estudos versionados, revisão profissional e validação das exclusões. | Fonte ABNT primária/licenciada, dados reais, validação independente e E2E autenticado. | Serviço integrado à porta única e persistência; validação independente e E2E pendentes. |
| 3.2 — Inferência estatística | OLS por QR, diagnósticos, significância, pressupostos, intervalos e extrapolação. | Referências independentes, comparação com software estatístico e revisão profissional. | Serviço integrado à porta única e persistência; validação independente pendente. |
| 3.3 — Evolutivo | Terreno, custos, componentes, depreciação e comercialização. | Casos independentes de referência, parcelas auditáveis, validação profissional e integração de persistência. | Serviço integrado à porta única e persistência; benchmark independente e validação normativa pendentes. |
| 3.4 — Involutivo | Motor residual descontado por fluxos explícitos, taxa/período e fontes identificadas. | Fluxos independentes reconciliados, cenários, sensibilidade, validação normativa e homologação profissional. | Núcleo determinístico integrado à porta única e persistência; benchmark e validação normativa pendentes. |
| 3.5 — Renda | Capitalização direta e FCD com renda líquida, taxa, períodos e valor terminal explícitos. | Casos independentes, reconciliação de taxas/períodos e validação normativa. | Núcleo determinístico integrado à porta única e persistência; benchmark e validação normativa pendentes. |
| 3.6 — Custo | Comparação direta de referências e quantificação de composições, custos indiretos e BDI explícitos. | Benchmarks independentes, compatibilidade de escopo/unidades, composições e validação normativa. | Núcleos determinísticos integrados à porta única e persistência; benchmark e validação normativa pendentes. |
| 3.7 — Persistência e memória | Persistência única obrigatória, recuperação, imutabilidade, proveniência e reconstrução histórica. | Round-trip autenticado e reprodução de snapshot. | Todos os serviços usam `saveDeterministicCalculation`; migration da tabela de revisão/trigger preparada, ainda não aplicada, e round-trip pendente. |
| 3.8 — Interface e revisão | Workspace operacional para executar, revisar e consultar cálculos. | Fluxos completos por papel e rastreabilidade visual. | Serviço/agente de revisão implementados; ledger append-only definido na migration ainda não aplicada; workspace visual dedicado e E2E por papel pendentes. |
| 3.9 — Quality Gate | Testes integrados, segurança, revisão profissional e aceite. | CI, E2E autenticado, evidência de emissão e checklist normativo. | Gate ligado ao agente, emissão e PDF; triggers SQL preparados, ainda inativos no banco até aplicação da migration; homologação E2E pendente. |

## Desmobilização do legado — L1–L6

- **L1 — Remoção física:** `src/engine/valuationEngine.ts` e `src/__tests__/valuationEngine.test.ts` foram removidos da árvore executável. Não há coexistência nem fallback.
- **L2 — Agentes e serviços:** `calculateValuation` encaminha comparativo, regressão auxiliar, evolutivo, involutivo, renda e custo somente aos novos serviços. Cada serviço exige decisão metodológica confirmada, entradas explícitas, fontes e confirmação profissional das premissas.
- **L3 — Persistência única:** todos os serviços gravam exclusivamente por `saveDeterministicCalculation`. A antiga `saveCalculation` está desativada. Revisões serão registradas em `calculation_reviews`, livro separado, append-only e vinculado a profissional cadastrado, conta autenticada e fingerprints; a tabela depende da migration ainda não aplicada.
- **L4 — Núcleos novos:** comparativo, OLS auxiliar, evolutivo, involutivo, renda, quantificação de custo e comparação direta de custo têm implementações novas. Onde faltam fonte normativa ou benchmark independente, o resultado continua pendente de revisão e não declara conformidade.
- **L5 — Prova arquitetural:** `legacyEngineDecommission.test.ts` percorre `src/` e falha diante de imports/referências aos símbolos e APIs legados. CI valida TypeScript, testes e build.
- **L6 — Fluxo integrado:** o Quality Gate lê trabalho, imóvel, cliente, amostras, cálculos, revisões e documentos persistidos; a emissão exige confirmação expressa enviada fora dos argumentos do modelo e usuário autenticado vinculado ao profissional responsável do trabalho; o PDF oficial exige versão emitida e revisão vigente. Triggers de proteção para `reports` e `report_versions` estão preparados na migration; ainda não estão ativos no banco remoto.
- Registros antigos permanecem históricos e inertes; não são lidos pelo novo motor, migrados ou recalculados automaticamente.
- A migration `20270102024500_calculation_professional_reviews.sql` está preparada após a última versão aplicada no Supabase, mas não foi aplicada. A aplicação, testes RLS/triggers e round-trip serão feitos na homologação local.
- A homologação local final deve validar migrations, round-trip Supabase, revisão profissional, Quality Gate, emissão e PDF; CI não substitui esses testes.

## Fases 3.4–3.6 — motores financeiros e de custo iniciais

Arquivo: `src/engine/explicitFinancialEngines.ts`.

- Involutivo: valor presente dos fluxos líquidos residuais por período, com receita, custos, remuneração do empreendedor e taxa de desconto explicitamente fornecidos.
- Renda: capitalização direta da renda líquida e FCD com fluxos e valor terminal explicitamente fornecidos.
- Custo: quantificação por serviços/quantidades/custos unitários, custos indiretos e BDI explícitos; comparação de referências com ajustes e tendência central declarados.
- Todos os parâmetros exigem fontes identificadas; não há taxas, custos, BDI, períodos ou fatores padrão embutidos.
- Resultados são memórias imutáveis `pending_review`; não afirmam conformidade automática com ABNT nem ficam liberados para emissão sem validação independente, revisão profissional e Quality Gate.

**Limitações:** as implementações são núcleos aritméticos determinísticos para premissas explícitas, não matrizes normativas completas. Aplicabilidade, estrutura de fluxos, premissas econômicas, composição de custos e critérios de validação precisam de benchmark independente e revisão profissional antes de homologar cada método.

## Fase 3.3 — implementação inicial do evolutivo

Arquivo: `src/engine/evolutiveCalculationEngine.ts`.

- Núcleo puro e determinístico exclusivo; o arquivo legado foi removido da árvore executável.
- Valor do terreno, custo de reprodução novo por componente, depreciação explícita por componente e fator de comercialização informado.
- Fontes obrigatórias para valor do terreno, custo, depreciação e fator de comercialização.
- Memória estruturada por etapa, com expressões, valores, unidades, regras e referências.
- Fingerprints SHA-256 usando a canonicalização de `calculationCore.ts`.
- Sem tabela de depreciação embutida, faixa fixa de comercialização, parâmetro presumido ou aprovação automática.
- Resultado permanece `pending_professional_review`.

**Limitações e pendências:** esta primeira implementação não define tabelas normativas, taxas, fatores de custo, Ross-Heidecke, vida útil, custos indiretos ou regras de composição sem fonte validada. Ainda requer benchmark independente, revisão profissional, testes de round-trip autenticado, validação de casos reais e verificação da documentação normativa licenciada. Não habilitar para emissão até cumprir esses gates.

## Governança normativa
A série ABNT NBR 14653 deve ser aplicada conforme objeto, finalidade e tipologia. A edição vigente, erratas, emendas e texto licenciado devem ser confirmados no catálogo oficial da ABNT antes de implementar regras de fundamentação, precisão ou conformidade. Manuais SPU, publicações IBAPE e artigos acadêmicos são complementares, não substitutivos.

## Regra de encerramento
Nenhuma onda é declarada concluída apenas por existir código ou passar em testes unitários. A conclusão exige cumprir os critérios técnicos, persistência, revisão de fontes, testes integrados e evidências documentadas da própria onda.

## Entrega transversal 3.P — Pesquisa mínima para validação empírica

A pesquisa de mercado integra formalmente o Plano Mestre como **Módulo 6 — Pesquisa de Mercado e Evidências** (ver `06-pesquisa-mercado-evidencias.md`). A entrega 3.P é apenas o recorte antecipado necessário para validar o comparativo com evidências reais; não substitui a construção integral do Módulo 6.

### Limites
- Não utilizar coleta bloqueada/não autorizada nem contornar mecanismos de proteção.
- Não promover candidatos automaticamente.
- Oferta, transação confirmada, cadastro fiscal e estatística agregada permanecem naturezas distintas.
- Candidato pendente, incompleto, rejeitado ou demo nunca alimenta cálculo de trabalho real.
- Ausência de atributo permanece explícita; IA não inventa características.

### Regra de pesquisa
A meta de comparáveis é configurada pelo operador. A pesquisa amplia a busca de forma controlada até atingir a meta de candidatos válidos para revisão ou documentar o esgotamento das fontes permitidas. Não existe teto universal de cinco ou dez; nenhuma amostra é aprovada automaticamente.

## Fechamento da rodada integrada — 2027-01-02

- A remoção física do motor antigo e do teste legado está comprovada por teste arquitetural que percorre efetivamente os arquivos .ts e .tsx de src/; o matcher de extensões é validado para não aceitar varredura vazia.
- A porta de execução dos agentes usa somente os serviços determinísticos ativos. A persistência de cálculos tem um único ponto de escrita: saveDeterministicCalculation; o teste arquitetural varre todos os arquivos da aplicação e falha diante de qualquer segundo insert direto em calculations.
- Os serviços comparativo, regressão, evolutivo e financeiros/custo recebem cliente Supabase escopado à requisição, com JWT do usuário autenticado e RLS. Não dependem do singleton Supabase do navegador. A leitura de estudos de fatores, fontes de documentos, persistência, revisão e PDF também usa esse cliente.
- Autorizações para cálculo, regressão, revisão e emissão chegam em body.confirmations, fora dos argumentos da IA. Identidade do revisor é obtida do cadastro profissional ligado ao usuário autenticado; a emissão também exige que a conta autenticada corresponda ao profissional responsável vinculado ao trabalho. Nome, registro, decisão e justificativa não são aceitos como prova quando fornecidos apenas pelo modelo.
- Os motores financeiros registram as unidades temporais das taxas e exigem compatibilidade com o período dos fluxos. O BDI é explicitamente um multiplicador (valor igual ou superior a 1), não um percentual aplicado diretamente.
- A emissão oficial primeiro prepara e envia o PDF, depois grava a versão pela RPC atômica e finaliza o vínculo; isso respeita o trigger que exige o PDF antes da versão. O Storage privado, os fingerprints do cálculo revisado e o timestamp da revisão do laudo são verificados no banco. Revisão e emissão exigem profissional cadastrado; a emissão exige que a conta autenticada seja o responsável do trabalho e que nome/conselho no laudo correspondam ao cadastro. Escritas diretas em report_versions são revogadas e o status do laudo só avança com versão correspondente na ledger. PDF de minuta recebe marca d'água e não pode ser armazenado como emissão oficial.
- CI GitHub Actions #1531: TypeScript, 54 arquivos de teste / 453 testes e build de produção aprovados no commit e556697fe05b4f1b307d1377681387558c951921. Nenhuma dependência foi criada em Vercel para esta rodada.
- Estado do banco: a última migration registrada no Supabase é 20270102024007. A migration 20270102024500_calculation_professional_reviews.sql (tabela de revisões append-only e triggers de emissão) está no repositório, corrigida e fail-closed, mas ainda não foi aplicada. Portanto, esses controles SQL ainda não estão ativos no banco remoto.
- Critério restante para aceite operacional: sincronização local da main, aplicação da migration no banco local, validação de RLS/triggers, execução autenticada de cálculo → revisão → Quality Gate → emissão/PDF e round-trip do snapshot. Só depois dessas evidências L1–L6 poderão ser marcados como homologados; o CI verde, isoladamente, não substitui essa etapa.