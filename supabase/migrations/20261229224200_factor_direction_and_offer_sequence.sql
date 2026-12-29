-- Fase 3.1: explicita direção dos fatores e sequência do fator de oferta.
alter table public.valuation_factor_studies
  add column if not exists offer_adjustment_order text not null
  default 'before_factor_aggregation'
  check (offer_adjustment_order = 'before_factor_aggregation');

alter table public.valuation_factor_studies
  alter column offer_adjustment_order drop default;

alter table public.valuation_factor_studies
  drop constraint if exists valuation_factor_studies_offer_order_snapshot_check;
alter table public.valuation_factor_studies
  add constraint valuation_factor_studies_offer_order_snapshot_check
  check (
    study_snapshot ? 'offerAdjustmentOrder'
    and study_snapshot ->> 'offerAdjustmentOrder' = offer_adjustment_order
  );

create or replace function public.validate_factor_study_direction_and_sequence()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_factor jsonb;
  v_direction text;
begin
  if new.status = 'confirmed' then
    if new.offer_adjustment_order <> 'before_factor_aggregation'
      or new.study_snapshot ->> 'offerAdjustmentOrder' <> 'before_factor_aggregation' then
      raise exception 'Sequência do fator de oferta não suportada ou não declarada.';
    end if;

    for v_factor in select value from jsonb_array_elements(new.study_snapshot -> 'factors')
    loop
      v_direction := v_factor ->> 'applicationDirection';
      if v_direction not in ('sample_to_subject', 'subject_to_sample') then
        raise exception 'Direção de aplicação ausente ou inválida no fator %.', v_factor ->> 'id';
      end if;
    end loop;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_validate_factor_study_direction_and_sequence on public.valuation_factor_studies;
create trigger trg_validate_factor_study_direction_and_sequence
  before insert or update on public.valuation_factor_studies
  for each row execute function public.validate_factor_study_direction_and_sequence();

comment on column public.valuation_factor_studies.offer_adjustment_order is
  'Sequência explícita: fator de oferta antes da agregação dos demais fatores, conforme regra documentada no snapshot.';
