# Fase 3 — Plano Mestre de Execução do Motor de Cálculo

**Status de execução em 02/01/2027:** legado removido dos arquivos executáveis e novos fluxos comparativo, OLS auxiliar e evolutivo em integração com persistência determinística e revisão profissional separada. Homologação integrada e métodos 3.4–3.6 permanecem pendentes. Nenhuma conformidade normativa automática é declarada.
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
| 3.1 — Comparativo por fatores | Tratamento por fatores, estudos versionados, revisão profissional e validação das exclusões. | Fonte ABNT primária/licenciada, dados reais, validação independente e E2E autenticado. | Implementação parcial; pendências documentadas permanecem. |
| 3.2 — Inferência estatística | OLS por QR, diagnósticos, significância, pressupostos, intervalos e extrapolação. | Referências independentes, comparação com software estatístico e revisão profissional. | Código e testes presentes; validação independente/homologação não declaradas. |
| 3.3 — Evolutivo | Terreno, custos, componentes, depreciação e comercialização. | Casos independentes de referência, parcelas auditáveis, validação profissional e integração de persistência. | Implementação inicial nesta revisão; critérios de encerramento ainda não cumpridos. |
| 3.4 — Involutivo | Motor residual descontado por fluxos explícitos, taxa/período e fontes identificadas. | Fluxos independentes reconciliados, cenários, sensibilidade, validação normativa e homologação profissional. | Núcleo aritmético inicial implementado; validação independente e normativa pendentes. |
| 3.5 — Renda | Capitalização direta e FCD com renda líquida, taxa, períodos e valor terminal explícitos. | Casos independentes, reconciliação de taxas/períodos e validação normativa. | Núcleo aritmético inicial implementado; validação independente e normativa pendentes. |
| 3.6 — Custo | Comparação direta de referências e quantificação de composições, custos indiretos e BDI explícitos. | Benchmarks independentes, compatibilidade de escopo/unidades, composições e validação normativa. | Núcleos aritméticos iniciais implementados; validação independente e normativa pendentes. |
| 3.7 — Persistência e memória | Persistência única obrigatória, recuperação, imutabilidade, proveniência e reconstrução histórica. | Round-trip autenticado e reprodução de snapshot. | Contrato determinístico existente; integração completa pendente. |
| 3.8 — Interface e revisão | Workspace operacional para executar, revisar e consultar cálculos. | Fluxos completos por papel e rastreabilidade visual. | Não iniciada. |
| 3.9 — Quality Gate | Testes integrados, segurança, revisão profissional e aceite. | CI, E2E autenticado, evidência de emissão e checklist normativo. | Não iniciada. |

## Desmobilização do legado — execução obrigatória transversal\n\n- `runAuthorizedAgentTool` não executa métodos do motor legado; comparativo, OLS auxiliar e evolutivo são encaminhados exclusivamente aos novos serviços determinísticos, com entradas explícitas e persistência única. Métodos não integrados permanecem bloqueados.
- Toda memória nova nasce `pending_review`; a aprovação profissional é registrada em `calculation_reviews`, livro append-only separado da memória imutável, e deve corresponder aos fingerprints atuais.
- Emissão de laudo exige snapshot íntegro, revisão profissional aprovada e fingerprints coincidentes; para comparativo, as amostras, hashes, exclusões e aplicações de fatores devem continuar idênticas às utilizadas no cálculo.\n- A função legada `saveCalculation` foi removida; o único caminho de persistência ativa é `saveDeterministicCalculation` com snapshot, fingerprints e etapas verificáveis.\n- Registros antigos permanecem históricos e não podem ser reinterpretados como resultados do motor ativo.\n- Nenhum método ausente pode recorrer a implementação antiga; deve falhar fechado.\n- A remoção física dos módulos legados e a auditoria integral de referências são gates obrigatórios antes de declarar a desmobilização concluída.
- A homologação local final deve validar round-trip Supabase, revisão, Quality Gate e emissão; não é substituída por CI.\n\n## Fases 3.4–3.6 — motores financeiros e de custo iniciais

Arquivo: `src/engine/explicitFinancialEngines.ts`.

- Involutivo: valor presente dos fluxos líquidos residuais por período, com receita, custos, remuneração do empreendedor e taxa de desconto explicitamente fornecidos.
- Renda: capitalização direta da renda líquida e FCD com fluxos e valor terminal explicitamente fornecidos.
- Custo: quantificação por serviços/quantidades/custos unitários, custos indiretos e BDI explícitos; comparação de referências com ajustes e tendência central declarados.
- Todos os parâmetros exigem fontes identificadas; não há taxas, custos, BDI, períodos ou fatores padrão embutidos.
- Resultados são memórias imutáveis `pending_review`; não afirmam conformidade automática com ABNT nem ficam liberados para emissão sem validação independente, revisão profissional e Quality Gate.

**Limitações:** as implementações são núcleos aritméticos determinísticos para premissas explícitas, não matrizes normativas completas. Aplicabilidade, estrutura de fluxos, premissas econômicas, composição de custos e critérios de validação precisam de benchmark independente e revisão profissional antes de homologar cada método.

## Fase 3.3 — implementação inicial do evolutivo

Arquivo: `src/engine/evolutiveCalculationEngine.ts`.

- Núcleo puro e determinístico, separado do legado `valuationEngine.ts`.
- Valor do terreno, custo de reprodução novo por componente, depreciação explícita por componente e fator de comercialização informado.
- Fontes obrigatórias para valor do terreno, custo, depreciação e fator de comercialização.
- Memória estruturada por etapa, com expressões, valores, unidades, regras e referências.
- Fingerprints SHA-256 usando a canonicalização de `calculationCore.ts`.
- Sem tabela de depreciação embutida, faixa fixa de comercialização, parâmetro presumido ou aprovação automática.
- Resultado permanece `pending_professional_review`.

**Limitações e pendências:** esta primeira implementação não define tabelas normativas, taxas, fatores de custo, Ross-Heidecke, vida útil, custos indiretos ou regras de composição sem fonte validada. Ainda requer benchmark independente, revisão profissional, integração autenticada com persistência 3.0, testes de round-trip, validação de casos reais e verificação da documentação normativa licenciada. Não habilitar para emissão até cumprir esses gates.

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
