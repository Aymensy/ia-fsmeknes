-- Phase 3: 3-tier roles (developer / admin / delegate) + granular delegate permissions JSONB

-- 1. Update public.profiles role CHECK constraint (existing name: profiles_role_check) and add permissions JSONB
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('developer', 'admin', 'delegate'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT
    '{"can_post_announcements": true, "can_delete_own_announcements": true, "can_delete_any_announcement": false, "can_delete_files": false, "can_ban_devices": false, "can_manage_modules": false}'::jsonb;

-- 2. SECURITY DEFINER role & permission helpers (non-recursive)
CREATE OR REPLACE FUNCTION public.is_developer(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN uid IS NULL THEN false
    WHEN auth.uid() IS NOT NULL AND uid <> auth.uid() AND NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'developer'
    ) THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = uid
        AND p.role = 'developer'
    )
  END;
$$;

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
            p.role = 'delegate'
            AND (p.permissions ->> key) = 'true'
          )
        )
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.is_developer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_developer(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.has_permission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated, service_role;

-- Keep legacy helper functions aligned with developer tier
CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('developer', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION private.is_admin_or_delegate()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('developer', 'admin', 'delegate')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('developer', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_delegate()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('developer', 'admin', 'delegate')
  );
$$;

-- 3. Trigger: block non-developers from changing role or permissions (including on own row)
CREATE OR REPLACE FUNCTION public.enforce_profile_role_permissions_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.permissions IS DISTINCT FROM OLD.permissions THEN
    IF auth.uid() IS NULL
      AND current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'authenticated'
      AND current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'anon'
    THEN
      RETURN NEW;
    END IF;

    IF NOT public.is_developer(auth.uid()) THEN
      RAISE EXCEPTION 'Only a developer can modify role or permissions'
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

-- 4. Trigger: block demoting or deleting the LAST developer
CREATE OR REPLACE FUNCTION public.prevent_removing_last_developer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  remaining_devs integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'developer' THEN
      SELECT count(*) INTO remaining_devs
      FROM public.profiles
      WHERE role = 'developer' AND id <> OLD.id;
      IF remaining_devs = 0 THEN
        RAISE EXCEPTION 'Cannot delete the last developer account'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.role = 'developer' AND NEW.role <> 'developer' THEN
      SELECT count(*) INTO remaining_devs
      FROM public.profiles
      WHERE role = 'developer' AND id <> OLD.id;
      IF remaining_devs = 0 THEN
        RAISE EXCEPTION 'Cannot demote the last developer account'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_removing_last_developer() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_prevent_last_developer ON public.profiles;
CREATE TRIGGER trg_profiles_prevent_last_developer
  BEFORE UPDATE OR DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_removing_last_developer();

-- 5. RLS policies on profiles (own profile SELECT; developer SELECT all & write)
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own_or_developer" ON public.profiles;
CREATE POLICY "profiles_select_own_or_developer"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT public.is_developer((SELECT auth.uid()))));

DROP POLICY IF EXISTS "profiles_insert_admin_only" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_developer_only" ON public.profiles;
CREATE POLICY "profiles_insert_developer_only"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_developer((SELECT auth.uid()))));

DROP POLICY IF EXISTS "profiles_update_admin_only" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_developer_only" ON public.profiles;
CREATE POLICY "profiles_update_developer_only"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_developer((SELECT auth.uid()))))
  WITH CHECK ((SELECT public.is_developer((SELECT auth.uid()))));

DROP POLICY IF EXISTS "profiles_delete_admin_only" ON public.profiles;
DROP POLICY IF EXISTS "profiles_delete_developer_only" ON public.profiles;
CREATE POLICY "profiles_delete_developer_only"
  ON public.profiles FOR DELETE
  TO authenticated
  USING ((SELECT public.is_developer((SELECT auth.uid()))));

-- 6. Granular permission-based RLS on announcements, resources, storage, bans, modules, semesters, logs
DROP POLICY IF EXISTS "announcements_staff_insert" ON public.announcements;
CREATE POLICY "announcements_staff_insert"
  ON public.announcements FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.has_permission((SELECT auth.uid()), 'can_post_announcements')));

DROP POLICY IF EXISTS "announcements_staff_update" ON public.announcements;
CREATE POLICY "announcements_staff_update"
  ON public.announcements FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.has_permission((SELECT auth.uid()), 'can_delete_any_announcement'))
    OR (
      author_id = (SELECT auth.uid())
      AND (SELECT public.has_permission((SELECT auth.uid()), 'can_post_announcements'))
    )
  )
  WITH CHECK ((SELECT public.has_permission((SELECT auth.uid()), 'can_post_announcements')));

DROP POLICY IF EXISTS "announcements_staff_delete" ON public.announcements;
CREATE POLICY "announcements_staff_delete"
  ON public.announcements FOR DELETE
  TO authenticated
  USING (
    (SELECT public.has_permission((SELECT auth.uid()), 'can_delete_any_announcement'))
    OR (
      author_id = (SELECT auth.uid())
      AND (SELECT public.has_permission((SELECT auth.uid()), 'can_delete_own_announcements'))
    )
  );

DROP POLICY IF EXISTS "resources_admin_update" ON public.resources;
CREATE POLICY "resources_admin_update"
  ON public.resources FOR UPDATE
  TO authenticated
  USING ((SELECT public.has_permission((SELECT auth.uid()), 'can_delete_files')))
  WITH CHECK ((SELECT public.has_permission((SELECT auth.uid()), 'can_delete_files')));

DROP POLICY IF EXISTS "resources_admin_delete" ON public.resources;
CREATE POLICY "resources_admin_delete"
  ON public.resources FOR DELETE
  TO authenticated
  USING ((SELECT public.has_permission((SELECT auth.uid()), 'can_delete_files')));

DROP POLICY IF EXISTS "academic_files_admin_delete" ON storage.objects;
CREATE POLICY "academic_files_admin_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'academic-files'
    AND (SELECT public.has_permission((SELECT auth.uid()), 'can_delete_files'))
  );

DROP POLICY IF EXISTS "banned_devices_admin_all" ON public.banned_devices;
CREATE POLICY "banned_devices_admin_all"
  ON public.banned_devices FOR ALL
  TO authenticated
  USING ((SELECT public.has_permission((SELECT auth.uid()), 'can_ban_devices')))
  WITH CHECK ((SELECT public.has_permission((SELECT auth.uid()), 'can_ban_devices')));

DROP POLICY IF EXISTS "semesters_admin_insert" ON public.semesters;
CREATE POLICY "semesters_admin_insert"
  ON public.semesters FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.has_permission((SELECT auth.uid()), 'can_manage_modules')));

DROP POLICY IF EXISTS "semesters_admin_update" ON public.semesters;
CREATE POLICY "semesters_admin_update"
  ON public.semesters FOR UPDATE
  TO authenticated
  USING ((SELECT public.has_permission((SELECT auth.uid()), 'can_manage_modules')))
  WITH CHECK ((SELECT public.has_permission((SELECT auth.uid()), 'can_manage_modules')));

DROP POLICY IF EXISTS "semesters_admin_delete" ON public.semesters;
CREATE POLICY "semesters_admin_delete"
  ON public.semesters FOR DELETE
  TO authenticated
  USING ((SELECT public.has_permission((SELECT auth.uid()), 'can_manage_modules')));

DROP POLICY IF EXISTS "modules_admin_insert" ON public.modules;
CREATE POLICY "modules_admin_insert"
  ON public.modules FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.has_permission((SELECT auth.uid()), 'can_manage_modules')));

DROP POLICY IF EXISTS "modules_admin_update" ON public.modules;
CREATE POLICY "modules_admin_update"
  ON public.modules FOR UPDATE
  TO authenticated
  USING ((SELECT public.has_permission((SELECT auth.uid()), 'can_manage_modules')))
  WITH CHECK ((SELECT public.has_permission((SELECT auth.uid()), 'can_manage_modules')));

DROP POLICY IF EXISTS "modules_admin_delete" ON public.modules;
CREATE POLICY "modules_admin_delete"
  ON public.modules FOR DELETE
  TO authenticated
  USING ((SELECT public.has_permission((SELECT auth.uid()), 'can_manage_modules')));

DROP POLICY IF EXISTS "activity_logs_admin_select" ON public.activity_logs;
CREATE POLICY "activity_logs_admin_select"
  ON public.activity_logs FOR SELECT
  TO authenticated
  USING (
    (SELECT public.has_permission((SELECT auth.uid()), 'can_delete_files'))
    OR (SELECT public.has_permission((SELECT auth.uid()), 'can_ban_devices'))
  );

DROP POLICY IF EXISTS "activity_logs_admin_delete" ON public.activity_logs;
CREATE POLICY "activity_logs_admin_delete"
  ON public.activity_logs FOR DELETE
  TO authenticated
  USING ((SELECT private.is_admin()));

-- 7. Promote Ayman's account to developer (confirm email before applying)
UPDATE public.profiles
SET role = 'developer'
WHERE lower(email) = lower('<your-developer-email>');
