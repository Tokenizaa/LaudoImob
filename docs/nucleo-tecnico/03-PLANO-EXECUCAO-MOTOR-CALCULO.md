# Fase 3 — Plano Mestre de Execução do Motor de Cálculo

**Status de execução em 02/01/2027:** motor legado removido fisicamente do runtime e do catálogo ativo. O catálogo publicado `methodology-catalog/1.3.1` libera somente o comparativo por fatores, OLS como tratamento auxiliar e o evolutivo. Involutivo, capitalização de renda e métodos de custo estão bloqueados no backend e no catálogo até que os modelos de evidência, premissas normativas e benchmarks sejam homologados. Persistência determinística, ledger append-only de revisão, Quality Gate e proteções SQL de emissão/PDF estão aplicados no Supabase. CI #1539 passou em TypeScript, testes unitários e build; round-trip e E2E autenticado local continuam pendentes. Nenhuma conformidade normativa automática é declarada.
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
| 3.4 — Involutivo | Motor residual descontado por fluxos explícitos, taxa/período e fontes identificadas. | Fluxos independentes reconciliados, cenários, sensibilidade, validação normativa e homologação profissional. | Bloqueado no catálogo ativo 1.3.1; protótipo aritmético não pode ser executado nem persistido. Exige evidência integral, benchmark e validação normativa. |
| 3.5 — Renda | Capitalização direta e FCD com renda líquida, taxa, períodos e valor terminal explícitos. | Casos independentes, reconciliação de taxas/períodos e validação normativa. | Bloqueado no catálogo ativo 1.3.1; protótipo aritmético não pode ser executado nem persistido. Exige modelo completo de renda, benchmark e validação normativa. |
| 3.6 — Custo | Comparação direta de referências e quantificação de composições, custos indiretos e BDI explícitos. | Benchmarks independentes, compatibilidade de escopo/unidades, composições e validação normativa. | Bloqueado no catálogo ativo 1.3.1; protótipos de custo não podem ser executados nem persistidos. Exigem composições/evidências e benchmark normativo. |
| 3.7 — Persistência e memória | Persistência única obrigatória, recuperação, imutabilidade, proveniência e reconstrução histórica. | Round-trip autenticado e reprodução de snapshot. | Única gravação via `saveDeterministicCalculation`; migration 20270102024500 aplicada; round-trip autenticado local pendente. |
| 3.8 — Interface e revisão | Workspace operacional para executar, revisar e consultar cálculos. | Fluxos completos por papel e rastreabilidade visual. | Serviço/agente de revisão e ledger append-only `calculation_reviews` aplicados; E2E autenticado por papel pendente. |
| 3.9 — Quality Gate | Testes integrados, segurança, revisão profissional e aceite. | CI, E2E autenticado, evidência de emissão e checklist normativo. | Gate ligado ao agente, emissão e PDF; triggers de revisão, Storage, responsável, ledger e engine ativo aplicados; homologação E2E pendente. |

## Desmobilização do legado — L1–L6

- **L1 — Remoção física:** `src/engine/valuationEngine.ts` e `src/__tests__/valuationEngine.test.ts` foram removidos. O registro de compatibilidade legado também foi removido do catálogo de código. As versões históricas 1.1.0/1.2.0/1.3.0 do catálogo permanecem imutáveis apenas como histórico; nenhuma decisão dessas versões é aceita pelo executor atual.
- **L2 — Agentes e serviços:** agentes e APIs usam o novo núcleo comparativo por fatores, OLS auxiliar e evolutivo. Involutivo, renda e custo falham fechados no catálogo ativo 1.3.1; não há fallback nem chamada executável ao motor antigo.
- **L3 — Persistência única:** todas as novas memórias usam `saveDeterministicCalculation`; a antiga `saveCalculation` está desativada. `calculation_reviews` é um ledger append-only, vinculado a profissional cadastrado, conta autenticada e fingerprints. A migration foi aplicada no Supabase.
- **L4 — Núcleos novos:** comparativo, OLS auxiliar e evolutivo são os únicos motores ativos permitidos pela lista de permissões canônica. Os módulos financeiros/custo ainda existentes são protótipos não homologados e não podem persistir, receber revisão nem emitir laudos.
- **L5 — Prova arquitetural:** testes percorrem `src/` e falham diante de referências/imports legados, registro de compatibilidade antigo, persistência paralela ou motor fora da lista ativa. CI valida TypeScript, testes e build.
- **L6 — Fluxo integrado:** Quality Gate e emissão reconsultam dados persistidos; confirmação humana é recebida fora dos argumentos da IA; identidade do responsável é verificada. Banco exige revisão vigente, fingerprints, engine ativo, PDF no Storage privado e versão criada pela RPC atômica. Os controles estão aplicados, mas falta homologação E2E autenticada local.
- Nenhuma linha histórica de cálculo foi apagada, migrada ou recalculada. O banco estava sem registros de cálculos no momento da auditoria; os dados históricos existentes em outros ambientes permanecem inertes.
- Verificação SQL remota executada: catálogo 1.3.1 publicado, RLS da tabela de revisão habilitado, política de insert limitada aos engines ativos, triggers de emissão presentes e escrita direta em `report_versions` negada ao papel authenticated. A extensão pgTAP não está disponível no projeto; as invariantes foram verificadas por bloco SQL com exceções explícitas.
- Migrations aplicadas: `20270102024500_calculation_professional_reviews.sql` (ledger e gates de revisão/emissão), `20270102084500_active_methodology_engine_registry.sql` (catálogo 1.3.0 e allowlist) e `20270102085000_explicit_depreciation_treatment.sql` (catálogo 1.3.1, sem alegação de Ross-Heidecke). O Supabase registrou, respectivamente, `20270102084145`, `20270102084844` e `20270102085521`.
- A homologação local final deve validar pull da main, round-trip autenticado, revisão profissional, Quality Gate, emissão e PDF. CI verde não substitui E2E.

## Fases 3.4–3.6 — métodos financeiros e de custo

Os módulos em `src/engine/explicitFinancialEngines.ts` contêm protótipos aritméticos determinísticos para testar unidades, rastreabilidade e validação de premissas. Eles **não integram a allowlist ativa** e não podem gravar memórias, receber revisão ou emitir laudos.

- Involutivo: protótipo residual de fluxos; bloqueado até incluir restrições do terreno, cenário viável, absorção, custos completos, riscos, prazos e fontes normativas verificadas.
- Renda: protótipos de capitalização direta/FCD; bloqueados até validar receita sustentável, vacância, inadimplência, despesas, taxa, horizonte e valor terminal com fontes.
- Custo: protótipos de comparação/quantificação; bloqueados até homologar escopo, composições, quantitativos, data-base, índices, custos indiretos e BDI.
- Nenhuma decisão antiga do catálogo 1.1.0/1.2.0/1.3.0 pode reabilitar esses métodos. O executor exige decisão na versão ativa 1.3.1 e consulta `definition.available`.
- Não declarar os métodos 3.4–3.6 concluídos até existir especificação normativa licenciada, evidência completa, benchmark independente, integração profissional e homologação autenticada.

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
- Os serviços comparativo, regressão e evolutivo recebem cliente Supabase escopado à requisição, com JWT do usuário autenticado e RLS. Os serviços financeiros/custo também recebem contexto autenticado, mas são bloqueados pelo catálogo ativo antes de qualquer persistência.
- Autorizações para cálculo, regressão, revisão e emissão chegam em body.confirmations, fora dos argumentos da IA. Identidade do revisor é obtida do cadastro profissional ligado ao usuário autenticado; a emissão também exige que a conta autenticada corresponda ao profissional responsável vinculado ao trabalho. Nome, registro, decisão e justificativa não são aceitos como prova quando fornecidos apenas pelo modelo.
- Os motores financeiros registram as unidades temporais das taxas e exigem compatibilidade com o período dos fluxos. O BDI é explicitamente um multiplicador (valor igual ou superior a 1), não um percentual aplicado diretamente.
- A emissão oficial primeiro prepara e envia o PDF, depois grava a versão pela RPC atômica e finaliza o vínculo; isso respeita o trigger que exige o PDF antes da versão. O Storage privado, os fingerprints do cálculo revisado e o timestamp da revisão do laudo são verificados no banco. Revisão e emissão exigem profissional cadastrado; a emissão exige que a conta autenticada seja o responsável do trabalho e que nome/conselho no laudo correspondam ao cadastro. Escritas diretas em report_versions são revogadas e o status do laudo só avança com versão correspondente na ledger. PDF de minuta recebe marca d'água e não pode ser armazenado como emissão oficial.
- CI GitHub Actions #1531: TypeScript, 54 arquivos de teste / 453 testes e build de produção aprovados no commit e556697fe05b4f1b307d1377681387558c951921. Nenhuma dependência foi criada em Vercel para esta rodada.
- Estado do banco: migrations 20270102024500, 20270102084500 e 20270102085000 aplicadas; catálogo 1.3.1 publicado, ledger append-only e gates SQL ativos.
- Critério restante para aceite operacional: sincronização local da main e execução autenticada de cálculo → revisão → Quality Gate → emissão/PDF com round-trip do snapshot. O CI verde e a aplicação remota das migrations não substituem essa etapa.

## Revalidação após correção da CI — 2027-01-02

- Commit de referência: `3e371f9e3961a5ca2bebc39f66339a3171f594e0` (`main`).
- GitHub Actions #1543: **sucesso** — TypeScript, 54 arquivos de teste / 455 testes e build de produção aprovados.
- As três falhas da execução #1541 eram expectativas incompatíveis com o bloqueio fail-closed já implementado: os métodos financeiro/custo inativos agora são negados antes de validar premissas ou confirmação humana. Os testes foram corrigidos para afirmar esse contrato; nenhuma proteção foi removida.
- Supabase: migrations `20270102084145`, `20270102084844` e `20270102085521` confirmadas no histórico remoto; catálogo `methodology-catalog/1.3.1` publicado, com comparativo direto e evolutivo ativos e involutivo, renda e custo bloqueados. RLS habilitado em `calculations`, `calculation_reviews` e `valuation_factor_studies`; políticas presentes; snapshots de cálculo imutáveis e ledger de revisão append-only confirmados por triggers.
- Na consulta remota desta rodada, `calculations`, `calculation_reviews`, `valuation_factor_studies`, `market_samples` e `property_research_runs` estavam vazias. Portanto, não foi possível comprovar round-trip de uma execução real, revisão ou amostra aprovada sem criar dados de teste em produção. Nenhum dado foi inserido ou alterado.
- O CI comprova testes automatizados, não benchmark normativo independente. As fontes primárias ABNT licenciadas e casos de referência independentes necessários para validar 3.1–3.6 não foram localizados na Biblioteca do usuário durante esta rodada.
- **Estado de aceite permanece aberto:** 3.1–3.3 têm motores e testes automatizados, mas ainda requerem benchmark independente, revisão profissional e E2E autenticado; 3.4–3.6 continuam bloqueados até receberem fontes primárias, modelos completos e benchmarks; 3.7–3.9 têm infraestrutura e gates SQL aplicados, mas faltam round-trip autenticado e homologação E2E por papel. Não declarar a Fase 3 concluída enquanto esses critérios não forem demonstrados.
- A verificação de status também registrou falha do check Vercel por limite de builds da conta. Deploy e validação de produção não foram executados nesta rodada, conforme a decisão de adiar Vercel e sincronização local até o fechamento técnico.
