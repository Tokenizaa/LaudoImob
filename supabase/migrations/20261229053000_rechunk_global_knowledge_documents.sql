-- Re-fragment eligible institutional documents so no embedding is built from
-- only the first 2,000 characters of a much larger stored chunk.
do $$
begin
  if exists (
    select 1 from public.knowledge_document_chunks c
    join public.knowledge_documents d on d.id = c.document_id
    where d.status_processamento in ('indexado','baixado','processado')
      and c.embedding is not null
  ) or exists (
    select 1 from public.knowledge_legal_chunks c
    join public.knowledge_legal_documents d on d.id = c.document_id
    where d.status_processamento in ('indexado','baixado','processado')
      and c.embedding is not null
  ) then
    raise exception 'Refragmentação abortada: já existem embeddings em documentos elegíveis.';
  end if;
end;
$$;

create temporary table _knowledge_technical_rechunk on commit drop as
with expanded as (
  select c.*, s.segment_index,
    substring(c.conteudo from (s.segment_index * 1400 + 1) for 1600) as segment_content,
    greatest(1, ceil(greatest(length(c.conteudo) - 1600, 0)::numeric / 1400)::integer + 1) as segment_count
  from public.knowledge_document_chunks c
  join public.knowledge_documents d on d.id = c.document_id
  cross join lateral generate_series(0,greatest(0,ceil(greatest(length(c.conteudo)-1600,0)::numeric/1400)::integer)) as s(segment_index)
  where d.status_processamento in ('indexado','baixado','processado')
), ranked as (
  select *, row_number() over (partition by document_id order by ordem,segment_index)-1 as new_order
  from expanded
)
select
  case when segment_index=0 then id else 'kchk_'||replace(gen_random_uuid()::text,'-','') end as id,
  document_id,pagina,secao,subsecao,new_order::integer as ordem,segment_content as conteudo,
  coalesce(conteudo_estruturado,'{}'::jsonb)||jsonb_build_object('fragmento',segment_index+1,'total_fragmentos',segment_count,'chunk_origem',id) as conteudo_estruturado,
  coalesce(metadados,'{}'::jsonb)||jsonb_build_object('refragmentado_em',now(),'fragmento',segment_index+1,'total_fragmentos',segment_count) as metadados,
  null::jsonb as embedding,null::text as embedding_model,criado_em
from ranked;

delete from public.knowledge_document_chunks c using public.knowledge_documents d
where d.id=c.document_id and d.status_processamento in ('indexado','baixado','processado');

insert into public.knowledge_document_chunks(id,document_id,pagina,secao,subsecao,ordem,conteudo,conteudo_estruturado,metadados,embedding,embedding_model,criado_em)
select id,document_id,pagina,secao,subsecao,ordem,conteudo,conteudo_estruturado,metadados,embedding,embedding_model,criado_em
from _knowledge_technical_rechunk order by document_id,ordem;

create temporary table _knowledge_legal_rechunk on commit drop as
with expanded as (
  select c.*, s.segment_index,
    substring(c.conteudo from (s.segment_index * 1400 + 1) for 1600) as segment_content,
    greatest(1, ceil(greatest(length(c.conteudo) - 1600, 0)::numeric / 1400)::integer + 1) as segment_count
  from public.knowledge_legal_chunks c
  join public.knowledge_legal_documents d on d.id = c.document_id
  cross join lateral generate_series(0,greatest(0,ceil(greatest(length(c.conteudo)-1600,0)::numeric/1400)::integer)) as s(segment_index)
  where d.status_processamento in ('indexado','baixado','processado')
), ranked as (
  select *, row_number() over (partition by document_id order by ordem,segment_index)-1 as new_order
  from expanded
)
select
  case when segment_index=0 then id else 'lchk_'||replace(gen_random_uuid()::text,'-','') end as id,
  document_id,artigo,paragrafo,inciso,alinea,capitulo,secao,pagina,new_order::integer as ordem,
  segment_content as conteudo,
  coalesce(conteudo_estruturado,'{}'::jsonb)||jsonb_build_object('fragmento',segment_index+1,'total_fragmentos',segment_count,'chunk_origem',id) as conteudo_estruturado,
  coalesce(metadados,'{}'::jsonb)||jsonb_build_object('refragmentado_em',now(),'fragmento',segment_index+1,'total_fragmentos',segment_count) as metadados,
  null::jsonb as embedding,null::text as embedding_model,criado_em
from ranked;

delete from public.knowledge_legal_chunks c using public.knowledge_legal_documents d
where d.id=c.document_id and d.status_processamento in ('indexado','baixado','processado');

insert into public.knowledge_legal_chunks(id,document_id,artigo,paragrafo,inciso,alinea,capitulo,secao,pagina,ordem,conteudo,conteudo_estruturado,metadados,embedding,embedding_model,criado_em)
select id,document_id,artigo,paragrafo,inciso,alinea,capitulo,secao,pagina,ordem,conteudo,conteudo_estruturado,metadados,embedding,embedding_model,criado_em
from _knowledge_legal_rechunk order by document_id,ordem;
