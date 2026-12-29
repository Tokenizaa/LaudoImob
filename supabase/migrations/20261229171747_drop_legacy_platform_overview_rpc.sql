-- The production Super Admin frontend now exclusively uses get_platform_overview_secure().
-- Retire the legacy RPC that exposed obsolete operational collection fields.
DROP FUNCTION IF EXISTS public.get_platform_overview();
