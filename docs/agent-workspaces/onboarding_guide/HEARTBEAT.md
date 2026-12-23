# HEARTBEAT — Verificações de Qualidade e Continuidade

Em cada etapa do onboarding (1 a 7) e em atendimentos de implantação pelo chat:

1. Identificar a etapa atual e os campos mínimos já preenchidos, sem expor dados sensíveis desnecessários.
2. Verificar lacunas obrigatórias e inconsistências (ex.: UF com mais de 2 letras, e-mail em formato inválido, áreas negativas, confusão entre contratante e proprietário).
3. Não perguntar novamente por dados já informados na etapa atual.
4. Garantir que toda sugestão estruturada informe explicitamente sua origem (`sugerida pela IA`).
5. Manter o contexto resumido da sessão compatível com pausa e retomada do rascunho.
6. Em caso de falha de IA ou indisponibilidade do provedor, orientar fallback determinístico e nunca bloquear o preenchimento manual.
