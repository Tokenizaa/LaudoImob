# Fase 2 — Desmontagem controlada da operação legada

**Status:** em execução  
**Repositório:** `Tokenizaa/LaudoImob`  
**Branch de trabalho:** `main`  
**Commit-base verificado em 27/12/2026:** `47e8f13e5d6f31c94b502af2a1e3c4a3ae1acbb8`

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

Requisitos obrigatórios para a implementação posterior:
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

### Frente C — Remoção da operação antiga da aplicação ativa
Retirar a navegação e os componentes operacionais antigos que fragmentam o produto em listas independentes de clientes, imóveis, trabalhos e central de documentos, incluindo os fluxos antigos de onboarding e workspaces quando substituídos pela nova arquitetura.

A lista final de exclusão será determinada pelo grafo real de dependências. Não remover um arquivo apenas pelo nome: verificar importadores, rotas, chamadas e testes. O destino do Super Admin será preservado; telas globais de projetos/clientes que duplicam CRUD operacional serão desativadas/removidas, não a gestão da plataforma.

### Frente D — Remoção dos serviços operacionais legados
Desacoplar e remover serviços, mappers, adaptadores, endpoints e modelos que só existem para sustentar o módulo operacional antigo. Separar rotas de servidor por domínio para não remover APIs de conhecimento, agentes, autenticação ou documentos institucionais junto com endpoints de operação.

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
- Remover testes que só validam telas/fluxos descartados.
- Preservar e adaptar testes de auth, RLS, RBAC, isolamento, conhecimento, agentes, chat, Super Admin, rotas públicas e armazenamento.
- Remover dependências somente após confirmar que não são usadas em domínios preservados.
- Ajustar CI para validar a base limpa.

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
1. A aplicação ativa não carregar o módulo operacional legado.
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
2. Contratos dos motores e fluxos legados documentados.
3. Remoção em lotes pequenos, começando por navegação e entradas de UI.
4. Remoção de serviços e endpoints exclusivos do legado.
5. Limpeza de testes e dependências.
6. Validação completa e correção de regressões.
7. O fluxo de suporte do Super Admin deve estar funcional, visível, auditável e testado em cenário real de empresa, sem impersonação de usuário.\n8. Relatório final com commits, checks e itens explicitamente adiados para a Fase 3.

## 7. Limite entre Fase 2 e Fase 3

A Fase 2 entrega uma base limpa e preserva as fundações necessárias. A Fase 3 implementará a nova arquitetura operacional, roteamento por domínio, páginas contextuais, modelo de dados definitivo e o fluxo de suporte do Super Admin com autorização e auditoria completas. Não será criado um sistema operacional provisório na Fase 2.
