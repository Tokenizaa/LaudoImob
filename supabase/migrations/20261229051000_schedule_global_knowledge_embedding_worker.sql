-- Run the global embedding worker from Supabase Cron every minute.
-- The endpoint credential is stored only in Supabase Vault, never in source control.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'laudoimob-global-knowledge-embeddings',
  '* * * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'knowledge_worker_url')
      || '/api/internal/knowledge-embeddings/process',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'knowledge_worker_secret')
    ),
    timeout_milliseconds := 55000
  );
  $job$
);
