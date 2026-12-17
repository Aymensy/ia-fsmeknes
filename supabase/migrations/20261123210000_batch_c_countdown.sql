-- Batch C: Hidden-by-default Exam Countdown (Africa/Casablanca)

BEGIN;

CREATE TABLE IF NOT EXISTS public.site_countdown (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_enabled boolean NOT NULL DEFAULT false,
  title text NOT NULL DEFAULT 'Examens • Session S1' CHECK (char_length(btrim(title)) > 0 AND char_length(title) <= 80),
  target_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.site_countdown (id, is_enabled, title, target_at)
VALUES (1, false, 'Examens • Session S1', '2027-01-15T08:30:00+01:00'::timestamptz)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.site_countdown ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "site_countdown_public_select" ON public.site_countdown;
CREATE POLICY "site_countdown_public_select"
  ON public.site_countdown FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "site_countdown_admin_write" ON public.site_countdown;
CREATE POLICY "site_countdown_admin_write"
  ON public.site_countdown FOR ALL
  TO authenticated
  USING ((SELECT private.is_admin()))
  WITH CHECK ((SELECT private.is_admin()));

COMMIT;
