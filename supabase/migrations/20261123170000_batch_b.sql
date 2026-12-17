-- Batch B: Profile identity (display_name / custom_title), Announcement sender snapshot,
-- Resource SHA-256 deduplication, hardened profile guard trigger, and service_role storage meter.

BEGIN;

-- 1. Add identity columns to public.profiles with length constraints
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS custom_title text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_display_name_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_display_name_check
      CHECK (
        display_name IS NULL
        OR (char_length(btrim(display_name)) > 0 AND char_length(display_name) <= 40)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_custom_title_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_custom_title_check
      CHECK (
        custom_title IS NULL
        OR (char_length(btrim(custom_title)) > 0 AND char_length(custom_title) <= 60)
      );
  END IF;
END $$;

-- 2. Set Ayman's developer profile identity by UUID BEFORE updating the guard trigger
UPDATE public.profiles
SET
  display_name = 'Ayman',
  custom_title = 'Développeur & Créateur'
WHERE id = 'f8be652a-35fd-4854-b33e-2606b31718de'
  AND role = 'developer';

-- 3. Harden enforce_profile_role_permissions_guard() to also protect display_name & custom_title
-- Allows service_role / postgres (auth.uid() IS NULL and jwt role not anon/authenticated);
-- Raises 42501 for non-developer authenticated / anon callers.
CREATE OR REPLACE FUNCTION public.enforce_profile_role_permissions_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
    OR NEW.permissions IS DISTINCT FROM OLD.permissions
    OR NEW.display_name IS DISTINCT FROM OLD.display_name
    OR NEW.custom_title IS DISTINCT FROM OLD.custom_title
  THEN
    IF auth.uid() IS NULL
      AND current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'authenticated'
      AND current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'anon'
    THEN
      RETURN NEW;
    END IF;

    IF NOT public.is_developer(auth.uid()) THEN
      RAISE EXCEPTION 'Only a developer can modify role, permissions, display_name, or custom_title'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_profile_role_permissions_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_role_permissions_guard ON public.profiles;
CREATE TRIGGER trg_profiles_role_permissions_guard
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_role_permissions_guard();

-- 4. Announcement sender snapshots (existing rows remain NULL)
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS author_name text,
  ADD COLUMN IF NOT EXISTS author_badge text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'announcements_author_name_check'
      AND conrelid = 'public.announcements'::regclass
  ) THEN
    ALTER TABLE public.announcements
      ADD CONSTRAINT announcements_author_name_check
      CHECK (author_name IS NULL OR char_length(author_name) <= 40);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'announcements_author_badge_check'
      AND conrelid = 'public.announcements'::regclass
  ) THEN
    ALTER TABLE public.announcements
      ADD CONSTRAINT announcements_author_badge_check
      CHECK (author_badge IS NULL OR char_length(author_badge) <= 60);
  END IF;
END $$;

-- 5. Resource SHA-256 deduplication column + strict format check + unique partial index
ALTER TABLE public.resources
  ADD COLUMN IF NOT EXISTS file_hash text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'resources_file_hash_check'
      AND conrelid = 'public.resources'::regclass
  ) THEN
    ALTER TABLE public.resources
      ADD CONSTRAINT resources_file_hash_check
      CHECK (file_hash IS NULL OR file_hash ~ '^[a-f0-9]{64}$');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_resources_file_hash_unique
  ON public.resources (file_hash)
  WHERE file_hash IS NOT NULL;

-- 6. Storage usage SECURITY DEFINER function restricted strictly to service_role
CREATE OR REPLACE FUNCTION public.get_storage_usage()
RETURNS TABLE (
  total_bytes bigint,
  object_count bigint,
  academic_files_bytes bigint,
  academic_files_count bigint,
  announcement_media_bytes bigint,
  announcement_media_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
  SELECT
    COALESCE(
      SUM(
        CASE
          WHEN (o.metadata->>'size') ~ '^[0-9]+$' THEN (o.metadata->>'size')::bigint
          ELSE 0
        END
      ),
      0
    )::bigint AS total_bytes,
    COUNT(*)::bigint AS object_count,
    COALESCE(
      SUM(
        CASE
          WHEN o.bucket_id = 'academic-files' AND (o.metadata->>'size') ~ '^[0-9]+$'
            THEN (o.metadata->>'size')::bigint
          ELSE 0
        END
      ),
      0
    )::bigint AS academic_files_bytes,
    COUNT(*) FILTER (WHERE o.bucket_id = 'academic-files')::bigint AS academic_files_count,
    COALESCE(
      SUM(
        CASE
          WHEN o.bucket_id = 'announcement-media' AND (o.metadata->>'size') ~ '^[0-9]+$'
            THEN (o.metadata->>'size')::bigint
          ELSE 0
        END
      ),
      0
    )::bigint AS announcement_media_bytes,
    COUNT(*) FILTER (WHERE o.bucket_id = 'announcement-media')::bigint AS announcement_media_count
  FROM storage.objects o
  WHERE o.bucket_id IN ('academic-files', 'announcement-media');
$$;

REVOKE ALL ON FUNCTION public.get_storage_usage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_storage_usage() TO service_role;

COMMIT;
