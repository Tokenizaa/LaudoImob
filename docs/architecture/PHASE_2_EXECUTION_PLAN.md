# Fase 2 — Desmontagem controlada da operação legada

**Status:** em execução  
**Repositório:** `Tokenizaa/LaudoImob`  
**Branch de trabalho:** `main`  
**Commit-base reconciliado em 27/12/2026:** `ab7efe13ad1448c2570e621fd828db0de022efb2`

## 1. Objetivo

Retirar da aplicação ativa a implementação operacional antiga e preparar uma base limpa para a reconstrução por domínios na Fase 3. A Fase 2 não é uma reforma visual, não é uma migração de banco e não cria uma segunda aplicação paralela.

A remoção será feita por dependência, com validação a cada conjunto de alterações. Código legado não será mantido como camada de compatibilidade. Antes de remover capacidades críticas, serão registrados seus contratos funcionais, regras determinísticas, entradas, saídas e fixtures que deverão orientar a reconstrução.

## 2. Decisão obrigatória: Super Admin permanece

O Super Admin é uma área permanente de administração SaaS. O operador global administra a plataforma e as empresas contratantes. Não será removido, rebaixado a administrador de empresa nem misturado com a operação cotidiana de uma organização.

### 2.1. Capacidades globais que devem permanecer

- Visão geral da plataforma.
- Empresas contratantes: cadastro, consulta, ativação, suspensão e manutenção.
- Usuários e equipes, com gestão global de acesso.
- Convites e licenças.
- Financeiro, planos, assinaturas e pagamentos registrados.
- Catálogo de agentes, departamentos, execuções e aprovações globais.
- Administração do conhecimento institucional compartilhado.
- Auditoria global.
- Indicadores de uso e saúde da plataforma.

A gestão global não manterá CRUD paralelo de clientes, projetos, imóveis, trabalhos, laudos ou documentos operacionais. Para consultar esses registros, o Super Admin abrirá o domínio Operação existente, com contexto de empresa explicitamente selecionado e autorização de plataforma.

### 2.2. Acesso de suporte à empresa

Na ficha/cartão de cada empresa contratante haverá a ação **Acessar painel da empresa**.

Esse acesso será uma sessão/contexto administrativo temporário, sem trocar a identidade autenticada do Super Admin e sem se passar pelo administrador da empresa.

Requisitos obrigatórios da implementação nesta fase:
- Empresa-alvo selecionada explicitamente antes de entrar.
- Contexto de suporte visível durante toda a sessão, com identificação da empresa.
- Ação clara para retornar à gestão global.
- Identidade original do Super Admin preservada.
- Escopo de tenant aplicado no servidor e no banco; não basta trocar estado React.
- Autorização específica para operações de suporte; leitura como padrão e escrita somente para tarefas administrativas autorizadas.
- Auditoria de início/fim da sessão e de cada mutação, com ator, empresa, recurso, ação, horário e motivo quando aplicável.
- Não alterar senha, sessão ou identidade de usuários da empresa.
- Não criar vínculo permanente do Super Admin na tabela de membros da empresa.
- Não permitir que o contexto de suporte sobreviva a logout ou seja reutilizado em outra empresa.
- Acesso global e sessão de suporte devem ser testados contra isolamento entre tenants e políticas RLS.

A implementação funcional do fluxo de suporte é requisito da própria Fase 2 e será executada depois da auditoria das políticas existentes. Ela deve permitir que o Super Admin abra o dashboard empresarial real sem trocar de identidade, preservando o tenant selecionado, o acesso global controlado pelo banco e o registro das ações. Não será adiada para a Fase 3. A navegação por URL pode ser concluída na Fase 3, mas o fluxo de entrada/saída do suporte, a identificação visual e a auditoria mínima precisam existir ao final da Fase 2.

## 3. Escopo da Fase 2

### Frente A — Reconciliação do inventário
1. Atualizar o inventário do repositório e identificar divergências com o baseline da Fase 1.
2. Mapear imports, rotas, estados, serviços, endpoints, tabelas e testes.
3. Classificar cada artefato como: preservar, remover, documentar para reconstrução ou revisar.
4. Identificar dependências compartilhadas antes de qualquer exclusão.

### Frente B — Preservação das fundações
Preservar e revisar:
- Autenticação e identidade.
- Papéis globais de Super Admin e papéis por empresa.
- Isolamento multi-tenant e RLS.
- Gestão global de empresas, usuários, convites, licenças e financeiro.
- Bibliotecas técnica e jurídica, originais, fontes, chunks e metadados.
- Documentos, identidades, retratos e definições dos agentes.
- Chat e infraestrutura de inteligência que não dependam exclusivamente da operação legada.
- Armazenamento, buckets e objetos existentes.
- Academia e rotas públicas que continuem válidas.
- Histórico de migrations e dados reais.

### Frente C — Eliminação da duplicidade operacional no Super Admin
O dashboard empresarial atual permanece como o único ambiente operacional compartilhado nesta fase. Ele é a superfície real que o administrador da empresa utiliza e que o Super Admin acessará pelo modo de suporte. Não será desmontado antes de existir o novo ambiente que o substituirá.

Remover do Super Admin os CRUDs paralelos de projetos, clientes e trabalhos, além do acervo operacional global que duplica consultas do tenant. O Super Admin consulta e mantém registros operacionais entrando no dashboard da empresa, com o contexto de suporte visível e auditado. Métricas agregadas na visão geral da plataforma podem permanecer.

Não manter duas versões de operação: o dashboard empresarial atual continua sendo a única superfície operacional até ser substituído pela arquitetura de domínios na Fase 3. A remoção de componentes empresariais antigos ocorrerá na Fase 3, junto da entrega das páginas substitutas, e não antes.

### Frente D — Isolamento dos serviços e endpoints
Mapear serviços, mappers, adaptadores e endpoints por domínio. Nesta fase, remover somente código operacional comprovadamente órfão ou exclusivo de CRUDs globais duplicados. Serviços que sustentam o dashboard empresarial atual permanecem ativos até a substituição na Fase 3. Separar rotas de servidor por domínio sem remover APIs de conhecimento, agentes, autenticação ou documentos institucionais.

### Frente E — Registro dos contratos técnicos a reconstruir
Antes da retirada dos núcleos antigos de pesquisa, avaliação, cálculos, inspeção, geração de laudo e dossiê, registrar:
- Regras e fórmulas determinísticas.
- Entradas, validações e saídas.
- Fontes de dados e proveniência.
- Estrutura e composição documental.
- Regras de versão, revisão e aprovação.
- Fixtures e casos de teste de referência.
- Dependências externas e limites conhecidos.

Esses registros serão especificações de reconstrução, não código legado ativo. Nenhum motor será transportado automaticamente para a nova arquitetura.

### Frente F — Testes, dependências e automação
- Remover testes que só validam CRUDs globais duplicados que foram aposentados.
- Preservar testes do dashboard empresarial atual, auth, RLS, RBAC, isolamento, conhecimento, agentes, chat, Super Admin, rotas públicas e armazenamento.
- Remover dependências somente após confirmar que não são usadas em domínios preservados.
- Ajustar CI para validar a base após a retirada das duplicidades.

### Frente G — Validação final da Fase 2
Executar build, lint, testes unitários, verificações de segurança, análise de imports órfãos e testes E2E dos fluxos preservados. Confirmar deploy de preview/produção apenas depois de todos os checks exigidos passarem.

## 4. Proteção de dados e banco

A Fase 2 não executará:
- `DROP SCHEMA`, truncates ou exclusão em massa.
- Exclusão de tabelas ou colunas de produção.
- Limpeza de buckets ou objetos.
- Reescrita de dados de clientes, projetos, imóveis, trabalhos, documentos ou laudos.
- Alterações de RLS sem teste de regressão e revisão do impacto multi-tenant.

Dados operacionais antigos serão preservados para reconciliação e migração futura. Migrations históricas serão mantidas. A aposentadoria de tabelas ocorrerá em fase própria, após mapeamento, migração e validação.

## 5. Critérios de conclusão

A Fase 2 só será considerada concluída quando:
1. O dashboard empresarial continuar funcional como única superfície operacional até a substituição na Fase 3.
2. Não existirem CRUDs paralelos de operação no Super Admin.
3. O Super Admin continuar capaz de administrar empresas, usuários, convites, licenças, financeiro, agentes e auditoria.
4. Conhecimento, documentos institucionais e inteligência preservados continuarem acessíveis.
5. Autenticação, RBAC e isolamento multi-tenant permanecerem funcionais.
6. Dados e arquivos existentes estiverem intactos.
7. Build, lint e testes relevantes passarem.
8. O CI refletir a nova base e estiver verde.
9. A documentação de contratos de reconstrução estiver versionada.
10. O resultado estiver commitado em `main`, com evidências verificáveis.

## 6. Sequência de execução

1. Inventário e grafo de dependências atualizados.
2. Auditoria do RBAC/RLS e desenho técnico do contexto de suporte.
3. Implementação e testes do acesso de suporte do Super Admin.
4. Contratos dos motores e fluxos legados documentados.
5. Remoção em lotes pequenos, começando por navegação e entradas de UI.
6. Remoção de serviços e endpoints exclusivos do legado.
7. Limpeza de testes e dependências.
8. Validação completa e correção de regressões.
9. Relatório final com commits, checks e itens explicitamente adiados para a Fase 3.

## 7. Limite entre Fase 2 e Fase 3

A Fase 2 remove do aplicativo ativo as telas, navegação, estados, serviços, adaptadores e endpoints exclusivos da operação antiga. Não basta ocultar os módulos no menu nem mantê-los como implementação alternativa.

A Fase 2 preserva os dados, documentos, arquivos, biblioteca institucional, autenticação, administração da plataforma e infraestrutura compartilhada. O shell resultante mantém acesso público, autenticação e Super Admin, mas não executa a operação antiga.

A Fase 3 reconstrói a operação nos domínios e rotas definitivos. Nenhuma implementação operacional legada permanecerá ativa como fallback ou compatibilidade.


## 8. Auditoria de execução — 27/12/2026

### 8.1. Autorização temporária do Super Admin

Foi implementada e aplicada no Supabase a autorização de suporte por sessão persistida:
- Sessões vinculadas ao usuário Super Admin e a uma única empresa.
- Expiração automática em 60 minutos e encerramento explícito.
- RPCs server-side para iniciar, recuperar e encerrar sessões.
- RLS de tabelas empresariais e Storage restringe o Super Admin à empresa da sessão.
- O bypass indireto em `has_org_permission`, `has_org_role` e `is_active_org_member` foi removido.
- Gestão global de empresas, usuários, membros, convites de plataforma, cobrança e catálogo global de agentes permanece como responsabilidade administrativa da plataforma.
- Trigger de auditoria registra mutações em tabelas empresariais feitas durante suporte, incluindo operações que não passam pelo helper de auditoria do frontend.
- A interface restaura a sessão após atualizar o navegador e encerra a visualização ao atingir o prazo.

### 8.2. Verificações executadas no banco

Teste transacional executado com identidade Super Admin real simulada pelo contexto JWT:
- Sem sessão: acesso de suporte negado.
- Com sessão: acesso permitido apenas à empresa selecionada.
- Outra empresa: acesso negado.
- `has_org_role` e `has_org_permission`: sem bypass global fora da sessão.
- Recuperação da sessão ativa: identificador correto.
- Encerramento: acesso revogado.
- Auditoria: mutação de teste registrada no log global; transação revertida ao final para não alterar dados reais.

As migrações correspondentes estão versionadas em:
- `20261227230000_platform_support_sessions_scoped_rls.sql`
- `20261227233000_restore_platform_support_session_and_membership_admin_read.sql`
- `20261227234500_allow_superadmin_to_read_own_support_sessions.sql`
- `20261227240000_close_remaining_superadmin_tenant_rls_bypasses.sql`
- `20261227243000_harden_private_authorization_helpers_and_search_paths.sql`
- `20261227250000_grant_rls_scoped_read_of_own_support_sessions.sql`

### 8.3. Estado restante da Fase 2

**Fase 2: EM EXECUÇÃO — ainda não encerrada.**

Pendências para concluir a desmontagem e liberar a base:
1. Remover do aplicativo ativo as telas, navegação, estados e serviços da operação antiga, mantendo apenas infraestrutura compartilhada e administração.
2. Separar ou remover serviços, rotas e ferramentas de servidor exclusivos da operação antiga, preservando conhecimento, agentes e infraestrutura compartilhada.
3. Remover dependências, testes e componentes órfãos após confirmar seus consumidores.
4. Executar CI final no commit mais recente e E2E autenticado de Super Admin/suporte.
5. Confirmar deploy de produção da versão aprovada.

Nenhuma tabela operacional, documento, arquivo de Storage, biblioteca institucional ou registro de cliente foi apagado.


## 9. Auditoria incremental de execução — 29/12/2026

**Estado:** Fase 2 continua EM EXECUÇÃO. Esta atualização registra progresso verificável; não declara encerramento.

### 9.1. Remoção de duplicidades operacionais globais

- Commit `f1ebf1bacb0c10b35fd702a182efe896b01f3ff9`: removidas do tipo de navegação do aplicativo as chaves aposentadas de CRUD global (`platformClients`, `platformProjects`, `platformJobs`, `platformRecords`).
- Commit `1d7704b4374bba1f396c62028e0edd996a7d21df`: a ficha global da empresa deixou de exibir listas de projetos, clientes e trabalhos técnicos. A consulta desses registros é direcionada ao painel da empresa, por sessão de suporte autorizada e auditada.
- Commit `34ecbbe89a1f388abc0736f4f1b9c50d6c9de891`: retirados da sidebar desktop os destinos operacionais legados duplicados/inativos (`clients`, `properties`, `jobs`, `documents`), mantendo uma única entrada operacional. A navegação mobile preserva seus cinco destinos já definidos.
- Commit `af9179e62cfab0528f330c40afdd6960afba0669`: teste de regressão atualizado para exigir uma única entrada operacional e impedir o retorno dos destinos aposentados.

### 9.2. Correção de validação identificada durante a execução

- Commit `998adaa8041d3394db2e5be0058892e4f7530205`: contrato de tipos do resultado RAG passou a reconhecer explicitamente o modo híbrido semântico.
- Commit `e57882ee8cbed35030be845e10bb40a8b2fc1cb0`: o modo reportado passou a refletir o provedor real — `nvidia_hybrid` para embeddings NVIDIA, `semantic_hybrid` para outro provedor vetorial e fallback lexical/geográfico quando não há embedding.

### 9.3. Evidência automatizada

- GitHub Actions run `52559403065`, commit `e57882ee8cbed35030be845e10bb40a8b2fc1cb0`: TypeScript aprovado, 40 arquivos de teste aprovados, 343 testes aprovados e build Vite de produção concluído.
- GitHub Actions run `52559963756`, commit `af9179e62cfab0528f330c40afdd6960afba0669`: TypeScript aprovado, 40 arquivos de teste aprovados, 343 testes aprovados e build Vite de produção concluído após a retirada dos destinos legados da sidebar.

### 9.4. Pendências obrigatórias para encerramento

1. Executar E2E autenticado do Super Admin e do acesso de suporte: entrada, tenant selecionado, faixa visível, leitura restrita, mutação administrativa autorizada, auditoria e retorno à gestão global. Os workflows atuais de CI ainda não executam Playwright E2E.
2. Concluir a contraprova de imports/consumidores e remover serviços, rotas, adaptadores e componentes exclusivos da operação antiga que estejam comprovadamente sem consumidores preservados. Não remover motores ou serviços compartilhados por suposição.
3. Confirmar que autenticação, RBAC/RLS, suporte, conhecimento, agentes, chat, Academia, rotas públicas, Storage e dashboard empresarial continuam funcionais.
4. Publicar em produção somente o commit final aprovado e verificar a implantação correspondente.
5. Atualizar este documento com o SHA final, resultados E2E e identificador/estado do deploy.

**Estado de deploy verificado nesta auditoria:** a última implantação de produção encontrada corresponde ao commit `f1ebf1bacb0c10b35fd702a182efe896b01f3ff9`; não foi encontrada implantação correspondente ao commit mais recente durante esta verificação. Portanto, nenhuma publicação da versão final da Fase 2 está confirmada.

**Proteção de dados:** nenhuma tabela, migration histórica, registro operacional, arquivo ou bucket foi removido por estas alterações.


## 10. Atualização de execução — 29/12/2026 (continuação)

**Estado geral: EM EXECUÇÃO — não declarar Fase 2 concluída.**

### 10.1. Superfícies legadas removidas

- Commit `1d7704b4374bba1f396c62028e0edd996a7d21df`: ficha global da empresa deixou de exibir listas de clientes, projetos e trabalhos técnicos; a inspeção operacional aponta para a sessão de suporte auditada.
- Commit `34ecbbe89a1f388abc0736f4f1b9c50d6c9de891` e commits subsequentes de tipagem: sidebar desktop reduzida a Operação, Inteligência, Academia e Configurações; estados de navegação legados não são mais destinos de navegação. Atalhos antigos de tutoriais são encaminhados para o domínio ativo correspondente.
- Commit `a9d8b2abe7a469ba61ef35885b0557fb01b85c61`: removidos componentes órfãos comprovados da operação antiga: `AssistantPanel`, `InspectionWorkspace`, `MarketResearchPanel`, `PropertyDossierView`, `PropertyMarketResearchSection`, `ReportWorkspace` e `ValuationWorkspace`. `TemplatesLibraryView` foi preservado porque continua sendo consumido por Configurações.
- Commit `3078583e619653b3a1b74663b0ec17eeb6721eee`: removidas rotas HTTP sem consumidores ativos após a retirada dessas telas: `/api/ai/providers`, `/api/ai/assist`, `/api/rag/retrieve`, `/api/market/providers` e `/api/market/search`. O teste de auditoria agora exige HTTP 404 para esses destinos aposentados.
- Preservados o motor RAG usado internamente por agentes, o roteador de IA usado pelo analisador de modelos, pesquisa automática de mercado, geocodificação, dados de demonstração, extração documental, APIs de agentes, Biblioteca de Conhecimento e rotas jurídicas/institucionais. Não foram removidos serviços compartilhados apenas por terem perdido uma tela antiga.

### 10.2. Limite de dados do Super Admin

- Migração `20261229161741_add_platform_overview_operational_aggregates`: adiciona contagens agregadas por empresa ao RPC legado, sem modificar registros operacionais.
- Migração `20261229162655_create_secure_platform_overview_rpc`: cria `get_platform_overview_secure()`, com somente organizações, usuários, vínculos, catálogo de agentes, auditoria e métricas agregadas. Não retorna linhas de clientes, imóveis, trabalhos, projetos empresariais, laudos ou documentos.
- ACL verificada: `anon` não pode executar; `authenticated` e `service_role` podem executar, sujeitos à verificação interna de Super Admin.
- Teste SQL com identidade Super Admin retornou apenas as chaves `agents`, `businessProjectCounts`, `counts`, `memberships`, `organizations`, `platformActivity`, `recentActivity` e `users`. Testes com identidade sem privilégio e sem autenticação foram negados.
- `SuperAdminWorkspace` foi migrado para o RPC seguro e deixou de consultar diretamente `business_projects` ou consumir listas operacionais globais.
- **Compatibilidade ainda pendente:** `get_platform_overview()` antigo permanece temporariamente disponível porque a versão antiga ainda publicada o utiliza. Após a publicação do frontend novo, substituir seu retorno pelo RPC seguro ou remover a função antiga e verificar que nenhum consumidor permanece.

### 10.3. E2E e validação

- E2E alinhado ao novo domínio: os testes antigos de telas de Imóveis, Trabalhos, Dossiê, Inspeção, Laudo e Avaliação foram aposentados junto com as telas legadas. O teste de Clientes foi refeito para a superfície única Operação; o E2E de suporte verifica também o dashboard empresarial; testes de equipe usam a navegação mobile.
- GitHub Actions run `52563716046`, commit `d21ee23e6d8ad27a3a7235151a1f76156ba4149f`: TypeScript aprovado, 40 arquivos de teste aprovados, 342 testes aprovados e build Vite de produção concluído.
- A workflow atual não executa Playwright E2E. Os testes E2E foram atualizados, mas a execução autenticada ainda não foi comprovada.

### 10.4. Publicação

- Um preview anterior foi construído como READY e respondeu HTTP 200 em `/` e `/cadastro`; ele antecede as últimas alterações de segurança e remoção de componentes, portanto não conta como validação da versão atual.
- A publicação de produção do commit atual foi tentada após CI verde, mas a Vercel recusou a criação por limite de mais de 100 deployments via API no plano Free em 24 horas (HTTP 402). Nenhum deploy novo de produção foi criado.
- Última produção identificada continua no commit `f1ebf1bacb0c10b35fd702a182efe896b01f3ff9`. A versão atual de `main` ainda não está publicada.

### 10.5. Bloqueios restantes para encerrar a Fase 2

1. Publicar a versão atual em produção quando o limite diário da Vercel for liberado ou o plano for regularizado.
2. Executar E2E autenticado real do Super Admin e do acesso de suporte na versão publicada, incluindo isolamento do tenant, faixa de suporte, retorno à gestão global e auditoria.
3. Após a publicação, substituir/remover o RPC legado `get_platform_overview()` para encerrar a exposição de arrays operacionais, mantendo apenas o RPC seguro e as métricas agregadas.
4. Finalizar a contraprova de dependências dos endpoints restantes e confirmar que os fluxos preservados continuam funcionais.
5. Atualizar este plano com SHA de produção, E2E executado e evidências finais. Somente então alterar o status para CONCLUÍDA.

**Integridade de dados:** nenhuma tabela, coluna, migration histórica, registro operacional, objeto ou bucket foi apagado nesta continuação.


### 10.6. Correção e validação de RLS do RPC seguro — 29/12/2026

A primeira validação simulada com papel `authenticated` mostrou que o RPC seguro, ainda como invoker, não conseguia ler metadados globais nem agregar tabelas protegidas: os totais apareciam zerados. Isso foi corrigido antes de qualquer declaração de aprovação.

- Migração `20261229163100_harden_secure_platform_overview_definer` (arquivo no repositório, commit `80ccc2a2f2437c32cb035c3a2e4038c203b82f3c`) alterou `get_platform_overview_secure()` para `SECURITY DEFINER`, definiu `search_path = ''`, revogou execução de `PUBLIC/anon` e manteve execução para `authenticated/service_role`.
- O corpo usa referências qualificadas (`public.*`, `auth.uid()`) e valida `auth.uid()` + `public.is_superadmin()` antes de consultar. Não concede SELECT global nas tabelas operacionais nem altera políticas RLS.
- Verificação executada com `SET ROLE authenticated` e identidade Super Admin: 3 organizações, 3 projetos empresariais agregados, 4 clientes, 4 imóveis, 4 trabalhos, 2 laudos e 3 vínculos. A resposta contém somente as oito chaves administrativas/agregadas documentadas; não contém arrays de registros operacionais.
- Verificação com identidade comum e sem autenticação: ambas negadas. ACL: `anon_can_execute=false`, `authenticated_can_execute=true`; metadados confirmam `security_definer=true` e `search_path=""`.
- Contraprova adicional: com Super Admin autenticado e sem sessão de suporte, SELECT direto em `business_projects`, `clients`, `properties`, `jobs`, `reports` e `documents` retornou zero linhas. O acesso operacional continua condicionado à sessão de suporte/tenant.
- O RPC legado `get_platform_overview()`, executado como `authenticated`, também retorna listas vazias sob as políticas RLS atuais; ele não substitui o RPC seguro e deixa o dashboard antigo sem metadados globais. A nova versão usa exclusivamente `get_platform_overview_secure()`.
- GitHub Actions run `52564487151`, commit `80ccc2a2f2437c32cb035c3a2e4038c203b82f3c`: TypeScript aprovado, 40 arquivos/342 testes aprovados e build Vite aprovado.

A migração está aplicada no Supabase e registrada no repositório. A publicação de produção permanece bloqueada pelo limite diário da Vercel descrito em 10.4; por isso, ainda não foi possível executar E2E autenticado na versão nova nem remover o RPC legado após o deploy.

### 10.7. Publicação e retirada do RPC legado — 29/12/2026

**Correção do estado de publicação registrado nas seções 10.4 e 10.5:** a produção foi atualizada depois daquele registro. O domínio `laudoimob.vercel.app` está associado ao deployment Vercel `dpl_B53DhSk2Axwmptv46TRCkm53T3Qw`, estado `READY`, commit `e20848f8e9a16d27cc03cb5e23cf9fad60872594`. A versão publicada de `SuperAdminWorkspace.tsx` chama exclusivamente `get_platform_overview_secure`; não chama o RPC legado.

**RPC legado removido após confirmação da versão publicada:**
- A função `public.get_platform_overview()` não possuía dependências registradas em `pg_depend`.
- A migração `20261229171747_drop_legacy_platform_overview_rpc` foi aplicada no projeto Supabase e versionada em `supabase/migrations/20261229171747_drop_legacy_platform_overview_rpc.sql`.
- Consulta pós-migração em `pg_proc` confirmou que `get_platform_overview()` não existe mais.
- `get_platform_overview_secure()` permanece como única função de overview, com `SECURITY DEFINER`, `search_path = ''`, execução negada a `anon` e permitida a `authenticated`.
- Nenhuma tabela, coluna, registro operacional ou objeto de Storage foi removido.

**Validação de código:** o commit `ff6f87be8755d0a0bd05efde4a7334b6f0f1d5b2` passou no GitHub Actions `52572568957`: TypeScript, testes unitários e build de produção aprovados. A alteração desta seção e a migração de retirada do RPC foram feitas depois desse run; o CI precisa ser confirmado novamente no HEAD atual.

**Pendências para encerramento:** E2E autenticado do Super Admin/suporte ainda não executado; a verificação automatizada da Vercel continua sinalizando limite de deployments via API no plano Free; falta a contraprova final dos fluxos preservados e a confirmação do CI no HEAD atual. A Fase 2 permanece EM EXECUÇÃO até essas evidências existirem.

### 10.8. Reclassificação do bloqueio Vercel — 29/12/2026

A verificação de deployment da Vercel continua falhando por limite de criação de deployments via API no plano Free para commits mais recentes de `main`. Entretanto, a release arquitetural da Fase 2 já está publicada no deployment de produção `dpl_B53DhSk2Axwmptv46TRCkm53T3Qw`, commit `e20848f8e9a16d27cc03cb5e23cf9fad60872594`, estado `READY`. A versão publicada já usa `get_platform_overview_secure()`, e o RPC legado foi removido do banco após a confirmação dessa versão.

Os commits posteriores de `main` incluem evolução separada do Módulo 2 — Catálogo Metodológico; a recusa de deployment desses commits não deve ser registrada como se a release arquitetural da Fase 2 estivesse ausente. GitHub Actions do HEAD consultado `e8c3a974629190edd8892f3ab692798af72a67fc` concluiu com sucesso no run `52573281424`.

**Bloqueio de aceite ainda aberto:** E2E autenticado real do Super Admin e do acesso de suporte, com conta de teste válida e navegador autorizado. Os specs Playwright existem e cobrem entrada no suporte, banner, retorno à gestão global e restauração após reload, mas não foram executados. Não declarar a Fase 2 concluída até registrar a execução e os resultados desses cenários.
