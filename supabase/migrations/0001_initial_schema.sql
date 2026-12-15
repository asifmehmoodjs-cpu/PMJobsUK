-- ==============================================================================
-- PMJobsUK Initial Database Schema (Step 1)
-- Target: Supabase PostgreSQL 15+ (Free Tier: 500MB limit aware)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ------------------------------------------------------------------------------
-- Utility Trigger Functions
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 1. profiles (1:1 with auth.users)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'support', 'editor', 'admin', 'super_admin')),
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  current_title TEXT DEFAULT '',
  years_experience INTEGER CHECK (years_experience IS NULL OR (years_experience >= 0 AND years_experience <= 60)),
  sectors TEXT[] NOT NULL DEFAULT '{}',
  methodologies TEXT[] NOT NULL DEFAULT '{}',
  certifications TEXT[] NOT NULL DEFAULT '{}',
  location TEXT DEFAULT '',
  postcode_area TEXT DEFAULT '',
  search_radius_miles INTEGER NOT NULL DEFAULT 25
    CHECK (search_radius_miles >= 0 AND search_radius_miles <= 250),
  work_preference TEXT NOT NULL DEFAULT 'both'
    CHECK (work_preference IN ('perm', 'contract', 'both')),
  target_salary_min INTEGER CHECK (target_salary_min IS NULL OR target_salary_min >= 0),
  target_day_rate_min INTEGER CHECK (target_day_rate_min IS NULL OR target_day_rate_min >= 0),
  ai_usage_month TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM'),
  cv_analyses_this_month INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent authenticated browser users from escalating their own role or suspension flag
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Forbidden: role changes require server-side admin privileges';
  END IF;

  IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended THEN
    RAISE EXCEPTION 'Forbidden: suspension status requires admin privileges';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_prevent_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

-- Auto-create profile when a new auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    'user'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 2. cvs (Uploaded CV metadata + parsed text; binary stays in private Storage)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cvs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  storage_path TEXT,
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  file_size_bytes INTEGER NOT NULL DEFAULT 0 CHECK (file_size_bytes >= 0 AND file_size_bytes <= 5242880),
  parsed_text TEXT NOT NULL DEFAULT '' CHECK (char_length(parsed_text) <= 40000),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cvs_user_id ON public.cvs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cvs_expires_at ON public.cvs(expires_at) WHERE is_deleted = FALSE;

-- ------------------------------------------------------------------------------
-- 3. job_sources (Plug-and-play API & Feed connectors)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  adapter_type TEXT NOT NULL
    CHECK (adapter_type IN (
      'reed', 'adzuna', 'careerjet', 'jooble', 'whatjobs',
      'remotive', 'remoteok', 'joblookup',
      'generic_json', 'generic_xml', 'generic_rss', 'manual'
    )),
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'disabled'
    CHECK (status IN ('connected', 'error', 'disabled', 'rate_limited')),
  schedule TEXT NOT NULL DEFAULT 'daily'
    CHECK (schedule IN ('hourly', '3-hourly', 'daily', 'manual')),
  search_terms TEXT[] NOT NULL DEFAULT ARRAY[
    'Project Manager', 'Programme Manager', 'PMO Analyst',
    'Delivery Manager', 'Scrum Master', 'Project Coordinator'
  ],
  locations TEXT[] NOT NULL DEFAULT ARRAY['United Kingdom', 'London', 'Manchester', 'Birmingham', 'Edinburgh', 'Bristol', 'Leeds'],
  max_pages_per_run INTEGER NOT NULL DEFAULT 3 CHECK (max_pages_per_run >= 1 AND max_pages_per_run <= 20),
  rate_limit_rpm INTEGER NOT NULL DEFAULT 30 CHECK (rate_limit_rpm >= 1),
  field_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  cursor_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_run_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_error TEXT,
  jobs_added_today INTEGER NOT NULL DEFAULT 0,
  attribution_url TEXT DEFAULT '',
  logo_url TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_job_sources_updated_at
  BEFORE UPDATE ON public.job_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 4. jobs (UK-only normalised job listings; trimmed descriptions for 500MB limit)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  company TEXT NOT NULL,
  location TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT 'UK Wide',
  postcode_area TEXT DEFAULT '',
  remote_type TEXT NOT NULL DEFAULT 'hybrid'
    CHECK (remote_type IN ('onsite', 'hybrid', 'remote')),
  job_type TEXT NOT NULL DEFAULT 'perm'
    CHECK (job_type IN ('perm', 'contract', 'temp', 'fixed-term')),
  salary_min INTEGER CHECK (salary_min IS NULL OR salary_min >= 0),
  salary_max INTEGER CHECK (salary_max IS NULL OR salary_max >= 0),
  day_rate_min INTEGER CHECK (day_rate_min IS NULL OR day_rate_min >= 0),
  day_rate_max INTEGER CHECK (day_rate_max IS NULL OR day_rate_max >= 0),
  ir35_status TEXT DEFAULT 'unknown'
    CHECK (ir35_status IN ('inside', 'outside', 'both', 'unknown')),
  sector TEXT NOT NULL DEFAULT 'General',
  methodology_tags TEXT[] NOT NULL DEFAULT '{}',
  description TEXT NOT NULL CHECK (char_length(description) <= 4500),
  apply_url TEXT NOT NULL,
  source_id UUID REFERENCES public.job_sources(id) ON DELETE SET NULL,
  external_id TEXT NOT NULL,
  dedupe_hash TEXT NOT NULL UNIQUE,
  apply_clicks INTEGER NOT NULL DEFAULT 0,
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_manual BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jobs_active_posted ON public.jobs(is_active, posted_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_region_type ON public.jobs(region, job_type, remote_type) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_jobs_source_external ON public.jobs(source_id, external_id);
CREATE INDEX IF NOT EXISTS idx_jobs_expires_at ON public.jobs(expires_at);
CREATE INDEX IF NOT EXISTS idx_jobs_title_trgm ON public.jobs USING GIN (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_jobs_methodology_tags ON public.jobs USING GIN (methodology_tags);

CREATE TRIGGER trg_jobs_updated_at
  BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 5. cv_analyses (Structured CV scorecard history)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cv_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cv_id UUID REFERENCES public.cvs(id) ON DELETE SET NULL,
  job_id UUID REFERENCES public.jobs(id) ON DELETE SET NULL,
  job_title_target TEXT DEFAULT '',
  job_description_target TEXT DEFAULT '' CHECK (char_length(job_description_target) <= 8000),
  overall_score INTEGER NOT NULL CHECK (overall_score >= 0 AND overall_score <= 100),
  sub_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  missing_keywords TEXT[] NOT NULL DEFAULT '{}',
  missing_certifications TEXT[] NOT NULL DEFAULT '{}',
  quantified_check JSONB NOT NULL DEFAULT '{}'::jsonb,
  rewritten_summary TEXT NOT NULL DEFAULT '',
  improved_bullets JSONB NOT NULL DEFAULT '[]'::jsonb,
  formatting_warnings TEXT[] NOT NULL DEFAULT '{}',
  verification_flags TEXT[] NOT NULL DEFAULT '{}',
  model_used TEXT NOT NULL DEFAULT '',
  tokens_used INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cv_analyses_user ON public.cv_analyses(user_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 6. api_credentials (Encrypted AES-256-GCM secrets; NEVER readable by browser)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.api_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES public.job_sources(id) ON DELETE CASCADE,
  key_name TEXT NOT NULL,
  encrypted_value TEXT NOT NULL,
  masked_preview TEXT NOT NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (source_id, key_name)
);

CREATE TRIGGER trg_api_credentials_updated_at
  BEFORE UPDATE ON public.api_credentials
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 7. fetch_runs & 8. fetch_logs
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fetch_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID NOT NULL REFERENCES public.job_sources(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'partial', 'failed')),
  fetched_count INTEGER NOT NULL DEFAULT 0,
  new_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  rejected_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  http_status INTEGER,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_fetch_runs_source ON public.fetch_runs(source_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.fetch_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.fetch_runs(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES public.job_sources(id) ON DELETE CASCADE,
  level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'warn', 'error')),
  message TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fetch_logs_run ON public.fetch_logs(run_id, created_at ASC);

-- ------------------------------------------------------------------------------
-- 9. keyword_rules (Title whitelist/blacklist & UK location rules)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.keyword_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_type TEXT NOT NULL
    CHECK (rule_type IN ('whitelist', 'blacklist', 'uk_location_include', 'uk_location_exclude')),
  pattern TEXT NOT NULL,
  is_regex BOOLEAN NOT NULL DEFAULT FALSE,
  category TEXT NOT NULL DEFAULT 'general',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (rule_type, pattern)
);

-- ------------------------------------------------------------------------------
-- 10. saved_jobs
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.saved_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_jobs_user ON public.saved_jobs(user_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 11. applications (Kanban tracker)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  job_id UUID REFERENCES public.jobs(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  location TEXT DEFAULT '',
  apply_url TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'saved'
    CHECK (status IN ('saved', 'applied', 'interview', 'offer', 'rejected')),
  salary_or_rate TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  follow_up_date DATE,
  applied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_applications_user_status ON public.applications(user_id, status);

CREATE TRIGGER trg_applications_updated_at
  BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 12. job_alerts & 13. alert_logs
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  keywords TEXT NOT NULL DEFAULT '',
  location TEXT DEFAULT '',
  radius_miles INTEGER NOT NULL DEFAULT 25,
  job_type TEXT DEFAULT 'all' CHECK (job_type IN ('all', 'perm', 'contract', 'temp', 'fixed-term')),
  remote_type TEXT DEFAULT 'all' CHECK (remote_type IN ('all', 'onsite', 'hybrid', 'remote')),
  min_salary INTEGER,
  min_day_rate INTEGER,
  frequency TEXT NOT NULL DEFAULT 'daily' CHECK (frequency IN ('instant', 'daily', 'weekly')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  unsubscribe_token TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(24), 'hex'),
  last_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_alerts_active_freq ON public.job_alerts(is_active, frequency);

CREATE TRIGGER trg_job_alerts_updated_at
  BEFORE UPDATE ON public.job_alerts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.alert_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id UUID NOT NULL REFERENCES public.job_alerts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  email_to TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'skipped')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (alert_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_alert_logs_sent_at ON public.alert_logs(sent_at DESC);

-- ------------------------------------------------------------------------------
-- 14. certifications & 15. user_certifications
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.certifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Methodology',
  level TEXT NOT NULL DEFAULT 'Practitioner',
  description TEXT NOT NULL DEFAULT '',
  typical_cost_gbp INTEGER,
  renewal_years INTEGER,
  recommended_next_slug TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_certifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  certification_id UUID REFERENCES public.certifications(id) ON DELETE SET NULL,
  custom_name TEXT DEFAULT '',
  credential_id TEXT DEFAULT '',
  obtained_at DATE,
  expires_at DATE,
  reminder_days_before INTEGER NOT NULL DEFAULT 60,
  reminder_sent_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expiring_soon', 'expired', 'planned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_certs_user ON public.user_certifications(user_id);
CREATE INDEX IF NOT EXISTS idx_user_certs_expires ON public.user_certifications(expires_at) WHERE expires_at IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 16. salary_data (UK PM benchmarks)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.salary_data (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_title TEXT NOT NULL,
  seniority TEXT NOT NULL CHECK (seniority IN ('Junior', 'Mid', 'Senior', 'Lead', 'Head/Director')),
  region TEXT NOT NULL,
  sector TEXT NOT NULL,
  employment_type TEXT NOT NULL CHECK (employment_type IN ('perm', 'contract')),
  percentile_25 INTEGER NOT NULL,
  median INTEGER NOT NULL,
  percentile_75 INTEGER NOT NULL,
  day_rate_min INTEGER,
  day_rate_max INTEGER,
  sample_size INTEGER NOT NULL DEFAULT 25,
  currency TEXT NOT NULL DEFAULT 'GBP',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (role_title, seniority, region, sector, employment_type)
);

-- ------------------------------------------------------------------------------
-- 17. interview_questions
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.interview_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  question TEXT NOT NULL,
  category TEXT NOT NULL,
  methodology TEXT NOT NULL DEFAULT 'General',
  seniority TEXT NOT NULL DEFAULT 'Mid-Senior',
  competency TEXT NOT NULL,
  sample_star_outline JSONB NOT NULL DEFAULT '{}'::jsonb,
  key_signals TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 18. email_templates
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_key TEXT NOT NULL UNIQUE
    CHECK (template_key IN ('welcome', 'verify', 'reset_password', 'alert_digest', 'cert_reminder')),
  subject TEXT NOT NULL,
  html_body TEXT NOT NULL,
  text_body TEXT NOT NULL,
  variables TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_email_templates_updated_at
  BEFORE UPDATE ON public.email_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 19. settings (App, SMTP, AI & Feature Flags; NEVER readable by browser)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_secret BOOLEAN NOT NULL DEFAULT FALSE,
  encrypted_value TEXT,
  masked_preview TEXT,
  description TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_settings_updated_at
  BEFORE UPDATE ON public.settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 20. pages & 21. posts (CMS content)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  meta_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_pages_updated_at
  BEFORE UPDATE ON public.pages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  body_markdown TEXT NOT NULL DEFAULT '',
  meta_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT 'PMJobsUK Editorial',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_posts_updated_at
  BEFORE UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 22. admin_logs (Immutable audit trail)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT DEFAULT '',
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON public.admin_logs(created_at DESC);

-- ------------------------------------------------------------------------------
-- 23. reported_jobs
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reported_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  reporter_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK (reason IN ('non_uk', 'expired', 'spam', 'inaccurate_salary', 'duplicate', 'other')),
  details TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved', 'dismissed')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_reported_jobs_status ON public.reported_jobs(status, created_at DESC);

-- ------------------------------------------------------------------------------
-- Private Storage Bucket for CVs (max 5MB, PDF & DOCX)
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cvs',
  'cvs',
  FALSE,
  5242880,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = FALSE,
      file_size_limit = 5242880,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ------------------------------------------------------------------------------
-- System Health Helper (DB Size vs 500MB Free Limit)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_database_health()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  db_bytes BIGINT;
  active_jobs BIGINT;
  expired_jobs BIGINT;
  total_users BIGINT;
BEGIN
  IF current_setting('request.jwt.claim.role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Forbidden: server service role required';
  END IF;

  SELECT pg_database_size(current_database()) INTO db_bytes;
  SELECT COUNT(*) FROM public.jobs WHERE is_active = TRUE INTO active_jobs;
  SELECT COUNT(*) FROM public.jobs WHERE is_active = FALSE OR expires_at < NOW() INTO expired_jobs;
  SELECT COUNT(*) FROM public.profiles INTO total_users;

  RETURN jsonb_build_object(
    'database_bytes', db_bytes,
    'database_mb', ROUND((db_bytes::numeric / 1048576.0), 2),
    'free_limit_mb', 500,
    'active_jobs', active_jobs,
    'expired_jobs', expired_jobs,
    'total_users', total_users,
    'checked_at', NOW()
  );
END;
$$;
