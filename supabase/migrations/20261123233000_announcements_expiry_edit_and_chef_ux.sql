-- Announcement expiry (expires_at) — hidden from students after expiry, kept for staff
BEGIN;

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_announcements_expires_at
  ON public.announcements (expires_at)
  WHERE expires_at IS NOT NULL;

COMMIT;
