-- ============================================================================
-- Chef de Département Portal (/chef) & Pinned Official Notices (is_official)
-- ============================================================================

BEGIN;

-- 1. Add is_official flag to announcements + composite pin-first index
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS is_official boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_announcements_official_created
  ON public.announcements (is_official DESC, created_at DESC);

-- 2. Expand profiles.role check to 4-tier hierarchy: developer, admin, chef, delegate
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('developer', 'admin', 'chef', 'delegate'));

-- 3. Grant Chef de Département ONLY announcement posting & own-deletion permissions
CREATE OR REPLACE FUNCTION public.has_permission(uid uuid, key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN uid IS NULL OR key IS NULL THEN false
    WHEN auth.uid() IS NOT NULL AND uid <> auth.uid() AND NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'developer'
    ) THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = uid
        AND (
          p.role IN ('developer', 'admin')
          OR (
            p.role = 'chef'
            AND key IN ('can_post_announcements', 'can_delete_own_announcements')
          )
          OR (
            p.role = 'delegate'
            AND (p.permissions ->> key) = 'true'
          )
        )
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.has_permission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated, service_role;

-- 4. Include 'chef' in staff membership helpers (keep is_admin strictly developer/admin)
CREATE OR REPLACE FUNCTION public.is_admin_or_delegate()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('developer', 'admin', 'chef', 'delegate')
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin_or_delegate() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin_or_delegate() TO postgres, service_role;

CREATE OR REPLACE FUNCTION private.is_admin_or_delegate()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('developer', 'admin', 'chef', 'delegate')
  );
$$;

REVOKE ALL ON FUNCTION private.is_admin_or_delegate() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_admin_or_delegate() TO postgres, service_role;

-- 5. Anti-spoofing guard for official departmental announcements
CREATE OR REPLACE FUNCTION public.enforce_announcement_official_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role text;
BEGIN
  -- Allow server-side service_role / postgres operations (app layer enforces role checks)
  IF auth.uid() IS NULL
    AND current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'authenticated'
    AND current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'anon'
  THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  SELECT p.role
  INTO caller_role
  FROM public.profiles p
  WHERE p.id = auth.uid();

  IF TG_OP = 'INSERT' THEN
    IF caller_role = 'chef' THEN
      IF NEW.author_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Chef notices must set author_id to the caller UID'
          USING ERRCODE = '42501';
      END IF;
      NEW.is_official := true;
    ELSIF NEW.is_official = true AND caller_role IS DISTINCT FROM 'developer' THEN
      RAISE EXCEPTION 'Only a developer or chef de departement can publish official notices'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.is_official IS DISTINCT FROM OLD.is_official
      AND caller_role IS DISTINCT FROM 'developer'
    THEN
      RAISE EXCEPTION 'Only a developer can change official status of an announcement'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.is_official = true
      AND NOT (
        caller_role = 'developer'
        OR (caller_role = 'chef' AND OLD.author_id = auth.uid())
      )
    THEN
      RAISE EXCEPTION 'Only a developer or the authoring chef can modify an official notice'
        USING ERRCODE = '42501';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.is_official = true
      AND NOT (
        caller_role = 'developer'
        OR (caller_role = 'chef' AND OLD.author_id = auth.uid())
      )
    THEN
      RAISE EXCEPTION 'Only a developer or the authoring chef can delete an official notice'
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_announcement_official_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_announcements_official_guard ON public.announcements;
CREATE TRIGGER trg_announcements_official_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.announcements
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_announcement_official_guard();

COMMIT;
