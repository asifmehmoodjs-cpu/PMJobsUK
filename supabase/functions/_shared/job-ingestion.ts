import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { decryptSecret, sha256Hex } from './crypto.ts';

export interface JobSourceRow {
  id: string;
  slug: string;
  name: string;
  adapter_type: string;
  is_enabled: boolean;
  status: string;
  schedule: 'hourly' | '3-hourly' | 'daily' | 'manual';
  search_terms: string[];
  locations: string[];
  max_pages_per_run: number;
  rate_limit_rpm: number;
  field_mapping: Record<string, string>;
  config: Record<string, unknown>;
  cursor_state: Record<string, unknown>;
  last_run_at: string | null;
  attribution_url: string;
}

export interface KeywordRuleRow {
  rule_type: 'whitelist' | 'blacklist' | 'uk_location_include' | 'uk_location_exclude';
  pattern: string;
  is_regex: boolean;
  is_active: boolean;
}

export interface NormalisedJob {
  title: string;
  company: string;
  location: string;
  region: string;
  postcode_area: string;
  remote_type: 'onsite' | 'hybrid' | 'remote';
  job_type: 'perm' | 'contract' | 'temp' | 'fixed-term';
  salary_min: number | null;
  salary_max: number | null;
  day_rate_min: number | null;
  day_rate_max: number | null;
  ir35_status: 'inside' | 'outside' | 'both' | 'unknown';
  sector: string;
  methodology_tags: string[];
  description: string;
  apply_url: string;
  external_id: string;
  posted_at: string;
}

export interface FetchAdapterParams {
  term: string;
  location: string;
  page: number;
}

export interface AdapterFetchResult {
  items: unknown[];
  httpStatus: number;
  nextCursor: Record<string, unknown>;
}

export interface JobAdapter {
  getRequiredCredentials(): string[];
  getRateLimit(): { rpm: number };
  testConnection(
    creds: Record<string, string>,
    source: JobSourceRow
  ): Promise<{ ok: boolean; httpStatus: number; message: string; sampleCount?: number }>;
  fetch(
    params: FetchAdapterParams,
    cursor: Record<string, unknown>,
    creds: Record<string, string>,
    source: JobSourceRow
  ): Promise<AdapterFetchResult>;
  normalise(raw: unknown, source: JobSourceRow): NormalisedJob | null;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4500);
}

function safeHttpsUrl(url: string): string | null {
  const trimmed = (url || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function detectRegion(location: string): string {
  const l = location.toLowerCase();
  if (l.includes('london') || l.includes('city of london')) return 'London';
  if (l.includes('manchester') || l.includes('liverpool') || l.includes('preston') || l.includes('chester') || l.includes('north west')) return 'North West';
  if (l.includes('leeds') || l.includes('sheffield') || l.includes('york') || l.includes('bradford')) return 'Yorkshire';
  if (l.includes('birmingham') || l.includes('coventry') || l.includes('wolverhampton') || l.includes('west midlands')) return 'West Midlands';
  if (l.includes('bristol') || l.includes('bath') || l.includes('exeter') || l.includes('plymouth') || l.includes('south west')) return 'South West';
  if (l.includes('edinburgh') || l.includes('glasgow') || l.includes('aberdeen') || l.includes('dundee') || l.includes('scotland')) return 'Scotland';
  if (l.includes('cardiff') || l.includes('swansea') || l.includes('newport') || l.includes('wales')) return 'Wales';
  if (l.includes('belfast') || l.includes('derry') || l.includes('northern ireland')) return 'Northern Ireland';
  if (l.includes('newcastle') || l.includes('durham') || l.includes('sunderland') || l.includes('north east')) return 'North East';
  if (l.includes('cambridge') || l.includes('norwich') || l.includes('ipswich') || l.includes('east of england')) return 'East of England';
  if (l.includes('nottingham') || l.includes('leicester') || l.includes('derby') || l.includes('east midlands')) return 'East Midlands';
  if (l.includes('reading') || l.includes('oxford') || l.includes('guildford') || l.includes('brighton') || l.includes('milton keynes') || l.includes('south east')) return 'South East';
  if (l.includes('remote')) return 'UK Remote';
  return 'UK Wide';
}

function extractPostcodeArea(location: string): string {
  const m = location.toUpperCase().match(/\b([A-Z]{1,2}\d[A-Z\d]?)\b/);
  return m ? m[1] : '';
}

function detectRemoteType(title: string, location: string, desc: string): 'onsite' | 'hybrid' | 'remote' {
  const hay = `${title} ${location} ${desc}`.toLowerCase();
  if (/\bhybrid\b/.test(hay)) return 'hybrid';
  if (/\b(fully remote|100% remote|remote uk|work from home|wfh)\b/.test(hay) || location.toLowerCase().includes('remote')) {
    return 'remote';
  }
  if (/\bon-?site\b/.test(hay)) return 'onsite';
  return 'hybrid';
}

function detectJobType(title: string, rawType: string, desc: string): 'perm' | 'contract' | 'temp' | 'fixed-term' {
  const hay = `${title} ${rawType} ${desc}`.toLowerCase();
  if (/\b(contract|contractor|day rate|ir35|freelance|interim)\b/.test(hay)) return 'contract';
  if (/\b(fixed[\s-]?term|ftc|maternity cover)\b/.test(hay)) return 'fixed-term';
  if (/\btemporary\b/.test(hay)) return 'temp';
  return 'perm';
}

function detectIr35(hay: string): 'inside' | 'outside' | 'both' | 'unknown' {
  const l = hay.toLowerCase();
  const inside = l.includes('inside ir35');
  const outside = l.includes('outside ir35');
  if (inside && outside) return 'both';
  if (outside) return 'outside';
  if (inside) return 'inside';
  return 'unknown';
}

function detectMethodologies(hay: string): string[] {
  const checks: Array<[string, RegExp]> = [
    ['PRINCE2', /\bprince\s?2\b/i],
    ['Agile', /\bagile\b/i],
    ['Scrum', /\bscrum\b/i],
    ['Kanban', /\bkanban\b/i],
    ['SAFe', /\bsafe\b/i],
    ['MSP', /\bmsp\b/i],
    ['APM', /\b(apm|pmq|pfq|chpp)\b/i],
    ['Waterfall', /\bwaterfall\b/i],
    ['ITIL', /\bitil\b/i],
    ['GDS', /\bgds\b/i],
  ];
  return checks.filter(([, re]) => re.test(hay)).map(([label]) => label);
}

function detectSector(hay: string): string {
  const l = hay.toLowerCase();
  if (/\b(nhs|clinical|pharma|healthcare|life sciences)\b/.test(l)) return 'Healthcare & NHS';
  if (/\b(bank|fintech|fca|payments|insurance|financial)\b/.test(l)) return 'Financial Services';
  if (/\b(gov|council|civil service|hmrc|mod|defence|public sector|gds)\b/.test(l)) return 'Public Sector & Gov';
  if (/\b(construction|rail|hs2|highways|civil engineering|infrastructure|rib[a]?)\b/.test(l)) return 'Construction & Infrastructure';
  if (/\b(energy|utilities|grid|solar|wind|nuclear|oil|gas|water)\b/.test(l)) return 'Energy & Utilities';
  if (/\b(saas|cloud|software|erp|crm|digital|it\b|cyber|data)\b/.test(l)) return 'IT & Digital';
  return 'General';
}

function extractNumericRate(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return Math.round(val);
  if (typeof val === 'string') {
    const cleaned = val.replace(/[£,\s]/g, '');
    const n = Number.parseFloat(cleaned);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  return null;
}

function getByPath(obj: unknown, pathExpr: string): unknown {
  if (!pathExpr) return undefined;
  const parts = pathExpr.split('.').map((p) => p.trim()).filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

export function extractItemsByPath(payload: unknown, itemsPath: string): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  if (itemsPath) {
    const found = getByPath(payload, itemsPath);
    if (Array.isArray(found)) return found;
  }
  const obj = payload as Record<string, unknown>;
  for (const candidate of ['results', 'jobs', 'items', 'data', 'entries']) {
    if (Array.isArray(obj[candidate])) return obj[candidate] as unknown[];
  }
  return [];
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function parseXmlItems(xmlText: string, itemTag = ''): Array<Record<string, string>> {
  const tag = itemTag.trim() || (/<entry[\s>]/i.test(xmlText) ? 'entry' : /<job[\s>]/i.test(xmlText) ? 'job' : 'item');
  const blockRe = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  const items: Array<Record<string, string>> = [];
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(xmlText)) !== null && items.length < 100) {
    const inner = match[1];
    const record: Record<string, string> = {};
    const fieldRe = /<([a-zA-Z0-9_:-]+)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g;
    let fMatch: RegExpExecArray | null;
    while ((fMatch = fieldRe.exec(inner)) !== null) {
      const key = fMatch[1];
      if (!(key in record)) {
        record[key] = decodeXmlEntities(fMatch[2]).trim();
      }
    }
    const atomLink = inner.match(/<link[^>]+href=["']([^"']+)["']/i);
    if (atomLink && !record.link) {
      record.link = decodeXmlEntities(atomLink[1]);
    }
    items.push(record);
  }
  return items;
}

async function fetchWithBackoff(url: string, init: RequestInit, retries = 2): Promise<Response> {
  let attempt = 0;
  while (true) {
    const res = await fetch(url, init);
    if ((res.status === 429 || res.status === 503) && attempt < retries) {
      attempt += 1;
      await new Promise((r) => setTimeout(r, 800 * attempt));
      continue;
    }
    return res;
  }
}

function buildNormalisedFromFields(fields: {
  title: string;
  company: string;
  location: string;
  description: string;
  applyUrl: string;
  externalId: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  dayRateMin?: number | null;
  dayRateMax?: number | null;
  rawType?: string;
  postedAt?: string;
}): NormalisedJob | null {
  const title = fields.title.trim();
  const applyUrl = safeHttpsUrl(fields.applyUrl);
  if (!title || !applyUrl) return null;

  const description = stripHtml(fields.description || title);
  const location = (fields.location || 'United Kingdom').trim();
  const jobType = detectJobType(title, fields.rawType || '', description);

  let sMin = fields.salaryMin ?? null;
  let sMax = fields.salaryMax ?? null;
  let dMin = fields.dayRateMin ?? null;
  let dMax = fields.dayRateMax ?? null;

  if (sMin && sMin < 2000 && !dMin) {
    dMin = sMin;
    dMax = sMax && sMax < 2500 ? sMax : null;
    sMin = null;
    sMax = null;
  }

  return {
    title,
    company: (fields.company || 'Confidential Employer').trim(),
    location,
    region: detectRegion(location),
    postcode_area: extractPostcodeArea(location),
    remote_type: detectRemoteType(title, location, description),
    job_type: jobType,
    salary_min: sMin,
    salary_max: sMax,
    day_rate_min: dMin,
    day_rate_max: dMax,
    ir35_status: detectIr35(`${title} ${description}`),
    sector: detectSector(`${title} ${description}`),
    methodology_tags: detectMethodologies(`${title} ${description}`),
    description: description || title,
    apply_url: applyUrl,
    external_id: (fields.externalId || applyUrl).slice(0, 200),
    posted_at: fields.postedAt ? new Date(fields.postedAt).toISOString() : new Date().toISOString(),
  };
}

// ------------------------------------------------------------------------------
// Adapters
// ------------------------------------------------------------------------------

const reedAdapter: JobAdapter = {
  getRequiredCredentials: () => ['api_key'],
  getRateLimit: () => ({ rpm: 20 }),
  async testConnection(creds) {
    if (!creds.api_key) return { ok: false, httpStatus: 400, message: 'Missing Reed api_key.' };
    const auth = btoa(`${creds.api_key}:`);
    const res = await fetchWithBackoff(
      'https://www.reed.co.uk/api/1.0/search?keywords=Project%20Manager&locationName=London&resultsToTake=1',
      { headers: { Authorization: `Basic ${auth}` } }
    );
    if (!res.ok) return { ok: false, httpStatus: res.status, message: `Reed returned HTTP ${res.status}` };
    const json = await res.json();
    return { ok: true, httpStatus: res.status, message: 'Connected to Reed.co.uk API.', sampleCount: json.totalResults ?? 0 };
  },
  async fetch(params, _cursor, creds) {
    const auth = btoa(`${creds.api_key}:`);
    const skip = (params.page - 1) * 25;
    const url = `https://www.reed.co.uk/api/1.0/search?keywords=${encodeURIComponent(params.term)}&locationName=${encodeURIComponent(params.location)}&resultsToTake=25&resultsToSkip=${skip}`;
    const res = await fetchWithBackoff(url, { headers: { Authorization: `Basic ${auth}` } });
    if (!res.ok) throw new Error(`Reed API HTTP ${res.status}`);
    const json = await res.json();
    const items = Array.isArray(json.results) ? json.results : [];
    return { items, httpStatus: res.status, nextCursor: { page: params.page + 1 } };
  },
  normalise(raw) {
    const r = raw as Record<string, unknown>;
    return buildNormalisedFromFields({
      title: String(r.jobTitle || ''),
      company: String(r.employerName || ''),
      location: String(r.locationName || 'United Kingdom'),
      description: String(r.jobDescription || ''),
      applyUrl: String(r.jobUrl || ''),
      externalId: String(r.jobId || ''),
      salaryMin: extractNumericRate(r.minimumSalary),
      salaryMax: extractNumericRate(r.maximumSalary),
      postedAt: typeof r.date === 'string' ? r.date : undefined,
    });
  },
};

const adzunaAdapter: JobAdapter = {
  getRequiredCredentials: () => ['app_id', 'app_key'],
  getRateLimit: () => ({ rpm: 20 }),
  async testConnection(creds) {
    if (!creds.app_id || !creds.app_key) return { ok: false, httpStatus: 400, message: 'Missing Adzuna app_id or app_key.' };
    const url = `https://api.adzuna.com/v1/api/jobs/gb/search/1?app_id=${encodeURIComponent(creds.app_id)}&app_key=${encodeURIComponent(creds.app_key)}&what=Project%20Manager&results_per_page=1`;
    const res = await fetchWithBackoff(url, {});
    if (!res.ok) return { ok: false, httpStatus: res.status, message: `Adzuna returned HTTP ${res.status}` };
    const json = await res.json();
    return { ok: true, httpStatus: res.status, message: 'Connected to Adzuna UK API.', sampleCount: json.count ?? 0 };
  },
  async fetch(params, _cursor, creds) {
    const url = `https://api.adzuna.com/v1/api/jobs/gb/search/${params.page}?app_id=${encodeURIComponent(creds.app_id)}&app_key=${encodeURIComponent(creds.app_key)}&what=${encodeURIComponent(params.term)}&where=${encodeURIComponent(params.location)}&results_per_page=25`;
    const res = await fetchWithBackoff(url, {});
    if (!res.ok) throw new Error(`Adzuna API HTTP ${res.status}`);
    const json = await res.json();
    const items = Array.isArray(json.results) ? json.results : [];
    return { items, httpStatus: res.status, nextCursor: { page: params.page + 1 } };
  },
  normalise(raw) {
    const r = raw as Record<string, unknown>;
    const companyObj = (r.company as Record<string, unknown>) || {};
    const locObj = (r.location as Record<string, unknown>) || {};
    return buildNormalisedFromFields({
      title: String(r.title || ''),
      company: String(companyObj.display_name || ''),
      location: String(locObj.display_name || 'United Kingdom'),
      description: String(r.description || ''),
      applyUrl: String(r.redirect_url || ''),
      externalId: String(r.id || ''),
      salaryMin: extractNumericRate(r.salary_min),
      salaryMax: extractNumericRate(r.salary_max),
      rawType: String(r.contract_type || r.contract_time || ''),
      postedAt: typeof r.created === 'string' ? r.created : undefined,
    });
  },
};

const careerjetAdapter: JobAdapter = {
  getRequiredCredentials: () => ['affiliate_id'],
  getRateLimit: () => ({ rpm: 15 }),
  async testConnection(creds) {
    if (!creds.affiliate_id) return { ok: false, httpStatus: 400, message: 'Missing Careerjet affiliate_id.' };
    const url = `https://public.api.careerjet.net/search?locale_code=en_GB&keywords=Project%20Manager&location=London&affid=${encodeURIComponent(creds.affiliate_id)}&user_ip=127.0.0.1&user_agent=${encodeURIComponent('PMJobsUK-Bot/1.0')}&pagesize=1`;
    const res = await fetchWithBackoff(url, {});
    if (!res.ok) return { ok: false, httpStatus: res.status, message: `Careerjet returned HTTP ${res.status}` };
    const json = await res.json();
    return { ok: true, httpStatus: res.status, message: 'Connected to Careerjet UK API.', sampleCount: json.hits ?? 0 };
  },
  async fetch(params, _cursor, creds, source) {
    const userIp = String(source.config?.user_ip || '127.0.0.1');
    const userAgent = String(source.config?.user_agent || 'PMJobsUK-Aggregator/1.0');
    const url = `https://public.api.careerjet.net/search?locale_code=en_GB&keywords=${encodeURIComponent(params.term)}&location=${encodeURIComponent(params.location)}&affid=${encodeURIComponent(creds.affiliate_id)}&user_ip=${encodeURIComponent(userIp)}&user_agent=${encodeURIComponent(userAgent)}&page=${params.page}&pagesize=25`;
    const res = await fetchWithBackoff(url, {});
    if (!res.ok) throw new Error(`Careerjet HTTP ${res.status}`);
    const json = await res.json();
    const items = Array.isArray(json.jobs) ? json.jobs : [];
    return { items, httpStatus: res.status, nextCursor: { page: params.page + 1 } };
  },
  normalise(raw) {
    const r = raw as Record<string, unknown>;
    return buildNormalisedFromFields({
      title: String(r.title || ''),
      company: String(r.company || ''),
      location: String(r.locations || 'United Kingdom'),
      description: String(r.description || ''),
      applyUrl: String(r.url || ''),
      externalId: String(r.url || ''),
      salaryMin: extractNumericRate(r.salary_min),
      salaryMax: extractNumericRate(r.salary_max),
      postedAt: typeof r.date === 'string' ? r.date : undefined,
    });
  },
};

const joobleAdapter: JobAdapter = {
  getRequiredCredentials: () => ['api_key'],
  getRateLimit: () => ({ rpm: 15 }),
  async testConnection(creds) {
    if (!creds.api_key) return { ok: false, httpStatus: 400, message: 'Missing Jooble api_key.' };
    const res = await fetchWithBackoff(`https://jooble.org/api/${encodeURIComponent(creds.api_key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords: 'Project Manager', location: 'London', page: '1' }),
    });
    if (!res.ok) return { ok: false, httpStatus: res.status, message: `Jooble returned HTTP ${res.status}` };
    const json = await res.json();
    return { ok: true, httpStatus: res.status, message: 'Connected to Jooble UK API.', sampleCount: json.totalCount ?? 0 };
  },
  async fetch(params, _cursor, creds) {
    const res = await fetchWithBackoff(`https://jooble.org/api/${encodeURIComponent(creds.api_key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keywords: params.term, location: params.location, page: String(params.page) }),
    });
    if (!res.ok) throw new Error(`Jooble HTTP ${res.status}`);
    const json = await res.json();
    const items = Array.isArray(json.jobs) ? json.jobs : [];
    return { items, httpStatus: res.status, nextCursor: { page: params.page + 1 } };
  },
  normalise(raw) {
    const r = raw as Record<string, unknown>;
    return buildNormalisedFromFields({
      title: String(r.title || ''),
      company: String(r.company || ''),
      location: String(r.location || 'United Kingdom'),
      description: String(r.snippet || ''),
      applyUrl: String(r.link || ''),
      externalId: String(r.id || r.link || ''),
      salaryMin: extractNumericRate(r.salary),
      rawType: String(r.type || ''),
      postedAt: typeof r.updated === 'string' ? r.updated : undefined,
    });
  },
};

const whatjobsAdapter: JobAdapter = {
  getRequiredCredentials: () => ['publisher_id'],
  getRateLimit: () => ({ rpm: 15 }),
  async testConnection(creds, source) {
    if (!creds.publisher_id) return { ok: false, httpStatus: 400, message: 'Missing WhatJobs publisher_id.' };
    const base = String(source.config?.endpoint_url || 'https://api.whatjobs.com/api/v1/jobs.json');
    const url = `${base}?publisher=${encodeURIComponent(creds.publisher_id)}&keyword=Project%20Manager&location=London&limit=1`;
    const res = await fetchWithBackoff(url, {});
    if (!res.ok) return { ok: false, httpStatus: res.status, message: `WhatJobs returned HTTP ${res.status}` };
    const json = await res.json();
    const items = extractItemsByPath(json, 'data');
    return { ok: true, httpStatus: res.status, message: 'Connected to WhatJobs API.', sampleCount: items.length };
  },
  async fetch(params, _cursor, creds, source) {
    const base = String(source.config?.endpoint_url || 'https://api.whatjobs.com/api/v1/jobs.json');
    const url = `${base}?publisher=${encodeURIComponent(creds.publisher_id)}&keyword=${encodeURIComponent(params.term)}&location=${encodeURIComponent(params.location)}&page=${params.page}&limit=25`;
    const res = await fetchWithBackoff(url, {});
    if (!res.ok) throw new Error(`WhatJobs HTTP ${res.status}`);
    const json = await res.json();
    return { items: extractItemsByPath(json, 'data'), httpStatus: res.status, nextCursor: { page: params.page + 1 } };
  },
  normalise(raw) {
    const r = raw as Record<string, unknown>;
    return buildNormalisedFromFields({
      title: String(r.title || r.jobtitle || ''),
      company: String(r.company || r.employer || ''),
      location: String(r.location || r.city || 'United Kingdom'),
      description: String(r.description || r.snippet || ''),
      applyUrl: String(r.url || r.link || ''),
      externalId: String(r.id || r.url || ''),
      salaryMin: extractNumericRate(r.salary_min || r.salary),
      salaryMax: extractNumericRate(r.salary_max),
      postedAt: typeof r.date === 'string' ? r.date : undefined,
    });
  },
};

const remotiveAdapter: JobAdapter = {
  getRequiredCredentials: () => [],
  getRateLimit: () => ({ rpm: 10 }),
  async testConnection() {
    const res = await fetchWithBackoff('https://remotive.com/api/remote-jobs?search=project%20manager&limit=2', {});
    if (!res.ok) return { ok: false, httpStatus: res.status, message: `Remotive returned HTTP ${res.status}` };
    const json = await res.json();
    const items = Array.isArray(json.jobs) ? json.jobs : [];
    return { ok: true, httpStatus: res.status, message: 'Connected to Remotive public API.', sampleCount: items.length };
  },
  async fetch(params) {
    if (params.page > 1) return { items: [], httpStatus: 200, nextCursor: { page: 1 } };
    const res = await fetchWithBackoff(
      `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(params.term)}&limit=40`,
      {}
    );
    if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
    const json = await res.json();
    const all = Array.isArray(json.jobs) ? json.jobs : [];
    const ukEligible = all.filter((j: Record<string, unknown>) => {
      const loc = String(j.candidate_required_location || '').toLowerCase();
      return loc.includes('uk') || loc.includes('united kingdom') || loc.includes('worldwide') || loc.includes('emea') || loc.includes('europe');
    });
    return { items: ukEligible, httpStatus: res.status, nextCursor: { page: 1 } };
  },
  normalise(raw) {
    const r = raw as Record<string, unknown>;
    const reqLoc = String(r.candidate_required_location || 'UK Remote');
    const location = reqLoc.toLowerCase().includes('uk') || reqLoc.toLowerCase().includes('united kingdom')
      ? reqLoc
      : `UK Remote (${reqLoc})`;
    return buildNormalisedFromFields({
      title: String(r.title || ''),
      company: String(r.company_name || ''),
      location,
      description: String(r.description || ''),
      applyUrl: String(r.url || ''),
      externalId: String(r.id || ''),
      rawType: String(r.job_type || ''),
      postedAt: typeof r.publication_date === 'string' ? r.publication_date : undefined,
    });
  },
};

const remoteOkAdapter: JobAdapter = {
  getRequiredCredentials: () => [],
  getRateLimit: () => ({ rpm: 6 }),
  async testConnection() {
    const res = await fetchWithBackoff('https://remoteok.com/api', {
      headers: { 'User-Agent': 'PMJobsUK/1.0' },
    });
    if (!res.ok) return { ok: false, httpStatus: res.status, message: `RemoteOK returned HTTP ${res.status}` };
    const json = await res.json();
    const items = Array.isArray(json) ? json.slice(1) : [];
    return { ok: true, httpStatus: res.status, message: 'Connected to RemoteOK public API.', sampleCount: items.length };
  },
  async fetch(params) {
    if (params.page > 1) return { items: [], httpStatus: 200, nextCursor: { page: 1 } };
    const res = await fetchWithBackoff('https://remoteok.com/api', {
      headers: { 'User-Agent': 'PMJobsUK/1.0' },
    });
    if (!res.ok) throw new Error(`RemoteOK HTTP ${res.status}`);
    const json = await res.json();
    const list = Array.isArray(json) ? json.slice(1) : [];
    const ukEligible = list.filter((j: Record<string, unknown>) => {
      const loc = String(j.location || '').toLowerCase();
      return !loc || loc.includes('uk') || loc.includes('united kingdom') || loc.includes('worldwide') || loc.includes('remote') || loc.includes('europe');
    });
    return { items: ukEligible.slice(0, 40), httpStatus: res.status, nextCursor: { page: 1 } };
  },
  normalise(raw) {
    const r = raw as Record<string, unknown>;
    const rawLoc = String(r.location || '');
    const location = rawLoc.toLowerCase().includes('uk') || rawLoc.toLowerCase().includes('united kingdom')
      ? rawLoc
      : 'UK Remote (Worldwide Eligible)';
    return buildNormalisedFromFields({
      title: String(r.position || r.title || ''),
      company: String(r.company || ''),
      location,
      description: String(r.description || ''),
      applyUrl: String(r.url || ''),
      externalId: String(r.id || r.slug || ''),
      salaryMin: extractNumericRate(r.salary_min),
      salaryMax: extractNumericRate(r.salary_max),
      postedAt: typeof r.date === 'string' ? r.date : undefined,
    });
  },
};

function makeConfigurableAdapter(): JobAdapter {
  return {
    getRequiredCredentials: () => [],
    getRateLimit: () => ({ rpm: 15 }),
    async testConnection(creds, source) {
      const url = String(source.config?.endpoint_url || '').trim();
      if (!url) return { ok: false, httpStatus: 400, message: 'Configure endpoint_url in source settings first.' };
      const headers: Record<string, string> = {};
      if (creds.api_key) headers['Authorization'] = `Bearer ${creds.api_key}`;
      const res = await fetchWithBackoff(url, { headers });
      if (!res.ok) return { ok: false, httpStatus: res.status, message: `Endpoint returned HTTP ${res.status}` };
      const text = await res.text();
      const items =
        source.adapter_type === 'generic_xml' || source.adapter_type === 'generic_rss'
          ? parseXmlItems(text, String(source.config?.item_tag || ''))
          : extractItemsByPath(JSON.parse(text), String(source.config?.items_path || ''));
      return { ok: true, httpStatus: res.status, message: 'Feed endpoint reachable.', sampleCount: items.length };
    },
    async fetch(params, _cursor, creds, source) {
      let url = String(source.config?.endpoint_url || '').trim();
      if (!url) throw new Error('endpoint_url is required for configurable source.');
      url = url
        .replace(/\{\{term\}\}/g, encodeURIComponent(params.term))
        .replace(/\{\{location\}\}/g, encodeURIComponent(params.location))
        .replace(/\{\{page\}\}/g, String(params.page));

      const headers: Record<string, string> = {};
      if (creds.api_key) headers['Authorization'] = `Bearer ${creds.api_key}`;
      const res = await fetchWithBackoff(url, { headers });
      if (!res.ok) throw new Error(`Feed HTTP ${res.status}`);
      const text = await res.text();
      const items =
        source.adapter_type === 'generic_xml' || source.adapter_type === 'generic_rss'
          ? parseXmlItems(text, String(source.config?.item_tag || ''))
          : extractItemsByPath(JSON.parse(text), String(source.config?.items_path || ''));
      return { items, httpStatus: res.status, nextCursor: { page: params.page + 1 } };
    },
    normalise(raw, source) {
      const m = source.field_mapping || {};
      const getField = (mapped: string | undefined, fallbacks: string[]): string => {
        if (mapped) {
          const v = getByPath(raw, mapped);
          if (v !== undefined && v !== null) return String(v);
        }
        for (const fb of fallbacks) {
          const v = getByPath(raw, fb);
          if (v !== undefined && v !== null) return String(v);
        }
        return '';
      };

      return buildNormalisedFromFields({
        title: getField(m.title, ['title', 'jobTitle', 'position', 'name']),
        company: getField(m.company, ['company', 'company_name', 'employer', 'author']),
        location: getField(m.location, ['location', 'city', 'region']) || 'United Kingdom',
        description: getField(m.description, ['description', 'summary', 'content', 'snippet']),
        applyUrl: getField(m.apply_url, ['apply_url', 'url', 'link', 'redirect_url']),
        externalId: getField(m.external_id, ['id', 'guid', 'external_id', 'url', 'link']),
        salaryMin: extractNumericRate(getField(m.salary_min, ['salary_min', 'salaryMin'])),
        salaryMax: extractNumericRate(getField(m.salary_max, ['salary_max', 'salaryMax'])),
        postedAt: getField(m.posted_at, ['posted_at', 'pubDate', 'published', 'date']) || undefined,
      });
    },
  };
}

const genericAdapter = makeConfigurableAdapter();

export const ADAPTERS: Record<string, JobAdapter> = {
  reed: reedAdapter,
  adzuna: adzunaAdapter,
  careerjet: careerjetAdapter,
  jooble: joobleAdapter,
  whatjobs: whatjobsAdapter,
  remotive: remotiveAdapter,
  remoteok: remoteOkAdapter,
  joblookup: genericAdapter,
  generic_json: genericAdapter,
  generic_xml: genericAdapter,
  generic_rss: genericAdapter,
};

// ------------------------------------------------------------------------------
// Keyword & UK Location Filtering (whole-word, UK include overrides exclude)
// ------------------------------------------------------------------------------

function matchRule(text: string, rule: KeywordRuleRow): boolean {
  if (!rule.pattern) return false;
  try {
    if (rule.is_regex) {
      return new RegExp(rule.pattern, 'i').test(text);
    }
    const escaped = rule.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
  } catch {
    return false;
  }
}

export function passesKeywordAndLocationRules(
  job: NormalisedJob,
  rules: KeywordRuleRow[]
): { ok: boolean; reason?: string } {
  const active = rules.filter((r) => r.is_active);
  const blacklist = active.filter((r) => r.rule_type === 'blacklist');
  const whitelist = active.filter((r) => r.rule_type === 'whitelist');
  const ukIncludes = active.filter((r) => r.rule_type === 'uk_location_include');
  const ukExcludes = active.filter((r) => r.rule_type === 'uk_location_exclude');

  for (const r of blacklist) {
    if (matchRule(job.title, r)) {
      return { ok: false, reason: `title_blacklist:${r.pattern}` };
    }
  }

  if (whitelist.length > 0 && !whitelist.some((r) => matchRule(job.title, r))) {
    return { ok: false, reason: 'title_not_in_whitelist' };
  }

  const locText = `${job.location} ${job.region}`;
  const matchedUkInclude = ukIncludes.some((r) => matchRule(locText, r));
  if (!matchedUkInclude) {
    for (const r of ukExcludes) {
      if (matchRule(locText, r)) {
        return { ok: false, reason: `location_exclude:${r.pattern}` };
      }
    }
  }

  return { ok: true };
}

export async function loadSourceCredentials(
  supabaseAdmin: SupabaseClient,
  sourceId: string
): Promise<Record<string, string>> {
  const { data } = await supabaseAdmin
    .from('api_credentials')
    .select('key_name, encrypted_value')
    .eq('source_id', sourceId);

  const out: Record<string, string> = {};
  for (const row of data || []) {
    try {
      out[row.key_name] = await decryptSecret(row.encrypted_value);
    } catch {
      // Skip corrupted credentials cleanly
    }
  }
  return out;
}

export async function ingestSingleSource(
  supabaseAdmin: SupabaseClient,
  source: JobSourceRow,
  rules: KeywordRuleRow[]
): Promise<{
  runId: string;
  fetched: number;
  inserted: number;
  duplicates: number;
  rejected: number;
  errors: number;
  httpStatus: number;
}> {
  const startedMs = Date.now();
  const adapter = ADAPTERS[source.adapter_type];
  if (!adapter) {
    throw new Error(`Unsupported adapter_type: ${source.adapter_type}`);
  }

  const { data: runRow } = await supabaseAdmin
    .from('fetch_runs')
    .insert({ source_id: source.id, status: 'running' })
    .select('id')
    .single();
  const runId = runRow?.id as string;

  const creds = await loadSourceCredentials(supabaseAdmin, source.id);
  const terms = source.search_terms?.length ? source.search_terms : ['Project Manager'];
  const locs = source.locations?.length ? source.locations : ['United Kingdom'];

  const cursorTermIdx = Number(source.cursor_state?.termIndex || 0) % terms.length;
  const cursorLocIdx = Number(source.cursor_state?.locIndex || 0) % locs.length;
  const term = terms[cursorTermIdx];
  const loc = locs[cursorLocIdx];
  const maxPages = Math.min(source.max_pages_per_run || 2, 3);

  let fetched = 0;
  let inserted = 0;
  let duplicates = 0;
  let rejected = 0;
  let errors = 0;
  let lastHttpStatus = 200;
  const logsToWrite: Array<{ run_id: string; source_id: string; level: string; message: string; details: Record<string, unknown> }> = [];

  try {
    for (let page = 1; page <= maxPages; page++) {
      const result = await adapter.fetch({ term, location: loc, page }, source.cursor_state || {}, creds, source);
      lastHttpStatus = result.httpStatus;
      fetched += result.items.length;

      for (const rawItem of result.items) {
        const norm = adapter.normalise(rawItem, source);
        if (!norm) {
          rejected += 1;
          continue;
        }

        const check = passesKeywordAndLocationRules(norm, rules);
        if (!check.ok) {
          rejected += 1;
          continue;
        }

        const dedupeHash = await sha256Hex(
          `${norm.title.toLowerCase().trim()}|${norm.company.toLowerCase().trim()}|${norm.location.toLowerCase().trim()}`
        );

        const { data: existing } = await supabaseAdmin
          .from('jobs')
          .select('id')
          .or(`dedupe_hash.eq.${dedupeHash},and(source_id.eq.${source.id},external_id.eq.${norm.external_id})`)
          .maybeSingle();

        if (existing) {
          duplicates += 1;
          continue;
        }

        const slug = `${slugify(norm.title)}-${dedupeHash.slice(0, 8)}`;
        const { error: insertErr } = await supabaseAdmin.from('jobs').insert({
          title: norm.title,
          slug,
          company: norm.company,
          location: norm.location,
          region: norm.region,
          postcode_area: norm.postcode_area,
          remote_type: norm.remote_type,
          job_type: norm.job_type,
          salary_min: norm.salary_min,
          salary_max: norm.salary_max,
          day_rate_min: norm.day_rate_min,
          day_rate_max: norm.day_rate_max,
          ir35_status: norm.ir35_status,
          sector: norm.sector,
          methodology_tags: norm.methodology_tags,
          description: norm.description,
          apply_url: norm.apply_url,
          source_id: source.id,
          external_id: norm.external_id,
          dedupe_hash: dedupeHash,
          posted_at: norm.posted_at,
          is_active: true,
          posting_status: 'published',
          apply_method: 'external_url',
        });

        if (insertErr) {
          if (insertErr.code === '23505') {
            duplicates += 1;
          } else {
            errors += 1;
            logsToWrite.push({
              run_id: runId,
              source_id: source.id,
              level: 'error',
              message: insertErr.message,
              details: { title: norm.title },
            });
          }
        } else {
          inserted += 1;
        }
      }

      if (result.items.length < 10) break;
    }

    const nextLocIdx = (cursorLocIdx + 1) % locs.length;
    const nextTermIdx = nextLocIdx === 0 ? (cursorTermIdx + 1) % terms.length : cursorTermIdx;

    logsToWrite.push({
      run_id: runId,
      source_id: source.id,
      level: 'info',
      message: `Processed "${term}" in "${loc}": ${inserted} new, ${duplicates} duplicates, ${rejected} filtered.`,
      details: { term, loc, fetched, inserted, duplicates, rejected },
    });

    await supabaseAdmin
      .from('job_sources')
      .update({
        status: 'connected',
        last_run_at: new Date().toISOString(),
        last_success_at: new Date().toISOString(),
        last_error: null,
        jobs_added_today: inserted,
        cursor_state: { termIndex: nextTermIdx, locIndex: nextLocIdx },
      })
      .eq('id', source.id);

    await supabaseAdmin
      .from('fetch_runs')
      .update({
        status: errors > 0 ? 'partial' : 'completed',
        fetched_count: fetched,
        new_count: inserted,
        duplicate_count: duplicates,
        rejected_count: rejected,
        error_count: errors,
        duration_ms: Date.now() - startedMs,
        http_status: lastHttpStatus,
        finished_at: new Date().toISOString(),
      })
      .eq('id', runId);
  } catch (err) {
    errors += 1;
    const msg = err instanceof Error ? err.message : 'Unknown ingestion failure.';
    logsToWrite.push({
      run_id: runId,
      source_id: source.id,
      level: 'error',
      message: msg,
      details: { term, loc },
    });

    await supabaseAdmin
      .from('job_sources')
      .update({
        status: 'error',
        last_run_at: new Date().toISOString(),
        last_error: msg,
      })
      .eq('id', source.id);

    await supabaseAdmin
      .from('fetch_runs')
      .update({
        status: 'failed',
        fetched_count: fetched,
        new_count: inserted,
        duplicate_count: duplicates,
        rejected_count: rejected,
        error_count: errors,
        duration_ms: Date.now() - startedMs,
        http_status: lastHttpStatus,
        finished_at: new Date().toISOString(),
      })
      .eq('id', runId);
  }

  if (logsToWrite.length > 0) {
    await supabaseAdmin.from('fetch_logs').insert(logsToWrite);
  }

  return { runId, fetched, inserted, duplicates, rejected, errors, httpStatus: lastHttpStatus };
}
