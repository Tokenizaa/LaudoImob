# Fase 2 — Inventário de dependências e contraprova

**Data:** 27/12/2026  
**Branch:** `main`  
**Commit de referência deste inventário:** `f0636af6e987d6572959c764bbfa76c8e730a5d4`

## 1. Contagem atual do repositório

Árvore Git consultada diretamente no commit de referência:

| Área | Quantidade |
|---|---:|
| Arquivos/caminhos versionados | 716 |
| Arquivos sob `src/` | 259 |
| Componentes React | 47 |
| Motores em `src/engine/` | 6 |
| Módulos em `src/server/` | 26 |
| Testes unitários em `src/__tests__/` | 39 |
| Specs E2E em `tests/e2e/` | 16 |
| Migrations Supabase | 71 |

A Fase 1 registrou 802 caminhos em um commit anterior. Antes das alterações de código desta execução, a árvore consultada em `main` já tinha 717 caminhos. Portanto, a diferença de contagem antecede a limpeza atual e precisa ser reconciliada com o histórico entre os dois baselines; não será atribuída artificialmente à Fase 2.

## 2. Aplicação e navegação

- `src/App.tsx` continua sendo o ponto central de autenticação, carregamento do tenant, seleção de telas e composição do dashboard.
- A navegação empresarial continua baseada em estado React (`nav`, `selectedJob`, `selectedProperty` e contexto do cliente/projeto), dentro da rota privada `/app`.
- `src/lib/navigation.ts` define os destinos do dashboard empresarial.
- `src/lib/platformNavigation.ts` define agora somente destinos de administração SaaS.
- `src/components/SuperAdminWorkspace.tsx` mantém a gestão global de empresas, usuários, convites, financeiro, agentes, execuções e auditoria. As telas próprias de usuários, convites e agentes foram completadas; antes, seus destinos apareciam na navegação, mas caíam na visão geral sem conteúdo específico.
- Os componentes `PlatformProjectsView.tsx` e `PlatformClientsView.tsx` foram removidos, assim como seus destinos de navegação e links internos.
- Métricas agregadas de projetos, clientes, imóveis e trabalhos podem continuar na visão geral global; não são CRUDs paralelos.

### 2.1. Operação empresarial preservada nesta fase

O dashboard empresarial atual permanece como a única superfície operacional até que a Fase 3 entregue a substituição por domínios. Permanecem ativos e conectados ao dashboard:
- `ClientsView`, `PropertiesView`, `JobsListView`, `JobDetailView`.
- `PropertyDossierView`, `DocumentCenterView`.
- `InspectionWorkspace`, `ValuationWorkspace`, `ReportWorkspace`.
- Fluxos de criação/onboarding, pesquisa de mercado, evidências, documentos e dossiê.

Não se deve remover esses componentes isoladamente enquanto `App.tsx` e os serviços empresariais ainda dependem deles. A substituição ocorrerá de forma coordenada na Fase 3.

## 3. Serviços e servidor

### 3.1. Serviços compartilhados e operacionais

- `src/lib/dataService.ts` centraliza leitura/escrita de clientes, imóveis, trabalhos, documentos, evidências, modelos, auditoria, demonstração e partes do fluxo empresarial. É um ponto de acoplamento importante; não deve ser apagado como se fosse exclusivamente legado.
- `src/lib/dbMappers.ts` contém conversões genéricas entre nomes de colunas SQL e propriedades TypeScript.
- `src/lib/rbac.ts`, `src/lib/supabase.ts`, `src/lib/fileStorage.ts`, `src/lib/governance.ts` e `src/lib/offlineSync.ts` são infraestrutura compartilhada ou transversal.
- `src/lib/platformNavigation.ts` e `SuperAdminWorkspace.tsx` pertencem à administração global e devem permanecer.

### 3.2. Rotas Express identificadas

O servidor `server.ts` contém rotas para:
- Saúde e configuração.
- Chat da plataforma.
- Assistência de IA, provedores e recuperação RAG.
- Pesquisa de mercado, geocodificação e dados demonstrativos.
- Extração de documentos.
- Catálogo, execução, chat e documentos de agentes.
- Biblioteca técnica e biblioteca jurídica.

Essas rotas estão concentradas em um único arquivo, mas os handlers e serviços estão parcialmente separados em `src/server/`. A limpeza deve preservar integralmente os endpoints de conhecimento, jurídico, agentes, autenticação e saúde. Endpoints de pesquisa/extração só poderão ser removidos depois de identificar se continuam sendo usados pelo dashboard empresarial preservado.

## 4. Motores técnicos a documentar antes da substituição

Há seis arquivos em `src/engine/`:

| Arquivo | Responsabilidade observada | Testes de referência |
|---|---|---|
| `valuationEngine.ts` | Homogeneização por fatores, regressão, métodos evolutivo, involutivo e capitalização, hash de entrada e formatação | `valuationEngine.test.ts` |
| `marketResearchEngine.ts` | Normalização, classificação de tipologia, critérios de busca, distância, deduplicação, pontuação e reconciliação de amostras | `marketResearch.test.ts`, `marketResearchOrchestration.test.ts`, `marketResearchPersistence.test.ts` |
| `dossierIntelligence.ts` | Campos adaptativos, plano de raio, suficiência de localização, fingerprint, completude e prontidão para emissão | `progressiveDossier.test.ts`, `onboardingGuideAndOperations.test.ts` |
| `deterministicReportComposer.ts` | Composição determinística das seções e ledger de proveniência do laudo | `deterministicReportComposer.test.ts` |
| `reportPdfEngine.ts` | Renderização do laudo técnico em PDF | `dossierAndExports.test.ts`, testes E2E de relatório |
| `dossierExportEngine.ts` | Organização de documentos, ZIP do dossiê e PDF consolidado | `dossierAndExports.test.ts` |

Esses motores ainda são usados pelo produto atual. Não serão apagados na Fase 2 enquanto forem necessários para a operação empresarial preservada. Seus contratos, fórmulas, validações, entradas, saídas e fixtures serão registrados antes da substituição na Fase 3. Não há autorização para transportar código automaticamente para a nova arquitetura.

## 5. Super Admin e segurança do tenant

### 5.1. Comportamento RLS existente

A migration inicial `20261223060642_20261222000002_rls_and_rbac.sql` define `public.is_superadmin()`. Os helpers `is_active_org_member`, `has_org_role` e `has_org_permission` retornam verdadeiro para Super Admin antes de verificar a associação empresarial.

Isso confirma que o Super Admin possui privilégio global no banco. O contexto de suporte seleciona a empresa que será atendida na interface, mas não reduz o privilégio global concedido à identidade Super Admin pelas políticas atuais. Portanto:
- As consultas do dashboard devem continuar filtradas pelo `organization_id` selecionado.
- O modo de suporte não deve ser apresentado como isolamento de segurança entre tenants.
- O isolamento entre empresas continua obrigatório para usuários empresariais comuns.
- A auditoria deve registrar o ator Super Admin e a empresa-alvo.

### 5.2. Implementação de suporte registrada

- A ficha de cada empresa oferece **Acessar painel da empresa**.
- O acesso carrega a organização pelo serviço existente e mantém a identidade do Super Admin.
- A interface empresarial é aberta com papel de UI `admin`, sem criar vínculo em `organization_members`.
- A faixa de suporte identifica a empresa e permite retornar à visão global.
- O início e o fim exigem inserção de eventos em `audit_logs`; se a inserção falhar, a transição não ocorre.
- O identificador da sessão é associado ao contexto de auditoria do `dataService`, prefixando com `[SUPORTE <id>]` os eventos emitidos por chamadas a `logAudit`.
- O contexto é limpo ao sair da sessão ou ao encerrar a autenticação.

**Primeira contraprova das escritas diretas:** no dashboard empresarial, foram localizadas escritas diretas em `ClientsView.tsx` (projetos, vínculos de cliente, vínculos de imóvel e trabalho) e `JobCreationOnboarding.tsx` (criação de projeto, vínculo do cliente e vínculo do imóvel). Foram adicionados eventos `logAudit` nesses caminhos, que agora recebem o prefixo da sessão de suporte. Os demais fluxos de persistência revisados passam pelo `dataService`, que já emite eventos de auditoria em suas operações principais.\n\n**Auditoria administrativa global:** as mutações de empresas, usuários, papéis empresariais, agentes, convites, assinaturas e cobranças usam um registrador comum para `platform_audit_logs`. A interface diferencia a alteração aplicada de uma falha no registro de auditoria.\n\n**Limite conhecido:** `logAudit` é best-effort para operações empresariais normais e captura falhas sem interromper a mutação. A correlação por sessão melhora a rastreabilidade das mutações que já chamam essa função, mas não prova que toda escrita direta em rotas de servidor, agentes ou componentes ainda não revisados esteja auditada. A auditoria de escritas restantes continua pendente.

## 6. Preservação do banco e arquivos

Não foi executada alteração de schema, exclusão de tabela, limpeza de bucket ou remoção de dados. As 71 migrations históricas permanecem. As bibliotecas técnica/jurídica, documentos originais, chunks, fontes, arquivos de agentes e demais objetos de Storage permanecem fora do escopo de exclusão desta etapa.

## 7. Próximas ações verificáveis

1. Concluir o inventário de escritas diretas nas rotas de servidor, agentes e componentes restantes, validando cobertura de auditoria.
2. Registrar os contratos de cálculo, pesquisa, inspeção, PDF e dossiê com fixtures e resultados de referência.
3. Concluir a contraprova de todos os caminhos de mutação global e empresarial, inclusive rotas de servidor e agentes, sem reintroduzir CRUD operacional paralelo.
4. Executar E2E real do Super Admin: entrar em empresa, abrir dashboard, consultar registros, executar uma manutenção controlada, conferir auditoria e retornar.
5. Continuar a limpeza de dependências órfãs e endpoints sem consumidores comprovados.
6. Manter build, lint e testes verdes a cada lote.


## Atualização de segurança — 27/12/2026

A sessão de suporte do Super Admin agora é persistida e validada no banco. A autorização é vinculada ao usuário autenticado, à empresa específica e ao prazo de 60 minutos. As funções `has_org_permission`, `has_org_role` e `is_active_org_member` não concedem mais bypass global ao Super Admin. Políticas RLS de tabelas com `organization_id` foram ajustadas; Storage empresarial respeita o mesmo escopo. Mutações durante suporte geram auditoria global por trigger, inclusive escritas diretas.

Testes transacionais confirmaram negação sem sessão, acesso apenas ao tenant selecionado, negação de outro tenant, recuperação da sessão, revogação no encerramento e registro de auditoria. A transação de teste foi revertida, sem deixar alteração nos dados operacionais.

A área Super Admin mantém capacidades globais administrativas necessárias: organizações, perfis, gestão de membros, convites da plataforma, financeiro, catálogo global de agentes e auditoria. Essas permissões não concedem leitura ou escrita irrestrita aos dados operacionais das empresas.


## Complemento de validação — 27/12/2026

A verificação final do suporte foi repetida com `SET LOCAL ROLE authenticated`, e não apenas com uma simulação em contexto administrativo. O teste confirmou leitura real via RLS, escopo restrito à empresa da sessão, ausência de leitura na segunda empresa, restauração da sessão pelo RPC e revogação após encerramento. Uma mutação de teste foi auditada pelo trigger e revertida em transação.

Os helpers internos de autorização agora residem no schema `private`, fora dos schemas expostos pelo PostgREST. As funções públicas de autorização são wrappers `SECURITY INVOKER`. Os helpers internos não podem ser chamados como RPC público.


## Atualização de reconciliação — 29/12/2026

A reconciliação da interface confirma que a operação empresarial ativa é composta pelo dashboard e pela entrada única de Operação; os destinos desktop legados de Clientes, Imóveis, Trabalhos técnicos e Central de Documentos não devem reaparecer como páginas independentes nesta etapa. O menu mobile mantém os cinco atalhos previamente definidos.

O Super Admin não deve listar registros individuais de clientes, projetos ou trabalhos na ficha global da empresa. A ficha mantém apenas dados administrativos da organização e direciona a inspeção operacional ao botão **Acessar painel da empresa**, que inicia o contexto de suporte com tenant explícito, autorização server-side e auditoria.

Alterações verificadas:
- `src/App.tsx`: removidas chaves de navegação para CRUDs operacionais globais aposentados.
- `src/components/SuperAdminWorkspace.tsx`: removidas prévias/listas globais de projetos, clientes e trabalhos na ficha empresarial; adicionado direcionamento explícito para o painel em sessão de suporte.
- `src/lib/navigation.ts`: sidebar desktop reduzida às entradas de domínio que possuem superfície ativa nesta fase.
- `src/__tests__/navigationAndDossierContext.test.ts`: teste atualizado para impedir regressão dos destinos legados.
- `src/types/domain.ts` e `src/server/ragEngine.ts`: contrato de tipo e classificação de modo híbrido RAG corrigidos conforme o provedor real, para restaurar CI.

**Validação:** GitHub Actions `52559963756` aprovado no commit `af9179e62cfab0528f330c40afdd6960afba0669`: TypeScript, 40 arquivos/343 testes e build Vite aprovados.

**Não concluído:** a árvore de imports/consumidores dos componentes e endpoints legados ainda precisa de contraprova completa; E2E autenticado ainda não foi executado; produção ainda não contém o commit mais recente. Nenhuma remoção de código, dados ou serviços será classificada como segura sem essa contraprova.


## Atualização de dependências e consumidores — 29/12/2026

### Superfícies antigas comprovadamente sem consumidores ativos

Após conferir imports da aplicação, componentes ativos e testes, foram removidos os seguintes componentes da operação legada:
- `AssistantPanel.tsx`
- `InspectionWorkspace.tsx`
- `MarketResearchPanel.tsx`
- `PropertyDossierView.tsx`
- `PropertyMarketResearchSection.tsx`
- `ReportWorkspace.tsx`
- `ValuationWorkspace.tsx`

`TemplatesLibraryView.tsx` foi preservado: `SettingsView.tsx` continua consumindo essa biblioteca. Motores e serviços compartilhados foram preservados; a remoção das telas não autoriza apagar regras determinísticas, RAG, agentes ou infraestrutura utilizada por outros domínios.

### Rotas HTTP aposentadas

As rotas abaixo não tinham consumidores ativos fora das telas legadas removidas e agora retornam 404:
- `GET/POST /api/ai/providers`
- `POST /api/ai/assist`
- `POST /api/rag/retrieve`
- `GET/POST /api/market/providers`
- `POST /api/market/search`

O teste `apiRoutesAudit.test.ts` verifica explicitamente o 404 dessas rotas. Permanecem ativas e protegidas as rotas de análise de modelo, pesquisa automática, geocodificação, demonstração, agentes, documentos, conhecimento e inteligência institucional. O motor RAG permanece disponível para uso interno dos agentes.

### Super Admin: contrato de dados

O componente `SuperAdminWorkspace.tsx` consome agora `get_platform_overview_secure()`, que retorna apenas:
- métricas agregadas globais e por organização;
- organizações e seus dados administrativos;
- usuários e vínculos de equipe;
- catálogo global de agentes;
- auditoria global e atividade da plataforma.

O RPC não retorna linhas operacionais de clientes, imóveis, projetos, trabalhos, laudos ou documentos. A função foi verificada com identidade Super Admin, identidade comum e sem autenticação; ACL nega execução a `anon`. O RPC legado `get_platform_overview()` continua temporariamente disponível para compatibilidade com o frontend antigo até a publicação da nova versão; deve ser substituído/removido imediatamente após o deploy.

### Validação

GitHub Actions `52563716046`: TypeScript, 40 arquivos/342 testes e build Vite aprovados. Os testes Playwright foram atualizados para a navegação atual, mas ainda não foram executados com autenticação real. A produção não recebeu a versão atual porque a Vercel recusou novo deployment por limite diário de API no plano Free.


Commits de remoção verificados: `a9d8b2abe7a469ba61ef35885b0557fb01b85c61` (componentes legados) e `3078583e619653b3a1b74663b0ec17eeb6721eee` (rotas HTTP sem consumidores ativos). A suíte E2E foi realinhada no commit `d1794554f857bdadf913a6851bb23c2fd2ef15da`.


### RLS e RPC seguro — verificação final desta etapa

O RPC `get_platform_overview_secure()` está aplicado como `SECURITY DEFINER` com `search_path = ''`, referências qualificadas e guarda `auth.uid() + is_superadmin()`. A execução é negada a `anon`, usuários comuns e chamadas sem autenticação; Super Admin autenticado recebe apenas organizações, usuários, vínculos, agentes, auditoria e contagens agregadas. O teste com `SET ROLE authenticated` confirmou os totais reais e as contagens por empresa.

A leitura direta das tabelas operacionais por Super Admin sem sessão de suporte retorna zero linhas para projetos, clientes, imóveis, trabalhos, laudos e documentos. Não foi criada política de SELECT global para essas tabelas. O acesso detalhado continua restrito ao contexto de suporte com tenant selecionado.

Migração de endurecimento: `20261229163100_harden_secure_platform_overview_definer` (commit `80ccc2a2f2437c32cb035c3a2e4038c203b82f3c`). CI: `52564487151`, 40 arquivos e 342 testes aprovados, TypeScript e build aprovados.

## Atualização — retirada do RPC global legado (29/12/2026)

A observação anterior de que `get_platform_overview()` permanecia temporariamente disponível foi superada após a publicação do frontend que usa exclusivamente `get_platform_overview_secure()`.

- Produção verificada: deployment `dpl_B53DhSk2Axwmptv46TRCkm53T3Qw`, commit `e20848f8e9a16d27cc03cb5e23cf9fad60872594`, estado `READY`.
- A versão publicada de `SuperAdminWorkspace.tsx` chama somente `get_platform_overview_secure`.
- Não havia dependências registradas em `pg_depend` para a função legada.
- Migração aplicada e versionada: `20261229171747_drop_legacy_platform_overview_rpc.sql`.
- Consulta pós-migração confirmou que `public.get_platform_overview()` não existe mais.
- A função segura permanece com `SECURITY DEFINER`, `search_path = ''`, execução negada a `anon` e permitida a `authenticated`.
- Nenhuma tabela, dado operacional, bucket ou objeto foi removido.

A execução E2E autenticada do Super Admin/suporte continua pendente; os specs Playwright estão preparados, mas precisam de uma sessão e credenciais de teste autorizadas para produzir evidência real.
