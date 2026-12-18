# PMJobsUK

**PMJobsUK** is a UK-only Project Management job board, candidate career toolkit, employer recruitment portal, and CMS/administration platform built with **React + Vite + TypeScript** (Vercel) and **Supabase** (PostgreSQL, Auth, Storage, Row Level Security, and Deno Edge Functions).

---

## Architecture & Environment Variables

### 1. Vercel / Frontend Environment Variables
Configure these in Vercel Project Settings (all public browser values only — **never** place service-role or encryption secrets in `VITE_*` variables):

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable anon key (RLS enforced) |
| `VITE_SITE_URL` | Canonical production base URL (e.g. `https://pmjobs.uk`) used for canonical tags, `sitemap.xml`, `rss.xml`, and auth redirects |

### 2. Vercel Serverless Endpoints
- `/sitemap.xml` → rewritten via `vercel.json` to `/api/sitemap` (queries public published `jobs`, indexable `pages`, published `posts`, enabled public `tools`, active `certifications`, and programmatic role/salary hubs using only `VITE_SUPABASE_ANON_KEY`).
- `/rss.xml` → rewritten via `vercel.json` to `/api/rss` (publishes recent `posts`).
- `/robots.txt` → served statically from `public/robots.txt`. Update the `Sitemap:` line in `public/robots.txt` if deploying on a custom domain.

---

## Supabase Edge Functions & Secrets

All 22 Edge Functions live under `supabase/functions/` and perform their own JWT / role / constant-time CRON secret verification (`verify_jwt = false`).

### Required Supabase Edge Function Secrets
Set these with `supabase secrets set ...` (or in the Supabase Dashboard under **Edge Functions → Secrets**):

| Secret Name | Used By | Notes |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | All browser-callable functions | Comma-separated origin allowlist (e.g. `https://pmjobs.uk,https://www.pmjobs.uk`) |
| `SITE_URL` | `apply-to-job`, `employer-register`, `employer-api`, `admin-api`, `send-alerts`, `alert-unsubscribe`, `cert-reminders`, `gdpr-export` | Canonical production URL for email links & unsubscribe links |
| `ENCRYPTION_KEY` | `admin-sources`, `admin-api`, `fetch-jobs`, `parse-cv`, `process-cv-queue`, `optimise-cv`, `apply-to-job`, `employer-register`, `employer-api`, `send-alerts`, `cert-reminders` | AES-256-GCM key used to encrypt/decrypt `api_credentials` and SMTP/AI secrets in `settings` |
| `CRON_SECRET` | `fetch-jobs`, `process-cv-queue`, `send-alerts`, `cert-reminders`, `cleanup` | Shared Bearer secret compared in constant time |

*(Supabase automatically provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` inside Edge Functions.)*

### Complete List of Edge Functions to Deploy

| Function | Caller / Trigger | Required Secrets (beyond `SUPABASE_*`) |
| --- | --- | --- |
| `public-config` | Public browser (`GET`) | `ALLOWED_ORIGINS` |
| `track-apply-click` | Public browser (`POST`) | `ALLOWED_ORIGINS` |
| `alert-unsubscribe` | Public email link (`GET` / `POST` token) | `ALLOWED_ORIGINS`, `SITE_URL` |
| `employer-register` | Public signup (`POST`) | `ALLOWED_ORIGINS`, `SITE_URL`, `ENCRYPTION_KEY` |
| `parse-cv` | Authenticated candidate / staff | `ALLOWED_ORIGINS`, `ENCRYPTION_KEY` |
| `get-cv-url` | Candidate owner, approved employer applicant, or staff | `ALLOWED_ORIGINS` |
| `apply-to-job` | Authenticated candidate | `ALLOWED_ORIGINS`, `SITE_URL`, `ENCRYPTION_KEY` |
| `candidate-api` | Authenticated candidate (`withdraw_application`) | `ALLOWED_ORIGINS` |
| `optimise-cv` | Authenticated candidate (ATS scorecard, cover letter, STAR outline) | `ALLOWED_ORIGINS`, `ENCRYPTION_KEY` |
| `gdpr-export` | Authenticated user | `ALLOWED_ORIGINS`, `SITE_URL` |
| `gdpr-delete-account` | Authenticated user | `ALLOWED_ORIGINS` |
| `employer-api` | Approved employer member (`owner` / `recruiter`) | `ALLOWED_ORIGINS`, `SITE_URL`, `ENCRYPTION_KEY` |
| `admin-api` | Staff roles (`support`, `editor`, `admin`, `super_admin`) | `ALLOWED_ORIGINS`, `SITE_URL`, `ENCRYPTION_KEY` |
| `admin-users` | Staff roles (`support`, `admin`, `super_admin`) | `ALLOWED_ORIGINS`, `SITE_URL` |
| `admin-sources` | Staff (`admin`, `super_admin`) | `ALLOWED_ORIGINS`, `ENCRYPTION_KEY` |
| `admin-media` | Content staff (`editor`, `admin`, `super_admin`) | `ALLOWED_ORIGINS` |
| `admin-cms` | Content staff (`editor`, `admin`, `super_admin`) | `ALLOWED_ORIGINS` |
| `fetch-jobs` | GitHub Actions (`CRON_SECRET` hourly) | `CRON_SECRET`, `ENCRYPTION_KEY` |
| `process-cv-queue` | GitHub Actions (`CRON_SECRET` every 10 mins) | `CRON_SECRET`, `ENCRYPTION_KEY` |
| `send-alerts` | GitHub Actions (`CRON_SECRET` every 30 mins) | `CRON_SECRET`, `SITE_URL`, `ENCRYPTION_KEY` |
| `cert-reminders` | GitHub Actions (`CRON_SECRET` daily) | `CRON_SECRET`, `SITE_URL`, `ENCRYPTION_KEY` |
| `cleanup` | GitHub Actions (`CRON_SECRET` daily) | `CRON_SECRET` |

> **Deployment note:** Each Edge Function imports shared helpers from `../_shared/`. If deploying via the Supabase CLI from the repository root (`supabase functions deploy <name> --no-verify-jwt`), `supabase/functions/_shared/` is bundled automatically.

---

## GitHub Actions Workflows & Repository Secrets

All automated background jobs live in `.github/workflows/`:

| Workflow | Schedule | Endpoint Called |
| --- | --- | --- |
| `fetch-jobs.yml` | Hourly (`12 * * * *`) | `POST $SUPABASE_FUNCTIONS_URL/fetch-jobs` |
| `process-cv-queue.yml` | Every 10 minutes (`*/10 * * * *`) | `POST $SUPABASE_FUNCTIONS_URL/process-cv-queue` |
| `send-alerts.yml` | Every 30 minutes (`*/30 * * * *`) | `POST $SUPABASE_FUNCTIONS_URL/send-alerts` |
| `cert-reminders.yml` | Daily 07:00 UTC (`0 7 * * *`) | `POST $SUPABASE_FUNCTIONS_URL/cert-reminders` |
| `cleanup-and-keepalive.yml` | Daily 02:30 UTC (`30 2 * * *`) | `POST $SUPABASE_FUNCTIONS_URL/cleanup`, `GET $SUPABASE_FUNCTIONS_URL/public-config`, `GET $SITE_URL/` |

### Required GitHub Repository Secrets
Add these under **GitHub Repository → Settings → Secrets and variables → Actions**:
1. `SUPABASE_FUNCTIONS_URL` — Base Edge Functions URL (e.g. `https://<project-ref>.supabase.co/functions/v1`)
2. `CRON_SECRET` — Exact match for the `CRON_SECRET` Supabase Edge Function secret
3. `SITE_URL` — Production site URL (e.g. `https://pmjobs.uk`)

---

## SEO & Client-Side Rendering Note

PMJobsUK is currently built as a **client-rendered React SPA** (Vite) with dynamic `<head>` management via `react-helmet-async`, dynamic `/sitemap.xml` and `/rss.xml` Vercel serverless routes, Schema.org `JobPosting`, `Article`, `CollectionPage`, and `EducationalOccupationalCredential` JSON-LD, and programmatic landing routes (`/jobs/:role/:city`, `/project-manager-salary/:city`, `/pm-certifications/:slug`).

**SEO limitation of client-side rendering:** Search engines and social link crawlers (LinkedIn, X, Slack, WhatsApp) that do not execute client-side JavaScript on initial fetch will only see the fallback HTML shell in `index.html` rather than route-specific `<title>`, OpenGraph tags, and body copy.

**Recommended future SEO improvements (phase 2):**
1. **Prerendering service or Vercel Edge Middleware:** Route crawler user-agents (`Googlebot`, `LinkedInBot`, `Twitterbot`, `Slackbot`) through a prerender cache (e.g. Prerender.io or Browserless) so bots receive full rendered HTML.
2. **Build-time static prerendering:** Pre-render high-value marketing, programmatic salary/city, certification guide, and blog routes during CI builds via a Vite SSR/SSG plugin (e.g. Vike / `vite-ssg`).
3. **Full SSR migration for public routes:** Move public pages (`/`, `/jobs/*`, `/blog/*`, `/tools/*`, `/pm-certifications/*`, `/project-manager-salary/*`) to Next.js App Router or React Router v7 framework mode while keeping `/dashboard`, `/employer`, and `/admin` client-rendered.

---

## End-to-End QA Checklist

Run through every scenario below after deploying migrations, Edge Functions, and environment secrets:

### Candidate Flow
- [ ] **Candidate sign-up & onboarding:** Register on `/register`, confirm email verification link, complete `/onboarding` UK profile fields, verify redirect to `/dashboard`.
- [ ] **CV upload & parsing:** Upload a text-based PDF and a `.docx` CV in `/dashboard/cv`. Confirm file lands in private storage `{user_id}/{uuid}.{ext}`, `parse-cv` populates `parsed_json`, `needs_ocr` triggers cleanly for image-only PDFs, and setting default / downloading via `get-cv-url` works.
- [ ] **Apply on PMJobsUK:** Open an `on_platform` employer job detail page, click **Apply on PMJobsUK**, pick a CV, answer screening questions, tick required consent checkbox, submit via `apply-to-job`. Confirm `job_applications`, mirrored personal tracker row, `application_events`, and confirmation email; verify duplicate apply is blocked and withdrawing works.
- [ ] **External job tracking:** Click **Apply on source** on a feed job; verify `https://` URL opens in a new tab and `track-apply-click` increments `apply_clicks` once per visitor/day.

### Employer Flow
- [ ] **Employer registration & approval:** Register on `/employers/register` with a company email (confirm webmail domains like `gmail.com` are rejected unless overridden). Confirm pending employer cannot publish jobs until approved by Admin.
- [ ] **Posting & moderating jobs:** Create a job in `/employer/jobs`, submit for review (when `employer_jobs_require_approval` is enabled), approve/reject in `/admin/jobs`, and confirm `job_approved` / `job_rejected` email notification.
- [ ] **Applicant pipeline & CV download:** In `/employer/applicants`, drag or move candidate across Kanban columns (`New` → `Reviewed` → `Shortlisted` → `Interview` → `Offer` → `Hired` / `Rejected`), verify `application_events` and status email, rate/save private notes, and download candidate CV via `get-cv-url` (confirming `cv_access_logs` records access and non-applied CVs are rejected with HTTP 403).

### Admin Panel & CMS
- [ ] **Admin bulk CV upload:** In `/admin/candidates`, upload multiple PDF/DOCX CVs (up to `max_bulk_cv_upload`), watch live parse statuses, review low-confidence parses, and submit a candidate to a job or send a privacy notice/invite.
- [ ] **CSV candidate import:** Download CSV template, map columns, run dry-run preview showing valid / duplicate / invalid rows, and import valid candidates.
- [ ] **Page creation & menus:** Create a published CMS page in `/admin/pages` assigned to Header and/or Footer navigation (`Company` / `Resources` / `Legal`). Confirm public header/footer update immediately, tool shortcodes (`{{tool:salary-checker}}`) render cleanly, and reserved slugs (`admin`, `dashboard`, `jobs`, `blog`, `tools`, `api`, etc.) are rejected.
- [ ] **Blog publishing & feeds:** Create, schedule (future `published_at`), and publish a blog post in `/admin/blog` with uploaded `site-media` cover image; confirm `/blog`, `/blog/:slug`, `/blog/tag/:tag`, `/rss.xml`, and `/sitemap.xml` update cleanly.

### Career Tools, Alerts, GDPR & RBAC
- [ ] **Public tools (logged out):** Verify `/tools/salary-checker`, `/tools/day-rate-calculator` (IR35 comparison + estimate disclaimer + admin tax settings), `/tools/certification-explorer`, and `/tools/interview-prep` question bank work without login, while gated candidate tools show the sign-up prompt.
- [ ] **Candidate tools (logged in):** Run `CV Optimiser` (check 0–100 ATS scorecard, verification flags, history comparison, `.docx` export, and monthly AI cap), `Cover Letter Generator`, `Interview Prep STAR Builder`, `Certification Tracker`, and `Job Alerts` (`send-alerts` cron + `/alert-unsubscribe?token=...` one-click opt-out).
- [ ] **GDPR export & delete:** Trigger **Download my data (JSON)** and **Delete account permanently** (`DELETE` confirmation) in `/dashboard/settings`, verifying storage CVs and personal rows are removed.
- [ ] **Role-based access control (RBAC):** Verify in browser and via direct Edge Function calls that:
  - A `user` receives `403` from `employer-api`, `admin-api`, `admin-users`, `admin-sources`, `admin-cms`, and `admin-media`.
  - An `employer` cannot read/modify another company's jobs, applicants, or CVs and receives `403` on `/admin` APIs.
  - An `editor` can manage Jobs/Pages/Blog/Media/Tools/Email templates, but receives `403` on SMTP settings, AI settings, Sources credentials, User role changes, and System Health/Cleanup.
  - No user can change their own role, suspend themselves, or demote/delete the last `super_admin`.
