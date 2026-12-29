-- Re-register the global embedding worker cron job.
-- This migration re-creates the job 'laudoimob-global-knowledge-embeddings'
-- which runs every minute and triggers the embedding worker.
-- The job uses Vault secrets for authentication (knowledge_worker_url,
-- knowledge_worker_secret, vercel_automation_bypass), which must already
-- be configured in the Supabase project Dashboard -> Settings -> Vault.
--
-- This migration is idempotent: if the job already exists, cron.schedule()
-- will raise a notice but will not fail (PostgreSQL behavior).
--
-- Prerequisites (already verified in the remote project):
--   - Extension pg_cron is enabled
--   - Extension supabase_vault is enabled
--   - Vault secrets: knowledge_worker_url, knowledge_worker_secret,
--     vercel_automation_bypass exist and have correct values.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'laudoimob-global-knowledge-embeddings',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'knowledge_worker_url')
      || '/api/internal/knowledge-embeddings/process',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'knowledge_worker_secret'),
      'x-vercel-protection-bypass', (select decrypted_secret from vault.decrypted_secrets where name = 'vercel_automation_bypass')
    ),
    timeout_milliseconds := 55000
  );
$$
);