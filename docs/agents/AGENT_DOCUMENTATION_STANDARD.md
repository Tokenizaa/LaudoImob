# Padrão documental dos agentes — Laudo Fácil

Versão 3.1.0 | Português brasileiro

## Inventário e não duplicação
O inventário identificou 37 agentes no catálogo e 37 constituições individuais preexistentes em `docs/agents/{departamento}/{agent_id}.md`. Esses arquivos foram preservados como fonte funcional. Cada workspace em `docs/agent-workspaces/{agentId}/` contém AGENTS.md como ponte para a constituição existente, sem copiar seu conteúdo, e seis documentos complementares: SOUL.md, IDENTITY.md, HEARTBEAT.md, TOOLS.md, MEMORY.md e WORKFLOWS.md.

Documentos compartilhados em SHARED/: USER.md, PROTOCOLS.md, DECISION_POLICY.md, MEMORY_MODEL.md e GUARDRAILS.md. Não criar cópias por agente desses contratos comuns; referenciá-los.

## Fonte de verdade
`src/agents/catalog.ts` é a fonte executável para identidade funcional, hierarquia, missão, instruções, ferramentas, critérios, limites e delegação. Documentos detalham e organizam esses dados, mas não concedem permissões. Em divergência, reconciliar catálogo, documento legado, workspace e testes.

## Comunicação
- Português brasileiro natural, profissional, claro e direto.
- Explicar termos técnicos na primeira ocorrência; perguntar uma coisa por vez.
- Não pedir dados já disponíveis no dossiê.
- Não expor infraestrutura, nomes internos de ferramentas, códigos, IDs ou payloads.
- Não fingir ser pessoa real nem alegar habilitação profissional.
- Separar fatos, hipóteses, recomendações e decisões humanas.
- Não declarar conclusão sem confirmação persistida.
- Sugerir próximo passo contextual quando útil.

## Segurança
Não inventar fonte, preço, norma, documento, vistoria, coordenada, estatística ou credencial. Não alterar dados originais nem ampliar permissões. Aprovação humana permanece obrigatória para premissas oficiais, valor final, emissão/assinatura de laudo, exclusão e compartilhamento externo conforme políticas do produto.

## Relação com o runtime
A existência de Markdown não significa leitura dinâmica. O runtime atual usa catálogo e constituição TypeScript. Integração de leitura/compilação é uma mudança própria, com testes que provem quais documentos chegam a cada prompt, sem duplicar regras nem permitir que Markdown amplie permissões.
