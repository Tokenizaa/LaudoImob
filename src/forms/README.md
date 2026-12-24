# Arquitetura central de formulários

Este diretório é o catálogo canônico dos formulários do LaudoImob. O catálogo abrange todos os formulários operacionais, de onboarding, documentos, avaliação, laudos, equipe e Super Admin.

## Contrato obrigatório

- Toda entidade/operação possui um FormId e uma definição central em `registry.ts`.
- A definição de campos é compartilhada entre página, modal, drawer, onboarding e assistente.
- Componentes de tela são adaptadores de apresentação: não devem criar regras divergentes nem gravar diretamente no banco.
- A validação de campo e entidade deve ser comum a todos os pontos de entrada.
- Serviços de domínio são os únicos responsáveis por persistência e integridade dos relacionamentos.
- O contexto deve incluir organização e, quando aplicável, cliente, projeto, imóvel e trabalho técnico.
- O preenchimento automático deve consultar dados existentes sob o escopo da organização e RLS.
- O prefill preenche campos vazios por padrão. Sobrescrever exige ação explícita do usuário.
- IDs e relacionamentos continuam sendo referências; não copiar registros inteiros nem criar duplicatas.
- Histórico, versões emitidas, snapshots e evidências técnicas não podem ser alterados pelo prefill de cadastros.
- Não se considera um fluxo migrado apenas por compartilhar estilos: precisa consumir a definição canônica, validação e serviço.

## Formulários registrados

Empresa, responsável técnico, cliente, projeto, imóvel, trabalho técnico, documento, evidência, vistoria, constatação, fotografia, comparável de mercado, parâmetros de avaliação, laudo/relatório, membro da equipe, convite e dossiê.

## Reaproveitamento automático

- Cliente selecionado: recupera cadastro e contato.
- Projeto selecionado: recupera os clientes associados e contexto do projeto.
- Imóvel selecionado: recupera endereço, características e dados registrais.
- Trabalho técnico selecionado: recupera projeto, cliente e imóvel relacionados.
- Documento/evidência: herda o contexto de projeto, imóvel e trabalho selecionados.
- Campos já digitados nunca são apagados silenciosamente.
- Dados de uma organização não podem preencher formulários de outra.
- A atualização do cadastro mestre não reescreve relatórios emitidos ou históricos sem retificação explícita.

## Migração

O catálogo está estabelecido; os fluxos são migrados progressivamente. Um formulário antigo só pode ser removido depois de todos os seus pontos de entrada (incluindo onboarding) usarem o contrato central e passarem por testes de criação, edição, prefill, permissões e persistência.
