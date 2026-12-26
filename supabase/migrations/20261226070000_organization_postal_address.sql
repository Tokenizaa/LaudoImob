ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS zip_code text, ADD COLUMN IF NOT EXISTS neighborhood text;
COMMENT ON COLUMN public.organizations.zip_code IS 'CEP do endereço cadastral da organização/profissional.';
COMMENT ON COLUMN public.organizations.neighborhood IS 'Bairro do endereço cadastral da organização/profissional.';
