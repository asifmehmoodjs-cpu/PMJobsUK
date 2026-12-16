-- ==============================================================================
-- PMJobsUK Idempotent Seed Data (Paste into Supabase SQL Editor)
-- Safe to re-run: every INSERT uses ON CONFLICT DO NOTHING.
-- Does NOT alter schema, RLS policies, or GRANTs.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Certifications (UK Project & Programme Management pathways)
-- ------------------------------------------------------------------------------
INSERT INTO public.certifications (
  slug, name, provider, category, level, description,
  typical_cost_gbp, renewal_years, recommended_next_slug, is_active
) VALUES
  (
    'prince2-foundation',
    'PRINCE2 Foundation (7th Edition)',
    'PeopleCert / AXELOS',
    'Methodology',
    'Foundation',
    'Core UK structured project management method covering principles, practices, and processes.',
    450, 3, 'prince2-practitioner', TRUE
  ),
  (
    'prince2-practitioner',
    'PRINCE2 Practitioner (7th Edition)',
    'PeopleCert / AXELOS',
    'Methodology',
    'Practitioner',
    'Widely requested across UK public sector, banking, and infrastructure delivery roles.',
    680, 3, 'msp-practitioner', TRUE
  ),
  (
    'apm-pfq',
    'APM Project Fundamentals Qualification (PFQ)',
    'Association for Project Management',
    'Chartered Body',
    'Foundation',
    'UK Chartered body entry qualification aligned with the APM Body of Knowledge.',
    320, NULL, 'apm-pmq', TRUE
  ),
  (
    'apm-pmq',
    'APM Project Management Qualification (PMQ)',
    'Association for Project Management',
    'Chartered Body',
    'Practitioner',
    'Gold-standard UK qualification for mid-to-senior Project Managers leading towards ChPP.',
    750, NULL, 'apm-chpp', TRUE
  ),
  (
    'apm-chpp',
    'Chartered Project Professional (ChPP)',
    'Association for Project Management',
    'Chartered Status',
    'Chartered',
    'Recognised UK chartered standard demonstrating advanced delivery competence and ethics.',
    520, 1, 'msp-practitioner', TRUE
  ),
  (
    'msp-practitioner',
    'Managing Successful Programmes (MSP) Practitioner',
    'PeopleCert / AXELOS',
    'Programme Management',
    'Practitioner',
    'UK standard for multi-project transformation, governance, and benefits realisation.',
    790, 3, 'apm-chpp', TRUE
  ),
  (
    'pmp',
    'Project Management Professional (PMP)',
    'PMI',
    'Global Standard',
    'Practitioner',
    'Internationally recognised credential valued by UK financial services and global consultancies.',
    450, 3, 'safe-agilist', TRUE
  ),
  (
    'psm-1',
    'Professional Scrum Master I (PSM I)',
    'Scrum.org',
    'Agile',
    'Practitioner',
    'Practical Scrum framework certification favoured by UK digital and product engineering teams.',
    160, NULL, 'safe-agilist', TRUE
  ),
  (
    'agilepm-practitioner',
    'AgilePM Practitioner',
    'APMG / Agile Business Consortium',
    'Agile',
    'Practitioner',
    'DSDM-based Agile governance credential common in UK central government and corporate IT.',
    540, 5, 'psm-1', TRUE
  ),
  (
    'safe-agilist',
    'SAFe Agilist (Leading SAFe)',
    'Scaled Agile',
    'Scaled Agile',
    'Practitioner',
    'Enterprise Agile delivery alignment for UK retail banks, telecoms, and GDS-adjacent programmes.',
    650, 1, 'msp-practitioner', TRUE
  )
ON CONFLICT (slug) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. UK Salary & Day-Rate Benchmarks (GBP)
-- ------------------------------------------------------------------------------
INSERT INTO public.salary_data (
  role_title, seniority, region, sector, employment_type,
  percentile_25, median, percentile_75, day_rate_min, day_rate_max, sample_size, currency
) VALUES
  ('Project Coordinator', 'Junior', 'London', 'Technology & SaaS', 'perm', 32000, 37500, 43000, NULL, NULL, 48, 'GBP'),
  ('Project Manager', 'Mid', 'London', 'Financial Services', 'perm', 58000, 68000, 78000, NULL, NULL, 112, 'GBP'),
  ('Project Manager', 'Mid', 'North West', 'Technology & SaaS', 'perm', 45000, 52500, 60000, NULL, NULL, 74, 'GBP'),
  ('Senior Project Manager', 'Senior', 'London', 'Financial Services', 'contract', 130000, 148000, 168000, 550, 725, 86, 'GBP'),
  ('Delivery Manager', 'Mid', 'UK Remote', 'Public Sector & Gov', 'perm', 52000, 60000, 68500, NULL, NULL, 64, 'GBP'),
  ('Delivery Manager', 'Senior', 'London', 'Public Sector & Gov', 'contract', 115000, 132000, 145000, 500, 625, 59, 'GBP'),
  ('Programme Manager', 'Lead', 'London', 'Financial Services', 'perm', 88000, 105000, 125000, NULL, NULL, 41, 'GBP'),
  ('Programme Manager', 'Lead', 'South East', 'Defence & Aerospace', 'contract', 145000, 165000, 185000, 650, 825, 33, 'GBP'),
  ('PMO Analyst', 'Junior', 'West Midlands', 'Construction & Infrastructure', 'perm', 34000, 40000, 46500, NULL, NULL, 52, 'GBP'),
  ('Scrum Master', 'Mid', 'Scotland', 'Financial Services', 'perm', 50000, 58000, 66000, NULL, NULL, 45, 'GBP'),
  ('Project Manager', 'Senior', 'South West', 'Energy & Utilities', 'perm', 62000, 72000, 82000, NULL, NULL, 39, 'GBP'),
  ('PMO Lead', 'Senior', 'London', 'Consultancy', 'perm', 70000, 82000, 95000, NULL, NULL, 44, 'GBP')
ON CONFLICT (role_title, seniority, region, sector, employment_type) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 3. Keyword & UK-Only Location Rules
-- ------------------------------------------------------------------------------
INSERT INTO public.keyword_rules (rule_type, pattern, is_regex, category, is_active, notes) VALUES
  -- Role title whitelist
  ('whitelist', 'project manager', FALSE, 'role', TRUE, 'Core PM title'),
  ('whitelist', 'programme manager', FALSE, 'role', TRUE, 'UK spelling programme'),
  ('whitelist', 'program manager', FALSE, 'role', TRUE, 'US spelling variant used in UK tech'),
  ('whitelist', 'pmo analyst', FALSE, 'role', TRUE, 'PMO Analyst roles'),
  ('whitelist', 'pmo lead', FALSE, 'role', TRUE, 'PMO Lead roles'),
  ('whitelist', 'pmo manager', FALSE, 'role', TRUE, 'PMO Manager roles'),
  ('whitelist', 'delivery manager', FALSE, 'role', TRUE, 'GDS & Agile delivery manager'),
  ('whitelist', 'scrum master', FALSE, 'role', TRUE, 'Scrum Master roles'),
  ('whitelist', 'project coordinator', FALSE, 'role', TRUE, 'Entry/mid coordination'),
  ('whitelist', 'project director', FALSE, 'role', TRUE, 'Senior delivery leadership'),
  ('whitelist', 'agile coach', FALSE, 'role', TRUE, 'Agile delivery coaching'),
  -- Noise blacklist
  ('blacklist', 'account executive', FALSE, 'noise', TRUE, 'Exclude sales roles'),
  ('blacklist', 'estate agent', FALSE, 'noise', TRUE, 'Exclude property sales'),
  ('blacklist', 'graduate scheme', FALSE, 'noise', TRUE, 'Exclude generic grad schemes'),
  ('blacklist', 'barista', FALSE, 'noise', TRUE, 'Hospitality false positives'),
  ('blacklist', 'warehouse operative', FALSE, 'noise', TRUE, 'Logistics false positives'),
  -- UK location includes
  ('uk_location_include', 'london', FALSE, 'uk_city', TRUE, 'Greater London'),
  ('uk_location_include', 'manchester', FALSE, 'uk_city', TRUE, 'North West hub'),
  ('uk_location_include', 'birmingham', FALSE, 'uk_city', TRUE, 'West Midlands hub'),
  ('uk_location_include', 'edinburgh', FALSE, 'uk_city', TRUE, 'Scotland hub'),
  ('uk_location_include', 'bristol', FALSE, 'uk_city', TRUE, 'South West hub'),
  ('uk_location_include', 'leeds', FALSE, 'uk_city', TRUE, 'Yorkshire hub'),
  ('uk_location_include', 'glasgow', FALSE, 'uk_city', TRUE, 'Scotland West'),
  ('uk_location_include', 'cardiff', FALSE, 'uk_city', TRUE, 'Wales hub'),
  ('uk_location_include', 'belfast', FALSE, 'uk_city', TRUE, 'Northern Ireland hub'),
  ('uk_location_include', 'united kingdom', FALSE, 'uk_country', TRUE, 'UK-wide / remote UK'),
  -- Non-UK excludes
  ('uk_location_exclude', 'united states', FALSE, 'non_uk', TRUE, 'Reject US roles'),
  ('uk_location_exclude', 'new york', FALSE, 'non_uk', TRUE, 'Reject US city'),
  ('uk_location_exclude', 'dublin', FALSE, 'non_uk', TRUE, 'Reject Republic of Ireland'),
  ('uk_location_exclude', 'canada', FALSE, 'non_uk', TRUE, 'Reject Canada roles'),
  ('uk_location_exclude', 'australia', FALSE, 'non_uk', TRUE, 'Reject Australia roles')
ON CONFLICT (rule_type, pattern) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 4. Interview Questions Bank (UK PM & STAR Outlines)
-- ------------------------------------------------------------------------------
INSERT INTO public.interview_questions (
  slug, question, category, methodology, seniority, competency,
  sample_star_outline, key_signals, is_active
) VALUES
  (
    'recover-amber-red-programme',
    'Tell me about a time a UK programme or project slipped to Red/Amber status. How did you recover delivery and manage executive stakeholders?',
    'Governance & Recovery',
    'PRINCE2',
    'Senior',
    'Risk & Escalation Management',
    '{"situation":"Core banking migration slipped 4 weeks due to third-party API readiness gaps.","task":"Re-baseline critical path before FCA regulatory milestone without breaching £1.2M contingency.","action":"Ran a 48-hour dependency triage, split release into two drops, presented costed options to Steering Committee.","result":"Regulatory scope delivered on deadline; secondary enhancements landed 3 weeks later under budget by £85k."}'::jsonb,
    ARRAY['Critical path re-baselining', 'Exception reporting', 'Options-led escalation', 'Quantified budget impact'],
    TRUE
  ),
  (
    'gds-service-assessment-delivery',
    'How do you balance Agile sprint velocity with UK Public Sector / GDS governance gates and Discovery-to-Beta transitions?',
    'Agile Delivery',
    'Agile',
    'Mid-Senior',
    'Delivery Governance',
    '{"situation":"NHS Digital portal transitioning from Alpha to Private Beta with multidisciplinary civil service & supplier squad.","task":"Pass GDS Service Standard assessment while sustaining two-week release cadence.","action":"Embedded user research artefacts into Definition of Done, maintained lightweight RAID log mapped to service points.","result":"Passed Beta assessment first time with zero blockers; cut onboarding journey drop-off by 28%."}'::jsonb,
    ARRAY['GDS Service Standard', 'Definition of Done', 'Lightweight RAID', 'Multidisciplinary leadership'],
    TRUE
  ),
  (
    'benefits-realisation-conflict',
    'Describe a situation where senior stakeholders disagreed on scope priorities or business case benefits. How did you broker alignment?',
    'Stakeholder Management',
    'MSP',
    'Lead',
    'Benefits Realisation',
    '{"situation":"Operations and Commercial Directors pushed conflicting scope into a £3.4M ERP rollout.","task":"Protect go-live window and align roadmap against measurable NPV targets.","action":"Facilitated MoSCoW workshop scored strictly against business case KPIs and cost-of-delay.","result":"Deferred 19 non-critical requests to Phase 2; Phase 1 achieved £1.1M annualised run-rate savings."}'::jsonb,
    ARRAY['MoSCoW / cost-of-delay', 'Business case discipline', 'Executive alignment', 'Measurable benefits'],
    TRUE
  ),
  (
    'ir35-vendor-commercial-control',
    'How do you manage third-party suppliers, fixed-price Statements of Work, and change control to prevent commercial creep?',
    'Commercial & Procurement',
    'APM',
    'Senior',
    'Commercial Acumen',
    '{"situation":"Systems integrator submitted £240k in variation requests halfway through an infrastructure upgrade.","task":"Verify contractual baseline and enforce formal Change Control Board discipline.","action":"Audited original SoW acceptance criteria, rejected out-of-scope items already covered, negotiated capped T&M bundle.","result":"Avoided £165k unbudgeted spend and established weekly burn-rate vs milestone tracking."}'::jsonb,
    ARRAY['Statement of Work audit', 'Change Control Board', 'Milestone-linked payments', 'Budget variance control'],
    TRUE
  ),
  (
    'pmo-cadence-executive-reporting',
    'How would you design or improve a PMO reporting cadence so board packs drive decisions rather than status theatre?',
    'PMO & Reporting',
    'Hybrid',
    'Mid-Senior',
    'Portfolio Visibility',
    '{"situation":"Portfolio board spent 90 minutes reading 40-slide RAG decks with no clear decisions.","task":"Standardise portfolio reporting across 14 workstreams within 30 days.","action":"Introduced 1-page exception-based highlight reports, objective RAG thresholds, and a forward-looking 30/60/90 decision log.","result":"Board meeting duration halved while overdue milestone resolution speed improved by 35%."}'::jsonb,
    ARRAY['Objective RAG criteria', 'Exception-based reporting', 'Decision log', 'Executive clarity'],
    TRUE
  )
ON CONFLICT (slug) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 5. Email Templates
-- ------------------------------------------------------------------------------
INSERT INTO public.email_templates (
  template_key, subject, html_body, text_body, variables, is_active
) VALUES
  (
    'welcome',
    'Welcome to PMJobsUK — your UK Project Management career hub',
    '<h1>Welcome, {{full_name}}</h1><p>Your PMJobsUK account is ready. Complete your profile to unlock tailored UK permanent and contract PM alerts.</p><p><a href="{{site_url}}/dashboard">Open your dashboard</a></p>',
    'Welcome, {{full_name}}. Your PMJobsUK account is ready. Visit {{site_url}}/dashboard',
    ARRAY['full_name', 'site_url'],
    TRUE
  ),
  (
    'verify',
    'Verify your PMJobsUK email address',
    '<p>Please confirm your email address by visiting <a href="{{verify_url}}">{{verify_url}}</a>.</p>',
    'Verify your email address: {{verify_url}}',
    ARRAY['verify_url'],
    TRUE
  ),
  (
    'reset_password',
    'Reset your PMJobsUK password',
    '<p>Use this link to reset your PMJobsUK password: <a href="{{reset_url}}">{{reset_url}}</a>.</p>',
    'Reset your password: {{reset_url}}',
    ARRAY['reset_url'],
    TRUE
  ),
  (
    'alert_digest',
    '{{match_count}} new UK Project Management roles matching "{{alert_name}}"',
    '<h2>{{alert_name}}</h2><div>{{jobs_html}}</div><p><a href="{{unsubscribe_url}}">Unsubscribe from this alert</a></p>',
    '{{alert_name}} — {{match_count}} new roles. Unsubscribe: {{unsubscribe_url}}',
    ARRAY['alert_name', 'match_count', 'jobs_html', 'unsubscribe_url'],
    TRUE
  ),
  (
    'cert_reminder',
    'Certification renewal reminder: {{cert_name}} expires on {{expires_at}}',
    '<p>Hi {{full_name}}, your <strong>{{cert_name}}</strong> credential is due for renewal on {{expires_at}}.</p>',
    'Hi {{full_name}}, your {{cert_name}} expires on {{expires_at}}.',
    ARRAY['full_name', 'cert_name', 'expires_at'],
    TRUE
  )
ON CONFLICT (template_key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 6. Plug-and-Play Job Sources (All disabled by default until keys added in /admin)
-- ------------------------------------------------------------------------------
INSERT INTO public.job_sources (
  slug, name, adapter_type, is_enabled, status, schedule, rate_limit_rpm, attribution_url
) VALUES
  ('reed-uk', 'Reed.co.uk', 'reed', FALSE, 'disabled', '3-hourly', 30, 'https://www.reed.co.uk'),
  ('adzuna-gb', 'Adzuna UK', 'adzuna', FALSE, 'disabled', '3-hourly', 25, 'https://www.adzuna.co.uk'),
  ('careerjet-uk', 'Careerjet UK', 'careerjet', FALSE, 'disabled', 'daily', 20, 'https://www.careerjet.co.uk'),
  ('jooble-uk', 'Jooble UK', 'jooble', FALSE, 'disabled', 'daily', 20, 'https://uk.jooble.org'),
  ('whatjobs-uk', 'WhatJobs UK', 'whatjobs', FALSE, 'disabled', 'daily', 20, 'https://www.whatjobs.com'),
  ('remotive-uk', 'Remotive (UK Eligible)', 'remotive', FALSE, 'disabled', 'daily', 15, 'https://remotive.com'),
  ('remoteok-uk', 'RemoteOK (UK Eligible)', 'remoteok', FALSE, 'disabled', 'daily', 15, 'https://remoteok.com'),
  ('joblookup-uk', 'Joblookup UK', 'joblookup', FALSE, 'disabled', 'daily', 20, 'https://www.joblookup.com')
ON CONFLICT (slug) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 7. Default Non-Secret Site Settings (required by public-config Edge Function)
-- ------------------------------------------------------------------------------
INSERT INTO public.settings (key, value, is_secret, description) VALUES
  ('site_name', '"PMJobsUK"'::jsonb, FALSE, 'Public brand name'),
  ('registration_enabled', 'true'::jsonb, FALSE, 'Allow new user registrations'),
  ('maintenance_mode', 'false'::jsonb, FALSE, 'Show maintenance notice to visitors'),
  ('job_expiry_days', '30'::jsonb, FALSE, 'Auto-expire fetched jobs after N days'),
  ('job_purge_days', '45'::jsonb, FALSE, 'Purge expired jobs older than N days'),
  ('cv_retention_days', '30'::jsonb, FALSE, 'Auto-delete uploaded CV files after N days'),
  ('daily_alert_email_limit', '250'::jsonb, FALSE, 'Daily outbound SMTP alert email cap'),
  ('ai_monthly_cap_per_user', '15'::jsonb, FALSE, 'Monthly AI tool runs per user')
ON CONFLICT (key) DO NOTHING;
