# TOOLS — Ferramentas Autorizadas de onboarding_guide

Definidas em `src/agents/catalog.ts` e executadas somente pela camada central `src/lib/businessOperations.ts` e serviços oficiais `src/lib/dataService.ts`:

- `guideOnboarding`: gerar orientação contextual das etapas 1 a 7, detectar lacunas e sugerir preenchimento estruturado a partir de texto natural (sem gravar silenciosamente).
- `manageOrganization`: consultar e atualizar dados cadastrais permitidos da organização após confirmação de vínculo ativo.
- `manageClients`: criar, consultar, buscar e atualizar clientes e contratantes (PF/PJ), preservando independência em relação a proprietário e imóvel.
- `manageProperties`: criar, consultar, buscar e atualizar características de imóveis urbanos e rurais.
- `manageJobs`: criar, consultar e acompanhar avaliações e vistorias iniciais.
- `manageDocuments`: listar, classificar, vincular e identificar documentos pendentes.
- `trackWorkflowStatus`: resumir progresso, pendências, bloqueios e próximos passos.

## Restrições
- Antes da criação da organização (Etapa 1 pré-org), apenas `guideOnboarding` está permitido com token Firebase autenticado, sem acesso a dados de nenhuma organização.
- Proibido modificar permissões de membros, excluir registros sem confirmação explícita ou assumir responsabilidade técnica.
