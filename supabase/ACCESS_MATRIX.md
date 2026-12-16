# PMJobsUK Phase P1 Access Matrix

Access levels used below:
- `PUBLIC_READ` — Readable anonymously and by signed-in browser users; writes require `EDITOR_WRITE` / `ADMIN_WRITE` / `SERVER_ONLY`.
- `OWNER` — Browser user can read/write only rows tied to their own `user_id`.
- `EMPLOYER_OWN` — Approved employer member (`employer_members`) can read/write only rows belonging to their own `employer_id` (enforced via RLS or Edge Functions).
- `STAFF_READ` — Staff roles (`support`, `editor`, `admin`, `super_admin`) read-only.
- `EDITOR_WRITE` — Staff roles `editor`, `admin`, `super_admin` may read/write.
- `ADMIN_WRITE` — Staff roles `admin`, `super_admin` may write.
- `SERVER_ONLY` — Accessible exclusively via Supabase Edge Functions using `service_role` (never exposed directly to browser writes/reads).

---

## 1. New Tables

| Table | Read Access | Write Access | Notes |
|---|---|---|---|
| `employers` | `EMPLOYER_OWN` / `STAFF_READ` (public company name/logo/website via jobs join or approved projection; `notes` is `STAFF_READ` / `SERVER_ONLY`) | `SERVER_ONLY` (registration, approval, suspension, quota edits) | Pending employers may update non-status profile fields via `employer-api` (`EMPLOYER_OWN` server-validated). `notes` and `rejection_reason` are never public. |
| `employer_members` | `EMPLOYER_OWN` / `STAFF_READ` | `SERVER_ONLY` | Browser users cannot add themselves to another employer or change `member_role`. |
| `candidates` | `OWNER` (own linked `user_id`) / `STAFF_READ` / `EMPLOYER_OWN` (ONLY for candidates who have an active `job_applications` row for that employer's job, via `SERVER_ONLY` Edge Function) | `SERVER_ONLY` (or `OWNER` on non-admin fields: `full_name`, `phone`, `location`, `postcode_area`, `headline`, `current_title`, `years_experience`, `skills`, `certifications`, `methodologies`, `sectors`, `work_preference`, `salary_expectation`, `day_rate_expectation`, `notice_period`, `right_to_work_uk`, `summary`, `visible_to_employers`, `opted_out`) | `admin_notes`, `tags`, `source`, `lawful_basis`, `privacy_notice_sent_at`, `retention_until`, `status` are `ADMIN_WRITE` / `SERVER_ONLY`. Employers cannot browse candidates globally. |
| `job_applications` | `OWNER` (`user_id = auth.uid()`) / `EMPLOYER_OWN` (via `job_id -> jobs.employer_id`) / `STAFF_READ` | `SERVER_ONLY` (`apply-to-job`, `employer-api`, `admin-api`) | Candidate creation, withdrawal, employer status changes, ratings, and notes are validated server-side with `application_events` logging. |
| `cv_access_logs` | `STAFF_READ` | `SERVER_ONLY` (`get-cv-url`) | Immutable audit trail of every signed CV URL download. |
| `application_events` | `OWNER` / `EMPLOYER_OWN` / `STAFF_READ` | `SERVER_ONLY` | Immutable timeline written whenever an application is submitted or changes status. |
| `site_menu_items` | `PUBLIC_READ` (where `is_visible = true`) / `STAFF_READ` (all) | `EDITOR_WRITE` | Drives dynamic header and footer navigation links. |
| `tools` | `PUBLIC_READ` (where `is_enabled = true`) / `STAFF_READ` (all) | `EDITOR_WRITE` | Tool registry; editors toggle availability, audience, order, and labels. |
| `media_assets` | `PUBLIC_READ` / `STAFF_READ` | `EDITOR_WRITE` (uploads routed through `SERVER_ONLY` magic-byte check function) | Metadata for public `site-media` bucket assets. |
| `rate_limits` | `SERVER_ONLY` | `SERVER_ONLY` | Edge Function sliding/fixed window rate-limiter counters. |

---

## 2. New Columns on Existing Tables

| Table | Column(s) | Access Level | Notes |
|---|---|---|---|
| `profiles` | `role` (`'employer'` added to CHECK) | `OWNER` (read) / `STAFF_READ` / `SERVER_ONLY` (write) | Existing trigger blocks browser users from changing `role`. |
| `cvs` | `candidate_id` | `OWNER` / `STAFF_READ` / `SERVER_ONLY` (write for admin uploads) | Links CVs to unauthenticated or linked `candidates`. |
| `cvs` | `parse_status`, `parse_error`, `parsed_json`, `parse_method`, `parse_confidence`, `parsed_at` | `OWNER` (read; `parsed_json` corrections via `OWNER` or `SERVER_ONLY`) / `STAFF_READ` / `SERVER_ONLY` (parser writes) | Written by `parse-cv` / `process-cv-queue`; candidate can review and correct parsed profile data. |
| `cvs` | `is_default`, `original_name` | `OWNER` / `STAFF_READ` | Candidate may toggle default CV and inspect original filename. |
| `jobs` | `employer_id`, `posted_by` | `PUBLIC_READ` (`employer_id` when `posting_status = 'published'` & `is_active = true`) / `EMPLOYER_OWN` / `STAFF_READ` / `SERVER_ONLY` (write) | Set server-side when an employer or admin creates a job. |
| `jobs` | `posting_status`, `rejection_reason` | `PUBLIC_READ` (only `'published'` rows visible publicly) / `EMPLOYER_OWN` / `STAFF_READ` / `ADMIN_WRITE` (or `SERVER_ONLY` moderation) | `rejection_reason` is `EMPLOYER_OWN` / `STAFF_READ`, never `PUBLIC_READ`. |
| `jobs` | `apply_method`, `application_deadline`, `screening_questions` | `PUBLIC_READ` (when published) / `EMPLOYER_OWN` / `EDITOR_WRITE` | Controls external URL vs on-platform application flow and optional max-3 screening questions. |
| `jobs` | `views_count` | `PUBLIC_READ` (or `EMPLOYER_OWN` / `STAFF_READ`) / `SERVER_ONLY` (increment) | Incremented server-side only. |
| `pages` | `show_in_header`, `show_in_footer`, `footer_group`, `nav_label`, `nav_order`, `template`, `og_image_url`, `noindex` | `PUBLIC_READ` (when `is_published = true`) / `EDITOR_WRITE` | Managed via Admin Page Builder and synced to `site_menu_items`. |
| `posts` | `cover_image_url`, `category`, `tags`, `reading_minutes`, `is_featured`, `seo_title`, `canonical_url` | `PUBLIC_READ` (when `is_published = true AND (published_at IS NULL OR published_at <= NOW())`) / `EDITOR_WRITE` | Supports scheduled publishing via `published_at`. |
| `email_templates` | `template_key` (9 new keys) | `STAFF_READ` / `EDITOR_WRITE` | Editors can edit subjects/bodies for app templates; sending is `SERVER_ONLY`. |
| `tools` (seed) | All rows | `PUBLIC_READ` (enabled) / `EDITOR_WRITE` | Public vs candidate audience enforced in UI and Edge Functions. |
| `settings` (seed) | `employer_jobs_require_approval`, `employer_auto_approve`, `cv_retention_days`, `application_retention_months`, `candidate_inactive_months`, `daily_email_limit`, `ai_cv_parsing_enabled`, `max_bulk_cv_upload` | `SERVER_ONLY` (read non-secret subset via `public-config` / `admin-api`; write `ADMIN_WRITE` via `admin-api`) | `settings` table stays completely hidden from direct browser queries. |
| `storage.buckets` | `site-media` (public, 2MB, jpg/png/webp) | `PUBLIC_READ` (object URLs) / `SERVER_ONLY` (verified upload via Edge Function) | Admin media uploads verified by magic bytes before storing. |
| `storage.buckets` | `cvs` (`candidates/{candidate_id}/{uuid}.{ext}` path) | `SERVER_ONLY` (reads via 120s signed URL from `get-cv-url`; admin uploads via signed upload URL) | Never publicly readable. |
