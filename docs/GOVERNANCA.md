# Governança técnica e arquitetural — LaudoImob

**Status:** vigente  
**Data de instituição:** 2027-01-01  
**Repositório canônico:** `Tokenizaa/LaudoImob`  
**Branch de integração:** `main`  
**Registro do marco inicial:** [ESTADO_ATUAL_2027-01-01.md](ESTADO_ATUAL_2027-01-01.md)

## 1. Finalidade

Este documento institui o processo obrigatório para planejar, implementar, revisar e documentar mudanças no LaudoImob. Seu objetivo é reduzir decisões contraditórias, duplicação de módulos, reescritas desnecessárias, divergência entre código e documentação e alterações estruturais sem rastreabilidade.

A governança não paralisa correções. Correções urgentes podem seguir diretamente para implementação, mas devem registrar motivação, escopo, risco, testes e eventual ADR antes do merge ou, em emergência, imediatamente depois.

## 2. Hierarquia das fontes de verdade

Em caso de divergência, aplicar esta ordem:

1. **Estado efetivo do código na branch `main`**, migrations versionadas e configuração efetivamente implantada, cada qual dentro do seu domínio.
2. **ADRs aceitos**, para decisões arquiteturais e regras de governança. Se um ADR divergir do código, registrar a divergência; não presumir que a implementação esteja correta.
3. **Estado atual auditado**, com commit SHA, data/hora, evidências e limitações.
4. **Planos de execução e documentos dos módulos**, que descrevem intenção, sequência e critérios de aceite.
5. **Documentos históricos, relatórios antigos, prompts e notas**, úteis como evidência histórica, mas não como autorização automática para implementar.

Nenhum documento isolado prova que código foi implantado ou que uma operação foi executada. Diferenciar sempre: planejado, implementado, testado, migration aplicada, implantado, validado em produção e aceito.

## 3. Regras de mudança

Antes de alterar código, schema, fluxo ou infraestrutura, o responsável deve:

1. Identificar o domínio e a capacidade existente.
2. Pesquisar no repositório e na documentação por implementação, serviço, tabela, endpoint, componente, migration e ADR relacionados.
3. Descrever o comportamento atual com caminhos de arquivos e evidências.
4. Reutilizar o componente existente quando atender ao contrato; estender quando houver lacuna; substituir somente com justificativa e plano de transição.
5. Verificar impactos em consumidores, banco, RLS, APIs, agentes, UI, testes, documentação e deploy.
6. Definir critérios de aceite verificáveis antes de implementar.
7. Atualizar documentação e ADRs afetados na mesma entrega.

É proibido criar um segundo motor, catálogo, pipeline, cadastro ou fonte de persistência para contornar uma lacuna do primeiro sem ADR aceito que explique por que a arquitetura atual não pode ser estendida.

## 4. Quando um ADR é obrigatório

Criar ou atualizar ADR antes de implementar qualquer mudança que:

- introduza, remova ou substitua componente, serviço, módulo ou fonte de dados;
- altere contratos entre módulos, APIs, agentes ou sistemas externos;
- altere modelo de tenancy, autorização, RLS, identidade ou limites entre organizações;
- altere persistência, schema, migrations, retenção, histórico ou imutabilidade;
- altere fluxo de pesquisa, aprovação, cálculo, laudo, dossiê ou Quality Gate;
- introduza dependência, provedor, tecnologia, padrão arquitetural ou estratégia de integração;
- altere política de segurança, privacidade, licenciamento ou uso de fontes;
- mude regra de negócio com impacto transversal;
- substitua uma decisão arquitetural anterior.

Mudanças locais, reversíveis e sem impacto arquitetural não exigem ADR novo; ainda exigem testes e atualização documental pertinente.

## 5. Ciclo de vida de ADR

Estados permitidos:

- **Proposto:** decisão em discussão; não autoriza implementação estrutural.
- **Aceito:** decisão aprovada; orienta novas alterações.
- **Substituído:** existe ADR posterior que substitui explicitamente esta decisão.
- **Rejeitado:** decisão analisada e não adotada.
- **Obsoleto:** deixou de se aplicar; manter registro e motivo.

ADRs aceitos são registros históricos imutáveis em intenção. Corrigir erro factual por nova revisão documentada ou criar ADR substituto; não reescrever silenciosamente a decisão original.

Numeração sequencial `ADR-NNNN`, sem reutilização. Um ADR deve conter: título, estado, data, contexto, decisão, alternativas consideradas, consequências, riscos, implementação, critérios de conformidade, referências e ADRs relacionados.

## 6. Documentação obrigatória por entrega

Toda entrega deve atualizar, conforme o impacto:

- [Estado atual](ESTADO_ATUAL_2027-01-01.md): somente quando o marco auditado mudar;
- ADR: quando houver decisão arquitetural;
- índice do núcleo técnico e documento do módulo afetado;
- plano de execução: estado de cada item, evidência e pendência;
- migrations e runbook: quando houver mudança de banco/operação;
- testes: novos contratos, regressões e casos negativos.

O registro de entrega deve informar: objetivo, escopo, arquivos, decisão aplicável, migration (criada/aplicada/pendente), testes e resultados, CI, SHA de `main`, deploy e SHA implantado, health check, riscos e pendências. Campo não verificado deve ser escrito como **não verificado**, nunca inferido.

## 7. Política de branches e integração

- `main` é a branch canônica e a referência de integração.
- Não abrir branches paralelas por conveniência. Exceções exigem justificativa, prazo e plano de integração.
- Não considerar commit local, remoto, CI e produção como o mesmo estado sem comparar SHAs.
- Antes de escrever, conferir HEAD de `main`; depois da escrita, conferir o novo commit.
- Não fazer force-push para resolver divergência de histórico sem autorização e plano explícitos.
- Evitar commits fragmentados de documentação para a mesma entrega; agrupar alterações coerentes em uma unidade revisável sempre que a ferramenta permitir.

## 8. Política de banco e infraestrutura

- Toda alteração estrutural de banco exige migration versionada, revisão de compatibilidade, política RLS, plano de rollback/recuperação e evidência de aplicação.
- Nunca afirmar que uma migration foi aplicada apenas porque existe no repositório.
- Não executar DDL estrutural, limpeza ou alteração destrutiva em produção sem autorização explícita e validação do escopo.
- Não criar tabela/coluna/RPC duplicada antes de inventariar as estruturas existentes.
- Segredos permanecem no servidor e nunca são registrados em documentação, logs ou exemplos.

## 9. Regras específicas do domínio imobiliário

- Pesquisa, chat e interface devem usar o mesmo pipeline oficial, não implementações paralelas.
- A meta de comparáveis é configurada pelo operador. A pesquisa amplia a busca de forma controlada até atingir a meta de candidatos válidos para revisão ou documentar o esgotamento das fontes. Não existe teto universal de cinco ou dez.
- Candidato não é amostra aprovada. Somente candidato elegível, com evidência, proveniência íntegra e decisão profissional auditada pode ser incorporado.
- O motor de cálculo valida a procedência independentemente da interface.\n- No Catálogo Metodológico, reconhecimento de ressalva profissional nunca substitui critério normativo aprovado e fonte técnica primária verificada; a decisão é bloqueada no código e no banco quando esse requisito não está satisfeito.\n- A Biblioteca Jurídica pode fundamentar análise jurídica isolada ou compor fundamentação combinada, mas não substitui a norma técnica primária exigida para liberar método avaliatório.
- Oferta, transação confirmada, cadastro fiscal, estatística agregada, referência territorial e documento fornecido são naturezas distintas.
- Dados ausentes não são inferidos silenciosamente. Dados DEMO/sintéticos nunca alimentam avaliações reais.
- Fonte bloqueada, não autorizada ou sem condições verificadas permanece inativa; não contornar login, CAPTCHA, paywall, robots ou mecanismos anti-bot.
- Cliente → Projeto → Imóvel → Trabalho técnico é o fluxo de domínio. Registros operacionais devem respeitar a organização contratante e seu isolamento.

## 10. Gates mínimos para encerrar uma entrega

Uma entrega só pode ser declarada concluída quando os gates aplicáveis estiverem evidenciados:

1. **Código:** diff revisado e consumidores mapeados.
2. **Dados:** schema/migration/RLS e compatibilidade verificados.
3. **Testes:** unitários, integração, regressão e E2E quando aplicável.
4. **CI:** execução concluída e associada ao SHA.
5. **Deploy:** ambiente, branch e SHA implantado identificados.
6. **Operação:** health check/logs e comportamento relevante verificados.
7. **Documentação:** estado, plano e ADR atualizados.
8. **Aceite:** critérios objetivos cumpridos; pendências e limitações declaradas.

Compilação verde não equivale a aceite funcional. Deploy READY não equivale a fluxo autenticado aprovado.

## 10.1 Aceite e ativação operacional de módulos

O aceite arquitetural/documental e a ativação operacional são estados distintos e devem ser registrados separadamente. Quando código, schema, políticas, testes e documentação de um módulo estiverem concluídos e aprovados, mas uma dependência externa impedir temporariamente a execução em produção (por exemplo, limite de builds, crédito ou indisponibilidade de provedor), registrar o módulo como **implementação concluída/aceita** e manter um **gate operacional de ativação** com passos, métricas e evidências pendentes. Não reabrir a arquitetura nem repetir auditorias já aprovadas apenas por esse bloqueio. Também não declarar a ativação produtiva concluída sem deployment no SHA correto, execução real e validação funcional.

Para a Biblioteca de Conhecimento, o gate de ativação é: deployment do código aprovado; chamada NVIDIA real; execução do worker; backfill apenas dos fragmentos elegíveis; contagens persistidas; consultas semânticas técnica e jurídica com recuperação híbrida, proveniência e filtros de licença. Itens em revisão e duplicados não podem ser processados para satisfazer a meta. Mudanças futuras de modelo, dimensão, provedor, persistência ou política de licença exigem revisão do ADR-0006.

## 11. Como iniciar qualquer nova tarefa

Toda tarefa estrutural começa por uma resposta curta e rastreável:

- **Capacidade existente:** onde está e como funciona.
- **Lacuna comprovada:** o que falta, com evidência.
- **Decisão aplicável:** ADR existente ou novo ADR necessário.
- **Mudança mínima:** o que será alterado e o que não será alterado.
- **Aceite:** como será provado.
- **Documentação:** quais arquivos serão atualizados.

Se a capacidade já existir, não criar outra. Se o requisito estiver ambíguo, esclarecer antes de codificar. Se houver conflito documental, registrar e resolver a fonte conflitante antes de ampliar a arquitetura.

## 12. Índices

- [Índice documental](INDICE.md)
- [Registro de ADRs](adr/README.md)
- [Marco técnico de 01/01/2027](ESTADO_ATUAL_2027-01-01.md)
- [Núcleo técnico determinístico](NUCLEO_TECNICO_DETERMINISTICO.md)
- [Plano de fechamento da pesquisa](PLANO_FECHAMENTO_INTEGRACAO_PESQUISA_2027-01-01.md)
