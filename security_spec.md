# Especificação de Segurança — BaseTécnica (Firestore Multi-Tenant)

## 1. Invariantes de Dados

1. **Isolamento Multi-Tenant:** Nenhum documento em `/organizations/{orgId}/**` pode ser lido, listado, criado, alterado ou excluído por um usuário que não seja membro ativo dessa `orgId`.
2. **Privacidade de PII (`/users/{userId}`):** Apenas o próprio titular (`request.auth.uid == userId`) pode ler ou atualizar seus dados pessoais.
3. **Integridade de Identidade:** `createdBy` / `ownerUid` / `actorUid` em qualquer criação deve corresponder exatamente a `request.auth.uid`, sendo imutável após criação.
4. **Controle de Papéis (RBAC):** Apenas membros com `role == 'admin'` podem alterar papéis em `members`, editar dados da organização ou gerenciar modelos. Nenhum usuário pode auto-promover seu papel após o ingresso.
5. **Imutabilidade de Auditoria e Laudos Emitidos:** `auditLogs` e `reports/{reportId}/versions` são estritamente *append-only* (criação permitida para membros verificados; `update` e `delete` negados a todos).
6. **Integridade Temporal:** `createdAt` e `updatedAt` exigem `request.time`.
7. **Proteção de Tamanho e IDs:** Todos os IDs seguem `^[a-zA-Z0-9_\-]+$` (<= 128 chars) e todas as strings possuem limite `.size()`.

## 2. Os 12 Payloads Maliciosos ("Dirty Dozen")

1. **Leitura Cross-Tenant:** Usuário da `org-A` tenta `get` em `/organizations/org-B/clients/c1`. -> *PERMISSION_DENIED*.
2. **Listagem Cross-Tenant:** Usuário autenticado sem vínculo tenta `list` em `/organizations/org-B/jobs`. -> *PERMISSION_DENIED*.
3. **Auto-Promoção de Papel:** Usuário `colaborador` tenta `update` em `/organizations/org-A/members/meu-uid` com `{ role: "admin" }`. -> *PERMISSION_DENIED*.
4. **Spoofing de `createdBy`:** Usuário `u1` tenta `create` em `/organizations/org-A/jobs/j1` com `{ createdBy: "outro-uid" }`. -> *PERMISSION_DENIED*.
5. **Shadow Field Injection:** Usuário tenta `create` em `/organizations/org-A/clients/c2` com campo extra `{ isVerifiedAdmin: true }`. -> *PERMISSION_DENIED*.
6. **Timestamp Forjado:** Usuário envia `createdAt: new Date("2020-01-01")` em vez de `serverTimestamp()`. -> *PERMISSION_DENIED*.
7. **Edição de Laudo Emitido (Bloqueio):** Usuário tenta `update` em `reports/r1` quando `locked == true` para alterar `title` ou `sections`. -> *PERMISSION_DENIED*.
8. **Mutação de Versão Imutável:** Admin tenta `update` ou `delete` em `reports/r1/versions/v1`. -> *PERMISSION_DENIED*.
9. **Adulteração de Audit Log:** Admin tenta `delete` em `auditLogs/log1`. -> *PERMISSION_DENIED*.
10. **ID Poisoning:** Usuário envia documento com ID contendo espaços/caracteres inválidos ou > 128 chars. -> *PERMISSION_DENIED*.
11. **PII Leak de Usuário:** Usuário `u1` tenta `get` em `/users/u2`. -> *PERMISSION_DENIED*.
12. **Payload Gigante (Value Poisoning):** Usuário envia `description` com 50.000 chars em `findings`. -> *PERMISSION_DENIED*.
