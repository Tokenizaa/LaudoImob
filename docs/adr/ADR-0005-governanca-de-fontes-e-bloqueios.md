# ADR-0005 — Governança de fontes e bloqueios fail-closed

- **Estado:** Aceito
- **Data:** 2027-01-01

## Contexto

O catálogo de fontes e os coletores precisam refletir a mesma política operacional. Uma fonte marcada como bloqueada não pode continuar sendo consultada por um coletor genérico ou fallback. A existência de uma página acessível não comprova licença de reutilização nem autorização para coleta em escala.

## Decisão

O catálogo governado de fontes é a autoridade para selecionar provedores ativos. Cada fonte deve registrar, no mínimo, natureza dos dados, forma de acesso, status operacional, limitações, cobertura, termos/licença revisados, campos disponíveis e versão do adaptador.

Fonte com status bloqueado, não autorizada, indisponível ou não configurada não pode ser chamada em runtime. O comportamento é fail-closed: não substituir silenciosamente por busca irrestrita, outro domínio ou técnica de bypass.

É proibido contornar login, CAPTCHA, paywall, robots, limites ou mecanismos anti-bot. Uma página pública ou endpoint acessível é apenas evidência técnica de acesso; a política de uso e reutilização ainda precisa ser verificada.

No marco de 01/01/2027, Imovelweb está desabilitado/bloqueado no coletor ativo; sua compatibilidade de parser para fixtures não equivale a provedor habilitado. QuintoAndar e Chaves na Mão não devem ser declarados homologados apenas por terem adaptadores ou páginas acessíveis: exigem aceite de acesso, termos, contrato de extração, cobertura e testes.

## Alternativas consideradas

- Permitir que qualquer coletor consulte qualquer domínio: rejeitada.
- Fallback automático para busca irrestrita: rejeitado.
- Tratar HTTP 200 como autorização: rejeitado.
- Manter parser legado em fixtures, mas sem execução runtime: permitido para compatibilidade de testes.

## Consequências

- Catálogo e lista de provedores ativos devem ter teste de consistência.
- Fonte bloqueada não pode ser invocada por nenhum caminho.
- Mudança de status requer evidência, revisão e atualização da documentação.
- A habilitação de uma fonte exige ficha e aceite individual.

## Critérios de conformidade

- Testes provam que provedores bloqueados não são chamados.
- Nenhum candidato entra sem fonte allowlisted e habilitada.
- Cada fonte ativa tem termos/licença e limites documentados.
- Falha de fonte é registrada como falha/esgotamento, nunca como sucesso simulado.
