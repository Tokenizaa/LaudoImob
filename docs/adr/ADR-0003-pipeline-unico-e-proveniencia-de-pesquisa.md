# ADR-0003 — Pipeline único e proveniência de pesquisa

- **Estado:** Aceito
- **Data:** 2027-01-01

## Contexto

A pesquisa imobiliária alimenta decisões de avaliação e precisa ser reproduzível. Implementações paralelas na UI, chat, backend ou agentes poderiam produzir resultados diferentes, perder evidências ou permitir que amostras sem origem chegassem ao cálculo.

## Decisão

Existe um único pipeline oficial de pesquisa. Interface, chat e agentes são consumidores/orquestradores do mesmo serviço e contrato; não podem implementar coletores ou persistência concorrentes.

O fluxo conceitual é: fonte habilitada → coleta → snapshot e hash → extração com proveniência por campo → normalização → validação → deduplicação → candidato persistido → revisão profissional → amostra aprovada → motor de cálculo.

A execução e os resultados devem ser persistidos no backend/PostgreSQL. Estado em memória pode ser cache, mas nunca fonte de verdade. O navegador acompanha e apresenta o estado; não é responsável pela persistência definitiva. Execuções concluídas devem poder ser recuperadas após cold start a partir do banco.

Candidato não é amostra. A incorporação exige decisão profissional auditável, vínculo ao candidato, organização, imóvel e trabalho corretos, natureza compatível, tipo de área identificado e consistência do snapshot/hash. O motor repete as validações de proveniência e bloqueia entradas inválidas, independentemente da UI.

## Alternativas consideradas

- Persistência autoritativa no browser: rejeitada por desconexões e perda de estado.
- Pipeline independente para chat e interface: rejeitada por duplicação e divergência.
- Aprovação implícita por score ou IA: rejeitada; revisão profissional é explícita.
- Amostra manual sem candidato de origem: rejeitada para o fluxo de avaliação real.

## Consequências

- Operações de persistência e promoção devem ser transacionais e idempotentes.
- Snapshot original e hash devem ser preservados.
- Revisões e observações devem manter trilha histórica.
- Oferta, transação, cadastro, estatística agregada, referência territorial e documento fornecido permanecem categorias distintas.
- Dados DEMO/sintéticos nunca alimentam cálculo real.
- O sistema deve falhar fechado diante de ausência de proveniência ou divergência de escopo.

## Evidências de implementação no marco

Os commits de 01/01/2027 incluem persistência server-side, RPC de incorporação atômica, bloqueio de cálculo sem proveniência aprovada e recuperação de execução a partir do PostgreSQL. Esses commits são evidência de código, não prova automática de migration aplicada ou validação autenticada em produção.

## Critérios de conformidade

- Nenhum caminho de escrita contorna a RPC/gate oficial.
- Testes negativos cobrem candidato pendente, rejeitado, demo, duplicado, sem snapshot, área sem tipo e escopo divergente.
- Cálculo rejeita amostra sem candidato aprovado e proveniência íntegra.
- A mesma execução pode ser recuperada após cold start.
