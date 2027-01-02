# Índice oficial da documentação — LaudoImob

A documentação deve ser consultada nesta ordem:

1. [Governança técnica e arquitetural](GOVERNANCA.md) — regras obrigatórias de mudança, ADR, versionamento, testes e releases.
2. [Estado atual auditado](ESTADO_ATUAL_2027-01-01.md) — marco de referência, commits recentes, evidências e pendências.
3. [Registro de decisões arquiteturais](adr/README.md) — decisões aceitas, propostas e substituídas; inclui ADR-0006 para a Biblioteca de Conhecimento.
4. [Núcleo técnico determinístico](NUCLEO_TECNICO_DETERMINISTICO.md) — princípios e arquitetura integrada.
5. [Índice dos seis módulos](nucleo-tecnico/README.md) — limites, contratos e estado dos módulos.
6. [Plano de execução do motor](nucleo-tecnico/03-PLANO-EXECUCAO-MOTOR-CALCULO.md).
7. [Especificação do Módulo 6](nucleo-tecnico/06-pesquisa-mercado-evidencias.md).
8. [Plano de fechamento da integração de pesquisa](PLANO_FECHAMENTO_INTEGRACAO_PESQUISA_2027-01-01.md).

## Regra de precedência

A governança define o processo; ADRs aceitos definem decisões arquiteturais; o estado atual descreve o que foi efetivamente auditado; documentos de módulos e planos detalham execução. Documentos históricos não substituem essas fontes.

## Manutenção

Toda alteração arquitetural atualiza o ADR aplicável e os documentos afetados. O estado atual só é atualizado após nova auditoria com SHA e evidências. Não criar um novo documento de status quando a informação pertence a um documento existente.
