-- ==============================================================================
-- PMJobsUK Row Level Security (RLS) Policies (Step 1)
-- Every table has RLS enabled.
-- api_credentials and settings have ZERO client policies (service_role only).
-- ==============================================================================

-- Helper role functions (SECURITY DEFINER avoids recursive RLS reads on profiles)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role IN ('support', 'editor', 'admin', 'super_admin') FROM public.profiles WHERE id = auth.uid()),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_content_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role IN ('editor', 'admin', 'super_admin') FROM public.profiles WHERE id = auth.uid()),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_full_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role IN ('admin', 'super_admin') FROM public.profiles WHERE id = auth.uid()),
    FALSE
  );
$$;

-- ------------------------------------------------------------------------------
-- Enable RLS on ALL 23 tables
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cvs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cv_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fetch_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fetch_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.keyword_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_certifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interview_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reported_jobs ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 1. profiles
-- ------------------------------------------------------------------------------
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin_staff());

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Full admins can update any profile"
  ON public.profiles FOR UPDATE
  USING (public.is_full_admin())
  WITH CHECK (public.is_full_admin());

-- ------------------------------------------------------------------------------
-- 2. cvs & 3. cv_analyses
-- ------------------------------------------------------------------------------
CREATE POLICY "Users manage own cvs"
  ON public.cvs FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own cv analyses"
  ON public.cv_analyses FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- 4. jobs (Public read when active; admin write)
-- ------------------------------------------------------------------------------
CREATE POLICY "Public can read active jobs"
  ON public.jobs FOR SELECT
  USING (is_active = TRUE OR public.is_admin_staff());

CREATE POLICY "Content and full admins manage jobs"
  ON public.jobs FOR ALL
  USING (public.is_content_admin())
  WITH CHECK (public.is_content_admin());

-- ------------------------------------------------------------------------------
-- 5. job_sources, 7. fetch_runs, 8. fetch_logs, 9. keyword_rules
-- ------------------------------------------------------------------------------
CREATE POLICY "Admin staff read job sources"
  ON public.job_sources FOR SELECT
  USING (public.is_admin_staff());

CREATE POLICY "Full admins manage job sources"
  ON public.job_sources FOR ALL
  USING (public.is_full_admin())
  WITH CHECK (public.is_full_admin());

CREATE POLICY "Admin staff read fetch runs"
  ON public.fetch_runs FOR SELECT
  USING (public.is_admin_staff());

CREATE POLICY "Admin staff read fetch logs"
  ON public.fetch_logs FOR SELECT
  USING (public.is_admin_staff());

CREATE POLICY "Admin staff read keyword rules"
  ON public.keyword_rules FOR SELECT
  USING (public.is_admin_staff());

CREATE POLICY "Content and full admins manage keyword rules"
  ON public.keyword_rules FOR ALL
  USING (public.is_content_admin())
  WITH CHECK (public.is_content_admin());

-- ------------------------------------------------------------------------------
-- 6. api_credentials & 19. settings
-- ZERO policies for anon or authenticated!
-- Browser clients are completely blocked. Server-side service_role bypasses RLS.
-- ------------------------------------------------------------------------------
-- (Intentionally no permissive policies on api_credentials or settings)

-- ------------------------------------------------------------------------------
-- 10. saved_jobs, 11. applications, 12. job_alerts, 15. user_certifications
-- ------------------------------------------------------------------------------
CREATE POLICY "Users manage own saved jobs"
  ON public.saved_jobs FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own applications"
  ON public.applications FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own job alerts"
  ON public.job_alerts FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users read own alert logs"
  ON public.alert_logs FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin_staff());

CREATE POLICY "Users manage own certifications"
  ON public.user_certifications FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- 14. certifications, 16. salary_data, 17. interview_questions (Public read)
-- ------------------------------------------------------------------------------
CREATE POLICY "Public read active certifications"
  ON public.certifications FOR SELECT
  USING (is_active = TRUE OR public.is_admin_staff());

CREATE POLICY "Content admins manage certifications"
  ON public.certifications FOR ALL
  USING (public.is_content_admin())
  WITH CHECK (public.is_content_admin());

CREATE POLICY "Public read salary data"
  ON public.salary_data FOR SELECT
  USING (TRUE);

CREATE POLICY "Content admins manage salary data"
  ON public.salary_data FOR ALL
  USING (public.is_content_admin())
  WITH CHECK (public.is_content_admin());

CREATE POLICY "Public read active interview questions"
  ON public.interview_questions FOR SELECT
  USING (is_active = TRUE OR public.is_admin_staff());

CREATE POLICY "Content admins manage interview questions"
  ON public.interview_questions FOR ALL
  USING (public.is_content_admin())
  WITH CHECK (public.is_content_admin());

-- ------------------------------------------------------------------------------
-- 18. email_templates, 22. admin_logs (Admin only)
-- ------------------------------------------------------------------------------
CREATE POLICY "Admin staff read email templates"
  ON public.email_templates FOR SELECT
  USING (public.is_admin_staff());

CREATE POLICY "Content admins update email templates"
  ON public.email_templates FOR ALL
  USING (public.is_content_admin())
  WITH CHECK (public.is_content_admin());

CREATE POLICY "Admin staff read admin logs"
  ON public.admin_logs FOR SELECT
  USING (public.is_admin_staff());

-- ------------------------------------------------------------------------------
-- 20. pages & 21. posts (Public when published; admin write)
-- ------------------------------------------------------------------------------
CREATE POLICY "Public read published pages"
  ON public.pages FOR SELECT
  USING (is_published = TRUE OR public.is_admin_staff());

CREATE POLICY "Content admins manage pages"
  ON public.pages FOR ALL
  USING (public.is_content_admin())
  WITH CHECK (public.is_content_admin());

CREATE POLICY "Public read published posts"
  ON public.posts FOR SELECT
  USING (is_published = TRUE OR public.is_admin_staff());

CREATE POLICY "Content admins manage posts"
  ON public.posts FOR ALL
  USING (public.is_content_admin())
  WITH CHECK (public.is_content_admin());

-- ------------------------------------------------------------------------------
-- 23. reported_jobs
-- ------------------------------------------------------------------------------
CREATE POLICY "Authenticated users can report jobs"
  ON public.reported_jobs FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND (reporter_user_id IS NULL OR reporter_user_id = auth.uid()));

CREATE POLICY "Admin staff manage reported jobs"
  ON public.reported_jobs FOR SELECT
  USING (public.is_admin_staff());

CREATE POLICY "Content admins update reported jobs"
  ON public.reported_jobs FOR UPDATE
  USING (public.is_content_admin())
  WITH CHECK (public.is_content_admin());

-- ------------------------------------------------------------------------------
-- Storage RLS for Private 'cvs' Bucket
-- ------------------------------------------------------------------------------
CREATE POLICY "Users upload own CV files"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'cvs'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users read own CV files"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'cvs'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users delete own CV files"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'cvs'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
