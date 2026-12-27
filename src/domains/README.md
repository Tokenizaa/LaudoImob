# Domínios da aplicação

A aplicação é organizada por domínios de negócio. Cada domínio é responsável por sua interface, casos de uso e contratos próprios.

## Estrutura-alvo

- `operacao/`: clientes, projetos, imóveis, trabalhos técnicos e documentação vinculada ao projeto.
- `conhecimento/`: biblioteca institucional, fontes, processamento, indexação e recuperação.
- `inteligencia/`: agentes, departamentos, tarefas e orquestração.
- `administracao/`: empresa, equipe, permissões e configurações.
- `academia/`: cursos, tutoriais e materiais de capacitação.
- `shared/`: componentes e contratos realmente transversais.
- `infrastructure/`: adaptadores de Supabase, armazenamento, provedores e serviços externos.

## Regras de dependência

1. Um domínio não importa componentes de apresentação de outro domínio.
2. Integrações entre domínios passam por contratos/casos de uso explícitos.
3. Infraestrutura não contém regras de negócio.
4. `shared/` não é depósito de código sem dono; só recebe elementos usados por mais de um domínio.
5. A operação é organizada por projeto. Imóveis, trabalhos e documentos não voltam a ser destinos globais independentes.
6. A desmontagem não autoriza apagar dados reais, acervo institucional ou histórico.

A Fase 2 cria esta fronteira e remove a execução das telas operacionais antigas. A implementação funcional dos domínios ocorre na Fase 3 e seguintes.
