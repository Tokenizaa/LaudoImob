-- Fase 3.1: endurece validação de direção e unicidade dos fatores no snapshot confirmado.
create or replace function public.validate_factor_study_direction_and_sequence()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_factor jsonb;
  v_direction text;
  v_factor_count integer;
  v_distinct_factor_count integer;
  v_region_count integer;
  v_distinct_region_count integer;
begin
  if new.status = 'confirmed' then
    if new.offer_adjustment_order <> 'before_factor_aggregation'
      or new.study_snapshot ->> 'offerAdjustmentOrder' is distinct from 'before_factor_aggregation' then
      raise exception 'Sequência do fator de oferta não suportada ou não declarada.';
    end if;

    select count(*), count(distinct factor ->> 'id')
    into v_factor_count, v_distinct_factor_count
    from jsonb_array_elements(new.study_snapshot -> 'factors') as factor;

    if v_factor_count = 0 or v_factor_count <> v_distinct_factor_count then
      raise exception 'Estudo confirmado exige fatores e identificadores únicos.';
    end if;

    select cardinality(new.region_codes), count(distinct region_code)
    into v_region_count, v_distinct_region_count
    from unnest(new.region_codes) as region_code;

    if v_region_count <> v_distinct_region_count then
      raise exception 'O escopo regional do estudo não pode conter códigos duplicados.';
    end if;

    for v_factor in select value from jsonb_array_elements(new.study_snapshot -> 'factors')
    loop
      v_direction := v_factor ->> 'applicationDirection';
      if v_direction is null or v_direction not in ('sample_to_subject', 'subject_to_sample') then
        raise exception 'Direção de aplicação ausente ou inválida no fator %.', v_factor ->> 'id';
      end if;
    end loop;
  end if;
  return new;
end;
$function$;

comment on function public.validate_factor_study_direction_and_sequence() is
  'Valida sequência de oferta, direção explícita, presença e unicidade dos fatores e códigos regionais antes da confirmação.';
