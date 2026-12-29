create or replace function public.prevent_calculation_snapshot_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.input_snapshot is not null and to_jsonb(new) is distinct from to_jsonb(old) then
    raise exception 'Versão de cálculo determinística é imutável. Registre uma nova versão de cálculo.';
  end if;
  return new;
end;
$$;

comment on function public.prevent_calculation_snapshot_mutation() is
  'Impede alterações em qualquer campo de uma versão de cálculo determinística depois da gravação do snapshot; correções devem gerar nova versão.';
