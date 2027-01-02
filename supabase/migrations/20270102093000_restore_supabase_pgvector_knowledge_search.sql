-- Restore semantic retrieval on Supabase-native pgvector.
-- Canonical embedding model: intfloat/multilingual-e5-small (384 dimensions).
-- Existing JSONB embeddings are retained during the transition; the typed vector
-- columns become the authoritative index for similarity search.

create schema if not exists extensions;
create extension if not exists vector with schema extensions;

alter table public.knowledge_document_chunks
  add column if not exists embedding_vector extensions.vector(384);

alter table public.knowledge_legal_chunks
  add column if not exists embedding_vector extensions.vector(384);

create index if not exists idx_knowledge_chunks_embedding_vector_hnsw
  on public.knowledge_document_chunks
  using hnsw (embedding_vector extensions.vector_cosine_ops)
  where embedding_vector is not null;

create index if not exists idx_legal_chunks_embedding_vector_hnsw
  on public.knowledge_legal_chunks
  using hnsw (embedding_vector extensions.vector_cosine_ops)
  where embedding_vector is not null;

create or replace function public.search_knowledge_document_chunks_vector(
  p_query_embedding extensions.vector(384),
  p_limit integer default 100,
  p_tema text default null,
  p_metodo text default null,
  p_tipo_documental text default null,
  p_instituicao text default null,
  p_document_id text default null
)
returns table (
  id text, document_id text, pagina integer, secao text, subsecao text, ordem integer,
  conteudo text, conteudo_estruturado jsonb, metadados jsonb, embedding jsonb,
  embedding_model text, criado_em timestamptz, similarity double precision, document jsonb
)
language sql stable security invoker
set search_path = public, extensions, pg_temp
as $$
  select c.id, c.document_id, c.pagina, c.secao, c.subsecao, c.ordem,
    c.conteudo, c.conteudo_estruturado, c.metadados, c.embedding,
    c.embedding_model, c.criado_em,
    greatest(0::double precision, 1 - (c.embedding_vector OPERATOR(extensions.<=>) p_query_embedding)) as similarity,
    to_jsonb(d) as document
  from public.knowledge_document_chunks c
  join public.knowledge_documents d on d.id = c.document_id
  where c.embedding_vector is not null
    and d.status_processamento = 'indexado'
    and (p_document_id is null or c.document_id = p_document_id)
    and (p_tema is null or d.assunto_tecnico @> array[p_tema]::text[])
    and (p_metodo is null or d.metodo_avaliacao @> array[p_metodo]::text[])
    and (p_tipo_documental is null or d.tipo_documental = p_tipo_documental)
    and (p_instituicao is null or d.instituicao ilike '%' || p_instituicao || '%')
  order by c.embedding_vector OPERATOR(extensions.<=>) p_query_embedding
  limit greatest(1, least(coalesce(p_limit, 100), 500));
$$;

create or replace function public.search_knowledge_legal_chunks_vector(
  p_query_embedding extensions.vector(384),
  p_limit integer default 100,
  p_tipo_ato text default null,
  p_juriscao text default null,
  p_uf text default null,
  p_tribunal text default null,
  p_assunto_juridico text default null,
  p_ramo_direito text default null,
  p_situacao text default null,
  p_texto_consolidado boolean default null,
  p_document_id text default null
)
returns table (
  id text, document_id text, artigo text, paragrafo text, inciso text, alinea text,
  capitulo text, secao text, pagina integer, ordem integer, conteudo text,
  conteudo_estruturado jsonb, metadados jsonb, embedding jsonb, embedding_model text,
  criado_em timestamptz, similarity double precision, document jsonb
)
language sql stable security invoker
set search_path = public, extensions, pg_temp
as $$
  select c.id, c.document_id, c.artigo, c.paragrafo, c.inciso, c.alinea,
    c.capitulo, c.secao, c.pagina, c.ordem, c.conteudo,
    c.conteudo_estruturado, c.metadados, c.embedding, c.embedding_model, c.criado_em,
    greatest(0::double precision, 1 - (c.embedding_vector OPERATOR(extensions.<=>) p_query_embedding)) as similarity,
    to_jsonb(d) as document
  from public.knowledge_legal_chunks c
  join public.knowledge_legal_documents d on d.id = c.document_id
  where c.embedding_vector is not null
    and d.status_processamento = 'indexado'
    and (p_document_id is null or c.document_id = p_document_id)
    and (p_tipo_ato is null or d.tipo_ato = p_tipo_ato)
    and (p_juriscao is null or d.juriscao = p_juriscao)
    and (p_uf is null or d.uf = p_uf)
    and (p_tribunal is null or d.tribunal ilike '%' || p_tribunal || '%')
    and (p_assunto_juridico is null or d.assunto_juridico @> array[p_assunto_juridico]::text[])
    and (p_ramo_direito is null or d.ramo_direito @> array[p_ramo_direito]::text[])
    and (p_situacao is null or d.situacao = p_situacao)
    and (p_texto_consolidado is null or d.texto_consolidado = p_texto_consolidado)
  order by c.embedding_vector OPERATOR(extensions.<=>) p_query_embedding
  limit greatest(1, least(coalesce(p_limit, 100), 500));
$$;

revoke all on function public.search_knowledge_document_chunks_vector(extensions.vector, integer, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.search_knowledge_legal_chunks_vector(extensions.vector, integer, text, text, text, text, text, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.search_knowledge_document_chunks_vector(extensions.vector, integer, text, text, text, text, text) to service_role;
grant execute on function public.search_knowledge_legal_chunks_vector(extensions.vector, integer, text, text, text, text, text, text, text, boolean, text) to service_role;

comment on column public.knowledge_document_chunks.embedding_vector is
  'Embedding tipado PGVector (384 dimensões; intfloat/multilingual-e5-small), usado pela busca semântica no Supabase.';
comment on column public.knowledge_legal_chunks.embedding_vector is
  'Embedding tipado PGVector (384 dimensões; intfloat/multilingual-e5-small), usado pela busca semântica no Supabase.';
