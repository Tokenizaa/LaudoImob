do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='platform_conversations') then
    alter publication supabase_realtime add table public.platform_conversations;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='platform_messages') then
    alter publication supabase_realtime add table public.platform_messages;
  end if;
end $$;
