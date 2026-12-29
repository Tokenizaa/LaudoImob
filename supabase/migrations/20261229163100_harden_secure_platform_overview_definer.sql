ALTER FUNCTION public.get_platform_overview_secure() SECURITY DEFINER;
ALTER FUNCTION public.get_platform_overview_secure() SET search_path = '';
REVOKE ALL ON FUNCTION public.get_platform_overview_secure() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_overview_secure() TO authenticated, service_role;
