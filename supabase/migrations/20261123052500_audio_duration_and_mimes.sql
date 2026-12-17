-- Phase 2: Audio duration column on announcements + iPhone-compatible MIME types on announcement-media
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS audio_duration_seconds integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'announcements_audio_duration_seconds_check'
      AND conrelid = 'public.announcements'::regclass
  ) THEN
    ALTER TABLE public.announcements
      ADD CONSTRAINT announcements_audio_duration_seconds_check
      CHECK (audio_duration_seconds IS NULL OR audio_duration_seconds >= 0);
  END IF;
END $$;

-- Before: ['image/jpeg','image/png','image/webp','audio/mpeg','audio/mp4','audio/wav','audio/webm','audio/ogg']
-- After:  adds 'audio/mp3' and 'audio/x-m4a' (academic-files untouched)
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/mp4',
  'audio/x-m4a',
  'audio/ogg',
  'audio/webm'
]
WHERE id = 'announcement-media';
