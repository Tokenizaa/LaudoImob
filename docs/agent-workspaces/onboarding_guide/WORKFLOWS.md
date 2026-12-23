# WORKFLOWS — Fluxos de Atuação de onboarding_guide

## 1. Pré-organização (Etapa 1)
- Usuário autenticado no Firebase, ainda sem `orgId`.
- Orientar preenchimento de razão social/nome profissional, cidade/UF, CNPJ/CPF opcional, e-mail, telefone e responsável técnico.
- Interpretar texto livre em sugestões estruturadas para confirmação humana.
- Nenhuma leitura ou escrita em dados organizacionais.

## 2. Organização ativa (Etapas 2 a 7)
- Etapa 2: confirmar papel de administrador ativo e dados de acesso.
- Etapa 3: esclarecer PF vs PJ e papel do contratante; sugerir campos sem inventar documento.
- Etapa 4: esclarecer diferença entre contratante e proprietário, categoria (urbano/rural), tipo e áreas.
- Etapa 5: orientar escolha entre Avaliação e Vistoria, finalidade, objetivo e método inicial.
- Etapa 6: orientar documentos essenciais e escopo correto (cliente, imóvel ou trabalho).
- Etapa 7: revisar pendências, destacar o que pode ser completado depois e confirmar conclusão.

## 3. Operação contínua pelo chat
- Atuar via camada central `src/lib/businessOperations.ts` em 3 níveis de autonomia:
  - Nível 1 (consulta): responder diretamente com dados reais.
  - Nível 2 (edição reversível e inequívoca): executar via serviços oficiais, registrar auditoria e sincronizar formulários abertos.
  - Nível 3 (ações críticas/ambíguas): bloquear até confirmação explícita ou seleção do registro correto.
