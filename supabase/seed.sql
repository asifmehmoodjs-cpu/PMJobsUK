-- ==============================================================================
-- PMJobsUK Idempotent Seed Data
-- Paste directly into the Supabase SQL Editor.
-- Safe to re-run: all inserts use ON CONFLICT DO NOTHING.
-- Does NOT alter tables, RLS policies, or GRANTs.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Certifications (25 UK Project, Programme & Portfolio Management credentials)
-- ------------------------------------------------------------------------------
INSERT INTO public.certifications (
  slug, name, provider, category, level, description,
  typical_cost_gbp, renewal_years, recommended_next_slug, is_active
) VALUES
  (
    'prince2-foundation',
    'PRINCE2 Foundation (7th Edition)',
    'PeopleCert / AXELOS',
    'Structured Methodology',
    'Foundation',
    'Widely recognised UK foundation credential covering PRINCE2 principles, practices, and lifecycle processes.',
    450, 3, 'prince2-practitioner', TRUE
  ),
  (
    'prince2-practitioner',
    'PRINCE2 Practitioner (7th Edition)',
    'PeopleCert / AXELOS',
    'Structured Methodology',
    'Practitioner',
    'Core UK practitioner standard frequently required across central government, NHS, banking, and civil engineering.',
    680, 3, 'msp-practitioner', TRUE
  ),
  (
    'prince2-agile-foundation',
    'PRINCE2 Agile Foundation',
    'PeopleCert / AXELOS',
    'Hybrid Agile',
    'Foundation',
    'Introduces how to blend PRINCE2 governance controls with Agile delivery frameworks such as Scrum and Kanban.',
    460, 3, 'prince2-agile-practitioner', TRUE
  ),
  (
    'prince2-agile-practitioner',
    'PRINCE2 Agile Practitioner',
    'PeopleCert / AXELOS',
    'Hybrid Agile',
    'Practitioner',
    'Demonstrates practical tailoring of PRINCE2 tolerances, boards, and reporting within Agile UK enterprise programmes.',
    690, 3, 'msp-practitioner', TRUE
  ),
  (
    'apm-pfq',
    'APM Project Fundamentals Qualification (PFQ)',
    'Association for Project Management',
    'Chartered Body',
    'Foundation',
    'UK Chartered body entry qualification aligned to the APM Body of Knowledge.',
    320, NULL, 'apm-pmq', TRUE
  ),
  (
    'apm-pmq',
    'APM Project Management Qualification (PMQ)',
    'Association for Project Management',
    'Chartered Body',
    'Practitioner',
    'Leading UK broad-spectrum qualification for mid-to-senior Project Managers covering risk, procurement, and business cases.',
    750, NULL, 'apm-chpp', TRUE
  ),
  (
    'apm-rpp',
    'APM Registered Project Professional (RPP)',
    'Association for Project Management',
    'Chartered Body',
    'Senior',
    'Legacy professional register precursor to ChPP demonstrating complex project leadership across UK industry.',
    500, 1, 'apm-chpp', TRUE
  ),
  (
    'apm-chpp',
    'Chartered Project Professional (ChPP)',
    'Association for Project Management',
    'Chartered Status',
    'Chartered',
    'UK Royal Charter benchmark recognising proven technical delivery competence, governance judgement, and professional ethics.',
    520, 1, 'msp-practitioner', TRUE
  ),
  (
    'capm',
    'Certified Associate in Project Management (CAPM)',
    'PMI',
    'Global Standard',
    'Foundation',
    'Entry-level PMI certification suited to UK Project Coordinators and Junior PMO Analysts.',
    240, 3, 'pmp', TRUE
  ),
  (
    'pmp',
    'Project Management Professional (PMP)',
    'PMI',
    'Global Standard',
    'Practitioner',
    'Globally portable project leadership certification valued by UK financial services, pharma, and multinational consultancies.',
    450, 3, 'pgmp', TRUE
  ),
  (
    'pgmp',
    'Program Management Professional (PgMP)',
    'PMI',
    'Programme Management',
    'Executive',
    'Senior PMI credential validating multi-project strategic alignment, benefits delivery, and executive stakeholder governance.',
    780, 3, 'mop-practitioner', TRUE
  ),
  (
    'msp-foundation',
    'Managing Successful Programmes (MSP) Foundation',
    'PeopleCert / AXELOS',
    'Programme Management',
    'Foundation',
    'Foundation in UK transformational programme governance, Blueprint design, and benefits realisation.',
    480, 3, 'msp-practitioner', TRUE
  ),
  (
    'msp-practitioner',
    'Managing Successful Programmes (MSP) Practitioner',
    'PeopleCert / AXELOS',
    'Programme Management',
    'Practitioner',
    'Definitive UK public and private sector credential for Programme Managers leading complex business change.',
    790, 3, 'mop-practitioner', TRUE
  ),
  (
    'mop-practitioner',
    'Management of Portfolios (MoP) Practitioner',
    'PeopleCert / AXELOS',
    'Portfolio Management',
    'Practitioner',
    'UK Cabinet Office-originated standard for prioritising, balancing, and governing enterprise change portfolios.',
    760, 3, 'p3o-practitioner', TRUE
  ),
  (
    'mor-practitioner',
    'Management of Risk (M_o_R) Practitioner',
    'PeopleCert / AXELOS',
    'Risk & Governance',
    'Practitioner',
    'UK framework for strategic, programme, project, and operational risk governance.',
    720, 3, 'msp-practitioner', TRUE
  ),
  (
    'p3o-practitioner',
    'Portfolio, Programme and Project Offices (P3O) Practitioner',
    'PeopleCert / AXELOS',
    'PMO & Governance',
    'Practitioner',
    'Essential UK certification for PMO Managers and PMO Leads designing enterprise delivery support functions.',
    740, 3, 'mop-practitioner', TRUE
  ),
  (
    'agilepm-foundation',
    'AgilePM Foundation',
    'APMG / Agile Business Consortium',
    'Agile',
    'Foundation',
    'DSDM-based Agile project delivery method widely used in UK government and regulated corporates.',
    390, 5, 'agilepm-practitioner', TRUE
  ),
  (
    'agilepm-practitioner',
    'AgilePM Practitioner',
    'APMG / Agile Business Consortium',
    'Agile',
    'Practitioner',
    'Applies MoSCoW prioritisation, timeboxing, and Agile governance controls for UK Delivery Managers.',
    540, 5, 'psm-1', TRUE
  ),
  (
    'psm-1',
    'Professional Scrum Master I (PSM I)',
    'Scrum.org',
    'Agile',
    'Practitioner',
    'Respected assessment-based Scrum Master credential preferred across UK digital product and software engineering teams.',
    160, NULL, 'psm-2', TRUE
  ),
  (
    'psm-2',
    'Professional Scrum Master II (PSM II)',
    'Scrum.org',
    'Agile',
    'Senior',
    'Advanced Scrum facilitation, impediment removal, and organisational Agile coaching.',
    210, NULL, 'safe-agilist', TRUE
  ),
  (
    'csm',
    'Certified ScrumMaster (CSM)',
    'Scrum Alliance',
    'Agile',
    'Practitioner',
    'Instructor-led Scrum certification commonly requested by UK fintech, media, and SaaS employers.',
    495, 2, 'psm-2', TRUE
  ),
  (
    'safe-agilist',
    'Leading SAFe (SAFe Agilist)',
    'Scaled Agile',
    'Scaled Agile',
    'Practitioner',
    'Enterprise multi-team Agile release train coordination used in UK retail banks, telecoms, and insurers.',
    650, 1, 'msp-practitioner', TRUE
  ),
  (
    'itil-4-foundation',
    'ITIL 4 Foundation',
    'PeopleCert / AXELOS',
    'IT Service Management',
    'Foundation',
    'Valuable companion credential for UK IT Project Managers overseeing service transition and live operations handover.',
    420, 3, 'prince2-practitioner', TRUE
  ),
  (
    'lean-six-sigma-green-belt',
    'Lean Six Sigma Green Belt',
    'IASSC / BCS / ASQ',
    'Process Improvement',
    'Practitioner',
    'Data-driven DMAIC process improvement credential valued in UK manufacturing, logistics, and operational transformation.',
    620, NULL, 'lean-six-sigma-black-belt', TRUE
  ),
  (
    'lean-six-sigma-black-belt',
    'Lean Six Sigma Black Belt',
    'IASSC / BCS / ASQ',
    'Process Improvement',
    'Lead',
    'Senior operational excellence and statistical quality leadership across UK enterprise change programmes.',
    1450, NULL, 'msp-practitioner', TRUE
  )
ON CONFLICT (slug) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. Indicative UK Salary & Day-Rate Sample Data (GBP)
-- Note: Indicative sample benchmarks for initial calibration; admins can import
-- updated datasets via /admin.
-- ------------------------------------------------------------------------------
INSERT INTO public.salary_data (
  role_title, seniority, region, sector, employment_type,
  percentile_25, median, percentile_75, day_rate_min, day_rate_max, sample_size, currency
) VALUES
  -- London
  ('Project Coordinator', 'Junior', 'London', 'IT/Digital', 'perm', 34000, 39000, 44500, NULL, NULL, 52, 'GBP'),
  ('Project Manager', 'Mid', 'London', 'Financial Services', 'perm', 60000, 70000, 82000, NULL, NULL, 128, 'GBP'),
  ('Senior Project Manager', 'Senior', 'London', 'Financial Services', 'contract', 132000, 150000, 170000, 575, 750, 94, 'GBP'),
  ('Programme Manager', 'Lead', 'London', 'IT/Digital', 'perm', 90000, 108000, 128000, NULL, NULL, 47, 'GBP'),
  ('Programme Director', 'Head/Director', 'London', 'Financial Services', 'perm', 120000, 142000, 170000, NULL, NULL, 29, 'GBP'),
  -- South East
  ('Project Manager', 'Mid', 'South East', 'Pharma/Life Sciences', 'perm', 52000, 60000, 69000, NULL, NULL, 41, 'GBP'),
  ('Senior Project Manager', 'Senior', 'South East', 'Infrastructure', 'contract', 115000, 130000, 148000, 500, 650, 38, 'GBP'),
  ('PMO Lead', 'Lead', 'South East', 'IT/Digital', 'perm', 65000, 76000, 88000, NULL, NULL, 33, 'GBP'),
  -- North West
  ('PMO Analyst', 'Junior', 'North West', 'IT/Digital', 'perm', 30000, 35500, 41000, NULL, NULL, 49, 'GBP'),
  ('Project Manager', 'Mid', 'North West', 'IT/Digital', 'perm', 46000, 54000, 62000, NULL, NULL, 82, 'GBP'),
  ('Delivery Manager', 'Senior', 'North West', 'Public Sector', 'contract', 105000, 120000, 135000, 475, 575, 44, 'GBP'),
  -- Yorkshire
  ('Project Manager', 'Mid', 'Yorkshire', 'Public Sector', 'perm', 44000, 51000, 58000, NULL, NULL, 55, 'GBP'),
  ('Scrum Master', 'Mid', 'Yorkshire', 'IT/Digital', 'perm', 47000, 55000, 63000, NULL, NULL, 40, 'GBP'),
  ('Programme Manager', 'Lead', 'Yorkshire', 'Infrastructure', 'contract', 118000, 134000, 152000, 525, 650, 27, 'GBP'),
  -- Scotland
  ('Project Manager', 'Mid', 'Scotland', 'Financial Services', 'perm', 48000, 56000, 65000, NULL, NULL, 61, 'GBP'),
  ('Senior Project Manager', 'Senior', 'Scotland', 'Energy', 'perm', 64000, 74000, 86000, NULL, NULL, 46, 'GBP'),
  ('Programme Manager', 'Lead', 'Scotland', 'Energy', 'contract', 125000, 145000, 165000, 550, 725, 31, 'GBP'),
  -- West Midlands
  ('Project Manager', 'Mid', 'West Midlands', 'Construction', 'perm', 46000, 54000, 63000, NULL, NULL, 58, 'GBP'),
  ('Senior Project Manager', 'Senior', 'West Midlands', 'Infrastructure', 'perm', 60000, 69000, 79000, NULL, NULL, 43, 'GBP'),
  ('PMO Manager', 'Lead', 'West Midlands', 'Construction', 'contract', 102000, 118000, 132000, 450, 575, 25, 'GBP'),
  -- Wales
  ('Project Coordinator', 'Junior', 'Wales', 'Public Sector', 'perm', 29000, 33500, 38500, NULL, NULL, 30, 'GBP'),
  ('Project Manager', 'Mid', 'Wales', 'Infrastructure', 'perm', 43000, 50000, 58000, NULL, NULL, 34, 'GBP'),
  ('Delivery Manager', 'Senior', 'Wales', 'Public Sector', 'contract', 98000, 112000, 126000, 440, 540, 22, 'GBP'),
  -- UK Wide (Remote / National)
  ('Delivery Manager', 'Mid', 'UK Wide', 'IT/Digital', 'perm', 53000, 62000, 71000, NULL, NULL, 77, 'GBP'),
  ('Senior Project Manager', 'Senior', 'UK Wide', 'Pharma/Life Sciences', 'contract', 126000, 144000, 162000, 550, 700, 39, 'GBP'),
  ('Head of Programme Delivery', 'Head/Director', 'UK Wide', 'IT/Digital', 'perm', 105000, 122000, 142000, NULL, NULL, 24, 'GBP')
ON CONFLICT (role_title, seniority, region, sector, employment_type) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 3. Keyword & UK-Only Location Filtering Rules
-- ------------------------------------------------------------------------------
INSERT INTO public.keyword_rules (rule_type, pattern, is_regex, category, is_active, notes) VALUES
  -- PM Role Whitelist
  ('whitelist', 'project manager', FALSE, 'role', TRUE, 'Core Project Manager title'),
  ('whitelist', 'programme manager', FALSE, 'role', TRUE, 'UK Programme Manager title'),
  ('whitelist', 'program manager', FALSE, 'role', TRUE, 'US spelling sometimes used by UK tech firms'),
  ('whitelist', 'pmo analyst', FALSE, 'role', TRUE, 'PMO Analyst roles'),
  ('whitelist', 'pmo officer', FALSE, 'role', TRUE, 'PMO Officer roles'),
  ('whitelist', 'pmo lead', FALSE, 'role', TRUE, 'PMO Lead roles'),
  ('whitelist', 'pmo manager', FALSE, 'role', TRUE, 'PMO Manager roles'),
  ('whitelist', 'delivery manager', FALSE, 'role', TRUE, 'GDS & Agile Delivery Manager roles'),
  ('whitelist', 'scrum master', FALSE, 'role', TRUE, 'Scrum Master roles'),
  ('whitelist', 'project coordinator', FALSE, 'role', TRUE, 'Project Coordinator roles'),
  ('whitelist', 'project support officer', FALSE, 'role', TRUE, 'PSO / Junior PMO roles'),
  ('whitelist', 'project director', FALSE, 'role', TRUE, 'Senior delivery leadership'),
  ('whitelist', 'programme director', FALSE, 'role', TRUE, 'Executive programme leadership'),
  ('whitelist', 'portfolio manager', FALSE, 'role', TRUE, 'Enterprise portfolio governance'),
  ('whitelist', 'agile coach', FALSE, 'role', TRUE, 'Agile delivery coaching'),
  ('whitelist', 'release train engineer', FALSE, 'role', TRUE, 'SAFe delivery lead'),
  ('whitelist', 'implementation manager', FALSE, 'role', TRUE, 'SaaS / client delivery PM'),
  -- Blacklist (Irrelevant or non-PM noise)
  ('blacklist', 'project manager assistant trainee', FALSE, 'noise', TRUE, 'Spam/unqualified trainee ad noise'),
  ('blacklist', 'delivery driver', FALSE, 'noise', TRUE, 'Logistics driver false positive on delivery'),
  ('blacklist', 'multi drop driver', FALSE, 'noise', TRUE, 'Courier false positive'),
  ('blacklist', 'sales executive', FALSE, 'noise', TRUE, 'Sales role noise'),
  ('blacklist', 'account executive', FALSE, 'noise', TRUE, 'Sales role noise'),
  ('blacklist', 'business development manager', FALSE, 'noise', TRUE, 'Commercial sales noise'),
  ('blacklist', 'estate agent', FALSE, 'noise', TRUE, 'Property sales noise'),
  ('blacklist', 'recruitment consultant', FALSE, 'noise', TRUE, 'Agency recruiter ad noise'),
  ('blacklist', 'warehouse operative', FALSE, 'noise', TRUE, 'Warehouse operations noise'),
  ('blacklist', 'barista', FALSE, 'noise', TRUE, 'Hospitality noise'),
  ('blacklist', 'cleaner', FALSE, 'noise', TRUE, 'Facilities noise'),
  ('blacklist', 'kitchen manager', FALSE, 'noise', TRUE, 'Hospitality noise'),
  ('blacklist', 'store manager', FALSE, 'noise', TRUE, 'Retail store management noise'),
  -- UK Location Includes
  ('uk_location_include', 'united kingdom', FALSE, 'uk_country', TRUE, 'United Kingdom'),
  ('uk_location_include', 'england', FALSE, 'uk_nation', TRUE, 'England'),
  ('uk_location_include', 'scotland', FALSE, 'uk_nation', TRUE, 'Scotland'),
  ('uk_location_include', 'wales', FALSE, 'uk_nation', TRUE, 'Wales'),
  ('uk_location_include', 'northern ireland', FALSE, 'uk_nation', TRUE, 'Northern Ireland'),
  ('uk_location_include', 'great britain', FALSE, 'uk_country', TRUE, 'Great Britain'),
  ('uk_location_include', 'london', FALSE, 'uk_city', TRUE, 'London'),
  ('uk_location_include', 'manchester', FALSE, 'uk_city', TRUE, 'Manchester'),
  ('uk_location_include', 'birmingham', FALSE, 'uk_city', TRUE, 'Birmingham'),
  ('uk_location_include', 'leeds', FALSE, 'uk_city', TRUE, 'Leeds'),
  ('uk_location_include', 'glasgow', FALSE, 'uk_city', TRUE, 'Glasgow'),
  ('uk_location_include', 'edinburgh', FALSE, 'uk_city', TRUE, 'Edinburgh'),
  ('uk_location_include', 'bristol', FALSE, 'uk_city', TRUE, 'Bristol'),
  ('uk_location_include', 'liverpool', FALSE, 'uk_city', TRUE, 'Liverpool'),
  ('uk_location_include', 'sheffield', FALSE, 'uk_city', TRUE, 'Sheffield'),
  ('uk_location_include', 'newcastle', FALSE, 'uk_city', TRUE, 'Newcastle upon Tyne'),
  ('uk_location_include', 'cardiff', FALSE, 'uk_city', TRUE, 'Cardiff'),
  ('uk_location_include', 'belfast', FALSE, 'uk_city', TRUE, 'Belfast'),
  ('uk_location_include', 'nottingham', FALSE, 'uk_city', TRUE, 'Nottingham'),
  ('uk_location_include', 'cambridge', FALSE, 'uk_city', TRUE, 'Cambridge'),
  ('uk_location_include', 'oxford', FALSE, 'uk_city', TRUE, 'Oxford'),
  ('uk_location_include', 'reading', FALSE, 'uk_city', TRUE, 'Reading'),
  ('uk_location_include', 'milton keynes', FALSE, 'uk_city', TRUE, 'Milton Keynes'),
  ('uk_location_include', 'brighton', FALSE, 'uk_city', TRUE, 'Brighton'),
  ('uk_location_include', 'southampton', FALSE, 'uk_city', TRUE, 'Southampton'),
  ('uk_location_include', 'aberdeen', FALSE, 'uk_city', TRUE, 'Aberdeen'),
  -- Non-UK Location Excludes
  ('uk_location_exclude', 'usa', FALSE, 'non_uk', TRUE, 'United States'),
  ('uk_location_exclude', 'united states', FALSE, 'non_uk', TRUE, 'United States'),
  ('uk_location_exclude', 'new york', FALSE, 'non_uk', TRUE, 'US city'),
  ('uk_location_exclude', 'california', FALSE, 'non_uk', TRUE, 'US state'),
  ('uk_location_exclude', 'texas', FALSE, 'non_uk', TRUE, 'US state'),
  ('uk_location_exclude', 'canada', FALSE, 'non_uk', TRUE, 'Canada'),
  ('uk_location_exclude', 'toronto', FALSE, 'non_uk', TRUE, 'Canadian city'),
  ('uk_location_exclude', 'australia', FALSE, 'non_uk', TRUE, 'Australia'),
  ('uk_location_exclude', 'sydney', FALSE, 'non_uk', TRUE, 'Australian city'),
  ('uk_location_exclude', 'melbourne', FALSE, 'non_uk', TRUE, 'Australian city'),
  ('uk_location_exclude', 'india', FALSE, 'non_uk', TRUE, 'India'),
  ('uk_location_exclude', 'bangalore', FALSE, 'non_uk', TRUE, 'Indian city'),
  ('uk_location_exclude', 'dubai', FALSE, 'non_uk', TRUE, 'UAE'),
  ('uk_location_exclude', 'uae', FALSE, 'non_uk', TRUE, 'United Arab Emirates'),
  ('uk_location_exclude', 'singapore', FALSE, 'non_uk', TRUE, 'Singapore'),
  ('uk_location_exclude', 'germany', FALSE, 'non_uk', TRUE, 'Germany'),
  ('uk_location_exclude', 'france', FALSE, 'non_uk', TRUE, 'France'),
  ('uk_location_exclude', 'ireland', FALSE, 'non_uk', TRUE, 'Republic of Ireland (except Northern Ireland)'),
  ('uk_location_exclude', 'dublin', FALSE, 'non_uk', TRUE, 'Dublin')
ON CONFLICT (rule_type, pattern) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 4. Interview Questions Bank (42 UK Project Management Questions + STAR hints)
-- ------------------------------------------------------------------------------
INSERT INTO public.interview_questions (
  slug, question, category, methodology, seniority, competency,
  sample_star_outline, key_signals, is_active
) VALUES
  -- Stakeholder Management (6)
  (
    'stakeholder-resistant-director',
    'Describe a time a senior stakeholder actively resisted a project change. How did you win their alignment?',
    'Stakeholder Management', 'PRINCE2', 'Senior', 'Executive Influence',
    '{"situation":"Regional director refused to adopt new ERP reporting workflow ahead of quarter-end.","task":"Secure sign-off before UAT freeze without escalating prematurely.","action":"Held 1-to-1 discovery session, surfaced concern about manual reconciliation time, co-designed automated export report.","result":"Director championed pilot across 4 sites and cut monthly close effort by 18 hours."}'::jsonb,
    ARRAY['Active listening', 'Root-cause empathy', 'Co-created mitigation', 'Measurable adoption'], TRUE
  ),
  (
    'stakeholder-competing-priorities',
    'How have you managed conflicting scope demands from two senior sponsors sharing one finite delivery budget?',
    'Stakeholder Management', 'MSP', 'Lead', 'Prioritisation & Negotiation',
    '{"situation":"Commercial and Compliance heads demanded mutually exclusive features in Q3 release.","task":"Protect regulatory deadline while retaining commercial value.","action":"Facilitated weighted MoSCoW scoring tied to business case ROI and FCA dates.","result":"Delivered compliance drop on schedule; commercial features landed 4 weeks later in Phase 2."}'::jsonb,
    ARRAY['Objective scoring criteria', 'Business case grounding', 'Transparent trade-offs', 'Written agreement'], TRUE
  ),
  (
    'stakeholder-communication-plan',
    'Tell me how you tailored your communication approach for technical engineers versus a steering committee.',
    'Stakeholder Management', 'Hybrid', 'Mid', 'Communication Strategy',
    '{"situation":"Cloud migration team faced disconnect between daily blockers and monthly board expectations.","task":"Establish clarity across both audiences without creating reporting overhead.","action":"Created 1-page RAG exception summary for Steering Board and daily Jira/Slack blocker triage for squads.","result":"Steering approvals shortened by 50% and engineering interruptions fell sharply."}'::jsonb,
    ARRAY['Audience segmentation', 'Exception-based reporting', 'Minimal overhead', 'Clear escalation paths'], TRUE
  ),
  (
    'stakeholder-external-regulator',
    'Give an example of managing external regulatory or public-sector stakeholders with strict compliance gates.',
    'Stakeholder Management', 'PRINCE2', 'Senior', 'Regulatory Engagement',
    '{"situation":"Payments upgrade required formal operational readiness sign-off from UK clearing scheme.","task":"Pass external assurance gate on first submission.","action":"Mapped evidence artefacts 12 weeks ahead, ran mock readiness audit, tracked actions weekly.","result":"Passed scheme assurance first time with zero conditions."}'::jsonb,
    ARRAY['Early gate mapping', 'Pre-audit rehearsal', 'Traceable evidence', 'Zero surprises'], TRUE
  ),
  (
    'stakeholder-late-joiner-sponsor',
    'What did you do when a key executive sponsor changed mid-project and questioned the original business case?',
    'Stakeholder Management', 'APM', 'Senior', 'Sponsorship Continuity',
    '{"situation":"New COO arrived mid-programme and challenged £2.1M automation scope.","task":"Re-validate strategic fit and maintain team momentum during transition.","action":"Prepared concise benefits-to-date brief, presented sunk vs remaining cost options, agreed 2-week validation checkpoint.","result":"Sponsor endorsed revised scope and unlocked £180k for change enablement."}'::jsonb,
    ARRAY['Rapid onboarding brief', 'Sunk-cost clarity', 'Options presentation', 'Decisive re-baselining'], TRUE
  ),
  (
    'stakeholder-client-expectations',
    'Tell me about a time you had to deliver unwelcome schedule or cost news to a client or SRO.',
    'Stakeholder Management', 'Hybrid', 'Mid-Senior', 'Transparency & Trust',
    '{"situation":"Groundworks contamination delayed rail depot handover by 5 weeks.","task":"Inform client early while preserving commercial trust.","action":"Presented verified survey evidence, revised critical path, and three costed acceleration options within 48 hours.","result":"Client selected weekend shift option, recovering 3 weeks and avoiding liquidated damages."}'::jsonb,
    ARRAY['Early escalation', 'Data-backed honesty', 'Costed recovery options', 'Relationship preserved'], TRUE
  ),

  -- Risk & Issue Management (5)
  (
    'risk-amber-red-recovery',
    'Tell me about a time a UK project or programme slipped to Red/Amber status. How did you recover delivery?',
    'Risk & Issue Management', 'PRINCE2', 'Senior', 'Delivery Recovery',
    '{"situation":"Core banking API integration fell 4 weeks behind critical path.","task":"Recover FCA regulatory milestone without exceeding £1.2M contingency.","action":"Ran 48-hour dependency triage, split release into two drops, presented exception report to Steering Committee.","result":"Regulatory drop went live on date; secondary scope delivered 3 weeks later £85k under budget."}'::jsonb,
    ARRAY['Exception reporting', 'Critical path compression', 'Scope phasing', 'Budget discipline'], TRUE
  ),
  (
    'risk-proactive-mitigation',
    'Describe a high-impact risk you identified early that others overlooked. What action prevented it becoming an issue?',
    'Risk & Issue Management', 'APM', 'Mid', 'Foresight & RAID Control',
    '{"situation":"Hospital EPR rollout assumed legacy ward Wi-Fi could support mobile carts.","task":"Verify infrastructure assumptions before clinical go-live.","action":"Commissioned early RF site survey across 12 wards during Discovery.","result":"Uncovered 19 dead zones 4 months early and completed cabling before training began."}'::jsonb,
    ARRAY['Assumption testing', 'Early technical validation', 'Quantified impact', 'Pre-emptive mitigation'], TRUE
  ),
  (
    'risk-third-party-failure',
    'Tell me about a critical third-party supplier failing to hit a contracted milestone. How did you respond?',
    'Risk & Issue Management', 'PRINCE2', 'Senior', 'Supplier Risk Control',
    '{"situation":"Data migration vendor missed two consecutive test-load milestones.","task":"Protect overall programme go-live window.","action":"Invoked contractual step-in review, paired internal DBA specialists with vendor team, moved to daily burn-down checks.","result":"Stabilised data quality in 14 days and hit UAT entry date."}'::jsonb,
    ARRAY['Contractual awareness', 'Joint remediation', 'Daily checkpoints', 'Root-cause verification'], TRUE
  ),
  (
    'risk-single-point-of-failure',
    'How have you managed a people or specialist-skill bottleneck threatening your project timeline?',
    'Risk & Issue Management', 'Agile', 'Mid', 'Resource Resilience',
    '{"situation":"Only one DevOps engineer held knowledge of legacy NHS Spine certificates.","task":"Eliminate key-person dependency before summer leave window.","action":"Scheduled pair-shadowing sprints and documented runbooks as formal sprint Definition of Done items.","result":"Two additional engineers became certified; zero deployment delays occurred."}'::jsonb,
    ARRAY['Cross-skilling', 'Documentation in DoD', 'Proactive succession', 'Zero downtime'], TRUE
  ),
  (
    'risk-quantitative-contingency',
    'How do you size, govern, and draw down risk contingency on complex capital or IT projects?',
    'Risk & Issue Management', 'APM', 'Lead', 'Quantitative Risk Analysis',
    '{"situation":"£18M substation programme lacked structured linkage between risk register and contingency reserve.","task":"Introduce auditable contingency drawdown governance.","action":"Built Expected Monetary Value (EMV) register, separated risk reserve from tolerance, required CCB approval per drawdown.","result":"Reduced unapproved variance by 40% and returned £410k unused contingency at closure."}'::jsonb,
    ARRAY['EMV / Monte Carlo', 'Ring-fenced reserve', 'Change control link', 'Audit readiness'], TRUE
  ),

  -- Budget & Commercial Control (5)
  (
    'budget-vendor-variation-creep',
    'How do you manage third-party suppliers, fixed-price Statements of Work, and change requests to stop commercial creep?',
    'Budget & Commercial', 'APM', 'Senior', 'Commercial Control',
    '{"situation":"Systems integrator submitted £240k in variation requests mid-delivery.","task":"Enforce contractual baseline and protect capex budget.","action":"Audited SoW acceptance criteria, rejected in-scope items, negotiated capped T&M bundle for genuine additions.","result":"Avoided £165k unbudgeted spend and introduced weekly burn-rate vs milestone tracking."}'::jsonb,
    ARRAY['SoW baseline audit', 'Change Control Board', 'Milestone-linked billing', 'Cost avoidance'], TRUE
  ),
  (
    'budget-forecasting-variance',
    'Describe a time your project forecast showed an imminent budget overrun. How did you bring spend back under control?',
    'Budget & Commercial', 'PRINCE2', 'Mid-Senior', 'Financial Forecasting',
    '{"situation":"Cloud test environments and contractor overtime pushed Q2 ETC 14% above baseline.","task":"Recover forecast within approved ±10% tolerance.","action":"Automated overnight environment shutdowns, re-balanced onshore/nearshore mix, deferred non-mandatory tooling.","result":"Closed project 3% under approved budget."}'::jsonb,
    ARRAY['Earned value / ETC', 'Levers for cost control', 'Tolerance management', 'Finance partnership'], TRUE
  ),
  (
    'budget-business-case-roi',
    'Tell me about a time you challenged a project business case because the numbers or benefits did not stack up.',
    'Budget & Commercial', 'MSP', 'Lead', 'Investment Appraisal',
    '{"situation":"Proposed £1.5M CRM replacement assumed unrealistic 35% headcount savings.","task":"Ensure Steering Committee made an informed investment decision.","action":"Re-ran sensitivity analysis with Finance partner and benchmarked realistic operational KPIs.","result":"Board pivoted to a £420k targeted integration delivering faster 11-month payback."}'::jsonb,
    ARRAY['NPV / payback rigour', 'Challenging optimism bias', 'Finance collaboration', 'Value-for-money'], TRUE
  ),
  (
    'budget-capex-opex-split',
    'How do you track and report CapEx vs OpEx and contractor burn rates across a multi-workstream UK programme?',
    'Budget & Commercial', 'Hybrid', 'Senior', 'Programme Finance',
    '{"situation":"Mixed permanent and Outside-IR35 contractor teams lacked consistent timesheet coding.","task":"Provide monthly accruals accuracy within 2% for Finance.","action":"Implemented WBS-mapped cost codes, weekly timesheet reconciliation, and rolling 90-day EAC dashboard.","result":"Eliminated quarter-end accrual surprises across £9M annual spend."}'::jsonb,
    ARRAY['CapEx/OpEx compliance', 'Accruals accuracy', 'WBS cost coding', 'Contractor burn visibility'], TRUE
  ),
  (
    'budget-procurement-tender',
    'Describe your role in a competitive UK supplier procurement or RFP evaluation.',
    'Budget & Commercial', 'APM', 'Senior', 'Procurement Governance',
    '{"situation":"Local authority needed a new citizen portal supplier under public procurement rules.","task":"Run transparent scoring across technical, security, and commercial criteria.","action":"Co-authored weighted evaluation matrix, facilitated supplier demos, checked social value and exit clauses.","result":"Awarded contract within 9 weeks with zero procurement challenges."}'::jsonb,
    ARRAY['Weighted scoring', 'Compliance transparency', 'Contractual exit clauses', 'Commercial diligence'], TRUE
  ),

  -- Delivery & Recovery (6)
  (
    'delivery-tight-deadline',
    'Tell me about the tightest deadline you ever had to hit. What trade-offs did you make without sacrificing quality?',
    'Delivery & Recovery', 'Hybrid', 'Mid', 'Schedule Compression',
    '{"situation":"Statutory tax change left 10 weeks to update payroll engine before 6 April UK tax year.","task":"Guarantee accuracy across 45,000 employees on fixed legal date.","action":"Used fast-tracking on parallel test data prep, froze cosmetic UI scope, ran automated regression nightly.","result":"Launched 4 days ahead of 6 April with zero payroll calculation defects."}'::jsonb,
    ARRAY['Critical path focus', 'Quality non-negotiables', 'Parallel workstreams', 'Scope discipline'], TRUE
  ),
  (
    'delivery-scope-creep-prevention',
    'Give an example of how you stopped uncontrolled scope creep on a fast-moving delivery.',
    'Delivery & Recovery', 'PRINCE2', 'Mid', 'Change Control',
    '{"situation":"Marketing stakeholders kept emailing direct feature tweaks to developers mid-sprint.","task":"Restore predictable sprint velocity and traceability.","action":"Established single backlog intake form, weekly triage with Product Owner, and visible impact-on-date sizing.","result":"Sprint completion rate rose from 58% to 91% within three sprints."}'::jsonb,
    ARRAY['Single intake channel', 'Visible trade-offs', 'PO empowerment', 'Measurable velocity gain'], TRUE
  ),
  (
    'delivery-lessons-learned-failure',
    'Tell me about a project that missed an objective or failed to deliver expected benefits. What did you change afterwards?',
    'Delivery & Recovery', 'APM', 'Senior', 'Accountability & Learning',
    '{"situation":"Branch tablet rollout achieved technical go-live but saw only 22% staff adoption in month one.","task":"Diagnose adoption failure and redesign rollout model.","action":"Visited branches to shadow staff, simplified login flow, embedded local floor-walker champions before next wave.","result":"Adoption climbed to 87% across Wave 2 and became standard change checklist."}'::jsonb,
    ARRAY['Honest ownership', 'User-centric diagnosis', 'Concrete process change', 'Sustained improvement'], TRUE
  ),
  (
    'delivery-cutover-weekend',
    'Walk me through how you planned and executed a high-risk production cutover or physical site handover.',
    'Delivery & Recovery', 'Hybrid', 'Senior', 'Cutover & Readiness',
    '{"situation":"Core data centre migration affecting 24/7 logistics operations.","task":"Complete cutover inside a 6-hour Sunday maintenance window with verified rollback.","action":"Built minute-by-minute runbook, ran two full dress rehearsals, defined hard go/no-go checkpoints.","result":"Completed migration in 4 hours 20 minutes with zero P1 incidents Monday morning."}'::jsonb,
    ARRAY['Dress rehearsals', 'Minute-by-minute runbook', 'Go/no-go criteria', 'Tested rollback'], TRUE
  ),
  (
    'delivery-dependencies-cross-team',
    'How do you manage complex cross-team dependencies when you do not have direct line-management authority over those teams?',
    'Delivery & Recovery', 'SAFe', 'Senior', 'Dependency Management',
    '{"situation":"Mobile banking feature depended on 5 shared platform squads with competing roadmaps.","task":"Synchronise API readiness for Q4 launch.","action":"Ran fortnightly dependency board, established explicit interface contracts early, negotiated joint PI objectives.","result":"All 5 dependencies delivered within committed sprint windows."}'::jsonb,
    ARRAY['Early interface contracts', 'Visual dependency mapping', 'Influence without authority', 'Joint commitments'], TRUE
  ),
  (
    'delivery-data-migration-quality',
    'Describe how you assured quality and readiness when migrating legacy data or systems.',
    'Delivery & Recovery', 'Hybrid', 'Mid-Senior', 'Quality Assurance',
    '{"situation":"Merging 3 legacy insurer policy databases containing 12 years of inconsistent records.","task":"Achieve >=99.95% reconciliation accuracy before go-live.","action":"Defined automated reconciliation rules early, ran 4 iterative trial loads, tracked defect burn-down daily.","result":"Achieved 99.98% match rate at cutover with audited FCA sign-off."}'::jsonb,
    ARRAY['Trial migration cycles', 'Automated reconciliation', 'Entry/exit gates', 'Regulatory audit trail'], TRUE
  ),

  -- Agile & Hybrid Delivery (5)
  (
    'agile-gds-assessment',
    'How do you balance Agile sprint cadence with UK Public Sector / GDS Service Standard governance gates?',
    'Agile & Hybrid', 'Agile', 'Mid-Senior', 'GDS Delivery Governance',
    '{"situation":"Civil service portal transitioning from Alpha to Private Beta with mixed supplier squads.","task":"Pass GDS Service Assessment while sustaining 2-week shipping cadence.","action":"Built research and accessibility evidence into Definition of Done, maintained lightweight RAID mapped to Service Standard.","result":"Passed Beta assessment first time and reduced user drop-off by 28%."}'::jsonb,
    ARRAY['GDS Service Standard', 'Evidence in DoD', 'Lightweight RAID', 'User-research integration'], TRUE
  ),
  (
    'agile-waterfall-hybrid',
    'How have you combined Waterfall governance (e.g. hardware, construction, regulatory) with Agile software squads?',
    'Agile & Hybrid', 'Hybrid', 'Senior', 'Bi-Modal Delivery',
    '{"situation":"Smart-meter rollout combined fixed-date hardware manufacturing with iterative cloud analytics.","task":"Keep leadership visibility unified across both speeds of delivery.","action":"Aligned Agile increments to stage-gate hardware milestones using milestone burn-up charts and shared RAID.","result":"Delivered national pilot 2 weeks ahead of Ofgem milestone."}'::jsonb,
    ARRAY['Stage-gate + sprint sync', 'Shared milestone visibility', 'Pragmatic tailoring', 'Unified reporting'], TRUE
  ),
  (
    'agile-metrics-velocity-trap',
    'What metrics do you use to measure Agile delivery health—and how do you avoid teams gaming velocity?',
    'Agile & Hybrid', 'Scrum', 'Mid-Senior', 'Flow & Outcome Metrics',
    '{"situation":"Stakeholders used story points to compare squads, triggering point inflation.","task":"Shift focus to predictable flow and customer outcomes.","action":"Introduced cycle time, throughput, deployment frequency, and escaped defect rate alongside sprint goal hit rate.","result":"Predictability improved 30% and cross-team trust recovered."}'::jsonb,
    ARRAY['Cycle time / DORA', 'Outcomes over points', 'Anti-gaming culture', 'Predictability focus'], TRUE
  ),
  (
    'agile-scrum-dysfunction',
    'Tell me about an Agile team whose ceremonies felt mechanical or unproductive. How did you turn it around?',
    'Agile & Hybrid', 'Scrum', 'Mid', 'Agile Coaching',
    '{"situation":"Stand-ups lasted 40 minutes as status reports to the manager; retros produced no actions.","task":"Restore squad ownership and continuous improvement.","action":"Refocused stand-ups on walking the Kanban board right-to-left and limited retro outputs to 2 owned experiments.","result":"Stand-ups dropped to 12 minutes and lead time fell by 24% over two months."}'::jsonb,
    ARRAY['Walk-the-board focus', 'Actionable retros', 'Psychological safety', 'Flow improvement'], TRUE
  ),
  (
    'agile-scaled-pi-planning',
    'Describe your experience coordinating multiple Agile squads at scale (e.g. Scrum of Scrums or SAFe PI Planning).',
    'Agile & Hybrid', 'SAFe', 'Lead', 'Scaled Agile Coordination',
    '{"situation":"60-person digital programme suffered integration breakages at the end of every quarter.","task":"Align architecture, QA, and product priorities across 7 squads.","action":"Instituted structured PI planning, visual programme board for cross-team links, and bi-weekly system demos.","result":"Integration defects dropped 45% and release cadence doubled."}'::jsonb,
    ARRAY['Programme board', 'System demos', 'Shared cadence', 'Reduced integration defects'], TRUE
  ),

  -- Governance & PMO (5)
  (
    'governance-pmo-board-packs',
    'How would you redesign a PMO reporting cadence so board packs drive executive decisions instead of status theatre?',
    'Governance & PMO', 'Hybrid', 'Mid-Senior', 'Executive Reporting',
    '{"situation":"Portfolio board spent 90 minutes reading 40-slide RAG decks with unclear asks.","task":"Standardise reporting across 14 workstreams within 30 days.","action":"Created 1-page exception highlight template, objective RAG thresholds, and a 30/60/90 decision log.","result":"Board duration halved and overdue decision turnaround improved 35%."}'::jsonb,
    ARRAY['Objective RAG rules', 'Decision log', 'Exception reporting', 'Executive conciseness'], TRUE
  ),
  (
    'governance-stage-gate-discipline',
    'Tell me about a time you recommended pausing, pivoting, or stopping a project at a stage gate.',
    'Governance & PMO', 'PRINCE2', 'Lead', 'Gate Integrity',
    '{"situation":"Legacy warehouse automation pilot showed 3x integration cost during Gate 2 review.","task":"Present an unbiased viability recommendation to Investment Board.","action":"Built full TCO comparison showing off-the-shelf SaaS achieved 85% of benefits at 25% of cost.","result":"Board closed bespoke build early, saving £1.8M and deploying SaaS in 4 months."}'::jsonb,
    ARRAY['Sunk-cost objectivity', 'TCO comparison', 'Courageous governance', 'Capital preservation'], TRUE
  ),
  (
    'governance-audit-compliance',
    'Describe how you prepared a project or PMO for an internal audit or external gateway review (e.g. IPA / OGC Gateway).',
    'Governance & PMO', 'MSP', 'Senior', 'Assurance & Audit',
    '{"situation":"Major central government programme faced IPA Gateway 3 review.","task":"Ensure governance trail, benefits map, and risk registers withstood scrutiny.","action":"Ran internal pre-gate health check, reconciled baseline approvals, rehearsed SRO and workstream interviews.","result":"Achieved Amber/Green delivery confidence rating with zero critical findings."}'::jsonb,
    ARRAY['IPA / Gateway familiarity', 'Document traceability', 'Pre-gate rehearsal', 'Benefits linkage'], TRUE
  ),
  (
    'governance-benefits-realisation',
    'How do you ensure benefits realisation actually happens after the project team disbands?',
    'Governance & PMO', 'MSP', 'Lead', 'Benefits Management',
    '{"situation":"Previous IT projects claimed savings in business cases that Finance never saw in P&L.","task":"Embed post-go-live benefits accountability.","action":"Assigned named business benefit owners at Gate 1, aligned KPI baselines with Finance, scheduled 3/6/12-month post-implementation reviews.","result":"Verified £1.1M annualised run-rate savings within 9 months of launch."}'::jsonb,
    ARRAY['Named benefit owners', 'Baseline KPI measurement', 'Finance sign-off', 'Post-closure tracking'], TRUE
  ),
  (
    'governance-pmo-from-scratch',
    'Have you ever built or matured a PMO framework from scratch? How did you balance governance with speed?',
    'Governance & PMO', 'P3O', 'Lead', 'PMO Design',
    '{"situation":"Fast-growing UK FinTech scaling from 4 to 25 concurrent initiatives had zero standard tracking.","task":"Introduce proportionate governance without creating bureaucracy.","action":"Tiered governance by spend/risk (Lite vs Full), launched lightweight templates, coached PMs rather than policing.","result":"On-time strategic initiative delivery rose from 52% to 84% in two quarters."}'::jsonb,
    ARRAY['Proportionate tiering', 'Coaching mindset', 'Fast adoption', 'Measurable delivery lift'], TRUE
  ),

  -- Leadership & Team Dynamics (4)
  (
    'leadership-low-morale-turnaround',
    'Describe a time you inherited a demotivated or burned-out project team. How did you rebuild momentum?',
    'Leadership & Teams', 'Hybrid', 'Senior', 'Team Turnaround',
    '{"situation":"Team had worked 3 consecutive weekends under shifting scope before I joined.","task":"Stabilise delivery cadence and restore sustainable pace.","action":"Audited backlog with sponsor to cut low-value noise, protected focus blocks, celebrated small weekly wins publicly.","result":"Zero attrition over 9 months and hit final release milestone on schedule."}'::jsonb,
    ARRAY['Psychological safety', 'Protecting team focus', 'Scope decluttering', 'Retention outcome'], TRUE
  ),
  (
    'leadership-remote-hybrid-uk',
    'How do you build cohesion, accountability, and shared ownership across hybrid or distributed UK project teams?',
    'Leadership & Teams', 'Agile', 'Mid', 'Hybrid Leadership',
    '{"situation":"Engineering in Manchester, product in London, and QA remote across UK.","task":"Eliminate siloed handoffs and timezone/location friction.","action":"Set clear core collaboration hours, rotated anchor days for key design workshops, used shared async decision logs.","result":"Review turnaround dropped from 3 days to 6 hours and team eNPS rose 18 points."}'::jsonb,
    ARRAY['Working agreements', 'Async decision hygiene', 'Purposeful in-person time', 'Inclusion'], TRUE
  ),
  (
    'leadership-mentoring-junior-pms',
    'Tell me about a time you coached or mentored a Junior PM or PMO Analyst through a difficult challenge.',
    'Leadership & Teams', 'APM', 'Senior', 'Coaching & Capability',
    '{"situation":"Junior PM struggled to run first Steering Committee and faced pushback from senior managers.","task":"Build their confidence without taking over their meeting.","action":"Co-prepared agenda and pre-reads, role-played hard questions beforehand, debriefed privately after the board.","result":"Junior PM led subsequent boards independently and earned promotion within 6 months."}'::jsonb,
    ARRAY['Empowerment not rescue', 'Structured preparation', 'Constructive feedback', 'Career growth'], TRUE
  ),
  (
    'leadership-matrix-authority',
    'How do you motivate specialists who do not report to you directly in a matrixed organisation?',
    'Leadership & Teams', 'Hybrid', 'Mid-Senior', 'Matrix Influence',
    '{"situation":"Shared security architects prioritised BAU tickets over project design reviews.","task":"Secure timely architecture sign-offs without escalating every week.","action":"Connected project milestones to their departmental OKRs, batched review requests cleanly, recognised contributions to their line lead.","result":"Architecture SLA turnaround improved from 15 days to 3 days."}'::jsonb,
    ARRAY['Mutual win-win', 'Respect for specialist time', 'Line-manager recognition', 'Predictable requests'], TRUE
  ),

  -- Conflict Resolution (3)
  (
    'conflict-technical-vs-product',
    'Tell me about a sharp disagreement between engineering and commercial/product leads on your project. How did you resolve it?',
    'Conflict Resolution', 'Agile', 'Mid-Senior', 'Mediation & Alignment',
    '{"situation":"Tech lead insisted on 6-week refactor while Sales promised client launch in 4 weeks.","task":"Reach a decision everyone could commit to.","action":"Structured joint risk-vs-value session, separated must-fix security debt from post-launch hardening.","result":"Shipped minimum safe release in 4 weeks with ring-fenced 2-week hardening sprint immediately after."}'::jsonb,
    ARRAY['Neutral facilitation', 'Separating risk from preference', 'Ring-fenced follow-up', 'Shared commitment'], TRUE
  ),
  (
    'conflict-underperforming-supplier',
    'Describe how you handled a commercial dispute with a supplier without stalling project delivery.',
    'Conflict Resolution', 'PRINCE2', 'Senior', 'Commercial Resolution',
    '{"situation":"Supplier disputed responsibility for integration defects, threatening to halt UAT fixes.","task":"Keep UAT moving while resolving liability fairly.","action":"Agreed parallel track: technical fix proceeded immediately under disputed-change log while PMs/commercial reviewed SoW specs.","result":"UAT finished on time; defect triage showed 70% supplier liability covered under warranty."}'::jsonb,
    ARRAY['Decoupling delivery from dispute', 'Evidence-based review', 'Calm professionalism', 'Zero schedule slip'], TRUE
  ),
  (
    'conflict-peer-pm-overlap',
    'Give an example of resolving boundary conflict or duplicated effort with another Project Manager on an adjacent workstream.',
    'Conflict Resolution', 'MSP', 'Mid-Senior', 'Cross-Stream Alignment',
    '{"situation":"Two workstreams produced conflicting customer communications for the same rollout date.","task":"Establish single source of truth for launch readiness.","action":"Ran joint RACI reset workshop, merged launch checklists, agreed weekly 20-minute sync.","result":"Delivered seamless single-day client comms with zero duplicate outreach."}'::jsonb,
    ARRAY['Clear RACI', 'Collaborative reset', 'Customer-first focus', 'Clean governance'], TRUE
  ),

  -- Change & Business Readiness (3)
  (
    'change-operational-readiness',
    'How do you ensure operational BAU teams are genuinely ready to accept a project at handover?',
    'Change & Readiness', 'ITIL', 'Mid-Senior', 'Service Transition',
    '{"situation":"Operations previously rejected new digital tools due to missing training and support guides.","task":"Achieve clean Day-1 service acceptance for new billing platform.","action":"Started Early Life Support planning 8 weeks pre-launch, embedded Ops reps in UAT, verified runbooks and SLA alerts.","result":"Ops signed off Readiness Gate unanimously; hypercare closed early after 2 weeks."}'::jsonb,
    ARRAY['Early Ops engagement', 'Operational Readiness Criteria', 'Training & runbooks', 'Hypercare exit criteria'], TRUE
  ),
  (
    'change-cultural-adoption',
    'Describe a project where the technical build was straightforward, but human/organisational change was the hardest part.',
    'Change & Readiness', 'Hybrid', 'Senior', 'Change Management',
    '{"situation":"NHS trust moving from paper referrals to digital triage faced frontline clinician scepticism.","task":"Drive real clinical adoption without disrupting patient care.","action":"Recruited respected ward clinicians as change champions, ran short ward-based demos, iterated UI friction within 72 hours.","result":"94% digital adoption within 6 weeks and referral turnaround cut from 5 days to 14 hours."}'::jsonb,
    ARRAY['Change champion network', 'Rapid feedback loop', 'Empathy for frontline', 'Measured adoption'], TRUE
  ),
  (
    'change-training-communications',
    'Tell me how you plan training, comms, and resistance management for a UK-wide multi-site rollout.',
    'Change & Readiness', 'MSP', 'Senior', 'Business Readiness',
    '{"situation":"Rollout of new EPOS and stock system across 180 UK retail sites.","task":"Ensure consistent readiness across regional store managers.","action":"Segmented sites by readiness score, delivered role-based micro-learning 3 weeks prior, staffed regional command desk for go-live.","result":"All 180 sites went live across 3 waves with 99.4% transaction uptime."}'::jsonb,
    ARRAY['Site readiness scoring', 'Role-based training', 'Phased waves', 'Hypercare command desk'], TRUE
  )
ON CONFLICT (slug) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 5. Email Templates (UK English, responsive clean HTML)
-- ------------------------------------------------------------------------------
INSERT INTO public.email_templates (
  template_key, subject, html_body, text_body, variables, is_active
) VALUES
  (
    'welcome',
    'Welcome to PMJobsUK — your UK Project Management career toolkit',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#0f766e;">PMJobsUK</p><h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0f172a;">Welcome, {{full_name}}</h1><p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Your PMJobsUK account is ready. Complete your UK Project Management profile to track applications, benchmark salaries, optimise your CV, and receive tailored permanent and contract alerts.</p><p style="margin:24px 0;"><a href="{{site_url}}/dashboard" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">Open your dashboard</a></p><p style="margin:24px 0 0;font-size:12px;color:#64748b;">PMJobsUK — Built for UK Project, Programme &amp; Delivery Professionals</p></td></tr></table></td></tr></table></body></html>',
    'Welcome, {{full_name}}. Your PMJobsUK account is ready. Complete your profile and explore UK PM roles at {{site_url}}/dashboard',
    ARRAY['full_name', 'site_url'],
    TRUE
  ),
  (
    'verify',
    'Verify your PMJobsUK email address',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#0f766e;">PMJobsUK</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Confirm your email address</h1><p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Please verify your email address to activate your PMJobsUK account and job alerts.</p><p style="margin:24px 0;"><a href="{{verify_url}}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">Verify email address</a></p><p style="margin:16px 0 0;font-size:12px;color:#64748b;">If you did not create a PMJobsUK account, you can safely ignore this email.</p></td></tr></table></td></tr></table></body></html>',
    'Verify your PMJobsUK email address by visiting: {{verify_url}}',
    ARRAY['verify_url'],
    TRUE
  ),
  (
    'reset_password',
    'Reset your PMJobsUK password',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#0f766e;">PMJobsUK</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Reset your password</h1><p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">We received a request to reset your PMJobsUK password. Use the button below to choose a new password.</p><p style="margin:24px 0;"><a href="{{reset_url}}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">Reset password</a></p><p style="margin:16px 0 0;font-size:12px;color:#64748b;">If you did not request a reset, no changes have been made to your account.</p></td></tr></table></td></tr></table></body></html>',
    'Reset your PMJobsUK password using this link: {{reset_url}}',
    ARRAY['reset_url'],
    TRUE
  ),
  (
    'alert_digest',
    '{{match_count}} new UK Project Management roles matching "{{alert_name}}"',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#0f766e;">PMJobsUK Job Alert</p><h1 style="margin:0 0 8px;font-size:20px;color:#0f172a;">{{match_count}} new roles for "{{alert_name}}"</h1><p style="margin:0 0 20px;font-size:14px;color:#475569;">UK-verified permanent and contract Project Management opportunities.</p><div style="margin:0 0 24px;">{{jobs_html}}</div><p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">No longer looking? <a href="{{unsubscribe_url}}" style="color:#0f766e;">Unsubscribe from this alert in one click</a>.</p></td></tr></table></td></tr></table></body></html>',
    '{{alert_name}}: {{match_count}} new UK PM roles found. Unsubscribe: {{unsubscribe_url}}',
    ARRAY['alert_name', 'match_count', 'jobs_html', 'unsubscribe_url'],
    TRUE
  ),
  (
    'cert_reminder',
    'Certification renewal reminder: {{cert_name}} expires on {{expires_at}}',
    '<!DOCTYPE html><html lang="en-GB"><body style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;"><tr><td align="center"><table role="presentation" width="100%" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:32px;"><tr><td><p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#0f766e;">PMJobsUK Certification Tracker</p><h1 style="margin:0 0 16px;font-size:20px;color:#0f172a;">Renewal reminder: {{cert_name}}</h1><p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Hi {{full_name}}, your <strong>{{cert_name}}</strong> credential is scheduled to expire on <strong>{{expires_at}}</strong>.</p><p style="margin:24px 0;"><a href="{{site_url}}/dashboard/tools" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:6px;">Manage certifications</a></p></td></tr></table></td></tr></table></body></html>',
    'Hi {{full_name}}, your {{cert_name}} credential expires on {{expires_at}}. Manage your certifications at {{site_url}}/dashboard/tools',
    ARRAY['full_name', 'cert_name', 'expires_at', 'site_url'],
    TRUE
  )
ON CONFLICT (template_key) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 6. Plug-and-Play Job Sources (One row per supported adapter; all disabled)
-- ------------------------------------------------------------------------------
INSERT INTO public.job_sources (
  slug, name, adapter_type, is_enabled, status, schedule, attribution_url
) VALUES
  ('reed-uk', 'Reed.co.uk', 'reed', FALSE, 'disabled', '3-hourly', 'https://www.reed.co.uk'),
  ('adzuna-gb', 'Adzuna UK', 'adzuna', FALSE, 'disabled', '3-hourly', 'https://www.adzuna.co.uk'),
  ('careerjet-uk', 'Careerjet UK', 'careerjet', FALSE, 'disabled', 'daily', 'https://www.careerjet.co.uk'),
  ('jooble-uk', 'Jooble UK', 'jooble', FALSE, 'disabled', 'daily', 'https://uk.jooble.org'),
  ('whatjobs-uk', 'WhatJobs UK', 'whatjobs', FALSE, 'disabled', 'daily', 'https://www.whatjobs.com'),
  ('remotive-uk', 'Remotive (UK Eligible)', 'remotive', FALSE, 'disabled', 'daily', 'https://remotive.com'),
  ('remoteok-uk', 'RemoteOK (UK Eligible)', 'remoteok', FALSE, 'disabled', 'daily', 'https://remoteok.com'),
  ('joblookup-uk', 'Joblookup UK', 'joblookup', FALSE, 'disabled', 'daily', 'https://www.joblookup.com'),
  ('custom-json-template', 'Custom JSON Feed', 'generic_json', FALSE, 'disabled', 'manual', ''),
  ('custom-xml-template', 'Custom XML Feed', 'generic_xml', FALSE, 'disabled', 'manual', ''),
  ('custom-rss-template', 'Custom RSS Feed', 'generic_rss', FALSE, 'disabled', 'manual', ''),
  ('manual-editorial', 'Manual / Direct Listings', 'manual', FALSE, 'disabled', 'manual', '')
ON CONFLICT (slug) DO NOTHING;
