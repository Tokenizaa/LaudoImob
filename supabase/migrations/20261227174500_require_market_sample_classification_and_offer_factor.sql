ALTER TABLE public.market_samples
  ALTER COLUMN transaction_type SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'market_samples_transaction_type_check'
      AND conrelid = 'public.market_samples'::regclass
  ) THEN
    ALTER TABLE public.market_samples
      ADD CONSTRAINT market_samples_transaction_type_check
      CHECK (transaction_type IN ('oferta', 'transacao'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'market_samples_offer_factor_check'
      AND conrelid = 'public.market_samples'::regclass
  ) THEN
    ALTER TABLE public.market_samples
      ADD CONSTRAINT market_samples_offer_factor_check
      CHECK (
        (
          transaction_type = 'transacao'
          AND (factor_offer IS NULL OR abs(factor_offer - 1.0) <= 0.0000001)
        )
        OR
        (
          transaction_type = 'oferta'
          AND factor_offer IS NOT NULL
          AND factor_offer > 0
          AND NULLIF(btrim(factor_offer_justification), '') IS NOT NULL
        )
      );
  END IF;
END $$;
