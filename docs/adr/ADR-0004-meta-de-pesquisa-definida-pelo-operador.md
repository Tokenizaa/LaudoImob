# ADR-0004 — Meta de pesquisa definida pelo operador

- **Estado:** Aceito
- **Data:** 2027-01-01
- **Origem:** decisão explícita do responsável pelo produto

## Contexto

Planos anteriores descreviam uma faixa fixa de 3–10 candidatos e valor padrão 5. Isso transforma um exemplo/configuração inicial em limite de produto e pode encerrar a pesquisa antes de alcançar a quantidade solicitada pelo operador.

## Decisão

A quantidade-alvo de comparáveis válidos para revisão é definida pelo operador no contexto do trabalho. Não existe teto universal de cinco ou dez candidatos e não se deve encerrar a busca por atingir um número fixo embutido no código.

A pesquisa deve continuar iterativamente, ampliando consultas, fontes habilitadas e abrangência mercadológica de maneira controlada, até:

1. alcançar a quantidade configurada de candidatos válidos para revisão; ou
2. esgotar as fontes/consultas/abrangências permitidas e registrar explicitamente a cobertura, tentativas, limites e motivo pelo qual a meta não foi atingida.

A meta representa candidatos elegíveis para revisão, não amostras automaticamente aprovadas. A pesquisa nunca relaxa critérios de qualidade, duplica unidades, inventa anúncios ou promove candidatos automaticamente para atingir a quantidade.

A expansão geográfica deve ser justificada pelo mercado relevante e pela tipologia; proximidade física isolada não prova equivalência mercadológica. Limites operacionais por fonte, orçamento, rate limit, tempo e segurança continuam válidos, mas devem resultar em estado de interrupção/esgotamento documentado, não em sucesso fictício.

## Alternativas consideradas

- Teto universal de cinco ou dez: rejeitado.
- Encerrar na primeira página ou primeira fonte: rejeitado.
- Relaxar validações para atingir a meta: rejeitado.
- Continuar sem limite de orçamento/segurança: rejeitado; limites controlados são necessários e precisam ser transparentes.

## Consequências

- A configuração deve aceitar a meta do operador e persistir seu valor por trabalho.
- Orquestração deve iterar enquanto houver estratégia/fontes permitidas e a meta não for alcançada.
- O resultado deve distinguir encontrados, válidos para revisão, rejeitados, duplicados, aprovados e amostras incorporadas.
- Relatório de cobertura deve indicar meta, progresso, fontes consultadas, expansão realizada e esgotamento.
- Documentos antigos que mencionam 3–10/default 5 ficam subordinados a esta decisão e devem ser corrigidos na próxima revisão do plano.

## Critérios de conformidade

- Teste com meta maior que dez prova que o fluxo não para artificialmente em cinco/dez.
- Teste de esgotamento demonstra parada explicada quando fontes permitidas terminam.
- Testes provam que duplicados, inválidos e rejeitados não contam para a meta.
- Nenhum critério de aprovação é relaxado para atingir a meta.
