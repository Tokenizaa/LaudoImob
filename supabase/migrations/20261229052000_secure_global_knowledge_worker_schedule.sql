-- Ensure scheduled worker requests pass Vercel Deployment Protection.
-- The bypass token remains in Vault and is never committed to this repository.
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
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'knowledge_worker_secret'),
      'x-vercel-protection-bypass', (select decrypted_secret from vault.decrypted_secrets where name = 'vercel_automation_bypass')
    ),
    timeout_milliseconds := 55000
  );
  $job$
);
