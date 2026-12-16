-- ==============================================================================
-- PMJobsUK Phase P1: Schema Additions (Idempotent)
-- Target: Live Supabase PostgreSQL 15+
-- Notes: Contains ONLY CREATE TABLE IF NOT EXISTS, ALTER TABLE, indexes,
--        triggers, plain helper functions, bucket inserts, and seed rows.
--        NO RLS policies, NO GRANT/REVOKE statements.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ------------------------------------------------------------------------------
-- a) Extend profiles.role CHECK to allow 'employer'
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%role%IN%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('user', 'employer', 'support', 'editor', 'admin', 'super_admin'));

-- ------------------------------------------------------------------------------
-- b) employers
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  website TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  industry TEXT NOT NULL DEFAULT '',
  size_band TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'suspended', 'rejected')),
  rejection_reason TEXT NOT NULL DEFAULT '',
  free_job_quota INTEGER NOT NULL DEFAULT 3 CHECK (free_job_quota >= 0),
  jobs_posted_total INTEGER NOT NULL DEFAULT 0 CHECK (jobs_posted_total >= 0),
  talent_access BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employers_status ON public.employers(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_employers_updated_at ON public.employers;
CREATE TRIGGER trg_employers_updated_at
  BEFORE UPDATE ON public.employers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- c) employer_members
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employer_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employer_id UUID NOT NULL REFERENCES public.employers(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  member_role TEXT NOT NULL DEFAULT 'owner'
    CHECK (member_role IN ('owner', 'recruiter')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (employer_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_employer_members_user ON public.employer_members(user_id);

-- ------------------------------------------------------------------------------
-- d) candidates (person record; may exist without a login)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  phone TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  postcode_area TEXT NOT NULL DEFAULT '',
  headline TEXT NOT NULL DEFAULT '',
  current_title TEXT NOT NULL DEFAULT '',
  years_experience INTEGER CHECK (years_experience IS NULL OR (years_experience >= 0 AND years_experience <= 60)),
  skills TEXT[] NOT NULL DEFAULT '{}',
  certifications TEXT[] NOT NULL DEFAULT '{}',
  methodologies TEXT[] NOT NULL DEFAULT '{}',
  sectors TEXT[] NOT NULL DEFAULT '{}',
  work_preference TEXT NOT NULL DEFAULT 'both'
    CHECK (work_preference IN ('perm', 'contract', 'both')),
  salary_expectation INTEGER CHECK (salary_expectation IS NULL OR salary_expectation >= 0),
  day_rate_expectation INTEGER CHECK (day_rate_expectation IS NULL OR day_rate_expectation >= 0),
  notice_period TEXT NOT NULL DEFAULT '',
  right_to_work_uk BOOLEAN,
  summary TEXT NOT NULL DEFAULT '',
  parsed_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  source TEXT NOT NULL DEFAULT 'self_signup'
    CHECK (source IN ('self_signup', 'admin_upload', 'csv_import', 'employer_added')),
  lawful_basis TEXT NOT NULL DEFAULT 'consent'
    CHECK (lawful_basis IN ('consent', 'legitimate_interest', 'contract')),
  privacy_notice_sent_at TIMESTAMPTZ,
  consent_given_at TIMESTAMPTZ,
  opted_out BOOLEAN NOT NULL DEFAULT FALSE,
  visible_to_employers BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'archived', 'do_not_contact')),
  tags TEXT[] NOT NULL DEFAULT '{}',
  admin_notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  retention_until TIMESTAMPTZ,
  search_vector TSVECTOR,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_candidates_email_unique
  ON public.candidates (lower(email))
  WHERE email IS NOT NULL AND btrim(email) <> '';

CREATE INDEX IF NOT EXISTS idx_candidates_email ON public.candidates (lower(email));
CREATE INDEX IF NOT EXISTS idx_candidates_status_source ON public.candidates(status, source, opted_out);
CREATE INDEX IF NOT EXISTS idx_candidates_retention ON public.candidates(retention_until) WHERE retention_until IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_candidates_name_trgm ON public.candidates USING GIN (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_candidates_title_trgm ON public.candidates USING GIN (current_title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_candidates_skills_gin ON public.candidates USING GIN (skills);
CREATE INDEX IF NOT EXISTS idx_candidates_certs_gin ON public.candidates USING GIN (certifications);
CREATE INDEX IF NOT EXISTS idx_candidates_search_tsv ON public.candidates USING GIN (search_vector);

CREATE OR REPLACE FUNCTION public.candidates_refresh_search_vector()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('english', COALESCE(NEW.full_name, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(NEW.current_title, '') || ' ' || COALESCE(NEW.headline, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(NEW.location, '') || ' ' || COALESCE(NEW.postcode_area, '')), 'B') ||
    setweight(to_tsvector('english', COALESCE(array_to_string(NEW.skills, ' '), '') || ' ' || COALESCE(array_to_string(NEW.certifications, ' '), '')), 'B') ||
    setweight(to_tsvector('english', COALESCE(array_to_string(NEW.methodologies, ' '), '') || ' ' || COALESCE(array_to_string(NEW.sectors, ' '), '')), 'C') ||
    setweight(to_tsvector('english', COALESCE(NEW.summary, '')), 'D');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_candidates_search_vector ON public.candidates;
CREATE TRIGGER trg_candidates_search_vector
  BEFORE INSERT OR UPDATE ON public.candidates
  FOR EACH ROW EXECUTE FUNCTION public.candidates_refresh_search_vector();

DROP TRIGGER IF EXISTS trg_candidates_updated_at ON public.candidates;
CREATE TRIGGER trg_candidates_updated_at
  BEFORE UPDATE ON public.candidates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- e) cvs additions (make user_id nullable, add candidate_id and parse fields)
-- ------------------------------------------------------------------------------
ALTER TABLE public.cvs
  ADD COLUMN IF NOT EXISTS candidate_id UUID REFERENCES public.candidates(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS parse_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS parse_error TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS parsed_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS parse_method TEXT,
  ADD COLUMN IF NOT EXISTS parse_confidence NUMERIC(4,3),
  ADD COLUMN IF NOT EXISTS parsed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS original_name TEXT NOT NULL DEFAULT '';

ALTER TABLE public.cvs ALTER COLUMN user_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.cvs'::regclass AND conname = 'cvs_owner_check'
  ) THEN
    ALTER TABLE public.cvs
      ADD CONSTRAINT cvs_owner_check CHECK (user_id IS NOT NULL OR candidate_id IS NOT NULL);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.cvs'::regclass AND conname = 'cvs_parse_status_check'
  ) THEN
    ALTER TABLE public.cvs
      ADD CONSTRAINT cvs_parse_status_check
      CHECK (parse_status IN ('pending', 'processing', 'parsed', 'needs_ocr', 'failed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.cvs'::regclass AND conname = 'cvs_parse_method_check'
  ) THEN
    ALTER TABLE public.cvs
      ADD CONSTRAINT cvs_parse_method_check
      CHECK (parse_method IS NULL OR parse_method IN ('text_layer', 'ai_structured', 'regex_fallback'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.cvs'::regclass AND conname = 'cvs_parse_confidence_check'
  ) THEN
    ALTER TABLE public.cvs
      ADD CONSTRAINT cvs_parse_confidence_check
      CHECK (parse_confidence IS NULL OR (parse_confidence >= 0 AND parse_confidence <= 1));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_cvs_candidate_id ON public.cvs(candidate_id, created_at DESC) WHERE candidate_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cvs_parse_pending ON public.cvs(parse_status, created_at ASC) WHERE parse_status = 'pending';

-- ------------------------------------------------------------------------------
-- f) jobs additions
-- ------------------------------------------------------------------------------
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS employer_id UUID REFERENCES public.employers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS posting_status TEXT NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS apply_method TEXT NOT NULL DEFAULT 'external_url',
  ADD COLUMN IF NOT EXISTS application_deadline TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS screening_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS views_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS posted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.jobs'::regclass AND conname = 'jobs_posting_status_check'
  ) THEN
    ALTER TABLE public.jobs
      ADD CONSTRAINT jobs_posting_status_check
      CHECK (posting_status IN ('draft', 'pending_review', 'published', 'paused', 'closed', 'rejected'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.jobs'::regclass AND conname = 'jobs_apply_method_check'
  ) THEN
    ALTER TABLE public.jobs
      ADD CONSTRAINT jobs_apply_method_check
      CHECK (apply_method IN ('external_url', 'on_platform'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.jobs'::regclass AND conname = 'jobs_screening_questions_check'
  ) THEN
    ALTER TABLE public.jobs
      ADD CONSTRAINT jobs_screening_questions_check
      CHECK (jsonb_typeof(screening_questions) = 'array' AND jsonb_array_length(screening_questions) <= 3);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.jobs'::regclass AND conname = 'jobs_views_count_check'
  ) THEN
    ALTER TABLE public.jobs
      ADD CONSTRAINT jobs_views_count_check CHECK (views_count >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_jobs_employer_status ON public.jobs(employer_id, posting_status) WHERE employer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_jobs_published_active ON public.jobs(posting_status, is_active, posted_at DESC);

-- ------------------------------------------------------------------------------
-- g) job_applications
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  candidate_id UUID NOT NULL REFERENCES public.candidates(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  cv_id UUID REFERENCES public.cvs(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'reviewed', 'shortlisted', 'interview', 'offer', 'hired', 'rejected', 'withdrawn')),
  cover_note TEXT NOT NULL DEFAULT '' CHECK (char_length(cover_note) <= 3000),
  screening_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  consent_given_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  consent_text_version TEXT NOT NULL DEFAULT 'v1',
  source TEXT NOT NULL DEFAULT 'self'
    CHECK (source IN ('self', 'admin_submitted')),
  submitted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  employer_notes TEXT NOT NULL DEFAULT '',
  rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  viewed_at TIMESTAMPTZ,
  status_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (job_id, candidate_id)
);

CREATE INDEX IF NOT EXISTS idx_job_applications_job_status ON public.job_applications(job_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_applications_candidate ON public.job_applications(candidate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_applications_user ON public.job_applications(user_id, created_at DESC) WHERE user_id IS NOT NULL;

-- ------------------------------------------------------------------------------
-- h) cv_access_logs
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cv_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID REFERENCES public.job_applications(id) ON DELETE SET NULL,
  candidate_id UUID REFERENCES public.candidates(id) ON DELETE SET NULL,
  cv_id UUID NOT NULL REFERENCES public.cvs(id) ON DELETE CASCADE,
  accessed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  accessor_role TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cv_access_logs_cv ON public.cv_access_logs(cv_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cv_access_logs_actor ON public.cv_access_logs(accessed_by, created_at DESC);

-- ------------------------------------------------------------------------------
-- i) application_events
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.application_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.job_applications(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_application_events_app ON public.application_events(application_id, created_at ASC);

-- ------------------------------------------------------------------------------
-- j) site_menu_items
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.site_menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL,
  page_id UUID REFERENCES public.pages(id) ON DELETE CASCADE,
  url TEXT,
  location TEXT NOT NULL CHECK (location IN ('header', 'footer')),
  footer_group TEXT NOT NULL DEFAULT 'Company',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  open_in_new_tab BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (page_id IS NOT NULL OR (url IS NOT NULL AND char_length(btrim(url)) > 0))
);

CREATE INDEX IF NOT EXISTS idx_site_menu_items_loc ON public.site_menu_items(location, is_visible, sort_order ASC);

-- ------------------------------------------------------------------------------
-- k) pages & posts additions
-- ------------------------------------------------------------------------------
ALTER TABLE public.pages
  ADD COLUMN IF NOT EXISTS show_in_header BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS show_in_footer BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS footer_group TEXT NOT NULL DEFAULT 'Company',
  ADD COLUMN IF NOT EXISTS nav_label TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS nav_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS template TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS og_image_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS noindex BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.pages'::regclass AND conname = 'pages_template_check'
  ) THEN
    ALTER TABLE public.pages
      ADD CONSTRAINT pages_template_check
      CHECK (template IN ('default', 'full_width', 'landing'));
  END IF;
END $$;

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS cover_image_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Career Advice',
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS reading_minutes INTEGER NOT NULL DEFAULT 4,
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS seo_title TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS canonical_url TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.posts'::regclass AND conname = 'posts_reading_minutes_check'
  ) THEN
    ALTER TABLE public.posts
      ADD CONSTRAINT posts_reading_minutes_check CHECK (reading_minutes >= 1);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_posts_published_schedule ON public.posts(is_published, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_tags_gin ON public.posts USING GIN (tags);

-- ------------------------------------------------------------------------------
-- l) tools
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'wrench',
  audience TEXT NOT NULL DEFAULT 'public'
    CHECK (audience IN ('public', 'candidate', 'both')),
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  route_path TEXT NOT NULL,
  requires_login BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tools_audience_sort ON public.tools(is_enabled, audience, sort_order ASC);

-- ------------------------------------------------------------------------------
-- m) media_assets
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  public_url TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0 AND size_bytes <= 2097152),
  alt_text TEXT NOT NULL DEFAULT '',
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_assets_created ON public.media_assets(created_at DESC);

-- ------------------------------------------------------------------------------
-- n) rate_limits
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
  key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON public.rate_limits(window_start);

-- ------------------------------------------------------------------------------
-- o) Extend email_templates.template_key CHECK & seed new templates
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.email_templates'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%template_key%IN%'
  LOOP
    EXECUTE format('ALTER TABLE public.email_templates DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.email_templates
  ADD CONSTRAINT email_templates_template_key_check
  CHECK (template_key IN (
    'welcome', 'verify', 'reset_password', 'alert_digest', 'cert_reminder',
    'application_received', 'new_application', 'application_status',
    'employer_approved', 'employer_rejected',
    'candidate_invite', 'privacy_notice',
    'job_approved', 'job_rejected'
  ));

INSERT INTO public.email_templates (
  template_key, subject, html_body, text_body, variables, is_active
) VALUES
  (
    'application_received',
    'Application submitted: {{job_title}} at {{company_name}}',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1e3a8a;">PMJobsUK</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Application received</h1><p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Hi {{candidate_name}}, your application for <strong>{{job_title}}</strong> with <strong>{{company_name}}</strong> has been submitted via PMJobsUK.</p><p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">You can track live updates from the employer in your candidate dashboard.</p><p style="margin:24px 0;"><a href="{{site_url}}/dashboard/applications" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">View my applications</a></p></td></tr></table></td></tr></table></body></html>',
    'Hi {{candidate_name}}, your application for {{job_title}} at {{company_name}} has been submitted. Track updates at {{site_url}}/dashboard/applications',
    ARRAY['candidate_name', 'job_title', 'company_name', 'site_url'],
    TRUE
  ),
  (
    'new_application',
    'New candidate application for {{job_title}}',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1e3a8a;">PMJobsUK Employer Portal</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">New application for {{job_title}}</h1><p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">A candidate ({{candidate_name}}) has applied for <strong>{{job_title}}</strong> at {{company_name}}. Review their profile, screening responses, and CV securely inside your Employer Portal.</p><p style="margin:24px 0;"><a href="{{site_url}}/employer/applicants" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">Review applicant in portal</a></p></td></tr></table></td></tr></table></body></html>',
    'New application from {{candidate_name}} for {{job_title}} at {{company_name}}. Review securely at {{site_url}}/employer/applicants',
    ARRAY['candidate_name', 'job_title', 'company_name', 'site_url'],
    TRUE
  ),
  (
    'application_status',
    'Update on your application for {{job_title}} at {{company_name}}',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1e3a8a;">PMJobsUK</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Application status updated</h1><p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Hi {{candidate_name}}, your application for <strong>{{job_title}}</strong> at <strong>{{company_name}}</strong> has been updated to: <strong>{{new_status}}</strong>.</p><p style="margin:24px 0;"><a href="{{site_url}}/dashboard/applications" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">View application details</a></p></td></tr></table></td></tr></table></body></html>',
    'Hi {{candidate_name}}, your application for {{job_title}} at {{company_name}} is now {{new_status}}. View details at {{site_url}}/dashboard/applications',
    ARRAY['candidate_name', 'job_title', 'company_name', 'new_status', 'site_url'],
    TRUE
  ),
  (
    'employer_approved',
    'Your PMJobsUK employer account has been approved',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1e3a8a;">PMJobsUK Employer Portal</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Employer account approved</h1><p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Great news — <strong>{{company_name}}</strong> has been approved on PMJobsUK. You can now post UK Project Management vacancies and manage applicants in your portal.</p><p style="margin:24px 0;"><a href="{{site_url}}/employer" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">Open Employer Portal</a></p></td></tr></table></td></tr></table></body></html>',
    '{{company_name}} has been approved on PMJobsUK. Sign in to post jobs at {{site_url}}/employer',
    ARRAY['company_name', 'site_url'],
    TRUE
  ),
  (
    'employer_rejected',
    'Update on your PMJobsUK employer registration for {{company_name}}',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1e3a8a;">PMJobsUK</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Employer registration update</h1><p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Unfortunately we could not approve the employer registration for <strong>{{company_name}}</strong> at this time.</p><p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569;"><strong>Reason:</strong> {{reason}}</p><p style="margin:0;font-size:12px;color:#64748b;">If you believe this was in error, reply to our support team with your UK company details.</p></td></tr></table></td></tr></table></body></html>',
    'We could not approve {{company_name}} on PMJobsUK at this time. Reason: {{reason}}',
    ARRAY['company_name', 'reason'],
    TRUE
  ),
  (
    'candidate_invite',
    'Claim your PMJobsUK candidate profile',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1e3a8a;">PMJobsUK</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Claim your UK PM profile</h1><p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Hi {{candidate_name}}, a candidate profile has been created for you on PMJobsUK. Register with this email address and verify it to view your CV, update preferences, control employer visibility, or delete your record at any time.</p><p style="margin:24px 0;"><a href="{{register_url}}" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">Claim your profile</a></p><p style="margin:16px 0 0;font-size:12px;color:#64748b;">You can also opt out from future contact at any time.</p></td></tr></table></td></tr></table></body></html>',
    'Hi {{candidate_name}}, claim your PMJobsUK candidate profile by signing up with your email at {{register_url}}',
    ARRAY['candidate_name', 'register_url'],
    TRUE
  ),
  (
    'privacy_notice',
    'UK GDPR Privacy Notice — your PMJobsUK candidate record',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1e3a8a;">PMJobsUK Data Protection</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">How we handle your candidate data</h1><p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#334155;">Hi {{candidate_name}}, we hold your UK Project Management profile and CV on PMJobsUK under UK GDPR lawful basis: <strong>{{lawful_basis}}</strong>. If AI CV parsing is enabled, extracted CV text may be processed transiently to structure skills and experience and is never used to train models.</p><p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">You can claim your account to review, export, or erase your data at any time.</p><p style="margin:24px 0;"><a href="{{site_url}}/register" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">Manage your record</a></p></td></tr></table></td></tr></table></body></html>',
    'Hi {{candidate_name}}, this is your UK GDPR privacy notice from PMJobsUK (lawful basis: {{lawful_basis}}). Manage or erase your record at {{site_url}}/register',
    ARRAY['candidate_name', 'lawful_basis', 'site_url'],
    TRUE
  ),
  (
    'job_approved',
    'Your job listing "{{job_title}}" is now live on PMJobsUK',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1e3a8a;">PMJobsUK</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Job listing published</h1><p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Your vacancy <strong>{{job_title}}</strong> for <strong>{{company_name}}</strong> has been approved and is now live for UK candidates.</p><p style="margin:24px 0;"><a href="{{job_url}}" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">View live listing</a></p></td></tr></table></td></tr></table></body></html>',
    'Your job "{{job_title}}" for {{company_name}} is now live at {{job_url}}',
    ARRAY['job_title', 'company_name', 'job_url'],
    TRUE
  ),
  (
    'job_rejected',
    'Moderation update for "{{job_title}}" on PMJobsUK',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#1e3a8a;">PMJobsUK</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Job listing requires changes</h1><p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Your vacancy <strong>{{job_title}}</strong> for <strong>{{company_name}}</strong> was not approved for publication.</p><p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569;"><strong>Reason:</strong> {{reason}}</p><p style="margin:24px 0;"><a href="{{site_url}}/employer/jobs" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">Edit listing</a></p></td></tr></table></td></tr></table></body></html>',
    'Your job "{{job_title}}" for {{company_name}} was not approved. Reason: {{reason}}. Edit at {{site_url}}/employer/jobs',
    ARRAY['job_title', 'company_name', 'reason', 'site_url'],
    TRUE
  )
ON CONFLICT (template_key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- p) Seed tools registry & non-secret settings
-- ------------------------------------------------------------------------------
INSERT INTO public.tools (
  slug, name, description, icon, audience, is_enabled, sort_order, route_path, requires_login
) VALUES
  ('salary-checker', 'UK PM Salary Checker', 'Benchmark permanent salaries and contract day rates across UK regions, sectors, and seniority levels.', 'pound-sterling', 'public', TRUE, 10, '/tools/salary-checker', FALSE),
  ('day-rate-calculator', 'Day-Rate & IR35 Take-Home Estimator', 'Compare Outside IR35 limited company vs Inside IR35 umbrella vs permanent UK take-home estimates.', 'calculator', 'public', TRUE, 20, '/tools/day-rate-calculator', FALSE),
  ('certification-explorer', 'UK PM Certification Explorer', 'Explore PRINCE2, APM PFQ/PMQ/ChPP, MSP, PMP, AgilePM, and Scrum credentials with next-step pathways.', 'award', 'public', TRUE, 30, '/tools/certification-explorer', FALSE),
  ('cv-optimiser', 'AI CV Optimiser', 'Score your PM CV against UK delivery roles, spot missing keywords, and tighten achievement bullets.', 'file-check', 'candidate', TRUE, 40, '/dashboard/cv', TRUE),
  ('cover-letter-generator', 'PM Cover Letter Generator', 'Draft tailored UK cover letters grounded in your CV and the target job specification.', 'file-text', 'candidate', TRUE, 50, '/dashboard/tools/cover-letter', TRUE),
  ('interview-prep', 'STAR Interview Prep', 'Practise 40+ UK PM interview questions with competency signals and STAR outline coaching.', 'message-square', 'both', TRUE, 60, '/dashboard/tools/interview-prep', TRUE),
  ('certification-tracker', 'Certification Tracker', 'Track PRINCE2, APM, and Agile credential renewal dates with automated expiry reminders.', 'calendar-check', 'candidate', TRUE, 70, '/dashboard/tools/certifications', TRUE),
  ('application-tracker', 'Application Tracker', 'Organise saved, applied, interview, and offer stages in a private Kanban board.', 'kanban', 'candidate', TRUE, 80, '/dashboard/applications', TRUE),
  ('job-alerts', 'UK PM Job Alerts', 'Receive instant, daily, or weekly email alerts filtered by UK region, IR35 status, and rate.', 'bell', 'candidate', TRUE, 90, '/dashboard/alerts', TRUE)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.settings (key, value, is_secret, description) VALUES
  ('employer_jobs_require_approval', 'true'::jsonb, FALSE, 'Require admin moderation before employer-posted jobs go live.'),
  ('employer_auto_approve', 'false'::jsonb, FALSE, 'Automatically approve newly registered employer accounts.'),
  ('cv_retention_days', '365'::jsonb, FALSE, 'Retention window in days for stored candidate CVs.'),
  ('application_retention_months', '12'::jsonb, FALSE, 'Retention window in months for closed job applications and CV links.'),
  ('candidate_inactive_months', '24'::jsonb, FALSE, 'Months of inactivity before candidate records trigger retention review.'),
  ('daily_email_limit', '250'::jsonb, FALSE, 'Maximum outbound transactional/alert emails sent per day via SMTP.'),
  ('ai_cv_parsing_enabled', 'true'::jsonb, FALSE, 'Allow CV text to be structured by the configured AI provider.'),
  ('max_bulk_cv_upload', '25'::jsonb, FALSE, 'Maximum PDF/DOCX files accepted in a single admin bulk CV upload batch.')
ON CONFLICT (key) DO NOTHING;

-- Starter site_menu_items only if table is empty
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.site_menu_items) THEN
    INSERT INTO public.site_menu_items (label, url, location, footer_group, sort_order, is_visible, open_in_new_tab)
    VALUES
      ('UK Jobs', '/jobs', 'header', '', 10, TRUE, FALSE),
      ('Tools', '/tools', 'header', '', 20, TRUE, FALSE),
      ('Blog', '/blog', 'header', '', 30, TRUE, FALSE),
      ('For Employers', '/employers/register', 'header', '', 40, TRUE, FALSE),
      ('Browse UK PM Jobs', '/jobs', 'footer', 'Resources', 10, TRUE, FALSE),
      ('Career Tools', '/tools', 'footer', 'Resources', 20, TRUE, FALSE),
      ('PM Career Blog', '/blog', 'footer', 'Resources', 30, TRUE, FALSE),
      ('Post a Job', '/employers/register', 'footer', 'Company', 10, TRUE, FALSE),
      ('Sign in', '/login', 'footer', 'Account', 10, TRUE, FALSE),
      ('Candidate Register', '/register', 'footer', 'Account', 20, TRUE, FALSE);
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- q) link_candidate_on_signup(): link existing candidate ONLY after email confirm
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.link_candidate_on_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL AND NEW.email IS NOT NULL AND btrim(NEW.email) <> '' THEN
    UPDATE public.candidates
    SET
      user_id = NEW.id,
      last_activity_at = NOW(),
      updated_at = NOW()
    WHERE lower(email) = lower(NEW.email)
      AND user_id IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_link_candidate_on_confirm ON auth.users;
CREATE TRIGGER trg_link_candidate_on_confirm
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.link_candidate_on_signup();

-- ------------------------------------------------------------------------------
-- r) Storage bucket 'site-media' (public, images only, 2MB)
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'site-media',
  'site-media',
  TRUE,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
  SET public = TRUE,
      file_size_limit = 2097152,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
