# Plano de ação — Dashboard do administrador da empresa

## Objetivo
Organizar a experiência do administrador de uma empresa de Engenharia de Avaliações e Perícias Imobiliárias. O painel deve representar a operação real da empresa e não tratar imóveis e trabalhos técnicos como cadastros isolados.

## Hierarquia funcional
- Empresa: tenant, equipe, permissões, configurações e indicadores.
- Clientes: cadastro único PF/PJ por empresa.
- Projetos: cada projeto pertence a um cliente e representa uma contratação relativa a um único imóvel.
- Projeto: contém os dados do imóvel, trabalho(s) técnico(s), pesquisas, amostras, cálculos, vistorias, documentos, laudo oficial, versões e dossiê ZIP.
- Laudo oficial: artefato técnico emitido e versionado.
- Dossiê: pacote ZIP que inclui o laudo oficial emitido e os documentos/evidências pertinentes, preservando originais e rastreabilidade.

## Navegação do administrador
1. Visão geral
2. Clientes e projetos (entrada contextual para clientes; imóveis, trabalhos técnicos e documentos ficam agrupados nesse domínio)
3. Inteligência
4. Equipe e acessos
5. Academia
6. Configurações

A navegação contextual do projeto deve expor: Visão geral, Imóvel, Pesquisas, Vistorias, Avaliação/cálculos, Documentação, Laudo, Dossiê e Histórico. Os grupos expansíveis devem iniciar recolhidos para não poluir a navegação após refresh.

## Dashboard da empresa
- Indicadores reais de clientes, projetos, imóveis, trabalhos em andamento, laudos emitidos e documentos pendentes.
- Pendências por prazo e etapa.
- Trabalhos sem responsável e itens aguardando revisão.
- Atividade recente e alertas documentais.
- Ações rápidas para cadastrar cliente, iniciar projeto, convidar funcionário e abrir dossiês.
- Nunca apresentar números fictícios nem misturar registros de demonstração com dados reais.

## Equipe e acessos
- Convite por e-mail vinculado à empresa e aceite com o mesmo e-mail.
- Papéis: proprietário, administrador, gestor, revisor, profissional, avaliador, perito, colaborador e consulta.
- Permissões por ação e por organização, não apenas esconder itens de menu.
- Preservar ao menos um administrador ativo; transferência de propriedade é fluxo formal.
- Funcionário suspenso perde acesso aos recursos da empresa.
- Registrar convites, mudanças de papel/status e operações sensíveis na auditoria.
- Profissionais habilitados (CREA/CAU/outros) são cadastros técnicos separados das contas de acesso; vincular conta quando houver correspondência validada.

## Modelo de dados a consolidar
O schema atual já possui organizations, clients, business_projects, business_project_clients, properties, jobs, appraisals, market_samples, market_searches, calculations, inspections, documents, property_evidence, reports, report_versions, report_files e dossier_snapshots.
Antes de impor cardinalidades, revisar dados legados e chaves:
- business_projects deve referenciar exatamente um client_id.
- Cada business_project deve conter exatamente um imóvel principal.
- jobs, pesquisas, avaliações, cálculos, vistorias, documentos e laudos devem estar associados ao projeto e ao imóvel corretos.
- Não apagar a ponte business_project_clients nem criar restrições únicas antes de migrar e validar registros existentes.
- Migração deve preservar IDs, tenant organization_id, auditoria e vínculos.
- Todas as tabelas expostas devem manter RLS e políticas tenant-scoped.

## Fases de implementação
1. Navegação e dashboard empresarial.
2. Gestão de clientes e projetos com relação 1:N (cliente -> projetos) e 1:1 (projeto -> imóvel principal).
3. Equipe, convites, papéis e permissões com testes positivos e negativos.
4. Workspace de projeto com pesquisas, vistorias, cálculos, documentação e histórico.
5. Laudo oficial versionado e dossiê ZIP validado.
6. Motores de avaliação urbana e rural, com métodos normativos progressivos.

## Critérios de aceite
- Dashboard usa dados reais e estados vazios úteis.
- Menus iniciam recolhidos e permanecem acessíveis.
- Nenhum módulo operacional desaparece por estar agrupado.
- Um cliente pode ter vários projetos sem duplicar cadastro.
- Cada projeto tem um imóvel principal, sem reutilização acidental entre projetos.
- Acesso é validado no frontend e no banco (RLS/RPC).
- Build, TypeScript e testes passam; deploy de produção fica READY.
