CREATE TABLE IF NOT EXISTS public.myprospects_opt_outs (
  email text PRIMARY KEY CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
  requested_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
