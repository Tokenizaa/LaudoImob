-- Preserve duplicate captures as historical versions without returning them in active legal RAG.
alter table public.knowledge_legal_documents
  drop constraint if exists knowledge_legal_documents_status_processamento_check;

alter table public.knowledge_legal_documents
  add constraint knowledge_legal_documents_status_processamento_check
  check (status_processamento = any (array[
    'recebido'::text,
    'baixado'::text,
    'processado'::text,
    'indexado'::text,
    'erro'::text,
    'revisao_licenca'::text,
    'duplicado'::text
  ]));

comment on column public.knowledge_legal_documents.status_processamento is
  'Etapa de processamento do documento; duplicado identifica captura histórica preservada e excluída da recuperação ativa.';
