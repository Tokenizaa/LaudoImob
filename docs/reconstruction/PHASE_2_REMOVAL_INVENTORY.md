# Fase 2 — Inventário de desmontagem

**Repositório:** `Tokenizaa/LaudoImob`  
**Branch:** `main`  
**Escopo:** retirar a execução da interface operacional legada e preparar a estrutura por domínios, sem apagar dados reais.

## Removido da aplicação

As seguintes telas foram removidas do código ativo e do caminho de execução do `App.tsx`:

- `ClientsView.tsx`: antiga tela combinada de clientes/projetos.
- `PropertiesView.tsx`: listagem global de imóveis.
- `JobsListView.tsx`: listagem global de trabalhos técnicos.
- `JobDetailView.tsx`: detalhe operacional legado.
- `PropertyDossierView.tsx`: tela monolítica de dossiê.
- `DocumentCenterView.tsx`: central global de documentos.
- `PropertyOnboardingModal.tsx`: formulário/modal de imóvel acoplado à tela removida.

O menu global deixou de expor Imóveis, Trabalhos técnicos e Central de documentos como destinos independentes. As chaves antigas foram retiradas do contrato de navegação.

## Fronteira temporária

`src/domains/operacao/OperationFoundationView.tsx` é uma fronteira temporária e explícita. Ela impede que a aplicação continue executando as telas antigas enquanto o novo domínio é implementado na Fase 3. Não representa a operação final e não simula funcionalidades.

## Preservado intencionalmente

Foram mantidos, para auditoria e reaproveitamento seletivo nas próximas fases:

- Motor determinístico de avaliação e cálculos.
- Composição determinística de laudos e exportação de dossiês.
- Serviços de armazenamento e extração documental.
- Serviços de pesquisa de mercado.
- Tipos de domínio e mapeadores de dados.
- Biblioteca institucional, indexação e recuperação.
- Catálogo, documentos e infraestrutura dos agentes.
- Autenticação, RBAC, administração global, onboarding e serviços de auditoria.
- Fluxos especializados de avaliação, vistoria e produção documental que ainda precisam ser extraídos e integrados ao novo domínio, sem reintroduzir as telas antigas.

Esses elementos não são considerados automaticamente aprovados: serão revisados e integrados conforme os contratos das Fases 3 e 4.

## Banco de dados e arquivos

Nenhuma tabela, política RLS, função, bucket, arquivo de biblioteca ou registro de cliente foi apagado nesta fase. A remoção de estruturas de banco exige inventário de dependências, classificação de dados reais e plano de migração/rollback. Não foi aplicada migração destrutiva.

## Pendências que impedem declarar a fase homologada

- A validação automatizada de TypeScript, testes e build precisa concluir após os commits finais.
- A publicação Vercel está sujeita ao limite de deploy informado pelo provedor; o deploy não pode ser declarado validado.
- Os fluxos de criação/onboarding ainda presentes no shell serão consolidados na Fase 3; não devem ser tratados como arquitetura final.
- A auditoria completa do schema/RLS e da persistência real precisa ser feita antes de qualquer migração de banco.

## Critério de encerramento

A Fase 2 só será considerada homologada quando a validação automatizada passar e a aplicação não importar nem executar as telas operacionais removidas. O estado do banco permanece preservado até a transição planejada.
