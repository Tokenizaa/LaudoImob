# ADR-0002 — Supabase/Postgres e isolamento organizacional

- **Estado:** Aceito
- **Data:** 2027-01-01

## Contexto

O LaudoImob é multiempresa e precisa preservar dados operacionais, evidências e histórico com autorização por organização e trabalho técnico. A arquitetura vigente utiliza Supabase para PostgreSQL, Auth e Storage. Documentos históricos citam Firebase/Firestore, mas essa tecnologia não pertence à arquitetura atual.

## Decisão

Supabase/PostgreSQL é a persistência relacional oficial; Supabase Auth é a identidade/autenticação integrada; Supabase Storage é o repositório de objetos. Não introduzir Firebase/Firestore nem persistência alternativa como fonte de verdade.

Todo registro operacional deve respeitar o escopo da organização contratante. O vínculo organizacional deve ser validado no servidor e protegido por RLS/policies e permissões apropriadas. Não confiar em organization_id enviado pelo navegador sem validar o usuário e o escopo.

A hierarquia de domínio é **empresa → cliente → projeto → imóvel → trabalho técnico → documentos/evidências**. O projeto pertence ao cliente e à empresa; cada entidade descendente deve permanecer no mesmo escopo organizacional. A biblioteca global de conhecimento é uma exceção controlada, conforme suas permissões específicas.

## Alternativas consideradas

- Firestore/Firebase: rejeitado; contradiz a persistência atual e fragmentaria dados.
- Banco paralelo por módulo: rejeitado; cria duplicidade e dificulta transações e auditoria.
- Confiança exclusiva na UI para isolamento: rejeitada; autorização deve ser aplicada no backend e banco.

## Consequências

- Reutilizar tabelas e relacionamentos existentes antes de criar estruturas.
- Toda migration deve declarar constraints, índices necessários, RLS, policies, grants e rollback.
- Dados DEMO continuam isolados e identificados; nunca entram em cálculo real.
- Storage privado e URLs assinadas são preferidos para evidências privadas.
- Alterações em tenancy exigem novo ADR ou substituição formal deste.

## Critérios de conformidade

- Testes negativos provam que usuário de outra organização não lê nem altera registros.
- Rotas e RPCs verificam organização, trabalho, permissões e vínculos.
- Documentos e evidências carregam o escopo correto.
- Não há nova fonte de persistência concorrente.
