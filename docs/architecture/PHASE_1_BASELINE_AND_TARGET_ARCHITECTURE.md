# Fase 1 — Diagnóstico, arquitetura e especificação do LaudoImob

**Status:** concluída como baseline arquitetural  
**Repositório:** \`Tokenizaa/LaudoImob\`  
**Branch auditada:** \`main\`  
**Commit-base auditado:** \`dfcb8f723558395ec42cf857e76f37d62173cbc7\`  
**Supabase:** projeto \`LaudoFacil\` (\`feokrnmcqfgumlhqdaov\`), estado \`ACTIVE_HEALTHY\`  
**Data da auditoria:** 27/12/2026

---

## 1. Objetivo e decisão arquitetural

O LaudoImob será reconstruído como uma plataforma modular organizada por domínios de negócio, com páginas e URLs próprias. Operação, Conhecimento e Inteligência serão partes nativas da mesma solução, integradas por contratos explícitos.

A reconstrução não será uma reforma visual da aplicação atual. A implementação operacional antiga será retirada na Fase 2 e substituída na Fase 3. Não haverá duas versões operacionais concorrentes, compatibilidade artificial com telas antigas ou adaptadores para manter a arquitetura descartada.

A arquitetura-alvo será um **monólito modular**: domínios separados no código, com limites e serviços bem definidos, compartilhando a infraestrutura de execução atual quando apropriado. Não serão criados microsserviços ou implantações independentes sem necessidade comprovada.

### Princípios obrigatórios

1. Cada domínio tem responsabilidade e dados claramente definidos.
2. Cada página tem URL própria e pode ser aberta diretamente.
3. A navegação não depende de estados locais para identificar a página atual.
4. O usuário começa a operação pelo cliente e trabalha dentro do projeto.
5. Biblioteca e documentos privados de projetos permanecem separados.
6. Agentes recebem apenas o contexto e as permissões necessários.
7. Cálculos, validações e geração documental crítica são determinísticos.
8. A IA auxilia, pesquisa, interpreta e revisa; não substitui o responsável técnico.
9. Fontes, evidências, cálculos, versões e aprovações precisam ser rastreáveis.
10. Não se preserva código antigo por inércia: cada núcleo reutilizado precisa passar por avaliação funcional e técnica.

---

## 2. Diagnóstico do estado atual

### 2.1. Repositório e aplicação

A auditoria encontrou:

- 802 caminhos no repositório.
- 279 caminhos sob \`src/\`.
- 64 migrações Supabase registradas.
- Uma aplicação React/Vite com servidor Express.
- Testes unitários, de integração e E2E já existentes.
- Pipeline GitHub Actions de validação.
- O nome do pacote ainda é \`react-example\`.
- A interface autenticada apresenta a marca \`BaseTécnica\`, enquanto o repositório e produto ativo são \`LaudoImob\`.

A implementação de interface está concentrada em \`src/App.tsx\`, que importa e coordena clientes, imóveis, trabalhos, documentos, inteligência, administração e Super Admin.

As telas operacionais estão agrupadas em \`src/components/\`, sem separação arquitetural por domínio. A navegação também está concentrada em arquivos centrais como \`src/lib/navigation.ts\` e \`src/lib/platformNavigation.ts\`.

### 2.2. Problema comprovado de navegação

A aplicação possui uma separação de rotas públicas e privadas, mas não uma rota para cada página operacional.

O roteador atual reconhece a área autenticada como \`/app\`. Depois disso, o componente principal controla a página por estado React, usando uma variável \`nav\` e seleções como \`selectedJob\`, \`selectedProperty\` e \`clientWorkspaceContext\`.

A função interna \`navigateTo\` altera esses estados, sem alterar o endereço do navegador. Portanto, clicar em Clientes, Imóveis, Trabalhos técnicos ou Documentos não cria uma URL correspondente à página.

Consequências:

- O histórico voltar/avançar não representa fielmente a navegação interna.
- A atualização da página não preserva a página operacional específica.
- Não há link direto e permanente para cada página e contexto.
- A navegação depende de estado em memória.
- A aplicação parece uma tela única que troca de conteúdo.

O roteador público atual usa History API manual. Não foi encontrada uma biblioteca declarativa de roteamento nas dependências do projeto.

**Decisão:** a Fase 3 deverá implementar roteamento declarativo com rotas aninhadas, guards de autenticação/permissão, parâmetros tipados e páginas identificáveis por URL. A biblioteca de roteamento e sua versão serão escolhidas e fixadas na subfase de fundação da Fase 3. Não será ampliado o roteador manual atual para simular uma arquitetura de páginas.

### 2.3. Fragmentação operacional atual

A navegação empresarial atual apresenta destinos separados para:

- Visão geral.
- Clientes e projetos.
- Imóveis.
- Trabalhos técnicos.
- Central de documentos.
- Central de Inteligência.
- Equipe e acessos.
- Academia.
- Configurações.

O código confirma componentes separados para \`ClientsView\`, \`PropertiesView\`, \`JobsListView\`, \`JobDetailView\`, \`PropertyDossierView\` e \`DocumentCenterView\`.

O mesmo contexto pode ser acessado por caminhos diferentes, e os registros têm vínculos opcionais. A central de documentos global repete parte da documentação que também aparece no dossiê do imóvel e no trabalho técnico.

**Decisão:** Imóveis, trabalhos técnicos, documentos, pesquisas, cálculos, laudos e dossiês serão páginas contextuais do projeto. Não serão destinos operacionais independentes na sidebar principal.

### 2.4. Super Admin

O código contém áreas próprias para clientes, projetos, trabalhos, registros, usuários, agentes, convites, cobranças e auditoria da plataforma.

A administração global é necessária, mas não deve criar uma segunda implementação das entidades operacionais.

**Decisão:** Super Admin terá páginas de administração da plataforma. Quando precisar consultar um cliente, projeto, imóvel ou trabalho, deverá abrir o mesmo domínio e as mesmas páginas operacionais, com escopo global autorizado e contexto explícito da empresa. Não haverá CRUD paralelo de projetos e clientes.

---

## 3. Domínios de negócio definidos

### 3.1. Operação

**Responsabilidade:** administrar o serviço contratado e sua execução técnica.

Inclui:
- Clientes.
- Projetos.
- Imóveis.
- Trabalhos técnicos.
- Pesquisas e amostras.
- Vistorias, inspeções e evidências.
- Avaliações e cálculos.
- Documentos do trabalho.
- Laudos, versões e dossiês.
- Histórico e auditoria operacional.

Não inclui uma biblioteca global de conhecimento nem a administração do catálogo de agentes.

### 3.2. Conhecimento

**Responsabilidade:** administrar o conhecimento institucional reutilizável.

Inclui:
- Biblioteca técnico-científica.
- Biblioteca jurídica e judicial.
- Fontes e repositórios.
- Documentos originais.
- Metadados, versões e licenças.
- Extração, fragmentação e indexação.
- Busca e recuperação contextual.
- Histórico de ingestão e processamento.

A biblioteca é um domínio próprio, não uma pasta de anexos dos projetos.

### 3.3. Inteligência

**Responsabilidade:** administrar agentes e a execução coordenada de tarefas de IA.

Inclui:
- Catálogo e perfis de agentes.
- Departamentos e hierarquia.
- Documentos de identidade, instruções e workflows.
- Ferramentas autorizadas.
- Conversas e colaboração.
- Tarefas, dependências e execuções.
- Aprovações.
- Memória e histórico de execução.
- Auditoria de ações dos agentes.

O termo “projeto” deste domínio não poderá ser confundido com o projeto comercial da Operação. Execuções de agentes deverão usar conceitos e nomes próprios, como workflow, execução ou tarefa.

### 3.4. Administração

**Responsabilidade:** administrar a empresa e os acessos.

Inclui:
- Dados da empresa.
- Usuários e equipe.
- Convites.
- Papéis e permissões.
- Configurações.
- Auditoria administrativa.

A gestão de profissionais habilitados e a gestão de contas de acesso são conceitos diferentes e devem permanecer distintos.

### 3.5. Academia

**Responsabilidade:** capacitar os usuários.

Inclui:
- Cursos.
- Tutoriais.
- Trilhas.
- Materiais.
- Progresso e conclusão.

### 3.6. Plataforma e infraestrutura compartilhada

Não será um domínio operacional visível para todos. Será um conjunto de capacidades transversais:

- Autenticação e sessão.
- Contexto da empresa/tenant.
- Autorização e políticas de acesso.
- Armazenamento de arquivos.
- Auditoria.
- Notificações.
- Processamento em segundo plano.
- Tratamento de erros.
- Observabilidade.
- Serviços de integração.

Essas capacidades não devem ser replicadas dentro de cada domínio.

---

## 4. Mapa de navegação e rotas-alvo

Todas as páginas privadas seguirão o padrão \`/dominio/pagina\`. Os identificadores serão parâmetros de rota, e não somente seleções locais em memória.

### 4.1. Rotas públicas

| Página | Rota |
|---|---|
| Página inicial | \`/\` |
| Entrar | \`/entrar\` |
| Criar conta | \`/cadastro\` |
| Documentação pública | \`/documentacao\` |
| Tutoriais públicos | \`/documentacao/tutoriais\` |
| Tutorial público | \`/documentacao/tutoriais/:slug\` |
| Guia público | \`/documentacao/guias/:slug\` |

### 4.2. Operação

| Página | Rota |
|---|---|
| Visão geral | \`/operacao/visao-geral\` |
| Clientes | \`/operacao/clientes\` |
| Novo cliente | \`/operacao/clientes/novo\` |
| Cliente | \`/operacao/clientes/:clienteId\` |
| Novo projeto do cliente | \`/operacao/clientes/:clienteId/projetos/novo\` |
| Projeto | \`/operacao/projetos/:projetoId\` |
| Imóvel do projeto | \`/operacao/projetos/:projetoId/imovel\` |
| Trabalhos do projeto | \`/operacao/projetos/:projetoId/trabalhos\` |
| Trabalho técnico | \`/operacao/projetos/:projetoId/trabalhos/:trabalhoId\` |
| Pesquisas | \`/operacao/projetos/:projetoId/pesquisas\` |
| Avaliação e cálculos | \`/operacao/projetos/:projetoId/calculos\` |
| Vistorias e evidências | \`/operacao/projetos/:projetoId/vistorias\` |
| Documentação | \`/operacao/projetos/:projetoId/documentos\` |
| Laudo | \`/operacao/projetos/:projetoId/laudo\` |
| Dossiê | \`/operacao/projetos/:projetoId/dossie\` |
| Histórico | \`/operacao/projetos/:projetoId/historico\` |

Não haverá rotas principais independentes para uma central global de imóveis, trabalhos ou documentos. Páginas específicas existirão dentro do contexto do projeto.

### 4.3. Conhecimento

| Página | Rota |
|---|---|
| Biblioteca | \`/conhecimento/biblioteca\` |
| Fontes | \`/conhecimento/fontes\` |
| Documento | \`/conhecimento/documentos/:documentoId\` |
| Busca | \`/conhecimento/busca\` |
| Processamento e indexação | \`/conhecimento/processamento\` |

### 4.4. Inteligência

| Página | Rota |
|---|---|
| Chat | \`/inteligencia/chat\` |
| Agentes | \`/inteligencia/agentes\` |
| Perfil do agente | \`/inteligencia/agentes/:agenteId\` |
| Departamentos | \`/inteligencia/departamentos\` |
| Tarefas | \`/inteligencia/tarefas\` |
| Execuções | \`/inteligencia/execucoes\` |
| Aprovações | \`/inteligencia/aprovacoes\` |
| Histórico | \`/inteligencia/historico\` |

### 4.5. Administração e Academia

| Página | Rota |
|---|---|
| Empresa | \`/administracao/empresa\` |
| Equipe | \`/administracao/equipe\` |
| Convites | \`/administracao/convites\` |
| Permissões | \`/administracao/permissoes\` |
| Auditoria | \`/administracao/auditoria\` |
| Configurações | \`/administracao/configuracoes\` |
| Cursos | \`/academia/cursos\` |
| Curso | \`/academia/cursos/:cursoId\` |
| Tutorial | \`/academia/tutoriais/:tutorialId\` |
| Progresso | \`/academia/progresso\` |

### 4.6. Administração global da plataforma

As páginas globais terão prefixo próprio, por exemplo \`/plataforma/empresas\`, \`/plataforma/usuarios\`, \`/plataforma/convites\`, \`/plataforma/agentes\`, \`/plataforma/cobrancas\` e \`/plataforma/auditoria\`.

O acesso global não cria entidades operacionais duplicadas. A abertura de um registro operacional deve levar ao domínio Operação, com o escopo autorizado da empresa selecionada.

### 4.7. Comportamento obrigatório das páginas

- Abrir qualquer rota diretamente deve funcionar.
- Atualizar a página deve manter rota e contexto.
- Voltar e avançar devem respeitar o histórico real.
- Breadcrumbs devem refletir a hierarquia.
- Filtros e paginação devem preservar parâmetros relevantes na URL.
- Acesso sem permissão deve ser bloqueado no servidor/banco, não apenas escondido na interface.
- Rotas inexistentes devem apresentar página 404 apropriada.
- Links compartilháveis devem respeitar autenticação e autorização.

A sidebar exibirá somente os domínios principais. A navegação contextual do projeto ficará dentro das páginas do projeto.

---

## 5. Modelo conceitual da Operação

### 5.1. Hierarquia-alvo

\`Empresa → Cliente → Projeto → Imóvel → Trabalho técnico → Documentos e evidências\`

O projeto representa a contratação e é o centro de organização do serviço.

### 5.2. Cardinalidades de referência

A especificação adota como referência inicial:
- Uma empresa possui muitos clientes.
- Um cliente possui muitos projetos.
- Cada projeto pertence a um cliente principal.
- Cada projeto representa uma contratação referente a um imóvel principal.
- Um imóvel pode ter um ou mais trabalhos técnicos associados.
- Cada trabalho técnico possui documentos, evidências, pesquisas, cálculos, resultados e versões pertinentes.

A relação de um projeto com um único imóvel principal segue o modelo de contratação individual que orientou a especificação operacional anterior. Se a regra comercial exigir futuramente vários imóveis na mesma contratação, isso deverá ser decidido e modelado explicitamente antes da Fase 3, não improvisado com vínculos opcionais.

### 5.3. Regras de integridade

- Nenhum cliente, projeto, imóvel ou trabalho novo deve nascer sem empresa/tenant válido.
- Todo projeto deve ter exatamente um cliente principal.
- Todo projeto deve ter seu imóvel principal definido no fluxo de conclusão do cadastro.
- Todo trabalho técnico deve pertencer ao projeto e ao imóvel correspondentes.
- Documentos e evidências devem pertencer ao imóvel ou ao trabalho técnico dentro do projeto.
- Documentos não devem ficar soltos em uma central global.
- A relação empresa/projeto/imóvel/trabalho deve ser validada no banco, inclusive entre chaves compostas.
- Não usar relações muitos-para-muitos quando o domínio define um único cliente contratante principal.

### 5.4. Observação sobre o schema atual

O banco atual possui \`business_projects\` e a tabela associativa \`business_project_clients\`, que permite múltiplos clientes por projeto. Imóveis, trabalhos e documentos possuem \`project_id\` opcional, e há vínculos diretos redundantes com cliente.

O schema também deixa registros antigos com \`project_id\` nulo, pois a migração anterior não tinha como inferir com segurança o projeto correspondente.

Esses pontos serão redesenhados na Fase 3. A Fase 2 removerá o código operacional antigo, mas não executará exclusão indiscriminada de registros reais nem truncamento do banco.

### 5.5. Documentação contextual

A documentação terá um único lugar de trabalho: o projeto e seus trabalhos técnicos.

O sistema poderá apresentar filtros e visualizações por categoria, imóvel, trabalho ou tipo de documento, mas essas visualizações não serão fontes de verdade independentes.

Documentos de identificação permanente do imóvel poderão ser associados ao imóvel; documentos de execução, inspeção, cálculo ou laudo serão associados ao trabalho técnico correspondente. O dossiê será uma composição versionada dos artefatos selecionados, com hashes, origem e histórico.

---

## 6. Arquitetura de integração entre domínios

### 6.1. Fluxo integrado de trabalho

1. O usuário abre um projeto no domínio Operação.
2. O sistema carrega o contexto autorizado do cliente, imóvel, trabalho e documentos.
3. O usuário solicita uma atividade ou o workflow identifica uma etapa necessária.
4. O domínio Inteligência cria uma execução e distribui tarefas aos agentes autorizados.
5. Os agentes consultam o domínio Conhecimento e, quando permitido, os documentos privados daquele projeto.
6. Ferramentas especializadas coletam, extraem, classificam ou analisam dados.
7. Cálculos e validações são executados pelos motores determinísticos.
8. Agentes revisores analisam resultados e apontam lacunas.
9. O sistema registra fontes, entradas, versões, ferramentas e decisões.
10. O profissional responsável revisa e aprova o resultado.
11. A Operação registra o artefato final e atualiza o dossiê do projeto.

### 6.2. Contratos entre domínios

- Operação fornece identificadores e contexto do projeto por serviços autorizados.
- Conhecimento fornece resultados de recuperação com referência ao documento, versão, página/trecho, origem e condições de uso.
- Inteligência recebe somente o contexto autorizado e devolve tarefas, resultados e eventos rastreáveis.
- Motores determinísticos recebem entradas explícitas e produzem resultados reproduzíveis.
- Administração fornece contexto de tenant, papéis e permissões.
- Auditoria registra operações relevantes sem misturar os dados de diferentes empresas.

A comunicação entre domínios deverá ocorrer por serviços de aplicação, contratos tipados e eventos internos documentados. Componentes de interface não deverão importar diretamente detalhes internos de outros domínios.

### 6.3. RAG e fontes

A recuperação deverá combinar, conforme o caso:
- Busca lexical.
- Filtros por assunto, tipo de fonte, vigência e aplicabilidade.
- Recuperação semântica.
- Reclassificação de relevância.
- Contexto privado do projeto, quando autorizado.

Cada resposta técnica deverá permitir rastrear a fonte utilizada. Uma resposta sem evidência suficiente deverá declarar a lacuna, não completar o conteúdo por inferência.

### 6.4. Provedores de IA

A arquitetura deverá usar uma camada de adaptadores de provedores, sem acoplamento dos domínios a um único fornecedor. NVIDIA NIM/Nemotron é a opção primária de execução prevista; alternativas rápidas poderão atuar como fallback configurável. A plataforma não deverá depender exclusivamente de Gemini.

---

## 7. Biblioteca e base de conhecimento: inventário real

O banco Supabase auditado está ativo e saudável.

### 7.1. Dados existentes

| Recurso | Quantidade observada |
|---|---:|
| Fontes técnico-científicas | 9 |
| Documentos técnico-científicos | 17 |
| Trechos técnico-científicos | 1.085 |
| Fontes jurídicas | 7 |
| Documentos jurídicos | 17 |
| Trechos jurídicos | 33 |
| Buckets de Storage | 6 |
| Objetos totais em Storage | 40 |

Os seis buckets existentes são \`attachments\`, \`avatars\`, \`documents\`, \`knowledge-documents\`, \`property-images\` e \`reports\`.

Os 40 objetos são o total do Storage, não uma contagem exclusiva dos arquivos da biblioteca.

### 7.2. Implementação encontrada

O repositório possui serviços separados para biblioteca técnica e jurídica, incluindo:
- Armazenamento e processamento de conhecimento.
- Crawlers e ingestão.
- Indexação.
- Recuperação.
- RAG.
- Histórico de processamento.

As tabelas da biblioteca já possuem políticas RLS. A leitura do acervo técnico e jurídico é disponibilizada a usuários autenticados, enquanto a escrita está restrita ao Super Admin e aos serviços privilegiados de ingestão.

### 7.3. Limitação técnica identificada

A extensão \`vector\` aparece disponível no catálogo do PostgreSQL, mas não está instalada no banco auditado. As migrações atuais declaram embeddings em campos JSONB, e não foi comprovada a utilização de colunas vetoriais nativas com índice pgvector.

**Decisão:** não declarar a busca vetorial nativa como pronta. Na Fase 4, avaliar dimensões, modelos, dados existentes e estratégia de indexação antes de decidir se a biblioteca usará pgvector, recuperação híbrida externa ou outra solução. Não reprocessar nem descartar os 1.085 trechos existentes sem plano e validação.

### 7.4. Separação obrigatória de dados

- Biblioteca: conhecimento institucional reutilizável.
- Projeto: documentos e evidências privados daquele serviço.
- Memória de agente: contexto operacional permitido e controlado.
- Conversa: mensagens e anexos da interação correspondente.

Esses conjuntos não serão unidos em uma tabela genérica de documentos nem expostos pelo mesmo mecanismo de autorização.

---

## 8. Agentes e orquestração: inventário real

O repositório possui:
- 37 definições documentais de agentes.
- 8 departamentos permanentes.
- Workspaces documentais individuais.
- Documentos compartilhados de protocolo, segurança, memória e política de decisão.
- Catálogo de ferramentas autorizadas.
- Motor de planejamento e transição de tarefas.
- Serviços de agentes e cliente NVIDIA.

O banco possui:
- 8 departamentos em \`agent_departments\`.
- 0 registros em \`agents\` no momento da auditoria.
- Tabelas de tarefas, eventos, aprovações, atribuições, mensagens, memórias e documentos de workspace.

O inventário documental está no repositório em \`docs/agent-workspaces\`. A própria documentação registra que o runtime ainda não carrega automaticamente todos os Markdown como fonte persistida de instruções.

**Decisão:** o runtime futuro deverá consultar definições, permissões e documentos de agente persistidos e versionados. Os arquivos versionados no Git servirão como fonte de bootstrap/revisão e histórico de mudanças, não como um segundo catálogo concorrente em runtime. O catálogo e a documentação dos 37 agentes serão reconciliados antes da ativação operacional.

O domínio Inteligência usará nomes como execução, workflow e tarefa. A tabela legada \`agent_projects\` não deverá continuar confundindo execução de IA com projeto comercial.

---

## 9. Motores determinísticos e produção documental

O código atual contém motores especializados para:
- Avaliação e cálculos.
- Pesquisa de mercado.
- Composição determinística de laudos.
- Geração de PDF.
- Exportação de dossiê.
- Inteligência e completude documental.

Há também migrações recentes para procedência de dados, histórico de templates, snapshots, hashes e gates de emissão.

Esses motores são candidatos a reutilização funcional, não uma autorização para manter o módulo antigo. Antes de incorporá-los ao novo domínio, deverão ser isolados e testados por entradas e saídas determinísticas.

### Regras de produção

- A IA não define sozinha valores ou resultados matemáticos.
- Entradas e premissas devem ser persistidas.
- Cálculos devem ser reproduzíveis.
- A versão exata do template deve ser registrada.
- O laudo emitido deve guardar a proveniência dos dados utilizados.
- O dossiê deve incluir os artefatos efetivamente selecionados e suas referências.
- Emissão, assinatura e responsabilidade técnica permanecem sob autoridade humana habilitada.

---

## 10. Administração, segurança e multiempresa

### 10.1. Inventário do banco

No projeto Supabase auditado:
- 74 tabelas no schema público.
- RLS habilitado nas 74 tabelas.
- 3 organizações.
- 4 perfis de usuário.
- 3 membros de organização.
- 4 clientes.
- 4 imóveis.
- 4 trabalhos técnicos.
- 1 projeto comercial.
- 0 vínculos registrados em \`business_project_clients\`.
- 8 departamentos de agentes.

A presença de RLS em todas as tabelas é positiva, mas não comprova por si só que cada política esteja correta. A autorização deverá ser revisada por domínio e por operação.

### 10.2. Papéis

A arquitetura manterá a distinção entre:
- Super Admin da plataforma.
- Administrador/proprietário da empresa.
- Gestores e responsáveis operacionais.
- Profissionais técnicos.
- Revisores.
- Colaboradores.
- Usuários de consulta.

Permissões serão verificadas no backend/banco, não somente na sidebar.

### 10.3. Alertas encontrados nos advisors

A auditoria de segurança apontou avisos que precisam de revisão:
- 3 funções com \`search_path\` mutável.
- 1 função \`SECURITY DEFINER\` executável por \`anon\`.
- 17 avisos de funções \`SECURITY DEFINER\` executáveis por usuários autenticados.

Esses avisos precisam ser analisados individualmente para distinguir exposição indevida de RPCs intencionais protegidas por validações internas. Não se deve remover controles nem trocar funções para \`SECURITY DEFINER\` como atalho.

A auditoria de desempenho apontou:
- 107 chaves estrangeiras sem índice de cobertura.
- 10 casos de políticas permissivas múltiplas.
- 55 índices sem uso observado.
- 1 índice duplicado.

Os avisos são uma linha de base do advisor e devem ser reavaliados após a reconstrução; índices sem uso em um banco com pouco tráfego não devem ser removidos automaticamente.

### 10.4. Infraestrutura

O projeto Supabase está \`ACTIVE_HEALTHY\`, PostgreSQL 17.12.0.012. Não foram encontradas Edge Functions implantadas no projeto. O servidor atual está na aplicação Express/Vercel.

A Fase 3/4 deverá decidir explicitamente quais tarefas ficam no servidor Express, quais exigem processamento assíncrono persistente e quais justificam Edge Functions ou workers. Não criar funções distribuídas apenas para separar pastas.

---

## 11. Estrutura de código-alvo

A estrutura proposta é modular e orientada a domínio:

\`\`\`text
src/
  app/
    router/
    layouts/
    guards/
    providers/

  domains/
    operation/
      clients/
      projects/
      properties/
      technical-jobs/
      research/
      inspections/
      valuation/
      documentation/
      reports/
      dossiers/

    knowledge/
      library/
      legal-library/
      sources/
      ingestion/
      indexing/
      retrieval/

    intelligence/
      agents/
      departments/
      conversations/
      orchestration/
      tasks/
      approvals/

    administration/
      organization/
      team/
      invitations/
      permissions/
      audit/
      settings/

    academy/
      courses/
      tutorials/
      progress/

    platform-admin/
      companies/
      users/
      billing/
      global-audit/

  shared/
    auth/
    tenant/
    authorization/
    storage/
    notifications/
    audit/
    api/
    ui/
    utilities/

  engines/
    valuation/
    market-research/
    deterministic-reports/
    dossier-export/
\`\`\`

Cada domínio deverá conter, conforme sua necessidade:
- Páginas e componentes.
- Modelos e schemas.
- Serviços de aplicação.
- Repositórios/acesso a dados.
- Contratos de entrada e saída.
- Testes próprios.

A pasta \`shared\` não poderá se tornar um depósito de regras de negócio. Motores determinísticos ficarão separados da interface e serão chamados por serviços do domínio responsável.

---

## 12. Plano de remoção da Fase 2

A Fase 2 removerá a implementação operacional antiga, incluindo:

- Sidebar operacional atual e seus estados de navegação.
- Alternância interna de telas baseada em \`nav\`.
- \`ClientsView\`, \`PropertiesView\`, \`JobsListView\`, \`JobDetailView\`, \`PropertyDossierView\` e \`DocumentCenterView\` antigos, depois de mapear seus contratos e dependências.
- Fluxos antigos de criação e onboarding que dependam dessa navegação.
- Duplicidades de Super Admin para administrar entidades operacionais.
- Contextos locais que simulam páginas e rotas.
- Serviços de dados e mapeadores exclusivos do fluxo descartado.
- Testes que apenas validem a arquitetura antiga, substituindo-os por testes dos novos contratos e comportamentos.

Não serão removidos automaticamente:
- Biblioteca e seus documentos/trechos.
- Buckets e objetos de Storage.
- Catálogo e documentos dos agentes.
- Motores determinísticos sem avaliação prévia.
- Autenticação e autorização compartilhadas.
- Dados reais de clientes, projetos, imóveis, trabalhos e laudos.

A permanência de qualquer serviço ou motor será decidida por avaliação explícita. Não será mantido apenas para evitar reescrita.

A Fase 2 não executará \`DROP SCHEMA\`, truncamento geral, exclusão de Storage ou remoção em massa de tabelas. A limpeza de estruturas antigas do banco será feita por migrações específicas, somente depois da reconstrução e da validação dos dados que dependem delas.

---

## 13. Subfases previstas para a Fase 3

A reconstrução operacional será executada em subfases independentes, cada uma com escopo e aceite próprios:

1. **3.1 — Fundação da aplicação:** roteador declarativo, layout global, sidebar por domínio, guards, contexto de tenant, breadcrumbs, página 404 e infraestrutura de páginas.
2. **3.2 — Modelo de dados operacional:** schema definitivo de cliente, projeto, imóvel e trabalho técnico; constraints, RLS e serviços de domínio.
3. **3.3 — Clientes e projetos:** cadastro, listagem, detalhes, criação de projeto e navegação contextual.
4. **3.4 — Imóvel e trabalho técnico:** cadastro, caracterização, modalidades, responsáveis, estados e workspace técnico.
5. **3.5 — Documentação do trabalho:** upload, classificação, extração, evidências, histórico e versionamento.
6. **3.6 — Avaliação e pesquisa:** pesquisas, amostras, cálculos, premissas, resultados e validações determinísticas.
7. **3.7 — Laudo e dossiê:** templates, composição, revisão, emissão, snapshots e exportação.
8. **3.8 — Administração operacional:** equipe, convites, permissões, onboarding e painel empresarial.
9. **3.9 — Integração e aceite operacional:** fluxo ponta a ponta, dados de demonstração completos e testes E2E.

A ordem poderá ser refinada na abertura da Fase 3, mas não se deve misturar várias subfases em uma única alteração difícil de validar.

---

## 14. Critérios de aceite da Fase 1

| Entregável | Resultado |
|---|---|
| Auditoria do repositório | Concluída |
| Auditoria do roteamento | Concluída |
| Inventário Supabase | Concluído |
| Inventário da biblioteca | Concluído |
| Inventário de agentes | Concluído |
| Auditoria de segurança/performance | Concluída como baseline |
| Domínios e responsabilidades | Definidos |
| Rotas-alvo | Especificadas |
| Modelo conceitual | Especificado |
| Integrações entre domínios | Especificadas |
| Plano de remoção | Especificado |
| Subfases da Fase 3 | Definidas |

### Limites desta fase

A Fase 1 foi de diagnóstico e especificação. Não alterou código de produção, schema Supabase, políticas RLS, dados, documentos ou arquivos de Storage. Não iniciou a remoção da Fase 2 nem a reconstrução da Fase 3.

A documentação deste arquivo é a referência arquitetural para as próximas fases. Qualquer alteração futura deverá atualizar este documento quando mudar limites de domínio, rotas, cardinalidades, contratos ou critérios de aceite.
