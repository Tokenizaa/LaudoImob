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


## Aditivo de segurança — persistência server-only (2027-01-01)

A gravação de execuções de pesquisa é uma operação privilegiada. O endpoint deve autenticar o usuário e validar a permissão e o escopo organizacional antes de chamar a RPC usando o cliente administrativo exclusivamente no servidor. A RPC recebe a identidade do ator validada pelo endpoint, estabelece o contexto de autorização necessário para executar as verificações de organização e só pode ser executada por `service_role`.

As roles `public`, `anon` e `authenticated` não devem possuir EXECUTE nessa RPC. Acesso anônimo às tabelas de pesquisa/evidência deve ser revogado. A antiga RPC acessível diretamente por `authenticated` deve ser removida quando substituída pela versão server-only. O segredo `service_role` nunca pode ser exposto ao navegador, agentes cliente ou logs.

**Evidências no histórico da main:** commits `6d293ed` (chamada via cliente administrativo no servidor), `93ff280` (RPC restrita a service_role), `f96cacc` (remoção de grants anon) e `247ee26` (remoção da RPC legada). Esses commits comprovam alterações no repositório; a aplicação das migrations no Supabase e os testes autenticados ainda precisam ser verificados.

**Critérios adicionais:** teste deve provar que chamadas diretas por anon/authenticated falham, que o endpoint exige usuário autenticado com `properties.write`, que a organização é validada antes da gravação e que nenhuma chave administrativa aparece em bundle/browser/logs.
