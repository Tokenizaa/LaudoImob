-- SECURITY DEFINER routines in public must never be callable by anonymous visitors.
-- Trigger functions remain callable by PostgreSQL triggers; application RPC grants to
-- authenticated are preserved and their own authorization checks remain in force.
DO $$
DECLARE fn record;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', fn.signature);
  END LOOP;
END;
$$;
