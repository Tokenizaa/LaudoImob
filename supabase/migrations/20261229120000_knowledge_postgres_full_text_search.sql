-- Busca documental nativa do PostgreSQL: sem dependência de embeddings ou serviço externo.
create extension if not exists pg_trgm;

alter table public.knowledge_document_chunks
  add column if not exists search_vector tsvector
  generated always as (to_tsvector('portuguese', coalesce(conteudo, ''))) stored;

alter table public.knowledge_legal_chunks
  add column if not exists search_vector tsvector
  generated always as (
    to_tsvector('portuguese',
      coalesce(conteudo, '') || ' ' || coalesce(artigo, '') || ' ' ||
      coalesce(paragrafo, '') || ' ' || coalesce(inciso, '') || ' ' ||
      coalesce(alinea, '') || ' ' || coalesce(capitulo, '') || ' ' || coalesce(secao, '')
    )
  ) stored;

create index if not exists idx_knowledge_chunks_search_vector
  on public.knowledge_document_chunks using gin (search_vector);
create index if not exists idx_legal_chunks_search_vector
  on public.knowledge_legal_chunks using gin (search_vector);

-- Índices auxiliares para correspondência aproximada/substring em português.
create index if not exists idx_knowledge_chunks_content_trgm
  on public.knowledge_document_chunks using gin (conteudo gin_trgm_ops);
create index if not exists idx_legal_chunks_content_trgm
  on public.knowledge_legal_chunks using gin (conteudo gin_trgm_ops);

comment on column public.knowledge_document_chunks.search_vector is
  'Índice lexical português para busca textual nativa; não depende de embeddings.';
comment on column public.knowledge_legal_chunks.search_vector is
  'Índice lexical português sobre conteúdo e dispositivos jurídicos; não depende de embeddings.';
