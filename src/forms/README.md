# Arquitetura central de formulários

Este diretório é a fonte única de contratos, definições e regras compartilhadas de formulários do LaudoImob.

## Regras de arquitetura

1. Uma entidade possui uma definição canônica. Telas diferentes podem escolher página, modal, drawer ou etapa de onboarding, mas não podem manter regras divergentes.
2. Os formulários não implementam persistência diretamente. Eles chamam serviços de domínio existentes em `src/lib/dataService.ts` ou serviços especializados.
3. A validação de um campo/entidade deve ser compartilhada entre todos os pontos de entrada.
4. Relacionamentos devem ser validados no serviço e no banco, não apenas pela seleção visual.
5. O contexto do formulário carrega a organização e os relacionamentos ativos (cliente, projeto, imóvel e trabalho técnico).
6. O reaproveitamento de dados consulta registros existentes e preenche somente campos vazios por padrão. Nunca deve substituir silenciosamente o que o usuário já digitou.
7. IDs e vínculos são preservados como referências; dados técnicos históricos e versões emitidas não são alterados por um simples reaproveitamento de cadastro.
8. Nenhum fluxo pode contornar RLS, permissões ou isolamento entre organizações para localizar dados a preencher.
9. Um formulário pode expor um subconjunto contextual de campos, mas a definição e as regras continuam pertencendo ao contrato canônico.
10. A migração é progressiva: cada fluxo antigo só é removido depois que todos os seus consumidores usam a definição compartilhada e os testes de regressão passam.

## Ordem de migração

- Núcleo e cliente: cadastro, onboarding inicial e criação de trabalho.
- Projeto: fluxo operacional da empresa e vínculo com cliente(s).
- Imóvel: cadastro, modal contextual, onboarding e dossiê.
- Trabalho técnico: onboarding, criação contextual e edição.
- Documentos, evidências e dossiê.
- Vistoria, constatações, fotografias, pesquisa, cálculo e laudo.
- Empresa, responsável técnico, equipe, convites e Super Admin.

## Reaproveitamento de dados

- Selecionar um cliente existente preenche seus dados cadastrais nos campos vazios.
- Selecionar um projeto recupera seus clientes relacionados e o contexto de trabalho.
- Selecionar um imóvel recupera endereço, características e dados registrais já cadastrados.
- Selecionar um trabalho técnico recupera cliente, projeto e imóvel vinculados.
- Alterar uma seleção não apaga dados digitados: a atualização automática só preenche campos vazios, salvo ação explícita de substituir.
- O sistema deve deixar claro quando os dados vieram de um cadastro existente e oferecer navegação para consultar/editar a origem.
- A edição de um cadastro de origem não deve reescrever snapshots, relatórios emitidos ou registros históricos sem uma operação explícita de retificação.

## Estado atual

O registro central e os utilitários de reaproveitamento estão estabelecidos. A migração visual e de validação dos fluxos será feita por entidade; não declarar um fluxo migrado até que ele consuma o contrato central e tenha testes cobrindo criação, edição, prefill e isolamento por organização.
