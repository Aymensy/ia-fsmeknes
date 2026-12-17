-- Built-in Bug Tracking & Student Issue Reports (Service Role Only)
CREATE TABLE IF NOT EXISTS public.bug_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('auto', 'manual')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'ignored')),
  category text NOT NULL CHECK (
    category IN (
      'runtime_error',
      'render_error',
      'api_error',
      'pdf_broken',
      'wrong_category',
      'ui_bug',
      'upload_issue',
      'other'
    )
  ),
  message text NOT NULL CHECK (char_length(btrim(message)) > 0 AND char_length(message) <= 1000),
  stack_trace text CHECK (stack_trace IS NULL OR char_length(stack_trace) <= 4000),
  page_url text NOT NULL CHECK (char_length(btrim(page_url)) > 0 AND char_length(page_url) <= 500),
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 320),
  viewport text CHECK (viewport IS NULL OR char_length(viewport) <= 40),
  context jsonb,
  fingerprint text NOT NULL CHECK (char_length(btrim(fingerprint)) > 0 AND char_length(fingerprint) <= 64),
  occurrence_count integer NOT NULL DEFAULT 1 CHECK (occurrence_count >= 1),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by text CHECK (resolved_by IS NULL OR char_length(resolved_by) <= 160),
  ip_subnet text
);

CREATE INDEX IF NOT EXISTS idx_bug_reports_status_last_seen
  ON public.bug_reports (status, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_bug_reports_fingerprint_status
  ON public.bug_reports (fingerprint, status);

CREATE INDEX IF NOT EXISTS idx_bug_reports_subnet_source_created
  ON public.bug_reports (ip_subnet, source, created_at DESC)
  WHERE ip_subnet IS NOT NULL;

ALTER TABLE public.bug_reports ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'bug_reports'
      AND policyname = 'bug_reports_service_role_all'
  ) THEN
    CREATE POLICY "bug_reports_service_role_all"
      ON public.bug_reports FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.increment_bug_report_occurrence(report_id uuid)
RETURNS TABLE (id uuid, occurrence_count integer, last_seen_at timestamptz)
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  UPDATE public.bug_reports
  SET occurrence_count = public.bug_reports.occurrence_count + 1,
      last_seen_at = now()
  WHERE public.bug_reports.id = report_id
    AND public.bug_reports.status = 'open'
  RETURNING public.bug_reports.id, public.bug_reports.occurrence_count, public.bug_reports.last_seen_at;
$$;
