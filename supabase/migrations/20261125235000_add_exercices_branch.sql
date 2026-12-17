-- Add 'Exercices' branch to resources and activity_logs category checks
ALTER TABLE public.resources
  DROP CONSTRAINT IF EXISTS resources_category_check;

ALTER TABLE public.resources
  ADD CONSTRAINT resources_category_check
  CHECK (category IN ('Cours', 'TD', 'Exercices', 'Examens'));

ALTER TABLE public.activity_logs
  DROP CONSTRAINT IF EXISTS activity_logs_category_check;

ALTER TABLE public.activity_logs
  ADD CONSTRAINT activity_logs_category_check
  CHECK (category IN ('Cours', 'TD', 'Exercices', 'Examens'));
