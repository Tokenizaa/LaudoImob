# Inicialização Segura do Primeiro Superadmin (Supabase)

Nenhuma senha ou credencial administrativa fica fixa no código.

## Procedimento (SQL Editor do Supabase — role `postgres`)

1. Crie sua conta normalmente pela tela de cadastro/login (Supabase Auth) ou convide o usuário no painel **Authentication → Users**.
2. Confirme o e-mail do usuário.
3. No **SQL Editor** do projeto Supabase remoto, execute:

```sql
UPDATE public.user_profiles
SET is_superadmin = true
WHERE lower(email) = lower('SEU_EMAIL_VERIFICADO@DOMINIO.COM');
```

4. Verifique:

```sql
SELECT id, email, display_name, is_superadmin, status
FROM public.user_profiles
WHERE is_superadmin = true;
```

## Segurança
- O trigger `trg_prevent_profile_escalation` impede que qualquer usuário autenticado (mesmo `owner` ou `admin`) altere a coluna `is_superadmin` via API cliente.
- Somente execuções privilegiadas (`postgres` no SQL Editor ou `service_role` estritamente no backend) podem promover ou revogar `is_superadmin`.
