export type UserRole = 'user' | 'employer' | 'support' | 'editor' | 'admin' | 'super_admin';
export type WorkPreference = 'perm' | 'contract' | 'both';
export type JobType = 'perm' | 'contract' | 'temp' | 'fixed-term';
export type RemoteType = 'onsite' | 'hybrid' | 'remote';
export type Ir35Status = 'inside' | 'outside' | 'both' | 'unknown';
export type ApplicationStatus = 'saved' | 'applied' | 'interview' | 'offer' | 'rejected';
export type AlertFrequency = 'instant' | 'daily' | 'weekly';
export type KeywordRuleType = 'whitelist' | 'blacklist' | 'uk_location_include' | 'uk_location_exclude';
export type EmployerStatus = 'pending' | 'approved' | 'suspended' | 'rejected';
export type JobPostingStatus = 'draft' | 'pending_review' | 'published' | 'paused' | 'closed' | 'rejected';
export type JobApplyMethod = 'external_url' | 'on_platform';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_suspended: boolean;
  onboarding_completed: boolean;
  current_title: string | null;
  years_experience: number | null;
  sectors: string[];
  methodologies: string[];
  certifications: string[];
  location: string | null;
  postcode_area: string | null;
  search_radius_miles: number;
  work_preference: WorkPreference;
  target_salary_min: number | null;
  target_day_rate_min: number | null;
  ai_usage_month: string;
  cv_analyses_this_month: number;
  created_at: string;
  updated_at: string;
}

export interface Employer {
  id: string;
  name: string;
  slug: string;
  website: string;
  logo_url: string;
  description: string;
  industry: string;
  size_band: string;
  location: string;
  contact_email: string;
  contact_phone: string;
  status: EmployerStatus;
  rejection_reason: string;
  free_job_quota: number;
  jobs_posted_total: number;
  talent_access: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployerMember {
  id: string;
  employer_id: string;
  user_id: string;
  member_role: 'owner' | 'recruiter';
  created_at: string;
  employers?: Employer | null;
}

export interface SiteMenuItem {
  id: string;
  label: string;
  page_id: string | null;
  url: string | null;
  location: 'header' | 'footer';
  footer_group: string;
  sort_order: number;
  is_visible: boolean;
  open_in_new_tab: boolean;
  resolved_url?: string;
}

export interface ToolRegistryItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  audience: 'public' | 'candidate' | 'both';
  is_enabled: boolean;
  sort_order: number;
  route_path: string;
  requires_login: boolean;
}

export interface JobSource {
  id: string;
  slug: string;
  name: string;
  adapter_type:
    | 'reed'
    | 'adzuna'
    | 'careerjet'
    | 'jooble'
    | 'whatjobs'
    | 'remotive'
    | 'remoteok'
    | 'joblookup'
    | 'generic_json'
    | 'generic_xml'
    | 'generic_rss'
    | 'manual';
  is_enabled: boolean;
  status: 'connected' | 'error' | 'disabled' | 'rate_limited';
  schedule: 'hourly' | '3-hourly' | 'daily' | 'manual';
  search_terms: string[];
  locations: string[];
  max_pages_per_run: number;
  rate_limit_rpm: number;
  field_mapping: Record<string, string>;
  config: Record<string, unknown>;
  cursor_state: Record<string, unknown>;
  last_run_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  jobs_added_today: number;
  attribution_url: string;
  logo_url: string;
  created_at: string;
  updated_at: string;
}

export interface Job {
  id: string;
  title: string;
  slug: string;
  company: string;
  location: string;
  region: string;
  postcode_area: string | null;
  remote_type: RemoteType;
  job_type: JobType;
  salary_min: number | null;
  salary_max: number | null;
  day_rate_min: number | null;
  day_rate_max: number | null;
  ir35_status: Ir35Status | null;
  sector: string;
  methodology_tags: string[];
  description: string;
  apply_url: string;
  source_id: string | null;
  employer_id?: string | null;
  posting_status?: JobPostingStatus;
  apply_method?: JobApplyMethod;
  application_deadline?: string | null;
  screening_questions?: Array<string | { question: string; required?: boolean }>;
  external_id: string;
  dedupe_hash: string;
  apply_clicks: number;
  posted_at: string;
  expires_at: string;
  is_active: boolean;
  is_featured: boolean;
  is_manual: boolean;
  created_at: string;
  updated_at: string;
}

export type CvParseStatus = 'pending' | 'processing' | 'parsed' | 'needs_ocr' | 'failed';
export type JobApplicationStatus =
  | 'new'
  | 'reviewed'
  | 'shortlisted'
  | 'interview'
  | 'offer'
  | 'hired'
  | 'rejected'
  | 'withdrawn';

export interface ParsedCvEmployment {
  title: string;
  company: string;
  start: string;
  end: string;
  bullets: string[];
}

export interface ParsedCvEducation {
  institution: string;
  qualification: string;
  year: string;
}

export interface ParsedCvPayload {
  full_name?: string;
  email?: string;
  phone?: string;
  location?: string;
  postcode_area?: string;
  headline?: string;
  current_title?: string;
  years_experience?: number | null;
  skills?: string[];
  certifications?: string[];
  methodologies?: string[];
  sectors?: string[];
  summary?: string;
  employment_history?: ParsedCvEmployment[];
  education?: ParsedCvEducation[];
}

export interface CvRecord {
  id: string;
  user_id?: string | null;
  candidate_id?: string | null;
  file_name: string;
  original_name: string;
  mime_type: string;
  file_size_bytes: number;
  parse_status: CvParseStatus;
  parse_error: string;
  parse_method: 'text_layer' | 'ai_structured' | 'regex_fallback' | null;
  parse_confidence: number | null;
  parsed_json: ParsedCvPayload;
  parsed_at: string | null;
  is_default: boolean;
  expires_at: string;
  created_at: string;
}

export interface CandidateRecord {
  id: string;
  user_id: string | null;
  full_name: string;
  email: string | null;
  phone: string;
  location: string;
  postcode_area: string;
  headline: string;
  current_title: string;
  years_experience: number | null;
  skills: string[];
  certifications: string[];
  methodologies: string[];
  sectors: string[];
  work_preference: WorkPreference;
  salary_expectation: number | null;
  day_rate_expectation: number | null;
  notice_period: string;
  right_to_work_uk: boolean | null;
  summary: string;
  parsed_profile: {
    employment_history?: ParsedCvEmployment[];
    education?: ParsedCvEducation[];
    manually_edited_fields?: string[];
  };
  source: 'self_signup' | 'admin_upload' | 'csv_import' | 'employer_added';
  lawful_basis: 'consent' | 'legitimate_interest' | 'contract';
  visible_to_employers: boolean;
  opted_out: boolean;
  status: 'active' | 'archived' | 'do_not_contact';
  created_at: string;
  updated_at: string;
}

export interface JobApplicationRecord {
  id: string;
  job_id: string;
  cv_id: string | null;
  status: JobApplicationStatus;
  cover_note: string;
  screening_answers: Array<{ question: string; answer: string }>;
  consent_given_at: string;
  status_changed_at: string;
  created_at: string;
  jobs?: {
    id: string;
    title: string;
    slug: string;
    company: string;
    location: string;
    region: string;
    job_type: JobType;
    employers?: { name: string } | null;
  } | null;
  cvs?: {
    original_name: string;
    file_name: string;
  } | null;
}

export interface Certification {
  id: string;
  slug: string;
  name: string;
  provider: string;
  category: string;
  level: string;
  description: string;
  typical_cost_gbp: number | null;
  renewal_years: number | null;
  recommended_next_slug: string | null;
  is_active: boolean;
  created_at: string;
}

export interface SalaryBenchmark {
  id: string;
  role_title: string;
  seniority: 'Junior' | 'Mid' | 'Senior' | 'Lead' | 'Head/Director';
  region: string;
  sector: string;
  employment_type: 'perm' | 'contract';
  percentile_25: number;
  median: number;
  percentile_75: number;
  day_rate_min: number | null;
  day_rate_max: number | null;
  sample_size: number;
  currency: string;
  updated_at: string;
}

export interface InterviewQuestion {
  id: string;
  slug: string;
  question: string;
  category: string;
  methodology: string;
  seniority: string;
  competency: string;
  sample_star_outline: Record<string, string>;
  key_signals: string[];
  is_active: boolean;
  created_at: string;
}

export interface KeywordRule {
  id: string;
  rule_type: KeywordRuleType;
  pattern: string;
  is_regex: boolean;
  category: string;
  is_active: boolean;
  notes: string;
  created_at: string;
}

export interface CmsPageRecord {
  id: string;
  slug: string;
  title: string;
  content: { markdown?: string } & Record<string, unknown>;
  meta_title: string;
  meta_description: string;
  og_image_url: string;
  noindex: boolean;
  template: 'default' | 'full_width' | 'landing';
  is_published: boolean;
  show_in_header: boolean;
  show_in_footer: boolean;
  footer_group: string;
  nav_label: string;
  nav_order: number;
  created_at: string;
  updated_at: string;
}

export interface BlogPostRecord {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body_markdown: string;
  cover_image_url: string;
  category: string;
  tags: string[];
  reading_minutes: number;
  is_featured: boolean;
  meta_title: string;
  seo_title: string;
  meta_description: string;
  canonical_url: string;
  author_name: string;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MediaAssetRecord {
  id: string;
  file_name: string;
  storage_path: string;
  public_url: string;
  mime_type: string;
  size_bytes: number;
  alt_text: string;
  uploaded_by: string | null;
  created_at: string;
}
