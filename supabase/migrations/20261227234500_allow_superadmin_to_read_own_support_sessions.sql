drop policy if exists platform_support_sessions_select_own on public.platform_support_sessions;
create policy platform_support_sessions_select_own
on public.platform_support_sessions for select to authenticated
using (admin_uid = auth.uid() and public.is_superadmin());