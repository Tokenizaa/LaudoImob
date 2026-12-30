# Fase 3 — Plano Mestre de Execução do Motor de Cálculo

**Status:** 3.0 concluída; 3.1 em implementação técnica e revisão. Não há declaração de conformidade normativa automática.
**Repositório:** `Tokenizaa/LaudoImob`, branch `main`.

## Objetivo
Construir motores matemáticos versionados, explicáveis e reproduzíveis, sem substituir o motor legado às cegas. Cada execução deve preservar entradas, fontes, premissas, decisões humanas, versões e memória estruturada.

## Princípios
1. Determinismo matemático sem I/O, relógio, rede ou IA no núcleo puro.
2. Snapshot imutável e fingerprints SHA-256.
3. Proveniência por variável e por amostra.
4. Nenhum fator, taxa, unidade ou parâmetro presumido silenciosamente.
5. Critérios normativos somente com fonte primária verificada e matriz versionada.
6. IA sugere e explica; não altera fórmulas, amostras ou decisões profissionais.
7. Exclusões e revisões são humanas, identificadas e justificadas.
8. Motor legado e novo núcleo permanecem distintos.

## Ondas
| Onda | Entrega | Evidência exigida |
|---|---|---|
| 3.0 — Contratos e baseline | Concluída: contrato canônico, fingerprints, API de persistência determinística, constraints e imutabilidade Supabase. | CI e smoke transacional com rollback; sem E2E autenticado declarado. |
| 3.1 — Comparativo por fatores | Parcial implementada: motor 2.1.0, estudos versionados, faixa de semelhança opcional e referenciada, revisão profissional e validação da ordem sequencial de exclusões pela distância da média. | Testes novos submetidos à CI; smoke Supabase/RLS anterior aprovado; ainda faltam confirmação da fonte ABNT primária/licenciada, CI da última revisão, dados reais, validação matemática independente, critérios adicionais e execução autenticada ponta a ponta. |
| 3.2 — Inferência estatística | OLS por QR, diagnósticos, significância, pressupostos, intervalos e extrapolação. | Referências independentes, comparação com software estatístico e revisão profissional. |
| 3.3 — Evolutivo | Terreno, custos, componentes, depreciação e comercialização. | Casos de referência com parcelas auditáveis. |
| 3.4 — Involutivo | Aproveitamento eficiente e fluxo de caixa periódico. | Fluxos reconciliados, cenários e sensibilidade. |
| 3.5 — Renda | Capitalização direta e FCD. | Casos independentes e reconciliação de taxas/períodos. |
| 3.6 — Custo | Comparação direta e quantificação de custo. | Composições, fontes, unidades e memórias testadas. |
| 3.7 — Persistência e memória | Consolidar gravação, recuperação, imutabilidade, proveniência e reconstrução histórica. | Round-trip autenticado e reprodução de snapshot. |
| 3.8 — Interface e revisão | Workspace operacional para executar, revisar e consultar cálculos. | Fluxos completos por papel e rastreabilidade visual. |
| 3.9 — Quality Gate | Testes integrados, segurança, revisão profissional e aceite. | CI, E2E autenticado, evidência de emissão e checklist normativo. |

## Governança normativa
A série ABNT NBR 14653 deve ser aplicada conforme objeto, finalidade e tipologia. A edição vigente, erratas, emendas e texto licenciado devem ser confirmados no catálogo oficial da ABNT antes de implementar regras de fundamentação, precisão ou conformidade. Manuais SPU, publicações IBAPE e artigos acadêmicos são complementares, não substitutivos.

## Regra de encerramento
Nenhuma onda é declarada concluída apenas por existir código ou passar em testes unitários. A conclusão exige cumprir os critérios técnicos, persistência, revisão de fontes, testes integrados e evidências documentadas da própria onda.


## Entrega transversal 3.P — Pesquisa mínima para validação empírica

A pesquisa de mercado passa a integrar formalmente o Plano Mestre como **Módulo 6 — Pesquisa de Mercado e Evidências** (ver `06-pesquisa-mercado-evidencias.md`). A entrega 3.P é apenas o recorte antecipado necessário para validar o comparativo com evidências reais; não substitui a construção integral do Módulo 6.

### Ordem de execução
1. Preservar e concluir as alterações já iniciadas na 3.1, sem desviar para uma reescrita do motor.
2. Executar a 3.P: inventariar/reutilizar candidatos e amostras Supabase, comprovar uma coleta permitida, preservar evidência, normalizar, deduplicar, validar e submeter à revisão humana.
3. Retomar a validação integrada da 3.1 com amostras aprovadas e snapshot rastreável.
4. Prosseguir com 3.2–3.9 conforme este plano, mantendo as pendências normativas, matemáticas, de persistência e E2E já registradas.
5. Concluir as fases integrais 6.0–6.10 do Módulo 6 como trilha própria do Plano Mestre; elas podem evoluir em paralelo às fases posteriores quando dependências e capacidade permitirem, mas não serão consideradas concluídas pela 3.P.

### Limites
- 3.P não promete cobertura nacional nem integração de todos os portais.
- Não utilizar coleta bloqueada/não autorizada nem contornar mecanismos de proteção.
- Não promover automaticamente os 27 candidatos já encontrados na auditoria.
- Oferta, transação confirmada, cadastro fiscal e estatística agregada permanecem naturezas distintas.
- Candidato pendente, incompleto, rejeitado ou demo nunca alimenta cálculo de trabalho real.
- Ausência de atributo permanece explícita; IA não inventa características.

### Critério adicional para validação da Fase 3
O comparativo só pode declarar validação empírica integrada quando houver execução reproduzível com amostra real revisada, evidência de origem, decisão profissional, persistência Supabase e snapshot de cálculo recuperável. Dados sintéticos continuam úteis para testes unitários, mas não substituem esse aceite.

## Registro de execução da entrega 3.P — 29/12/2026

**Status: parcialmente implementada; validação empírica autenticada ainda pendente.**

Implementado no código:
- Reutilização da orquestração existente; removida a segunda chamada de coleta que repetia consultas aos mesmos provedores.
- Snapshot estruturado de evidência por candidato, com SHA-256, origem, URL, natureza do dado, atributos extraídos, data de coleta, limitações e resultado das validações.
- Classificação explícita de tipo de área (`privativa`, `util`, `construida`, `terreno`, `total`, `nao_identificada`). Candidatos sem semântica de área permanecem incompletos e não podem ser convertidos em amostras.
- Coleta de transações ITBI exige município/UF explícitos na própria linha e cabeçalhos inequívocos de valor transacionado; não infere município a partir do critério de busca.
- Persistência da última evidência no candidato e histórico append-only em `property_research_candidate_observations`, com hash único, escopo organizacional, RLS e sem políticas de UPDATE/DELETE para authenticated.
- Endpoint valida permissão `properties.write`, existência do imóvel na organização e correspondência de município/UF.
- Migration `20261229230000_phase_3p_research_evidence_snapshots.sql` aplicada no Supabase `feokrnmcqfgumlhqdaov`.

Evidência de validação:
- GitHub Actions: [run 52640828551](https://github.com/Tokenizaa/LaudoImob/actions/runs/52640828551) — TypeScript, testes e build de produção aprovados.
- 44 arquivos de teste e 398 testes aprovados.
- Supabase: colunas `area_type`/`source_snapshot` e tabela de observações verificadas; RLS habilitado com SELECT por membro ativo e INSERT por `properties.write`.
- Nenhum candidato existente foi promovido; a tabela `market_samples` permaneceu sem novas amostras.

Pendências para fechar 3.P:
1. Executar uma pesquisa real pelo fluxo autenticado da aplicação, em imóvel da organização, contra ao menos uma fonte que permita a coleta.
2. Confirmar candidato, snapshot e observação gravados e recuperáveis via sessão autenticada.
3. Revisar profissionalmente a evidência e, se houver dados suficientes e tipo de área confirmado, demonstrar uma incorporação controlada e snapshot do motor.
4. Registrar a evidência E2E e revalidar CI após eventuais correções.
5. Revalidar o bootstrap no deployment ativo. A auditoria de 30/12/2026 encontrou `GET /api/health/ready` respondendo HTTP 200 com `status: ok`, dependências Supabase e NVIDIA NIM configuradas e sem indicação de `minimal_fallback`; portanto, a ocorrência anterior de `BOOTSTRAP_FAILED` não foi reproduzida e este bloqueio de bootstrap está superado no deployment consultado.
6. A versão de produção consultada está no commit `4880c76d273dda3c0a34fb8a3d8b684ff7097e7e` da `main`; o HEAD atual da `main` é `e78492628ec263b6867d0dd24c992a520da8a13e`. A diferença deve ser mantida explícita ao registrar qualquer evidência de execução, sem atribuir à produção alterações que ainda não foram implantadas.

Foi confirmada externamente a existência do endpoint público documentado do Chaves na Mão (`https://www.chavesnamao.com.br/.well-known/search?q=...`), que retornou resultados de ofertas com preço, localização, tipologia e características. A inspeção de uma página individual também revelou divergência entre status textual de indisponibilidade e metadado JSON-LD `InStock`, além de área sem semântica explícita. Isso valida a necessidade dos bloqueios, mas a coleta ainda precisa ser executada pelo código implantado e persistida via sessão autenticada.

Não declarar 3.P concluída até cumprir essas pendências. Não confundir aprovação de CI nem inspeção externa de fonte com comprovação de coleta autenticada e persistência.


## Atualização de auditoria da entrega 3.P — 30/12/2026

**Status: implementação estrutural e CI verificadas; coleta real autenticada e revisão profissional ainda pendentes.**

### Evidências verificadas nesta auditoria

- HEAD da branch `main`: `e78492628ec263b6867d0dd24c992a520da8a13e`.
- GitHub Actions run [52654452360](https://github.com/Tokenizaa/LaudoImob/actions/runs/52654452360), execução 1186: TypeScript validation, Unit tests e Production build concluídos com sucesso.
- Supabase `feokrnmcqfgumlhqdaov`: migrations `phase_3p_research_evidence_snapshots` e `phase_3p_observations_immutable_grants` constam no histórico aplicado.
- A tabela `property_research_candidate_observations` está com RLS habilitado; authenticated possui somente SELECT e INSERT. As políticas permitem leitura por membro ativo da organização e inserção com `properties.write`; não há grant de UPDATE, DELETE ou TRUNCATE para authenticated.
- Inventário atual: 27 registros em `property_research_candidates`, todos com `is_demo = true`; 15 incompletos, 11 pendentes e 1 descartado. Todos sem `source_snapshot` e sem `snapshot_sha256`. A tabela `property_research_candidate_observations` possui 0 registros e `market_samples` possui 0 registros. Nenhum registro demo foi promovido.
- O endpoint de prontidão da produção respondeu HTTP 200 em `/api/health/ready`, com `status: ok`, Supabase e NVIDIA NIM configurados. A consulta de erros de runtime das últimas 24 horas não retornou erros.
- Deployment de produção consultado: commit `4880c76d273dda3c0a34fb8a3d8b684ff7097e7e`, branch `main`. Ele antecede o HEAD atual `e784926`; essa diferença deve ser considerada ao validar funcionalidades introduzidas nos commits posteriores.

### Revisão do caminho de snapshots

- `server.ts` importa `executeNationalMarketSearch` com o alias local `executeMarketSearch`; a rota autenticada `/api/market/auto-search` chama esse alias. A função nacional anexa `sourceSnapshot` e `snapshotSha256` aos candidatos. Portanto, não há evidência para a hipótese de que essa rota esteja chamando diretamente o coletor sem snapshot.
- `src/lib/autoResearchClient.ts` persiste a execução e chama `savePropertyResearchCandidatesBatch`.
- `src/lib/dataService.ts` grava o candidato com `source_snapshot` e `snapshot_sha256`, e registra a observação histórica por `candidate_id,snapshot_sha256`, com duplicatas idempotentes.
- Os 27 registros encontrados são exclusivamente dados demo; a ausência de observações não demonstra falha do fluxo real. Ainda não existe registro real persistido que permita provar o round-trip.

### Pendências reais para encerrar 3.P

1. Executar uma pesquisa de mercado em um imóvel real da organização, usando uma sessão autenticada da aplicação e uma fonte pública permitida.
2. Confirmar que a execução retornou candidato real com origem, URL, natureza do dado, atributos extraídos, tipo de área explícito, limitações, timestamp e SHA-256.
3. Confirmar no Supabase, com escopo da organização, o candidato e sua observação histórica gravados; recuperar ambos novamente pela sessão autenticada.
4. Submeter a evidência à revisão profissional. Somente se os atributos forem suficientes e o tipo de área estiver confirmado, realizar incorporação controlada em `market_samples` e registrar o snapshot correspondente do motor. Caso contrário, manter o candidato pendente/incompleto, sem promoção.
5. Registrar evidência E2E e executar novamente o quality gate após qualquer correção necessária.

**Limite operacional desta auditoria:** não havia uma sessão autenticada do LaudoImob disponível no navegador conectado para executar a pesquisa em nome do usuário. Não foram criados candidatos artificiais, não foram alterados registros demo e não foi simulada uma aprovação profissional. A 3.P permanece aberta até a execução autenticada e a recuperação comprovada dos registros reais.
