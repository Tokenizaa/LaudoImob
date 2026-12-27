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

A Fase 2 entrega uma base administrativa sem duplicidades, com acesso de suporte funcional e preserva o dashboard empresarial atual como superfície operacional única. A Fase 3 substituirá esse dashboard pela nova arquitetura operacional, com roteamento por domínio, páginas contextuais e modelo de dados definitivo. Não haverá duas implementações operacionais concorrentes.


## 8. Auditoria de reconciliação — 27/12/2026

**Estado verificado:** `main` em `ab7efe13ad1448c2570e621fd828db0de022efb2`.

### 8.1. Constatações

- A aplicação empresarial legada continua ativa e é a única superfície operacional empresarial. Conforme a regra da Fase 2, deve permanecer até sua substituição na Fase 3.
- A área Super Admin possui navegação própria e páginas globais para empresas, usuários, convites, agentes, financeiro e auditoria. Os CRUDs operacionais paralelos foram removidos do inventário de navegação; métricas agregadas podem permanecer.
- O repositório ainda contém os componentes, serviços, motores e rotas que sustentam a operação empresarial atual. Sua remoção integral não pertence à Fase 2: o plano determina que essa superfície seja preservada até a entrega substituta na Fase 3.
- O banco mantém 74 tabelas públicas, todas com RLS habilitado no inventário consultado. Nenhuma exclusão de dados ou alteração de schema foi realizada nesta auditoria.
- Bibliotecas preservadas: 9 fontes técnicas, 17 documentos técnicos e 1.085 chunks; 7 fontes jurídicas, 17 documentos jurídicos e 33 chunks.
- Há registros operacionais reais e históricos no banco. Documentos, conhecimento, arquivos e dados existentes permanecem fora do escopo de exclusão desta fase.
- O CI do commit-base executou TypeScript, testes unitários e build de produção com resultado `success`.

### 8.2. Bloqueio crítico: autorização do suporte Super Admin

A implementação atual em `src/App.tsx` cria um UUID no navegador, registra eventos em `audit_logs`, troca o estado local da empresa e atribui `role='admin'`. Em `src/lib/dataService.ts`, o contexto de suporte é uma variável em memória usada para prefixar mensagens de auditoria.

Isso **não é uma sessão de suporte autorizada pelo servidor**. A identidade autenticada continua sendo Super Admin. As políticas RLS consultadas nas tabelas operacionais concedem acesso global diretamente por `is_superadmin()`, sem exigir uma sessão ativa e limitada ao tenant. Portanto, o escopo de suporte não é imposto pelo banco e não existe contraprova de isolamento por sessão.

A Fase 2 não pode ser encerrada enquanto esse desenho permanecer. É necessário implementar autorização de suporte persistida e validada no banco/servidor, limitar as operações ao tenant autorizado, registrar entrada, saída e mutações, e testar que um Super Admin sem sessão ativa não consegue operar dados empresariais fora do escopo autorizado. A implementação atual não deve ser descrita como suporte seguro concluído.

### 8.3. Estado

**Fase 2: EM EXECUÇÃO — NÃO CONCLUÍDA.**

Pendências obrigatórias:
1. Corrigir autorização da sessão de suporte e suas políticas RLS, incluindo tabelas relacionadas e Storage.
2. Executar testes positivos e negativos de isolamento multi-tenant e expiração/encerramento da sessão.
3. Confirmar a remoção das telas CRUD operacionais paralelas do Super Admin, preservando o dashboard empresarial como única operação.
4. Auditar rotas de servidor, ferramentas dos agentes e mutações diretas para confirmar escopo e auditoria.
5. Revisar dependências e testes órfãos sem remover funcionalidades compartilhadas.
6. Executar E2E autenticado do Super Admin e do suporte.
7. Confirmar publicação da versão aprovada; não há deployment de produção associado ao commit-base consultado.

Nenhuma alteração de schema ou dado de produção foi feita durante esta auditoria.
