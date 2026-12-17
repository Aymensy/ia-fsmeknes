-- ============================================================================
-- Informatique Appliquée • FS Meknès (UMI)
-- Idempotent PostgreSQL Schema, Strict RLS Policies & PDF-Only Storage Setup
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (4-Tier RBAC: Developer / Admin / Chef de Département / Délégué + Granular Delegate Permissions)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('developer', 'admin', 'chef', 'delegate')),
  display_name text CHECK (
    display_name IS NULL
    OR (char_length(btrim(display_name)) > 0 AND char_length(display_name) <= 40)
  ),
  custom_title text CHECK (
    custom_title IS NULL
    OR (char_length(btrim(custom_title)) > 0 AND char_length(custom_title) <= 60)
  ),
  permissions jsonb NOT NULL DEFAULT
    '{"can_post_announcements": true, "can_delete_own_announcements": true, "can_delete_any_announcement": false, "can_delete_files": false, "can_ban_devices": false, "can_manage_modules": false}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 2. Security-Definer Role & Permission Helpers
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

REVOKE ALL ON FUNCTION public.is_developer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_developer(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.has_permission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_admin()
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
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND role IN ('developer', 'admin', 'chef', 'delegate')
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_admin_or_delegate() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin_or_delegate() TO postgres, service_role;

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

-- 3. Semesters
CREATE TABLE IF NOT EXISTS public.semesters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  label text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.semesters ENABLE ROW LEVEL SECURITY;

-- 4. Modules
CREATE TABLE IF NOT EXISTS public.modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  semester_id uuid NOT NULL REFERENCES public.semesters(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (semester_id, code)
);

CREATE INDEX IF NOT EXISTS idx_modules_semester_order
  ON public.modules (semester_id, display_order);

ALTER TABLE public.modules ENABLE ROW LEVEL SECURITY;

-- 5. Resources (Strict 4-Branch Category Enforcement)
CREATE TABLE IF NOT EXISTS public.resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id uuid NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('Cours', 'TD', 'Exercices', 'Examens')),
  title text NOT NULL,
  uploader_name text NOT NULL DEFAULT 'Étudiant(e) anonyme',
  file_url text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 15728640),
  file_hash text CHECK (file_hash IS NULL OR file_hash ~ '^[a-f0-9]{64}$'),
  device_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_resources_module_cat_created
  ON public.resources (module_id, category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_resources_device_id
  ON public.resources (device_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_resources_file_hash_unique
  ON public.resources (file_hash)
  WHERE file_hash IS NOT NULL;

ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;

-- 6. Announcements (Annonces)
CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  content text NOT NULL,
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent')),
  is_official boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  author_name text CHECK (author_name IS NULL OR char_length(author_name) <= 40),
  author_badge text CHECK (author_badge IS NULL OR char_length(author_badge) <= 60),
  image_url text,
  image_storage_path text,
  audio_url text,
  audio_storage_path text,
  audio_duration_seconds integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS is_official boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS author_name text,
  ADD COLUMN IF NOT EXISTS author_badge text,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS image_storage_path text,
  ADD COLUMN IF NOT EXISTS audio_url text,
  ADD COLUMN IF NOT EXISTS audio_storage_path text,
  ADD COLUMN IF NOT EXISTS audio_duration_seconds integer;

CREATE INDEX IF NOT EXISTS idx_announcements_created
  ON public.announcements (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_announcements_official_created
  ON public.announcements (is_official DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_announcements_expires_at
  ON public.announcements (expires_at)
  WHERE expires_at IS NOT NULL;

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.enforce_announcement_official_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role text;
BEGIN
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

-- 6b. Minimalist Vector Reactions on Announcements
CREATE TABLE IF NOT EXISTS public.announcement_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  device_id text NOT NULL,
  reaction_type text NOT NULL CHECK (reaction_type IN ('seen', 'helpful', 'heart')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (announcement_id, device_id, reaction_type)
);

CREATE INDEX IF NOT EXISTS idx_announcement_reactions_ann_type
  ON public.announcement_reactions (announcement_id, reaction_type);

CREATE INDEX IF NOT EXISTS idx_announcement_reactions_device_created
  ON public.announcement_reactions (device_id, created_at DESC);

ALTER TABLE public.announcement_reactions ENABLE ROW LEVEL SECURITY;

-- 6c. Web Push Subscriptions (Server Service Role Only)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint text UNIQUE NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  device_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_device
  ON public.push_subscriptions (device_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- 7. Silent Audit Logs (Admin & Server-Side Service Role Only)
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid REFERENCES public.resources(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  semester_code text NOT NULL,
  module_name text NOT NULL,
  category text NOT NULL CHECK (category IN ('Cours', 'TD', 'Exercices', 'Examens')),
  device_id text NOT NULL,
  user_agent text,
  ip_address text,
  ip_subnet text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created
  ON public.activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_device_created
  ON public.activity_logs (device_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_subnet_created
  ON public.activity_logs (ip_subnet, created_at DESC);

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- 8. Banned Devices (Machine/Device ID Banning — Never IP-Only)
CREATE TABLE IF NOT EXISTS public.banned_devices (
  device_id text PRIMARY KEY,
  reason text NOT NULL DEFAULT 'Non-respect de la charte étudiante',
  banned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.banned_devices ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- Strict Row-Level Security (RLS) Policies
-- ============================================================================

-- profiles
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id OR (SELECT public.is_developer((SELECT auth.uid()))));

DROP POLICY IF EXISTS "profiles_insert_admin_only" ON public.profiles;
CREATE POLICY "profiles_insert_admin_only"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_developer((SELECT auth.uid()))));

DROP POLICY IF EXISTS "profiles_update_admin_only" ON public.profiles;
CREATE POLICY "profiles_update_admin_only"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_developer((SELECT auth.uid()))))
  WITH CHECK ((SELECT public.is_developer((SELECT auth.uid()))));

DROP POLICY IF EXISTS "profiles_delete_admin_only" ON public.profiles;
CREATE POLICY "profiles_delete_admin_only"
  ON public.profiles FOR DELETE
  TO authenticated
  USING ((SELECT public.is_developer((SELECT auth.uid()))));

-- semesters
DROP POLICY IF EXISTS "semesters_public_select" ON public.semesters;
CREATE POLICY "semesters_public_select"
  ON public.semesters FOR SELECT
  TO anon, authenticated
  USING (true);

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

-- modules
DROP POLICY IF EXISTS "modules_public_select" ON public.modules;
CREATE POLICY "modules_public_select"
  ON public.modules FOR SELECT
  TO anon, authenticated
  USING (true);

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

-- resources (Public SELECT; Server-Controlled INSERT Only via service_role; Permission DELETE/UPDATE)
DROP POLICY IF EXISTS "resources_public_select" ON public.resources;
CREATE POLICY "resources_public_select"
  ON public.resources FOR SELECT
  TO anon, authenticated
  USING (true);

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

-- announcements (Public SELECT; Permission-Based INSERT/UPDATE/DELETE)
DROP POLICY IF EXISTS "announcements_public_select" ON public.announcements;
CREATE POLICY "announcements_public_select"
  ON public.announcements FOR SELECT
  TO anon, authenticated
  USING (true);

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

-- activity_logs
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
  USING (public.is_admin());

-- banned_devices
DROP POLICY IF EXISTS "banned_devices_admin_all" ON public.banned_devices;
CREATE POLICY "banned_devices_admin_all"
  ON public.banned_devices FOR ALL
  TO authenticated
  USING ((SELECT public.has_permission((SELECT auth.uid()), 'can_ban_devices')))
  WITH CHECK ((SELECT public.has_permission((SELECT auth.uid()), 'can_ban_devices')));

-- ============================================================================
-- Storage Bucket: academic-files (PDF-Only, Max 15MB, Server-Controlled Writes)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('academic-files', 'academic-files', true, 15728640, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 15728640,
    allowed_mime_types = ARRAY['application/pdf'];

DROP POLICY IF EXISTS "academic_files_public_read" ON storage.objects;
CREATE POLICY "academic_files_public_read"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'academic-files');

DROP POLICY IF EXISTS "academic_files_admin_delete" ON storage.objects;
CREATE POLICY "academic_files_admin_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'academic-files'
    AND (SELECT public.has_permission((SELECT auth.uid()), 'can_delete_files'))
  );

-- ============================================================================
-- Reactions, Push Subscriptions & Storage Bucket: announcement-media
-- ============================================================================

DROP POLICY IF EXISTS "announcement_reactions_public_select" ON public.announcement_reactions;
CREATE POLICY "announcement_reactions_public_select"
  ON public.announcement_reactions FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "push_subscriptions_service_role_all" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_service_role_all"
  ON public.push_subscriptions FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'announcement-media',
  'announcement-media',
  true,
  10485760,
  ARRAY[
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
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 10485760,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "announcement_media_public_read" ON storage.objects;
CREATE POLICY "announcement_media_public_read"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'announcement-media');

-- Storage Usage RPC (service_role only)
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

-- 9. Hidden-by-Default Exam Countdown (Africa/Casablanca)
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
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- 10. Built-in Bug Tracking & Student Issue Reports (Service Role Only)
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

-- ============================================================================
-- Seed Data: Semesters, S1 Modules & Initial Announcement
-- ============================================================================

INSERT INTO public.semesters (code, label, is_active, display_order)
VALUES
  ('S1', 'Semestre 1', true, 1),
  ('S2', 'Semestre 2', true, 2)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.modules (semester_id, name, code, display_order)
SELECT s.id, m.name, m.code, m.display_order
FROM public.semesters s
CROSS JOIN (
  VALUES
    ('Analyse 1', 'ANA1', 1),
    ('Algèbre 1', 'ALG1', 2),
    ('Algorithmique et Python 1', 'ALGO1', 3),
    ('Programmation C', 'PROGC', 4),
    ('Architecture des Ordinateurs', 'ARCH1', 5),
    ('Électronique numérique', 'ELEC1', 6),
    ('MTU', 'MTU', 7)
) AS m(name, code, display_order)
WHERE s.code = 'S1'
ON CONFLICT (semester_id, code) DO UPDATE
SET name = EXCLUDED.name, display_order = EXCLUDED.display_order;

INSERT INTO public.announcements (title, content, priority)
SELECT
  'Ouverture de la plateforme collaborative — Informatique Appliquée',
  'Partagez vos cours, séries de TD et examens au format PDF (ou directement depuis vos photos, converties automatiquement en PDF A4). Merci de garder cet espace propre et utile pour toute la promotion.',
  'normal'
WHERE NOT EXISTS (SELECT 1 FROM public.announcements);

-- ============================================================================
-- Staff Bootstrap Instructions (Run manually in Supabase SQL Editor after creating Auth user)
-- ============================================================================
-- INSERT INTO public.profiles (id, email, role)
-- VALUES ('<AUTH_USER_UUID>', 'admin@umi.ac.ma', 'admin')
-- ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;
