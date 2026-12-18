import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { unzipSync, strFromU8 } from 'https://esm.sh/fflate@0.8.2';
import { getDocumentProxy } from 'https://esm.sh/unpdf@0.12.1';
import { z } from 'https://esm.sh/zod@3.24.2';
import { decryptSecret } from './crypto.ts';
import { getSettingBoolean, getSettingNumber } from './email.ts';

export const MAX_CV_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_PAGES = 15;
export const MAX_EXTRACTED_CHARS = 40000;
export const MIN_TEXT_CHARS = 200;

export const ParsedCvSchema = z.object({
  full_name: z.string().max(140).default(''),
  email: z.string().max(160).default(''),
  phone: z.string().max(40).default(''),
  location: z.string().max(120).default(''),
  postcode_area: z.string().max(12).default(''),
  headline: z.string().max(200).default(''),
  current_title: z.string().max(140).default(''),
  years_experience: z.number().int().min(0).max(60).nullable().default(null),
  skills: z.array(z.string().max(80)).max(50).default([]),
  certifications: z.array(z.string().max(120)).max(30).default([]),
  methodologies: z.array(z.string().max(60)).max(20).default([]),
  sectors: z.array(z.string().max(80)).max(20).default([]),
  summary: z.string().max(2000).default(''),
  employment_history: z
    .array(
      z.object({
        title: z.string().max(160).default(''),
        company: z.string().max(160).default(''),
        start: z.string().max(40).default(''),
        end: z.string().max(40).default(''),
        bullets: z.array(z.string().max(500)).max(15).default([]),
      })
    )
    .max(20)
    .default([]),
  education: z
    .array(
      z.object({
        institution: z.string().max(160).default(''),
        qualification: z.string().max(200).default(''),
        year: z.string().max(30).default(''),
      })
    )
    .max(15)
    .default([]),
});

export type ParsedCvData = z.infer<typeof ParsedCvSchema>;

export type DetectedCvType = 'pdf' | 'docx';

function isPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  return (
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

function isZipMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

export function detectCvFileType(bytes: Uint8Array): {
  type: DetectedCvType;
  docxEntries?: Record<string, Uint8Array>;
} {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_CV_BYTES) {
    throw new Error('CV file exceeds the 5MB limit or is empty.');
  }

  if (isPdfMagicBytes(bytes)) {
    return { type: 'pdf' };
  }

  if (isZipMagicBytes(bytes)) {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes);
    } catch {
      throw new Error('Uploaded file is a corrupted archive and cannot be opened as DOCX.');
    }
    if (!entries['word/document.xml']) {
      throw new Error('Uploaded archive is not a valid Word DOCX file (missing word/document.xml).');
    }
    return { type: 'docx', docxEntries: entries };
  }

  throw new Error('Unsupported file format. Only valid PDF and DOCX files are accepted.');
}

function decodeBasicXmlEntities(text: string): string {
  return text
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : ' ';
    });
}

function cleanExtractedText(raw: string): string {
  const normalized = raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return normalized.slice(0, MAX_EXTRACTED_CHARS);
}

export async function extractTextFromCvBytes(bytes: Uint8Array): Promise<{
  detectedType: DetectedCvType;
  text: string;
}> {
  const detection = detectCvFileType(bytes);

  if (detection.type === 'docx' && detection.docxEntries) {
    const docXml = strFromU8(detection.docxEntries['word/document.xml']);
    const headerXmls = Object.keys(detection.docxEntries)
      .filter((k) => /^word\/header\d*\.xml$/.test(k))
      .map((k) => strFromU8(detection.docxEntries![k]));

    const combinedXml = [...headerXmls, docXml].join('\n');
    const withBreaks = combinedXml
      .replace(/<\/w:p>/g, '\n')
      .replace(/<\/w:tr>/g, '\n')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<w:tab[^>]*\/>/g, ' ');
    const stripped = decodeBasicXmlEntities(withBreaks.replace(/<[^>]+>/g, ' '));
    return {
      detectedType: 'docx',
      text: cleanExtractedText(stripped),
    };
  }

  // PDF text extraction (max 15 pages)
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
    const pageLimit = Math.min(pdf.numPages, MAX_PDF_PAGES);
    const pages: string[] = [];

    for (let pageNum = 1; pageNum <= pageLimit; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const strings = content.items
        .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
        .filter(Boolean);
      pages.push(strings.join(' '));
    }

    return {
      detectedType: 'pdf',
      text: cleanExtractedText(pages.join('\n\n')),
    };
  } catch {
    throw new Error('Could not extract text from PDF. Ensure the file is not password-protected or corrupted.');
  } finally {
    if (pdf && typeof pdf.destroy === 'function') {
      try {
        await pdf.destroy();
      } catch {
        // Ignore cleanup failure
      }
    }
  }
}

const KNOWN_METHODOLOGIES = [
  'PRINCE2',
  'Agile',
  'Scrum',
  'Kanban',
  'SAFe',
  'APM PFQ/PMQ',
  'Waterfall',
  'MSP',
  'ITIL',
  'Hybrid',
  'Lean Six Sigma',
];

const KNOWN_SECTORS = [
  'Financial Services',
  'Public Sector & Gov',
  'Technology & SaaS',
  'Healthcare & NHS',
  'Construction & Infrastructure',
  'Defence & Aerospace',
  'Energy & Utilities',
  'Retail & E-Commerce',
  'Telecoms',
  'Consultancy',
];

const SECTOR_KEYWORDS: Array<[string, string[]]> = [
  ['Financial Services', ['banking', 'fintech', 'fca', 'insurance', 'payments', 'wealth', 'hsbc', 'barclays', 'lloyds', 'natwest']],
  ['Public Sector & Gov', ['civil service', 'gds', 'cabinet office', 'hmrc', 'home office', 'local authority', 'council', 'central government', 'public sector']],
  ['Technology & SaaS', ['saas', 'cloud', 'software', 'aws', 'azure', 'digital transformation', 'devops', 'api']],
  ['Healthcare & NHS', ['nhs', 'clinical', 'hospital', 'trust', 'epr', 'pharma', 'life sciences', 'healthcare']],
  ['Construction & Infrastructure', ['infrastructure', 'rail', 'network rail', 'hs2', 'highways', 'construction', 'civil engineering', 'nec3', 'nec4']],
  ['Defence & Aerospace', ['defence', 'defense', 'mod ', 'ministry of defence', 'aerospace', 'bae']],
  ['Energy & Utilities', ['energy', 'utilities', 'national grid', 'ofgem', 'renewables', 'nuclear', 'water']],
  ['Retail & E-Commerce', ['retail', 'ecommerce', 'e-commerce', 'epos', 'omnichannel', 'supply chain']],
  ['Telecoms', ['telecom', 'bt ', 'vodafone', '5g', 'fibre', 'network rollout']],
  ['Consultancy', ['consultancy', 'consulting', 'deloitte', 'pwc', 'kpmg', 'ey ', 'accenture', 'capgemini']],
];

const UK_CITY_LIST = [
  'London',
  'Manchester',
  'Birmingham',
  'Leeds',
  'Edinburgh',
  'Glasgow',
  'Bristol',
  'Liverpool',
  'Sheffield',
  'Newcastle',
  'Cardiff',
  'Belfast',
  'Nottingham',
  'Cambridge',
  'Oxford',
  'Reading',
  'Milton Keynes',
  'Brighton',
  'Southampton',
  'York',
  'Aberdeen',
  'Swansea',
  'Leicester',
  'Coventry',
];

const PM_SKILLS_LEXICON = [
  'RAID',
  'Stakeholder Management',
  'Budgeting',
  'Forecasting',
  'Risk Management',
  'Change Control',
  'Business Case',
  'Benefits Realisation',
  'Governance',
  'PMO',
  'MS Project',
  'Jira',
  'Confluence',
  'Azure DevOps',
  'Smartsheet',
  'Vendor Management',
  'Procurement',
  'Cutover',
  'UAT',
  'Data Migration',
  'Resource Planning',
  'Critical Path',
  'Earned Value Management',
  'CapEx',
  'OpEx',
  'IR35',
  'NEC4',
  'GDPR',
];

function extractSections(text: string): {
  employmentHistory: ParsedCvData['employment_history'];
  education: ParsedCvData['education'];
} {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let mode: 'none' | 'experience' | 'education' = 'none';
  const expLines: string[] = [];
  const eduLines: string[] = [];

  for (const line of lines) {
    const clean = line.toLowerCase().replace(/[:\-–—]+$/, '').trim();
    if (/^(experience|employment history|work history|career history|professional experience)$/.test(clean)) {
      mode = 'experience';
      continue;
    }
    if (/^(education|qualifications|academic|academic background)$/.test(clean)) {
      mode = 'education';
      continue;
    }
    if (/^(skills|certifications|references|interests|hobbies|summary|profile)$/.test(clean)) {
      mode = 'none';
      continue;
    }
    if (mode === 'experience' && expLines.length < 25) {
      expLines.push(line);
    } else if (mode === 'education' && eduLines.length < 12) {
      eduLines.push(line);
    }
  }

  const employmentHistory: ParsedCvData['employment_history'] = [];
  let currentRole: ParsedCvData['employment_history'][number] | null = null;
  for (const line of expLines) {
    if (/^[•\-*]/.test(line) && currentRole) {
      if (currentRole.bullets.length < 6) {
        currentRole.bullets.push(line.replace(/^[•\-*\s]+/, '').slice(0, 400));
      }
      continue;
    }
    if (/(20\d{2}|19\d{2}|present)/i.test(line) || /manager|lead|director|analyst|consultant|coordinator/i.test(line)) {
      if (currentRole) employmentHistory.push(currentRole);
      const dateMatch = line.match(/((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+)?(19|20)\d{2}\s*[–\-to]+\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+)?((?:19|20)\d{2}|Present|Current)/i);
      currentRole = {
        title: line.slice(0, 140),
        company: '',
        start: dateMatch ? dateMatch[0].split(/[–\-]|to/i)[0].trim().slice(0, 40) : '',
        end: dateMatch ? (dateMatch[0].split(/[–\-]|to/i)[1] ?? '').trim().slice(0, 40) : '',
        bullets: [],
      };
    } else if (currentRole && currentRole.bullets.length < 6) {
      currentRole.bullets.push(line.slice(0, 400));
    }
  }
  if (currentRole) employmentHistory.push(currentRole);

  const education: ParsedCvData['education'] = eduLines.slice(0, 5).map((line) => {
    const yearMatch = line.match(/\b(19|20)\d{2}\b/);
    return {
      institution: line.slice(0, 140),
      qualification: '',
      year: yearMatch ? yearMatch[0] : '',
    };
  });

  return {
    employmentHistory: employmentHistory.slice(0, 8),
    education,
  };
}

export async function runDeterministicParser(
  supabaseAdmin: SupabaseClient,
  text: string
): Promise<{ data: ParsedCvData; confidence: number }> {
  const lower = text.toLowerCase();

  const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = text.match(/(?:\+44\s?7\d{3}|\(?07\d{3}\)?|\+44\s?1\d{3}|\+44\s?2\d{2}|0[12]\d{2,3})[\s\-]?\d{3}[\s\-]?\d{3,4}/);
  const postcodeMatch = text.match(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*\d[A-Z]{2}\b/i);

  let location = '';
  for (const city of UK_CITY_LIST) {
    if (new RegExp(`\\b${city}\\b`, 'i').test(text)) {
      location = city;
      break;
    }
  }

  const yearsMatch = text.match(/\b(\d{1,2})\+?\s+years?(?:\s+of)?\s+(?:experience|delivery|project)/i);
  const yearsExp = yearsMatch ? Math.min(Number.parseInt(yearsMatch[1], 10), 60) : null;

  const { data: certRows } = await supabaseAdmin
    .from('certifications')
    .select('name, slug')
    .eq('is_active', true);

  const matchedCerts = new Set<string>();
  for (const row of certRows ?? []) {
    const cleanName = row.name.replace(/\([^)]*\)/g, '').trim().toLowerCase();
    if (cleanName && lower.includes(cleanName)) {
      matchedCerts.add(row.name);
    }
  }
  const certRegexPairs: Array<[RegExp, string]> = [
    [/\bprince2\s*practitioner\b/i, 'PRINCE2 Practitioner (7th Edition)'],
    [/\bprince2\s*foundation\b/i, 'PRINCE2 Foundation (7th Edition)'],
    [/\bprince2\s*agile\b/i, 'PRINCE2 Agile Practitioner'],
    [/\bapm\s*pmq\b/i, 'APM Project Management Qualification (PMQ)'],
    [/\bapm\s*pfq\b/i, 'APM Project Fundamentals Qualification (PFQ)'],
    [/\bchpp\b/i, 'Chartered Project Professional (ChPP)'],
    [/\bmsp\s*practitioner\b/i, 'Managing Successful Programmes (MSP) Practitioner'],
    [/\bpmp\b/i, 'Project Management Professional (PMP)'],
    [/\bcapm\b/i, 'Certified Associate in Project Management (CAPM)'],
    [/\bagilepm\b/i, 'AgilePM Practitioner'],
    [/\bpsm\s*i\b/i, 'Professional Scrum Master I (PSM I)'],
    [/\bcsm\b/i, 'Certified ScrumMaster (CSM)'],
    [/\bsafe\b/i, 'Leading SAFe (SAFe Agilist)'],
    [/\bitil\b/i, 'ITIL 4 Foundation'],
  ];
  for (const [rx, label] of certRegexPairs) {
    if (rx.test(text)) matchedCerts.add(label);
  }

  const methodologies = KNOWN_METHODOLOGIES.filter((m) =>
    new RegExp(`\\b${m.replace('/', '|')}\\b`, 'i').test(text)
  );

  const sectors = KNOWN_SECTORS.filter((sector) => {
    const entry = SECTOR_KEYWORDS.find(([name]) => name === sector);
    if (!entry) return false;
    return entry[1].some((kw) => lower.includes(kw));
  });

  const skills = PM_SKILLS_LEXICON.filter((skill) =>
    new RegExp(`\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)
  );

  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 2 && l.length <= 90);

  let fullName = '';
  for (const line of lines.slice(0, 5)) {
    if (!line.includes('@') && !/\d{4,}/.test(line) && /^[A-Za-z][A-Za-z\s.'-]{2,50}$/.test(line)) {
      fullName = line;
      break;
    }
  }

  const titleMatch = text.match(
    /\b(Senior\s+Programme\s+Manager|Programme\s+Manager|Programme\s+Director|Senior\s+Project\s+Manager|IT\s+Project\s+Manager|Delivery\s+Manager|Project\s+Manager|PMO\s+Lead|PMO\s+Manager|PMO\s+Analyst|Scrum\s+Master|Agile\s+Coach|Project\s+Coordinator)\b/i
  );

  const { employmentHistory, education } = extractSections(text);

  const parsed = ParsedCvSchema.parse({
    full_name: fullName,
    email: emailMatch ? emailMatch[0].toLowerCase() : '',
    phone: phoneMatch ? phoneMatch[0].trim() : '',
    location,
    postcode_area: postcodeMatch ? postcodeMatch[1].toUpperCase() : '',
    headline: titleMatch ? titleMatch[0] : '',
    current_title: titleMatch ? titleMatch[0] : '',
    years_experience: yearsExp,
    skills,
    certifications: Array.from(matchedCerts),
    methodologies,
    sectors,
    summary: lines.slice(1, 5).join(' ').slice(0, 600),
    employment_history: employmentHistory,
    education,
  });

  let score = 0.35;
  if (parsed.email) score += 0.1;
  if (parsed.full_name) score += 0.08;
  if (parsed.current_title) score += 0.1;
  if (parsed.skills.length > 0) score += 0.08;
  if (parsed.certifications.length > 0) score += 0.07;
  if (parsed.employment_history.length > 0) score += 0.07;

  return { data: parsed, confidence: Math.min(0.75, Number(score.toFixed(2))) };
}

interface AiSettingsConfig {
  enabled: boolean;
  endpoint: string;
  model: string;
  apiKey: string;
  promptTemplate: string;
}

async function loadAiConfig(supabaseAdmin: SupabaseClient): Promise<AiSettingsConfig> {
  const aiParsingEnabled = await getSettingBoolean(supabaseAdmin, 'ai_cv_parsing_enabled', true);
  if (!aiParsingEnabled) {
    return { enabled: false, endpoint: '', model: '', apiKey: '', promptTemplate: '' };
  }

  const keys = ['ai_endpoint', 'ai_model', 'ai_api_key', 'ai_cv_parser_prompt', 'ai_config'];
  const { data } = await supabaseAdmin
    .from('settings')
    .select('key, value, is_secret, encrypted_value')
    .in('key', keys);

  const map = new Map((data ?? []).map((r) => [r.key, r]));
  const combined =
    map.get('ai_config')?.value && typeof map.get('ai_config')?.value === 'object'
      ? (map.get('ai_config')?.value as Record<string, unknown>)
      : {};

  const endpointRaw =
    (typeof map.get('ai_endpoint')?.value === 'string' ? map.get('ai_endpoint')?.value : '') ||
    (typeof combined.endpoint === 'string' ? combined.endpoint : '');
  const model =
    (typeof map.get('ai_model')?.value === 'string' ? map.get('ai_model')?.value : '') ||
    (typeof combined.model === 'string' ? combined.model : '') ||
    'gpt-4o-mini';
  const promptTemplate =
    typeof map.get('ai_cv_parser_prompt')?.value === 'string'
      ? map.get('ai_cv_parser_prompt')?.value
      : '';

  let apiKey = '';
  const keyRow = map.get('ai_api_key');
  if (keyRow?.encrypted_value) {
    try {
      apiKey = await decryptSecret(keyRow.encrypted_value);
    } catch {
      apiKey = '';
    }
  }

  const endpoint = endpointRaw.trim().replace(/\/+$/, '');
  const isHttps = endpoint.startsWith('https://');

  return {
    enabled: Boolean(aiParsingEnabled && isHttps && apiKey && model),
    endpoint,
    model: model.trim(),
    apiKey: apiKey.trim(),
    promptTemplate,
  };
}

async function runAiStructuredParser(
  config: AiSettingsConfig,
  cvText: string
): Promise<ParsedCvData | null> {
  if (!config.enabled) return null;

  const url = config.endpoint.endsWith('/chat/completions')
    ? config.endpoint
    : `${config.endpoint}/chat/completions`;

  const systemPrompt =
    config.promptTemplate.trim() ||
    'You extract structured UK Project Management CV data into strict JSON. Return ONLY valid JSON matching keys: full_name, email, phone, location, postcode_area, headline, current_title, years_experience (integer or null), skills (string[]), certifications (string[]), methodologies (string[]), sectors (string[]), summary, employment_history ([{title, company, start, end, bullets[]}]), education ([{institution, qualification, year}]). Never invent facts not present in the CV.';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 22000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: cvText.slice(0, 24000) },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const payload = await res.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) return null;

    const jsonText = content.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const rawObj = JSON.parse(jsonText);
    const validated = ParsedCvSchema.safeParse(rawObj);
    if (!validated.success) return null;

    return validated.data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function parseCvDocument(
  supabaseAdmin: SupabaseClient,
  bytes: Uint8Array
): Promise<{
  parseStatus: 'parsed' | 'needs_ocr';
  parseMethod: 'ai_structured' | 'regex_fallback' | 'text_layer';
  parseConfidence: number;
  rawText: string;
  parsedData: ParsedCvData | null;
  parseError: string;
}> {
  const { text } = await extractTextFromCvBytes(bytes);

  if (text.length < MIN_TEXT_CHARS) {
    return {
      parseStatus: 'needs_ocr',
      parseMethod: 'text_layer',
      parseConfidence: 0,
      rawText: text,
      parsedData: null,
      parseError:
        'This file appears to be a scanned PDF or contains fewer than 200 readable characters. Please upload a text-based PDF or DOCX CV.',
    };
  }

  const aiConfig = await loadAiConfig(supabaseAdmin);
  const aiParsed = await runAiStructuredParser(aiConfig, text);
  if (aiParsed) {
    return {
      parseStatus: 'parsed',
      parseMethod: 'ai_structured',
      parseConfidence: 0.9,
      rawText: text,
      parsedData: aiParsed,
      parseError: '',
    };
  }

  const fallback = await runDeterministicParser(supabaseAdmin, text);
  return {
    parseStatus: 'parsed',
    parseMethod: 'regex_fallback',
    parseConfidence: fallback.confidence,
    rawText: text,
    parsedData: fallback.data,
    parseError: '',
  };
}

function mergeArrayField(existing: unknown, incoming: string[], locked: boolean): string[] {
  const base = Array.isArray(existing) ? existing.map(String).filter(Boolean) : [];
  if (locked) return base;
  if (base.length > 0) return base;
  return incoming;
}

export async function upsertCandidateFromParsedCv(
  supabaseAdmin: SupabaseClient,
  options: {
    cvRow: {
      id: string;
      user_id: string | null;
      candidate_id: string | null;
    };
    parsed: ParsedCvData;
    sourceOverride?: 'self_signup' | 'admin_upload';
    actorId?: string | null;
  }
): Promise<string | null> {
  const { cvRow, parsed, sourceOverride, actorId } = options;

  let existing: Record<string, unknown> | null = null;

  if (cvRow.candidate_id) {
    const { data } = await supabaseAdmin
      .from('candidates')
      .select('*')
      .eq('id', cvRow.candidate_id)
      .maybeSingle();
    existing = data;
  }

  if (!existing && cvRow.user_id) {
    const { data } = await supabaseAdmin
      .from('candidates')
      .select('*')
      .eq('user_id', cvRow.user_id)
      .maybeSingle();
    existing = data;
  }

  if (!existing && parsed.email) {
    const { data } = await supabaseAdmin
      .from('candidates')
      .select('*')
      .ilike('email', parsed.email.trim())
      .maybeSingle();
    existing = data;
  }

  if (!existing && parsed.phone && sourceOverride === 'admin_upload') {
    const { data } = await supabaseAdmin
      .from('candidates')
      .select('*')
      .eq('phone', parsed.phone.trim())
      .maybeSingle();
    existing = data;
  }

  // If the CV pointed to a blank placeholder candidate from admin bulk upload,
  // check whether an existing candidate already owns the parsed email/phone and merge cleanly.
  let stalePlaceholderId: string | null = null;
  if (
    existing &&
    sourceOverride === 'admin_upload' &&
    !existing.user_id &&
    !(typeof existing.email === 'string' && existing.email.trim()) &&
    !(typeof existing.full_name === 'string' && existing.full_name.trim())
  ) {
    let matchedExisting: Record<string, unknown> | null = null;
    if (parsed.email) {
      const { data } = await supabaseAdmin
        .from('candidates')
        .select('*')
        .ilike('email', parsed.email.trim())
        .neq('id', existing.id as string)
        .maybeSingle();
      matchedExisting = data;
    }
    if (!matchedExisting && parsed.phone) {
      const { data } = await supabaseAdmin
        .from('candidates')
        .select('*')
        .eq('phone', parsed.phone.trim())
        .neq('id', existing.id as string)
        .maybeSingle();
      matchedExisting = data;
    }
    if (matchedExisting) {
      stalePlaceholderId = existing.id as string;
      existing = matchedExisting;
    }
  }

  const retentionDays = await getSettingNumber(supabaseAdmin, 'cv_retention_days', 365);
  const retentionUntil = new Date(Date.now() + retentionDays * 86400 * 1000).toISOString();

  if (existing) {
    const existingParsedProfile =
      existing.parsed_profile && typeof existing.parsed_profile === 'object'
        ? (existing.parsed_profile as Record<string, unknown>)
        : {};
    const locked = new Set(
      Array.isArray(existingParsedProfile.manually_edited_fields)
        ? existingParsedProfile.manually_edited_fields.map(String)
        : []
    );

    const pickText = (field: string, incoming: string): string => {
      const current = typeof existing?.[field] === 'string' ? (existing[field] as string).trim() : '';
      if (locked.has(field) || current) return (existing?.[field] as string) ?? '';
      return incoming;
    };

    const pickNullableNumber = (field: string, incoming: number | null): number | null => {
      const current = existing?.[field];
      if (locked.has(field) || (typeof current === 'number' && !Number.isNaN(current))) {
        return (current as number | null) ?? null;
      }
      return incoming;
    };

    const nextParsedProfile = {
      ...existingParsedProfile,
      employment_history: locked.has('employment_history')
        ? existingParsedProfile.employment_history ?? []
        : parsed.employment_history,
      education: locked.has('education')
        ? existingParsedProfile.education ?? []
        : parsed.education,
    };

    const updates: Record<string, unknown> = {
      full_name: pickText('full_name', parsed.full_name),
      email:
        typeof existing.email === 'string' && existing.email.trim()
          ? existing.email
          : parsed.email || null,
      phone: pickText('phone', parsed.phone),
      location: pickText('location', parsed.location),
      postcode_area: pickText('postcode_area', parsed.postcode_area),
      headline: pickText('headline', parsed.headline),
      current_title: pickText('current_title', parsed.current_title),
      years_experience: pickNullableNumber('years_experience', parsed.years_experience),
      skills: mergeArrayField(existing.skills, parsed.skills, locked.has('skills')),
      certifications: mergeArrayField(
        existing.certifications,
        parsed.certifications,
        locked.has('certifications')
      ),
      methodologies: mergeArrayField(
        existing.methodologies,
        parsed.methodologies,
        locked.has('methodologies')
      ),
      sectors: mergeArrayField(existing.sectors, parsed.sectors, locked.has('sectors')),
      summary: pickText('summary', parsed.summary),
      parsed_profile: nextParsedProfile,
      last_activity_at: new Date().toISOString(),
    };

    if (!existing.user_id && cvRow.user_id) {
      updates.user_id = cvRow.user_id;
    }

    await supabaseAdmin.from('candidates').update(updates).eq('id', existing.id as string);
    if (stalePlaceholderId) {
      await supabaseAdmin
        .from('cvs')
        .update({ candidate_id: existing.id as string })
        .eq('id', cvRow.id);
      await supabaseAdmin.from('candidates').delete().eq('id', stalePlaceholderId);
    }
    return existing.id as string;
  }

  let profileFallbackEmail = '';
  let profileFallbackName = '';
  if (cvRow.user_id) {
    const { data: prof } = await supabaseAdmin
      .from('profiles')
      .select('email, full_name')
      .eq('id', cvRow.user_id)
      .maybeSingle();
    profileFallbackEmail = prof?.email ?? '';
    profileFallbackName = prof?.full_name ?? '';
  }

  const candidateEmail = (profileFallbackEmail || parsed.email || '').trim().toLowerCase() || null;

  const { data: created, error: insertErr } = await supabaseAdmin
    .from('candidates')
    .insert({
      user_id: cvRow.user_id,
      full_name: parsed.full_name || profileFallbackName,
      email: candidateEmail,
      phone: parsed.phone,
      location: parsed.location,
      postcode_area: parsed.postcode_area,
      headline: parsed.headline,
      current_title: parsed.current_title,
      years_experience: parsed.years_experience,
      skills: parsed.skills,
      certifications: parsed.certifications,
      methodologies: parsed.methodologies,
      sectors: parsed.sectors,
      summary: parsed.summary,
      parsed_profile: {
        employment_history: parsed.employment_history,
        education: parsed.education,
        manually_edited_fields: [],
      },
      source: sourceOverride ?? (cvRow.user_id ? 'self_signup' : 'admin_upload'),
      lawful_basis: cvRow.user_id ? 'consent' : 'legitimate_interest',
      consent_given_at: cvRow.user_id ? new Date().toISOString() : null,
      visible_to_employers: false,
      status: 'active',
      created_by: actorId ?? cvRow.user_id ?? null,
      retention_until: retentionUntil,
    })
    .select('id')
    .single();

  if (insertErr || !created) return null;
  return created.id as string;
}
