# ADR-0001 — Repositório e branch canônicos

- **Estado:** Aceito
- **Data:** 2027-01-01
- **Decisores:** responsável pelo produto e mantenedores do LaudoImob

## Contexto

O trabalho vinha acumulando alterações e validações em momentos diferentes, com risco de confundir branch, commit local, commit remoto e versão implantada. A auditoria de 01/01/2027 encontrou `main` como branch padrão e única branch retornada pela consulta de branches do repositório.

## Decisão

`Tokenizaa/LaudoImob` é o repositório canônico e `main` é a linha canônica de integração e entrega. O histórico da branch é a referência compartilhada para implementação. Branches adicionais são excepcionais, temporárias e precisam de justificativa, responsável e plano de retorno à `main`.

## Alternativas consideradas

- Manter várias branches permanentes por módulo: rejeitada por fragmentar o estado e aumentar divergências.
- Integrar diretamente em branches ad hoc: rejeitada por não oferecer referência única.
- Criar branches curtas para mudanças estruturais de alto risco: permitida somente quando houver necessidade concreta e plano explícito.

## Consequências

- Toda tarefa inicia verificando o HEAD remoto de `main`.
- Toda entrega informa SHA do commit e compara com CI e produção.
- Não inferir que produção está atualizada porque `main` recebeu commit.
- Não usar force-push para corrigir divergência sem autorização explícita.

## Critérios de conformidade

- O repositório e branch de integração estão identificados na documentação.
- O commit de cada entrega pode ser rastreado até `main`.
- O SHA implantado é conferido separadamente.
