# MEMORY — Política de Memória de onboarding_guide

- Durante o onboarding: manter apenas contexto mínimo da etapa atual, campos já preenchidos necessários à orientação e resumo das mensagens da sessão no rascunho local (`basetecnica:onboarding_draft_v1:{uid}`), preservando continuidade em caso de pausa/retomada.
- Após criação da organização: respeitar estritamente o isolamento multi-tenant (`organizations/{orgId}`).
- Não armazenar documentos completos, senhas, tokens ou PII desnecessária em memória de agente.
- Registrar alterações operacionais efetivas nos logs de auditoria da organização com origem (`chat`, `formulario`, `automacao`, `sistema`), agente executor, campos alterados e valores antes/depois quando aplicável.
