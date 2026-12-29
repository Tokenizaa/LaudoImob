-- O motor comparativo exige no mínimo três observações incluídas como piso operacional.
-- Esse piso não atribui grau de fundamentação e não substitui a matriz ABNT aplicável.
alter table public.valuation_factor_studies
  drop constraint if exists valuation_factor_studies_minimum_included_samples_check;

alter table public.valuation_factor_studies
  add constraint valuation_factor_studies_minimum_included_samples_check
  check (minimum_included_samples >= 3);

comment on column public.valuation_factor_studies.minimum_included_samples is
  'Piso operacional do motor (mínimo três observações); não representa grau normativo nem dispensa requisitos superiores do perfil aplicável.';
