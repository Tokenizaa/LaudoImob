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
| 3.1 — Comparativo por fatores | Parcial implementada: motor 2.0.0, estudos versionados, faixa de semelhança opcional e referenciada, revisão profissional e validação da ordem sequencial de exclusões pela distância da média. | Testes novos submetidos à CI; smoke Supabase/RLS anterior aprovado; ainda faltam confirmação da fonte ABNT primária/licenciada, CI da última revisão, dados reais, validação matemática independente, critérios adicionais e execução autenticada ponta a ponta. |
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
