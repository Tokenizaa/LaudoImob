-- Fallback trigram para consultas com grafia aproximada, executado apenas quando FTS não encontra resultados.
create or replace function public.search_knowledge_document_chunks_fuzzy(
  p_query text,
  p_limit integer default 200,
  p_tema text default null,
  p_metodo text default null,
  p_tipo_documental text default null,
  p_instituicao text default null,
  p_document_id text default null
)
returns table (
  id text, document_id text, pagina integer, secao text, subsecao text, ordem integer,
  conteudo text, conteudo_estruturado jsonb, metadados jsonb, embedding jsonb,
  embedding_model text, criado_em timestamptz, document jsonb
)
language sql stable security invoker
set search_path = public, pg_temp
as $$
  with query_terms as (
    select token
    from regexp_split_to_table(lower(coalesce(p_query, '')), '[^[:alnum:]]+') as token
    where length(token) >= 4
  )
  select c.id, c.document_id, c.pagina, c.secao, c.subsecao, c.ordem,
    c.conteudo, c.conteudo_estruturado, c.metadados, c.embedding,
    c.embedding_model, c.criado_em, to_jsonb(d) as document
  from public.knowledge_document_chunks c
  join public.knowledge_documents d on d.id = c.document_id
  cross join lateral (
    select max(word_similarity(t.token, c.conteudo)) as score from query_terms t
  ) fuzzy
  where d.status_processamento = 'indexado'
    and fuzzy.score >= 0.30
    and (p_document_id is null or c.document_id = p_document_id)
    and (p_tema is null or d.assunto_tecnico @> array[p_tema]::text[])
    and (p_metodo is null or d.metodo_avaliacao @> array[p_metodo]::text[])
    and (p_tipo_documental is null or d.tipo_documental = p_tipo_documental)
    and (p_instituicao is null or d.instituicao ilike '%' || p_instituicao || '%')
  order by fuzzy.score desc, c.ordem
  limit greatest(1, least(coalesce(p_limit, 200), 500));
$$;

create or replace function public.search_knowledge_legal_chunks_fuzzy(
  p_query text,
  p_limit integer default 200,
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
  criado_em timestamptz, document jsonb
)
language sql stable security invoker
set search_path = public, pg_temp
as $$
  with query_terms as (
    select token
    from regexp_split_to_table(lower(coalesce(p_query, '')), '[^[:alnum:]]+') as token
    where length(token) >= 4
  )
  select c.id, c.document_id, c.artigo, c.paragrafo, c.inciso, c.alinea,
    c.capitulo, c.secao, c.pagina, c.ordem, c.conteudo, c.conteudo_estruturado,
    c.metadados, c.embedding, c.embedding_model, c.criado_em, to_jsonb(d) as document
  from public.knowledge_legal_chunks c
  join public.knowledge_legal_documents d on d.id = c.document_id
  cross join lateral (
    select max(word_similarity(t.token, c.conteudo)) as score from query_terms t
  ) fuzzy
  where d.status_processamento = 'indexado'
    and fuzzy.score >= 0.30
    and (p_document_id is null or c.document_id = p_document_id)
    and (p_tipo_ato is null or d.tipo_ato = p_tipo_ato)
    and (p_juriscao is null or d.juriscao = p_juriscao)
    and (p_uf is null or d.uf = p_uf)
    and (p_tribunal is null or d.tribunal ilike '%' || p_tribunal || '%')
    and (p_assunto_juridico is null or d.assunto_juridico @> array[p_assunto_juridico]::text[])
    and (p_ramo_direito is null or d.ramo_direito @> array[p_ramo_direito]::text[])
    and (p_situacao is null or d.situacao = p_situacao)
    and (p_texto_consolidado is null or d.texto_consolidado = p_texto_consolidado)
  order by fuzzy.score desc, c.ordem
  limit greatest(1, least(coalesce(p_limit, 200), 500));
$$;

grant execute on function public.search_knowledge_document_chunks_fuzzy(text, integer, text, text, text, text, text) to service_role;
grant execute on function public.search_knowledge_legal_chunks_fuzzy(text, integer, text, text, text, text, text, text, text, boolean, text) to service_role;
