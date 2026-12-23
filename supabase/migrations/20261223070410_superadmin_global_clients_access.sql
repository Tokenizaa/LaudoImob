drop policy if exists clients_superadmin_all on public.clients;
create policy clients_superadmin_all on public.clients
for all to authenticated
using ((select public.is_superadmin()))
with check ((select public.is_superadmin()));
